import {
  DEPOT_SPECS,
  GameState,
  KM_PER_TILE,
  RETAIL_CLOSE_STREAK_DAYS,
  RETAIL_DAILY_RENT_M,
  RETAIL_OPEN_STREAK_DAYS,
  RETAIL_PAX_THRESHOLDS,
  WASHROOM_DAILY_CLEANING_M,
  getRetailThreshold,
  isInfraOperational,
} from '../../types/game';
import { idxOf, inBounds } from '../cityGenerator';
import {
  getActiveFleetPeriodForRoute,
  getEffectiveRouteFleetProfile,
  hasRouteAnyFleetAllocation,
} from '../fleetMix';
import { getNetTimedReputationDelta } from '../redevelopment';
import { computeRouteServiceHeadwayMin } from '../routeMetrics';
import { getActiveHeadwayForRoute, isRouteActiveAtSimTime } from '../schedule';
import { computeEffectiveFareMetrics } from '../fareModels';
import {
  TERMINAL_AUX_MAINT_DAILY,
  TERMINAL_BAY_MAINT_DAILY,
  computeBusTerminalStats,
  computeStationCrowding,
} from '../terminals';
import { isTileServingAirportTerminal } from '../city/airportClearway';
import { getMarketShiftMultiplier, getSeasonalMarketMultiplier } from './simDemandAndTod';

export function recordLedgerEntry(
  gameState: GameState,
  category: 'infra' | 'vehicles' | 'maintenance' | 'staffing' | 'fares' | 'bonus',
  label: string,
  amountMillions: number
): void {
  if (Math.abs(amountMillions) < 0.00001) return;
  gameState.ledgerEntries.push({
    day: gameState.day,
    category,
    label,
    amount: +amountMillions.toFixed(5),
  });
  if (gameState.ledgerEntries.length > 2500) {
    gameState.ledgerEntries = gameState.ledgerEntries.slice(-2000);
  }
}

export function processDailyAmenitiesAndTenancy(gameState: GameState): void {
  const wcFee = gameState.washroomFee ?? 0;
  const permitFee = gameState.buskerPermitFee ?? 75;
  let totalWashrooms = 0;
  let totalWcPax = 0;
  let totalActiveRetail = 0;
  let totalActiveBuskingZones = 0;

  for (const stn of gameState.stations) {
    if (!isInfraOperational(stn)) continue;
    const dailyPax = Math.round(stn.dailyPaxToday || 0);
    stn.lastDailyPax = dailyPax;
    stn.dailyPaxToday = 0;

    if (!stn.buskerUnlocked) {
      if (dailyPax >= 1500) {
        stn.buskerEligibleDays = Math.min(30, (stn.buskerEligibleDays || 0) + 1);
        if (stn.buskerEligibleDays >= 30) {
          stn.buskerUnlocked = true;
          stn.buskerEnabled = stn.buskerEnabled ?? false;
        }
      } else {
        stn.buskerEligibleDays = 0;
      }
    }
    if (stn.buskerUnlocked && stn.buskerEnabled) {
      totalActiveBuskingZones += 1;
    }

    const opWcs = (stn.washrooms || []).filter((w) => isInfraOperational(w));
    if (opWcs.length > 0) {
      totalWashrooms += opWcs.length;
      totalWcPax += dailyPax;
    }

    const opSpaces = (stn.retailSpaces || []).filter((r) => isInfraOperational(r));
    if (opSpaces.length > 0) {
      // 1) Maintain active retail bays; 7 consecutive days below threshold closes 1 random store
      const activeSpaces = opSpaces.filter((r) => r.status === 'active');
      if (activeSpaces.length > 0) {
        const keepThresh = getRetailThreshold(activeSpaces.length - 1);
        if (dailyPax < keepThresh) {
          let triggerClose = false;
          for (const sp of activeSpaces) {
            sp.belowStreakDays = (sp.belowStreakDays || 0) + 1;
            sp.aboveStreakDays = 0;
            if (sp.belowStreakDays >= RETAIL_CLOSE_STREAK_DAYS) {
              triggerClose = true;
            }
          }
          if (triggerClose) {
            const victim =
              activeSpaces[Math.floor(Math.random() * activeSpaces.length)];
            victim.status = 'vacant';
            victim.belowStreakDays = 0;
            victim.aboveStreakDays = 0;
            for (const sp of activeSpaces) {
              if (sp.id !== victim.id) sp.belowStreakDays = 0;
            }
          }
        } else {
          for (const sp of activeSpaces) {
            sp.belowStreakDays = 0;
          }
        }
      }

      // 2) Open/reopen 1 vacant bay after 30 consecutive days meeting the next store threshold
      const updatedActiveCount = opSpaces.filter((r) => r.status === 'active').length;
      const vacantSpaces = opSpaces.filter((r) => r.status === 'vacant');
      if (vacantSpaces.length > 0) {
        const openThresh = getRetailThreshold(updatedActiveCount);
        if (dailyPax >= openThresh) {
          let openedOne = false;
          for (const sp of vacantSpaces) {
            sp.aboveStreakDays = (sp.aboveStreakDays || 0) + 1;
            sp.belowStreakDays = 0;
            if (!openedOne && sp.aboveStreakDays >= RETAIL_OPEN_STREAK_DAYS) {
              sp.status = 'active';
              sp.aboveStreakDays = 0;
              sp.belowStreakDays = 0;
              sp.openedDay = gameState.day;
              openedOne = true;
            }
          }
          if (openedOne) {
            for (const sp of vacantSpaces) {
              if (sp.status === 'vacant') sp.aboveStreakDays = 0;
            }
          }
        } else {
          for (const sp of vacantSpaces) {
            sp.aboveStreakDays = 0;
          }
        }
      }

      totalActiveRetail += opSpaces.filter((r) => r.status === 'active').length;
    }
  }

  for (const bt of gameState.busTerminals || []) {
    if (!isInfraOperational(bt) || bt.incomplete) continue;
    const dailyPax = Math.round(bt.dailyPaxToday || 0);
    bt.lastDailyPax = dailyPax;
    bt.dailyPaxToday = 0;

    if (bt.hasWashroom) {
      totalWashrooms += 1;
      totalWcPax += dailyPax;
    }

    if (bt.retailSpace && isInfraOperational(bt.retailSpace)) {
      const sp = bt.retailSpace;
      const thresh = RETAIL_PAX_THRESHOLDS[0]; // 2,000 pax/day for standalone terminal bay
      if (sp.status === 'active') {
        if (dailyPax < thresh) {
          sp.belowStreakDays = (sp.belowStreakDays || 0) + 1;
          sp.aboveStreakDays = 0;
          if (sp.belowStreakDays >= RETAIL_CLOSE_STREAK_DAYS) {
            sp.status = 'vacant';
            sp.belowStreakDays = 0;
          }
        } else {
          sp.belowStreakDays = 0;
        }
      } else {
        if (dailyPax >= thresh) {
          sp.aboveStreakDays = (sp.aboveStreakDays || 0) + 1;
          sp.belowStreakDays = 0;
          if (sp.aboveStreakDays >= RETAIL_OPEN_STREAK_DAYS) {
            sp.status = 'active';
            sp.aboveStreakDays = 0;
            sp.openedDay = gameState.day;
          }
        } else {
          sp.aboveStreakDays = 0;
        }
      }
      if (sp.status === 'active') totalActiveRetail += 1;
    }
  }

  if (totalWashrooms > 0) {
    const upkeepM = totalWashrooms * WASHROOM_DAILY_CLEANING_M;
    if (gameState.gameMode === 'budget') {
      gameState.treasury -= upkeepM;
    }
    recordLedgerEntry(
      gameState,
      'maintenance',
      `Public Washroom Upkeep (${totalWashrooms} WC)`,
      -upkeepM
    );

    if (wcFee > 0 && totalWcPax > 0) {
      // ~12% of passengers at WC-equipped stations/terminals use paid turnstile
      const feeRevM = (totalWcPax * 0.12 * wcFee) / 1_000_000;
      if (gameState.gameMode === 'budget') {
        gameState.treasury += feeRevM;
      }
      recordLedgerEntry(
        gameState,
        'bonus',
        `Washroom Turnstile Fees ($${wcFee.toFixed(2)})`,
        feeRevM
      );
    }
  }

  if (totalActiveRetail > 0) {
    const rentM = totalActiveRetail * RETAIL_DAILY_RENT_M;
    if (gameState.gameMode === 'budget') {
      gameState.treasury += rentM;
    }
    recordLedgerEntry(
      gameState,
      'bonus',
      `Commercial Retail Leases (${totalActiveRetail} active bay${totalActiveRetail === 1 ? '' : 's'})`,
      rentM
    );
  }

  if (totalActiveBuskingZones > 0 && permitFee > 0) {
    const dailyPermitRevM = (totalActiveBuskingZones * permitFee) / 30 / 1_000_000;
    if (gameState.gameMode === 'budget') {
      gameState.treasury += dailyPermitRevM;
    }
    recordLedgerEntry(
      gameState,
      'bonus',
      `Licensed Busking Permits (${totalActiveBuskingZones} zone${totalActiveBuskingZones === 1 ? '' : 's'} · $${permitFee}/mo)`,
      dailyPermitRevM
    );
  }
}

// Accumulator for distance-based $/100 km operating costs during the current hour
let pendingDistanceOpCostDollars = 0;
const routeOpCostAccumulator = new Map<string, number>();

export function recordDistanceOpCost(routeId: string, distOpDollars: number): void {
  pendingDistanceOpCostDollars += distOpDollars;
  routeOpCostAccumulator.set(
    routeId,
    (routeOpCostAccumulator.get(routeId) || 0) + distOpDollars
  );
}

export function computeWeightedSystemCrowdingIndex(gameState: GameState): number {
  let weightedSum = 0;
  let totalWeight = 0;
  let simpleSum = 0;
  let simpleCount = 0;

  for (const r of gameState.routes) {
    if (!isInfraOperational(r) || !r.path || r.path.length < 2) continue;
    if (!hasRouteAnyFleetAllocation(gameState, r) && (r.lastHourlyRiders || 0) <= 0) continue;
    const load = r.lastLoadFactor ?? 0;
    const lenKm = Math.max(KM_PER_TILE, (r.path.length - 1) * KM_PER_TILE);
    const pax = Math.max(0, r.lastHourlyRiders || 0);
    const weight = pax * lenKm;
    if (weight > 0) {
      weightedSum += load * weight;
      totalWeight += weight;
    }
    simpleSum += load;
    simpleCount += 1;
  }

  if (totalWeight > 0) {
    return Math.round(weightedSum / totalWeight);
  }
  return simpleCount > 0 ? Math.round(simpleSum / simpleCount) : 0;
}

export function updateDailyReputation(gameState: GameState): void {
  let target = 48;

  // 1. Mode Share reward (up to +18)
  const modeSharePct = gameState.totalPotentialTrips
    ? (gameState.dailyRidership / Math.max(1, gameState.totalPotentialTrips)) * 100
    : 0;
  target += Math.min(18, modeSharePct * 0.65);

  // 2. Barrier-Free Bus Terminals & Intermodal Hubs
  let linkedTerminalBonus = 0;
  let standaloneTerminalBonus = 0;
  let terminalCongestionPenalty = 0;
  for (const term of gameState.busTerminals || []) {
    if (!isInfraOperational(term) || term.incomplete) continue;
    const stats = computeBusTerminalStats(gameState, term);
    if (stats.isIntermodalHub) {
      linkedTerminalBonus = Math.min(14, linkedTerminalBonus + 4);
    } else {
      standaloneTerminalBonus = Math.min(6, standaloneTerminalBonus + 2);
    }
    if (stats.slotRatio > 1.0 || stats.paxRatio > 1.0) {
      const excess = Math.max(stats.slotRatio - 1.0, stats.paxRatio - 1.0);
      terminalCongestionPenalty = Math.min(14, terminalCongestionPenalty + 2.5 + excess * 6);
    }
  }
  target += linkedTerminalBonus + standaloneTerminalBonus - terminalCongestionPenalty;

  // 3. Multi-Level Stations, Accessibility Islands, K&R / P&R & Overnight Coverage
  let stationCrowdPenalty = 0;
  let ugStationBonus = 0;
  for (const stn of gameState.stations) {
    if (!isInfraOperational(stn)) continue;
    if ((stn.platforms || []).filter((p) => isInfraOperational(p)).length > 0) {
      ugStationBonus = Math.min(8, ugStationBonus + 2);
    }
    const crowd = computeStationCrowding(gameState, stn);
    if (crowd.ratio > 1.0) {
      stationCrowdPenalty = Math.min(12, stationCrowdPenalty + 2 + (crowd.ratio - 1.0) * 5);
    }
  }
  target += ugStationBonus - stationCrowdPenalty;

  const activeIslands = gameState.safetyIslands.filter((i) => isInfraOperational(i)).length;
  target += Math.min(5, activeIslands * 0.8);

  const krCount =
    (gameState.kissRides || []).filter((k) => isInfraOperational(k)).length +
    (gameState.busTerminals || [])
      .filter((t) => isInfraOperational(t) && !t.incomplete)
      .reduce((s, t) => s + (t.kissAndRideTiles?.length || 0), 0);
  const prCount = gameState.parkRides.filter((p) => isInfraOperational(p)).length;
  target += Math.min(5, (krCount + prCount) * 0.7);

  const activeNightRoutes = gameState.routes.filter(
    (r) => isInfraOperational(r) && r.serviceType === 'Night' && (r.lastHourlyRiders || 0) > 0
  ).length;
  target += Math.min(6, activeNightRoutes * 2);

  // 4. Weighted System Crowding & High-Frequency Core Reward
  const crowdingIdx = computeWeightedSystemCrowdingIndex(gameState);
  gameState.systemCrowdingIndex = crowdingIdx;

  let crowdedRoutes = 0;
  let rapidCoreRoutes = 0;
  for (const r of gameState.routes) {
    if (!isInfraOperational(r) || !r.path.length) continue;
    if ((r.lastLoadFactor || 0) > 105) crowdedRoutes++;
    const refPeriod = r.serviceType === 'Night' ? 'night' : 'peak';
    const serviceHw = computeRouteServiceHeadwayMin(gameState, r, refPeriod);
    if (serviceHw !== null && serviceHw <= 12 && (r.lastHourlyRiders || 0) > 0) rapidCoreRoutes++;
  }
  target += Math.min(8, rapidCoreRoutes * 1.5);
  target -= Math.min(10, crowdedRoutes * 1.5);
  if (crowdingIdx > 95) {
    target -= Math.min(12, ((crowdingIdx - 95) / 10) * 3.5);
  }

  // 4b. Maintenance Spending (System Cleanliness & Upkeep)
  const maintPct = gameState.maintenanceSpendPct ?? 100;
  if (maintPct < 90) {
    target -= Math.min(12, (90 - maintPct) * 0.22);
  } else if (maintPct > 100) {
    target += Math.min(4.5, (maintPct - 100) * 0.09);
  }

  // 4c. Terminal Layover / Recovery Cushion (Schedule Reliability & Operator Comfort)
  const layoverMin = gameState.layoverMinutes ?? 6;
  if (layoverMin < 5) {
    target -= (5 - layoverMin) * 1.4;
  } else if (layoverMin >= 6) {
    target += Math.min(4.0, (layoverMin - 5) * 0.55);
  }

  // 5. Residential Depot Penalty (Noise & heavy-vehicle traffic in quiet neighborhoods)
  let resDepotPenalty = 0;
  for (const dep of gameState.depots) {
    if (!isInfraOperational(dep)) continue;
    let touchesRes = false;
    for (let dy = 0; dy < (dep.h || 2) && !touchesRes; dy++) {
      for (let dx = 0; dx < (dep.w || 2); dx++) {
        const nx = dep.x + dx;
        const ny = dep.y + dy;
        if (inBounds(nx, ny) && gameState.zoneArr[idxOf(nx, ny)] === 2) {
          touchesRes = true;
          break;
        }
      }
    }
    if (touchesRes) resDepotPenalty += 2.5;
  }
  target -= Math.min(10, resDepotPenalty);

  // 6. Unserviced MajorCivic Landmarks penalty (Hospitals / University / Airport)
  const majorLandmarks = gameState.pois.filter(
    (p) => p.type === 'hospital' || p.type === 'university' || p.type === 'airport'
  );
  let unservedMajors = 0;
  for (const lm of majorLandmarks) {
    const served =
      lm.type === 'airport' && gameState.airportComplex
        ? gameState.routes.some((r) => {
            if (!isInfraOperational(r) || r.path.length === 0) return false;
            const checkPts =
              r.stops && r.stops.length > 0
                ? r.stops.map((s) => ({ x: s.x, y: s.y, tier: s.tier ?? 0 }))
                : [
                    { x: r.path[0].x, y: r.path[0].y, tier: r.path[0].tier ?? 0 },
                    {
                      x: r.path[r.path.length - 1].x,
                      y: r.path[r.path.length - 1].y,
                      tier: r.path[r.path.length - 1].tier ?? 0,
                    },
                  ];
            return checkPts.some((pt) =>
              isTileServingAirportTerminal(gameState.airportComplex, pt.x, pt.y, lm, pt.tier)
            );
          })
        : gameState.routes.some(
            (r) =>
              isInfraOperational(r) &&
              r.path.some((pt) => Math.abs(pt.x - lm.x) + Math.abs(pt.y - lm.y) <= 4)
          );
    if (!served) unservedMajors++;
  }
  target -= Math.min(6, unservedMajors * 1.5);

  // 7. Public Washroom Policy Goodwill / Fee Impact
  const wcCount =
    gameState.stations.reduce(
      (s, stn) =>
        s +
        (isInfraOperational(stn)
          ? (stn.washrooms || []).filter((w) => isInfraOperational(w)).length
          : 0),
      0
    ) +
    (gameState.busTerminals || []).filter(
      (bt) => isInfraOperational(bt) && !bt.incomplete && bt.hasWashroom
    ).length;
  if (wcCount > 0) {
    const wcFee = Math.max(0, gameState.washroomFee ?? 0);
    if (wcFee <= 0.01) {
      target += Math.min(4.0, wcCount * 0.65);
    } else {
      target -= Math.min(10.0, wcFee * (2.0 + wcCount * 0.9));
    }
  }

  // 8. Licensed Busking Zones (balanced permit fee optimizes civic goodwill)
  const buskingCount = gameState.stations.filter(
    (s) => isInfraOperational(s) && s.buskerUnlocked && s.buskerEnabled
  ).length;
  if (buskingCount > 0) {
    const permitFee = gameState.buskerPermitFee ?? 75;
    if (permitFee === 0) {
      target += Math.min(1.5, buskingCount * 0.15);
    } else if (permitFee <= 75) {
      target += Math.min(4.5, buskingCount * 0.75);
    } else {
      target += Math.min(2.5, buskingCount * 0.4);
    }
  }

  // 9. Timed Political / Construction Reputation Modifiers (+/- 5.0% decaying over 9-12 mos)
  target += getNetTimedReputationDelta(gameState);

  const clampedTarget = Math.max(8, Math.min(99, target));
  const delta = Math.max(-1.0, Math.min(1.0, clampedTarget - gameState.reputation));
  gameState.reputation = Math.max(5, Math.min(99, +(gameState.reputation + delta).toFixed(1)));
}

export function settleHourlyOperations(
  gameState: GameState,
  period: { key: string; label: string; demandMult: number },
  opSlot = 0
): void {
  let hourlyBoardings = 0;
  let hourlyRevenue = 0;
  let hourlyMaint = 0;

  const maintMult = (gameState.maintenanceSpendPct ?? 100) / 100;

  for (const d of gameState.depots) {
    if (isInfraOperational(d)) {
      const m = (DEPOT_SPECS[d.specId].maintDaily * 1_000_000) / 24;
      hourlyMaint += m;
    }
  }

  let totalKrSquares = (gameState.kissRides || []).filter((k) => isInfraOperational(k)).length;
  for (const bt of gameState.busTerminals || []) {
    if (!isInfraOperational(bt)) continue;
    const stats = computeBusTerminalStats(gameState, bt);
    const dailyM =
      stats.bayTileCount * TERMINAL_BAY_MAINT_DAILY +
      (stats.stationTileCount + stats.kissAndRideCount) * TERMINAL_AUX_MAINT_DAILY;
    hourlyMaint += (dailyM * 1_000_000) / 24;
    totalKrSquares += stats.kissAndRideCount;
  }
  hourlyMaint +=
    ((gameState.kissRides || []).filter((k) => isInfraOperational(k)).length *
      TERMINAL_AUX_MAINT_DAILY *
      1_000_000) /
    24;
  hourlyMaint *= maintMult;

  const rep = gameState.reputation ?? 50;
  const repMult =
    rep < 45 ? Math.max(0.45, 0.96 - (45 - rep) * 0.012) : 0.96 + ((rep - 45) / 55) * 0.24;

  const paymentMethods = gameState.paymentMethods || {
    cash: true,
    smartcard: true,
    tapCard: true,
  };
  const paymentRidershipMult =
    (paymentMethods.tapCard ? 1.04 : 0.97) *
    (paymentMethods.smartcard ? 1.02 : 0.95) *
    (paymentMethods.cash ? 1.0 : 0.98);
  const passPolicy = gameState.passPolicy || 'both';
  const passRidershipMult =
    passPolicy === 'both' ? 1.05 : passPolicy === 'monthly' || passPolicy === 'weekly' ? 1.025 : 1.0;
  const capMode = gameState.fareCapMode || 'none';
  const capRidershipMult = capMode === 'none' ? 1.0 : 1.03;

  const cardFeeDrag = paymentMethods.tapCard ? 0.978 : 1.0;
  const capYieldMult =
    capMode === 'weekly_rides' || capMode === 'weekly_spend'
      ? 0.94
      : capMode === 'monthly_spend' || capMode === 'monthly_rides'
      ? 0.92
      : 1.0;
  const passYieldMult = passPolicy === 'both' ? 0.93 : passPolicy === 'none' ? 1.0 : 0.96;

  const avgPassPerRide =
    passPolicy === 'none'
      ? 0
      : (passPolicy === 'weekly' || passPolicy === 'both' ? 0.08 : 0) *
          ((gameState.weeklyPassPrice ?? 42) / 14) +
        (passPolicy === 'monthly' || passPolicy === 'both' ? 0.14 : 0) *
          ((gameState.monthlyPassPrice ?? 148) / 52);

  for (const route of gameState.routes) {
    if (!isInfraOperational(route) || !route.path || route.path.length < 2) continue;
    if (!isRouteActiveAtSimTime(route, gameState)) continue;

    const routePeriod = getActiveFleetPeriodForRoute(gameState, route);
    const fleetProfile = getEffectiveRouteFleetProfile(gameState, route, routePeriod);
    if (fleetProfile.count === 0) continue;

    const actualServiceHw = computeRouteServiceHeadwayMin(gameState, route, routePeriod);
    const activeHeadway = actualServiceHw ?? getActiveHeadwayForRoute(route, gameState);
    const tripsPerHr = Math.min(route.atc ? 40 : 26, 60 / Math.max(1.5, activeHeadway));

    let corridorDemand = 0;
    for (const pt of route.path) {
      corridorDemand += gameState.demandArr[idxOf(pt.x, pt.y)];
    }

    // Bonus ridership if bus or streetcar route serves an operational intermodal or rail-linked terminal complex
    const servesRailLinkedTerminal =
      (route.mode === 'bus' || route.mode === 'streetcar') &&
      (gameState.busTerminals || []).some((bt) => {
        if (!isInfraOperational(bt) || bt.incomplete) return false;
        const stats = computeBusTerminalStats(gameState, bt);
        return (
          stats.isIntermodalHub &&
          route.path.some((pt) => bt.tiles.some((t) => t.x === pt.x && t.y === pt.y))
        );
      });
    const hubMult = servesRailLinkedTerminal ? 1.14 : 1.0;

    // Historic Market / Distillery District ridership boost during Midday, Evening & Weekend windows
    const servesHistoricMarket = (gameState.pois || []).some((p) => {
      if (p.type !== 'historic_market') return false;
      const rects = [p.rect, p.secondaryRect].filter(Boolean) as {
        x: number;
        y: number;
        w: number;
        h: number;
      }[];
      return route.path.some(
        (pt) =>
          Math.abs(pt.x - p.x) + Math.abs(pt.y - p.y) <= 2 ||
          rects.some((hr) => {
            const dx =
              pt.x < hr.x ? hr.x - pt.x : pt.x >= hr.x + hr.w ? pt.x - (hr.x + hr.w - 1) : 0;
            const dy =
              pt.y < hr.y ? hr.y - pt.y : pt.y >= hr.y + hr.h ? pt.y - (hr.y + hr.h - 1) : 0;
            return dx + dy <= 1;
          })
      );
    });
    const marketMult = servesHistoricMarket
      ? getMarketShiftMultiplier(opSlot, gameState.day) *
        getSeasonalMarketMultiplier(gameState.day)
      : 1.0;

    const isSandboxFare = gameState.gameMode === 'sandbox';
    const fareMetrics = isSandboxFare
      ? computeEffectiveFareMetrics(gameState, {
          isSandbox: true,
          routeMode:
            route.mode === 'bus' ||
            route.mode === 'streetcar' ||
            route.mode === 'lrt' ||
            route.mode === 'subway'
              ? route.mode
              : undefined,
        })
      : null;

    const maxHourlyCap = tripsPerHr * fleetProfile.avgCap * 2;
    const rawDemand = isSandboxFare && fareMetrics
      ? corridorDemand * 1.9 * period.demandMult * repMult * hubMult * marketMult * fareMetrics.ridershipMult
      : corridorDemand *
        1.9 *
        period.demandMult *
        repMult *
        hubMult *
        marketMult *
        paymentRidershipMult *
        passRidershipMult *
        capRidershipMult;
    const actualRiders = Math.round(Math.min(maxHourlyCap * 1.15, rawDemand));

    const transferDiscount = gameState.transferPolicy === 'timed2h' ? 0.78 : 1.0;
    const rev =
      isSandboxFare && fareMetrics
        ? actualRiders * fareMetrics.effectiveFarePerRide
        : actualRiders *
            gameState.baseFare *
            transferDiscount *
            cardFeeDrag *
            capYieldMult *
            passYieldMult +
          actualRiders * avgPassPerRide * cardFeeDrag;

    const distanceOpCost = routeOpCostAccumulator.get(route.id) || 0;
    routeOpCostAccumulator.set(route.id, 0);

    route.lastHourlyRiders = actualRiders;
    route.lastLoadFactor = Math.round((actualRiders / Math.max(1, maxHourlyCap)) * 100);
    route.lastHourlyRev = rev;
    route.lastHourlyCost = distanceOpCost;
    route.dailyPaxToday = (route.dailyPaxToday || 0) + actualRiders;
    route.dailyRevToday = (route.dailyRevToday || 0) + rev;
    if (!route.hourlyPaxToday || route.hourlyPaxToday.length !== 24) {
      route.hourlyPaxToday = new Array(24).fill(0);
    }
    route.hourlyPaxToday[opSlot] = (route.hourlyPaxToday[opSlot] || 0) + actualRiders;

    hourlyBoardings += actualRiders;
    hourlyRevenue += rev;
  }

  hourlyRevenue +=
    gameState.parkRides.filter((p) => isInfraOperational(p)).length * 240 * period.demandMult;
  hourlyRevenue += totalKrSquares * 140 * period.demandMult;

  for (const stn of gameState.stations) {
    if (!isInfraOperational(stn)) continue;
    const stCrowd = computeStationCrowding(gameState, stn);
    stn.dailyPaxToday = (stn.dailyPaxToday || 0) + stCrowd.hourlyPaxLoad;
  }
  for (const bt of gameState.busTerminals || []) {
    if (!isInfraOperational(bt) || bt.incomplete) continue;
    const btStats = computeBusTerminalStats(gameState, bt);
    bt.dailyPaxToday = (bt.dailyPaxToday || 0) + btStats.hourlyPaxLoad;
  }

  gameState.systemCrowdingIndex = computeWeightedSystemCrowdingIndex(gameState);
  gameState.dailyBoardingsToday = (gameState.dailyBoardingsToday || 0) + hourlyBoardings;
  gameState.dailyRevToday = (gameState.dailyRevToday || 0) + hourlyRevenue;
  if (!gameState.hourlyBoardingsToday || gameState.hourlyBoardingsToday.length !== 24) {
    gameState.hourlyBoardingsToday = new Array(24).fill(0);
  }
  if (!gameState.hourlyRevToday || gameState.hourlyRevToday.length !== 24) {
    gameState.hourlyRevToday = new Array(24).fill(0);
  }
  gameState.hourlyBoardingsToday[opSlot] =
    (gameState.hourlyBoardingsToday[opSlot] || 0) + hourlyBoardings;
  gameState.hourlyRevToday[opSlot] =
    (gameState.hourlyRevToday[opSlot] || 0) + hourlyRevenue;

  gameState.dailyRidership = Math.round(gameState.dailyRidership * 0.88 + hourlyBoardings * 3.1);
  if (gameState.gameMode === 'budget') {
    // Distance op cost already deducted incrementally in stepSimulationTick; settle fares & facility maintenance here
    gameState.treasury += (hourlyRevenue - hourlyMaint) / 1_000_000;
  }

  recordLedgerEntry(gameState, 'fares', `Hourly Farebox (${period.label})`, hourlyRevenue / 1_000_000);
  if (pendingDistanceOpCostDollars > 0) {
    recordLedgerEntry(
      gameState,
      'staffing',
      `Vehicle Distance Ops ($/100km · ${period.label})`,
      -pendingDistanceOpCostDollars / 1_000_000
    );
    pendingDistanceOpCostDollars = 0;
  }
  recordLedgerEntry(gameState, 'maintenance', 'Facility & Yard Maintenance', -hourlyMaint / 1_000_000);

  if (gameState.dailyRidership > 0 && gameState.dailyRidership % 10000 < 400 && gameState.day > 1) {
    const bonusM = 1.5;
    if (gameState.gameMode === 'budget') gameState.treasury += bonusM;
    recordLedgerEntry(
      gameState,
      'bonus',
      `Ridership Service Incentive (${gameState.dailyRidership.toLocaleString()} daily pax)`,
      bonusM
    );
  }

  gameState.regionalFreqPerHr =
    gameState.dailyRidership > 32000 ? 6 : gameState.dailyRidership > 16000 ? 4 : 2;
}
