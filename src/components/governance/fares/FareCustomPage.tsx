import React, { useState } from 'react';
import { Star } from 'lucide-react';
import {
  CustomFareConfig,
  CustomModeKey,
  FareNotebookSnapshot,
  GameState,
  RiderGroupId,
} from '../../../types/game';
import {
  buildCustomReceiptDeck,
  clampZurichShortHopMinutes,
  clampZurichZoneCount,
  getDefaultLondonRadii,
  getZurichCoreWardId,
  hasAnyConcessionEnabled,
  normalizeLondonRadii,
  normalizeZurichAssignments,
  normalizeZurichPremiumZones,
  resolveConcessionRates,
  resolveConcessionSettings,
  resolveCustomFareConfig,
  rollSassySchemeName,
  validateCustomFareScheme,
} from '../../../engine/fareModels';
import {
  FareInkCheckbox,
  FarePaperNumberField,
  FarePaperSectionTitle,
} from './FareInkFields';
import { FareLondonMap } from './FareLondonMap';
import { FareZurichMap } from './FareZurichMap';
import { FareClippedReceiptPage } from './FareIdealClipReceipts';
import type { CustomPageSection } from './fareNotebookHelpers';

interface FareCustomPageProps {
  gameState: GameState;
  section: CustomPageSection;
  inBooklet?: boolean;
  modelPrepared?: boolean;
  bookletSheetCount?: number;
  onTogglePrepare?: () => void;
  onOpenBooklet?: () => void;
  orig: FareNotebookSnapshot;
  draft: FareNotebookSnapshot;
  editMode: boolean;
  flashKey: string | null;
  riderGroup: RiderGroupId;
  onUpdateDraft: (fn: (prev: FareNotebookSnapshot) => FareNotebookSnapshot) => void;
  onPullReceiptSlip: (slipIdx: number) => void;
  onPreviewLondonMap?: () => void;
  onPreviewZurichMap?: () => void;
  showLondonRingOverlay?: boolean;
  onToggleLondonRingOverlay?: () => void;
  showZurichZoneOverlay?: boolean;
  onToggleZurichZoneOverlay?: () => void;
  onNotify?: (msg: string) => void;
}

export const FareCustomPage: React.FC<FareCustomPageProps> = ({
  gameState,
  section,
  inBooklet = false,
  modelPrepared = false,
  bookletSheetCount = 0,
  onTogglePrepare,
  onOpenBooklet,
  orig,
  draft,
  editMode,
  flashKey,
  riderGroup,
  onUpdateDraft,
  onPullReceiptSlip,
  onPreviewLondonMap,
  onPreviewZurichMap,
  showLondonRingOverlay,
  onToggleLondonRingOverlay,
  showZurichZoneOverlay,
  onToggleZurichZoneOverlay,
  onNotify,
}) => {
  const [zoneMapModeOpen, setZoneMapModeOpen] = useState(false);
  const hdrPad = inBooklet ? 'pr-1' : 'pr-12';

  const origMp = orig.fareModelPricing.custom || {};
  const draftMp = draft.fareModelPricing.custom || {};
  const origCfg = resolveCustomFareConfig(origMp);
  const cfg = resolveCustomFareConfig(draftMp);
  const origBase = origMp.baseFare ?? orig.baseFare ?? 3.35;
  const draftBase = draftMp.baseFare ?? draft.baseFare ?? 3.35;
  const concSettings = resolveConcessionSettings(draft.concessionSettings);
  const anyConc = hasAnyConcessionEnabled(concSettings);
  const concRates = resolveConcessionRates(draftMp, 'custom');

  const hasWeekly = draft.passPolicy === 'weekly' || draft.passPolicy === 'both';
  const hasMonthly = draft.passPolicy === 'monthly' || draft.passPolicy === 'both';
  const anyPassOrCap =
    draft.dayPassEnabled ||
    hasWeekly ||
    hasMonthly ||
    Boolean(draft.annualPassEnabled) ||
    draft.fareCapMode !== 'none';

  const isCustomActiveOrDraft =
    editMode || orig.activeFareModel === 'custom' || draft.activeFareModel === 'custom';

  const patchCustom = (
    cfgPatch?: Partial<CustomFareConfig>,
    pricePatch?: Partial<typeof draftMp>
  ) => {
    onUpdateDraft((prev) => {
      const prevMp = prev.fareModelPricing.custom || {};
      const prevCfg = resolveCustomFareConfig(prevMp);
      const nextCfg: CustomFareConfig = { ...prevCfg, ...(cfgPatch || {}) };
      const nextMp = { ...prevMp, ...(pricePatch || {}), customConfig: nextCfg };
      return {
        ...prev,
        activeFareModel: 'custom',
        ...(pricePatch?.baseFare !== undefined ? { baseFare: pricePatch.baseFare } : {}),
        ...(pricePatch?.dayPassPrice !== undefined ? { dayPassPrice: pricePatch.dayPassPrice } : {}),
        ...(pricePatch?.weeklyPassPrice !== undefined ? { weeklyPassPrice: pricePatch.weeklyPassPrice } : {}),
        ...(pricePatch?.monthlyPassPrice !== undefined ? { monthlyPassPrice: pricePatch.monthlyPassPrice } : {}),
        ...(pricePatch?.annualPassPrice !== undefined ? { annualPassPrice: pricePatch.annualPassPrice } : {}),
        ...(pricePatch?.fareCapValue !== undefined ? { fareCapValue: pricePatch.fareCapValue } : {}),
        fareModelPricing: {
          ...prev.fareModelPricing,
          custom: nextMp,
        },
      };
    });
  };

  // Page 1: Calm static Base Fare + Optional Clause Checklist + Prepare this model trigger
  if (section === 'checklist') {
    const savedName = (origCfg.name || '').trim();
    const pageTitle =
      orig.activeFareModel === 'custom' && !editMode && savedName
        ? `${savedName} — Custom`
        : 'Custom Model';
    return (
      <div className="flex-1 min-h-0 flex flex-col gap-1.5 overflow-hidden">
        <div className={`border-b-2 border-stone-900 pb-0.5 ${hdrPad} shrink-0 flex items-center gap-1.5`}>
          <h3 className="text-[13.5px] font-extrabold text-stone-950 tracking-tight leading-tight truncate">
            {pageTitle}
          </h3>
          {orig.activeFareModel === 'custom' && (
            <span className="shrink-0 px-1 py-[1px] border border-stone-900 text-[7.5px] font-extrabold uppercase tracking-wider">
              In Use
            </span>
          )}
        </div>

        <div className="border-b border-stone-600/70 pb-1 shrink-0">
          <FarePaperNumberField
            fieldKey="custom_base"
            label="Adult Base Fare"
            sublabel="Required starting fare"
            prefix="$"
            value={draftBase}
            originalValue={origBase}
            editMode={editMode}
            min={0.5}
            max={12}
            decimals={2}
            compact
            scrubFlash={flashKey === 'custom_base'}
            onChange={(v) => patchCustom(undefined, { baseFare: v })}
          />
        </div>

        <div className="flex-1 min-h-0 overflow-hidden flex flex-col gap-1.5">
          <FarePaperSectionTitle>Optional Clauses</FarePaperSectionTitle>

          <div className="grid grid-cols-2 gap-x-2 gap-y-0.5">
            <FareInkCheckbox
              fieldKey="custom_clause_shorthop"
              label="Short-Hop"
              sublabel="Timed local fare"
              checked={cfg.shortHopEnabled}
              originalChecked={origCfg.shortHopEnabled}
              editMode={editMode}
              onToggle={() => patchCustom({ shortHopEnabled: !cfg.shortHopEnabled })}
            />

            <FareInkCheckbox
              fieldKey="custom_clause_conc"
              label="Reduced Fares"
              sublabel={anyConc ? 'Age & ID rates' : 'Off in General'}
              checked={anyConc && cfg.concessionsEnabled}
              originalChecked={anyConc && origCfg.concessionsEnabled}
              editMode={editMode && anyConc}
              onToggle={() => {
                if (!anyConc) return;
                patchCustom({ concessionsEnabled: !cfg.concessionsEnabled });
              }}
            />

            <FareInkCheckbox
              fieldKey="custom_clause_passes"
              label="Passes & Caps"
              sublabel={anyPassOrCap ? 'Pass/cap prices' : 'Off in General'}
              checked={anyPassOrCap && cfg.passesEnabled}
              originalChecked={anyPassOrCap && origCfg.passesEnabled}
              editMode={editMode && anyPassOrCap}
              onToggle={() => {
                if (!anyPassOrCap) return;
                patchCustom({ passesEnabled: !cfg.passesEnabled });
              }}
            />

            <FareInkCheckbox
              fieldKey="custom_clause_distance"
              label="Distance Rate"
              sublabel="Per-tile charge"
              checked={cfg.distanceEnabled}
              originalChecked={origCfg.distanceEnabled}
              editMode={editMode}
              onToggle={() => patchCustom({ distanceEnabled: !cfg.distanceEnabled })}
            />

            <FareInkCheckbox
              fieldKey="custom_clause_modes"
              label="Mode Rates"
              sublabel="Bus / rail mult."
              checked={cfg.modeMultipliersEnabled}
              originalChecked={origCfg.modeMultipliersEnabled}
              editMode={editMode}
              onToggle={() => patchCustom({ modeMultipliersEnabled: !cfg.modeMultipliersEnabled })}
            />

            <FareInkCheckbox
              fieldKey="custom_clause_peak"
              label="Peak / Off-Peak"
              sublabel="Rush & quiet %"
              checked={cfg.peakEnabled}
              originalChecked={origCfg.peakEnabled}
              editMode={editMode}
              onToggle={() => patchCustom({ peakEnabled: !cfg.peakEnabled })}
            />

            <div className="col-span-2">
              <FareInkCheckbox
                fieldKey="custom_clause_zones"
                label="City Zones"
                sublabel="Rings or neighbourhood grid"
                inlineSublabel
                checked={cfg.zonesEnabled}
                originalChecked={origCfg.zonesEnabled}
                editMode={editMode}
                onToggle={() => {
                  const next = !cfg.zonesEnabled;
                  patchCustom({
                    zonesEnabled: next,
                    activeZoneMode: next
                      ? cfg.activeZoneMode === 'none'
                        ? 'rings'
                        : cfg.activeZoneMode
                      : 'none',
                  });
                }}
              />
            </div>
          </div>

          <div className="mt-auto border border-stone-700/80 bg-stone-900/[0.03] px-1.5 py-0.5 rounded-[2px] flex items-center justify-between gap-1.5 shrink-0">
            <div className="min-w-0 flex-1">
              <FareInkCheckbox
                fieldKey="custom_prepare"
                label="Prepare this model"
                sublabel={
                  editMode
                    ? bookletSheetCount > 0
                      ? `Stapled packet (${bookletSheetCount} worksheet${bookletSheetCount === 1 ? '' : 's'})`
                      : 'Opens the stapled sign-off packet'
                    : orig.activeFareModel === 'custom'
                    ? 'Bound into notebook below'
                    : 'Enter edit mode to prepare a booklet'
                }
                checked={modelPrepared || (orig.activeFareModel === 'custom' && !editMode)}
                originalChecked={orig.activeFareModel === 'custom'}
                editMode={editMode}
                onToggle={() => onTogglePrepare?.()}
              />
            </div>
            {(modelPrepared || editMode) && onOpenBooklet && (
              <button
                type="button"
                data-allow-view-click="true"
                onClick={onOpenBooklet}
                className="shrink-0 px-2 py-1 rounded-[2px] border border-stone-800 bg-[#fffdf7] hover:bg-amber-50 text-[8px] font-extrabold uppercase tracking-wider text-stone-950 shadow-sm cursor-pointer"
              >
                Open Booklet
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Conditional Page: Short-Hop Quick Ticket
  if (section === 'short_hop') {
    return (
      <div className="flex-1 min-h-0 flex flex-col gap-1.5 overflow-hidden">
        <div className={`border-b-2 border-stone-900 pb-0.5 ${hdrPad} shrink-0`}>
          <h3 className="text-[13.5px] font-extrabold text-stone-950 tracking-tight leading-tight truncate">
            Short-Hop Quick Ticket
          </h3>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto pr-0.5 space-y-2 pt-0.5">
          <p className="text-[9.5px] text-stone-600 leading-snug">
            Discounted single-trip ticket for quick local errands within a shorter time window.
          </p>

          <FarePaperNumberField
            fieldKey="custom_shorthop_price"
            label="Ticket Price"
            sublabel="Must stay below Adult Base Fare"
            prefix="$"
            value={cfg.shortHopPrice}
            originalValue={origCfg.shortHopPrice}
            editMode={editMode}
            min={0.5}
            max={10}
            decimals={2}
            onChange={(v) => patchCustom({ shortHopPrice: v })}
          />

          <FarePaperNumberField
            fieldKey="custom_shorthop_mins"
            label="Time Window"
            sublabel="Allowed trip duration (15–60 min)"
            suffix=" min"
            value={cfg.shortHopMinutes}
            originalValue={origCfg.shortHopMinutes}
            editMode={editMode}
            min={15}
            max={60}
            step={5}
            decimals={0}
            onChange={(v) => patchCustom({ shortHopMinutes: clampZurichShortHopMinutes(v) })}
          />
        </div>
      </div>
    );
  }

  // Conditional Page: Special / Concession Rates
  if (section === 'concessions') {
    const isFlat = concSettings.pricingMode === 'flat';
    const updateConcRate = <K extends keyof typeof concRates>(k: K, v: (typeof concRates)[K]) => {
      onUpdateDraft((prev) => ({
        ...prev,
        activeFareModel: 'custom',
        fareModelPricing: {
          ...prev.fareModelPricing,
          custom: {
            ...(prev.fareModelPricing.custom || {}),
            concessions: {
              ...resolveConcessionRates(prev.fareModelPricing.custom, 'custom'),
              [k]: v,
            },
          },
        },
      }));
    };
    const items = [
      { on: concSettings.childEnabled, lbl: 'Child', age: `0–${concRates.childMaxAge}`, freeKey: 'childFree' as const, valKey: isFlat ? ('childFlatFare' as const) : ('childPctOff' as const), ageKey: 'childMaxAge' as const },
      { on: concSettings.youthEnabled, lbl: 'Youth', age: `${concRates.childMaxAge + 1}–${concRates.youthMaxAge}`, freeKey: 'youthFree' as const, valKey: isFlat ? ('youthFlatFare' as const) : ('youthPctOff' as const), ageKey: 'youthMaxAge' as const },
      { on: concSettings.postSecondaryEnabled, lbl: 'Post-Sec', age: 'Valid ID', freeKey: 'postSecFree' as const, valKey: isFlat ? ('postSecFlatFare' as const) : ('postSecPctOff' as const) },
      { on: concSettings.seniorEnabled, lbl: 'Senior', age: `${concRates.seniorMinAge}+`, freeKey: 'seniorFree' as const, valKey: isFlat ? ('seniorFlatFare' as const) : ('seniorPctOff' as const), ageKey: 'seniorMinAge' as const },
    ].filter((i) => i.on);

    return (
      <div className="flex-1 min-h-0 flex flex-col gap-1.5 overflow-hidden">
        <div className={`border-b-2 border-stone-900 pb-0.5 ${hdrPad} shrink-0`}>
          <h3 className="text-[13.5px] font-extrabold text-stone-950 tracking-tight leading-tight truncate">
            Custom Reduced Fares
          </h3>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto pr-0.5 space-y-2 pt-0.5">
          <p className="text-[9.5px] text-stone-600 leading-snug">
            Age cutoffs and {isFlat ? 'flat fares' : '% discounts'} for groups enabled on the General tab.
          </p>

          <div className="grid grid-cols-[minmax(0,1fr)_48px_42px_56px] items-center gap-1 border-b border-stone-500/60 pb-0.5 text-[8px] font-extrabold uppercase tracking-wider text-stone-600">
            <span>Group</span>
            <span className="text-right">Age</span>
            <span className="text-center">Free</span>
            <span className="text-right">{isFlat ? 'Fare ($)' : 'Off (%)'}</span>
          </div>

          <div className="space-y-1.5 text-[10px]">
            {items.map((r) => {
              const isFree = concRates[r.freeKey];
              return (
                <div key={r.lbl} className="grid grid-cols-[minmax(0,1fr)_48px_42px_56px] items-center gap-1 border-b border-dashed border-stone-400/50 pb-1">
                  <span className="font-bold text-stone-900 truncate">
                    {r.lbl} <span className="font-normal text-[8.5px] text-stone-500">{r.age}</span>
                  </span>
                  {r.ageKey ? (
                    <input
                      type="number"
                      disabled={!editMode}
                      min={r.ageKey === 'seniorMinAge' ? 50 : r.ageKey === 'youthMaxAge' ? 6 : 1}
                      max={r.ageKey === 'seniorMinAge' ? 80 : r.ageKey === 'youthMaxAge' ? 25 : 16}
                      value={concRates[r.ageKey]}
                      onChange={(e) => {
                        const n = parseInt(e.target.value, 10);
                        if (Number.isFinite(n)) updateConcRate(r.ageKey!, n);
                      }}
                      className={`w-full bg-transparent text-right border-b text-[10.5px] px-0.5 focus:outline-none ${
                        editMode ? 'font-handwriting text-[#1d4ed8] border-[#1d4ed8]/70 font-bold' : 'font-mono-num border-stone-400'
                      }`}
                    />
                  ) : (
                    <span className="text-[8.5px] text-right font-mono-num text-stone-500">ID</span>
                  )}
                  <button
                    type="button"
                    disabled={!editMode}
                    onClick={() => updateConcRate(r.freeKey, !isFree)}
                    className={`px-1 py-[1px] rounded-[2px] border text-[7.5px] font-extrabold uppercase ${
                      isFree ? 'border-[#1d4ed8] bg-[#fef08a]/85 text-[#1d4ed8]' : 'border-stone-400 text-stone-600'
                    }`}
                  >
                    Free
                  </button>
                  {isFree ? (
                    <span className="text-right font-mono-num text-[9.5px] font-bold text-stone-500">$0.00</span>
                  ) : (
                    <input
                      type="number"
                      step={isFlat ? 0.05 : 5}
                      disabled={!editMode}
                      min={isFlat ? 0.05 : 5}
                      max={isFlat ? 15 : 95}
                      value={concRates[r.valKey]}
                      onChange={(e) => {
                        const n = parseFloat(e.target.value);
                        if (Number.isFinite(n)) updateConcRate(r.valKey, n);
                      }}
                      className={`w-full bg-transparent text-right border-b text-[10.5px] px-0.5 focus:outline-none ${
                        editMode ? 'font-handwriting text-[#1d4ed8] border-[#1d4ed8]/70 font-bold' : 'font-mono-num border-stone-400'
                      }`}
                    />
                  )}
                </div>
              );
            })}
          </div>

          {concSettings.passesEnabled && (
            <div className="flex items-center justify-between text-[9.5px] pt-1 border-t border-stone-400/50">
              <span className="font-semibold text-stone-800">Reduced-Fare Pass Discount %</span>
              <input
                type="number"
                disabled={!editMode}
                min={0}
                max={90}
                step={5}
                value={concRates.passDiscountPct}
                onChange={(e) => {
                  const n = parseInt(e.target.value, 10);
                  if (Number.isFinite(n)) updateConcRate('passDiscountPct', n);
                }}
                className={`w-14 bg-transparent text-right border-b px-0.5 focus:outline-none ${
                  editMode ? 'font-handwriting text-[#1d4ed8] border-[#1d4ed8]/70 font-bold' : 'font-mono-num border-stone-400'
                }`}
              />
            </div>
          )}
        </div>
      </div>
    );
  }

  // Conditional Page: Passes & Fare Capping
  if (section === 'passes') {
    return (
      <div className="flex-1 min-h-0 flex flex-col gap-1.5 overflow-hidden">
        <div className={`border-b-2 border-stone-900 pb-0.5 ${hdrPad} shrink-0`}>
          <h3 className="text-[13.5px] font-extrabold text-stone-950 tracking-tight leading-tight truncate">
            Passes &amp; Fare Capping
          </h3>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto pr-0.5 space-y-1.5 pt-0.5">
          <p className="text-[9.5px] text-stone-600 leading-snug">
            Prices for pass products and fare caps enabled on the General tab.
          </p>

          <div className="grid grid-cols-2 gap-x-2.5 gap-y-1">
            {draft.dayPassEnabled && (
              <FarePaperNumberField
                fieldKey="custom_day"
                label="Day Pass"
                prefix="$"
                value={draftMp.dayPassPrice ?? draft.dayPassPrice}
                originalValue={origMp.dayPassPrice ?? orig.dayPassPrice}
                editMode={editMode}
                min={2}
                max={40}
                decimals={2}
                compact
                onChange={(v) => patchCustom(undefined, { dayPassPrice: v })}
              />
            )}
            {hasWeekly && (
              <FarePaperNumberField
                fieldKey="custom_weekly"
                label="Weekly Pass"
                prefix="$"
                value={draftMp.weeklyPassPrice ?? draft.weeklyPassPrice}
                originalValue={origMp.weeklyPassPrice ?? orig.weeklyPassPrice}
                editMode={editMode}
                min={8}
                max={150}
                decimals={2}
                compact
                onChange={(v) => patchCustom(undefined, { weeklyPassPrice: v })}
              />
            )}
            {hasMonthly && (
              <FarePaperNumberField
                fieldKey="custom_monthly"
                label="Monthly Pass"
                prefix="$"
                value={draftMp.monthlyPassPrice ?? draft.monthlyPassPrice}
                originalValue={origMp.monthlyPassPrice ?? orig.monthlyPassPrice}
                editMode={editMode}
                min={30}
                max={400}
                decimals={2}
                compact
                onChange={(v) => patchCustom(undefined, { monthlyPassPrice: v })}
              />
            )}
            {Boolean(draft.annualPassEnabled) && (
              <FarePaperNumberField
                fieldKey="custom_annual"
                label="Annual Pass"
                prefix="$"
                value={draftMp.annualPassPrice ?? draft.annualPassPrice ?? 1480}
                originalValue={origMp.annualPassPrice ?? orig.annualPassPrice ?? 1480}
                editMode={editMode}
                min={200}
                max={5000}
                decimals={0}
                compact
                onChange={(v) => patchCustom(undefined, { annualPassPrice: v })}
              />
            )}
          </div>

          {draft.fareCapMode !== 'none' && draft.fareCapMode !== 'monthly_tiered' && (
            <div className="pt-1 border-t border-dashed border-stone-400/70">
              <FarePaperNumberField
                fieldKey="custom_cap"
                label={draft.fareCapMode.endsWith('_rides') ? 'Ride Cap Threshold' : 'Spend Cap Limit'}
                prefix={draft.fareCapMode.endsWith('_rides') ? '' : '$'}
                suffix={draft.fareCapMode.endsWith('_rides') ? ' rides' : ''}
                value={draftMp.fareCapValue ?? draft.fareCapValue}
                originalValue={origMp.fareCapValue ?? orig.fareCapValue}
                editMode={editMode}
                min={draft.fareCapMode.endsWith('_rides') ? 4 : 15}
                max={draft.fareCapMode.endsWith('_rides') ? 120 : 400}
                decimals={draft.fareCapMode.endsWith('_rides') ? 0 : 2}
                compact
                onChange={(v) => patchCustom(undefined, { fareCapValue: v })}
              />
            </div>
          )}
        </div>
      </div>
    );
  }

  // Conditional Page: Static Modifiers (only checked Distance / Mode / Peak blocks shown)
  if (section === 'modifiers') {
    const busM = draftMp.busMultiplier ?? 1.0;
    const scM = draftMp.streetcarMultiplier ?? 1.05;
    const lrtM = draftMp.lrtMultiplier ?? 1.25;
    const subM = draftMp.subwayMultiplier ?? 1.45;
    const rate = draftMp.perTileRate ?? 0.08;
    const peakPct = draftMp.peakSurchargePct ?? 20;
    const offPct = draftMp.offPeakDiscountPct ?? 15;

    return (
      <div className="flex-1 min-h-0 flex flex-col gap-1.5 overflow-hidden">
        <div className={`border-b-2 border-stone-900 pb-0.5 ${hdrPad} shrink-0`}>
          <h3 className="text-[13.5px] font-extrabold text-stone-950 tracking-tight leading-tight truncate">
            Fare Modifiers
          </h3>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto pr-0.5 space-y-2.5 pt-0.5">
          {cfg.distanceEnabled && (
            <div className="space-y-1">
              <FarePaperSectionTitle>Distance-Based Rate</FarePaperSectionTitle>
              <FarePaperNumberField
                fieldKey="custom_perTileRate"
                label="Per-Tile Rate"
                sublabel="Added at tap-off (~85 m/tile)"
                prefix="$"
                value={rate}
                originalValue={origMp.perTileRate ?? 0.08}
                editMode={editMode}
                min={0.01}
                max={0.5}
                decimals={2}
                compact
                onChange={(v) => patchCustom(undefined, { perTileRate: v })}
              />
            </div>
          )}

          {cfg.modeMultipliersEnabled && (
            <div className="space-y-1">
              <FarePaperSectionTitle>Mode Multipliers</FarePaperSectionTitle>
              <div className="grid grid-cols-2 gap-x-2.5 gap-y-0.5">
                <FarePaperNumberField fieldKey="custom_busM" label="Bus" suffix="×" value={busM} originalValue={origMp.busMultiplier ?? 1} editMode={editMode} min={0.5} max={2} decimals={2} compact onChange={(v) => patchCustom(undefined, { busMultiplier: v })} />
                <FarePaperNumberField fieldKey="custom_scM" label="Streetcar" suffix="×" value={scM} originalValue={origMp.streetcarMultiplier ?? 1.05} editMode={editMode} min={0.5} max={2} decimals={2} compact onChange={(v) => patchCustom(undefined, { streetcarMultiplier: v })} />
                <FarePaperNumberField fieldKey="custom_lrtM" label="Light Rail" suffix="×" value={lrtM} originalValue={origMp.lrtMultiplier ?? 1.25} editMode={editMode} min={0.7} max={2.5} decimals={2} compact onChange={(v) => patchCustom(undefined, { lrtMultiplier: v })} />
                <FarePaperNumberField fieldKey="custom_subM" label="Subway" suffix="×" value={subM} originalValue={origMp.subwayMultiplier ?? 1.45} editMode={editMode} min={0.8} max={3} decimals={2} compact onChange={(v) => patchCustom(undefined, { subwayMultiplier: v })} />
              </div>
            </div>
          )}

          {cfg.peakEnabled && (
            <div className="space-y-1">
              <FarePaperSectionTitle>Peak / Off-Peak Pricing</FarePaperSectionTitle>
              <div className="grid grid-cols-2 gap-x-2.5">
                <FarePaperNumberField fieldKey="custom_peakPct" label="Peak +" suffix="%" value={peakPct} originalValue={origMp.peakSurchargePct ?? 20} editMode={editMode} min={0} max={60} decimals={0} compact onChange={(v) => patchCustom(undefined, { peakSurchargePct: v })} />
                <FarePaperNumberField fieldKey="custom_offPct" label="Off-Peak −" suffix="%" value={offPct} originalValue={origMp.offPeakDiscountPct ?? 15} editMode={editMode} min={0} max={50} decimals={0} compact onChange={(v) => patchCustom(undefined, { offPeakDiscountPct: v })} />
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // Conditional Page: Zones & Connections (always open & static)
  if (section === 'zones') {
    const ringCount = Math.max(3, Math.min(5, Math.round(cfg.ringCountCache ?? 4)));
    const ringRadii = normalizeLondonRadii(cfg.ringRadiiCache, ringCount);
    const gridCount = clampZurichZoneCount(cfg.gridCountCache ?? 4);
    const gridAssign = normalizeZurichAssignments(cfg.gridAssignmentsCache, gameState, gridCount, true);
    const gridPrem = normalizeZurichPremiumZones(cfg.gridPremiumZonesCache, undefined, gridCount);

    if (zoneMapModeOpen) {
      return (
        <div className="flex-1 min-h-0 flex flex-col gap-1 overflow-hidden">
          <div className="flex items-center justify-between gap-1 shrink-0 pr-12">
            <div className="flex items-center gap-1 text-[8px] font-extrabold uppercase">
              {(['rings', 'neighbourhoods'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  disabled={!editMode}
                  onClick={() => patchCustom({ activeZoneMode: m })}
                  className={`px-1.5 py-[2px] rounded-[2px] border cursor-pointer ${
                    cfg.activeZoneMode === m
                      ? 'border-stone-900 bg-stone-900 text-[#faf6ed]'
                      : 'border-stone-400 text-stone-600'
                  }`}
                >
                  {m === 'rings' ? 'Rings' : 'Grid'}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setZoneMapModeOpen(false)}
              className="px-1.5 py-[2px] rounded-[2px] border border-stone-700 bg-white text-[8px] font-extrabold uppercase text-stone-900 cursor-pointer"
            >
              Zone Rules
            </button>
          </div>
          <div className="flex-1 min-h-0 overflow-hidden">
            {cfg.activeZoneMode === 'rings' ? (
              <FareLondonMap
                gameState={gameState}
                zoneCount={ringCount}
                liveRadii={normalizeLondonRadii(origCfg.ringRadiiCache, ringCount)}
                draftRadii={ringRadii}
                editMode={editMode}
                isDirty
                onChangeZoneCount={(n) =>
                  patchCustom({ ringCountCache: n, ringRadiiCache: getDefaultLondonRadii(n) })
                }
                onChangeRadii={(r) => patchCustom({ ringRadiiCache: normalizeLondonRadii(r, ringCount) })}
                onPreviewOnMap={() => onPreviewLondonMap?.()}
                showRingOverlay={showLondonRingOverlay}
                onToggleRingOverlay={onToggleLondonRingOverlay}
              />
            ) : (
              <FareZurichMap
                gameState={gameState}
                zoneCount={gridCount}
                liveAssignments={normalizeZurichAssignments(origCfg.gridAssignmentsCache, gameState, gridCount, false)}
                draftAssignments={gridAssign}
                premiumZones={gridPrem}
                editMode={editMode}
                isDirty
                onChangeCustomZones={(n, assign, prem) => {
                  const zc = clampZurichZoneCount(n);
                  patchCustom({
                    gridCountCache: zc,
                    gridCoreWardIdCache: getZurichCoreWardId(gameState),
                    gridAssignmentsCache: { ...assign },
                    gridPremiumZonesCache: prem !== undefined ? normalizeZurichPremiumZones(prem, undefined, zc) : gridPrem,
                  });
                }}
                onChangePremiumZones={(prem) =>
                  patchCustom({ gridPremiumZonesCache: normalizeZurichPremiumZones(prem, undefined, gridCount) })
                }
                onPreviewOnMap={() => onPreviewZurichMap?.()}
                showZoneOverlay={showZurichZoneOverlay}
                onToggleZoneOverlay={onToggleZurichZoneOverlay}
                onNotify={onNotify}
              />
            )}
          </div>
        </div>
      );
    }

    const modeChips: { k: CustomModeKey; label: string }[] = [
      { k: 'bus', label: 'Bus' },
      { k: 'streetcar', label: 'SC' },
      { k: 'lrt', label: 'LRT' },
      { k: 'subway', label: 'Sub' },
    ];

    return (
      <div className="flex-1 min-h-0 flex flex-col gap-1.5 overflow-hidden">
        <div className={`border-b-2 border-stone-900 pb-0.5 ${hdrPad} shrink-0`}>
          <h3 className="text-[13.5px] font-extrabold text-stone-950 tracking-tight leading-tight truncate">
            Zones &amp; Connections
          </h3>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto pr-0.5 space-y-1.5 pt-0.5">
          <div className="flex items-center justify-between gap-1.5">
            <div className="flex items-center gap-1">
              {(['rings', 'neighbourhoods'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  disabled={!editMode}
                  onClick={() => patchCustom({ activeZoneMode: m })}
                  className={`px-2 py-[3px] rounded-[2px] border text-[8.5px] font-extrabold uppercase cursor-pointer ${
                    cfg.activeZoneMode === m
                      ? editMode
                        ? 'border-[#1d4ed8] bg-[#fef08a]/85 text-[#1d4ed8]'
                        : 'border-stone-900 bg-stone-900 text-[#faf6ed]'
                      : 'border-stone-400 text-stone-600'
                  }`}
                >
                  {m === 'rings' ? 'Rings' : 'Neighbourhoods'}
                </button>
              ))}
            </div>
            <button
              type="button"
              data-allow-view-click="true"
              onClick={() => setZoneMapModeOpen(true)}
              className="px-2 py-[3px] rounded-[2px] border border-stone-800 bg-white text-[8px] font-extrabold uppercase text-stone-950 cursor-pointer hover:bg-stone-100"
            >
              Open Map
            </button>
          </div>

          <p className="text-[8.5px] italic text-stone-500 leading-tight">
            {cfg.activeZoneMode === 'neighbourhoods'
              ? `Grid (${gridCount} zones) · unused Rings cleared on Stamp`
              : `Rings (${ringCount} zones) · unused Grid cleared on Stamp`}
          </p>

          <FarePaperNumberField
            fieldKey="custom_zoneFee"
            label="Zone Connection Fee"
            sublabel="Added per extra zone crossed"
            prefix="$"
            value={cfg.zoneConnectionFee}
            originalValue={origCfg.zoneConnectionFee}
            editMode={editMode}
            min={0.25}
            max={8}
            decimals={2}
            compact
            onChange={(v) => patchCustom({ zoneConnectionFee: v })}
          />

          {cfg.modeMultipliersEnabled ? (
            <div className="space-y-[2px]">
              <div className="text-[8.5px] font-bold text-stone-700">Zone fee applies to:</div>
              <div className="grid grid-cols-4 gap-1">
                {modeChips.map((m) => {
                  const on = cfg.zoneAppliesToModes[m.k];
                  return (
                    <button
                      key={m.k}
                      type="button"
                      disabled={!editMode}
                      onClick={() =>
                        patchCustom({
                          zoneAppliesToModes: { ...cfg.zoneAppliesToModes, [m.k]: !on },
                        })
                      }
                      className={`py-[2px] rounded-[2px] border text-[8px] font-extrabold uppercase cursor-pointer ${
                        on
                          ? editMode
                            ? 'border-[#1d4ed8] bg-[#fef08a]/85 text-[#1d4ed8]'
                            : 'border-stone-900 bg-stone-900 text-[#faf6ed]'
                          : 'border-stone-400/70 text-stone-500'
                      }`}
                    >
                      {m.label}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <FareInkCheckbox
              fieldKey="custom_flatBus"
              label="Flat Bus Fare"
              sublabel="Buses ignore zone charges"
              inlineSublabel
              checked={cfg.flatBusWhenNoMult}
              originalChecked={origCfg.flatBusWhenNoMult}
              editMode={editMode}
              onToggle={() => patchCustom({ flatBusWhenNoMult: !cfg.flatBusWhenNoMult })}
            />
          )}

          <div className="border-t border-dashed border-stone-400/70 pt-1 space-y-1">
            <FareInkCheckbox
              fieldKey="custom_prem"
              label="Premium Zones ★"
              checked={cfg.premiumZonesEnabled}
              originalChecked={origCfg.premiumZonesEnabled}
              editMode={editMode}
              onToggle={() => patchCustom({ premiumZonesEnabled: !cfg.premiumZonesEnabled })}
            />
            {cfg.premiumZonesEnabled && (
              <div className="pl-4 space-y-1">
                <div className="flex items-center gap-1.5 text-[8px] font-bold">
                  <button
                    type="button"
                    disabled={!editMode}
                    onClick={() => patchCustom({ premiumZoneSurchargeMode: 'extra_zone' })}
                    className={`px-1.5 py-[1px] rounded-[2px] border cursor-pointer ${
                      cfg.premiumZoneSurchargeMode === 'extra_zone'
                        ? 'border-stone-900 bg-stone-900 text-[#faf6ed]'
                        : 'border-stone-400 text-stone-600'
                    }`}
                  >
                    +1 Zone
                  </button>
                  <button
                    type="button"
                    disabled={!editMode}
                    onClick={() => patchCustom({ premiumZoneSurchargeMode: 'flat_fee' })}
                    className={`px-1.5 py-[1px] rounded-[2px] border cursor-pointer ${
                      cfg.premiumZoneSurchargeMode === 'flat_fee'
                        ? 'border-stone-900 bg-stone-900 text-[#faf6ed]'
                        : 'border-stone-400 text-stone-600'
                    }`}
                  >
                    Flat $ Fee
                  </button>
                  <span className="ml-auto inline-flex items-center gap-0.5 text-amber-700 text-[8px]">
                    <Star className="w-2.5 h-2.5 fill-amber-400" />
                    {cfg.activeZoneMode === 'neighbourhoods' ? `${gridPrem.length} ★` : 'Z1 ★'}
                  </span>
                </div>
                {cfg.premiumZoneSurchargeMode === 'flat_fee' && (
                  <FarePaperNumberField
                    fieldKey="custom_premFee"
                    label="Premium Surcharge"
                    prefix="$"
                    value={cfg.premiumZoneFlatFee}
                    originalValue={origCfg.premiumZoneFlatFee}
                    editMode={editMode}
                    min={0.25}
                    max={8}
                    decimals={2}
                    compact
                    onChange={(v) => patchCustom({ premiumZoneFlatFee: v })}
                  />
                )}
                <FareInkCheckbox
                  fieldKey="custom_premPass"
                  label="Premium Zone Pass Add-on"
                  checked={cfg.premiumPassEnabled}
                  originalChecked={origCfg.premiumPassEnabled}
                  editMode={editMode}
                  onToggle={() => patchCustom({ premiumPassEnabled: !cfg.premiumPassEnabled })}
                />
                {cfg.premiumPassEnabled && (
                  <div className="pl-4">
                    <FarePaperNumberField
                      fieldKey="custom_premPassPrice"
                      label="Add-on Price"
                      prefix="$"
                      value={cfg.premiumPassAddonPrice}
                      originalValue={origCfg.premiumPassAddonPrice}
                      editMode={editMode}
                      min={2}
                      max={100}
                      decimals={2}
                      compact
                      onChange={(v) => patchCustom({ premiumPassAddonPrice: v })}
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Final Page: Dual Ideal Paperclips Receipt Stack + Model Name above Stamp Box (edit mode) + Conflict Notes
  const { blockers, warnings } = validateCustomFareScheme(draft, gameState);
  const slips = isCustomActiveOrDraft
    ? buildCustomReceiptDeck(draft, gameState, riderGroup)
    : [];

  const handleApplyFix = (fixKey: NonNullable<(typeof blockers)[number]['fixKey']>) => {
    if (fixKey === 'fix_roll_name') {
      patchCustom({ name: rollSassySchemeName(cfg.name) });
    } else if (fixKey === 'fix_short_hop') {
      patchCustom({ shortHopPrice: Math.max(0.5, Math.round(draftBase * 0.8 * 20) / 20) });
    } else if (fixKey === 'fix_day_pass') {
      patchCustom(undefined, { dayPassPrice: Math.round(draftBase * 3.5 * 4) / 4 });
    } else if (fixKey === 'fix_distance_halve') {
      const next = Math.max(0.01, Math.round(((draftMp.perTileRate ?? 0.08) / 2) * 100) / 100);
      patchCustom(undefined, { perTileRate: next });
    } else if (fixKey === 'fix_timed_transfer') {
      onUpdateDraft((prev) => ({ ...prev, transferPolicy: 'timed2h' }));
    } else if (fixKey === 'fix_zone_bus_on') {
      patchCustom({
        zoneAppliesToModes: { bus: false, streetcar: true, lrt: true, subway: true },
      });
    }
  };

  return (
    <FareClippedReceiptPage
      title="Sample Receipts & Sign-Off"
      isActiveOrDraft={isCustomActiveOrDraft}
      slips={slips}
      dualClips
      onPullSlip={onPullReceiptSlip}
      schemeName={cfg.name}
      originalSchemeName={origCfg.name}
      editMode={editMode}
      onChangeSchemeName={(n) => patchCustom({ name: n })}
      onRollSchemeName={() => patchCustom({ name: rollSassySchemeName(cfg.name) })}
      blockers={editMode ? blockers : []}
      warnings={editMode ? warnings : []}
      onApplyFix={handleApplyFix}
    />
  );
};
