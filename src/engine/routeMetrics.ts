import {
  DayType,
  GameState,
  KM_PER_TILE,
  ROAD_TIERS,
  TrackSegment,
  TransitRoute,
} from '../types/game';
import { idxOf } from './cityGenerator';
import {
  EffectiveRouteFleetProfile,
  FleetPeriod,
  getActiveFleetPeriodForRoute,
  getEffectiveRouteFleetProfile,
} from './fleetMix';
import { getDayType, getServiceWindowForDay, getWrappedWindowMidpoint } from './schedule';
import { getRouteDirectionAt } from './stopPlacement';
import { getBusTerminalAtTile } from './terminals';
import { computeCivilCurveSpeed } from './trackCurves';
import { computeTrafficSpeedMultiplier, getTransitModeShiftRelief } from './traffic';
import { isTileInPhase1Rsz } from './redevelopment';
import {
  getEffectiveSurfaceRoadTierAt,
  getOverpassCrossingRoadTier,
} from './routing/roadLanesAndStreetcar';

export interface RouteMetrics {
  oneWayKm: number;
  commercialSpeed: number;
  oneWayMin: number;
  roundTripMin: number;
  reqPeak: number;
  reqOffPeak: number;
  reqNight: number;
  stopsCount: number;
  peakCommercialSpeed?: number;
  offPeakCommercialSpeed?: number;
  peakRoundTripMin: number;
  offPeakRoundTripMin: number;
  nightRoundTripMin: number;
  peakFleetCount: number;
  offPeakFleetCount: number;
  nightFleetCount: number;
  peakServiceHeadwayMin: number | null;
  offPeakServiceHeadwayMin: number | null;
  nightServiceHeadwayMin: number | null;
}

interface TileEvalEntry {
  x: number;
  y: number;
  ti: number;
  ptTier: number;
  rTier: number;
  track?: TrackSegment;
  isCurve: boolean;
  stepDx: number;
  stepDy: number;
  isStop: boolean;
  avgPax: number;
  islandMult: number;
  paymentDwellMult: number;
}

function buildRouteEvalEntries(gameState: GameState, route: TransitRoute): {
  entries: TileEvalEntry[];
  stopsCount: number;
} {
  const cashOnly =
    gameState.paymentMethods &&
    gameState.paymentMethods.cash &&
    !gameState.paymentMethods.smartcard &&
    !gameState.paymentMethods.tapCard;
  const hasTap = gameState.paymentMethods?.tapCard ?? true;
  const paymentDwellMult = cashOnly ? 1.18 : hasTap ? 0.92 : 1.0;

  let stopsCount = 0;
  const entries: TileEvalEntry[] = [];

  for (let i = 0; i < route.path.length; i++) {
    const pt = route.path[i];
    const ti = idxOf(pt.x, pt.y);
    const rTier = gameState.roadTierArr[ti];
    const ptTier = pt.tier ?? 0;
    const track =
      route.mode !== 'bus'
        ? gameState.tracks.find((t) => t.x === pt.x && t.y === pt.y && t.tier === ptTier) ||
          gameState.tracks.find((t) => t.x === pt.x && t.y === pt.y)
        : undefined;

    let isCurve = false;
    if (i > 0 && i < route.path.length - 1) {
      const prev = route.path[i - 1];
      const next = route.path[i + 1];
      isCurve = prev.x !== next.x && prev.y !== next.y;
    }

    const stepDir = getRouteDirectionAt(route.path, i);
    const isStop =
      route.stops && route.stops.length > 0
        ? route.stops.some((s) => {
            if (s.pathIdx !== undefined) return s.pathIdx === i;
            if (s.x !== pt.x || s.y !== pt.y) return false;
            if (s.dirX !== undefined && s.dirY !== undefined) {
              return s.dirX === stepDir.dx && s.dirY === stepDir.dy;
            }
            return true;
          })
        : i === 0 || i === route.path.length - 1;

    if (isStop) stopsCount++;

    const nearIsland = isStop
      ? gameState.safetyIslands.some(
          (isl) => Math.abs(isl.x - pt.x) + Math.abs(isl.y - pt.y) <= 1
        )
      : false;
    const avgPax = isStop
      ? Math.max(2, Math.min(18, Math.round((gameState.demandArr[ti] || 10) * 0.14)))
      : 0;
    const islandMult = nearIsland && route.mode === 'streetcar' ? 0.7 : 1.0;

    entries.push({
      x: pt.x,
      y: pt.y,
      ti,
      ptTier,
      rTier,
      track,
      isCurve,
      stepDx: stepDir.dx,
      stepDy: stepDir.dy,
      isStop,
      avgPax,
      islandMult,
      paymentDwellMult,
    });
  }

  return { entries, stopsCount };
}

function evaluateTripAtTime(
  gameState: GameState,
  route: TransitRoute,
  entries: TileEvalEntry[],
  hour: number,
  dayType: DayType,
  transitRelief: number,
  fleet: EffectiveRouteFleetProfile
): { oneWayMin: number; roundTripMin: number; commercialSpeed: number } {
  const totalKm = entries.length * KM_PER_TILE;
  let totalTravelHours = 0;

  for (const e of entries) {
    let segSpeed = fleet.avgMaxSpeed;
    const trafficMult = computeTrafficSpeedMultiplier(
      gameState,
      e.x,
      e.y,
      route.mode,
      e.track,
      hour,
      dayType,
      e.stepDx,
      e.stepDy,
      transitRelief
    );

    if (route.mode === 'bus') {
      const term = getBusTerminalAtTile(gameState, e.x, e.y);
      if (term) {
        const termCap = term.speedLimitKmh ?? gameState.busTerminalSpeedLimit ?? 15;
        segSpeed = Math.min(segSpeed, termCap);
      } else {
        const effTier = getEffectiveSurfaceRoadTierAt(gameState, e.x, e.y, e.stepDx, e.stepDy);
        const roadSpd = ROAD_TIERS[effTier]?.speed || 40;
        segSpeed = Math.min(segSpeed, roadSpd * trafficMult);
      }
    } else {
      const tr = e.track;
      if (tr) {
        segSpeed = Math.min(segSpeed, tr.speed);
        if (tr.curveSpeedLimit || tr.curveRadiusM) {
          const cLim = tr.curveSpeedLimit ?? computeCivilCurveSpeed(tr.curveRadiusM, tr.speed);
          segSpeed = Math.min(segSpeed, cLim);
        }
        if (tr.trackCount === 4) {
          segSpeed = Math.min(fleet.avgMaxSpeed, segSpeed * 1.12);
        } else if (tr.trackCount === 3) {
          segSpeed = Math.min(fleet.avgMaxSpeed, segSpeed * 1.06);
        }
        if (tr.tier === 0 && route.mode !== 'subway') {
          const effTier =
            e.rTier === 5
              ? getOverpassCrossingRoadTier(gameState, e.x, e.y) || 2
              : getEffectiveSurfaceRoadTierAt(gameState, e.x, e.y, e.stepDx, e.stepDy);
          const roadSpd = ROAD_TIERS[effTier]?.speed || 50;
          if (tr.id === 'track_sc_mixed') {
            segSpeed = Math.min(segSpeed, roadSpd * trafficMult);
          } else if (!tr.corridorId) {
            segSpeed = Math.min(segSpeed * trafficMult, roadSpd + 10);
          }
        }
      }
      if (e.isCurve && !tr?.corridorId) {
        segSpeed = Math.min(segSpeed, route.mode === 'subway' ? 42 : 28);
      }
    }

    const inPhase1Rsz = e.ptTier <= -2 && isTileInPhase1Rsz(gameState, e.x, e.y);
    if (inPhase1Rsz) {
      segSpeed = Math.min(segSpeed, 28);
    }

    if (e.isStop && !inPhase1Rsz) {
      const dwellSec =
        (fleet.avgDoorTime + e.avgPax * fleet.avgPaxTime) * e.islandMult * e.paymentDwellMult;
      const accelDecelSec = segSpeed / 3.6 / fleet.avgAccel;
      totalTravelHours += (dwellSec + accelDecelSec) / 3600;
    }
    totalTravelHours += KM_PER_TILE / Math.max(8, segSpeed);
  }

  const oneWayMin = Math.max(6, Math.round(totalTravelHours * 60));
  const layoverMin = Math.max(
    gameState.layoverMinutes ?? 6,
    Math.round(oneWayMin * 0.12) + Math.max(0, (gameState.layoverMinutes ?? 6) - 4)
  );
  const roundTripMin = oneWayMin * 2 + layoverMin;
  const commercialSpeed = +(totalKm / Math.max(0.05, oneWayMin / 60)).toFixed(1);

  return { oneWayMin, roundTripMin, commercialSpeed };
}

export function computeRouteServiceHeadwayMin(
  gameState: GameState,
  route: TransitRoute,
  period: FleetPeriod
): number | null {
  const fleet = getEffectiveRouteFleetProfile(gameState, route, period);
  if (fleet.count <= 0 || !route.path || route.path.length < 2) {
    return null;
  }
  const { entries } = buildRouteEvalEntries(gameState, route);
  const transitRelief = getTransitModeShiftRelief(gameState);
  const currDayType = getDayType(gameState.day);
  const evalDayType: DayType = period === 'peak' ? 'weekday' : currDayType;
  const evalWin = getServiceWindowForDay(gameState, evalDayType);
  const evalHour =
    period === 'peak'
      ? getWrappedWindowMidpoint(evalWin.pmPeakStartHour, evalWin.pmPeakEndHour)
      : period === 'night'
      ? getWrappedWindowMidpoint(evalWin.nightStartHour, evalWin.nightEndHour)
      : getWrappedWindowMidpoint(evalWin.amPeakEndHour, evalWin.pmPeakStartHour);
  const res = evaluateTripAtTime(gameState, route, entries, evalHour, evalDayType, transitRelief, fleet);
  return res.roundTripMin / fleet.count;
}

export function computeRouteMetrics(gameState: GameState, route: TransitRoute): RouteMetrics {
  if (!route.path || route.path.length < 2) {
    return {
      oneWayKm: 0,
      commercialSpeed: 20,
      oneWayMin: 15,
      roundTripMin: 38,
      reqPeak: 2,
      reqOffPeak: 1,
      reqNight: 1,
      stopsCount: 0,
      peakRoundTripMin: 38,
      offPeakRoundTripMin: 38,
      nightRoundTripMin: 38,
      peakFleetCount: 0,
      offPeakFleetCount: 0,
      nightFleetCount: 0,
      peakServiceHeadwayMin: null,
      offPeakServiceHeadwayMin: null,
      nightServiceHeadwayMin: null,
    };
  }

  const { entries, stopsCount } = buildRouteEvalEntries(gameState, route);
  const totalKm = entries.length * KM_PER_TILE;
  const transitRelief = getTransitModeShiftRelief(gameState);
  const currDayType = getDayType(gameState.day);

  const livePeriod = getActiveFleetPeriodForRoute(gameState, route);
  const liveFleet = getEffectiveRouteFleetProfile(gameState, route, livePeriod);
  const peakFleet = getEffectiveRouteFleetProfile(gameState, route, 'peak');
  const offPeakFleet = getEffectiveRouteFleetProfile(gameState, route, 'offPeak');
  const nightFleet = getEffectiveRouteFleetProfile(gameState, route, 'night');

  const liveEval = evaluateTripAtTime(
    gameState,
    route,
    entries,
    gameState.hour,
    currDayType,
    transitRelief,
    liveFleet
  );

  const wkWin = getServiceWindowForDay(gameState, 'weekday');
  const dayWin = getServiceWindowForDay(gameState, currDayType);
  const peakHour = getWrappedWindowMidpoint(wkWin.pmPeakStartHour, wkWin.pmPeakEndHour);
  const offPeakHour = getWrappedWindowMidpoint(dayWin.amPeakEndHour, dayWin.pmPeakStartHour);
  const nightHour = getWrappedWindowMidpoint(dayWin.nightStartHour, dayWin.nightEndHour);

  const peakEval = evaluateTripAtTime(
    gameState,
    route,
    entries,
    peakHour,
    'weekday',
    transitRelief,
    peakFleet
  );
  const offPeakEval = evaluateTripAtTime(
    gameState,
    route,
    entries,
    offPeakHour,
    currDayType,
    transitRelief,
    offPeakFleet
  );
  const nightEval = evaluateTripAtTime(
    gameState,
    route,
    entries,
    nightHour,
    currDayType,
    transitRelief,
    nightFleet
  );

  const reqPeak = Math.max(1, Math.ceil(peakEval.roundTripMin / Math.max(1.5, route.peakHeadway)));
  const reqOffPeak = Math.max(
    1,
    Math.ceil(offPeakEval.roundTripMin / Math.max(3, route.offPeakHeadway))
  );
  const nightTargetHw = route.nightHeadway ?? route.offPeakHeadway ?? gameState.defaultNightHeadway ?? 30;
  const reqNight = Math.max(1, Math.ceil(nightEval.roundTripMin / Math.max(3, nightTargetHw)));

  const peakServiceHeadwayMin =
    peakFleet.count > 0 ? peakEval.roundTripMin / peakFleet.count : null;
  const offPeakServiceHeadwayMin =
    offPeakFleet.count > 0 ? offPeakEval.roundTripMin / offPeakFleet.count : null;
  const nightServiceHeadwayMin =
    nightFleet.count > 0 ? nightEval.roundTripMin / nightFleet.count : null;

  return {
    oneWayKm: +totalKm.toFixed(1),
    commercialSpeed: liveEval.commercialSpeed,
    oneWayMin: liveEval.oneWayMin,
    roundTripMin: liveEval.roundTripMin,
    reqPeak,
    reqOffPeak,
    reqNight,
    stopsCount,
    peakCommercialSpeed: peakEval.commercialSpeed,
    offPeakCommercialSpeed: offPeakEval.commercialSpeed,
    peakRoundTripMin: peakEval.roundTripMin,
    offPeakRoundTripMin: offPeakEval.roundTripMin,
    nightRoundTripMin: nightEval.roundTripMin,
    peakFleetCount: peakFleet.count,
    offPeakFleetCount: offPeakFleet.count,
    nightFleetCount: nightFleet.count,
    peakServiceHeadwayMin,
    offPeakServiceHeadwayMin,
    nightServiceHeadwayMin,
  };
}
