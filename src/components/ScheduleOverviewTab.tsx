import React, { useEffect, useState } from 'react';
import {
  DEFAULT_SCHEDULE_DAY_COLORS,
  DayScheduleBlock,
  DayType,
  GameState,
  RouteScheduleByDay,
  TransitMode,
  TransitRoute,
  isInfraOperational,
} from '../types/game';
import {
  ensureRouteSchedule,
  formatHourClock,
  getDayType,
  getServiceWindowForDay,
} from '../engine/schedule';
import { HardSwitchKey, LcdWell } from './console/ConsolePrimitives';
import { GUNMETAL_PLATE_BG } from './console/consoleTokens';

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
      className="w-8 sm:w-10 px-0.5 sm:px-1 py-0.5 rounded bg-[#0b1410] border border-zinc-950 shadow-[inset_0_1px_3px_rgba(0,0,0,0.9),0_1px_0_rgba(255,255,255,0.08)] text-center font-lcd text-[10.5px] sm:text-[11px] font-bold text-[#7dff9b] tabular-nums focus:outline-none focus:border-emerald-400/75"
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

  const activeDayType = getDayType(gameState.day);
  const activeWin = getServiceWindowForDay(gameState, activeDayType);
  const peaksDiffer = !(gameState.masterSyncPeaks ?? true);
  const dayLabel =
    activeDayType === 'saturday' ? 'SAT' : activeDayType === 'sunday' ? 'SUN' : 'WK';
  const amPeakLabel = `${formatHourClock(activeWin.amPeakStartHour, clockFmt)}–${formatHourClock(
    activeWin.amPeakEndHour,
    clockFmt
  )}`;
  const pmPeakLabel = `${formatHourClock(
    activeWin.pmPeakStartHour,
    clockFmt
  )}–${formatHourClock(activeWin.pmPeakEndHour, clockFmt)}`;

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
      const dayWin = getServiceWindowForDay(gameState, dayType);
      const nightOn = sched.runsPeak || sched.runsOffPeak;
      const startH = sched.nightStartHour ?? dayWin.nightStartHour;
      const endH = sched.nightEndHour ?? dayWin.nightEndHour;
      const nightHw = sched.offPeakHeadway ?? route.nightHeadway ?? 30;

      return (
        <td className={`px-1 sm:px-2 py-1.5 align-top border-l border-zinc-950/90 ${bgClass}`}>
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
                className="accent-sky-400 w-3.5 h-3.5"
              />
            </label>
          </div>

          <div className="mt-1 flex flex-col sm:flex-row items-stretch sm:items-center gap-0.5 sm:gap-1 text-[9.5px] font-lcd tabular-nums">
            <select
              value={startH}
              onChange={(e) =>
                handlePatchDayBlock(route, dayType, { nightStartHour: Number(e.target.value) })
              }
              className="w-full sm:w-auto bg-[#0b1410] border border-zinc-950 rounded px-0.5 py-0.5 text-[9.5px] text-[#7dff9b]"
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
              className="w-full sm:w-auto bg-[#0b1410] border border-zinc-950 rounded px-0.5 py-0.5 text-[9.5px] text-[#7dff9b]"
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
      <td className={`px-1 sm:px-2 py-1.5 align-top border-l border-zinc-950/90 ${bgClass}`}>
        <div className="flex flex-col sm:flex-row sm:flex-wrap items-center gap-1 sm:gap-x-2 text-[10px] sm:text-[11px] font-semibold text-slate-100">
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
      {/* Top Mode Switcher Switch Bay */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="grid grid-cols-4 sm:flex sm:items-center gap-1.5 bg-[#0d1218] p-1 rounded-xl border border-zinc-950 shadow-[inset_0_2px_5px_rgba(0,0,0,0.75)] w-full sm:w-auto">
          {MODE_TABS.map((m) => {
            const count = gameState.routes.filter(
              (r) => isInfraOperational(r) && r.mode === m.id
            ).length;
            const active = selectedMode === m.id;
            return (
              <HardSwitchKey
                key={m.id}
                compact
                tone="frost"
                active={active}
                onClick={() => setSelectedMode(m.id)}
                className="min-h-[32px] !px-1.5 sm:!px-2.5 text-[10.5px] sm:text-xs truncate"
              >
                {m.label} ({count})
              </HardSwitchKey>
            );
          })}
        </div>

        <div className="text-[10.5px] sm:text-[11px] text-slate-300 flex flex-wrap items-center gap-2">
          <LcdWell className="px-2 py-0.5 text-[10.5px] font-bold">
            {peaksDiffer ? `${dayLabel} PEAK` : 'PEAK'} {amPeakLabel} &amp; {pmPeakLabel}
          </LcdWell>
          <span className="text-slate-400">P = Peak · O = Off-Peak · min</span>
        </div>
      </div>

      {/* Single-Screen Color-Coded Master Schedule Matrix */}
      <div className="rounded-xl border border-zinc-950 overflow-hidden bg-[#12171e] shadow-[inset_0_2px_6px_rgba(0,0,0,0.65),0_4px_12px_rgba(0,0,0,0.45)]">
        <table className="w-full table-fixed border-collapse text-left">
          <thead>
            <tr
              className="border-b-2 border-zinc-950 text-[10.5px] sm:text-xs font-extrabold uppercase tracking-wider"
              style={{ backgroundImage: GUNMETAL_PLATE_BG }}
            >
              <th className="px-1.5 sm:px-3 py-2 text-slate-200 w-[26%]">
                Route
              </th>
              <th
                className="px-1 sm:px-2 py-2 text-amber-200 bg-amber-950/35 border-l border-zinc-950/90 border-t-[3px] text-center sm:text-left"
                style={{
                  borderTopColor:
                    gameState.settings?.scheduleDayColors?.sunday ||
                    DEFAULT_SCHEDULE_DAY_COLORS.sunday,
                }}
              >
                <span className="sm:hidden">Sun</span>
                <span className="hidden sm:inline">Sunday</span>
              </th>
              <th
                className="px-1 sm:px-2 py-2 text-slate-100 bg-black/20 border-l border-zinc-950/90 border-t-[3px] text-center sm:text-left"
                style={{
                  borderTopColor:
                    gameState.settings?.scheduleDayColors?.weekday ||
                    DEFAULT_SCHEDULE_DAY_COLORS.weekday,
                }}
              >
                <span className="sm:hidden">Wkdy</span>
                <span className="hidden sm:inline">Weekdays</span>
              </th>
              <th
                className="px-1 sm:px-2 py-2 text-emerald-200 bg-emerald-950/35 border-l border-zinc-950/90 border-t-[3px] text-center sm:text-left"
                style={{
                  borderTopColor:
                    gameState.settings?.scheduleDayColors?.saturday ||
                    DEFAULT_SCHEDULE_DAY_COLORS.saturday,
                }}
              >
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
                  <tr key={route.id} className="border-b border-zinc-950/90 last:border-b-0">
                    <td className="px-1.5 sm:px-3 py-1.5 align-top bg-[#1a2029]">
                      <div className="flex items-center gap-1 min-w-0">
                        <span
                          className="w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-full shrink-0 border border-black/40"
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
                        <div className="mt-1 text-[9.5px] font-semibold text-sky-300 leading-tight">
                          Window:
                        </div>
                      )}
                    </td>
                    {renderDayCell(route, 'sunday', 'bg-amber-950/15')}
                    {renderDayCell(route, 'weekday', 'bg-[#141a22]')}
                    {renderDayCell(route, 'saturday', 'bg-emerald-950/15')}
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
