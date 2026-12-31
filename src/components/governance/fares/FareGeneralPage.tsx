import React from 'react';
import {
  FareCapMode,
  FareChangeLogEntry,
  FareNotebookSnapshot,
  FareTransitionNotice,
  PassPolicy,
  PendingFareChange,
} from '../../../types/game';
import {
  TRANSITION_NOTICE_OPTIONS,
  computeEffectiveFareDay,
  formatGameDateShort,
  formatTransferWindow,
  isLuxNoticeLocked,
  isZurichCoFareLocked,
  parseTransferWindow,
  resolveConcessionSettings,
} from '../../../engine/fareModels';
import {
  FareInkCheckbox,
  FarePaperDurationField,
  FarePaperNumberField,
  FarePaperSectionTitle,
  FarePaperTextField,
  ScribblyBlueX,
} from './FareInkFields';

interface FareGeneralPageProps {
  page: number; // 1 = Payments & Passes, 2 = Transfers & Concessions, 3 = Caps & Notice Period
  currentDay: number;
  orig: FareNotebookSnapshot;
  draft: FareNotebookSnapshot;
  editMode: boolean;
  flashKey: string | null;
  pendingFareChange?: PendingFareChange | null;
  fareChangeLog?: FareChangeLogEntry[];
  onUpdateDraft: (fn: (prev: FareNotebookSnapshot) => FareNotebookSnapshot) => void;
  onCancelPending: () => void;
}

export const FareGeneralPage: React.FC<FareGeneralPageProps> = ({
  page,
  currentDay,
  orig,
  draft,
  editMode,
  flashKey,
  onUpdateDraft,
}) => {
  const origWeekly = orig.passPolicy === 'weekly' || orig.passPolicy === 'both';
  const origMonthly = orig.passPolicy === 'monthly' || orig.passPolicy === 'both';
  const draftWeekly = draft.passPolicy === 'weekly' || draft.passPolicy === 'both';
  const draftMonthly = draft.passPolicy === 'monthly' || draft.passPolicy === 'both';

  const togglePassPolicy = (nextWeekly: boolean, nextMonthly: boolean) => {
    const passPolicy: PassPolicy =
      nextWeekly && nextMonthly
        ? 'both'
        : nextWeekly
        ? 'weekly'
        : nextMonthly
        ? 'monthly'
        : 'none';
    onUpdateDraft((prev) => ({ ...prev, passPolicy }));
  };

  const togglePayment = (key: 'cash' | 'smartcard' | 'tapCard') => {
    onUpdateDraft((prev) => {
      const next = { ...prev.paymentMethods, [key]: !prev.paymentMethods[key] };
      if (!next.cash && !next.smartcard && !next.tapCard) {
        next.cash = true;
      }
      return { ...prev, paymentMethods: next };
    });
  };

  const effPreview = computeEffectiveFareDay(currentDay, draft.fareTransitionNotice);
  const capOptions: { id: FareCapMode; label: string; desc: string }[] = [
    { id: 'none', label: 'No Automatic Cap', desc: 'Riders pay per ride/pass' },
    { id: 'weekly_rides', label: 'Weekly Ride Cap', desc: 'Free after # paid rides in a week' },
    { id: 'weekly_spend', label: 'Weekly $ Spend Cap', desc: 'Free after $ cap in a week' },
    { id: 'monthly_rides', label: 'Monthly Ride Cap', desc: 'Free after # paid rides in a month' },
    { id: 'monthly_spend', label: 'Monthly $ Spend Cap', desc: 'Free after $ cap in a month' },
    { id: 'monthly_tiered', label: 'Tiered Monthly Discount', desc: '2-tier % off after $ spend in a month' },
  ];

  // Page 3: Fare Cap Type (6 options) side-by-side with Transition Notice (6 options)
  if (page === 3) {
    return (
      <div className="flex-1 min-h-0 flex flex-col gap-2 overflow-y-auto pr-0.5">
        <div className="border-b-2 border-stone-900 pb-0.5 pr-12 shrink-0">
          <h3 className="text-[13.5px] font-extrabold text-stone-950 tracking-tight leading-tight truncate">
            Caps &amp; Notice Period
          </h3>
        </div>

        <div className="grid grid-cols-[minmax(0,1.38fr)_minmax(0,0.82fr)] gap-2.5 items-start min-h-0">
          {/* Left column: Fare Cap Type */}
          <div
            data-fare-field="cap_mode"
            className={`min-w-0 ${flashKey === 'cap_mode' ? 'bg-pink-200/70 rounded-sm p-0.5' : ''}`}
          >
            <FarePaperSectionTitle>Fare Cap Type</FarePaperSectionTitle>
            <div className="space-y-1 pt-0.5">
              {capOptions.map((c) => {
                const isSelected = draft.fareCapMode === c.id;
                const wasOriginal = orig.fareCapMode === c.id;
                const superseded = editMode && wasOriginal && !isSelected;
                const newlyChosen = editMode && isSelected && !wasOriginal;
                const unchangedActive = editMode && isSelected && wasOriginal;

                return (
                  <button
                    key={c.id}
                    type="button"
                    disabled={!editMode}
                    onClick={() => onUpdateDraft((prev) => ({ ...prev, fareCapMode: c.id }))}
                    className={`w-full text-left flex items-start gap-2 py-[2px] px-0.5 rounded-sm ${
                      editMode ? 'cursor-pointer hover:bg-stone-900/[0.04]' : 'cursor-default'
                    }`}
                  >
                    <span
                      className={`relative mt-[1px] w-[15px] h-[15px] rounded-full border-[1.5px] shrink-0 bg-[#fdfbf6] flex items-center justify-center overflow-visible ${
                        newlyChosen
                          ? 'border-[#1d4ed8]'
                          : unchangedActive
                          ? 'border-[#b91c1c]'
                          : superseded
                          ? 'border-stone-600'
                          : editMode
                          ? 'border-stone-800'
                          : 'border-stone-600'
                      }`}
                    >
                      {!editMode && wasOriginal && (
                        <span className="w-[7px] h-[7px] rounded-full bg-stone-900" />
                      )}
                      {unchangedActive && (
                        <span className="w-[7px] h-[7px] rounded-full bg-[#b91c1c]" />
                      )}
                      {newlyChosen && (
                        <span className="w-[8px] h-[8px] rounded-full bg-[#1d4ed8]" />
                      )}
                      {superseded && (
                        <>
                          <span className="absolute w-[7px] h-[7px] rounded-full bg-[#b91c1c]/35" />
                          <ScribblyBlueX className="w-[22px] h-[22px]" />
                        </>
                      )}
                    </span>
                    <span className="min-w-0 flex-1 leading-tight">
                      <span
                        className={`inline text-[11px] font-semibold text-stone-900 px-0.5 rounded-[2px] ${
                          editMode && (newlyChosen || superseded)
                            ? 'bg-[#fef08a]/85 shadow-[0_0_0_1px_rgba(254,240,138,0.5)]'
                            : ''
                        }`}
                      >
                        {c.label}
                      </span>
                      <span className="block text-[9px] text-stone-500 mt-[1px] leading-tight">
                        {c.desc}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right column: Transition Notice */}
          <div
            data-fare-field="notice_period"
            className={`min-w-0 ${flashKey === 'notice_period' ? 'bg-pink-200/70 rounded-sm p-0.5' : ''}`}
          >
            <FarePaperSectionTitle>Notice Period</FarePaperSectionTitle>
            <div className="grid grid-cols-1 gap-1 pt-0.5">
              {TRANSITION_NOTICE_OPTIONS.map((opt) => {
                const luxLock =
                  orig.activeFareModel !== 'luxembourg' &&
                  draft.activeFareModel === 'luxembourg' &&
                  isLuxNoticeLocked(opt.id as FareTransitionNotice);
                const isSelected = draft.fareTransitionNotice === opt.id;
                const wasOriginal = orig.fareTransitionNotice === opt.id;
                const superseded = editMode && wasOriginal && !isSelected;
                const newlyChosen = editMode && isSelected && !wasOriginal;
                const unchangedActive = editMode && isSelected && wasOriginal;

                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={!editMode || luxLock}
                    title={luxLock ? 'Luxembourg requires a 2-month minimum audit notice' : undefined}
                    onClick={() =>
                      onUpdateDraft((prev) => ({
                        ...prev,
                        fareTransitionNotice: opt.id as FareTransitionNotice,
                      }))
                    }
                    className={`relative px-1.5 py-[4px] rounded-[2px] border-[1.5px] text-[10px] font-bold transition-colors whitespace-nowrap overflow-visible ${
                      luxLock
                        ? 'border-stone-300 text-stone-400 bg-stone-200/50 line-through cursor-not-allowed'
                        : newlyChosen
                        ? 'border-[#1d4ed8] bg-[#fef08a]/85 text-[#1d4ed8]'
                        : unchangedActive
                        ? 'border-[#b91c1c] text-[#b91c1c] bg-red-50/40'
                        : superseded
                        ? 'border-[#b91c1c]/45 text-[#b91c1c]/45 bg-[#fef08a]/65'
                        : !editMode && wasOriginal
                        ? 'border-stone-900 bg-stone-900 text-[#fdfbf6]'
                        : 'border-stone-400/70 text-stone-700'
                    } ${editMode && !luxLock ? 'cursor-pointer' : luxLock ? '' : 'cursor-default'}`}
                  >
                    <span>{opt.shortLabel}</span>
                    {superseded && !luxLock && (
                      <svg
                        viewBox="0 0 60 22"
                        preserveAspectRatio="none"
                        className="absolute -inset-x-1 -inset-y-0.5 w-[calc(100%+8px)] h-[calc(100%+4px)] text-[#1d4ed8] -rotate-[2deg] pointer-events-none overflow-visible"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.8"
                        strokeLinecap="round"
                      >
                        <path d="M2 2.5C20 8.5 40 13.5 58 19.5" />
                        <path d="M58 2C38 8.5 22 14.5 2 20" />
                      </svg>
                    )}
                  </button>
                );
              })}
            </div>
            <div className="text-[8.5px] text-stone-600 mt-1.5 leading-snug">
              {orig.activeFareModel !== 'luxembourg' && draft.activeFareModel === 'luxembourg'
                ? 'Luxembourg requires 2-mo min. audit notice.'
                : TRANSITION_NOTICE_OPTIONS.find((o) => o.id === draft.fareTransitionNotice)?.hint}
            </div>
          </div>
        </div>

        <div className="mt-auto pt-1 text-[9.5px] text-stone-700 text-center leading-tight shrink-0">
          New policies will be effective as of{' '}
          <span className="font-mono-num font-bold text-stone-950">
            {formatGameDateShort(effPreview.effectiveDay)}
          </span>
        </div>
      </div>
    );
  }

  // Page 2: Transfers, Regional Link & Age/Student Fares
  if (page === 2) {
    const expiryMode = draft.transferCountExpiryMode ?? 'hours';
    const origExpiryMode = orig.transferCountExpiryMode ?? 'hours';
    const expiryHours = draft.transferCountExpiryHours ?? 3;
    const origExpiryHours = orig.transferCountExpiryHours ?? 3;
    const origConc = resolveConcessionSettings(orig.concessionSettings);
    const draftConc = resolveConcessionSettings(draft.concessionSettings);
    const updateConc = (patch: Partial<typeof draftConc>) =>
      onUpdateDraft((prev) => ({
        ...prev,
        concessionSettings: {
          ...resolveConcessionSettings(prev.concessionSettings),
          ...patch,
        },
      }));

    return (
      <div className="flex-1 min-h-0 flex flex-col gap-2 overflow-y-auto pr-0.5">
        <div className="border-b-2 border-stone-900 pb-0.5 pr-12 shrink-0">
          <h3 className="text-[13.5px] font-extrabold text-stone-950 tracking-tight leading-tight truncate">
            Transfers &amp; Reduced Fares
          </h3>
        </div>

        {/* Transfers & Regional Link */}
        <div className="shrink-0">
          <FarePaperSectionTitle>Transfers &amp; Regional Link</FarePaperSectionTitle>
          <div className="space-y-0.5">
            <FareInkCheckbox
              fieldKey="transfer_policy"
              label="Timed Window"
              sublabel="Uncheck for transfer count (0 = per board)"
              checked={draft.transferPolicy === 'timed2h'}
              originalChecked={orig.transferPolicy === 'timed2h'}
              editMode={editMode}
              scrubFlash={flashKey === 'transfer_policy'}
              onToggle={() =>
                onUpdateDraft((prev) => ({
                  ...prev,
                  transferPolicy: prev.transferPolicy === 'timed2h' ? 'per_board' : 'timed2h',
                }))
              }
            />
            {draft.transferPolicy === 'timed2h' ? (
              <FarePaperDurationField
                fieldKey="transfer_window"
                label="Duration"
                sublabel="0:30–4:00"
                minutes={draft.transferWindowMinutes ?? 120}
                originalMinutes={orig.transferWindowMinutes ?? 120}
                editMode={editMode}
                scrubFlash={flashKey === 'transfer_window'}
                formatFn={formatTransferWindow}
                parseFn={parseTransferWindow}
                onChange={(nextMins) =>
                  onUpdateDraft((prev) => ({ ...prev, transferWindowMinutes: nextMins }))
                }
              />
            ) : (
              <div className="pl-5 space-y-1">
                <FarePaperNumberField
                  fieldKey="max_free_transfers"
                  label="Max Free Transfers"
                  sublabel="0 = pay per boarding"
                  value={draft.maxFreeTransfers ?? 0}
                  originalValue={orig.maxFreeTransfers ?? 0}
                  editMode={editMode}
                  min={0}
                  max={5}
                  step={1}
                  decimals={0}
                  compact
                  scrubFlash={flashKey === 'max_free_transfers'}
                  onChange={(nextVal) =>
                    onUpdateDraft((prev) => ({
                      ...prev,
                      maxFreeTransfers: Math.max(0, Math.min(5, Math.round(nextVal))),
                    }))
                  }
                />

                {(draft.maxFreeTransfers ?? 0) > 0 && (
                  <div
                    data-fare-field="transfer_count_expiry"
                    className={`rounded-[2px] pt-0.5 space-y-1 ${
                      flashKey === 'transfer_count_expiry' ? 'bg-pink-200/70 p-0.5' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5 flex-wrap">
                      <span className="text-[8.5px] font-bold uppercase tracking-wider text-stone-700">
                        Expiry Backstop
                      </span>
                      <div className="flex items-center gap-1 text-[8px] font-bold">
                        {(
                          [
                            { id: 'hours', label: 'Hours' },
                            { id: 'never', label: 'Never' },
                          ] as const
                        ).map((opt) => {
                          const active = expiryMode === opt.id;
                          const wasOrig = origExpiryMode === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              disabled={!editMode}
                              onClick={() =>
                                onUpdateDraft((prev) => ({
                                  ...prev,
                                  transferCountExpiryMode: opt.id,
                                }))
                              }
                              className={`px-1.5 py-[1.5px] rounded-[2px] border transition-colors whitespace-nowrap ${
                                active
                                  ? editMode && !wasOrig
                                    ? 'border-[#1d4ed8] bg-[#fef08a]/85 text-[#1d4ed8]'
                                    : editMode
                                    ? 'border-[#b91c1c] text-[#b91c1c] bg-red-50/40'
                                    : 'border-stone-900 bg-stone-900 text-[#faf6ed]'
                                  : 'border-stone-400/70 text-stone-600'
                              } ${editMode ? 'cursor-pointer' : 'cursor-default'}`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {expiryMode === 'hours' && (
                      <FarePaperNumberField
                        fieldKey="transfer_count_expiry"
                        label="Max Validity"
                        sublabel="Decimal hours OK (default 3)"
                        suffix=" hrs"
                        value={expiryHours}
                        originalValue={origExpiryHours}
                        editMode={editMode}
                        min={0.5}
                        max={24}
                        step={0.5}
                        decimals={1}
                        compact
                        onChange={(v) =>
                          onUpdateDraft((prev) => ({
                            ...prev,
                            transferCountExpiryHours: Math.max(0.5, Math.min(24, Number(v.toFixed(1)))),
                          }))
                        }
                      />
                    )}
                    {expiryMode === 'never' && (
                      <p className="text-[8.5px] text-amber-900 italic leading-tight">
                        No time limit — riders can carry unused transfers across days (slight revenue leak).
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}

            <FareInkCheckbox
              fieldKey="regional_cofare"
              label="Regional Rail Co-Fare"
              sublabel={
                isZurichCoFareLocked(draft.activeFareModel)
                  ? 'Included in Zurich unified zone ticket'
                  : 'Reduced transfer link'
              }
              checked={isZurichCoFareLocked(draft.activeFareModel) ? true : draft.regionalCoFare}
              originalChecked={
                isZurichCoFareLocked(orig.activeFareModel) ? true : orig.regionalCoFare
              }
              disabled={isZurichCoFareLocked(draft.activeFareModel)}
              editMode={editMode}
              scrubFlash={flashKey === 'regional_cofare'}
              onToggle={() =>
                onUpdateDraft((prev) =>
                  isZurichCoFareLocked(prev.activeFareModel)
                    ? prev
                    : { ...prev, regionalCoFare: !prev.regionalCoFare }
                )
              }
            />
          </div>
        </div>

        {/* Concessions Structure (Universal — rates & cutoffs set per city / Custom tab) */}
        <div
          data-fare-field="concession_settings"
          className={`border-t border-stone-500/60 pt-1.5 shrink-0 ${
            flashKey === 'concession_settings' ? 'bg-pink-200/70 rounded-sm p-0.5' : ''
          }`}
        >
          <div className="flex items-center justify-between gap-2 mb-0.5">
            <span className="text-[9px] font-extrabold uppercase tracking-[0.09em] text-stone-900">
              Age &amp; Student Fares
            </span>
            <div className="flex items-center gap-1 text-[8px] font-bold">
              {(['pct', 'flat'] as const).map((mode) => {
                const active = draftConc.pricingMode === mode;
                const origActive = origConc.pricingMode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    disabled={!editMode}
                    onClick={() => updateConc({ pricingMode: mode })}
                    className={`px-1.5 py-[1px] rounded-[2px] border transition-colors ${
                      active
                        ? editMode && !origActive
                          ? 'border-[#1d4ed8] bg-[#fef08a]/85 text-[#1d4ed8]'
                          : editMode
                          ? 'border-[#b91c1c] text-[#b91c1c] bg-red-50/40'
                          : 'border-stone-900 bg-stone-900 text-[#faf6ed]'
                        : 'border-stone-400/70 text-stone-600'
                    } ${editMode ? 'cursor-pointer' : 'cursor-default'}`}
                  >
                    {mode === 'pct' ? '% off' : 'Flat $'}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-x-2 gap-y-0">
            <FareInkCheckbox
              fieldKey="concession_settings"
              label="Child"
              checked={draftConc.childEnabled}
              originalChecked={origConc.childEnabled}
              editMode={editMode}
              onToggle={() => updateConc({ childEnabled: !draftConc.childEnabled })}
            />
            <FareInkCheckbox
              fieldKey="concession_settings"
              label="Youth"
              checked={draftConc.youthEnabled}
              originalChecked={origConc.youthEnabled}
              editMode={editMode}
              onToggle={() => updateConc({ youthEnabled: !draftConc.youthEnabled })}
            />
            <FareInkCheckbox
              fieldKey="concession_settings"
              label="Post-Sec (ID)"
              checked={draftConc.postSecondaryEnabled}
              originalChecked={origConc.postSecondaryEnabled}
              editMode={editMode}
              onToggle={() => updateConc({ postSecondaryEnabled: !draftConc.postSecondaryEnabled })}
            />
            <FareInkCheckbox
              fieldKey="concession_settings"
              label="Senior"
              checked={draftConc.seniorEnabled}
              originalChecked={origConc.seniorEnabled}
              editMode={editMode}
              onToggle={() => updateConc({ seniorEnabled: !draftConc.seniorEnabled })}
            />
          </div>
          <div className="pt-[1px]">
            <FareInkCheckbox
              fieldKey="concession_settings"
              label="Offer Reduced-Fare Passes"
              sublabel="Adds a Reduced Fares page on each paid city"
              inlineSublabel
              checked={draftConc.passesEnabled}
              originalChecked={origConc.passesEnabled}
              editMode={editMode}
              onToggle={() => updateConc({ passesEnabled: !draftConc.passesEnabled })}
            />
          </div>
        </div>
      </div>
    );
  }

  // Page 1: Payments & Passes Offered
  return (
    <div className="flex-1 min-h-0 flex flex-col gap-2.5 overflow-y-auto pr-0.5">
      <div className="border-b-2 border-stone-900 pb-0.5 pr-12 shrink-0">
        <h3 className="text-[13.5px] font-extrabold text-stone-950 tracking-tight leading-tight truncate">
          Payments &amp; Passes
        </h3>
      </div>

      {/* Accepted Payment Media — inline descriptions */}
      <div>
        <FarePaperSectionTitle>Accepted Payment Media</FarePaperSectionTitle>
        <div className="space-y-1">
          <FareInkCheckbox
            fieldKey="pay_cash"
            label="Cash / Tokens"
            sublabel="Slowest boarding"
            inlineSublabel
            checked={draft.paymentMethods.cash}
            originalChecked={orig.paymentMethods.cash}
            editMode={editMode}
            scrubFlash={flashKey === 'pay_cash'}
            onToggle={() => togglePayment('cash')}
          />
          <FareInkCheckbox
            fieldKey="pay_smartcard"
            label="Smartcard"
            sublabel="Fast tap & passes"
            inlineSublabel
            checked={draft.paymentMethods.smartcard}
            originalChecked={orig.paymentMethods.smartcard}
            editMode={editMode}
            scrubFlash={flashKey === 'pay_smartcard'}
            onToggle={() => togglePayment('smartcard')}
          />
          {draft.paymentMethods.smartcard && (
            <FarePaperTextField
              fieldKey="smartcard_name"
              label="Card Name"
              value={draft.smartcardName ?? 'Smartcard'}
              originalValue={orig.smartcardName ?? 'Smartcard'}
              editMode={editMode}
              maxLength={18}
              scrubFlash={flashKey === 'smartcard_name'}
              onChange={(nextVal) =>
                onUpdateDraft((prev) => ({ ...prev, smartcardName: nextVal }))
              }
            />
          )}
          <FareInkCheckbox
            fieldKey="pay_tap"
            label="Bank / Tap Card"
            sublabel="+4% pax · 2.2% fee"
            inlineSublabel
            checked={draft.paymentMethods.tapCard}
            originalChecked={orig.paymentMethods.tapCard}
            editMode={editMode}
            scrubFlash={flashKey === 'pay_tap'}
            onToggle={() => togglePayment('tapCard')}
          />
        </div>
      </div>

      {/* Passes Offered — 2x2 grid keeps all 4 legible on narrow phones */}
      <div>
        <FarePaperSectionTitle note="Prices set in city tab">
          Passes Offered
        </FarePaperSectionTitle>
        <div className="grid grid-cols-2 gap-x-3 gap-y-1 pt-0.5">
          <FareInkCheckbox
            fieldKey="pass_day"
            label="Day"
            checked={draft.dayPassEnabled}
            originalChecked={orig.dayPassEnabled}
            editMode={editMode}
            scrubFlash={flashKey === 'pass_day'}
            onToggle={() => onUpdateDraft((prev) => ({ ...prev, dayPassEnabled: !prev.dayPassEnabled }))}
          />
          <FareInkCheckbox
            fieldKey="pass_policy"
            label="Weekly"
            checked={draftWeekly}
            originalChecked={origWeekly}
            editMode={editMode}
            scrubFlash={flashKey === 'pass_policy'}
            onToggle={() => togglePassPolicy(!draftWeekly, draftMonthly)}
          />
          <FareInkCheckbox
            fieldKey="pass_policy"
            label="Monthly"
            checked={draftMonthly}
            originalChecked={origMonthly}
            editMode={editMode}
            scrubFlash={flashKey === 'pass_policy'}
            onToggle={() => togglePassPolicy(draftWeekly, !draftMonthly)}
          />
          <FareInkCheckbox
            fieldKey="pass_annual"
            label="Annual"
            checked={Boolean(draft.annualPassEnabled)}
            originalChecked={Boolean(orig.annualPassEnabled)}
            editMode={editMode}
            scrubFlash={flashKey === 'pass_annual'}
            onToggle={() =>
              onUpdateDraft((prev) => ({ ...prev, annualPassEnabled: !prev.annualPassEnabled }))
            }
          />
        </div>
      </div>

      <p className="mt-auto text-[9px] text-stone-500 italic leading-snug pt-1">
        Flip forward to configure transfer rules, age &amp; student fares, fare caps, and notice periods.
      </p>
    </div>
  );
};
