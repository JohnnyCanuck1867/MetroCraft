import React from 'react';
import {
  FareCapMode,
  GameState,
  LondonRingPreview,
  PassPolicy,
  PaymentMethodsPolicy,
  ZurichZonePreview,
} from '../../types/game';
import { NumericInput } from '../NumericInput';
import { HardSwitchKey, RockerSwitch } from '../console/ConsolePrimitives';
import {
  CONSOLE_MODULE_CLASS,
  CONSOLE_MODULE_STYLE,
  CONSOLE_SECTION_HEADER_STYLE,
  CONSOLE_SUBWELL_CLASS,
} from './governanceShared';

import { FareNotebook } from './fares/FareNotebook';

export interface FaresPolicyPatch {
  baseFare?: number;
  transferPolicy?: 'timed2h' | 'per_board';
  regionalCoFare?: boolean;
  paymentMethods?: PaymentMethodsPolicy;
  passPolicy?: PassPolicy;
  weeklyPassPrice?: number;
  monthlyPassPrice?: number;
  fareCapMode?: FareCapMode;
  fareCapValue?: number;
}

interface FaresTabProps {
  gameState: GameState;
  onUpdatePolicies: (patch: FaresPolicyPatch) => void;
  onDirtyChange?: (dirty: boolean) => void;
  onToast?: (msg: string) => void;
  showSandboxTabs?: boolean;
  onToggleSandboxTabs?: () => void;
  onCloseModal?: () => void;
  onPreviewLondonMap?: (preview: LondonRingPreview) => void;
  onPreviewZurichMap?: (preview: ZurichZonePreview) => void;
  showLondonRingOverlay?: boolean;
  onToggleLondonRingOverlay?: () => void;
  showZurichZoneOverlay?: boolean;
  onToggleZurichZoneOverlay?: () => void;
}

export const FaresTab: React.FC<FaresTabProps> = ({
  gameState,
  onUpdatePolicies,
  onDirtyChange,
  onToast,
  showSandboxTabs,
  onToggleSandboxTabs,
  onCloseModal,
  onPreviewLondonMap,
  onPreviewZurichMap,
  showLondonRingOverlay,
  onToggleLondonRingOverlay,
  showZurichZoneOverlay,
  onToggleZurichZoneOverlay,
}) => {
  if (gameState.gameMode === 'sandbox') {
    return (
      <FareNotebook
        gameState={gameState}
        onUpdatePolicies={onUpdatePolicies}
        onDirtyChange={onDirtyChange}
        onToast={onToast}
        showSandboxTabs={showSandboxTabs}
        onToggleSandboxTabs={onToggleSandboxTabs}
        onCloseModal={onCloseModal}
        onPreviewLondonMap={onPreviewLondonMap}
        onPreviewZurichMap={onPreviewZurichMap}
        showLondonRingOverlay={showLondonRingOverlay}
        onToggleLondonRingOverlay={onToggleLondonRingOverlay}
        showZurichZoneOverlay={showZurichZoneOverlay}
        onToggleZurichZoneOverlay={onToggleZurichZoneOverlay}
      />
    );
  }

  const paymentMethods: PaymentMethodsPolicy = gameState.paymentMethods || {
    cash: true,
    smartcard: true,
    tapCard: true,
  };
  const passPolicy = gameState.passPolicy || 'both';
  const fareCapMode = gameState.fareCapMode || 'none';
  const hasWeeklyPass = passPolicy === 'weekly' || passPolicy === 'both';
  const hasMonthlyPass = passPolicy === 'monthly' || passPolicy === 'both';

  const updatePassToggles = (nextWeekly: boolean, nextMonthly: boolean) => {
    const nextPolicy: PassPolicy =
      nextWeekly && nextMonthly
        ? 'both'
        : nextWeekly
        ? 'weekly'
        : nextMonthly
        ? 'monthly'
        : 'none';
    onUpdatePolicies({ passPolicy: nextPolicy });
  };

  return (
    <>
      {/* Base Fare & Transfer Rules */}
      <div className={`${CONSOLE_MODULE_CLASS} space-y-3`} style={CONSOLE_MODULE_STYLE}>
        <div
          className="text-[11px] font-extrabold uppercase tracking-wider"
          style={CONSOLE_SECTION_HEADER_STYLE}
        >
          Single-Ride Fare &amp; Transfers
        </div>

        <div className={`${CONSOLE_SUBWELL_CLASS} flex items-center justify-between gap-3`}>
          <label className="text-xs font-bold text-slate-200">Adult Base Fare</label>
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#0b1410] border-2 border-zinc-950 shadow-[inset_0_2px_5px_rgba(0,0,0,0.9),0_1px_0_rgba(255,255,255,0.1)]">
            <span className="text-xs font-lcd text-[#7dff9b]">$</span>
            <NumericInput
              value={gameState.baseFare}
              min={0.5}
              max={10}
              allowDecimal
              decimals={2}
              fixedDecimals
              ariaLabel="Adult Base Fare"
              onChange={(nextVal) => onUpdatePolicies({ baseFare: nextVal })}
              className="w-16 min-h-[28px] bg-transparent text-xs font-lcd font-bold text-[#7dff9b] text-right tabular-nums focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <HardSwitchKey
            tone="frost"
            active={gameState.transferPolicy === 'timed2h'}
            onClick={() => onUpdatePolicies({ transferPolicy: 'timed2h' })}
            className="min-h-[38px]"
          >
            2-Hour Timed Unlimited
          </HardSwitchKey>
          <HardSwitchKey
            tone="frost"
            active={gameState.transferPolicy === 'per_board'}
            onClick={() => onUpdatePolicies({ transferPolicy: 'per_board' })}
            className="min-h-[38px]"
          >
            Pay-Per-Boarding
          </HardSwitchKey>
        </div>

        <div className={`${CONSOLE_SUBWELL_CLASS} flex items-center justify-between gap-2`}>
          <span className="text-xs font-semibold text-slate-200">
            Regional Rail Co-Fare Integration
          </span>
          <RockerSwitch
            compact
            checked={gameState.regionalCoFare}
            onToggle={() => onUpdatePolicies({ regionalCoFare: !gameState.regionalCoFare })}
            onLabel="LINK"
            offLabel="OFF"
            ariaLabel="Toggle Regional Rail Co-Fare Integration"
          />
        </div>
      </div>

      {/* Payment Acceptance Options */}
      <div className={`${CONSOLE_MODULE_CLASS} space-y-2.5`} style={CONSOLE_MODULE_STYLE}>
        <div
          className="text-[11px] font-extrabold uppercase tracking-wider"
          style={CONSOLE_SECTION_HEADER_STYLE}
        >
          Accepted Payment Methods
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {(
            [
              {
                key: 'cash',
                label: 'Cash / Tokens',
                desc: 'Slowest boarding if primary',
              },
              {
                key: 'smartcard',
                label: 'Transit Smartcard',
                desc: 'Fast tap & pass support',
              },
              {
                key: 'tapCard',
                label: 'Credit / Debit Tap',
                desc: '+4% riders · 2.2% fee',
              },
            ] as const
          ).map((opt) => {
            const active = paymentMethods[opt.key];
            return (
              <div
                key={opt.key}
                className={`${CONSOLE_SUBWELL_CLASS} flex flex-col justify-between gap-2 ${
                  active ? 'border-emerald-500/40' : ''
                }`}
              >
                <div>
                  <div className="text-xs font-bold text-slate-100">{opt.label}</div>
                  <div className="text-[10px] text-slate-400 mt-0.5">{opt.desc}</div>
                </div>
                <div className="pt-1 border-t border-zinc-950/80 flex justify-end">
                  <RockerSwitch
                    compact
                    checked={active}
                    onToggle={() => {
                      const next = { ...paymentMethods, [opt.key]: !active };
                      if (!next.cash && !next.smartcard && !next.tapCard) {
                        next.cash = true;
                      }
                      onUpdatePolicies({ paymentMethods: next });
                    }}
                    ariaLabel={`Toggle ${opt.label}`}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Passes & Fare Capping */}
      <div className={`${CONSOLE_MODULE_CLASS} space-y-3`} style={CONSOLE_MODULE_STYLE}>
        <div
          className="text-[11px] font-extrabold uppercase tracking-wider"
          style={CONSOLE_SECTION_HEADER_STYLE}
        >
          Passes &amp; Fare Capping
        </div>

        <div>
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
            Unlimited Ride Passes
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            {/* Weekly Pass */}
            <div
              className={`${CONSOLE_SUBWELL_CLASS} min-w-0 flex flex-col gap-2 ${
                hasWeeklyPass ? 'border-emerald-500/45' : ''
              }`}
            >
              <div className="flex items-center justify-between gap-1.5 min-w-0">
                <span className="text-xs font-bold text-slate-100 truncate">
                  Weekly
                </span>
                <div className="flex items-center gap-1 shrink-0 px-1.5 py-0.5 rounded bg-[#0b1410] border border-zinc-950 shadow-[inset_0_1px_3px_rgba(0,0,0,0.85)]">
                  <span className="text-xs font-lcd text-[#7dff9b]">$</span>
                  <NumericInput
                    value={gameState.weeklyPassPrice ?? 42}
                    min={10}
                    max={150}
                    allowDecimal
                    decimals={2}
                    fixedDecimals
                    ariaLabel="Weekly Pass Price"
                    onChange={(nextVal) => onUpdatePolicies({ weeklyPassPrice: nextVal })}
                    className="w-14 min-w-0 py-0.5 bg-transparent text-xs font-lcd font-bold text-[#7dff9b] text-right tabular-nums focus:outline-none"
                  />
                </div>
              </div>
              <div className="flex items-center justify-between gap-1 pt-1 border-t border-zinc-950/90">
                <span
                  className={`text-[10.5px] font-bold ${
                    hasWeeklyPass ? 'text-emerald-300' : 'text-slate-500'
                  }`}
                >
                  {hasWeeklyPass ? 'Offered' : 'Off'}
                </span>
                <RockerSwitch
                  compact
                  checked={hasWeeklyPass}
                  onToggle={() => updatePassToggles(!hasWeeklyPass, hasMonthlyPass)}
                  ariaLabel="Toggle Weekly Pass"
                />
              </div>
            </div>

            {/* Monthly Pass */}
            <div
              className={`${CONSOLE_SUBWELL_CLASS} min-w-0 flex flex-col gap-2 ${
                hasMonthlyPass ? 'border-emerald-500/45' : ''
              }`}
            >
              <div className="flex items-center justify-between gap-1.5 min-w-0">
                <span className="text-xs font-bold text-slate-100 truncate">
                  Monthly
                </span>
                <div className="flex items-center gap-1 shrink-0 px-1.5 py-0.5 rounded bg-[#0b1410] border border-zinc-950 shadow-[inset_0_1px_3px_rgba(0,0,0,0.85)]">
                  <span className="text-xs font-lcd text-[#7dff9b]">$</span>
                  <NumericInput
                    value={gameState.monthlyPassPrice ?? 148}
                    min={40}
                    max={400}
                    allowDecimal
                    decimals={2}
                    fixedDecimals
                    ariaLabel="Monthly Pass Price"
                    onChange={(nextVal) => onUpdatePolicies({ monthlyPassPrice: nextVal })}
                    className="w-14 min-w-0 py-0.5 bg-transparent text-xs font-lcd font-bold text-[#7dff9b] text-right tabular-nums focus:outline-none"
                  />
                </div>
              </div>
              <div className="flex items-center justify-between gap-1 pt-1 border-t border-zinc-950/90">
                <span
                  className={`text-[10.5px] font-bold ${
                    hasMonthlyPass ? 'text-emerald-300' : 'text-slate-500'
                  }`}
                >
                  {hasMonthlyPass ? 'Offered' : 'Off'}
                </span>
                <RockerSwitch
                  compact
                  checked={hasMonthlyPass}
                  onToggle={() => updatePassToggles(hasWeeklyPass, !hasMonthlyPass)}
                  ariaLabel="Toggle Monthly Pass"
                />
              </div>
            </div>
          </div>
        </div>

        <div>
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
            Automatic Fare Capping
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
            {(
              [
                { id: 'none', label: 'No Cap', defaultVal: 0 },
                { id: 'weekly_rides', label: 'Weekly # Rides', defaultVal: 12 },
                { id: 'weekly_spend', label: 'Weekly $ Cap', defaultVal: 40 },
                { id: 'monthly_spend', label: 'Monthly $ Cap', defaultVal: 145 },
              ] as const
            ).map((c) => (
              <HardSwitchKey
                key={c.id}
                compact
                tone="emerald"
                active={fareCapMode === c.id}
                onClick={() =>
                  onUpdatePolicies({
                    fareCapMode: c.id as FareCapMode,
                    fareCapValue: c.id === fareCapMode ? gameState.fareCapValue : c.defaultVal,
                  })
                }
                className="min-h-[34px] text-[11px]"
              >
                {c.label}
              </HardSwitchKey>
            ))}
          </div>
        </div>

        {fareCapMode !== 'none' && (
          <div className={`${CONSOLE_SUBWELL_CLASS} flex items-center justify-between gap-3`}>
            <span className="text-xs font-bold text-slate-200">
              {fareCapMode === 'weekly_rides'
                ? 'Paid Rides per Week Before Free'
                : fareCapMode === 'weekly_spend'
                ? 'Maximum Weekly Spend ($)'
                : 'Maximum Monthly Spend ($)'}
            </span>
            <div className="flex items-center gap-1 px-2 py-1 rounded-lg bg-[#0b1410] border border-zinc-950 shadow-[inset_0_1px_3px_rgba(0,0,0,0.85)]">
              {fareCapMode !== 'weekly_rides' && (
                <span className="text-xs font-lcd text-[#7dff9b]">$</span>
              )}
              <NumericInput
                value={gameState.fareCapValue ?? 12}
                min={fareCapMode === 'weekly_rides' ? 4 : 15}
                max={fareCapMode === 'monthly_spend' ? 400 : 200}
                allowDecimal={fareCapMode !== 'weekly_rides'}
                decimals={2}
                fixedDecimals={fareCapMode !== 'weekly_rides'}
                ariaLabel="Fare Cap Value"
                onChange={(nextVal) => onUpdatePolicies({ fareCapValue: nextVal })}
                className="w-16 bg-transparent text-xs font-lcd font-bold text-[#7dff9b] text-right tabular-nums focus:outline-none"
              />
            </div>
          </div>
        )}
      </div>
    </>
  );
};
