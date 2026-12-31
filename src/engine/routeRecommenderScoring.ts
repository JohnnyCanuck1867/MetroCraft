import {
  DEFAULT_ROUTE_ADVISOR_SETTINGS,
  DEFAULT_ROUTE_COLORS,
  GameState,
  INFRA_SPECS,
  KM_PER_TILE,
  ROAD_TIERS,
  RouteAdvisorModePref,
  RouteAdvisorSettings,
  TileCoord,
  TransitMode,
  TransitRoute,
  VEHICLE_SPECS,
} from '../types/game';
import { idxOf } from './cityGenerator';
import { computeEffectiveFareMetrics } from './fareModels';
import {
  CROWDING_NA_THRESHOLD,
  CandidateCorridor,
  countCorridorOverlapRatio,
  filterNewTilesRelativeTo,
  getRouteDisplayLabel,
  manhattan,
} from './routeRecommenderPathing';

export const STAFF_ROSTER: readonly string[] = [
  'Dave',
  'Aaron',
  'Pierre',
  'Ivan',
  'James',
  'Kevin',
  'Crystal',
  'Ava',
  'Glenda',
  'Eileen',
  'Denise',
  'Stephanie',
];

export type ProtoRouteKind = 'new' | 'extension' | 'branch' | 'upgrade';
export type ProtoRouteWildCard = 'over_ambitious' | 'falling_short' | null;

export interface ProtoRouteScorecard {
  pois: number; // 0..100
  underserved: number; // 0..100
  crowdRelief: number | null; // 0..100 or null when below crowding threshold (N/A)
  futureGrowth: number; // 0..100
}

export interface ProtoRouteSuggestion {
  id: string;
  title: string;
  author: string;
  kind: ProtoRouteKind;
  relatedRouteId?: string;
  relatedRouteLabel?: string;
  layout: 'neighbourhood' | 'grid';
  mode: TransitMode;
  vehSpecId: string;
  vehShortName: string;
  color: string;
  path: TileCoord[];
  /** Tiles expected to be newly served (used for 60% completion replacement on extensions/branches/upgrades). */
  newCorridorTiles: TileCoord[];
  oneWayKm: number;
  roundTripMin: number;
  peakFleetNeeded: number;
  estHeadwayMin: number;
  estDailyRiders: number;
  estDailyRidersMargin: number;
  estDailyRev: number;
  estDailyRevMargin: number;
  newTrackTiles: number;
  estInfraCostM: number;
  estFleetCostM: number;
  infraNote: string;
  rationale: string;
  scorecard: ProtoRouteScorecard;
  wildCard: ProtoRouteWildCard;
  seedTag: number;
}

export interface ProtoRouteBatch {
  seed: number;
  suggestions: ProtoRouteSuggestion[];
  modePreferred: RouteAdvisorModePref;
  modeMatchedCount: number;
  disclaimer: string | null;
  generatedAtDay: number;
}

export const COVERAGE_REPLACE_THRESHOLD = 0.6;
const WILD_CARD_CHANCE = 1 / 25; // 4% per proposal, capped at 1 per batch
const OVERAGE_CAP_MULT = 1.1; // max 10% length overage for over-ambitious wild-cards

function roundNice(val: number, step: number): number {
  return Math.max(step, Math.round(val / step) * step);
}

function roundRiders(raw: number): number {
  if (raw < 300) return roundNice(raw, 25);
  if (raw < 1500) return roundNice(raw, 50);
  if (raw < 6000) return roundNice(raw, 100);
  return roundNice(raw, 250);
}

function roundDollars(raw: number): number {
  if (raw < 400) return roundNice(raw, 25);
  if (raw < 2000) return roundNice(raw, 50);
  if (raw < 8000) return roundNice(raw, 100);
  return roundNice(raw, 250);
}

export function getEffectiveAdvisorSettings(gameState: GameState): RouteAdvisorSettings {
  return {
    ...DEFAULT_ROUTE_ADVISOR_SETTINGS,
    ...(gameState.settings?.routeAdvisorSettings || {}),
  };
}

function modeColor(gameState: GameState, mode: TransitMode): string {
  const cols = gameState.settings?.defaultRouteColors || DEFAULT_ROUTE_COLORS;
  if (mode === 'streetcar') return cols.streetcar;
  if (mode === 'lrt') return cols.lrt;
  if (mode === 'subway') return cols.subway;
  return cols.busLocal;
}

function modeLabel(mode: TransitMode): string {
  if (mode === 'streetcar') return 'Streetcar';
  if (mode === 'lrt') return 'LRT';
  if (mode === 'subway') return 'Subway';
  return 'Bus';
}

export function formatModeDisclaimer(matchedCount: number): string {
  if (matchedCount <= 0) {
    return 'We tried. But nothing of your preferred mode met our rigorous high standards to bring to your attention.';
  }
  const noun = matchedCount === 1 ? 'route' : 'routes';
  return `We tried. But only ${matchedCount} ${noun} of your preferred mode met our rigorous high standards to bring to your attention.`;
}

function getTrackCostPerTile(mode: TransitMode): number {
  if (mode === 'bus') return 0;
  if (mode === 'streetcar') return INFRA_SPECS.track_sc_mixed?.costPerTile ?? 0.15;
  if (mode === 'lrt') return INFRA_SPECS.track_lrt_grade_row?.costPerTile ?? 0.75;
  return INFRA_SPECS.track_sub_1?.costPerTile ?? 4.6;
}

function pickModeVehicleSpec(mode: TransitMode, hasLocalStreet: boolean): string {
  if (mode === 'bus') return hasLocalStreet ? 'lfs40' : 'lfs_artic';
  if (mode === 'streetcar') return 'flexity_outlook';
  if (mode === 'lrt') return 'citadis_spirit';
  return 'tr_4car';
}

function nextHigherMode(mode: TransitMode): TransitMode | null {
  if (mode === 'bus') return 'streetcar';
  if (mode === 'streetcar') return 'lrt';
  if (mode === 'lrt') return 'subway';
  return null;
}

function nextLowerMode(mode: TransitMode): TransitMode | null {
  if (mode === 'subway') return 'lrt';
  if (mode === 'lrt') return 'streetcar';
  if (mode === 'streetcar') return 'bus';
  return null;
}

export function evaluateModeForCorridor(
  gameState: GameState,
  path: TileCoord[],
  mode: TransitMode,
  trackMap: Map<string, Set<TransitMode>>,
  growthBoostMult: number,
  hourlyPeakDemand: number
): {
  mode: TransitMode;
  vehSpecId: string;
  vehShortName: string;
  oneWayKm: number;
  roundTripMin: number;
  peakFleetNeeded: number;
  estHeadwayMin: number;
  newTrackTiles: number;
  estInfraCostM: number;
  estFleetCostM: number;
  combinedCostM: number;
  legal: boolean;
  passesHeadwayWall: boolean;
  avgSpeedKmh: number;
} {
  let hasLocalStreet = false;
  let hasNoStreetcar = false;
  let congSum = 0;
  let roadSpdSum = 0;
  let newTrackTiles = 0;

  for (const pt of path) {
    const ti = idxOf(pt.x, pt.y);
    const rTier = gameState.roadTierArr[ti];
    const rSpec = ROAD_TIERS[rTier];
    if (rSpec?.noArtic) hasLocalStreet = true;
    if (rSpec?.noStreetcar) hasNoStreetcar = true;
    congSum += gameState.congArr[ti] || 0;
    roadSpdSum += rSpec?.speed || 42;
    if (mode !== 'bus') {
      const existing = trackMap.get(`${pt.x},${pt.y}`);
      if (!existing || !existing.has(mode)) newTrackTiles++;
    }
  }

  const legal = !(mode === 'streetcar' && hasNoStreetcar && newTrackTiles > path.length * 0.25);
  const vehSpecId = pickModeVehicleSpec(mode, hasLocalStreet);
  const spec = VEHICLE_SPECS[vehSpecId];
  const avgCong = congSum / Math.max(1, path.length);
  const avgRoadSpd = roadSpdSum / Math.max(1, path.length);
  const congMult =
    mode === 'subway' || mode === 'lrt'
      ? 1.0
      : Math.max(0.46, 1 - Math.min(0.65, avgCong / 145));

  const oneWayKm = +(path.length * KM_PER_TILE).toFixed(1);
  const rawCruise =
    mode === 'subway'
      ? 42
      : mode === 'lrt'
      ? 34
      : mode === 'streetcar'
      ? Math.min(26, avgRoadSpd * 0.6 * congMult)
      : Math.min(31, avgRoadSpd * 0.68 * congMult);

  const avgSpeedKmh = Math.max(11, rawCruise);
  const estStops = Math.max(3, Math.round(oneWayKm / (mode === 'subway' ? 0.9 : mode === 'lrt' ? 0.7 : 0.35)));
  const dwellMin = estStops * (mode === 'bus' ? 0.38 : mode === 'streetcar' ? 0.42 : 0.5);
  const oneWayMin = Math.max(6, (oneWayKm / avgSpeedKmh) * 60 + dwellMin);
  const layoverMin = Math.max(6, Math.round(oneWayMin * 0.14));
  const roundTripMin = Math.round(oneWayMin * 2 + layoverMin);

  // Peak demand with +15% NYC-style growth cushion & 120% crush-load ceiling
  const adjDemand = hourlyPeakDemand * growthBoostMult;
  const effVehCap = spec.cap * 1.2;
  const neededTripsPerHrOneWay = Math.max(4, adjDemand / Math.max(1, effVehCap * 2));
  const targetHeadway = Math.max(
    mode === 'subway' ? 3.5 : mode === 'bus' ? 4 : mode === 'lrt' ? 4 : 4.5,
    Math.min(18, 60 / neededTripsPerHrOneWay)
  );
  const peakFleetNeeded = Math.max(2, Math.ceil(roundTripMin / targetHeadway));
  const estHeadwayMin = +(roundTripMin / peakFleetNeeded).toFixed(1);

  const fleetCeiling = mode === 'bus' ? 24 : mode === 'streetcar' ? 20 : mode === 'lrt' ? 16 : 18;
  const minHealthyHw = mode === 'subway' ? 3.5 : mode === 'lrt' ? 4.0 : mode === 'streetcar' ? 4.5 : 4.0;
  const passesHeadwayWall = peakFleetNeeded <= fleetCeiling && estHeadwayMin >= minHealthyHw;

  const trackCostPerTile = getTrackCostPerTile(mode);
  const estInfraCostM = +(newTrackTiles * trackCostPerTile).toFixed(1);
  const estFleetCostM = +(peakFleetNeeded * spec.cost).toFixed(1);
  const combinedCostM = +(estInfraCostM + estFleetCostM).toFixed(1);

  return {
    mode,
    vehSpecId,
    vehShortName: spec.shortName || spec.name,
    oneWayKm,
    roundTripMin,
    peakFleetNeeded,
    estHeadwayMin,
    newTrackTiles,
    estInfraCostM,
    estFleetCostM,
    combinedCostM,
    legal,
    passesHeadwayWall,
    avgSpeedKmh,
  };
}

export function scoreAndBuildSuggestion(
  gameState: GameState,
  candidate: CandidateCorridor,
  settings: RouteAdvisorSettings,
  trackMap: Map<string, Set<TransitMode>>,
  stopPts: TileCoord[],
  rng: () => number,
  seedTag: number,
  allowWildCard: boolean
): ProtoRouteSuggestion | null {
  const maxKm = settings.maxLengthUnit === 'km' ? settings.maxLengthValue : Infinity;
  const maxMin = settings.maxLengthUnit === 'min' ? settings.maxLengthValue : Infinity;
  const activeRoutes = gameState.routes.filter((r) => !r.isBlueprint && r.path.length >= 2);

  // Sample demand, TOD/growth, POIs, crowding, and distance to existing stops
  let demandSum = 0;
  let todSum = 0;
  let stopDistSum = 0;
  let touchesGrowth = false;
  let congSum = 0;

  for (let i = 0; i < candidate.path.length; i++) {
    const pt = candidate.path[i];
    const ti = idxOf(pt.x, pt.y);
    demandSum += gameState.demandArr[ti] || 0;
    todSum += gameState.todArr[ti] || 0;
    congSum += gameState.congArr[ti] || 0;

    if (gameState.activeRedevelopment) {
      const rz = gameState.activeRedevelopment;
      if (
        pt.x >= rz.x - 4 &&
        pt.x <= rz.x + rz.w + 4 &&
        pt.y >= rz.y - 4 &&
        pt.y <= rz.y + rz.h + 4
      ) {
        touchesGrowth = true;
      }
    }
    if (!touchesGrowth && (gameState.redevelopmentDemandRamps || []).length > 0) {
      for (const rr of gameState.redevelopmentDemandRamps || []) {
        if (pt.x >= rr.x - 3 && pt.x <= rr.x + rr.w + 3 && pt.y >= rr.y - 3 && pt.y <= rr.y + rr.h + 3) {
          touchesGrowth = true;
          break;
        }
      }
    }

    if (i % 2 === 0) {
      let minD = 32;
      for (let s = 0; s < stopPts.length; s++) {
        const d = manhattan(pt.x, pt.y, stopPts[s].x, stopPts[s].y);
        if (d < minD) minD = d;
        if (minD <= 1) break;
      }
      stopDistSum += minD;
    }
  }

  const len = Math.max(1, candidate.path.length);
  const avgDemand = demandSum / len;
  const avgTod = todSum / len;
  const avgCong = congSum / len;
  const avgStopDist = stopDistSum / Math.max(1, Math.ceil(len / 2));

  // POIs served within 3 tiles
  let poiWeightSum = 0;
  let poiCount = 0;
  for (const p of gameState.pois || []) {
    for (let i = 0; i < candidate.path.length; i += 2) {
      if (manhattan(candidate.path[i].x, candidate.path[i].y, p.x, p.y) <= 4) {
        poiWeightSum += p.weight || 1.2;
        poiCount++;
        if ((p.weight || 1) >= 2.2) touchesGrowth = true;
        break;
      }
    }
  }

  // Crowding along nearby existing routes — mark N/A if below CROWDING_NA_THRESHOLD (0.80)
  let maxNearbyLoad = 0;
  let crowdedRoute: TransitRoute | undefined;
  for (const r of activeRoutes) {
    const load = r.lastLoadFactor ?? 0;
    if (load <= maxNearbyLoad) continue;
    const overlap = countCorridorOverlapRatio(candidate.path, r);
    if (overlap >= 0.18 || (candidate.relatedRoute && r.id === candidate.relatedRoute.id)) {
      maxNearbyLoad = load;
      if (load >= CROWDING_NA_THRESHOLD) crowdedRoute = r;
    }
  }

  const crowdReliefScore: number | null =
    maxNearbyLoad >= CROWDING_NA_THRESHOLD
      ? Math.max(22, Math.min(100, Math.round(((maxNearbyLoad - 0.72) / 0.5) * 100)))
      : null;

  const growthBoostMult = touchesGrowth || avgTod >= 45 ? 1.15 : 1.0;

  // Estimate peak hourly bidirectional demand from corridor pull
  const basePeakDemand = Math.max(
    180,
    avgDemand * len * 0.42 + poiWeightSum * 95 + (crowdedRoute ? 280 * (maxNearbyLoad - 0.65) : 0)
  );

  // Evaluate all four modes
  const modes: TransitMode[] = ['bus', 'streetcar', 'lrt', 'subway'];
  const evals = modes.map((m) =>
    evaluateModeForCorridor(gameState, candidate.path, m, trackMap, growthBoostMult, basePeakDemand)
  );

  // Pick mode: honour preference strongly; in auto, choose lowest-tier mode clearing headway/fleet ceiling
  // (boosting grade-separated rail when congestion heavily slows surface or existing rail track can be reused)
  let chosen = evals[0];
  if (settings.modePreference !== 'auto') {
    const prefEval = evals.find((e) => e.mode === settings.modePreference);
    if (prefEval && prefEval.legal) {
      chosen = prefEval;
    } else {
      return null;
    }
  } else {
    const surfaceCongested = avgCong >= 52;
    const candidatesOk = evals.filter((e) => e.legal && e.passesHeadwayWall);
    if (candidatesOk.length > 0) {
      chosen = candidatesOk[0];
      if (chosen.mode === 'bus' && surfaceCongested && basePeakDemand > 650) {
        const lrtOpt = candidatesOk.find((e) => e.mode === 'lrt');
        if (lrtOpt && lrtOpt.newTrackTiles <= candidate.path.length * 0.65) chosen = lrtOpt;
      }
      // Prefer reusing existing rail corridor if already laid
      for (const e of candidatesOk) {
        if (e.mode !== 'bus' && e.newTrackTiles <= candidate.path.length * 0.35 && e.combinedCostM <= chosen.combinedCostM * 1.15) {
          chosen = e;
        }
      }
      if (candidate.kind === 'upgrade' && candidate.relatedRoute) {
        const up = nextHigherMode(candidate.relatedRoute.mode);
        const upEval = up ? evals.find((e) => e.mode === up && e.legal) : undefined;
        if (upEval) chosen = upEval;
      }
    } else {
      chosen = evals[evals.length - 1];
    }
  }

  // Decide optional 1-in-25 wild card (max 1 per batch, equal odds across all 12 names)
  let wildCard: ProtoRouteWildCard = null;
  let finalPath = candidate.path;
  let finalNewTiles = candidate.newCorridorTiles;

  if (allowWildCard && rng() < WILD_CARD_CHANCE) {
    wildCard = rng() < 0.5 ? 'over_ambitious' : 'falling_short';
  }

  if (wildCard === 'over_ambitious') {
    const up = nextHigherMode(chosen.mode);
    if (up && settings.modePreference === 'auto') {
      const upEval = evals.find((e) => e.mode === up && e.legal);
      if (upEval) chosen = upEval;
    }
  } else if (wildCard === 'falling_short') {
    if (finalPath.length >= 16) {
      const trimCount = Math.max(4, Math.floor(finalPath.length * 0.22));
      finalPath = finalPath.slice(0, finalPath.length - trimCount);
      finalNewTiles = filterNewTilesRelativeTo(finalPath, candidate.relatedRoute);
      const reEval = evaluateModeForCorridor(
        gameState,
        finalPath,
        chosen.mode,
        trackMap,
        growthBoostMult,
        basePeakDemand * 0.85
      );
      chosen = reEval;
    } else {
      const dn = nextLowerMode(chosen.mode);
      if (dn && settings.modePreference === 'auto') {
        const dnEval = evals.find((e) => e.mode === dn && e.legal);
        if (dnEval) chosen = dnEval;
      }
    }
  }

  // Enforce max length cap (allow up to +10% overage ONLY on over-ambitious wild-card!)
  const capMult = wildCard === 'over_ambitious' ? OVERAGE_CAP_MULT : 1.0;
  if (settings.maxLengthUnit === 'km' && chosen.oneWayKm > maxKm * capMult) return null;
  if (settings.maxLengthUnit === 'min' && chosen.roundTripMin > maxMin * capMult) return null;
  if (finalPath.length < 8) return null;

  // Compute scorecard bars (0..100)
  const wildTrimPenalty = wildCard === 'falling_short' ? 14 : 0;
  const poiScore = Math.max(12, Math.min(100, Math.round(poiWeightSum * 24 + poiCount * 10) - wildTrimPenalty));
  const underservedScore = Math.max(
    14,
    Math.min(100, Math.round((avgStopDist / 12) * 85 + (avgDemand / 85) * 18) - Math.round(wildTrimPenalty * 0.7))
  );
  const futureGrowthScore = Math.max(
    18,
    Math.min(100, Math.round(avgTod * 1.1 + (touchesGrowth ? 28 : 0) + (wildCard === 'over_ambitious' ? 12 : 0)))
  );
  const finalCrowdRelief =
    crowdReliefScore === null
      ? null
      : Math.max(12, crowdReliefScore - (wildCard === 'falling_short' ? 18 : 0));

  // Estimate daily riders & revenue as rounded figures with dynamic +/- NUMBER margins
  const dailyRidersRaw =
    basePeakDemand * 6.8 * (0.72 + (poiScore + underservedScore) / 280) * (chosen.mode === 'subway' ? 1.12 : chosen.mode === 'lrt' ? 1.06 : 1.0);
  const estDailyRiders = roundRiders(dailyRidersRaw);
  const uncertaintyRatio =
    wildCard !== null ? 0.19 : touchesGrowth && avgStopDist > 6 ? 0.15 : 0.1;
  const estDailyRidersMargin = roundNice(estDailyRiders * uncertaintyRatio, estDailyRiders >= 2500 ? 100 : 50);

  const fareMetrics = computeEffectiveFareMetrics(gameState, {
    isSandbox: gameState.gameMode === 'sandbox',
    routeMode: chosen.mode,
  });
  const effFare = Math.max(1.25, fareMetrics?.effectiveFarePerRide || gameState.baseFare || 2.85);
  const estDailyRev = roundDollars(estDailyRiders * effFare);
  const estDailyRevMargin = roundNice(estDailyRev * uncertaintyRatio, estDailyRev >= 3000 ? 100 : 50);

  const author = STAFF_ROSTER[Math.floor(rng() * STAFF_ROSTER.length)];

  const infraNote =
    chosen.mode === 'bus'
      ? `Existing roads · ~$${chosen.estFleetCostM.toFixed(1)}M fleet`
      : chosen.newTrackTiles === 0
      ? `Reuses existing rail · ~$${chosen.estFleetCostM.toFixed(1)}M fleet`
      : `${chosen.newTrackTiles} new rail tiles · ~$${chosen.combinedCostM.toFixed(1)}M total`;

  let rationale = '';
  if (wildCard === 'over_ambitious') {
    rationale = `Positions higher-capacity ${modeLabel(chosen.mode).toLowerCase()} service well ahead of projected corridor growth.`;
  } else if (wildCard === 'falling_short') {
    rationale = 'Conservative Phase 1 alignment keeping initial fleet and track commitments modest.';
  } else if (candidate.kind === 'upgrade' && candidate.relatedRoute) {
    rationale = `Relieves heavy demand along ${getRouteDisplayLabel(candidate.relatedRoute)} with higher-capacity ${modeLabel(chosen.mode).toLowerCase()} service.`;
  } else if (candidate.kind === 'extension' && candidate.relatedRoute) {
    rationale = `Extends ${getRouteDisplayLabel(candidate.relatedRoute)} to close a service gap toward ${candidate.endLabel}.`;
  } else if (candidate.kind === 'branch' && candidate.relatedRoute) {
    rationale = `Adds a branch from ${getRouteDisplayLabel(candidate.relatedRoute)} serving ${candidate.endLabel}.`;
  } else if (finalCrowdRelief !== null && finalCrowdRelief >= 65) {
    rationale = `Draws pressure off crowded nearby corridors while connecting ${candidate.startLabel} and ${candidate.endLabel}.`;
  } else if (touchesGrowth) {
    rationale = `Includes a 15% capacity cushion for growth near ${candidate.enteredFacility || candidate.endLabel}.`;
  } else if (candidate.layout === 'grid') {
    rationale = `Straight crosstown trunk improving east–west or north–south coverage along arterials.`;
  } else {
    rationale = `Connects an underserved neighbourhood pocket directly to ${candidate.enteredFacility || candidate.endLabel}.`;
  }

  return {
    id: `proto_${seedTag}_${Math.floor(rng() * 1e6)}`,
    title: candidate.title,
    author,
    kind: candidate.kind,
    relatedRouteId: candidate.relatedRoute?.id,
    relatedRouteLabel: candidate.relatedRoute ? getRouteDisplayLabel(candidate.relatedRoute) : undefined,
    layout: candidate.layout,
    mode: chosen.mode,
    vehSpecId: chosen.vehSpecId,
    vehShortName: chosen.vehShortName,
    color: modeColor(gameState, chosen.mode),
    path: finalPath,
    newCorridorTiles: finalNewTiles,
    oneWayKm: chosen.oneWayKm,
    roundTripMin: chosen.roundTripMin,
    peakFleetNeeded: chosen.peakFleetNeeded,
    estHeadwayMin: chosen.estHeadwayMin,
    estDailyRiders,
    estDailyRidersMargin,
    estDailyRev,
    estDailyRevMargin,
    newTrackTiles: chosen.newTrackTiles,
    estInfraCostM: chosen.estInfraCostM,
    estFleetCostM: chosen.estFleetCostM,
    infraNote,
    rationale,
    scorecard: {
      pois: poiScore,
      underserved: underservedScore,
      crowdRelief: finalCrowdRelief,
      futureGrowth: futureGrowthScore,
    },
    wildCard,
    seedTag,
  };
}
