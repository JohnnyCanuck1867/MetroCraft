import {
  DEFAULT_ROUTE_ADVISOR_SETTINGS,
  DEFAULT_ROUTE_COLORS,
  GRID_H,
  GRID_W,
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
  isInfraOperational,
} from '../types/game';
import { idxOf, inBounds } from './cityGenerator';
import { computeEffectiveFareMetrics } from './fareModels';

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

const CROWDING_NA_THRESHOLD = 0.8;
const COVERAGE_REPLACE_THRESHOLD = 0.6;
const WILD_CARD_CHANCE = 1 / 25; // 4% per proposal, capped at 1 per batch
const OVERAGE_CAP_MULT = 1.1; // max 10% length overage for over-ambitious wild-cards

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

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

function manhattan(ax: number, ay: number, bx: number, by: number): number {
  return Math.abs(ax - bx) + Math.abs(ay - by);
}

function getEffectiveAdvisorSettings(gameState: GameState): RouteAdvisorSettings {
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

function getRouteDisplayLabel(route: TransitRoute): string {
  return `Route ${route.num}${route.branchLetter || ''}`;
}

function formatModeDisclaimer(matchedCount: number): string {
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

function getOperationalStopPoints(gameState: GameState): TileCoord[] {
  const pts: TileCoord[] = [];
  for (const r of gameState.routes) {
    if (r.isBlueprint) continue;
    for (const s of r.stops || []) {
      pts.push({ x: s.x, y: s.y });
    }
  }
  for (const stn of gameState.stations || []) {
    if (isInfraOperational(stn)) pts.push({ x: stn.x, y: stn.y });
  }
  for (const term of gameState.busTerminals || []) {
    if (isInfraOperational(term)) {
      const anchor = term.entrance || term.stationTiles?.[0] || term.tiles?.[0];
      if (anchor) pts.push({ x: anchor.x, y: anchor.y });
    }
  }
  return pts;
}

interface FacilityEntry {
  x: number;
  y: number;
  name: string;
  kind: 'station' | 'terminal' | 'loop';
}

function getEntryFacilities(gameState: GameState): FacilityEntry[] {
  const out: FacilityEntry[] = [];
  for (const stn of gameState.stations || []) {
    if (isInfraOperational(stn)) {
      out.push({ x: stn.x, y: stn.y, name: stn.name || 'Station', kind: 'station' });
    }
  }
  for (const t of gameState.busTerminals || []) {
    if (isInfraOperational(t)) {
      const anchor = t.entrance || t.stationTiles?.[0] || t.tiles?.[0];
      if (anchor) {
        out.push({ x: anchor.x, y: anchor.y, name: t.name || 'Terminal', kind: 'terminal' });
      }
    }
  }
  for (const lp of gameState.loops || []) {
    if (isInfraOperational(lp)) {
      out.push({ x: lp.x, y: lp.y, name: lp.name || 'Loop', kind: 'loop' });
    }
  }
  return out;
}

function nearestRoadTile(gameState: GameState, tx: number, ty: number, maxR = 8): TileCoord | null {
  let best: TileCoord | null = null;
  let bestD = Infinity;
  const cx = Math.max(0, Math.min(GRID_W - 1, Math.round(tx)));
  const cy = Math.max(0, Math.min(GRID_H - 1, Math.round(ty)));
  for (let dy = -maxR; dy <= maxR; dy++) {
    const y = cy + dy;
    if (y < 0 || y >= GRID_H) continue;
    for (let dx = -maxR; dx <= maxR; dx++) {
      const x = cx + dx;
      if (x < 0 || x >= GRID_W) continue;
      const tier = gameState.roadTierArr[idxOf(x, y)];
      if (tier >= 1 && tier <= 4) {
        const d = Math.abs(dx) + Math.abs(dy);
        if (d < bestD) {
          bestD = d;
          best = { x, y };
        }
      }
    }
  }
  return best;
}

/** Lightweight road/corridor A* so dashed suggestions cleanly follow streets and enter stations/loops. */
function findCorridorPath(
  gameState: GameState,
  startRaw: TileCoord,
  goalRaw: TileCoord,
  preferArterials: boolean,
  allowOffRoad: boolean,
  maxSteps = 220
): TileCoord[] | null {
  const sx = Math.max(0, Math.min(GRID_W - 1, Math.round(startRaw.x)));
  const sy = Math.max(0, Math.min(GRID_H - 1, Math.round(startRaw.y)));
  const gx = Math.max(0, Math.min(GRID_W - 1, Math.round(goalRaw.x)));
  const gy = Math.max(0, Math.min(GRID_H - 1, Math.round(goalRaw.y)));
  const start = allowOffRoad ? { x: sx, y: sy } : nearestRoadTile(gameState, sx, sy, 6) || { x: sx, y: sy };
  const goal = allowOffRoad ? { x: gx, y: gy } : nearestRoadTile(gameState, gx, gy, 6) || { x: gx, y: gy };

  if (start.x === goal.x && start.y === goal.y) return null;
  const approxDist = manhattan(start.x, start.y, goal.x, goal.y);
  if (approxDist < 8 || approxDist > maxSteps) return null;

  // For clean grid corridors, try fast orthogonal L-shape or straight-weighted A* bounded by a tight box
  const pad = Math.min(28, Math.max(12, Math.floor(approxDist * 0.45)));
  const minX = Math.max(0, Math.min(start.x, goal.x) - pad);
  const maxX = Math.min(GRID_W - 1, Math.max(start.x, goal.x) + pad);
  const minY = Math.max(0, Math.min(start.y, goal.y) - pad);
  const maxY = Math.min(GRID_H - 1, Math.max(start.y, goal.y) + pad);
  const bw = maxX - minX + 1;
  const bh = maxY - minY + 1;
  const total = bw * bh;
  if (total > 18000) return buildFallbackOrthPath(start, goal, allowOffRoad, gameState);

  const gScore = new Float32Array(total);
  gScore.fill(1e9);
  const cameFrom = new Int32Array(total);
  cameFrom.fill(-1);
  const cameDir = new Int8Array(total);
  cameDir.fill(-1);
  const closed = new Uint8Array(total);

  const boxIdx = (x: number, y: number) => (y - minY) * bw + (x - minX);
  const sbi = boxIdx(start.x, start.y);
  const gbi = boxIdx(goal.x, goal.y);
  gScore[sbi] = 0;

  // Compact binary-free priority list capped for snappy on-demand runtime
  const openIdx: number[] = [sbi];
  const openF: number[] = [approxDist];
  const DIRS = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  let expansions = 0;
  const maxExpansions = 4200;

  while (openIdx.length > 0 && expansions < maxExpansions) {
    expansions++;
    let bestPos = 0;
    let bestF = openF[0];
    for (let i = 1; i < openF.length; i++) {
      if (openF[i] < bestF) {
        bestF = openF[i];
        bestPos = i;
      }
    }
    const curr = openIdx[bestPos];
    const last = openIdx.length - 1;
    openIdx[bestPos] = openIdx[last];
    openF[bestPos] = openF[last];
    openIdx.pop();
    openF.pop();

    if (curr === gbi) {
      const path: TileCoord[] = [];
      let cur = curr;
      while (cur !== -1) {
        const py = Math.floor(cur / bw) + minY;
        const px = (cur % bw) + minX;
        path.push({ x: px, y: py });
        cur = cameFrom[cur];
      }
      path.reverse();
      return path;
    }

    if (closed[curr]) continue;
    closed[curr] = 1;

    const cx = (curr % bw) + minX;
    const cy = Math.floor(curr / bw) + minY;
    const prevD = cameDir[curr];

    for (let d = 0; d < 4; d++) {
      const nx = cx + DIRS[d][0];
      const ny = cy + DIRS[d][1];
      if (nx < minX || nx > maxX || ny < minY || ny > maxY) continue;
      const nbi = boxIdx(nx, ny);
      if (closed[nbi]) continue;

      const ti = idxOf(nx, ny);
      const zone = gameState.zoneArr[ti];
      const rTier = gameState.roadTierArr[ti];
      if (zone === 0 && rTier === 0 && !allowOffRoad) continue;

      let stepCost = 1.0;
      if (rTier >= 3 && rTier <= 4) {
        stepCost = preferArterials ? 0.72 : 0.88;
      } else if (rTier === 2) {
        stepCost = preferArterials ? 1.05 : 0.96;
      } else if (rTier === 1) {
        stepCost = preferArterials ? 1.65 : 1.12;
      } else if (rTier === 7 || rTier === 8) {
        stepCost = 1.15;
      } else if (rTier === 5 || rTier === 6) {
        stepCost = allowOffRoad ? 1.1 : 3.2;
      } else {
        // Off-road tile: allowed softly for subway/grade-separated, heavily penalized for surface
        stepCost = allowOffRoad ? 1.18 : 6.5;
      }

      if (prevD !== -1 && prevD !== d) {
        stepCost += preferArterials ? 1.35 : 0.45;
      }

      const candG = gScore[curr] + stepCost;
      if (candG < gScore[nbi]) {
        gScore[nbi] = candG;
        cameFrom[nbi] = curr;
        cameDir[nbi] = d;
        const h = (Math.abs(nx - goal.x) + Math.abs(ny - goal.y)) * (preferArterials ? 0.85 : 0.95);
        openIdx.push(nbi);
        openF.push(candG + h);
      }
    }
  }

  return buildFallbackOrthPath(start, goal, allowOffRoad, gameState);
}

function buildFallbackOrthPath(
  start: TileCoord,
  goal: TileCoord,
  allowOffRoad: boolean,
  gameState: GameState
): TileCoord[] | null {
  const path: TileCoord[] = [{ x: start.x, y: start.y }];
  let x = start.x;
  let y = start.y;
  let guard = 0;
  while ((x !== goal.x || y !== goal.y) && guard < 300) {
    guard++;
    const stepX = x !== goal.x ? Math.sign(goal.x - x) : 0;
    const stepY = y !== goal.y ? Math.sign(goal.y - y) : 0;
    if (Math.abs(goal.x - x) >= Math.abs(goal.y - y)) x += stepX;
    else y += stepY;
    if (!inBounds(x, y)) break;
    if (!allowOffRoad && gameState.zoneArr[idxOf(x, y)] === 0 && gameState.roadTierArr[idxOf(x, y)] === 0) {
      return null;
    }
    path.push({ x, y });
  }
  return path.length >= 8 ? path : null;
}

function snapPathEndpointsToFacilities(
  path: TileCoord[],
  facilities: FacilityEntry[]
): { path: TileCoord[]; startFac?: FacilityEntry; endFac?: FacilityEntry } {
  if (path.length < 2 || facilities.length === 0) return { path };
  let out = [...path];
  let startFac: FacilityEntry | undefined;
  let endFac: FacilityEntry | undefined;

  const findNearest = (pt: TileCoord): FacilityEntry | undefined => {
    let best: FacilityEntry | undefined;
    let bestD = 5;
    for (const f of facilities) {
      const d = manhattan(pt.x, pt.y, f.x, f.y);
      if (d <= 4 && d < bestD) {
        bestD = d;
        best = f;
      }
    }
    return best;
  };

  const sHit = findNearest(out[0]);
  if (sHit && (sHit.x !== out[0].x || sHit.y !== out[0].y)) {
    const bridge = orthogonalBridge({ x: sHit.x, y: sHit.y }, out[0]);
    out = [...bridge.slice(0, -1), ...out];
    startFac = sHit;
  } else if (sHit) {
    startFac = sHit;
  }

  const last = out[out.length - 1];
  const eHit = findNearest(last);
  if (eHit && (eHit.x !== last.x || eHit.y !== last.y)) {
    const bridge = orthogonalBridge(last, { x: eHit.x, y: eHit.y });
    out = [...out, ...bridge.slice(1)];
    endFac = eHit;
  } else if (eHit) {
    endFac = eHit;
  }

  return { path: out, startFac, endFac };
}

function orthogonalBridge(a: TileCoord, b: TileCoord): TileCoord[] {
  const pts: TileCoord[] = [{ x: a.x, y: a.y }];
  let x = a.x;
  let y = a.y;
  while (x !== b.x) {
    x += Math.sign(b.x - x);
    pts.push({ x, y });
  }
  while (y !== b.y) {
    y += Math.sign(b.y - y);
    pts.push({ x, y });
  }
  return pts;
}

interface CandidateCorridor {
  title: string;
  kind: ProtoRouteKind;
  relatedRoute?: TransitRoute;
  layout: 'neighbourhood' | 'grid';
  path: TileCoord[];
  newCorridorTiles: TileCoord[];
  startLabel: string;
  endLabel: string;
  enteredFacility?: string;
}

function buildTrackTileMap(gameState: GameState): Map<string, Set<TransitMode>> {
  const map = new Map<string, Set<TransitMode>>();
  for (const tr of gameState.tracks || []) {
    if (!isInfraOperational(tr)) continue;
    const key = `${tr.x},${tr.y}`;
    let set = map.get(key);
    if (!set) {
      set = new Set();
      map.set(key, set);
    }
    if (tr.mode) set.add(tr.mode);
  }
  return map;
}

function countCorridorOverlapRatio(path: TileCoord[], route: TransitRoute): number {
  if (!path.length || !route.path.length) return 0;
  let near = 0;
  for (const p of path) {
    for (let i = 0; i < route.path.length; i += 2) {
      const rp = route.path[i];
      if (manhattan(p.x, p.y, rp.x, rp.y) <= 2) {
        near++;
        break;
      }
    }
  }
  return near / path.length;
}

function filterNewTilesRelativeTo(path: TileCoord[], related?: TransitRoute): TileCoord[] {
  if (!related || !related.path.length) return path;
  const fresh: TileCoord[] = [];
  for (const p of path) {
    let closeToParent = false;
    for (let i = 0; i < related.path.length; i++) {
      if (manhattan(p.x, p.y, related.path[i].x, related.path[i].y) <= 2) {
        closeToParent = true;
        break;
      }
    }
    if (!closeToParent) fresh.push(p);
  }
  return fresh.length >= 4 ? fresh : path;
}

function evaluateModeForCorridor(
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

function scoreAndBuildSuggestion(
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

  const title = candidate.title;

  return {
    id: `proto_${seedTag}_${Math.floor(rng() * 1e6)}`,
    title,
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

function buildCandidates(
  gameState: GameState,
  desiredLayout: 'neighbourhood' | 'grid',
  allowOffRoad: boolean,
  stopPts: TileCoord[],
  facilities: FacilityEntry[],
  rng: () => number
): CandidateCorridor[] {
  const out: CandidateCorridor[] = [];
  const neighbourhoods = [...(gameState.neighbourhoods || [])];
  const pois = [...(gameState.pois || [])].sort((a, b) => (b.weight || 1) - (a.weight || 1));
  const activeRoutes = gameState.routes.filter((r) => !r.isBlueprint && r.path.length >= 6);

  // Rank neighbourhoods by underserved demand
  const scoredNbhd = neighbourhoods
    .map((n) => {
      let minD = 36;
      for (const s of stopPts) {
        const d = manhattan(n.labelX, n.labelY, s.x, s.y);
        if (d < minD) minD = d;
      }
      return { n, score: (n.population || 800) * (0.4 + Math.min(20, minD) / 14) * (0.8 + rng() * 0.45) };
    })
    .sort((a, b) => b.score - a.score);

  if (desiredLayout === 'neighbourhood') {
    // 1) Existing-route extensions (into underserved neighbourhood)
    for (const rt of activeRoutes) {
      if (rng() > 0.72) continue;
      const tail = rt.path[rt.path.length - 1];
      const target = scoredNbhd.find(({ n }) => {
        const d = manhattan(tail.x, tail.y, n.labelX, n.labelY);
        return d >= 10 && d <= 42;
      });
      if (!target) continue;
      const rawPath = findCorridorPath(gameState, tail, { x: target.n.labelX, y: target.n.labelY }, false, allowOffRoad);
      if (!rawPath) continue;
      const snapped = snapPathEndpointsToFacilities(rawPath, facilities);
      out.push({
        title: `${target.n.name} Extension`,
        kind: 'extension',
        relatedRoute: rt,
        layout: 'neighbourhood',
        path: snapped.path,
        newCorridorTiles: filterNewTilesRelativeTo(snapped.path, rt),
        startLabel: getRouteDisplayLabel(rt),
        endLabel: target.n.name,
        enteredFacility: snapped.endFac?.name,
      });
    }

    // 2) Branches off mid-corridor of existing routes toward a POI/neighbourhood
    for (const rt of activeRoutes) {
      if (rng() > 0.55) continue;
      const midIdx = Math.floor(rt.path.length * (0.35 + rng() * 0.3));
      const mid = rt.path[midIdx];
      const targetPoi = pois.find((p) => {
        const d = manhattan(mid.x, mid.y, p.x, p.y);
        return d >= 10 && d <= 36;
      });
      if (!targetPoi) continue;
      const rawPath = findCorridorPath(gameState, mid, { x: targetPoi.x, y: targetPoi.y }, false, allowOffRoad);
      if (!rawPath) continue;
      const snapped = snapPathEndpointsToFacilities(rawPath, facilities);
      out.push({
        title: `${targetPoi.name} Branch`,
        kind: 'branch',
        relatedRoute: rt,
        layout: 'neighbourhood',
        path: snapped.path,
        newCorridorTiles: filterNewTilesRelativeTo(snapped.path, rt),
        startLabel: getRouteDisplayLabel(rt),
        endLabel: targetPoi.name,
        enteredFacility: snapped.endFac?.name,
      });
    }

    // 3) New radial neighbourhood → hub/POI feeders
    const pool = scoredNbhd.slice(0, 14);
    for (let i = 0; i < pool.length && out.length < 18; i++) {
      const pick = pool[(i + Math.floor(rng() * 3)) % pool.length];
      const targets: { x: number; y: number; name: string }[] = [
        ...facilities.map((f) => ({ x: f.x, y: f.y, name: f.name })),
        ...pois.slice(0, 10).map((p) => ({ x: p.x, y: p.y, name: p.name })),
      ].sort(
        (a, b) =>
          manhattan(pick.n.labelX, pick.n.labelY, a.x, a.y) -
          manhattan(pick.n.labelX, pick.n.labelY, b.x, b.y)
      );
      const tgt = targets.find((t) => {
        const d = manhattan(pick.n.labelX, pick.n.labelY, t.x, t.y);
        return d >= 12 && d <= 54;
      });
      if (!tgt) continue;
      const rawPath = findCorridorPath(
        gameState,
        { x: pick.n.labelX, y: pick.n.labelY },
        { x: tgt.x, y: tgt.y },
        false,
        allowOffRoad
      );
      if (!rawPath) continue;
      const snapped = snapPathEndpointsToFacilities(rawPath, facilities);
      out.push({
        title: `${pick.n.name} – ${tgt.name.split(' ')[0]}`,
        kind: 'new',
        layout: 'neighbourhood',
        path: snapped.path,
        newCorridorTiles: snapped.path,
        startLabel: pick.n.name,
        endLabel: tgt.name,
        enteredFacility: snapped.endFac?.name || snapped.startFac?.name,
      });
    }
  } else {
    // Grid / Crosstown trunk layout
    // 1) Mode upgrades along crowded existing trunk routes
    const crowded = [...activeRoutes]
      .filter((r) => (r.lastLoadFactor ?? 0) >= CROWDING_NA_THRESHOLD && r.mode !== 'subway')
      .sort((a, b) => (b.lastLoadFactor ?? 0) - (a.lastLoadFactor ?? 0));
    for (const rt of crowded.slice(0, 4)) {
      const snapped = snapPathEndpointsToFacilities(rt.path.map((p) => ({ x: p.x, y: p.y })), facilities);
      out.push({
        title: `${rt.name || getRouteDisplayLabel(rt)} Relief`,
        kind: 'upgrade',
        relatedRoute: rt,
        layout: 'grid',
        path: snapped.path,
        newCorridorTiles: snapped.path,
        startLabel: 'Origin',
        endLabel: 'Terminus',
        enteredFacility: snapped.endFac?.name,
      });
    }

    // 2) Straight axial crosstown arterials pairing opposite high-demand sides
    const anchors: { x: number; y: number; name: string }[] = [
      ...pois.slice(0, 12).map((p) => ({ x: p.x, y: p.y, name: p.name })),
      ...scoredNbhd.slice(0, 12).map(({ n }) => ({ x: n.labelX, y: n.labelY, name: n.name })),
    ];
    for (let attempt = 0; attempt < 24 && out.length < 18; attempt++) {
      if (anchors.length < 2) break;
      const a = anchors[Math.floor(rng() * anchors.length)];
      const b = anchors[Math.floor(rng() * anchors.length)];
      if (a === b) continue;
      const d = manhattan(a.x, a.y, b.x, b.y);
      if (d < 22 || d > 92) continue;
      const rawPath = findCorridorPath(gameState, a, b, true, allowOffRoad);
      if (!rawPath) continue;
      const snapped = snapPathEndpointsToFacilities(rawPath, facilities);
      out.push({
        title: `${a.name.split(' ')[0]} – ${b.name.split(' ')[0]} Crosstown`,
        kind: 'new',
        layout: 'grid',
        path: snapped.path,
        newCorridorTiles: snapped.path,
        startLabel: a.name,
        endLabel: b.name,
        enteredFacility: snapped.endFac?.name || snapped.startFac?.name,
      });
    }
  }

  return out;
}

function shareSignificantOverlap(a: TileCoord[], b: TileCoord[]): boolean {
  let near = 0;
  for (let i = 0; i < a.length; i += 2) {
    for (let j = 0; j < b.length; j += 2) {
      if (manhattan(a[i].x, a[i].y, b[j].x, b[j].y) <= 3) {
        near++;
        break;
      }
    }
  }
  return near / Math.max(1, Math.ceil(a.length / 2)) >= 0.45;
}

export function generateProtoRouteBatch(
  gameState: GameState,
  seed: number
): ProtoRouteBatch {
  const settings = getEffectiveAdvisorSettings(gameState);
  const rng = mulberry32(seed);
  const stopPts = getOperationalStopPoints(gameState);
  const facilities = getEntryFacilities(gameState);
  const trackMap = buildTrackTileMap(gameState);
  const allowOffRoad = settings.modePreference === 'subway' || settings.modePreference === 'lrt';

  const nbhdCount =
    settings.layoutStyle === 'neighbourhood'
      ? settings.proposalCount
      : settings.layoutStyle === 'grid'
      ? 0
      : Math.ceil(settings.proposalCount / 2);
  const gridCount = settings.proposalCount - nbhdCount;

  const nbhdCands = nbhdCount > 0 ? buildCandidates(gameState, 'neighbourhood', allowOffRoad, stopPts, facilities, rng) : [];
  const gridCands = gridCount > 0 ? buildCandidates(gameState, 'grid', allowOffRoad, stopPts, facilities, rng) : [];

  const chosen: ProtoRouteSuggestion[] = [];
  let wildCardUsed = false;

  const pickFrom = (
    cands: CandidateCorridor[],
    wantCount: number,
    activeSettings: RouteAdvisorSettings
  ) => {
    const scored: ProtoRouteSuggestion[] = [];
    for (const c of cands) {
      const s = scoreAndBuildSuggestion(
        gameState,
        c,
        activeSettings,
        trackMap,
        stopPts,
        rng,
        seed,
        !wildCardUsed
      );
      if (!s) continue;
      if (chosen.some((ex) => shareSignificantOverlap(ex.path, s.path))) continue;
      if (scored.some((ex) => shareSignificantOverlap(ex.path, s.path))) continue;
      scored.push(s);
    }

    // Sort highest overall utility first (crowd relief bonus when present)
    scored.sort((a, b) => {
      const sa =
        a.scorecard.pois + a.scorecard.underserved + a.scorecard.futureGrowth + (a.scorecard.crowdRelief ?? 40);
      const sb =
        b.scorecard.pois + b.scorecard.underserved + b.scorecard.futureGrowth + (b.scorecard.crowdRelief ?? 40);
      return sb - sa;
    });

    for (const s of scored) {
      if (wantCount <= 0) break;
      if (s.wildCard !== null) wildCardUsed = true;
      chosen.push(s);
      wantCount--;
    }
    return wantCount;
  };

  let remNbhd = pickFrom(nbhdCands, nbhdCount, settings);
  let remGrid = pickFrom(gridCands, gridCount, settings);

  // Track preferred-mode matches before falling back to regular mix
  let modeMatchedCount =
    settings.modePreference === 'auto'
      ? chosen.length
      : chosen.filter((s) => s.mode === settings.modePreference).length;
  let disclaimer: string | null = null;

  if ((remNbhd > 0 || remGrid > 0) && settings.modePreference !== 'auto') {
    const fallbackSettings: RouteAdvisorSettings = { ...settings, modePreference: 'auto' };
    if (remNbhd > 0) remNbhd = pickFrom(nbhdCands, remNbhd, fallbackSettings);
    if (remGrid > 0) remGrid = pickFrom(gridCands, remGrid, fallbackSettings);
    if (modeMatchedCount < settings.proposalCount) {
      disclaimer = formatModeDisclaimer(modeMatchedCount);
    }
  } else if (settings.modePreference !== 'auto' && modeMatchedCount < settings.proposalCount) {
    disclaimer = formatModeDisclaimer(modeMatchedCount);
  }

  // Final cross-layout backfill if one layout ran slightly short
  const remaining = settings.proposalCount - chosen.length;
  if (remaining > 0) {
    const fallbackPool = [...nbhdCands, ...gridCands];
    pickFrom(fallbackPool, remaining, { ...settings, modePreference: 'auto' });
  }

  // Enforce at most 1 wild card just in case
  let seenWild = false;
  for (const s of chosen) {
    if (s.wildCard !== null) {
      if (seenWild) s.wildCard = null;
      else seenWild = true;
    }
  }

  return {
    seed,
    suggestions: chosen.slice(0, settings.proposalCount),
    modePreferred: settings.modePreference,
    modeMatchedCount,
    disclaimer,
    generatedAtDay: gameState.day,
  };
}

/**
 * Returns true if committed non-blueprint routes (regardless of mode) cover at least
 * 60% of the proto route's unbuilt corridor tiles within a 2-tile buffer.
 */
export function isProtoRouteCovered(
  proto: ProtoRouteSuggestion,
  activeRoutes: TransitRoute[]
): boolean {
  const targetTiles = proto.newCorridorTiles.length >= 4 ? proto.newCorridorTiles : proto.path;
  if (targetTiles.length < 4) return false;

  const eligibleRoutes = activeRoutes.filter((r) => {
    if (r.isBlueprint || r.path.length < 2) return false;
    if (proto.relatedRouteId && r.id === proto.relatedRouteId) {
      // Extensions/branches only replace when a different route or extended path covers them
      if (proto.kind === 'upgrade') return r.mode !== proto.mode;
      return false;
    }
    return true;
  });
  if (eligibleRoutes.length === 0) return false;

  let covered = 0;
  for (const pt of targetTiles) {
    let hit = false;
    for (const r of eligibleRoutes) {
      for (let i = 0; i < r.path.length; i++) {
        if (manhattan(pt.x, pt.y, r.path[i].x, r.path[i].y) <= 2) {
          hit = true;
          break;
        }
      }
      if (hit) break;
    }
    if (hit) covered++;
  }
  return covered / targetTiles.length >= COVERAGE_REPLACE_THRESHOLD;
}

/**
 * Removes any proto routes that are now >= 60% covered by newly built player routes
 * and replaces each removed entry with a fresh suggestion using a bumped seed.
 */
export function replaceCoveredProtoRoutes(
  gameState: GameState,
  batch: ProtoRouteBatch
): { nextBatch: ProtoRouteBatch; replacedIds: string[] } {
  const activeRoutes = gameState.routes.filter((r) => !r.isBlueprint && r.path.length >= 2);
  const replacedIds: string[] = [];
  const kept: ProtoRouteSuggestion[] = [];

  for (const s of batch.suggestions) {
    if (isProtoRouteCovered(s, activeRoutes)) {
      replacedIds.push(s.id);
    } else {
      kept.push(s);
    }
  }

  if (replacedIds.length === 0) return { nextBatch: batch, replacedIds };

  const freshSeed = batch.seed + 137 + replacedIds.length * 31;
  const candidateBatch = generateProtoRouteBatch(gameState, freshSeed);
  const nextSuggestions = [...kept];

  for (const cand of candidateBatch.suggestions) {
    if (nextSuggestions.length >= batch.suggestions.length) break;
    if (nextSuggestions.some((k) => shareSignificantOverlap(k.path, cand.path))) continue;
    nextSuggestions.push(cand);
  }

  return {
    nextBatch: {
      ...batch,
      seed: freshSeed,
      suggestions: nextSuggestions,
      modeMatchedCount:
        batch.modePreferred === 'auto'
          ? nextSuggestions.length
          : nextSuggestions.filter((s) => s.mode === batch.modePreferred).length,
    },
    replacedIds,
  };
}
