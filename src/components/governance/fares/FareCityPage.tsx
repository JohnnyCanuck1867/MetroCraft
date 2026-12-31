import React from 'react';
import { FareNotebookSnapshot, GameState } from '../../../types/game';
import {
  Batch1FareModelId,
  FARE_MODEL_PRESETS,
  clampZurichZoneCount,
  decimalHoursToShortHopMinutes,
  formatGameDateShort,
  minutesToDecimalHours,
  normalizeZurichPremiumZones,
  resolveModelPricing,
} from '../../../engine/fareModels';
import {
  FareInkCheckbox,
  FarePaperNumberField,
  FarePaperSectionTitle,
} from './FareInkFields';
import {
  FareCityConcessionsPage,
  FareCityOverviewPage,
  FareLondonZonePage,
  FareLuxembourgSubsidyPage,
  FareZurichZonePage,
} from './FareCitySubPages';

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
    return (
      <FareCityConcessionsPage
        modelId={modelId}
        origP={origP}
        draftP={draftP}
        draft={draft}
        editMode={editMode}
        flashKey={flashKey}
        onUpdateDraft={onUpdateDraft}
      />
    );
  }

  if (page === 1) {
    return (
      <FareCityOverviewPage
        modelId={modelId}
        isDraftActiveModel={isDraftActiveModel}
        isOrigActiveModel={isOrigActiveModel}
        editMode={editMode}
        flashKey={flashKey}
        onActivateModel={onActivateModel}
      />
    );
  }

  // Luxembourg Page 2: Read-Only Municipal Subsidy Ledger
  if (modelId === 'luxembourg' && page === 2) {
    return <FareLuxembourgSubsidyPage gameState={gameState} draft={draft} />;
  }

  // London Page 2: Upright 4:3 Sketch Zone Map & Multi-Thumb Slider
  if (modelId === 'london' && page === 2) {
    return (
      <FareLondonZonePage
        gameState={gameState}
        origP={origP}
        draftP={draftP}
        editMode={editMode}
        onUpdateDraft={onUpdateDraft}
        onPreviewLondonMap={onPreviewLondonMap}
        showLondonRingOverlay={showLondonRingOverlay}
        onToggleLondonRingOverlay={onToggleLondonRingOverlay}
      />
    );
  }

  // Zurich Page 2: Upright 4:3 Custom Neighbourhood Zone Grid Map & Gold Star Stickers
  if (modelId === 'zurich' && page === 2) {
    return (
      <FareZurichZonePage
        gameState={gameState}
        origP={origP}
        draftP={draftP}
        editMode={editMode}
        onUpdateDraft={onUpdateDraft}
        onPreviewZurichMap={onPreviewZurichMap}
        showZurichZoneOverlay={showZurichZoneOverlay}
        onToggleZurichZoneOverlay={onToggleZurichZoneOverlay}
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
                sublabel="0.25–1.50 hr"
                suffix=" hr"
                value={minutesToDecimalHours(draftP.zurichShortHopMinutes ?? 30)}
                originalValue={minutesToDecimalHours(origP.zurichShortHopMinutes ?? 30)}
                editMode={editMode}
                min={0.25}
                max={1.5}
                step={0.05}
                decimals={2}
                compact
                scrubFlash={flashKey === 'zurich_zurichShortHopMinutes'}
                onChange={(v) =>
                  updatePriceField('zurichShortHopMinutes', decimalHoursToShortHopMinutes(v))
                }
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
