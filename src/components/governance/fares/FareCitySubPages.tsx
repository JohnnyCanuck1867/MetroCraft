import React from 'react';
import { FareModelPricing, FareNotebookSnapshot, GameState } from '../../../types/game';
import {
  Batch1FareModelId,
  FARE_MODEL_PRESETS,
  LUX_BASE_GRANT_PER_RIDER,
  areZurichAssignmentsEqual,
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

interface FareCityConcessionsPageProps {
  modelId: Batch1FareModelId;
  origP: FareModelPricing;
  draftP: FareModelPricing;
  draft: FareNotebookSnapshot;
  editMode: boolean;
  flashKey: string | null;
  onUpdateDraft: (fn: (prev: FareNotebookSnapshot) => FareNotebookSnapshot) => void;
}

export const FareCityConcessionsPage: React.FC<FareCityConcessionsPageProps> = ({
  modelId,
  origP,
  draftP,
  draft,
  editMode,
  flashKey,
  onUpdateDraft,
}) => {
  const preset = FARE_MODEL_PRESETS[modelId];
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
};

interface FareCityOverviewPageProps {
  modelId: Batch1FareModelId;
  isDraftActiveModel: boolean;
  isOrigActiveModel: boolean;
  editMode: boolean;
  flashKey: string | null;
  onActivateModel: (id: Batch1FareModelId) => void;
}

export const FareCityOverviewPage: React.FC<FareCityOverviewPageProps> = ({
  modelId,
  isDraftActiveModel,
  isOrigActiveModel,
  editMode,
  flashKey,
  onActivateModel,
}) => {
  const preset = FARE_MODEL_PRESETS[modelId];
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
};

interface FareLuxembourgSubsidyPageProps {
  gameState: GameState;
  draft: FareNotebookSnapshot;
}

export const FareLuxembourgSubsidyPage: React.FC<FareLuxembourgSubsidyPageProps> = ({
  gameState,
  draft,
}) => {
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
};

interface FareLondonZonePageProps {
  gameState: GameState;
  origP: FareModelPricing;
  draftP: FareModelPricing;
  editMode: boolean;
  onUpdateDraft: (fn: (prev: FareNotebookSnapshot) => FareNotebookSnapshot) => void;
  onPreviewLondonMap?: () => void;
  showLondonRingOverlay?: boolean;
  onToggleLondonRingOverlay?: () => void;
}

export const FareLondonZonePage: React.FC<FareLondonZonePageProps> = ({
  gameState,
  origP,
  draftP,
  editMode,
  onUpdateDraft,
  onPreviewLondonMap,
  showLondonRingOverlay,
  onToggleLondonRingOverlay,
}) => {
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
};

interface FareZurichZonePageProps {
  gameState: GameState;
  origP: FareModelPricing;
  draftP: FareModelPricing;
  editMode: boolean;
  onUpdateDraft: (fn: (prev: FareNotebookSnapshot) => FareNotebookSnapshot) => void;
  onPreviewZurichMap?: () => void;
  showZurichZoneOverlay?: boolean;
  onToggleZurichZoneOverlay?: () => void;
  onNotify?: (msg: string) => void;
}

export const FareZurichZonePage: React.FC<FareZurichZonePageProps> = ({
  gameState,
  origP,
  draftP,
  editMode,
  onUpdateDraft,
  onPreviewZurichMap,
  showZurichZoneOverlay,
  onToggleZurichZoneOverlay,
  onNotify,
}) => {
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
};
