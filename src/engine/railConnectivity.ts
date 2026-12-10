import {
  DEPOT_SPECS,
  Depot,
  GameState,
  RailSystemType,
  TrackSegment,
  TransitMode,
  TransitRoute,
  VEHICLE_SPECS,
  isInfraOperational,
} from '../types/game';
import { idxOf, inBounds } from './cityGenerator';

/**
 * Shared track compatibility rules (Beta 1.13.6):
 * - Streetcar: mixed-traffic streets (track_sc_mixed), dedicated ROW (track_sc_row),
 *   closed-ROW LRT (track_lrt_grade_row), +1 elevated guideways, and -1/-2 LRT tunnels.
 * - LRT: dedicated ROW (track_sc_row, track_lrt_grade_row), +1 elevated guideways, and -1/-2 LRT tunnels.
 *   (Cannot operate in mixed streetcar traffic: track_sc_mixed is Streetcar-only.)
 * - ICTS subtype (gradeSeparatedOnly): only +1, -1, -2, or off-road closed-ROW surface tracks (roadTier === 0).
 * - Subway: strictly isolated to heavy-rail subway infrastructure.
 */
export function isTrackCompatibleWithMode(
  tr: Pick<TrackSegment, 'id' | 'mode' | 'tier'>,
  mode: TransitMode
): boolean {
  if (mode === 'bus') return false;
  if (mode === 'subway') return tr.mode === 'subway';
  if (mode === 'lrt') {
    if (tr.mode === 'subway') return false;
    if (tr.id === 'track_sc_mixed') return false;
    return tr.mode === 'lrt' || tr.mode === 'streetcar';
  }
  // streetcar
  return tr.mode === 'streetcar' || tr.mode === 'lrt';
}

export function isTrackCompatibleWithVehicle(
  tr: Pick<TrackSegment, 'id' | 'mode' | 'tier' | 'x' | 'y'>,
  mode: TransitMode,
  vehSpecId?: string,
  gameState?: Pick<GameState, 'roadTierArr'>
): boolean {
  if (!isTrackCompatibleWithMode(tr, mode)) return false;
  const vSpec = vehSpecId ? VEHICLE_SPECS[vehSpecId] : undefined;
  if (vSpec?.gradeSeparatedOnly) {
    if (tr.id === 'track_sc_mixed') return false;
    if (tr.tier === 0 && gameState && inBounds(tr.x, tr.y)) {
      if (gameState.roadTierArr[idxOf(tr.x, tr.y)] > 0) return false;
    }
  }
  return true;
}

export function isRailSystemCompatibleWithMode(
  railSystem: RailSystemType | undefined,
  mode: TransitMode,
  legacyStationMode?: TransitMode,
  isUnion?: boolean
): boolean {
  if (mode === 'bus') return false;
  if (railSystem) {
    return mode === 'subway' ? railSystem === 'subway' : railSystem === 'light_rail';
  }
  if (isUnion || !legacyStationMode) return true;
  if (mode === 'subway') return legacyStationMode === 'subway';
  return legacyStationMode === 'streetcar' || legacyStationMode === 'lrt';
}

/**
 * Rail Yard-to-Route Track Connectivity Check (preserving isolated track islands, railSystem isolation, & depth tiers):
 * Starts BFS ONLY from compatible operational tracks/portals/loops explicitly ENTERING the rail depot's
 * parcel tiles [depot.x..depot.x+dw-1, depot.y..depot.y+dh-1], then traverses same-tier compatible tracks,
 * 2-tile portals/ramps, compatible station platforms, and turnaround loops.
 */
export function getDepotReachableTierCoordSet(
  gameState: GameState,
  depot: Depot,
  mode: TransitMode
): Set<string> {
  const visited = new Set<string>();
  if (mode === 'bus') return visited;
  if (!isInfraOperational(depot)) return visited;

  const spec = DEPOT_SPECS[depot.specId];
  if (!spec || spec.category !== mode) return visited;

  const validTierNodes = new Set<string>();
  const portalEdges = new Map<string, string[]>();

  const addEdge = (a: string, b: string) => {
    if (!portalEdges.has(a)) portalEdges.set(a, []);
    portalEdges.get(a)!.push(b);
  };

  for (const tr of gameState.tracks) {
    if (!isInfraOperational(tr)) continue;
    if (isTrackCompatibleWithMode(tr, mode)) {
      validTierNodes.add(`${tr.x},${tr.y}:${tr.tier}`);
    }
  }

  for (const st of gameState.stations) {
    if (!isInfraOperational(st)) continue;

    if (st.aboveGroundPlatforms !== undefined) {
      for (const ag of st.aboveGroundPlatforms) {
        if (!isInfraOperational(ag)) continue;
        if (isRailSystemCompatibleWithMode(ag.railSystem, mode, st.mode, st.isUnion)) {
          validTierNodes.add(`${st.x},${st.y}:${ag.tier}`);
        }
      }
    } else {
      for (const t of st.tiers) {
        if (
          t >= 0 &&
          isRailSystemCompatibleWithMode(undefined, mode, st.mode, st.isUnion)
        ) {
          validTierNodes.add(`${st.x},${st.y}:${t}`);
        }
      }
    }

    for (const t of st.tiers) {
      if (
        t < 0 &&
        !(st.platforms || []).some((p) => p.tier === t && isInfraOperational(p)) &&
        isRailSystemCompatibleWithMode(undefined, mode, st.mode, st.isUnion)
      ) {
        validTierNodes.add(`${st.x},${st.y}:${t}`);
      }
    }

    for (const p of st.platforms || []) {
      if (!isInfraOperational(p)) continue;
      if (!isRailSystemCompatibleWithMode(p.railSystem, mode, st.mode, st.isUnion)) continue;
      for (const pt of p.tiles) {
        validTierNodes.add(`${pt.x},${pt.y}:${p.tier}`);
      }
    }
  }

  for (const p of gameState.portals) {
    if (!isInfraOperational(p)) continue;
    const k1From = `${p.x},${p.y}:${p.fromTier}`;
    const k2To = `${p.x2},${p.y2}:${p.toTier}`;
    validTierNodes.add(k1From);
    validTierNodes.add(k2To);
    addEdge(k1From, k2To);
    addEdge(k2To, k1From);
  }

  if (mode === 'streetcar') {
    for (const bt of gameState.busTerminals || []) {
      if (bt.mode !== 'streetcar' || !isInfraOperational(bt) || bt.incomplete) continue;
      for (const t of bt.tiles) {
        validTierNodes.add(`${t.x},${t.y}:0`);
      }
      for (let i = 0; i < bt.tiles.length; i++) {
        const a = bt.tiles[i];
        const ka = `${a.x},${a.y}:0`;
        for (let j = i + 1; j < bt.tiles.length; j++) {
          const b = bt.tiles[j];
          if (Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) <= 1) {
            const kb = `${b.x},${b.y}:0`;
            addEdge(ka, kb);
            addEdge(kb, ka);
          }
        }
      }
    }
  }

  if (mode === 'streetcar' || mode === 'lrt') {
    for (const lp of gameState.loops || []) {
      if (!isInfraOperational(lp)) continue;
      const lpTier = lp.tier ?? 0;
      const lpTiles = lp.tiles && lp.tiles.length > 0 ? lp.tiles : [{ x: lp.x, y: lp.y }];
      if (mode === 'lrt' && lp.shape !== '1x2' && lpTiles.length < 2) continue;
      for (const pt of lpTiles) {
        validTierNodes.add(`${pt.x},${pt.y}:${lpTier}`);
      }
    }
  }

  const queue: { x: number; y: number; tier: number }[] = [];

  const enqueueIfValid = (x: number, y: number, tier: number) => {
    const k = `${x},${y}:${tier}`;
    if (!validTierNodes.has(k) || visited.has(k)) return;
    visited.add(k);
    queue.push({ x, y, tier });
  };

  // Explicit carhouse/rail yard track entry: track must actually enter the depot's tile footprint!
  const dw = depot.w || 2;
  const dh = depot.h || 2;
  for (let y = depot.y; y < depot.y + dh; y++) {
    for (let x = depot.x; x < depot.x + dw; x++) {
      if (!inBounds(x, y)) continue;
      for (const tier of [0, 1, -1, -2, -3]) {
        enqueueIfValid(x, y, tier);
      }
    }
  }

  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++];
    for (const [dx, dy] of dirs) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      if (inBounds(nx, ny)) enqueueIfValid(nx, ny, cur.tier);
    }
    const curKey = `${cur.x},${cur.y}:${cur.tier}`;
    const transitions = portalEdges.get(curKey);
    if (transitions) {
      for (const nextKey of transitions) {
        const [xy, tierStr] = nextKey.split(':');
        const [nxStr, nyStr] = xy.split(',');
        enqueueIfValid(Number(nxStr), Number(nyStr), Number(tierStr));
      }
    }
  }

  return visited;
}

export function getDepotReachableRailCoordSet(
  gameState: GameState,
  depot: Depot,
  mode: TransitMode
): Set<string> {
  const tierSet = getDepotReachableTierCoordSet(gameState, depot, mode);
  const reachableCoords = new Set<string>();
  for (const key of tierSet) {
    const [xy] = key.split(':');
    reachableCoords.add(xy);
  }
  return reachableCoords;
}

export function isDepotConnectedToRoute(
  gameState: GameState,
  depot: Depot,
  route: Pick<TransitRoute, 'mode' | 'path'>
): boolean {
  const spec = DEPOT_SPECS[depot.specId];
  if (!spec || spec.category !== route.mode) return false;
  if (route.mode === 'bus') return true;
  if (!route.path || route.path.length === 0) return false;

  const tierSet = getDepotReachableTierCoordSet(gameState, depot, route.mode);
  const flatSet = new Set<string>();
  for (const k of tierSet) {
    flatSet.add(k.split(':')[0]);
  }
  return route.path.some((pt) =>
    pt.tier !== undefined ? tierSet.has(`${pt.x},${pt.y}:${pt.tier}`) : flatSet.has(`${pt.x},${pt.y}`)
  );
}

export function getConnectedDepotsForRoute(
  gameState: GameState,
  route: Pick<TransitRoute, 'mode' | 'path'>
): Depot[] {
  return gameState.depots.filter((d) => isDepotConnectedToRoute(gameState, d, route));
}

