import React, { useEffect, useState } from 'react';
import {
  DayScheduleBlock,
  DayType,
  GameState,
  RouteScheduleByDay,
  TransitMode,
  TransitRoute,
  isInfraOperational,
} from '../types/game';
import { ensureRouteSchedule, formatHourClock } from '../engine/schedule';

interface ScheduleOverviewTabProps {
  gameState: GameState;
  onUpdateRouteSchedule: (
    routeId: string,
    nextSchedule: RouteScheduleByDay,
    syncFields?: Partial<Pick<TransitRoute, 'peakHeadway' | 'offPeakHeadway' | 'nightHeadway'>>
  ) => void;
}

const MODE_TABS: { id: TransitMode; label: string }[] = [
  { id: 'bus', label: 'Bus' },
  { id: 'streetcar', label: 'Streetcar' },
  { id: 'lrt', label: 'Light Rail' },
  { id: 'subway', label: 'Subway' },
];

const HOUR_OPTIONS: number[] = [];
for (let h = 0; h < 24; h += 0.5) {
  HOUR_OPTIONS.push(h);
}

interface HeadwayInputProps {
  value: number;
  min: number;
  max: number;
  onCommit: (nextVal: number) => void;
  ariaLabel: string;
}

const HeadwayInput: React.FC<HeadwayInputProps> = ({
  value,
  min,
  max,
  onCommit,
  ariaLabel,
}) => {
  const [draft, setDraft] = useState<string>(String(value));
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    if (!editing) {
      setDraft(String(value));
    }
  }, [value, editing]);

  const commitDraft = () => {
    setEditing(false);
    const trimmed = draft.trim();
    if (!trimmed) {
      setDraft(String(value));
      return;
    }
    const parsed = parseInt(trimmed, 10);
    if (Number.isNaN(parsed)) {
      setDraft(String(value));
      return;
    }
    const clamped = Math.max(min, Math.min(max, parsed));
    setDraft(String(clamped));
    if (clamped !== value) {
      onCommit(clamped);
    }
  };

  return (
    <input
      type="text"
      inputMode="numeric"
      pattern="[0-9]*"
      aria-label={ariaLabel}
      value={editing ? draft : String(value)}
      onFocus={(e) => {
        setEditing(true);
        setDraft(String(value));
        e.currentTarget.select();
      }}
      onChange={(e) => {
        const digitsOnly = e.target.value.replace(/[^0-9]/g, '');
        setDraft(digitsOnly);
      }}
      onBlur={commitDraft}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.currentTarget.blur();
        } else if (e.key === 'Escape') {
          setEditing(false);
          setDraft(String(value));
          e.currentTarget.blur();
        }
      }}
      className="w-8 sm:w-10 px-0.5 sm:px-1 py-0.5 rounded bg-slate-950/85 border border-slate-600 text-center font-mono text-[10.5px] sm:text-[11px] font-bold text-white tabular-nums focus:outline-none focus:border-sky-400"
    />
  );
};

export const ScheduleOverviewTab: React.FC<ScheduleOverviewTabProps> = ({
  gameState,
  onUpdateRouteSchedule,
}) => {
  const [selectedMode, setSelectedMode] = useState<TransitMode>('bus');
  const clockFmt = gameState.settings?.clockFormat || '24h';

  const modeRoutes = gameState.routes
    .filter((r) => isInfraOperational(r) && r.mode === selectedMode)
    .sort((a, b) =>
      `${a.num}${a.branchLetter}`.localeCompare(`${b.num}${b.branchLetter}`, undefined, {
        numeric: true,
      })
    );

  const amPeakLabel = `${formatHourClock(gameState.amPeakStartHour ?? 7, clockFmt)}–${formatHourClock(
    gameState.amPeakEndHour ?? 9.5,
    clockFmt
  )}`;
  const pmPeakLabel = `${formatHourClock(
    gameState.pmPeakStartHour ?? 15.5,
    clockFmt
  )}–${formatHourClock(gameState.pmPeakEndHour ?? 18.5, clockFmt)}`;

  const handlePatchDayBlock = (
    route: TransitRoute,
    dayType: DayType,
    patch: Partial<DayScheduleBlock>
  ) => {
    const current = ensureRouteSchedule(route, gameState);
    const updatedDay: DayScheduleBlock = {
      ...current[dayType],
      ...patch,
    };
    const nextSchedule: RouteScheduleByDay = {
      ...current,
      [dayType]: updatedDay,
    };

    const syncFields: Partial<
      Pick<TransitRoute, 'peakHeadway' | 'offPeakHeadway' | 'nightHeadway'>
    > = {};
    if (dayType === 'weekday') {
      if (route.serviceType === 'Night') {
        if (typeof patch.offPeakHeadway === 'number') {
          syncFields.nightHeadway = patch.offPeakHeadway;
        }
      } else {
        if (typeof patch.peakHeadway === 'number') {
          syncFields.peakHeadway = patch.peakHeadway;
        }
        if (typeof patch.offPeakHeadway === 'number') {
          syncFields.offPeakHeadway = patch.offPeakHeadway;
        }
      }
    }

    onUpdateRouteSchedule(route.id, nextSchedule, syncFields);
  };

  const renderDayCell = (route: TransitRoute, dayType: DayType, bgClass: string) => {
    const sched = ensureRouteSchedule(route, gameState)[dayType];
    const isNight = route.serviceType === 'Night';

    if (isNight) {
      const nightOn = sched.runsPeak || sched.runsOffPeak;
      const startH = sched.nightStartHour ?? gameState.serviceDayEndHour ?? 1.5;
      const endH = sched.nightEndHour ?? gameState.serviceDayStartHour ?? 5.5;
      const nightHw = sched.offPeakHeadway ?? route.nightHeadway ?? 30;

      return (
        <td className={`px-1 sm:px-2 py-1.5 align-top border-l border-slate-700/70 ${bgClass}`}>
          {/* Line 1: Headway */}
          <div className="flex items-center justify-center sm:justify-start gap-1 text-[10px] sm:text-[11px] font-semibold text-slate-100">
            <span className="text-slate-300">N:</span>
            <HeadwayInput
              value={nightHw}
              min={5}
              max={90}
              ariaLabel={`${route.num} ${dayType} night headway`}
              onCommit={(v) =>
                handlePatchDayBlock(route, dayType, { offPeakHeadway: v, peakHeadway: v })
              }
            />
            <span className="hidden sm:inline text-[10px] text-slate-400">m</span>
          </div>

          {/* Line 2: Runs on toggle */}
          <div className="mt-1 flex items-center justify-center sm:justify-start text-[10px] sm:text-[11px] text-slate-200">
            <label className="inline-flex items-center gap-1 cursor-pointer">
              <span>Run</span>
              <input
                type="checkbox"
                checked={nightOn}
                onChange={(e) =>
                  handlePatchDayBlock(route, dayType, {
                    runsPeak: e.target.checked,
                    runsOffPeak: e.target.checked,
                  })
                }
                className="accent-indigo-400 w-3.5 h-3.5"
              />
            </label>
          </div>

          {/* Line 3: Overnight Start / End Window */}
          <div className="mt-1 flex flex-col sm:flex-row items-stretch sm:items-center gap-0.5 sm:gap-1 text-[9.5px] font-mono tabular-nums">
            <select
              value={startH}
              onChange={(e) =>
                handlePatchDayBlock(route, dayType, { nightStartHour: Number(e.target.value) })
              }
              className="w-full sm:w-auto bg-slate-950/90 border border-slate-600 rounded px-0.5 py-0.5 text-[9.5px] text-indigo-200"
              aria-label={`${dayType} overnight start`}
            >
              {HOUR_OPTIONS.map((h) => (
                <option key={`s-${h}`} value={h}>
                  {formatHourClock(h, clockFmt)}
                </option>
              ))}
            </select>
            <span className="hidden sm:inline text-slate-400">–</span>
            <select
              value={endH}
              onChange={(e) =>
                handlePatchDayBlock(route, dayType, { nightEndHour: Number(e.target.value) })
              }
              className="w-full sm:w-auto bg-slate-950/90 border border-slate-600 rounded px-0.5 py-0.5 text-[9.5px] text-indigo-200"
              aria-label={`${dayType} overnight end`}
            >
              {HOUR_OPTIONS.map((h) => (
                <option key={`e-${h}`} value={h}>
                  {formatHourClock(h, clockFmt)}
                </option>
              ))}
            </select>
          </div>
        </td>
      );
    }

    return (
      <td className={`px-1 sm:px-2 py-1.5 align-top border-l border-slate-700/70 ${bgClass}`}>
        {/* Line 1: Peak & Off-Peak headways */}
        <div className="flex flex-col sm:flex-row sm:flex-wrap items-center sm:items-center gap-1 sm:gap-x-2 text-[10px] sm:text-[11px] font-semibold text-slate-100">
          <label className="inline-flex items-center gap-1">
            <span className="text-slate-300 w-3 sm:w-auto">P:</span>
            <HeadwayInput
              value={sched.peakHeadway}
              min={1}
              max={90}
              ariaLabel={`${route.num} ${dayType} peak headway`}
              onCommit={(v) => handlePatchDayBlock(route, dayType, { peakHeadway: v })}
            />
          </label>
          <label className="inline-flex items-center gap-1">
            <span className="text-slate-300 w-3 sm:w-auto">O:</span>
            <HeadwayInput
              value={sched.offPeakHeadway}
              min={2}
              max={90}
              ariaLabel={`${route.num} ${dayType} off-peak headway`}
              onCommit={(v) => handlePatchDayBlock(route, dayType, { offPeakHeadway: v })}
            />
          </label>
        </div>

        {/* Line 2: Runs on P [x] O [x] */}
        <div className="mt-1.5 flex items-center justify-center sm:justify-start gap-2 sm:gap-3 text-[10px] sm:text-[11px] font-semibold text-slate-200">
          <label className="inline-flex items-center gap-0.5 sm:gap-1 cursor-pointer">
            <span>P</span>
            <input
              type="checkbox"
              checked={sched.runsPeak}
              onChange={(e) => handlePatchDayBlock(route, dayType, { runsPeak: e.target.checked })}
              className="accent-sky-400 w-3.5 h-3.5"
            />
          </label>
          <label className="inline-flex items-center gap-0.5 sm:gap-1 cursor-pointer">
            <span>O</span>
            <input
              type="checkbox"
              checked={sched.runsOffPeak}
              onChange={(e) =>
                handlePatchDayBlock(route, dayType, { runsOffPeak: e.target.checked })
              }
              className="accent-sky-400 w-3.5 h-3.5"
            />
          </label>
        </div>
      </td>
    );
  };

  return (
    <div className="space-y-2.5">
      {/* Top Mode Switcher Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="grid grid-cols-4 sm:flex sm:items-center gap-1 bg-slate-950/80 p-1 rounded-xl border border-slate-800 w-full sm:w-auto">
          {MODE_TABS.map((m) => {
            const count = gameState.routes.filter(
              (r) => isInfraOperational(r) && r.mode === m.id
            ).length;
            const active = selectedMode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setSelectedMode(m.id)}
                className={`min-h-[30px] px-1.5 sm:px-3 rounded-lg text-[10.5px] sm:text-xs font-bold transition truncate ${
                  active
                    ? 'bg-sky-600 text-white shadow-sm'
                    : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                {m.label} ({count})
              </button>
            );
          })}
        </div>

        <div className="text-[10.5px] sm:text-[11px] text-slate-400 flex flex-wrap items-center gap-x-3 gap-y-0.5">
          <span>
            Peak:{' '}
            <strong className="font-mono text-sky-300">
              {amPeakLabel} &amp; {pmPeakLabel}
            </strong>
          </span>
          <span className="text-slate-500">P = Peak · O = Off-Peak · min</span>
        </div>
      </div>

      {/* Single-Screen Color-Coded Master Schedule Table (No Horizontal Scroll) */}
      <div className="rounded-xl border border-slate-700 overflow-hidden bg-slate-950/75">
        <table className="w-full table-fixed border-collapse text-left">
          <thead>
            <tr className="border-b-2 border-slate-500 text-[10.5px] sm:text-xs font-extrabold uppercase tracking-wider">
              <th className="px-1.5 sm:px-3 py-2 text-slate-300 bg-slate-900/90 w-[26%]">
                Route
              </th>
              <th className="px-1 sm:px-2 py-2 text-amber-200 bg-amber-500/20 border-l border-slate-700/70 text-center sm:text-left">
                <span className="sm:hidden">Sun</span>
                <span className="hidden sm:inline">Sunday</span>
              </th>
              <th className="px-1 sm:px-2 py-2 text-slate-100 bg-slate-900/75 border-l border-slate-700/70 text-center sm:text-left">
                <span className="sm:hidden">Wkdy</span>
                <span className="hidden sm:inline">Weekdays</span>
              </th>
              <th className="px-1 sm:px-2 py-2 text-emerald-200 bg-emerald-500/20 border-l border-slate-700/70 text-center sm:text-left">
                <span className="sm:hidden">Sat</span>
                <span className="hidden sm:inline">Saturday</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {modeRoutes.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-4 py-6 text-center text-xs text-slate-400">
                  No active {selectedMode.toUpperCase()} routes created yet. Draw a route in the
                  Routes panel to configure its weekly schedule.
                </td>
              </tr>
            ) : (
              modeRoutes.map((route) => {
                const isNight = route.serviceType === 'Night';
                return (
                  <tr key={route.id} className="border-b-2 border-slate-500/85 last:border-b-0">
                    <td className="px-1.5 sm:px-3 py-1.5 align-top bg-slate-900/55">
                      <div className="flex items-center gap-1 min-w-0">
                        <span
                          className="w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: route.color }}
                        />
                        <span className="text-[11px] sm:text-xs font-extrabold text-white shrink-0">
                          #{route.num}
                          {route.branchLetter}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[10px] sm:text-[11px] font-semibold text-slate-300 truncate">
                        {route.name}
                      </div>
                      <div className="mt-1 text-[9.5px] sm:text-[10.5px] font-semibold text-slate-400">
                        Runs on:
                      </div>
                      {isNight && (
                        <div className="mt-1 text-[9.5px] font-semibold text-indigo-300 leading-tight">
                          Window:
                        </div>
                      )}
                    </td>
                    {renderDayCell(route, 'sunday', 'bg-amber-400/12')}
                    {renderDayCell(route, 'weekday', 'bg-slate-900/35')}
                    {renderDayCell(route, 'saturday', 'bg-emerald-500/12')}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
