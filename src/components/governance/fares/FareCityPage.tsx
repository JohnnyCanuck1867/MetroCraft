import React from 'react';
import { FareNotebookSnapshot, GameState } from '../../../types/game';
import {
  Batch1FareModelId,
  FARE_MODEL_PRESETS,
  LUX_BASE_GRANT_PER_RIDER,
  computeLuxembourgMonthlyGrant,
  formatGameDateShort,
  formatMonthKeyLabel,
  getDefaultLondonRadii,
  getMonthKeyFromDay,
  getNextFirstOfMonthDay,
  normalizeLondonRadii,
  resolveModelPricing,
} from '../../../engine/fareModels';
import {
  FareInkCheckbox,
  FarePaperNumberField,
  FarePaperSectionTitle,
} from './FareInkFields';
import { FareLondonMap } from './FareLondonMap';

interface FareCityPageProps {
  gameState: GameState;
  modelId: Batch1FareModelId;
  page: number;
  orig: FareNotebookSnapshot;
  draft: FareNotebookSnapshot;
  editMode: boolean;
  flashKey: string | null;
  onActivateModel: (id: Batch1FareModelId) => void;
  onUpdateDraft: (fn: (prev: FareNotebookSnapshot) => FareNotebookSnapshot) => void;
  onPreviewLondonMap?: () => void;
}

export const FareCityPage: React.FC<FareCityPageProps> = ({
  gameState,
  modelId,
  page,
  orig,
  draft,
  editMode,
  flashKey,
  onActivateModel,
  onUpdateDraft,
  onPreviewLondonMap,
}) => {
  const preset = FARE_MODEL_PRESETS[modelId];
  const isDraftActiveModel = draft.activeFareModel === modelId;
  const isOrigActiveModel = orig.activeFareModel === modelId;
  const origP = resolveModelPricing(orig, modelId);
  const draftP = resolveModelPricing(draft, modelId);
  const hasWeekly = draft.passPolicy === 'weekly' || draft.passPolicy === 'both';
  const hasMonthly = draft.passPolicy === 'monthly' || draft.passPolicy === 'both';

  const updatePriceField = (
    field:
      | 'baseFare'
      | 'dayPassPrice'
      | 'weeklyPassPrice'
      | 'monthlyPassPrice'
      | 'fareCapValue'
      | 'busMultiplier'
      | 'streetcarMultiplier'
      | 'lrtMultiplier'
      | 'subwayMultiplier'
      | 'perTileRate'
      | 'peakSurchargePct'
      | 'offPeakDiscountPct'
      | 'londonExtraZoneFee',
    nextVal: number
  ) => {
    onUpdateDraft((prev) => {
      const nextPricing = {
        ...prev.fareModelPricing,
        [modelId]: {
          ...resolveModelPricing(prev, modelId),
          [field]: nextVal,
        },
      };
      const shouldSyncTop =
        field === 'baseFare' ||
        field === 'dayPassPrice' ||
        field === 'weeklyPassPrice' ||
        field === 'monthlyPassPrice' ||
        field === 'fareCapValue';
      return {
        ...prev,
        activeFareModel: modelId,
        fareModelPricing: nextPricing,
        ...(shouldSyncTop ? { [field]: nextVal } : {}),
      };
    });
  };

  if (page === 1) {
    return (
      <div className="flex-1 min-h-0 flex flex-col gap-1.5 overflow-hidden">
        <div className="border-b-2 border-stone-900 pb-0.5 pr-16 flex items-center gap-1.5 shrink-0">
          <h3 className="text-[14px] font-extrabold text-stone-950 tracking-tight leading-tight truncate">
            {preset.title}
          </h3>
          {isOrigActiveModel && (
            <span className="shrink-0 px-1 py-[1px] border border-stone-900 text-[8px] font-extrabold uppercase tracking-wider text-stone-900">
              In Use
            </span>
          )}
        </div>

        <p className="text-[10px] leading-snug text-stone-800 shrink-0">{preset.summary}</p>

        {/* Activation checkbox with clean sublabel underneath */}
        <div className="border border-stone-700/80 bg-stone-900/[0.03] px-1.5 py-0.5 rounded-[2px] shrink-0">
          <FareInkCheckbox
            fieldKey={`model_${modelId}`}
            label={`Use ${preset.tabLabel} Fare Model`}
            sublabel={isDraftActiveModel ? 'Selected — stamp seal to enact' : 'Browsing only unless ticked'}
            checked={isDraftActiveModel}
            originalChecked={isOrigActiveModel}
            editMode={editMode}
            scrubFlash={flashKey === `model_${modelId}`}
            onToggle={() => onActivateModel(modelId)}
          />
        </div>

        {/* Compact Pros & Cons table */}
        <div className="border border-stone-800/80 rounded-[1px] overflow-hidden text-[9px] leading-tight shrink-0">
          <div className="grid grid-cols-2 border-b border-stone-800 bg-stone-900/[0.08] font-extrabold uppercase tracking-wider text-[8px] text-stone-900">
            <div className="px-1.5 py-0.5 border-r border-stone-700/70">Strengths</div>
            <div className="px-1.5 py-0.5">Trade-Offs</div>
          </div>
          <div className="grid grid-cols-2">
            <ul className="px-1.5 py-1 space-y-[2px] border-r border-stone-700/70 text-stone-800">
              {preset.pros.map((p) => (
                <li key={p} className="flex gap-1">
                  <span className="font-bold text-stone-950">+</span>
                  <span>{p}</span>
                </li>
              ))}
            </ul>
            <ul className="px-1.5 py-1 space-y-[2px] text-stone-800">
              {preset.cons.map((c) => (
                <li key={c} className="flex gap-1">
                  <span className="font-bold text-stone-950">−</span>
                  <span>{c}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <ul className="space-y-[1px] text-[9.5px] text-stone-700 leading-tight list-disc pl-3.5 shrink-0">
          {preset.howItWorks.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>

        <div className="mt-auto text-[9.5px] font-semibold text-stone-600 text-right shrink-0">
          {modelId === 'luxembourg'
            ? 'Continue for subsidy ledger'
            : modelId === 'london'
            ? 'Continue for zone map'
            : 'Continue for prices'}
        </div>
      </div>
    );
  }

  // Luxembourg Page 2: Read-Only Municipal Subsidy Ledger
  if (modelId === 'luxembourg' && page === 2) {
    const lux = gameState.luxSubsidy;
    const currMonthKey = getMonthKeyFromDay(gameState.day);
    const nextMonthKey = currMonthKey + 1;
    const nextDepositDay = getNextFirstOfMonthDay(gameState.day, 1);
    const history = lux?.history ?? [];
    const lastAudited = history.length > 0 ? history[history.length - 1] : null;
    const targetAuditKey = nextMonthKey - 2;
    const nextDepositRec =
      history.find((r) => r.monthKey === targetAuditKey) ||
      (history.length > 0 ? history[history.length - 1] : null);

    const currRiders = lux?.inProgressRiders ?? 0;
    const currDays = lux?.inProgressDays ?? 0;
    const currAvgRep =
      currDays > 0 && lux ? lux.inProgressRepSum / currDays : gameState.reputation || 50;
    const estCurr = computeLuxembourgMonthlyGrant(
      currRiders,
      currAvgRep,
      lastAudited?.riders ?? currRiders
    );

    return (
      <div className="flex-1 min-h-0 flex flex-col gap-1.5 overflow-hidden">
        <div className="border-b-2 border-stone-900 pb-0.5 pr-16 shrink-0">
          <h3 className="text-[14px] font-extrabold text-stone-950 tracking-tight leading-tight truncate">
            Subsidy Ledger
          </h3>
        </div>

        <div className="border border-[#15803d]/55 bg-[#f0fdf4]/70 rounded-[2px] px-2 py-1 text-[9.5px] leading-snug text-stone-800 shrink-0">
          <div className="flex items-center justify-between font-extrabold text-[#166534]">
            <span>All Rider Fares &amp; Passes Waived</span>
            <span className="font-mono-num">$0.00</span>
          </div>
          <p className="text-[8.5px] text-stone-600 mt-[1px]">
            No subsidy slider — the city pays an audited monthly block grant on Day 1 from{' '}
            <strong>Month N − 2</strong> ridership &amp; reputation.
          </p>
        </div>

        <div className="shrink-0">
          <FarePaperSectionTitle note="Auto-calculated">
            Monthly Grant Formula
          </FarePaperSectionTitle>
          <div className="grid grid-cols-3 gap-1.5 text-[8.5px] font-mono-num text-center">
            <div className="border border-stone-500/70 bg-stone-900/[0.03] px-1 py-1 rounded-[2px]">
              <div className="text-stone-500 uppercase text-[7px] font-sans font-bold">Base Rate</div>
              <div className="font-extrabold text-stone-950 text-[10px]">
                ${LUX_BASE_GRANT_PER_RIDER.toFixed(2)}
              </div>
              <div className="text-[7px] text-stone-500 font-sans">/ rider</div>
            </div>
            <div className="border border-stone-500/70 bg-stone-900/[0.03] px-1 py-1 rounded-[2px]">
              <div className="text-stone-500 uppercase text-[7px] font-sans font-bold">Rep Mult</div>
              <div className="font-extrabold text-stone-950 text-[10px]">0.65–1.30×</div>
              <div className="text-[7px] text-stone-500 font-sans">avg rating</div>
            </div>
            <div className="border border-stone-500/70 bg-stone-900/[0.03] px-1 py-1 rounded-[2px]">
              <div className="text-stone-500 uppercase text-[7px] font-sans font-bold">Growth</div>
              <div className="font-extrabold text-stone-950 text-[10px]">0.90–1.20×</div>
              <div className="text-[7px] text-stone-500 font-sans">vs prior mo</div>
            </div>
          </div>
        </div>

        <div className="border border-stone-700/80 rounded-[1px] overflow-hidden text-[9px] shrink-0">
          <div className="grid grid-cols-[62px_minmax(0,1fr)_52px_58px] bg-stone-900/10 border-b border-stone-700 px-1.5 py-0.5 font-extrabold uppercase tracking-wider text-[7.5px] text-stone-800">
            <span>Status</span>
            <span>Period</span>
            <span className="text-right">Riders</span>
            <span className="text-right">Grant</span>
          </div>
          <div className="divide-y divide-stone-400/45 font-mono-num">
            <div className="grid grid-cols-[62px_minmax(0,1fr)_52px_58px] items-center px-1.5 py-1">
              <span className="font-sans font-bold text-stone-700 text-[8px]">Last Audit</span>
              <span className="text-stone-900 truncate">
                {lastAudited ? lastAudited.label : 'Pending'}
              </span>
              <span className="text-right text-stone-800">
                {lastAudited ? lastAudited.riders.toLocaleString() : '--'}
              </span>
              <span className="text-right font-bold text-[#15803d]">
                {lastAudited ? `$${lastAudited.grantAmount.toLocaleString()}` : '--'}
              </span>
            </div>
            <div className="grid grid-cols-[62px_minmax(0,1fr)_52px_58px] items-center px-1.5 py-1 bg-stone-900/[0.02]">
              <span className="font-sans font-bold text-stone-700 text-[8px]">In Progress</span>
              <span className="text-stone-900 truncate">
                {formatMonthKeyLabel(currMonthKey)} ({currDays}d)
              </span>
              <span className="text-right text-stone-800">{currRiders.toLocaleString()}</span>
              <span className="text-right font-bold text-stone-700">
                ~${estCurr.grantAmount.toLocaleString()}
              </span>
            </div>
          </div>
        </div>

        <div className="border border-stone-700/75 border-dashed bg-[#fef9c3]/50 px-2 py-1 rounded-[2px] text-[9px] flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <div className="font-extrabold uppercase tracking-wider text-[7.5px] text-stone-700">
              Next Deposit · {formatGameDateShort(nextDepositDay)}
            </div>
            <div className="text-[8.5px] text-stone-700 truncate">
              {nextDepositRec
                ? `Audited from ${nextDepositRec.label} (${nextDepositRec.repMultiplier.toFixed(2)}× rep)`
                : `Awaiting ${formatMonthKeyLabel(targetAuditKey)} data (1-mo audit lag)`}
            </div>
          </div>
          <span className="font-mono-num font-extrabold text-[11px] text-[#15803d] shrink-0">
            {nextDepositRec ? `+$${nextDepositRec.grantAmount.toLocaleString()}` : 'TBD'}
          </span>
        </div>
      </div>
    );
  }

  // London Page 2: Upright 4:3 Sketch Zone Map & Multi-Thumb Slider
  if (modelId === 'london' && page === 2) {
    const liveZoneCount = origP.londonZoneCount ?? 4;
    const draftZoneCount = draftP.londonZoneCount ?? 4;
    const liveRadii = normalizeLondonRadii(origP.londonZoneRadii, liveZoneCount);
    const draftRadii = normalizeLondonRadii(draftP.londonZoneRadii, draftZoneCount);
    const radiiDirty =
      liveZoneCount !== draftZoneCount ||
      liveRadii.some((r, i) => Math.abs(r - draftRadii[i]) > 0);

    return (
      <FareLondonMap
        gameState={gameState}
        zoneCount={draftZoneCount}
        liveRadii={liveRadii}
        draftRadii={draftRadii}
        editMode={editMode}
        isDirty={radiiDirty}
        onChangeZoneCount={(nextCount) => {
          onUpdateDraft((prev) => ({
            ...prev,
            activeFareModel: 'london',
            fareModelPricing: {
              ...prev.fareModelPricing,
              london: {
                ...resolveModelPricing(prev, 'london'),
                londonZoneCount: nextCount,
                londonZoneRadii: getDefaultLondonRadii(nextCount),
              },
            },
          }));
        }}
        onChangeRadii={(nextRadii) => {
          onUpdateDraft((prev) => ({
            ...prev,
            activeFareModel: 'london',
            fareModelPricing: {
              ...prev.fareModelPricing,
              london: {
                ...resolveModelPricing(prev, 'london'),
                londonZoneRadii: normalizeLondonRadii(nextRadii, draftZoneCount),
              },
            },
          }));
        }}
        onPreviewOnMap={() => onPreviewLondonMap?.()}
      />
    );
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-1.5 overflow-hidden">
      <div className="border-b-2 border-stone-900 pb-0.5 pr-16 shrink-0">
        <h3 className="text-[14px] font-extrabold text-stone-950 tracking-tight leading-tight truncate">
          {modelId === 'london' ? 'London Prices & Passes' : `${preset.tabLabel} Pricing`}
        </h3>
      </div>

      {/* Core Tariff */}
      <div className="divide-y divide-stone-400/40 border-b border-stone-400/40 shrink-0">
        <FarePaperNumberField
          fieldKey={`${modelId}_base`}
          label="Adult Base Fare"
          sublabel={
            modelId === 'dc'
              ? 'Boarding fare before distance'
              : modelId === 'sydney'
              ? 'Base Bus tier (1.00×)'
              : modelId === 'london'
              ? 'Zone 1 / Flat Bus fare'
              : undefined
          }
          prefix="$"
          value={draftP.baseFare}
          originalValue={origP.baseFare}
          editMode={editMode}
          min={0.5}
          max={12}
          decimals={2}
          compact
          scrubFlash={flashKey === `${modelId}_base`}
          onChange={(v) => updatePriceField('baseFare', v)}
        />

        {draft.dayPassEnabled && (
          <FarePaperNumberField
            fieldKey={`${modelId}_day`}
            label="Day Pass"
            prefix="$"
            value={draftP.dayPassPrice}
            originalValue={origP.dayPassPrice}
            editMode={editMode}
            min={3}
            max={40}
            decimals={2}
            compact
            scrubFlash={flashKey === `${modelId}_day`}
            onChange={(v) => updatePriceField('dayPassPrice', v)}
          />
        )}

        {hasWeekly && (
          <FarePaperNumberField
            fieldKey={`${modelId}_weekly`}
            label="Weekly Pass"
            prefix="$"
            value={draftP.weeklyPassPrice}
            originalValue={origP.weeklyPassPrice}
            editMode={editMode}
            min={10}
            max={150}
            decimals={2}
            compact
            scrubFlash={flashKey === `${modelId}_weekly`}
            onChange={(v) => updatePriceField('weeklyPassPrice', v)}
          />
        )}

        {hasMonthly && (
          <FarePaperNumberField
            fieldKey={`${modelId}_monthly`}
            label="Monthly Pass"
            prefix="$"
            value={draftP.monthlyPassPrice}
            originalValue={origP.monthlyPassPrice}
            editMode={editMode}
            min={40}
            max={400}
            decimals={2}
            compact
            scrubFlash={flashKey === `${modelId}_monthly`}
            onChange={(v) => updatePriceField('monthlyPassPrice', v)}
          />
        )}

        {draft.fareCapMode !== 'none' && (
          <FarePaperNumberField
            fieldKey={`${modelId}_cap`}
            label={
              draft.fareCapMode === 'weekly_rides'
                ? 'Weekly Free-After'
                : draft.fareCapMode === 'monthly_rides'
                ? 'Monthly Free-After'
                : draft.fareCapMode === 'weekly_spend'
                ? 'Weekly $ Cap'
                : 'Monthly $ Cap'
            }
            prefix={
              draft.fareCapMode === 'weekly_rides' || draft.fareCapMode === 'monthly_rides'
                ? ''
                : '$'
            }
            suffix={
              draft.fareCapMode === 'weekly_rides' || draft.fareCapMode === 'monthly_rides'
                ? ' rides'
                : ''
            }
            value={draftP.fareCapValue}
            originalValue={origP.fareCapValue}
            editMode={editMode}
            min={
              draft.fareCapMode === 'weekly_rides'
                ? 4
                : draft.fareCapMode === 'monthly_rides'
                ? 10
                : 15
            }
            max={
              draft.fareCapMode === 'monthly_spend'
                ? 400
                : draft.fareCapMode === 'monthly_rides'
                ? 120
                : draft.fareCapMode === 'weekly_rides'
                ? 40
                : 200
            }
            decimals={
              draft.fareCapMode === 'weekly_rides' || draft.fareCapMode === 'monthly_rides'
                ? 0
                : 2
            }
            compact
            scrubFlash={flashKey === `${modelId}_cap`}
            onChange={(v) => updatePriceField('fareCapValue', v)}
          />
        )}
      </div>

      {/* Model-specific tariff modifiers */}
      {modelId === 'sydney' && (
        <div className="shrink-0">
          <FarePaperSectionTitle note="Multiplies Base Fare">
            Mode Multipliers
          </FarePaperSectionTitle>
          <div className="grid grid-cols-2 gap-x-2.5">
            <FarePaperNumberField
              fieldKey="sydney_busMultiplier"
              label="Bus"
              suffix="×"
              value={draftP.busMultiplier ?? 1.0}
              originalValue={origP.busMultiplier ?? 1.0}
              editMode={editMode}
              min={0.5}
              max={2.0}
              decimals={2}
              compact
              scrubFlash={flashKey === 'sydney_busMultiplier'}
              onChange={(v) => updatePriceField('busMultiplier', v)}
            />
            <FarePaperNumberField
              fieldKey="sydney_streetcarMultiplier"
              label="Streetcar"
              suffix="×"
              value={draftP.streetcarMultiplier ?? 1.05}
              originalValue={origP.streetcarMultiplier ?? 1.05}
              editMode={editMode}
              min={0.5}
              max={2.0}
              decimals={2}
              compact
              scrubFlash={flashKey === 'sydney_streetcarMultiplier'}
              onChange={(v) => updatePriceField('streetcarMultiplier', v)}
            />
            <FarePaperNumberField
              fieldKey="sydney_lrtMultiplier"
              label="Light Rail"
              suffix="×"
              value={draftP.lrtMultiplier ?? 1.25}
              originalValue={origP.lrtMultiplier ?? 1.25}
              editMode={editMode}
              min={0.7}
              max={2.5}
              decimals={2}
              compact
              scrubFlash={flashKey === 'sydney_lrtMultiplier'}
              onChange={(v) => updatePriceField('lrtMultiplier', v)}
            />
            <FarePaperNumberField
              fieldKey="sydney_subwayMultiplier"
              label="Subway"
              suffix="×"
              value={draftP.subwayMultiplier ?? 1.45}
              originalValue={origP.subwayMultiplier ?? 1.45}
              editMode={editMode}
              min={0.8}
              max={3.0}
              decimals={2}
              compact
              scrubFlash={flashKey === 'sydney_subwayMultiplier'}
              onChange={(v) => updatePriceField('subwayMultiplier', v)}
            />
          </div>
        </div>
      )}

      {modelId === 'dc' && (
        <div className="shrink-0">
          <FarePaperSectionTitle note="Tap-on / tap-off">
            Distance &amp; Time-of-Day
          </FarePaperSectionTitle>
          <div className="divide-y divide-stone-400/35">
            <FarePaperNumberField
              fieldKey="dc_perTileRate"
              label="Distance Rate"
              sublabel="Per tile (~85 m)"
              prefix="$"
              value={draftP.perTileRate ?? 0.08}
              originalValue={origP.perTileRate ?? 0.08}
              editMode={editMode}
              min={0.01}
              max={0.5}
              decimals={2}
              compact
              scrubFlash={flashKey === 'dc_perTileRate'}
              onChange={(v) => updatePriceField('perTileRate', v)}
            />
            <div className="grid grid-cols-2 gap-x-2.5">
              <FarePaperNumberField
                fieldKey="dc_peakSurchargePct"
                label="Peak +"
                suffix="%"
                value={draftP.peakSurchargePct ?? 20}
                originalValue={origP.peakSurchargePct ?? 20}
                editMode={editMode}
                min={0}
                max={60}
                decimals={0}
                compact
                scrubFlash={flashKey === 'dc_peakSurchargePct'}
                onChange={(v) => updatePriceField('peakSurchargePct', v)}
              />
              <FarePaperNumberField
                fieldKey="dc_offPeakDiscountPct"
                label="Off-Peak −"
                suffix="%"
                value={draftP.offPeakDiscountPct ?? 15}
                originalValue={origP.offPeakDiscountPct ?? 15}
                editMode={editMode}
                min={0}
                max={50}
                decimals={0}
                compact
                scrubFlash={flashKey === 'dc_offPeakDiscountPct'}
                onChange={(v) => updatePriceField('offPeakDiscountPct', v)}
              />
            </div>
          </div>
        </div>
      )}

      {modelId === 'london' && (
        <div className="shrink-0 space-y-1">
          <FarePaperSectionTitle note={`${draftP.londonZoneCount ?? 4} rings`}>
            Ring Crossings &amp; Bus Rule
          </FarePaperSectionTitle>
          <FarePaperNumberField
            fieldKey="london_londonExtraZoneFee"
            label="Extra Zone Fee"
            sublabel="Added per ring boundary crossed"
            prefix="$"
            value={draftP.londonExtraZoneFee ?? 1.25}
            originalValue={origP.londonExtraZoneFee ?? 1.25}
            editMode={editMode}
            min={0.25}
            max={6.0}
            decimals={2}
            compact
            scrubFlash={flashKey === 'london_londonExtraZoneFee'}
            onChange={(v) => updatePriceField('londonExtraZoneFee', v)}
          />
          <FareInkCheckbox
            fieldKey="london_londonFlatBusFare"
            label="Flat Bus Fare"
            sublabel="Buses charge only Base Fare across all rings"
            checked={draftP.londonFlatBusFare ?? true}
            originalChecked={origP.londonFlatBusFare ?? true}
            editMode={editMode}
            scrubFlash={flashKey === 'london_londonFlatBusFare'}
            onToggle={() =>
              onUpdateDraft((prev) => ({
                ...prev,
                activeFareModel: 'london',
                fareModelPricing: {
                  ...prev.fareModelPricing,
                  london: {
                    ...resolveModelPricing(prev, 'london'),
                    londonFlatBusFare: !(resolveModelPricing(prev, 'london').londonFlatBusFare ?? true),
                  },
                },
              }))
            }
          />
        </div>
      )}
    </div>
  );
};

export function renderRectangularStampImprint(effectiveDay: number): React.ReactNode {
  return (
    <div className="inline-flex items-center gap-1.5 -rotate-1 border-[2px] border-[#15803d] px-2 py-0.5 rounded-[2px] text-[#15803d] bg-[#f0fdf4]/40 font-extrabold leading-none pointer-events-none select-none">
      <span className="text-[11px] tracking-tighter border-r border-[#15803d]/60 pr-1.5">MC</span>
      <span className="text-[7.5px] uppercase tracking-[0.12em]">
        Approved · {formatGameDateShort(effectiveDay)}
      </span>
    </div>
  );
}
