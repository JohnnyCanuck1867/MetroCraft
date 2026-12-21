import {
  DEPOT_SPECS,
  Depot,
  GameState,
  KM_PER_TILE,
  ROAD_TIERS,
  VEHICLE_SPECS,
  isInfraOperational,
} from '../types/game';
import { computeCityPopulation, idxOf, inBounds } from './cityGenerator';
import { rebalanceNeighbourhoodsJan1 } from './city/neighbourhoodGen';
import { checkAirportClearway } from './city/airportGen';
import { isTileInPhase1Rsz, tickDailyRedevelopments } from './redevelopment';
import {
  buildSyncedDepotsForSimTime,
  getActiveFleetPeriodForRoute,
  getAssignedVehiclesForRoute,
  getRoutePeriodFleetCount,
} from './fleetMix';
import {
  getEffectiveSurfaceRoadTierAt,
  getOverpassCrossingRoadTier,
  getRouteDirectionAt,
} from './pathfinding';
import { tickActiveProjects } from './projects';
import {
  getDayType,
  isAgencyOvernightWindow,
  isHourInWrappedWindow,
  isRouteActiveAtSimTime,
} from './schedule';
import { getStationsCoveringTile } from './stations';
import { computeTrafficSpeedMultiplier, getTransitModeShiftRelief } from './traffic';
import {
  computeBusTerminalStats,
  computeStationCrowding,
  getBusTerminalAtTile,
} from './terminals';
import { processDailyTODGrowth, recomputeAccessibilityAndDemand } from './sim/simDemandAndTod';
import {
  processDailyAmenitiesAndTenancy,
  recordDistanceOpCost,
  settleHourlyOperations,
  updateDailyReputation,
} from './sim/simEconomyAndReputation';

export {
  getRouteStopWalkCatchmentTiles,
  getStationWalkCatchmentTiles,
  recomputeAccessibilityAndDemand,
} from './sim/simDemandAndTod';
export {
  computeWeightedSystemCrowdingIndex,
  processDailyAmenitiesAndTenancy,
  recordLedgerEntry,
} from './sim/simEconomyAndReputation';

export function getTimePeriodInfo(
  hour: number,
  gameState?: GameState
): {
  key: string;
  label: string;
  demandMult: number;
} {
  const dayStart = gameState?.serviceDayStartHour ?? 5.5;
  const dayEnd = gameState?.serviceDayEndHour ?? 1.5;
  const amStart = gameState?.amPeakStartHour ?? 7.0;
  const amEnd = gameState?.amPeakEndHour ?? 9.5;
  const pmStart = gameState?.pmPeakStartHour ?? 15.5;
  const pmEnd = gameState?.pmPeakEndHour ?? 18.5;
  const dayType = gameState ? getDayType(gameState.day) : 'weekday';

  const dayFactor =
    dayType === 'sunday' ? 0.72 : dayType === 'saturday' ? 0.88 : 1.0;

  if (gameState ? isAgencyOvernightWindow(hour, gameState) : !isHourInWrappedWindow(hour, dayStart, dayEnd)) {
    return {
      key: 'night',
      label: 'OVERNIGHT SERVICE',
      demandMult: +(0.24 * (dayType === 'sunday' ? 0.85 : 1.0)).toFixed(3),
    };
  }
  if (isHourInWrappedWindow(hour, amStart, amEnd)) {
    const peakAdj = dayType === 'weekday' ? 1.45 : dayType === 'saturday' ? 0.92 : 0.68;
    return { key: 'am', label: 'MORNING RUSH', demandMult: peakAdj };
  }
  if (isHourInWrappedWindow(hour, pmStart, pmEnd)) {
    const peakAdj = dayType === 'weekday' ? 1.5 : dayType === 'saturday' ? 0.98 : 0.74;
    return { key: 'pm', label: 'EVENING PEAK', demandMult: peakAdj };
  }
  if (isHourInWrappedWindow(hour, dayStart, amStart)) {
    return { key: 'early', label: 'EARLY MORNING', demandMult: +(0.72 * dayFactor).toFixed(3) };
  }
  if (isHourInWrappedWindow(hour, amEnd, pmStart)) {
    const midMult = dayType === 'saturday' ? 1.04 : dayType === 'sunday' ? 0.82 : 0.85;
    return { key: 'mid', label: 'MIDDAY SERVICE', demandMult: midMult };
  }
  return { key: 'eve', label: 'EVENING SERVICE', demandMult: +(0.65 * dayFactor).toFixed(3) };
}

export function getDivisionStats(depot: Depot) {
  const spec = DEPOT_SPECS[depot.specId];
  let usedSlots = 0;
  let readyCount = 0;
  let inServiceCount = 0;
  let servicingCount = 0;

  for (const v of depot.vehicles) {
    const vSpec = VEHICLE_SPECS[v.specId];
    usedSlots += vSpec ? vSpec.slots : 1;
    if (v.status === 'ready') readyCount++;
    else if (v.status === 'in_service') inServiceCount++;
    else if (v.status === 'servicing') servicingCount++;
  }

  return {
    spec,
    maxSlots: spec.cap,
    usedSlots: +usedSlots.toFixed(2),
    freeSlots: +(spec.cap - usedSlots).toFixed(2),
    totalVehicles: depot.vehicles.length,
    readyCount,
    inServiceCount,
    servicingCount,
  };
}

function getActiveRouteSignature(gameState: GameState): string {
  return gameState.routes
    .filter((r) => isInfraOperational(r) && r.path && r.path.length >= 2 && isRouteActiveAtSimTime(r, gameState))
    .map(
      (r) =>
        `${r.id}:${getActiveFleetPeriodForRoute(gameState, r)}:${getRoutePeriodFleetCount(gameState, r)}`
    )
    .join(',');
}

export function rebuildLiveVehicles(gameState: GameState): void {
  gameState.depots = buildSyncedDepotsForSimTime(gameState);
  gameState.activeVehicles = [];

  for (const route of gameState.routes) {
    if (!isInfraOperational(route) || !route.path || route.path.length < 2) continue;
    if (!isRouteActiveAtSimTime(route, gameState)) continue;

    const rawAssigned = getAssignedVehiclesForRoute(gameState, route.id, route.vehSpecId);
    if (rawAssigned.length === 0) continue;

    // Round-robin interleave by specId so mixed vehicle types alternate evenly along the route
    const bySpec = new Map<string, typeof rawAssigned>();
    for (const item of rawAssigned) {
      const list = bySpec.get(item.spec.id);
      if (list) list.push(item);
      else bySpec.set(item.spec.id, [item]);
    }
    const groups = Array.from(bySpec.values());
    const interleaved: typeof rawAssigned = [];
    let added = true;
    let round = 0;
    while (added) {
      added = false;
      for (const g of groups) {
        if (round < g.length) {
          interleaved.push(g[round]);
          added = true;
        }
      }
      round++;
    }

    const activeCount = Math.min(interleaved.length, 28);
    const first = route.path[0];
    const last = route.path[route.path.length - 1];
    const isClosedCircuit =
      route.path.length >= 4 && Math.abs(first.x - last.x) + Math.abs(first.y - last.y) <= 1;

    for (let i = 0; i < activeCount; i++) {
      const sampleIdx =
        activeCount === interleaved.length
          ? i
          : Math.min(interleaved.length - 1, Math.floor((i * interleaved.length) / activeCount));
      const sampled = interleaved[sampleIdx];
      gameState.activeVehicles.push({
        routeId: route.id,
        specId: sampled?.vehicle.specId || route.vehSpecId,
        color: route.color,
        mode: route.mode,
        label: route.num + (route.branchLetter || ''),
        progress: (i / activeCount) * (route.path.length - 1),
        dir: isClosedCircuit ? 1 : i % 2 === 0 ? 1 : -1,
        dwellTimer: 0,
        loadPct: 0.25 + Math.random() * 0.55,
      });
    }
  }
}

export function stepSimulationTick(gameState: GameState, dtHours: number): string[] {
  const prevHour = gameState.hour;
  const prevActiveSig = getActiveRouteSignature(gameState);
  gameState.hour += dtHours;

  const projectTick = tickActiveProjects(gameState, dtHours);
  const completedNotifications = projectTick.messages;

  for (const depot of gameState.depots) {
    for (const v of depot.vehicles) {
      if (v.status === 'servicing') {
        v.servicingHoursLeft -= dtHours;
        if (v.servicingHoursLeft <= 0) {
          v.servicingHoursLeft = 0;
          v.status = 'ready';
        }
      }
    }
  }

  const period = getTimePeriodInfo(gameState.hour, gameState);
  const paymentMethods = gameState.paymentMethods || {
    cash: true,
    smartcard: true,
    tapCard: true,
  };
  const dwellPaymentMult = paymentMethods.tapCard
    ? 0.92
    : paymentMethods.smartcard
    ? 0.98
    : 1.12;

  const simDayType = getDayType(gameState.day);
  const transitRelief = getTransitModeShiftRelief(gameState);

  for (let idx = 0; idx < gameState.activeVehicles.length; idx++) {
    const veh = gameState.activeVehicles[idx];
    const route = gameState.routes.find((r) => r.id === veh.routeId);
    if (!route || route.path.length < 2) continue;

    if (veh.dwellTimer > 0) {
      veh.dwellTimer -= dtHours * 3600;
      continue;
    }

    const firstPt = route.path[0];
    const lastPt = route.path[route.path.length - 1];
    const maxProg = route.path.length - 1;
    const isClosedCircuit =
      route.path.length >= 4 && Math.abs(firstPt.x - lastPt.x) + Math.abs(firstPt.y - lastPt.y) <= 1;

    // Normalize any legacy backward vehicle on a closed loop back to forward circulation
    if (isClosedCircuit && veh.dir !== 1) {
      veh.dir = 1;
    }

    const currIdx = Math.max(0, Math.min(maxProg, Math.floor(veh.progress)));
    const pt = route.path[currIdx];
    const stepNextIdx = Math.max(0, Math.min(maxProg, currIdx + veh.dir));
    const stepAltIdx = stepNextIdx === currIdx ? Math.max(0, Math.min(maxProg, currIdx - veh.dir)) : stepNextIdx;
    const stepRefPt = route.path[stepAltIdx];
    const stepDx = stepRefPt ? stepRefPt.x - pt.x : 0;
    const stepDy = stepRefPt ? stepRefPt.y - pt.y : 0;

    const ti = idxOf(pt.x, pt.y);
    const spec = VEHICLE_SPECS[veh.specId || route.vehSpecId] || VEHICLE_SPECS.lfs40;
    const rTier = gameState.roadTierArr[ti];
    const effRoadTier = getEffectiveSurfaceRoadTierAt(gameState, pt.x, pt.y, stepDx, stepDy);

    const ptTier = pt.tier ?? 0;
    const currTrack =
      route.mode !== 'bus'
        ? gameState.tracks.find(
            (t) => isInfraOperational(t) && t.x === pt.x && t.y === pt.y && t.tier === ptTier
          ) ||
          gameState.tracks.find((t) => isInfraOperational(t) && t.x === pt.x && t.y === pt.y)
        : undefined;
    const trackCount = currTrack?.trackCount ?? 2;

    let kmh = spec.maxSpeed;
    const rawInsideTerm =
      route.mode === 'bus' ? getBusTerminalAtTile(gameState, pt.x, pt.y) : null;
    const insideTerm = rawInsideTerm && isInfraOperational(rawInsideTerm) ? rawInsideTerm : null;
    if (route.mode === 'bus') {
      if (insideTerm) {
        const termCap = insideTerm.speedLimitKmh ?? gameState.busTerminalSpeedLimit ?? 15;
        kmh = Math.min(kmh, termCap);
      } else {
        const trafficMult = computeTrafficSpeedMultiplier(
          gameState,
          pt.x,
          pt.y,
          'bus',
          undefined,
          gameState.hour,
          simDayType,
          stepDx,
          stepDy,
          transitRelief
        );
        kmh = Math.min(kmh, (ROAD_TIERS[effRoadTier]?.speed || 45) * trafficMult);
      }
    } else if (currTrack) {
      kmh = Math.min(kmh, currTrack.speed);
      if (currTrack.curveSpeedLimit) {
        kmh = Math.min(kmh, currTrack.curveSpeedLimit);
      }
      if (currTrack.tier === 0 && route.mode !== 'subway') {
        const trafficMult = computeTrafficSpeedMultiplier(
          gameState,
          pt.x,
          pt.y,
          route.mode,
          currTrack,
          gameState.hour,
          simDayType,
          stepDx,
          stepDy,
          transitRelief
        );
        if (currTrack.id === 'track_sc_mixed') {
          const mixTier = rTier === 5 ? getOverpassCrossingRoadTier(gameState, pt.x, pt.y) || 2 : effRoadTier;
          kmh = Math.min(kmh, (ROAD_TIERS[mixTier]?.speed || 50) * trafficMult);
        } else if (!currTrack.corridorId) {
          kmh *= trafficMult;
        }
      }
    }

    if (ptTier <= -2 && isTileInPhase1Rsz(gameState, pt.x, pt.y)) {
      kmh = Math.min(kmh, 28);
    }

    const targetProg = veh.progress + veh.dir * 2.5;
    const wrappedTarget = isClosedCircuit
      ? ((targetProg % maxProg) + maxProg) % maxProg
      : targetProg;
    const aheadVeh = gameState.activeVehicles.find((other, oIdx) => {
      if (oIdx === idx) return false;
      if (other.routeId === veh.routeId && other.dir === veh.dir) {
        const diff = Math.abs(other.progress - wrappedTarget);
        const loopDiff = isClosedCircuit ? Math.min(diff, maxProg - diff) : diff;
        const minSpacing = trackCount === 4 ? 0.8 : trackCount === 3 ? 1.2 : 1.8;
        return loopDiff < minSpacing;
      }
      // Cross-route shared-corridor traffic conflict on 2-track rail
      if (route.mode !== 'bus' && trackCount < 3 && other.mode !== 'bus') {
        const oRoute = gameState.routes.find((r) => r.id === other.routeId);
        if (!oRoute || oRoute.path.length < 2) return false;
        const oIdxTile = Math.max(0, Math.min(oRoute.path.length - 1, Math.floor(other.progress)));
        const oPt = oRoute.path[oIdxTile];
        if ((oPt.tier ?? 0) !== ptTier) return false;
        const nextIdx2 = Math.max(0, Math.min(maxProg, currIdx + veh.dir));
        const nextPt2 = route.path[nextIdx2];
        return oPt.x === nextPt2.x && oPt.y === nextPt2.y;
      }
      return false;
    });
    if (aheadVeh) {
      if (trackCount >= 4) {
        kmh *= route.atc ? 0.92 : 0.72;
      } else if (trackCount === 3) {
        kmh *= route.serviceType === 'Express' ? 0.95 : route.atc ? 0.82 : 0.45;
      } else {
        kmh *= route.atc ? 0.65 : 0.15;
      }
    }

    const distKm = kmh * dtHours;
    const tilesDelta = distKm / KM_PER_TILE;
    const rawNextProgress = veh.progress + veh.dir * tilesDelta;

    // Deduct exact $/100 km operating cost as active vehicles travel distance
    const distOpDollars = (distKm / 100) * spec.opCostPer100Km;
    recordDistanceOpCost(route.id, distOpDollars);
    if (gameState.gameMode === 'budget') {
      gameState.treasury -= distOpDollars / 1_000_000;
    }

    let finalProgress = rawNextProgress;
    let wrappedTerminal = false;
    if (isClosedCircuit) {
      if (rawNextProgress >= maxProg) {
        finalProgress = rawNextProgress % maxProg;
        wrappedTerminal = true;
      } else if (rawNextProgress < 0) {
        finalProgress = ((rawNextProgress % maxProg) + maxProg) % maxProg;
      }
      veh.dir = 1;
      veh.progress = finalProgress;
    } else if (rawNextProgress >= maxProg) {
      veh.progress = maxProg;
      veh.dir = -1;
      veh.dwellTimer = 18;
      finalProgress = maxProg;
    } else if (rawNextProgress <= 0) {
      veh.progress = 0;
      veh.dir = 1;
      veh.dwellTimer = 18;
      finalProgress = 0;
    } else {
      veh.progress = rawNextProgress;
    }

    const nextIdx = Math.max(0, Math.min(maxProg, Math.floor(finalProgress)));
    if (nextIdx !== currIdx || wrappedTerminal) {
      const nextPt = route.path[nextIdx];
      const nextPtTier = nextPt.tier ?? 0;
      const stepDir = getRouteDirectionAt(route.path, nextIdx);
      const isBidirectionalLinearRail = !isClosedCircuit && route.mode !== 'bus';
      const atRouteStop =
        route.stops && route.stops.length > 0
          ? route.stops.some((stp) => {
              if (stp.pathIdx !== undefined) return stp.pathIdx === nextIdx;
              if (stp.x !== nextPt.x || stp.y !== nextPt.y) return false;
              if ((stp.tier ?? 0) !== nextPtTier) return false;
              if (isBidirectionalLinearRail) return true;
              if (stp.dirX !== undefined && stp.dirY !== undefined) {
                return stp.dirX === stepDir.dx * veh.dir && stp.dirY === stepDir.dy * veh.dir;
              }
              return true;
            })
          : getStationsCoveringTile(gameState, nextPt.x, nextPt.y, undefined, true).length > 0 ||
            gameState.stations.some(
              (s) =>
                isInfraOperational(s) &&
                s.tiers.includes(nextPtTier) &&
                Math.abs(s.x - nextPt.x) + Math.abs(s.y - nextPt.y) <= 1
            );
      const rawNextTerm =
        route.mode === 'bus' ? getBusTerminalAtTile(gameState, nextPt.x, nextPt.y) : null;
      const nextTermHit = rawNextTerm && isInfraOperational(rawNextTerm) ? rawNextTerm : null;
      const skipRszStop = nextPtTier <= -2 && isTileInPhase1Rsz(gameState, nextPt.x, nextPt.y);
      if ((atRouteStop || nextTermHit) && !skipRszStop) {
        let baseDwell = (spec.doorTime + 6 * spec.paxTime) * dwellPaymentMult;
        if (nextTermHit) {
          const tStats = computeBusTerminalStats(gameState, nextTermHit);
          const excess = Math.max(0, tStats.slotRatio - 1.0, tStats.paxRatio - 1.0);
          baseDwell *= 1 + Math.min(1.5, excess * 1.4);
        } else {
          const stns = getStationsCoveringTile(gameState, nextPt.x, nextPt.y, nextPtTier, true);
          if (stns.length > 0) {
            const stStats = computeStationCrowding(gameState, stns[0]);
            if (stStats.ratio > 1.0) {
              baseDwell *= 1 + Math.min(1.4, (stStats.ratio - 1.0) * 1.3);
            }
          }
        }
        veh.dwellTimer = baseDwell;
        veh.loadPct = Math.min(
          1.15,
          Math.max(
            0.15,
            (gameState.demandArr[idxOf(nextPt.x, nextPt.y)] / 95) * period.demandMult * 0.65
          )
        );
      }
    }
  }

  let didRecomputeForProjects = false;
  if (projectTick.anyCompleted) {
    recomputeAccessibilityAndDemand(gameState);
    rebuildLiveVehicles(gameState);
    didRecomputeForProjects = true;
  }

  const serviceStart = gameState.serviceDayStartHour ?? 5.5;
  const rawAfterTick = gameState.hour;
  const prevOpOffset = ((prevHour - serviceStart) % 24 + 24) % 24;
  const opSlot = Math.floor(prevOpOffset) % 24;

  if (Math.floor(prevHour) !== Math.floor(rawAfterTick)) {
    settleHourlyOperations(gameState, period, opSlot);
  }

  let didRolloverDay = false;
  const crossedOperationalBoundary =
    (prevHour < serviceStart && rawAfterTick >= serviceStart) ||
    (prevHour < serviceStart + 24 && rawAfterTick >= serviceStart + 24);

  if (rawAfterTick >= 24.0) {
    gameState.hour -= 24.0;
    gameState.day += 1;

    // Annual City Population update & Jan 1 Municipal Census Redistricting
    const currentYear = Math.floor((gameState.day - 1) / 365) + 1;
    if (currentYear > (gameState.lastPopUpdateYear || 1)) {
      gameState.lastPopUpdateYear = currentYear;
      const basePop = computeCityPopulation(gameState.zoneArr, gameState.densityArr);
      const transitGrowthBonus = Math.round(gameState.dailyRidership * 0.35);
      gameState.cityPopulation = basePop + transitGrowthBonus;
      gameState.totalPotentialTrips = Math.round(gameState.cityPopulation * 0.45);

      if (
        gameState.settings?.enableRedevelopments !== false &&
        gameState.neighbourhoods &&
        gameState.neighbourhoods.length > 0
      ) {
        const dueByRedev = Boolean(gameState.pendingWardRedraw);
        const dueByYears = currentYear - (gameState.lastWardRedrawYear ?? 1) >= 5;
        if (dueByRedev || dueByYears) {
          const census = rebalanceNeighbourhoodsJan1(gameState, currentYear);
          gameState.lastWardRedrawYear = currentYear;
          gameState.lastWardRedrawRedevCount = gameState.redevelopmentCount ?? 0;
          gameState.pendingWardRedraw = false;
          if (census.adjustedCount > 0 || census.splitCount > 0) {
            completedNotifications.push(
              `Jan 1 Municipal Census: Adjusted boundaries in ${census.adjustedCount} ward(s)${
                census.splitCount > 0 ? ` (${census.splitCount} new ward carved)` : ''
              }.`
            );
          }
        }
      }
    }
  }

  if (crossedOperationalBoundary) {
    didRolloverDay = true;
    const recordedDayTotal = Math.round(gameState.dailyBoardingsToday || 0);
    const recordedDayRev = +(gameState.dailyRevToday || 0);
    gameState.ridershipHistory = [...(gameState.ridershipHistory || []), recordedDayTotal].slice(-30);
    gameState.lastDailyRev = recordedDayRev;
    gameState.dailyBoardingsToday = 0;
    gameState.dailyRevToday = 0;

    const currHrPax = gameState.hourlyBoardingsToday || new Array(24).fill(0);
    gameState.hourlyBoardingsYesterday = currHrPax.slice(0, 24);
    gameState.hourlyBoardingsToday = new Array(24).fill(0);

    const currHrRev = gameState.hourlyRevToday || new Array(24).fill(0);
    gameState.hourlyRevYesterday = currHrRev.slice(0, 24);
    gameState.hourlyRevToday = new Array(24).fill(0);

    for (const rt of gameState.routes) {
      rt.lastDailyPax = Math.round(rt.dailyPaxToday || 0);
      rt.lastDailyRev = +(rt.dailyRevToday || 0);
      rt.dailyPaxToday = 0;
      rt.dailyRevToday = 0;
      const rHr = rt.hourlyPaxToday || new Array(24).fill(0);
      rt.hourlyPaxYesterday = rHr.slice(0, 24);
      rt.hourlyPaxToday = new Array(24).fill(0);
    }

    const redevMessages = tickDailyRedevelopments(gameState);
    if (redevMessages.length > 0) {
      completedNotifications.push(...redevMessages);
    }
    processDailyTODGrowth(gameState);
    processDailyAmenitiesAndTenancy(gameState);
    updateDailyReputation(gameState);
    recomputeAccessibilityAndDemand(gameState);
    rebuildLiveVehicles(gameState);
  } else if (!didRecomputeForProjects && !didRolloverDay) {
    const nextActiveSig = getActiveRouteSignature(gameState);
    if (nextActiveSig !== prevActiveSig) {
      rebuildLiveVehicles(gameState);
    }
  }

  return completedNotifications;
}

export function canPlaceDepotAt(
  gameState: GameState,
  gx: number,
  gy: number,
  w: number,
  h: number
): { valid: boolean; reason?: string } {
  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      const tx = gx + dx;
      const ty = gy + dy;
      if (!inBounds(tx, ty)) return { valid: false, reason: 'Outside map boundary' };
      const ti = idxOf(tx, ty);
      if (gameState.zoneArr[ti] === 0) return { valid: false, reason: 'Cannot build on water' };
      if (gameState.roadTierArr[ti] > 0) {
        return { valid: false, reason: 'Must sit on non-road parcel' };
      }
      const cwCheck = checkAirportClearway(gameState, tx, ty, { tier: 0, kind: 'depot' });
      if (cwCheck.blocked) {
        return { valid: false, reason: cwCheck.reason || 'Blocked by Airport Runway Clearway' };
      }
      if (
        gameState.depots.some(
          (d) => tx >= d.x && tx < d.x + (d.w || 1) && ty >= d.y && ty < d.y + (d.h || 1)
        )
      ) {
        return { valid: false, reason: 'Overlaps existing depot' };
      }
    }
  }
  return { valid: true };
}
