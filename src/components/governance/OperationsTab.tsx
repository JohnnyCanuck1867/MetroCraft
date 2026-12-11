import React from 'react';
import { GameState } from '../../types/game';
import { formatHourClock } from '../../engine/schedule';
import { formatSpacingM } from '../../utils/format';
import { NumericInput } from '../NumericInput';
import { HOUR_STEPS, PolicyHelpTip } from './governanceShared';

export interface OperationsPolicyPatch {
  serviceDayStartHour?: number;
  serviceDayEndHour?: number;
  amPeakStartHour?: number;
  amPeakEndHour?: number;
  pmPeakStartHour?: number;
  pmPeakEndHour?: number;
  maintenanceSpendPct?: number;
  layoverMinutes?: number;
  minStopSpacingM?: number;
  maxStopSpacingM?: number;
  expressMinStopSpacingM?: number;
  expressMaxStopSpacingM?: number;
  defaultPeakHeadway?: number;
  defaultOffPeakHeadway?: number;
  defaultNightHeadway?: number;
  busTerminalSpeedLimit?: number;
  washroomFee?: number;
  buskerPermitFee?: 0 | 75 | 250;
}

interface OperationsTabProps {
  gameState: GameState;
  units: 'metric' | 'imperial';
  clockFmt: '24h' | '12h';
  openHelpKey: string | null;
  onToggleHelp: (key: string) => void;
  onUpdatePolicies: (patch: OperationsPolicyPatch) => void;
}

export const OperationsTab: React.FC<OperationsTabProps> = ({
  gameState,
  units,
  clockFmt,
  openHelpKey,
  onToggleHelp,
  onUpdatePolicies,
}) => {
  const minSpacing = gameState.minStopSpacingM ?? 400;
  const maxSpacing = Math.max(minSpacing + 50, gameState.maxStopSpacingM ?? 765);
  const expMinSpacing = gameState.expressMinStopSpacingM ?? 700;
  const expMaxSpacing = Math.max(expMinSpacing + 100, gameState.expressMaxStopSpacingM ?? 1600);
  const defaultPeak = gameState.defaultPeakHeadway ?? 10;
  const defaultOffPeak = gameState.defaultOffPeakHeadway ?? 20;
  const defaultNight = gameState.defaultNightHeadway ?? 30;
  const maintPct = gameState.maintenanceSpendPct ?? 100;
  const layoverMin = gameState.layoverMinutes ?? 6;
  const busTermSpeed = gameState.busTerminalSpeedLimit ?? 15;
  const crowdingIdx = gameState.systemCrowdingIndex ?? 0;

  return (
    <>
      {/* Service Day & Peak Hour Clocks */}
      <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Service Day &amp; Peak Hour Windows
          </div>
          <span className="text-[10px] text-slate-400">
            Peak hours apply across Weekdays, Sat &amp; Sun
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          <div>
            <label className="block text-[10px] font-bold text-slate-400 mb-1">
              Day Service Starts
            </label>
            <select
              value={gameState.serviceDayStartHour ?? 5.5}
              onChange={(e) =>
                onUpdatePolicies({ serviceDayStartHour: Number(e.target.value) })
              }
              className="w-full min-h-[34px] px-2 rounded-lg bg-slate-900 border border-slate-700 text-xs font-mono text-white"
            >
              {HOUR_STEPS.map((h) => (
                <option key={`ds-${h}`} value={h}>
                  {formatHourClock(h, clockFmt)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[10px] font-bold text-slate-400 mb-1">
              Day Ends / Overnight Starts
            </label>
            <select
              value={gameState.serviceDayEndHour ?? 1.5}
              onChange={(e) =>
                onUpdatePolicies({ serviceDayEndHour: Number(e.target.value) })
              }
              className="w-full min-h-[34px] px-2 rounded-lg bg-slate-900 border border-slate-700 text-xs font-mono text-white"
            >
              {HOUR_STEPS.map((h) => (
                <option key={`de-${h}`} value={h}>
                  {formatHourClock(h, clockFmt)}
                </option>
              ))}
            </select>
          </div>
          <div className="col-span-2 sm:col-span-1 flex items-end">
            <div className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900/70 border border-slate-800 text-[10.5px] text-slate-300">
              Agency Overnight:{' '}
              <strong className="font-mono text-indigo-300">
                {formatHourClock(gameState.serviceDayEndHour ?? 1.5, clockFmt)}–
                {formatHourClock(gameState.serviceDayStartHour ?? 5.5, clockFmt)}
              </strong>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
          <div className="p-2.5 rounded-lg bg-slate-900/70 border border-slate-800 space-y-1.5">
            <div className="text-[10px] font-bold uppercase text-amber-300">
              AM Peak Window
            </div>
            <div className="flex items-center gap-2">
              <select
                value={gameState.amPeakStartHour ?? 7}
                onChange={(e) =>
                  onUpdatePolicies({ amPeakStartHour: Number(e.target.value) })
                }
                className="flex-1 min-h-[32px] px-2 rounded bg-slate-950 border border-slate-700 text-xs font-mono text-white"
              >
                {HOUR_STEPS.map((h) => (
                  <option key={`ams-${h}`} value={h}>
                    {formatHourClock(h, clockFmt)}
                  </option>
                ))}
              </select>
              <span className="text-xs text-slate-400">to</span>
              <select
                value={gameState.amPeakEndHour ?? 9.5}
                onChange={(e) =>
                  onUpdatePolicies({ amPeakEndHour: Number(e.target.value) })
                }
                className="flex-1 min-h-[32px] px-2 rounded bg-slate-950 border border-slate-700 text-xs font-mono text-white"
              >
                {HOUR_STEPS.map((h) => (
                  <option key={`ame-${h}`} value={h}>
                    {formatHourClock(h, clockFmt)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="p-2.5 rounded-lg bg-slate-900/70 border border-slate-800 space-y-1.5">
            <div className="text-[10px] font-bold uppercase text-amber-300">
              PM Peak Window
            </div>
            <div className="flex items-center gap-2">
              <select
                value={gameState.pmPeakStartHour ?? 15.5}
                onChange={(e) =>
                  onUpdatePolicies({ pmPeakStartHour: Number(e.target.value) })
                }
                className="flex-1 min-h-[32px] px-2 rounded bg-slate-950 border border-slate-700 text-xs font-mono text-white"
              >
                {HOUR_STEPS.map((h) => (
                  <option key={`pms-${h}`} value={h}>
                    {formatHourClock(h, clockFmt)}
                  </option>
                ))}
              </select>
              <span className="text-xs text-slate-400">to</span>
              <select
                value={gameState.pmPeakEndHour ?? 18.5}
                onChange={(e) =>
                  onUpdatePolicies({ pmPeakEndHour: Number(e.target.value) })
                }
                className="flex-1 min-h-[32px] px-2 rounded bg-slate-950 border border-slate-700 text-xs font-mono text-white"
              >
                {HOUR_STEPS.map((h) => (
                  <option key={`pme-${h}`} value={h}>
                    {formatHourClock(h, clockFmt)}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      </div>

      {/* Maintenance, Layover & Weighted System Crowding Diagnostic */}
      <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 space-y-3">
        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
          Fleet Upkeep, Terminal Layover &amp; Service Quality
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="p-2.5 rounded-lg bg-slate-900/70 border border-slate-800">
            <div className="flex justify-between items-center text-xs font-bold text-slate-200 mb-1 gap-1.5">
              <span className="inline-flex items-center gap-1 min-w-0">
                <span className="truncate">Maintenance &amp; Cleaning Budget</span>
                <PolicyHelpTip
                  id="maint"
                  text="Under-funding below 90% leaves stations & fleet grimy, hurting public reputation."
                  openKey={openHelpKey}
                  onToggle={onToggleHelp}
                />
              </span>
              <span
                className={`font-mono shrink-0 ${
                  maintPct < 90
                    ? 'text-rose-400'
                    : maintPct > 105
                    ? 'text-emerald-400'
                    : 'text-sky-300'
                }`}
              >
                {maintPct}%
              </span>
            </div>
            <input
              type="range"
              min={40}
              max={150}
              step={5}
              value={maintPct}
              onChange={(e) =>
                onUpdatePolicies({ maintenanceSpendPct: Number(e.target.value) })
              }
              className="w-full accent-sky-500"
            />
            {openHelpKey === 'maint' && (
              <div className="mt-1.5 px-2 py-1 rounded bg-sky-950/50 border border-sky-500/30 text-[10px] text-slate-300">
                Under-funding below 90% leaves stations &amp; fleet grimy, hurting public reputation.
              </div>
            )}
          </div>

          <div className="p-2.5 rounded-lg bg-slate-900/70 border border-slate-800">
            <div className="flex justify-between items-center text-xs font-bold text-slate-200 mb-1 gap-1.5">
              <span className="inline-flex items-center gap-1 min-w-0">
                <span className="truncate">Terminal Layover Cushion</span>
                <PolicyHelpTip
                  id="layover"
                  text="Adequate operator recovery time improves schedule adherence & service quality."
                  openKey={openHelpKey}
                  onToggle={onToggleHelp}
                />
              </span>
              <span
                className={`font-mono shrink-0 ${
                  layoverMin < 5 ? 'text-amber-300' : 'text-emerald-400'
                }`}
              >
                {layoverMin} min
              </span>
            </div>
            <input
              type="range"
              min={2}
              max={15}
              step={1}
              value={layoverMin}
              onChange={(e) =>
                onUpdatePolicies({ layoverMinutes: Number(e.target.value) })
              }
              className="w-full accent-emerald-500"
            />
            {openHelpKey === 'layover' && (
              <div className="mt-1.5 px-2 py-1 rounded bg-sky-950/50 border border-sky-500/30 text-[10px] text-slate-300">
                Adequate operator recovery time improves schedule adherence &amp; service quality.
              </div>
            )}
          </div>
        </div>

        {/* Bus Terminal Speed Limit */}
        <div className="p-2.5 rounded-lg bg-slate-900/70 border border-slate-800 space-y-1.5">
          <div className="flex justify-between items-center text-xs font-bold text-slate-200 gap-2">
            <span className="inline-flex items-center gap-1 min-w-0">
              <span className="truncate">Bus Terminal Bay Speed Limit</span>
              <PolicyHelpTip
                id="bus_term_spd"
                text="Controls coach speed inside off-street bus terminal bays (can be overridden per terminal)."
                openKey={openHelpKey}
                onToggle={onToggleHelp}
              />
            </span>
            <span className="font-mono text-sky-300 shrink-0">
              {units === 'imperial'
                ? `${Math.round(busTermSpeed * 0.621371)} mph`
                : `${busTermSpeed} km/h`}
            </span>
          </div>
          <input
            type="range"
            min={10}
            max={30}
            step={5}
            value={busTermSpeed}
            onChange={(e) =>
              onUpdatePolicies({ busTerminalSpeedLimit: Number(e.target.value) })
            }
            className="w-full accent-sky-500"
          />
          {openHelpKey === 'bus_term_spd' && (
            <div className="px-2 py-1 rounded bg-sky-950/50 border border-sky-500/30 text-[10px] text-slate-300">
              Controls coach speed inside off-street bus terminal bays (can be overridden per terminal).
            </div>
          )}
        </div>

        {/* Public Washroom Fee Policy */}
        <div className="p-2.5 rounded-lg bg-slate-900/70 border border-slate-800 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1 min-w-0">
              <span className="text-xs font-bold text-slate-200 truncate">
                Public Washroom Fee (WC)
              </span>
              <PolicyHelpTip
                id="wc_fee"
                text="Free washrooms improve rider comfort & reputation ($450/day cleaning upkeep each). Paid turnstiles offset upkeep at a reputation cost."
                openKey={openHelpKey}
                onToggle={onToggleHelp}
              />
            </div>
            <span className="font-mono text-xs font-extrabold text-sky-300 shrink-0">
              {(gameState.washroomFee ?? 0) <= 0.005
                ? 'FREE ($0.00)'
                : `$${(gameState.washroomFee ?? 0).toFixed(2)}`}
            </span>
          </div>
          <div className="flex items-center gap-2.5">
            <input
              type="range"
              min={0}
              max={2}
              step={0.05}
              value={Math.min(2, Math.max(0, gameState.washroomFee ?? 0))}
              onChange={(e) =>
                onUpdatePolicies({ washroomFee: +Number(e.target.value).toFixed(2) })
              }
              aria-label="Public Washroom Fee Slider"
              className="flex-1 min-w-0 accent-sky-500"
            />
            <div className="flex items-center gap-1 shrink-0">
              <span className="text-xs font-mono text-emerald-400">$</span>
              <NumericInput
                value={+(gameState.washroomFee ?? 0).toFixed(2)}
                min={0}
                max={2}
                allowDecimal
                decimals={2}
                fixedDecimals
                ariaLabel="Public Washroom Fee"
                onChange={(nextVal) =>
                  onUpdatePolicies({
                    washroomFee: +Math.max(0, Math.min(2, nextVal)).toFixed(2),
                  })
                }
                className="w-16 min-h-[32px] px-1.5 rounded bg-slate-950 border border-slate-700 text-xs font-mono font-bold text-white text-right tabular-nums"
              />
            </div>
          </div>
          {openHelpKey === 'wc_fee' && (
            <div className="px-2 py-1 rounded bg-sky-950/50 border border-sky-500/30 text-[10px] text-slate-300">
              Free washrooms improve rider comfort &amp; reputation ($450/day cleaning upkeep each). Paid turnstiles offset upkeep at a reputation cost.
            </div>
          )}
        </div>

        {/* Licensed Busking Zone Permit Fee Policy */}
        <div className="p-2.5 rounded-lg bg-slate-900/70 border border-slate-800 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1 min-w-0">
              <span className="text-xs font-bold text-slate-200 truncate">
                Licensed Busking Zone Permit Fee
              </span>
              <PolicyHelpTip
                id="busker_fee"
                text="Busking unlocks at stations hitting ≥1,500 pax/day for 30 days (off by default). Permit pricing shapes performer variety vs quality."
                openKey={openHelpKey}
                onToggle={onToggleHelp}
              />
            </div>
            <span className="font-mono text-xs font-extrabold text-amber-300 shrink-0">
              {(gameState.buskerPermitFee ?? 75) === 0
                ? '$0/mo'
                : `$${gameState.buskerPermitFee ?? 75}/mo`}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                { fee: 0 as const, label: '$0 Open Stage', hint: 'High Variety' },
                { fee: 75 as const, label: '$75/mo Standard', hint: 'Balanced' },
                { fee: 250 as const, label: '$250/mo Jury', hint: 'High Quality' },
              ] as const
            ).map((opt) => {
              const active = (gameState.buskerPermitFee ?? 75) === opt.fee;
              return (
                <button
                  key={opt.fee}
                  type="button"
                  onClick={() => onUpdatePolicies({ buskerPermitFee: opt.fee })}
                  className={`min-h-[38px] px-2 py-1 rounded-lg border text-left transition ${
                    active
                      ? 'bg-amber-600/25 border-amber-400 text-white'
                      : 'bg-slate-950/80 border-slate-700 text-slate-300 hover:border-slate-600'
                  }`}
                >
                  <div className="text-[11px] font-bold leading-tight">{opt.label}</div>
                  <div className="text-[9.5px] text-slate-400 leading-tight mt-0.5">{opt.hint}</div>
                </button>
              );
            })}
          </div>
          {openHelpKey === 'busker_fee' && (
            <div className="px-2 py-1 rounded bg-sky-950/50 border border-sky-500/30 text-[10px] text-slate-300">
              Busking unlocks at stations hitting ≥1,500 pax/day for 30 days (off by default). Permit pricing shapes performer variety vs quality.
            </div>
          )}
        </div>

        {/* Read-only under-the-hood Weighted System Crowding Index */}
        <div className="p-2.5 rounded-lg bg-slate-900/90 border border-slate-800 space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1 min-w-0">
              <span className="text-xs font-bold text-slate-200">
                Weighted System Crowding Index (Read-Only)
              </span>
              <PolicyHelpTip
                id="crowding"
                text="Weighted by passenger-km across active routes · High crowding depresses reputation and ridership."
                openKey={openHelpKey}
                onToggle={onToggleHelp}
              />
            </div>
            <div
              className={`px-3 py-1 rounded-lg border font-mono text-sm font-extrabold tabular-nums ${
                crowdingIdx > 100
                  ? 'bg-rose-950/70 border-rose-500/50 text-rose-300'
                  : crowdingIdx > 85
                  ? 'bg-amber-950/70 border-amber-500/50 text-amber-300'
                  : 'bg-emerald-950/70 border-emerald-500/40 text-emerald-300'
              }`}
            >
              {crowdingIdx}%
            </div>
          </div>
          {openHelpKey === 'crowding' && (
            <div className="px-2 py-1 rounded bg-sky-950/50 border border-sky-500/30 text-[10px] text-slate-300">
              Weighted by passenger-km across active routes · High crowding depresses reputation and ridership.
            </div>
          )}
        </div>
      </div>

      {/* Auto-Stop Spacing Policy */}
      <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Auto-Stop Spacing Policy
          </div>
          <PolicyHelpTip
            id="walk_sheds"
            text="Walk sheds: 4t (~340m) Day Local Bus · 5t (~425m) Express Bus & Surface Rail · 7t (~595m) Overnight"
            openKey={openHelpKey}
            onToggle={onToggleHelp}
          />
        </div>
        {openHelpKey === 'walk_sheds' && (
          <div className="px-2.5 py-1.5 rounded-lg bg-sky-950/50 border border-sky-500/30 text-[10px] text-slate-300">
            Walk sheds: <strong className="text-white">4t (~340m)</strong> Day Local Bus ·{' '}
            <strong className="text-white">5t (~425m)</strong> Express Bus &amp; Surface Rail ·{' '}
            <strong className="text-white">7t (~595m)</strong> Overnight
          </div>
        )}

        <div className="p-2.5 rounded-lg bg-slate-900/70 border border-slate-800/90 space-y-2">
          <div className="text-[10px] font-bold uppercase tracking-wider text-sky-300">
            Standard / Local &amp; Overnight Routes
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="flex justify-between text-[10px] font-bold text-slate-300 mb-1">
                <span>Min Distance</span>
                <span className="font-mono text-sky-300">
                  {formatSpacingM(minSpacing, units)}
                </span>
              </div>
              <input
                type="range"
                min={150}
                max={600}
                step={25}
                value={minSpacing}
                onChange={(e) => {
                  const nextMin = Number(e.target.value);
                  onUpdatePolicies({
                    minStopSpacingM: nextMin,
                    maxStopSpacingM: Math.max(nextMin + 50, maxSpacing),
                  });
                }}
                className="w-full accent-sky-500"
              />
            </div>
            <div>
              <div className="flex justify-between text-[10px] font-bold text-slate-300 mb-1">
                <span>Max Distance</span>
                <span className="font-mono text-sky-300">
                  {formatSpacingM(maxSpacing, units)}
                </span>
              </div>
              <input
                type="range"
                min={Math.max(400, minSpacing + 50)}
                max={1200}
                step={5}
                value={maxSpacing}
                onChange={(e) =>
                  onUpdatePolicies({
                    maxStopSpacingM: Number(e.target.value),
                  })
                }
                className="w-full accent-sky-500"
              />
            </div>
          </div>
        </div>

        <div className="p-2.5 rounded-lg bg-slate-900/70 border border-slate-800/90 space-y-2">
          <div className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
            Express Routes
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="flex justify-between text-[10px] font-bold text-slate-300 mb-1">
                <span>Min Distance</span>
                <span className="font-mono text-amber-300">
                  {formatSpacingM(expMinSpacing, units)}
                </span>
              </div>
              <input
                type="range"
                min={400}
                max={1600}
                step={50}
                value={expMinSpacing}
                onChange={(e) => {
                  const nextMin = Number(e.target.value);
                  onUpdatePolicies({
                    expressMinStopSpacingM: nextMin,
                    expressMaxStopSpacingM: Math.max(nextMin + 100, expMaxSpacing),
                  });
                }}
                className="w-full accent-amber-500"
              />
            </div>
            <div>
              <div className="flex justify-between text-[10px] font-bold text-slate-300 mb-1">
                <span>Max Distance</span>
                <span className="font-mono text-amber-300">
                  {formatSpacingM(expMaxSpacing, units)}
                </span>
              </div>
              <input
                type="range"
                min={Math.max(700, expMinSpacing + 100)}
                max={2800}
                step={100}
                value={expMaxSpacing}
                onChange={(e) =>
                  onUpdatePolicies({
                    expressMaxStopSpacingM: Number(e.target.value),
                  })
                }
                className="w-full accent-amber-500"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Default Route Headways */}
      <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 space-y-3">
        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
          Default Route Headways (New Corridors)
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <div className="flex justify-between text-[10px] font-bold text-slate-300 mb-1">
              <span>Peak</span>
              <span className="font-mono text-sky-300">{defaultPeak} min</span>
            </div>
            <input
              type="range"
              min={2}
              max={30}
              value={defaultPeak}
              onChange={(e) =>
                onUpdatePolicies({ defaultPeakHeadway: Number(e.target.value) })
              }
              className="w-full accent-sky-500"
            />
          </div>
          <div>
            <div className="flex justify-between text-[10px] font-bold text-slate-300 mb-1">
              <span>Off-Peak</span>
              <span className="font-mono text-sky-300">{defaultOffPeak} min</span>
            </div>
            <input
              type="range"
              min={4}
              max={60}
              value={defaultOffPeak}
              onChange={(e) =>
                onUpdatePolicies({ defaultOffPeakHeadway: Number(e.target.value) })
              }
              className="w-full accent-sky-500"
            />
          </div>
          <div>
            <div className="flex justify-between text-[10px] font-bold text-slate-300 mb-1">
              <span>Overnight</span>
              <span className="font-mono text-indigo-300">{defaultNight} min</span>
            </div>
            <input
              type="range"
              min={10}
              max={60}
              step={5}
              value={defaultNight}
              onChange={(e) =>
                onUpdatePolicies({ defaultNightHeadway: Number(e.target.value) })
              }
              className="w-full accent-indigo-400"
            />
          </div>
        </div>
      </div>
    </>
  );
};
