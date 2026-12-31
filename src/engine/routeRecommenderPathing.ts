import {
  GRID_H,
  GRID_W,
  GameState,
  TileCoord,
  TransitMode,
  TransitRoute,
  isInfraOperational,
} from '../types/game';
import { idxOf, inBounds } from './cityGenerator';

export const CROWDING_NA_THRESHOLD = 0.8;

export interface FacilityEntry {
  x: number;
  y: number;
  name: string;
  kind: 'station' | 'terminal' | 'loop';
}

export interface CandidateCorridor {
  title: string;
  kind: 'new' | 'extension' | 'branch' | 'upgrade';
  relatedRoute?: TransitRoute;
  layout: 'neighbourhood' | 'grid';
  path: TileCoord[];
  newCorridorTiles: TileCoord[];
  startLabel: string;
  endLabel: string;
  enteredFacility?: string;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function manhattan(ax: number, ay: number, bx: number, by: number): number {
  return Math.abs(ax - bx) + Math.abs(ay - by);
}

export function getRouteDisplayLabel(route: TransitRoute): string {
  return `Route ${route.num}${route.branchLetter || ''}`;
}

export function getOperationalStopPoints(gameState: GameState): TileCoord[] {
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

export function getEntryFacilities(gameState: GameState): FacilityEntry[] {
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

export function nearestRoadTile(
  gameState: GameState,
  tx: number,
  ty: number,
  maxR = 8
): TileCoord | null {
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

/** Lightweight road/corridor A* so dashed suggestions cleanly follow streets and enter stations/loops. */
export function findCorridorPath(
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

export function snapPathEndpointsToFacilities(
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

export function buildTrackTileMap(gameState: GameState): Map<string, Set<TransitMode>> {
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

export function countCorridorOverlapRatio(path: TileCoord[], route: TransitRoute): number {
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

export function filterNewTilesRelativeTo(path: TileCoord[], related?: TransitRoute): TileCoord[] {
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

export function shareSignificantOverlap(a: TileCoord[], b: TileCoord[]): boolean {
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

export function buildCandidates(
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
