import React from 'react';
import {
  FareCapMode,
  GameState,
  PassPolicy,
  PaymentMethodsPolicy,
} from '../../types/game';
import { NumericInput } from '../NumericInput';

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
}

export const FaresTab: React.FC<FaresTabProps> = ({ gameState, onUpdatePolicies }) => {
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
      <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 space-y-3">
        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
          Single-Ride Fare &amp; Transfers
        </div>

        <div className="flex items-center justify-between gap-3">
          <label className="text-xs font-bold text-slate-200">Adult Base Fare</label>
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-mono text-emerald-400">$</span>
            <NumericInput
              value={gameState.baseFare}
              min={0.5}
              max={10}
              allowDecimal
              decimals={2}
              fixedDecimals
              ariaLabel="Adult Base Fare"
              onChange={(nextVal) => onUpdatePolicies({ baseFare: nextVal })}
              className="w-20 min-h-[36px] px-2 rounded-lg bg-slate-900 border border-slate-700 text-xs font-mono font-bold text-white text-right tabular-nums"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => onUpdatePolicies({ transferPolicy: 'timed2h' })}
            className={`min-h-[38px] px-2.5 py-1.5 rounded-lg border text-xs font-bold ${
              gameState.transferPolicy === 'timed2h'
                ? 'bg-sky-600 border-sky-400 text-white'
                : 'bg-slate-900 border-slate-700 text-slate-300'
            }`}
          >
            2-Hour Timed Unlimited
          </button>
          <button
            type="button"
            onClick={() => onUpdatePolicies({ transferPolicy: 'per_board' })}
            className={`min-h-[38px] px-2.5 py-1.5 rounded-lg border text-xs font-bold ${
              gameState.transferPolicy === 'per_board'
                ? 'bg-sky-600 border-sky-400 text-white'
                : 'bg-slate-900 border-slate-700 text-slate-300'
            }`}
          >
            Pay-Per-Boarding
          </button>
        </div>

        <label className="flex items-center justify-between gap-2 text-xs text-slate-300 cursor-pointer pt-1">
          <span>Regional Rail Co-Fare Integration</span>
          <input
            type="checkbox"
            checked={gameState.regionalCoFare}
            onChange={(e) => onUpdatePolicies({ regionalCoFare: e.target.checked })}
            className="accent-sky-500 w-4 h-4"
          />
        </label>
      </div>

      {/* Payment Acceptance Options */}
      <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 space-y-2.5">
        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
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
          ).map((opt) => (
            <label
              key={opt.key}
              className="p-2.5 rounded-lg bg-slate-900/80 border border-slate-800 flex items-start justify-between gap-2 cursor-pointer"
            >
              <div>
                <div className="text-xs font-bold text-slate-200">{opt.label}</div>
                <div className="text-[10px] text-slate-400">{opt.desc}</div>
              </div>
              <input
                type="checkbox"
                checked={paymentMethods[opt.key]}
                onChange={(e) => {
                  const next = { ...paymentMethods, [opt.key]: e.target.checked };
                  if (!next.cash && !next.smartcard && !next.tapCard) {
                    next.cash = true;
                  }
                  onUpdatePolicies({ paymentMethods: next });
                }}
                className="accent-sky-500 w-4 h-4 mt-0.5 shrink-0"
              />
            </label>
          ))}
        </div>
      </div>

      {/* Passes & Fare Capping */}
      <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 space-y-3">
        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
          Passes &amp; Fare Capping
        </div>

        <div>
          <div className="text-[10px] font-bold uppercase text-slate-400 mb-1.5">
            Unlimited Ride Passes
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            {/* Weekly Pass */}
            <div
              className={`min-w-0 p-2.5 rounded-lg border transition flex flex-col gap-2 ${
                hasWeeklyPass
                  ? 'bg-slate-900/90 border-sky-500/45'
                  : 'bg-slate-900/45 border-slate-800'
              }`}
            >
              <div className="flex items-center justify-between gap-1.5 min-w-0">
                <span className="text-xs font-bold text-slate-200 truncate">
                  Weekly
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  <span className="text-xs font-mono text-emerald-400">$</span>
                  <NumericInput
                    value={gameState.weeklyPassPrice ?? 42}
                    min={10}
                    max={150}
                    allowDecimal
                    decimals={2}
                    fixedDecimals
                    ariaLabel="Weekly Pass Price"
                    onChange={(nextVal) => onUpdatePolicies({ weeklyPassPrice: nextVal })}
                    className="w-16 min-w-0 px-1.5 py-1 rounded bg-slate-950 border border-slate-700 text-xs font-mono font-bold text-white text-right tabular-nums"
                  />
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={hasWeeklyPass}
                aria-label="Toggle Weekly Pass"
                onClick={() => updatePassToggles(!hasWeeklyPass, hasMonthlyPass)}
                className="flex items-center justify-between gap-2 pt-1 border-t border-slate-800/80 cursor-pointer"
              >
                <span
                  className={`text-[10.5px] font-bold ${
                    hasWeeklyPass ? 'text-sky-300' : 'text-slate-500'
                  }`}
                >
                  {hasWeeklyPass ? 'Offered' : 'Off'}
                </span>
                <span
                  className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors ${
                    hasWeeklyPass
                      ? 'bg-sky-600 border-sky-400'
                      : 'bg-slate-800 border-slate-600'
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                      hasWeeklyPass ? 'translate-x-4' : 'translate-x-0.5'
                    }`}
                  />
                </span>
              </button>
            </div>

            {/* Monthly Pass */}
            <div
              className={`min-w-0 p-2.5 rounded-lg border transition flex flex-col gap-2 ${
                hasMonthlyPass
                  ? 'bg-slate-900/90 border-sky-500/45'
                  : 'bg-slate-900/45 border-slate-800'
              }`}
            >
              <div className="flex items-center justify-between gap-1.5 min-w-0">
                <span className="text-xs font-bold text-slate-200 truncate">
                  Monthly
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  <span className="text-xs font-mono text-emerald-400">$</span>
                  <NumericInput
                    value={gameState.monthlyPassPrice ?? 148}
                    min={40}
                    max={400}
                    allowDecimal
                    decimals={2}
                    fixedDecimals
                    ariaLabel="Monthly Pass Price"
                    onChange={(nextVal) => onUpdatePolicies({ monthlyPassPrice: nextVal })}
                    className="w-16 min-w-0 px-1.5 py-1 rounded bg-slate-950 border border-slate-700 text-xs font-mono font-bold text-white text-right tabular-nums"
                  />
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={hasMonthlyPass}
                aria-label="Toggle Monthly Pass"
                onClick={() => updatePassToggles(hasWeeklyPass, !hasMonthlyPass)}
                className="flex items-center justify-between gap-2 pt-1 border-t border-slate-800/80 cursor-pointer"
              >
                <span
                  className={`text-[10.5px] font-bold ${
                    hasMonthlyPass ? 'text-sky-300' : 'text-slate-500'
                  }`}
                >
                  {hasMonthlyPass ? 'Offered' : 'Off'}
                </span>
                <span
                  className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors ${
                    hasMonthlyPass
                      ? 'bg-sky-600 border-sky-400'
                      : 'bg-slate-800 border-slate-600'
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                      hasMonthlyPass ? 'translate-x-4' : 'translate-x-0.5'
                    }`}
                  />
                </span>
              </button>
            </div>
          </div>
        </div>

        <div>
          <div className="text-[10px] font-bold uppercase text-slate-400 mb-1.5">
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
              <button
                key={c.id}
                type="button"
                onClick={() =>
                  onUpdatePolicies({
                    fareCapMode: c.id as FareCapMode,
                    fareCapValue: c.id === fareCapMode ? gameState.fareCapValue : c.defaultVal,
                  })
                }
                className={`min-h-[34px] px-2 rounded-lg border text-[11px] font-bold ${
                  fareCapMode === c.id
                    ? 'bg-emerald-600 border-emerald-400 text-white'
                    : 'bg-slate-900 border-slate-700 text-slate-300'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>

        {fareCapMode !== 'none' && (
          <div className="flex items-center justify-between gap-3 px-2.5 py-2 rounded-lg bg-slate-900/80 border border-slate-800">
            <span className="text-xs font-bold text-slate-200">
              {fareCapMode === 'weekly_rides'
                ? 'Paid Rides per Week Before Free'
                : fareCapMode === 'weekly_spend'
                ? 'Maximum Weekly Spend ($)'
                : 'Maximum Monthly Spend ($)'}
            </span>
            <NumericInput
              value={gameState.fareCapValue ?? 12}
              min={fareCapMode === 'weekly_rides' ? 4 : 15}
              max={fareCapMode === 'monthly_spend' ? 400 : 200}
              allowDecimal={fareCapMode !== 'weekly_rides'}
              decimals={2}
              fixedDecimals={fareCapMode !== 'weekly_rides'}
              ariaLabel="Fare Cap Value"
              onChange={(nextVal) => onUpdatePolicies({ fareCapValue: nextVal })}
              className="w-20 px-2 py-1 rounded bg-slate-950 border border-slate-700 text-xs font-mono font-bold text-white text-right tabular-nums"
            />
          </div>
        )}
      </div>
    </>
  );
};
