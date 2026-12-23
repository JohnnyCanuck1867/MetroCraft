import React from 'react';
import {
  DEFAULT_SCHEDULE_DAY_COLORS,
  DayType,
  GameState,
  ServiceDayWindow,
  ServiceScheduleByDay,
} from '../../types/game';
import { getServiceWindowForDay } from '../../engine/schedule';
import { isLightHexColor } from '../../utils/format';
import {
  CONSOLE_MODULE_CLASS,
  CONSOLE_MODULE_STYLE,
  CONSOLE_SECTION_HEADER_STYLE,
  PolicyHelpTip,
} from './governanceShared';

const HOURS_24 = Array.from({ length: 24 }, (_, i) => i);
const MINUTE_STEPS = Array.from({ length: 12 }, (_, i) => i * 5);

const DAY_BLOCKS: { key: DayType; label: string }[] = [
  { key: 'weekday', label: 'Weekdays' },
  { key: 'saturday', label: 'Saturday' },
  { key: 'sunday', label: 'Sunday' },
];

// Subtle inline SVG fiber/speckle grain for aged printed timetable cardstock
const CARDSTOCK_GRAIN_SVG =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='120' height='120'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.82' numOctaves='3' stitchTiles='stitch'/%3E%3CfeColorMatrix type='saturate' values='0'/%3E%3C/filter%3E%3Crect width='120' height='120' filter='url(%23n)' opacity='0.14'/%3E%3C/svg%3E\")";

const MASTER_HELP_TEXT =
  'Night service runs independently so overlaps with day service are allowed. Keep in mind that overnight runs span into the next morning (e.g., Friday night into Saturday morning, Saturday night into Sunday morning, Sunday night into Monday). Night routes draw from the available depot vehicle pool.';

type RowGroup = 'day' | 'peak' | 'night';

interface ScheduleRowDef {
  id: string;
  label: string;
  group: RowGroup;
  startKey: keyof ServiceDayWindow;
  endKey: keyof ServiceDayWindow;
  labelClass: string;
  textClass: string;
}

const SCHEDULE_ROWS: ScheduleRowDef[] = [
  {
    id: 'day',
    label: 'Day service',
    group: 'day',
    startKey: 'dayStartHour',
    endKey: 'dayEndHour',
    labelClass: 'text-slate-200',
    textClass: 'text-[#7dff9b]',
  },
  {
    id: 'am',
    label: 'AM Peak',
    group: 'peak',
    startKey: 'amPeakStartHour',
    endKey: 'amPeakEndHour',
    labelClass: 'text-amber-300',
    textClass: 'text-amber-200',
  },
  {
    id: 'pm',
    label: 'PM Peak',
    group: 'peak',
    startKey: 'pmPeakStartHour',
    endKey: 'pmPeakEndHour',
    labelClass: 'text-amber-300',
    textClass: 'text-amber-200',
  },
  {
    id: 'night',
    label: 'Night service',
    group: 'night',
    startKey: 'nightStartHour',
    endKey: 'nightEndHour',
    labelClass: 'text-indigo-300',
    textClass: 'text-sky-300',
  },
];

function splitHourToHM(value: number): { hh: number; mm: number } {
  const norm = ((value % 24) + 24) % 24;
  const totalMin = (Math.round((norm * 60) / 5) * 5) % (24 * 60);
  return { hh: Math.floor(totalMin / 60), mm: totalMin % 60 };
}

function formatHourOption(hh: number, clockFmt: '24h' | '12h'): string {
  if (clockFmt === '12h') {
    const h12 = hh % 12 === 0 ? 12 : hh % 12;
    const suf = hh >= 12 ? 'p' : 'a';
    return `${h12}${suf}`;
  }
  return String(hh).padStart(2, '0');
}

interface SplitTimeSelectProps {
  value: number;
  clockFmt: '24h' | '12h';
  disabled?: boolean;
  textClass: string;
  ariaPrefix: string;
  onChange: (nextHourFloat: number) => void;
}

const SplitTimeSelect: React.FC<SplitTimeSelectProps> = ({
  value,
  clockFmt,
  disabled = false,
  textClass,
  ariaPrefix,
  onChange,
}) => {
  const { hh, mm } = splitHourToHM(value);

  const selectBase =
    'appearance-none text-center bg-transparent min-h-[29px] px-1 text-[11px] font-lcd font-bold tabular-nums focus:outline-none focus:bg-sky-950/35 disabled:cursor-not-allowed';

  return (
    <div
      className={`relative flex items-center justify-center rounded-md border border-zinc-950 overflow-hidden bg-[#0a120f] shadow-[inset_0_2px_4px_rgba(0,0,0,0.88),0_1px_0_rgba(255,255,255,0.06)] ${
        disabled ? 'opacity-45' : ''
      }`}
    >
      {/* Subtle station split-flap horizontal mid-seam */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-px h-[1px] bg-black/75 border-b border-white/[0.06]"
      />
      <select
        value={hh}
        disabled={disabled}
        aria-label={`${ariaPrefix} hour`}
        onChange={(e) => onChange(Number(e.target.value) + mm / 60)}
        className={`relative z-10 flex-1 min-w-0 ${selectBase} ${textClass} cursor-pointer`}
      >
        {HOURS_24.map((h) => (
          <option key={h} value={h} className="bg-[#0d1412] text-slate-100">
            {formatHourOption(h, clockFmt)}
          </option>
        ))}
      </select>
      <span
        className={`relative z-10 text-[10.5px] font-lcd font-bold select-none opacity-75 ${textClass}`}
      >
        :
      </span>
      <select
        value={mm}
        disabled={disabled}
        aria-label={`${ariaPrefix} minute`}
        onChange={(e) => onChange(hh + Number(e.target.value) / 60)}
        className={`relative z-10 flex-1 min-w-0 ${selectBase} ${textClass} cursor-pointer`}
      >
        {MINUTE_STEPS.map((m) => (
          <option key={m} value={m} className="bg-[#0d1412] text-slate-100">
            {String(m).padStart(2, '0')}
          </option>
        ))}
      </select>
    </div>
  );
};

export interface MasterSchedulePatch {
  serviceDayStartHour?: number;
  serviceDayEndHour?: number;
  amPeakStartHour?: number;
  amPeakEndHour?: number;
  pmPeakStartHour?: number;
  pmPeakEndHour?: number;
  serviceScheduleByDay?: ServiceScheduleByDay;
  masterSyncDayService?: boolean;
  masterSyncPeaks?: boolean;
  masterSyncNightService?: boolean;
}

interface MasterScheduleCardProps {
  gameState: GameState;
  clockFmt: '24h' | '12h';
  openHelpKey: string | null;
  onToggleHelp: (key: string) => void;
  onUpdateSchedule: (patch: MasterSchedulePatch) => void;
}

function buildEffectiveSchedule(gameState: GameState): ServiceScheduleByDay {
  return {
    weekday: { ...getServiceWindowForDay(gameState, 'weekday') },
    saturday: { ...getServiceWindowForDay(gameState, 'saturday') },
    sunday: { ...getServiceWindowForDay(gameState, 'sunday') },
  };
}

function copyGroup(target: ServiceDayWindow, source: ServiceDayWindow, group: RowGroup): void {
  if (group === 'day') {
    target.dayStartHour = source.dayStartHour;
    target.dayEndHour = source.dayEndHour;
  } else if (group === 'peak') {
    target.amPeakStartHour = source.amPeakStartHour;
    target.amPeakEndHour = source.amPeakEndHour;
    target.pmPeakStartHour = source.pmPeakStartHour;
    target.pmPeakEndHour = source.pmPeakEndHour;
  } else {
    target.nightStartHour = source.nightStartHour;
    target.nightEndHour = source.nightEndHour;
  }
}

function flatFieldsFromWeekday(wk: ServiceDayWindow) {
  return {
    serviceDayStartHour: wk.dayStartHour,
    serviceDayEndHour: wk.dayEndHour,
    amPeakStartHour: wk.amPeakStartHour,
    amPeakEndHour: wk.amPeakEndHour,
    pmPeakStartHour: wk.pmPeakStartHour,
    pmPeakEndHour: wk.pmPeakEndHour,
  };
}

export const MasterScheduleCard: React.FC<MasterScheduleCardProps> = ({
  gameState,
  clockFmt,
  openHelpKey,
  onToggleHelp,
  onUpdateSchedule,
}) => {
  const syncDay = gameState.masterSyncDayService ?? true;
  const syncPeaks = gameState.masterSyncPeaks ?? true;
  const syncNight = gameState.masterSyncNightService ?? true;

  const schedule = buildEffectiveSchedule(gameState);

  const isGroupLocked = (day: DayType, group: RowGroup): boolean => {
    if (day === 'weekday') return false;
    if (group === 'day') return syncDay;
    if (group === 'peak') return syncPeaks;
    return syncNight;
  };

  const handleToggleSync = (group: RowGroup, nextChecked: boolean) => {
    const next = buildEffectiveSchedule(gameState);
    if (nextChecked) {
      copyGroup(next.saturday, next.weekday, group);
      copyGroup(next.sunday, next.weekday, group);
    }
    const patch: MasterSchedulePatch = {
      serviceScheduleByDay: next,
      ...flatFieldsFromWeekday(next.weekday),
    };
    if (group === 'day') patch.masterSyncDayService = nextChecked;
    else if (group === 'peak') patch.masterSyncPeaks = nextChecked;
    else patch.masterSyncNightService = nextChecked;
    onUpdateSchedule(patch);
  };

  const handleTimeChange = (
    day: DayType,
    group: RowGroup,
    field: keyof ServiceDayWindow,
    nextVal: number
  ) => {
    const next = buildEffectiveSchedule(gameState);
    next[day] = { ...next[day], [field]: nextVal };
    if (day === 'weekday') {
      const shouldMirror =
        (group === 'day' && syncDay) ||
        (group === 'peak' && syncPeaks) ||
        (group === 'night' && syncNight);
      if (shouldMirror) {
        next.saturday = { ...next.saturday, [field]: nextVal };
        next.sunday = { ...next.sunday, [field]: nextVal };
      }
    }
    onUpdateSchedule({
      serviceScheduleByDay: next,
      ...flatFieldsFromWeekday(next.weekday),
    });
  };

  return (
    <div className={`${CONSOLE_MODULE_CLASS} space-y-3`} style={CONSOLE_MODULE_STYLE}>
      {/* Title + Info Button */}
      <div className="flex items-center gap-1.5">
        <div
          className="text-[11px] font-extrabold uppercase tracking-wider"
          style={CONSOLE_SECTION_HEADER_STYLE}
        >
          Master Schedule
        </div>
        <PolicyHelpTip
          id="master_schedule"
          text={MASTER_HELP_TEXT}
          openKey={openHelpKey}
          onToggle={onToggleHelp}
        />
      </div>

      {openHelpKey === 'master_schedule' && (
        <div className="px-2.5 py-2 rounded-lg bg-[#0b1410] border border-sky-500/35 text-[10.5px] leading-snug text-slate-300">
          {MASTER_HELP_TEXT}
        </div>
      )}

      {/* Sync Checkboxes */}
      <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 px-2.5 py-2 rounded-lg bg-[#0d1218] border border-zinc-950/90 shadow-[inset_0_1px_4px_rgba(0,0,0,0.7)]">
        <label className="inline-flex items-center gap-1.5 text-[10.5px] font-bold text-slate-200 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={syncDay}
            onChange={(e) => handleToggleSync('day', e.target.checked)}
            className="accent-emerald-400 w-3.5 h-3.5"
          />
          <span>Same day service</span>
        </label>
        <label className="inline-flex items-center gap-1.5 text-[10.5px] font-bold text-slate-200 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={syncPeaks}
            onChange={(e) => handleToggleSync('peak', e.target.checked)}
            className="accent-amber-400 w-3.5 h-3.5"
          />
          <span>Same peak hours</span>
        </label>
        <label className="inline-flex items-center gap-1.5 text-[10.5px] font-bold text-slate-200 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={syncNight}
            onChange={(e) => handleToggleSync('night', e.target.checked)}
            className="accent-sky-400 w-3.5 h-3.5"
          />
          <span>Same night service</span>
        </label>
      </div>

      {/* 3 Stacked Aged Cardstock Day-Type Blocks (Weekdays / Saturday / Sunday) */}
      <div className="space-y-2.5">
        {DAY_BLOCKS.map((block) => {
          const win = schedule[block.key];
          const cardBg =
            gameState.settings?.scheduleDayColors?.[block.key] ||
            DEFAULT_SCHEDULE_DAY_COLORS[block.key];
          const lightPaper = isLightHexColor(cardBg);
          const headingInk = lightPaper ? 'text-zinc-950' : 'text-slate-100';
          const colHeaderInk = lightPaper ? 'text-zinc-800/80' : 'text-slate-300/85';
          const dividerClass = lightPaper ? 'border-zinc-900/20' : 'border-white/15';
          const rowInk = (rowId: string) => {
            if (!lightPaper) {
              if (rowId === 'am' || rowId === 'pm') return 'text-amber-200';
              if (rowId === 'night') return 'text-sky-200';
              return 'text-slate-100';
            }
            if (rowId === 'am' || rowId === 'pm') return 'text-amber-950';
            if (rowId === 'night') return 'text-indigo-950';
            return 'text-zinc-950';
          };

          return (
            <div
              key={block.key}
              className="relative rounded-lg p-2.5 overflow-hidden border border-zinc-950 shadow-[inset_0_2px_6px_rgba(0,0,0,0.28),inset_0_0_22px_rgba(78,62,38,0.2),0_2px_6px_rgba(0,0,0,0.45)] space-y-1.5"
              style={{
                backgroundColor: cardBg,
                backgroundImage: `${CARDSTOCK_GRAIN_SVG}, radial-gradient(circle at 14% 18%, rgba(255,255,255,0.28) 0%, transparent 45%), radial-gradient(circle at 86% 84%, rgba(92,74,42,0.16) 0%, transparent 48%), linear-gradient(165deg, rgba(255,255,255,0.14) 0%, rgba(0,0,0,0.06) 100%)`,
                backgroundBlendMode: 'multiply, screen, multiply, normal',
              }}
            >
              {/* Faint worn paper crease line */}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-[50%] h-[1px] bg-gradient-to-r from-transparent via-stone-700/15 to-transparent"
              />

              <div
                className={`relative z-10 grid grid-cols-[minmax(82px,1.15fr)_1fr_1fr] items-center gap-2 pb-1 border-b ${dividerClass}`}
              >
                <span
                  className={`text-[11px] font-black uppercase tracking-wider ${headingInk}`}
                >
                  {block.label}
                </span>
                <span
                  className={`text-[9.5px] font-extrabold uppercase tracking-wider text-center ${colHeaderInk}`}
                >
                  Start
                </span>
                <span
                  className={`text-[9.5px] font-extrabold uppercase tracking-wider text-center ${colHeaderInk}`}
                >
                  End
                </span>
              </div>

              <div className="relative z-10 space-y-1.5">
                {SCHEDULE_ROWS.map((row) => {
                  const locked = isGroupLocked(block.key, row.group);
                  return (
                    <div
                      key={`${block.key}-${row.id}`}
                      className="grid grid-cols-[minmax(82px,1.15fr)_1fr_1fr] items-center gap-2"
                    >
                      <span
                        className={`text-[11px] font-extrabold truncate ${rowInk(row.id)} ${
                          locked ? 'opacity-60' : ''
                        }`}
                      >
                        {row.label}
                        {locked && (
                          <span className="sr-only"> (synced to Weekdays)</span>
                        )}
                      </span>
                      <SplitTimeSelect
                        value={win[row.startKey]}
                        clockFmt={clockFmt}
                        disabled={locked}
                        textClass={row.textClass}
                        ariaPrefix={`${block.label} ${row.label} start`}
                        onChange={(v) => handleTimeChange(block.key, row.group, row.startKey, v)}
                      />
                      <SplitTimeSelect
                        value={win[row.endKey]}
                        clockFmt={clockFmt}
                        disabled={locked}
                        textClass={row.textClass}
                        ariaPrefix={`${block.label} ${row.label} end`}
                        onChange={(v) => handleTimeChange(block.key, row.group, row.endKey, v)}
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      <p className="text-[9.5px] text-slate-400 leading-snug">
        Overnight runs carry into the next morning&apos;s calendar day. Night routes draw from
        the available depot vehicle pool.
      </p>
    </div>
  );
};
