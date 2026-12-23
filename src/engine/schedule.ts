import {
  DayScheduleBlock,
  DayType,
  GameState,
  RouteScheduleByDay,
  RouteStop,
  ServiceDayWindow,
  ServiceScheduleByDay,
  TileCoord,
  TransitRoute,
  isInfraOperational,
} from '../types/game';

const WEEKEND_HEADWAY_MULTIPLIERS = {
  saturday: 1.2,
  sunday: 1.5,
} as const;

export function getDayOfWeekIndex(day: number): number {
  return ((Math.max(1, Math.floor(day)) - 1) % 7 + 7) % 7;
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

export function getWrappedWindowMidpoint(startHour: number, endHour: number): number {
  const s = ((startHour % 24) + 24) % 24;
  const e = ((endHour % 24) + 24) % 24;
  const span = e > s ? e - s : 24 - s + e;
  return (s + span / 2) % 24;
}

export function createDefaultServiceScheduleByDay(
  base?: Partial<ServiceDayWindow>
): ServiceScheduleByDay {
  const make = (): ServiceDayWindow => ({
    dayStartHour: typeof base?.dayStartHour === 'number' ? base.dayStartHour : 5.5,
    dayEndHour: typeof base?.dayEndHour === 'number' ? base.dayEndHour : 1.5,
    amPeakStartHour: typeof base?.amPeakStartHour === 'number' ? base.amPeakStartHour : 7.0,
    amPeakEndHour: typeof base?.amPeakEndHour === 'number' ? base.amPeakEndHour : 9.5,
    pmPeakStartHour: typeof base?.pmPeakStartHour === 'number' ? base.pmPeakStartHour : 15.5,
    pmPeakEndHour: typeof base?.pmPeakEndHour === 'number' ? base.pmPeakEndHour : 18.5,
    nightStartHour: typeof base?.nightStartHour === 'number' ? base.nightStartHour : 1.5,
    nightEndHour: typeof base?.nightEndHour === 'number' ? base.nightEndHour : 5.5,
  });
  return {
    weekday: make(),
    saturday: make(),
    sunday: make(),
  };
}

export function getServiceWindowForDay(
  gameState?: Partial<GameState>,
  dayType?: DayType
): ServiceDayWindow {
  const resolvedDay: DayType = dayType ?? getDayType(gameState?.day ?? 1);
  const legacyBase: ServiceDayWindow = {
    dayStartHour: gameState?.serviceDayStartHour ?? 5.5,
    dayEndHour: gameState?.serviceDayEndHour ?? 1.5,
    amPeakStartHour: gameState?.amPeakStartHour ?? 7.0,
    amPeakEndHour: gameState?.amPeakEndHour ?? 9.5,
    pmPeakStartHour: gameState?.pmPeakStartHour ?? 15.5,
    pmPeakEndHour: gameState?.pmPeakEndHour ?? 18.5,
    nightStartHour: gameState?.serviceDayEndHour ?? 1.5,
    nightEndHour: gameState?.serviceDayStartHour ?? 5.5,
  };
  const byDay = gameState?.serviceScheduleByDay;
  const pick = (src?: Partial<ServiceDayWindow>): ServiceDayWindow => ({
    dayStartHour:
      typeof src?.dayStartHour === 'number' ? src.dayStartHour : legacyBase.dayStartHour,
    dayEndHour:
      typeof src?.dayEndHour === 'number' ? src.dayEndHour : legacyBase.dayEndHour,
    amPeakStartHour:
      typeof src?.amPeakStartHour === 'number'
        ? src.amPeakStartHour
        : legacyBase.amPeakStartHour,
    amPeakEndHour:
      typeof src?.amPeakEndHour === 'number' ? src.amPeakEndHour : legacyBase.amPeakEndHour,
    pmPeakStartHour:
      typeof src?.pmPeakStartHour === 'number'
        ? src.pmPeakStartHour
        : legacyBase.pmPeakStartHour,
    pmPeakEndHour:
      typeof src?.pmPeakEndHour === 'number' ? src.pmPeakEndHour : legacyBase.pmPeakEndHour,
    nightStartHour:
      typeof src?.nightStartHour === 'number' ? src.nightStartHour : legacyBase.nightStartHour,
    nightEndHour:
      typeof src?.nightEndHour === 'number' ? src.nightEndHour : legacyBase.nightEndHour,
  });

  const wk = pick(byDay?.weekday);
  if (resolvedDay === 'weekday') return wk;
  const raw = pick(byDay?.[resolvedDay]);
  const syncDay = gameState?.masterSyncDayService ?? true;
  const syncPeaks = gameState?.masterSyncPeaks ?? true;
  const syncNight = gameState?.masterSyncNightService ?? true;
  return {
    dayStartHour: syncDay ? wk.dayStartHour : raw.dayStartHour,
    dayEndHour: syncDay ? wk.dayEndHour : raw.dayEndHour,
    amPeakStartHour: syncPeaks ? wk.amPeakStartHour : raw.amPeakStartHour,
    amPeakEndHour: syncPeaks ? wk.amPeakEndHour : raw.amPeakEndHour,
    pmPeakStartHour: syncPeaks ? wk.pmPeakStartHour : raw.pmPeakStartHour,
    pmPeakEndHour: syncPeaks ? wk.pmPeakEndHour : raw.pmPeakEndHour,
    nightStartHour: syncNight ? wk.nightStartHour : raw.nightStartHour,
    nightEndHour: syncNight ? wk.nightEndHour : raw.nightEndHour,
  };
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
  const wkWindow = getServiceWindowForDay(gameState, 'weekday');
  const defNightStart = wkWindow.nightStartHour;
  const defNightEnd = wkWindow.nightEndHour;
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

  const norm = (
    b?: Partial<DayScheduleBlock>,
    fallbackPeak = basePeak,
    fallbackOff = baseOffPeak,
    dayKey: DayType = 'weekday'
  ): DayScheduleBlock => {
    const dayWin = getServiceWindowForDay(gameState, dayKey);
    return {
      peakHeadway: typeof b?.peakHeadway === 'number' ? b.peakHeadway : fallbackPeak,
      offPeakHeadway: typeof b?.offPeakHeadway === 'number' ? b.offPeakHeadway : fallbackOff,
      runsPeak: b?.runsPeak ?? true,
      runsOffPeak: b?.runsOffPeak ?? true,
      nightStartHour:
        typeof b?.nightStartHour === 'number'
          ? b.nightStartHour
          : isNight
          ? dayWin.nightStartHour
          : undefined,
      nightEndHour:
        typeof b?.nightEndHour === 'number'
          ? b.nightEndHour
          : isNight
          ? dayWin.nightEndHour
          : undefined,
    };
  };

  return {
    weekday: norm(route.schedule.weekday, basePeak, baseOffPeak, 'weekday'),
    saturday: norm(
      route.schedule.saturday,
      isNight ? defNightHw : Math.min(60, Math.round(basePeak * WEEKEND_HEADWAY_MULTIPLIERS.saturday)),
      isNight ? defNightHw : Math.min(60, Math.round(baseOffPeak * WEEKEND_HEADWAY_MULTIPLIERS.saturday)),
      'saturday'
    ),
    sunday: norm(
      route.schedule.sunday,
      isNight ? defNightHw : Math.min(60, Math.round(basePeak * WEEKEND_HEADWAY_MULTIPLIERS.sunday)),
      isNight ? defNightHw : Math.min(60, Math.round(baseOffPeak * WEEKEND_HEADWAY_MULTIPLIERS.sunday)),
      'sunday'
    ),
  };
}

export function isPeakHour(hour: number, gameState?: Partial<GameState>): boolean {
  const w = getServiceWindowForDay(gameState);
  return (
    isHourInWrappedWindow(hour, w.amPeakStartHour, w.amPeakEndHour) ||
    isHourInWrappedWindow(hour, w.pmPeakStartHour, w.pmPeakEndHour)
  );
}

export function isAgencyOvernightWindow(hour: number, gameState?: Partial<GameState>): boolean {
  const w = getServiceWindowForDay(gameState);
  return isHourInWrappedWindow(hour, w.dayEndHour, w.dayStartHour);
}

export function isAgencyNightServiceWindow(hour: number, gameState?: Partial<GameState>): boolean {
  const w = getServiceWindowForDay(gameState);
  return isHourInWrappedWindow(hour, w.nightStartHour, w.nightEndHour);
}

export function isRouteActiveAtSimTime(
  route: TransitRoute,
  gameState: GameState
): boolean {
  if (route.isBlueprint || route.paused) return false;
  const dayType = getDayType(gameState.day);
  const sched = ensureRouteSchedule(route, gameState)[dayType];
  const dayWin = getServiceWindowForDay(gameState, dayType);
  const hour = gameState.hour;

  if (route.serviceType === 'Night') {
    const anyDayNight = sched.runsPeak || sched.runsOffPeak;
    if (!anyDayNight) return false;
    const startH = sched.nightStartHour ?? dayWin.nightStartHour;
    const endH = sched.nightEndHour ?? dayWin.nightEndHour;
    return isHourInWrappedWindow(hour, startH, endH);
  }

  // Daytime routes run outside agency overnight gap (i.e. inside day service window)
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

export interface TerminusStopTarget {
  kind: 'tagged' | 'facility' | 'fallback';
  stopId?: string;
  x: number;
  y: number;
  tier: number;
  dirX?: number;
  dirY?: number;
  pathIdx?: number;
}

function isStopOnTerminusFacility(stop: RouteStop, gameState?: Partial<GameState>): boolean {
  if (!gameState) return false;
  const stTier = stop.tier ?? 0;

  if (
    gameState.busTerminals?.some((bt) => {
      if (!isInfraOperational(bt)) return false;
      if (bt.tiles?.some((t) => t.x === stop.x && t.y === stop.y)) {
        return true;
      }
      if (bt.stationTiles?.some((st) => st.x === stop.x && st.y === stop.y)) {
        return true;
      }
      return false;
    })
  ) {
    return true;
  }

  if (
    gameState.loops?.some((lp) => {
      if (!isInfraOperational(lp) || (lp.tier ?? 0) !== stTier) return false;
      const tiles = lp.tiles && lp.tiles.length > 0 ? lp.tiles : [{ x: lp.x, y: lp.y }];
      return tiles.some((lt) => Math.abs(lt.x - stop.x) + Math.abs(lt.y - stop.y) <= 1);
    })
  ) {
    return true;
  }

  if (
    gameState.pois?.some((p) => {
      if (p.type !== 'union_hub') return false;
      if (p.rect) {
        return (
          stop.x >= p.rect.x &&
          stop.x < p.rect.x + p.rect.w &&
          stop.y >= p.rect.y &&
          stop.y < p.rect.y + p.rect.h
        );
      }
      return Math.abs(p.x - stop.x) + Math.abs(p.y - stop.y) <= 1;
    })
  ) {
    return true;
  }

  return false;
}

/**
 * Smart terminus lookup order:
 * 1. Explicitly tagged `isTerminus` stops (all of them, preserving direction).
 * 2. First stop sitting on a Bus Terminal, Streetcar Loop, or Union Hub.
 * 3. First stop (`stops[0]`), or `path[0]` if no stops exist.
 */
export function getRouteTerminusTargets(
  route: TransitRoute,
  gameState?: Partial<GameState>
): TerminusStopTarget[] {
  const stops = route.stops || [];
  const toTarget = (
    s: RouteStop,
    kind: TerminusStopTarget['kind']
  ): TerminusStopTarget => ({
    kind,
    stopId: s.id,
    x: s.x,
    y: s.y,
    tier: s.tier ?? 0,
    dirX: s.dirX,
    dirY: s.dirY,
    pathIdx: s.pathIdx,
  });

  const tagged = stops.filter((s) => Boolean(s.isTerminus));
  if (tagged.length > 0) {
    return tagged.map((s) => toTarget(s, 'tagged'));
  }

  if (gameState && stops.length > 0) {
    const facilityStop = stops.find((s) => isStopOnTerminusFacility(s, gameState));
    if (facilityStop) {
      return [toTarget(facilityStop, 'facility')];
    }
  }

  if (stops.length > 0) {
    return [toTarget(stops[0], 'fallback')];
  }

  if (route.path && route.path.length > 0) {
    const p0 = route.path[0];
    return [{ kind: 'fallback', x: p0.x, y: p0.y, tier: p0.tier ?? 0, pathIdx: 0 }];
  }

  return [];
}

/**
 * Checks whether a vehicle traveling in `(travelDx, travelDy)` arriving at `(pathIdx, pt)`
 * matches one of the route's terminus targets. Respects directional curb tags (`dirX`, `dirY`)
 * so a NB terminus never pulls in a SB vehicle on the same tile.
 */
export function isStopMatchingTerminus(
  route: TransitRoute,
  gameState: Partial<GameState> | undefined,
  pathIdx: number,
  pt: TileCoord,
  travelDx: number,
  travelDy: number
): boolean {
  const targets = getRouteTerminusTargets(route, gameState);
  if (targets.length === 0) return false;

  const path = route.path || [];
  const first = path[0];
  const last = path[path.length - 1];
  const isClosedCircuit =
    path.length >= 4 &&
    Boolean(first && last) &&
    Math.abs(first.x - last.x) + Math.abs(first.y - last.y) <= 1;
  const isBidirectionalLinearRail = !isClosedCircuit && route.mode !== 'bus';
  const ptTier = pt.tier ?? 0;

  return targets.some((t) => {
    if (t.x !== pt.x || t.y !== pt.y) return false;
    if ((t.tier ?? 0) !== ptTier) return false;
    if (!isBidirectionalLinearRail && t.dirX !== undefined && t.dirY !== undefined) {
      if (travelDx !== 0 || travelDy !== 0) {
        return t.dirX === travelDx && t.dirY === travelDy;
      }
      return false;
    }
    if (t.pathIdx !== undefined && t.dirX === undefined && t.dirY === undefined) {
      return t.pathIdx === pathIdx;
    }
    return true;
  });
}

function hoursUntilClock(fromHour: number, toHour: number): number {
  const d = (((toHour - fromHour) % 24) + 24) % 24;
  return d < 0.0001 ? 24 : d;
}

/**
 * Returns minutes remaining until the next schedule wind-down transition
 * (`Peak → Off-Peak`, `Day → End`, or `Night → End`) for this route.
 */
export function getMinutesToNextServiceTransition(
  route: TransitRoute,
  gameState: Partial<GameState>
): number {
  const dayType = getDayType(gameState.day ?? 1);
  const w = getServiceWindowForDay(gameState, dayType);
  const hour = gameState.hour ?? 8;

  if (route.serviceType === 'Night') {
    const sched = ensureRouteSchedule(route, gameState)[dayType];
    const startH = sched.nightStartHour ?? w.nightStartHour;
    const endH = sched.nightEndHour ?? w.nightEndHour;
    if (!isHourInWrappedWindow(hour, startH, endH)) return 0;
    return hoursUntilClock(hour, endH) * 60;
  }

  if (isAgencyOvernightWindow(hour, gameState)) return 0;

  if (isHourInWrappedWindow(hour, w.amPeakStartHour, w.amPeakEndHour)) {
    return hoursUntilClock(hour, w.amPeakEndHour) * 60;
  }
  if (isHourInWrappedWindow(hour, w.pmPeakStartHour, w.pmPeakEndHour)) {
    return hoursUntilClock(hour, w.pmPeakEndHour) * 60;
  }
  return hoursUntilClock(hour, w.dayEndHour) * 60;
}

/**
 * Look-ahead dispatch guard: skip dispatching an extra run when it would overrun
 * the upcoming service transition by more than `min(15 min, 50% of one leg)`.
 */
export function shouldDispatchRunBeforeTransition(
  minutesToTransition: number,
  legMinutes: number
): boolean {
  if (!Number.isFinite(minutesToTransition)) return true;
  const safeLeg = Math.max(1, legMinutes);
  const maxOverrun = Math.min(15, 0.5 * safeLeg);
  return safeLeg - minutesToTransition <= maxOverrun;
}
