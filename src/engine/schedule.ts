import {
  DayScheduleBlock,
  DayType,
  GameState,
  RouteScheduleByDay,
  TransitRoute,
} from '../types/game';

const DAY_NAMES_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
const WEEKEND_HEADWAY_MULTIPLIERS = {
  saturday: 1.2,
  sunday: 1.5,
} as const;

export function getDayOfWeekIndex(day: number): number {
  return ((Math.max(1, Math.floor(day)) - 1) % 7 + 7) % 7;
}

export function getDayShortName(day: number): string {
  return DAY_NAMES_SHORT[getDayOfWeekIndex(day)];
}

export function getDayType(day: number): DayType {
  const dow = getDayOfWeekIndex(day);
  if (dow === 5) return 'saturday';
  if (dow === 6) return 'sunday';
  return 'weekday';
}

export function isHourInWrappedWindow(
  hour: number,
  startHour: number,
  endHour: number
): boolean {
  const h = ((hour % 24) + 24) % 24;
  const s = ((startHour % 24) + 24) % 24;
  const e = ((endHour % 24) + 24) % 24;
  if (Math.abs(s - e) < 0.001) return true;
  if (s < e) {
    return h >= s && h < e;
  }
  // Wraps past midnight (e.g. 23:00 to 05:30 or 01:30 to 05:30)
  return h >= s || h < e;
}

export function formatHourClock(hourFloat: number, clockFormat: '24h' | '12h' = '24h'): string {
  const normalized = ((hourFloat % 24) + 24) % 24;
  const hh24 = Math.floor(normalized);
  const mm = Math.round((normalized - hh24) * 60) % 60;
  if (clockFormat === '12h') {
    const ampm = hh24 >= 12 ? 'PM' : 'AM';
    const hh12 = hh24 % 12 === 0 ? 12 : hh24 % 12;
    return `${hh12}:${String(mm).padStart(2, '0')} ${ampm}`;
  }
  return `${String(hh24).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function createDefaultRouteSchedule(
  peakHeadway = 10,
  offPeakHeadway = 20,
  isNight = false,
  nightHeadway = 30,
  nightStart = 1.5,
  nightEnd = 5.5
): RouteScheduleByDay {
  const mk = (mult = 1): DayScheduleBlock => ({
    peakHeadway: isNight ? nightHeadway : Math.min(60, Math.round(peakHeadway * mult)),
    offPeakHeadway: isNight ? nightHeadway : Math.min(60, Math.round(offPeakHeadway * mult)),
    runsPeak: true,
    runsOffPeak: true,
    ...(isNight ? { nightStartHour: nightStart, nightEndHour: nightEnd } : {}),
  });

  return {
    weekday: mk(1),
    saturday: mk(isNight ? 1 : WEEKEND_HEADWAY_MULTIPLIERS.saturday),
    sunday: mk(isNight ? 1 : WEEKEND_HEADWAY_MULTIPLIERS.sunday),
  };
}

export function ensureRouteSchedule(
  route: TransitRoute,
  gameState?: Partial<GameState>
): RouteScheduleByDay {
  const isNight = route.serviceType === 'Night';
  const defNightStart = gameState?.serviceDayEndHour ?? 1.5;
  const defNightEnd = gameState?.serviceDayStartHour ?? 5.5;
  const defNightHw = route.nightHeadway ?? gameState?.defaultNightHeadway ?? 30;
  const basePeak = route.peakHeadway ?? gameState?.defaultPeakHeadway ?? 10;
  const baseOffPeak = route.offPeakHeadway ?? gameState?.defaultOffPeakHeadway ?? 20;

  if (!route.schedule) {
    return createDefaultRouteSchedule(
      basePeak,
      baseOffPeak,
      isNight,
      defNightHw,
      defNightStart,
      defNightEnd
    );
  }

  const norm = (b?: Partial<DayScheduleBlock>, fallbackPeak = basePeak, fallbackOff = baseOffPeak): DayScheduleBlock => ({
    peakHeadway: typeof b?.peakHeadway === 'number' ? b.peakHeadway : fallbackPeak,
    offPeakHeadway: typeof b?.offPeakHeadway === 'number' ? b.offPeakHeadway : fallbackOff,
    runsPeak: b?.runsPeak ?? true,
    runsOffPeak: b?.runsOffPeak ?? true,
    nightStartHour:
      typeof b?.nightStartHour === 'number'
        ? b.nightStartHour
        : isNight
        ? defNightStart
        : undefined,
    nightEndHour:
      typeof b?.nightEndHour === 'number'
        ? b.nightEndHour
        : isNight
        ? defNightEnd
        : undefined,
  });

  return {
    weekday: norm(route.schedule.weekday, basePeak, baseOffPeak),
    saturday: norm(
      route.schedule.saturday,
      isNight ? defNightHw : Math.min(60, Math.round(basePeak * WEEKEND_HEADWAY_MULTIPLIERS.saturday)),
      isNight ? defNightHw : Math.min(60, Math.round(baseOffPeak * WEEKEND_HEADWAY_MULTIPLIERS.saturday))
    ),
    sunday: norm(
      route.schedule.sunday,
      isNight ? defNightHw : Math.min(60, Math.round(basePeak * WEEKEND_HEADWAY_MULTIPLIERS.sunday)),
      isNight ? defNightHw : Math.min(60, Math.round(baseOffPeak * WEEKEND_HEADWAY_MULTIPLIERS.sunday))
    ),
  };
}

export function isPeakHour(hour: number, gameState?: Partial<GameState>): boolean {
  const amStart = gameState?.amPeakStartHour ?? 7.0;
  const amEnd = gameState?.amPeakEndHour ?? 9.5;
  const pmStart = gameState?.pmPeakStartHour ?? 15.5;
  const pmEnd = gameState?.pmPeakEndHour ?? 18.5;
  // Consistent across Weekdays, Saturday, and Sunday per spec
  return isHourInWrappedWindow(hour, amStart, amEnd) || isHourInWrappedWindow(hour, pmStart, pmEnd);
}

export function isAgencyOvernightWindow(hour: number, gameState?: Partial<GameState>): boolean {
  const dayStart = gameState?.serviceDayStartHour ?? 5.5;
  const dayEnd = gameState?.serviceDayEndHour ?? 1.5;
  return isHourInWrappedWindow(hour, dayEnd, dayStart);
}

export function isRouteActiveAtSimTime(
  route: TransitRoute,
  gameState: GameState
): boolean {
  if (route.isBlueprint || route.paused) return false;
  const dayType = getDayType(gameState.day);
  const sched = ensureRouteSchedule(route, gameState)[dayType];
  const hour = gameState.hour;

  if (route.serviceType === 'Night') {
    const anyDayNight = sched.runsPeak || sched.runsOffPeak;
    if (!anyDayNight) return false;
    const startH = sched.nightStartHour ?? gameState.serviceDayEndHour ?? 1.5;
    const endH = sched.nightEndHour ?? gameState.serviceDayStartHour ?? 5.5;
    return isHourInWrappedWindow(hour, startH, endH);
  }

  // Daytime routes run outside agency overnight gap (i.e. inside service day)
  if (isAgencyOvernightWindow(hour, gameState)) return false;
  const peak = isPeakHour(hour, gameState);
  return peak ? sched.runsPeak : sched.runsOffPeak;
}

export function getActiveHeadwayForRoute(
  route: TransitRoute,
  gameState: GameState
): number {
  const dayType = getDayType(gameState.day);
  const sched = ensureRouteSchedule(route, gameState)[dayType];
  if (route.serviceType === 'Night') {
    return sched.offPeakHeadway ?? route.nightHeadway ?? gameState.defaultNightHeadway ?? 30;
  }
  return isPeakHour(gameState.hour, gameState) ? sched.peakHeadway : sched.offPeakHeadway;
}
