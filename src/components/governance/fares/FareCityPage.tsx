import React from 'react';
import { FareNotebookSnapshot, GameState } from '../../../types/game';
import {
  Batch1FareModelId,
  FARE_MODEL_PRESETS,
  LUX_BASE_GRANT_PER_RIDER,
  areZurichAssignmentsEqual,
  clampZurichShortHopMinutes,
  clampZurichZoneCount,
  computeLuxembourgMonthlyGrant,
  formatGameDateShort,
  formatMonthKeyLabel,
  getDefaultLondonRadii,
  getMonthKeyFromDay,
  getNextFirstOfMonthDay,
  getZurichCoreWardId,
  hasAnyConcessionEnabled,
  normalizeLondonRadii,
  normalizeZurichAssignments,
  normalizeZurichPremiumZones,
  resolveConcessionRates,
  resolveConcessionSettings,
  resolveModelPricing,
} from '../../../engine/fareModels';
import {
  FareInkCheckbox,
  FarePaperNumberField,
  FarePaperSectionTitle,
} from './FareInkFields';
import { FareLondonMap } from './FareLondonMap';
import { FareZurichMap } from './FareZurichMap';

interface FareCityPageProps {
  gameState: GameState;
  modelId: Batch1FareModelId;
  page: number;
  orig: FareNotebookSnapshot;
  draft: FareNotebookSnapshot;
  editMode: boolean;
  flashKey: string | null;
  concessionsOnly?: boolean;
  onActivateModel: (id: Batch1FareModelId) => void;
  onUpdateDraft: (fn: (prev: FareNotebookSnapshot) => FareNotebookSnapshot) => void;
  onPreviewLondonMap?: () => void;
  onPreviewZurichMap?: () => void;
  showLondonRingOverlay?: boolean;
  onToggleLondonRingOverlay?: () => void;
  showZurichZoneOverlay?: boolean;
  onToggleZurichZoneOverlay?: () => void;
  onNotify?: (msg: string) => void;
}

export const FareCityPage: React.FC<FareCityPageProps> = ({
  gameState,
  modelId,
  page,
  orig,
  draft,
  editMode,
  flashKey,
  concessionsOnly = false,
  onActivateModel,
  onUpdateDraft,
  onPreviewLondonMap,
  onPreviewZurichMap,
  showLondonRingOverlay,
  onToggleLondonRingOverlay,
  showZurichZoneOverlay,
  onToggleZurichZoneOverlay,
  onNotify,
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
      | 'annualPassPrice'
      | 'fareCapValue'
      | 'tier1SpendThreshold'
      | 'tier1DiscountPct'
      | 'tier2SpendThreshold'
      | 'tier2DiscountPct'
      | 'busMultiplier'
      | 'streetcarMultiplier'
      | 'lrtMultiplier'
      | 'subwayMultiplier'
      | 'perTileRate'
      | 'peakSurchargePct'
      | 'offPeakDiscountPct'
      | 'londonExtraZoneFee'
      | 'zurichExtraZoneFee'
      | 'zurichShortHopPrice'
      | 'zurichShortHopMinutes',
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
        field === 'annualPassPrice' ||
        field === 'fareCapValue' ||
        field === 'tier1SpendThreshold' ||
        field === 'tier1DiscountPct' ||
        field === 'tier2SpendThreshold' ||
        field === 'tier2DiscountPct';
      return {
        ...prev,
        activeFareModel: modelId,
        fareModelPricing: nextPricing,
        ...(shouldSyncTop ? { [field]: nextVal } : {}),
      };
    });
  };

  if (concessionsOnly) {
    const concSettings = resolveConcessionSettings(draft.concessionSettings);
    const origConc = resolveConcessionRates(origP, modelId);
    const draftConc = resolveConcessionRates(draftP, modelId);
    const updateConcRate = <K extends keyof typeof draftConc>(k: K, v: (typeof draftConc)[K]) => {
      onUpdateDraft((prev) => ({
        ...prev,
        activeFareModel: modelId,
        fareModelPricing: {
          ...prev.fareModelPricing,
          [modelId]: {
            ...resolveModelPricing(prev, modelId),
            concessions: {
              ...resolveConcessionRates(prev.fareModelPricing[modelId], modelId),
              [k]: v,
            },
          },
        },
      }));
    };
    const isFlat = concSettings.pricingMode === 'flat';
    const rows: {
      enabled: boolean;
      label: string;
      ageNote: string;
      freeKey: 'childFree' | 'youthFree' | 'postSecFree' | 'seniorFree';
      valKey:
        | 'childPctOff'
        | 'childFlatFare'
        | 'youthPctOff'
        | 'youthFlatFare'
        | 'postSecPctOff'
        | 'postSecFlatFare'
        | 'seniorPctOff'
        | 'seniorFlatFare';
      ageKey?: 'childMaxAge' | 'youthMaxAge' | 'seniorMinAge';
      agePrefix?: string;
    }[] = [
      {
        enabled: concSettings.childEnabled,
        label: 'Child',
        ageNote: `0–${draftConc.childMaxAge}`,
        freeKey: 'childFree',
        valKey: isFlat ? 'childFlatFare' : 'childPctOff',
        ageKey: 'childMaxAge',
        agePrefix: '≤',
      },
      {
        enabled: concSettings.youthEnabled,
        label: 'Youth',
        ageNote: `${draftConc.childMaxAge + 1}–${draftConc.youthMaxAge}`,
        freeKey: 'youthFree',
        valKey: isFlat ? 'youthFlatFare' : 'youthPctOff',
        ageKey: 'youthMaxAge',
        agePrefix: '≤',
      },
      {
        enabled: concSettings.postSecondaryEnabled,
        label: 'Post-Sec',
        ageNote: 'Valid ID',
        freeKey: 'postSecFree',
        valKey: isFlat ? 'postSecFlatFare' : 'postSecPctOff',
      },
      {
        enabled: concSettings.seniorEnabled,
        label: 'Senior',
        ageNote: `${draftConc.seniorMinAge}+`,
        freeKey: 'seniorFree',
        valKey: isFlat ? 'seniorFlatFare' : 'seniorPctOff',
        ageKey: 'seniorMinAge',
        agePrefix: '≥',
      },
    ];

    return (
      <div className="flex-1 min-h-0 flex flex-col gap-2 overflow-y-auto pr-0.5">
        <div className="border-b-2 border-stone-900 pb-0.5 pr-12 shrink-0">
          <h3 className="text-[13.5px] font-extrabold text-stone-950 tracking-tight leading-tight truncate">
            {preset.tabLabel} Reduced Fares
          </h3>
        </div>

        <FarePaperSectionTitle
          note={isFlat ? 'Flat $ per ride' : '% off adult fare'}
        >
          Age &amp; Student Rates
        </FarePaperSectionTitle>

        {!hasAnyConcessionEnabled(concSettings) ? (
          <p className="text-[10px] text-stone-500 italic">
            Enable rider groups on the General tab to configure rates here.
          </p>
        ) : (
          <div className="space-y-2 text-[10px]">
            <div className="grid grid-cols-[minmax(0,1fr)_50px_42px_56px] items-center gap-1.5 text-[8px] font-extrabold uppercase tracking-wider text-stone-500 border-b border-stone-400/50 pb-0.5">
              <span>Group</span>
              <span className="text-right">Age</span>
              <span className="text-center">Free</span>
              <span className="text-right">{isFlat ? 'Fare $' : '% Off'}</span>
            </div>
            {rows
              .filter((r) => r.enabled)
              .map((r) => {
                const isFree = draftConc[r.freeKey];
                const origFree = origConc[r.freeKey];
                return (
                  <div
                    key={r.label}
                    data-fare-field={`${modelId}_concessions`}
                    className={`grid grid-cols-[minmax(0,1fr)_50px_42px_56px] items-center gap-1.5 py-1 border-b border-dashed border-stone-400/40 ${
                      flashKey === `${modelId}_concessions` ? 'bg-pink-200/60' : ''
                    }`}
                  >
                    <div className="min-w-0 leading-tight">
                      <div className="font-bold text-stone-900 truncate">{r.label}</div>
                      <div className="text-[8px] text-stone-500">{r.ageNote}</div>
                    </div>
                    {r.ageKey ? (
                      <input
                        type="number"
                        disabled={!editMode}
                        min={r.ageKey === 'seniorMinAge' ? 50 : r.ageKey === 'youthMaxAge' ? 6 : 1}
                        max={r.ageKey === 'seniorMinAge' ? 80 : r.ageKey === 'youthMaxAge' ? 25 : 16}
                        value={draftConc[r.ageKey]}
                        aria-label={`${r.label} age cutoff`}
                        onChange={(e) => {
                          const n = parseInt(e.target.value, 10);
                          if (Number.isFinite(n)) updateConcRate(r.ageKey!, n);
                        }}
                        className={`w-full bg-transparent text-right border-b text-[10.5px] px-0.5 focus:outline-none ${
                          editMode
                            ? 'font-handwriting text-[#1d4ed8] border-[#1d4ed8]/70 font-bold text-[13px]'
                            : 'font-mono-num text-stone-700 border-stone-400/60'
                        }`}
                        title={`${r.agePrefix} age`}
                      />
                    ) : (
                      <span className="text-[8.5px] text-stone-500 text-right font-mono-num">ID</span>
                    )}
                    <button
                      type="button"
                      disabled={!editMode}
                      onClick={() => updateConcRate(r.freeKey, !isFree)}
                      className={`py-[2px] rounded-[2px] border text-[7.5px] font-extrabold uppercase ${
                        isFree
                          ? editMode && !origFree
                            ? 'border-[#1d4ed8] bg-[#fef08a]/85 text-[#1d4ed8]'
                            : editMode
                            ? 'border-[#b91c1c] text-[#b91c1c]'
                            : 'border-stone-900 bg-stone-900 text-[#faf6ed]'
                          : 'border-stone-400/70 text-stone-500'
                      } ${editMode ? 'cursor-pointer' : 'cursor-default'}`}
                    >
                      Free
                    </button>
                    {isFree ? (
                      <span className="text-right font-mono-num text-[9.5px] text-stone-500 font-bold">$0.00</span>
                    ) : (
                      <input
                        type="number"
                        step={isFlat ? 0.05 : 5}
                        disabled={!editMode}
                        min={isFlat ? 0.05 : 5}
                        max={isFlat ? 15 : 95}
                        value={draftConc[r.valKey]}
                        aria-label={`${r.label} rate`}
                        onChange={(e) => {
                          const n = parseFloat(e.target.value);
                          if (Number.isFinite(n)) updateConcRate(r.valKey, n);
                        }}
                        className={`w-full bg-transparent text-right border-b text-[10.5px] px-0.5 focus:outline-none ${
                          editMode
                            ? 'font-handwriting text-[#1d4ed8] border-[#1d4ed8]/70 font-bold text-[13px]'
                            : 'font-mono-num text-stone-900 font-bold border-stone-400/60'
                        }`}
                      />
                    )}
                  </div>
                );
              })}

            {concSettings.passesEnabled && (
              <div className="pt-1">
                <FarePaperNumberField
                  fieldKey={`${modelId}_concessions`}
                  label="Reduced-Fare Pass Discount"
                  sublabel="Applied to Day, Weekly, Monthly & Annual passes"
                  suffix="%"
                  value={draftConc.passDiscountPct}
                  originalValue={origConc.passDiscountPct}
                  editMode={editMode}
                  min={0}
                  max={90}
                  step={5}
                  decimals={0}
                  compact
                  scrubFlash={flashKey === `${modelId}_concessions`}
                  onChange={(v) => updateConcRate('passDiscountPct', Math.round(v))}
                />
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  if (page === 1) {
    return (
      <div className="flex-1 min-h-0 flex flex-col gap-1.5 overflow-y-auto pr-0.5">
        <div className="border-b-2 border-stone-900 pb-0.5 flex items-center gap-1.5 pr-12 shrink-0">
          <h3 className="text-[13.5px] font-extrabold text-stone-950 tracking-tight leading-tight truncate">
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
            sublabel={isDraftActiveModel ? 'Selected — stamp box to apply' : 'Browsing only unless ticked'}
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
      <div className="flex-1 min-h-0 flex flex-col gap-1.5 overflow-y-auto pr-0.5">
        <div className="border-b-2 border-stone-900 pb-0.5 pr-12 shrink-0">
          <h3 className="text-[13.5px] font-extrabold text-stone-950 tracking-tight leading-tight truncate">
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
            {(draft.annualPassEnabled || draft.fareCapMode === 'monthly_tiered') && (
              <> Annual pass &amp; tiered discounts ignored while $0.00.</>
            )}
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
        showRingOverlay={showLondonRingOverlay}
        onToggleRingOverlay={onToggleLondonRingOverlay}
      />
    );
  }

  // Zurich Page 2: Upright 4:3 Custom Neighbourhood Zone Grid Map & Gold Star Stickers
  if (modelId === 'zurich' && page === 2) {
    const liveZoneCount = clampZurichZoneCount(origP.zurichZoneCount ?? 4);
    const draftZoneCount = clampZurichZoneCount(draftP.zurichZoneCount ?? 4);
    const liveAssign = normalizeZurichAssignments(
      origP.zurichZoneAssignments,
      gameState,
      liveZoneCount,
      false
    );
    const draftAssign = normalizeZurichAssignments(
      draftP.zurichZoneAssignments,
      gameState,
      draftZoneCount,
      true
    );
    const draftPrem = normalizeZurichPremiumZones(
      draftP.zurichPremiumZones,
      draftP.zurichDoubleCore,
      draftZoneCount
    );
    const livePrem = normalizeZurichPremiumZones(
      origP.zurichPremiumZones,
      origP.zurichDoubleCore,
      liveZoneCount
    );
    const zonesDirty =
      liveZoneCount !== draftZoneCount ||
      !areZurichAssignmentsEqual(liveAssign, draftAssign, gameState.neighbourhoods) ||
      livePrem.join(',') !== draftPrem.join(',');

    return (
      <FareZurichMap
        gameState={gameState}
        zoneCount={draftZoneCount}
        liveAssignments={liveAssign}
        draftAssignments={draftAssign}
        premiumZones={draftPrem}
        editMode={editMode}
        isDirty={zonesDirty}
        onChangeCustomZones={(nextCount, nextAssignments, nextPremium) => {
          const zc = clampZurichZoneCount(nextCount);
          onUpdateDraft((prev) => {
            const currZh = resolveModelPricing(prev, 'zurich');
            const resolvedPrem = normalizeZurichPremiumZones(
              nextPremium !== undefined ? nextPremium : currZh.zurichPremiumZones,
              currZh.zurichDoubleCore,
              zc
            );
            return {
              ...prev,
              activeFareModel: 'zurich',
              regionalCoFare: true,
              fareModelPricing: {
                ...prev.fareModelPricing,
                zurich: {
                  ...currZh,
                  zurichZoneCount: zc,
                  zurichCoreWardId: getZurichCoreWardId(gameState),
                  zurichZoneAssignments: { ...nextAssignments },
                  zurichPremiumZones: resolvedPrem,
                  zurichDoubleCore: resolvedPrem.length > 0,
                },
              },
            };
          });
        }}
        onChangePremiumZones={(nextPremium) => {
          onUpdateDraft((prev) => {
            const currZh = resolveModelPricing(prev, 'zurich');
            const zc = clampZurichZoneCount(currZh.zurichZoneCount ?? draftZoneCount);
            const resolvedPrem = normalizeZurichPremiumZones(nextPremium, undefined, zc);
            return {
              ...prev,
              activeFareModel: 'zurich',
              regionalCoFare: true,
              fareModelPricing: {
                ...prev.fareModelPricing,
                zurich: {
                  ...currZh,
                  zurichPremiumZones: resolvedPrem,
                  zurichDoubleCore: resolvedPrem.length > 0,
                },
              },
            };
          });
        }}
        onPreviewOnMap={() => onPreviewZurichMap?.()}
        showZoneOverlay={showZurichZoneOverlay}
        onToggleZoneOverlay={onToggleZurichZoneOverlay}
        onNotify={onNotify}
      />
    );
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-1.5 overflow-y-auto pr-0.5">
      <div className="border-b-2 border-stone-900 pb-0.5 pr-12 shrink-0">
        <h3 className="text-[13.5px] font-extrabold text-stone-950 tracking-tight leading-tight truncate">
          {modelId === 'london'
            ? 'London Prices & Passes'
            : modelId === 'zurich'
            ? 'Zurich Prices & Short-Hop'
            : `${preset.tabLabel} Pricing`}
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
              : modelId === 'zurich'
              ? 'Single-zone base ticket'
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

        {(draft.dayPassEnabled || hasWeekly || hasMonthly || Boolean(draft.annualPassEnabled)) && (
          <div className="grid grid-cols-2 gap-x-2.5">
            {draft.dayPassEnabled && (
              <FarePaperNumberField
                fieldKey={`${modelId}_day`}
                label="Day"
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
                label="Weekly"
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
                label="Monthly"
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

            {Boolean(draft.annualPassEnabled) && (
              <FarePaperNumberField
                fieldKey={`${modelId}_annual`}
                label="Annual"
                prefix="$"
                value={draftP.annualPassPrice ?? 1480}
                originalValue={origP.annualPassPrice ?? 1480}
                editMode={editMode}
                min={200}
                max={5000}
                decimals={0}
                compact
                scrubFlash={flashKey === `${modelId}_annual`}
                onChange={(v) => updatePriceField('annualPassPrice', v)}
              />
            )}
          </div>
        )}

        {draft.fareCapMode !== 'none' && draft.fareCapMode !== 'monthly_tiered' && (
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

        {draft.fareCapMode === 'monthly_tiered' && (
          <div className="pt-0.5 space-y-0.5">
            <div className="text-[8.5px] font-extrabold uppercase tracking-wider text-stone-600 px-0.5">
              Tiered Monthly Discount
            </div>
            <div className="grid grid-cols-2 gap-x-2.5">
              <FarePaperNumberField
                fieldKey={`${modelId}_t1_spend`}
                label="Tier 1 After"
                prefix="$"
                value={draftP.tier1SpendThreshold ?? 100}
                originalValue={origP.tier1SpendThreshold ?? 100}
                editMode={editMode}
                min={20}
                max={300}
                decimals={0}
                compact
                scrubFlash={flashKey === `${modelId}_t1_spend`}
                onChange={(v) => updatePriceField('tier1SpendThreshold', v)}
              />
              <FarePaperNumberField
                fieldKey={`${modelId}_t1_pct`}
                label="Tier 1 Off"
                suffix="%"
                value={draftP.tier1DiscountPct ?? 20}
                originalValue={origP.tier1DiscountPct ?? 20}
                editMode={editMode}
                min={5}
                max={90}
                decimals={0}
                compact
                scrubFlash={flashKey === `${modelId}_t1_pct`}
                onChange={(v) => updatePriceField('tier1DiscountPct', v)}
              />
              <FarePaperNumberField
                fieldKey={`${modelId}_t2_spend`}
                label="Tier 2 After"
                prefix="$"
                value={draftP.tier2SpendThreshold ?? 150}
                originalValue={origP.tier2SpendThreshold ?? 150}
                editMode={editMode}
                min={40}
                max={500}
                decimals={0}
                compact
                scrubFlash={flashKey === `${modelId}_t2_spend`}
                onChange={(v) => updatePriceField('tier2SpendThreshold', v)}
              />
              <FarePaperNumberField
                fieldKey={`${modelId}_t2_pct`}
                label="Tier 2 Off"
                suffix="%"
                value={draftP.tier2DiscountPct ?? 50}
                originalValue={origP.tier2DiscountPct ?? 50}
                editMode={editMode}
                min={10}
                max={100}
                decimals={0}
                compact
                scrubFlash={flashKey === `${modelId}_t2_pct`}
                onChange={(v) => updatePriceField('tier2DiscountPct', v)}
              />
            </div>
          </div>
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

      {modelId === 'zurich' && (() => {
        const zc = clampZurichZoneCount(draftP.zurichZoneCount ?? 4);
        const draftPrem = normalizeZurichPremiumZones(draftP.zurichPremiumZones, draftP.zurichDoubleCore, zc);
        return (
        <div className="shrink-0 space-y-0.5">
          <FarePaperSectionTitle note={`${zc} zones · ${draftPrem.length} ★ (+1) · co-fare ON`}>
            Zone Grid &amp; Short-Hop
          </FarePaperSectionTitle>
          <FarePaperNumberField
            fieldKey="zurich_zurichExtraZoneFee"
            label="Extra Zone Fee"
            sublabel="Added per additional zone"
            prefix="$"
            value={draftP.zurichExtraZoneFee ?? 1.2}
            originalValue={origP.zurichExtraZoneFee ?? 1.2}
            editMode={editMode}
            min={0.25}
            max={6.0}
            decimals={2}
            compact
            scrubFlash={flashKey === 'zurich_zurichExtraZoneFee'}
            onChange={(v) => updatePriceField('zurichExtraZoneFee', v)}
          />
          <FareInkCheckbox
            fieldKey="zurich_zurichShortHopEnabled"
            label="Short-Hop Timed Ticket"
            sublabel="Cheaper quick local ride"
            checked={draftP.zurichShortHopEnabled ?? true}
            originalChecked={origP.zurichShortHopEnabled ?? true}
            editMode={editMode}
            scrubFlash={flashKey === 'zurich_zurichShortHopEnabled'}
            onToggle={() =>
              onUpdateDraft((prev) => ({
                ...prev,
                activeFareModel: 'zurich',
                regionalCoFare: true,
                fareModelPricing: {
                  ...prev.fareModelPricing,
                  zurich: {
                    ...resolveModelPricing(prev, 'zurich'),
                    zurichShortHopEnabled: !(resolveModelPricing(prev, 'zurich').zurichShortHopEnabled ?? true),
                  },
                },
              }))
            }
          />
          {(draftP.zurichShortHopEnabled ?? true) && (
            <div className="grid grid-cols-2 gap-x-2.5 pl-4">
              <FarePaperNumberField
                fieldKey="zurich_zurichShortHopPrice"
                label="Price"
                prefix="$"
                value={draftP.zurichShortHopPrice ?? 2.6}
                originalValue={origP.zurichShortHopPrice ?? 2.6}
                editMode={editMode}
                min={0.5}
                max={8.0}
                decimals={2}
                compact
                scrubFlash={flashKey === 'zurich_zurichShortHopPrice'}
                onChange={(v) => updatePriceField('zurichShortHopPrice', v)}
              />
              <FarePaperNumberField
                fieldKey="zurich_zurichShortHopMinutes"
                label="Window"
                suffix=" min"
                value={clampZurichShortHopMinutes(draftP.zurichShortHopMinutes ?? 30)}
                originalValue={clampZurichShortHopMinutes(origP.zurichShortHopMinutes ?? 30)}
                editMode={editMode}
                min={15}
                max={60}
                step={5}
                decimals={0}
                compact
                scrubFlash={flashKey === 'zurich_zurichShortHopMinutes'}
                onChange={(v) => updatePriceField('zurichShortHopMinutes', clampZurichShortHopMinutes(v))}
              />
            </div>
          )}
        </div>
        );
      })()}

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
