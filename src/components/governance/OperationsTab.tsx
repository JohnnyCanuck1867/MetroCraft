import React from 'react';
import { GameState } from '../../types/game';
import { formatSpacingM } from '../../utils/format';
import { NumericInput } from '../NumericInput';
import { HardSwitchKey, LcdWell } from '../console/ConsolePrimitives';
import {
  CONSOLE_MODULE_CLASS,
  CONSOLE_MODULE_STYLE,
  CONSOLE_SECTION_HEADER_STYLE,
  CONSOLE_SUBWELL_CLASS,
  PolicyHelpTip,
} from './governanceShared';
import {
  ConsoleFader,
  ConsoleStepper,
  PressureGaugeDial,
  SpeedometerDial,
} from '../console/ConsoleAnalogControls';
import { MasterScheduleCard, MasterSchedulePatch } from './MasterScheduleCard';

export interface OperationsPolicyPatch extends MasterSchedulePatch {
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
      {/* Master Schedule (Weekdays / Saturday / Sunday) */}
      <MasterScheduleCard
        gameState={gameState}
        clockFmt={clockFmt}
        openHelpKey={openHelpKey}
        onToggleHelp={onToggleHelp}
        onUpdateSchedule={onUpdatePolicies}
      />

      {/* Operations: Analog Instrument Cluster + Upkeep & Station Amenities */}
      <div className={`${CONSOLE_MODULE_CLASS} space-y-3`} style={CONSOLE_MODULE_STYLE}>
        <div
          className="text-[11px] font-extrabold uppercase tracking-wider"
          style={CONSOLE_SECTION_HEADER_STYLE}
        >
          Operations
        </div>

        {/* 1. Instrument Cluster (2-up even on mobile) */}
        <div className="grid grid-cols-2 gap-2.5">
          <div className={`${CONSOLE_SUBWELL_CLASS} flex flex-col justify-between gap-2`}>
            <div className="flex items-center justify-between gap-1">
              <span className="text-[10.5px] font-bold text-slate-200 leading-tight">
                Terminal Speed
              </span>
              <PolicyHelpTip
                id="bus_term_spd"
                text="Controls coach speed inside off-street bus terminal bays (can be overridden per terminal)."
                openKey={openHelpKey}
                onToggle={onToggleHelp}
              />
            </div>
            <SpeedometerDial
              speedKmh={busTermSpeed}
              units={units}
              onChange={(nextKmh) =>
                onUpdatePolicies({ busTerminalSpeedLimit: nextKmh })
              }
            />
          </div>

          <div className={`${CONSOLE_SUBWELL_CLASS} flex flex-col justify-between gap-2`}>
            <div className="flex items-center justify-between gap-1">
              <span className="text-[10.5px] font-bold text-slate-200 leading-tight">
                Crowding Load
              </span>
              <PolicyHelpTip
                id="crowding"
                text="Weighted by passenger-km across active routes · High crowding depresses reputation and ridership."
                openKey={openHelpKey}
                onToggle={onToggleHelp}
              />
            </div>
            <PressureGaugeDial crowdingPct={crowdingIdx} />
          </div>
        </div>

        {(openHelpKey === 'bus_term_spd' || openHelpKey === 'crowding') && (
          <div className="px-2.5 py-1.5 rounded-lg bg-[#0b1410] border border-sky-500/35 text-[10px] text-slate-300">
            {openHelpKey === 'bus_term_spd'
              ? 'Controls coach speed inside off-street bus terminal bays (can be overridden per terminal).'
              : 'Weighted by passenger-km across active routes · High crowding depresses reputation and ridership.'}
          </div>
        )}

        {/* 2. Upkeep & Recovery */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className={`${CONSOLE_SUBWELL_CLASS} space-y-1.5`}>
            <div className="flex justify-between items-center text-xs font-bold text-slate-200 gap-1.5">
              <span className="inline-flex items-center gap-1 min-w-0">
                <span className="truncate">Maintenance &amp; Cleaning</span>
                <PolicyHelpTip
                  id="maint"
                  text="Under-funding below 90% leaves stations & fleet grimy, hurting public reputation."
                  openKey={openHelpKey}
                  onToggle={onToggleHelp}
                />
              </span>
              <LcdWell
                tone={maintPct < 90 ? 'red' : maintPct > 105 ? 'green' : 'amber'}
                className="px-2 py-0.5 text-xs font-bold shrink-0"
              >
                {maintPct}%
              </LcdWell>
            </div>
            <ConsoleFader
              value={maintPct}
              min={40}
              max={150}
              step={5}
              tone={maintPct < 90 ? 'amber' : 'emerald'}
              ariaLabel="Maintenance and Cleaning Budget"
              onChange={(v) => onUpdatePolicies({ maintenanceSpendPct: v })}
            />
            {openHelpKey === 'maint' && (
              <div className="px-2 py-1 rounded bg-[#0b1410] border border-sky-500/35 text-[10px] text-slate-300">
                Under-funding below 90% leaves stations &amp; fleet grimy, hurting public reputation.
              </div>
            )}
          </div>

          <div className={`${CONSOLE_SUBWELL_CLASS} flex flex-col justify-between gap-1.5`}>
            <div className="flex items-center justify-between text-xs font-bold text-slate-200 gap-1.5">
              <span className="inline-flex items-center gap-1 min-w-0">
                <span className="truncate">Terminal Layover</span>
                <PolicyHelpTip
                  id="layover"
                  text="Adequate operator recovery time improves schedule adherence & service quality."
                  openKey={openHelpKey}
                  onToggle={onToggleHelp}
                />
              </span>
            </div>
            <ConsoleStepper
              value={layoverMin}
              min={2}
              max={15}
              step={1}
              displayValue={`${layoverMin} min`}
              tone={layoverMin < 5 ? 'amber' : 'green'}
              ariaLabel="Terminal Layover Cushion"
              onChange={(v) => onUpdatePolicies({ layoverMinutes: v })}
            />
            {openHelpKey === 'layover' && (
              <div className="px-2 py-1 rounded bg-[#0b1410] border border-sky-500/35 text-[10px] text-slate-300">
                Adequate operator recovery time improves schedule adherence &amp; service quality.
              </div>
            )}
          </div>
        </div>

        {/* 3. Station Amenities */}
        <div className={`${CONSOLE_SUBWELL_CLASS} space-y-2`}>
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
            <LcdWell className="px-2 py-0.5 text-xs font-bold shrink-0">
              {(gameState.washroomFee ?? 0) <= 0.005
                ? 'FREE ($0.00)'
                : `$${(gameState.washroomFee ?? 0).toFixed(2)}`}
            </LcdWell>
          </div>
          <div className="flex items-center gap-2.5">
            <ConsoleFader
              value={Math.min(2, Math.max(0, gameState.washroomFee ?? 0))}
              min={0}
              max={2}
              step={0.05}
              tone="sky"
              ariaLabel="Public Washroom Fee"
              onChange={(v) => onUpdatePolicies({ washroomFee: +v.toFixed(2) })}
              className="flex-1 min-w-0"
            />
            <div className="flex items-center gap-1 shrink-0 px-2 py-0.5 rounded-lg bg-[#0b1410] border border-zinc-950 shadow-[inset_0_2px_4px_rgba(0,0,0,0.85)]">
              <span className="text-xs font-lcd text-[#7dff9b]">$</span>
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
                className="w-14 min-h-[28px] bg-transparent text-xs font-lcd font-bold text-[#7dff9b] text-right tabular-nums focus:outline-none"
              />
            </div>
          </div>
          {openHelpKey === 'wc_fee' && (
            <div className="px-2 py-1 rounded bg-[#0b1410] border border-sky-500/35 text-[10px] text-slate-300">
              Free washrooms improve rider comfort &amp; reputation ($450/day cleaning upkeep each). Paid turnstiles offset upkeep at a reputation cost.
            </div>
          )}
        </div>

        <div className={`${CONSOLE_SUBWELL_CLASS} space-y-2`}>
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
            <LcdWell tone="amber" className="px-2 py-0.5 text-xs font-bold shrink-0">
              {(gameState.buskerPermitFee ?? 75) === 0
                ? '$0/mo'
                : `$${gameState.buskerPermitFee ?? 75}/mo`}
            </LcdWell>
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
                <HardSwitchKey
                  key={opt.fee}
                  tone="amber"
                  active={active}
                  onClick={() => onUpdatePolicies({ buskerPermitFee: opt.fee })}
                  className="!flex-col !items-start !justify-center min-h-[42px] !px-2.5 !py-1.5 text-left"
                >
                  <span className="text-[11px] font-extrabold leading-tight">{opt.label}</span>
                  <span className="text-[9.5px] opacity-80 leading-tight">{opt.hint}</span>
                </HardSwitchKey>
              );
            })}
          </div>
          {openHelpKey === 'busker_fee' && (
            <div className="px-2 py-1 rounded bg-[#0b1410] border border-sky-500/35 text-[10px] text-slate-300">
              Busking unlocks at stations hitting ≥1,500 pax/day for 30 days (off by default). Permit pricing shapes performer variety vs quality.
            </div>
          )}
        </div>
      </div>

      {/* Auto-Stop Spacing Policy */}
      <div className={`${CONSOLE_MODULE_CLASS} space-y-3`} style={CONSOLE_MODULE_STYLE}>
        <div className="flex items-center justify-between gap-2">
          <div
            className="text-[11px] font-extrabold uppercase tracking-wider"
            style={CONSOLE_SECTION_HEADER_STYLE}
          >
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
          <div className="px-2.5 py-1.5 rounded-lg bg-[#0b1410] border border-sky-500/35 text-[10px] text-slate-300">
            Walk sheds: <strong className="text-white">4t (~340m)</strong> Day Local Bus ·{' '}
            <strong className="text-white">5t (~425m)</strong> Express Bus &amp; Surface Rail ·{' '}
            <strong className="text-white">7t (~595m)</strong> Overnight
          </div>
        )}

        <div className={`${CONSOLE_SUBWELL_CLASS} space-y-2`}>
          <div className="text-[10px] font-extrabold uppercase tracking-wider text-sky-300">
            Standard / Local &amp; Overnight Routes
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="flex justify-between items-center text-[10px] font-bold text-slate-300 mb-1">
                <span>Min Distance</span>
                <LcdWell className="px-1.5 py-0.5 text-[10px]">
                  {formatSpacingM(minSpacing, units)}
                </LcdWell>
              </div>
              <ConsoleFader
                value={minSpacing}
                min={150}
                max={600}
                step={25}
                tone="sky"
                ariaLabel="Standard Minimum Stop Spacing"
                onChange={(nextMin) =>
                  onUpdatePolicies({
                    minStopSpacingM: nextMin,
                    maxStopSpacingM: Math.max(nextMin + 50, maxSpacing),
                  })
                }
              />
            </div>
            <div>
              <div className="flex justify-between items-center text-[10px] font-bold text-slate-300 mb-1">
                <span>Max Distance</span>
                <LcdWell className="px-1.5 py-0.5 text-[10px]">
                  {formatSpacingM(maxSpacing, units)}
                </LcdWell>
              </div>
              <ConsoleFader
                value={maxSpacing}
                min={Math.max(400, minSpacing + 50)}
                max={1200}
                step={5}
                tone="sky"
                ariaLabel="Standard Maximum Stop Spacing"
                onChange={(v) => onUpdatePolicies({ maxStopSpacingM: v })}
              />
            </div>
          </div>
        </div>

        <div className={`${CONSOLE_SUBWELL_CLASS} space-y-2`}>
          <div className="text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
            Express Routes
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="flex justify-between items-center text-[10px] font-bold text-slate-300 mb-1">
                <span>Min Distance</span>
                <LcdWell tone="amber" className="px-1.5 py-0.5 text-[10px]">
                  {formatSpacingM(expMinSpacing, units)}
                </LcdWell>
              </div>
              <ConsoleFader
                value={expMinSpacing}
                min={400}
                max={1600}
                step={50}
                tone="amber"
                ariaLabel="Express Minimum Stop Spacing"
                onChange={(nextMin) =>
                  onUpdatePolicies({
                    expressMinStopSpacingM: nextMin,
                    expressMaxStopSpacingM: Math.max(nextMin + 100, expMaxSpacing),
                  })
                }
              />
            </div>
            <div>
              <div className="flex justify-between items-center text-[10px] font-bold text-slate-300 mb-1">
                <span>Max Distance</span>
                <LcdWell tone="amber" className="px-1.5 py-0.5 text-[10px]">
                  {formatSpacingM(expMaxSpacing, units)}
                </LcdWell>
              </div>
              <ConsoleFader
                value={expMaxSpacing}
                min={Math.max(700, expMinSpacing + 100)}
                max={2800}
                step={100}
                tone="amber"
                ariaLabel="Express Maximum Stop Spacing"
                onChange={(v) => onUpdatePolicies({ expressMaxStopSpacingM: v })}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Default Route Headways */}
      <div className={`${CONSOLE_MODULE_CLASS} space-y-3`} style={CONSOLE_MODULE_STYLE}>
        <div
          className="text-[11px] font-extrabold uppercase tracking-wider"
          style={CONSOLE_SECTION_HEADER_STYLE}
        >
          Default Route Headways (New Corridors)
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div className={`${CONSOLE_SUBWELL_CLASS} space-y-1.5`}>
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-300">
              Peak
            </div>
            <ConsoleStepper
              value={defaultPeak}
              min={2}
              max={30}
              step={1}
              displayValue={`${defaultPeak} min`}
              tone="green"
              ariaLabel="Default Peak Headway"
              onChange={(v) => onUpdatePolicies({ defaultPeakHeadway: v })}
            />
          </div>
          <div className={`${CONSOLE_SUBWELL_CLASS} space-y-1.5`}>
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-300">
              Off-Peak
            </div>
            <ConsoleStepper
              value={defaultOffPeak}
              min={4}
              max={60}
              step={1}
              displayValue={`${defaultOffPeak} min`}
              tone="green"
              ariaLabel="Default Off-Peak Headway"
              onChange={(v) => onUpdatePolicies({ defaultOffPeakHeadway: v })}
            />
          </div>
          <div className={`${CONSOLE_SUBWELL_CLASS} space-y-1.5`}>
            <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-300">
              Overnight
            </div>
            <ConsoleStepper
              value={defaultNight}
              min={10}
              max={60}
              step={5}
              displayValue={`${defaultNight} min`}
              tone="neutral"
              valueClassName="text-sky-300"
              ariaLabel="Default Overnight Headway"
              onChange={(v) => onUpdatePolicies({ defaultNightHeadway: v })}
            />
          </div>
        </div>
      </div>
    </>
  );
};
