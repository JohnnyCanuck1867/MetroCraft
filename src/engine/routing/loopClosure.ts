import {
  BusTerminal,
  GameState,
  TileCoord,
  TransitMode,
  isDividedTwoTileRoadTier,
  isInfraOperational,
  isSurfaceRoadTier,
} from '../../types/game';
import { idxOf, inBounds } from '../cityGenerator';
import { isTrackCompatibleWithMode } from '../railConnectivity';
import { getStationsCoveringTile } from '../stations';
import { EDGE_DELTAS } from '../terminals';
import { RailCellEntry, buildRailTrackMap, findCorridorPath } from './corridorAStar';
import {
  getArterialCarriagewayDirs,
  getArterialTwinTile,
  getEffectiveSurfaceRoadTierAt,
  getHighwayCarriagewayDirs,
  isSurfaceIntersectionTile,
} from './roadLanesAndStreetcar';

/**
 * Helper: find if a track tile or contiguous tail-track stub (up to 3 tiles past terminal)
 * provides a tail track / crossover at matching elevation tier.
 */
function hasTailTrackNearTerminal(
  gameState: GameState,
  pt: TileCoord,
  mode: TransitMode
): boolean {
  const tier = pt.tier ?? 0;
  const visited = new Set<string>();
  const queue: { x: number; y: number; dist: number }[] = [{ x: pt.x, y: pt.y, dist: 0 }];
  visited.add(`${pt.x},${pt.y}`);

  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  while (queue.length > 0) {
    const cur = queue.shift()!;
    const hitTail = gameState.tracks.some(
      (tr) =>
        tr.x === cur.x &&
        tr.y === cur.y &&
        tr.tier === tier &&
        isTrackCompatibleWithMode(tr, mode) &&
        tr.isTailTrack
    );
    if (hitTail) return true;
    if (cur.dist >= 3) continue;

    for (const [dx, dy] of dirs) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      const key = `${nx},${ny}`;
      if (!inBounds(nx, ny) || visited.has(key)) continue;
      const hasTrack = gameState.tracks.some(
        (tr) =>
          tr.x === nx &&
          tr.y === ny &&
          tr.tier === tier &&
          isTrackCompatibleWithMode(tr, mode)
      );
      if (hasTrack) {
        visited.add(key);
        queue.push({ x: nx, y: ny, dist: cur.dist + 1 });
      }
    }
  }
  return false;
}

export function isRouteClosedLoop(
  gameState: GameState,
  path: TileCoord[],
  mode: TransitMode
): { closed: boolean; reason: string } {
  if (!path || path.length < 3) {
    return { closed: false, reason: 'Draw at least 3 tiles and close or certify termini.' };
  }
  const first = path[0];
  const last = path[path.length - 1];
  const firstTier = first.tier ?? 0;
  const lastTier = last.tier ?? 0;
  const endpointDist = Math.abs(first.x - last.x) + Math.abs(first.y - last.y);

  if (endpointDist <= 1 && firstTier === lastTier && path.length >= 4) {
    return { closed: true, reason: 'Closed circuit loop' };
  }

  const hasMatchingTierLoop = (pt: TileCoord) => {
    const ptTier = pt.tier ?? 0;
    return gameState.loops.some((l) => {
      if (!isInfraOperational(l) || (l.tier ?? 0) !== ptTier) return false;
      const lTiles = l.tiles && l.tiles.length > 0 ? l.tiles : [{ x: l.x, y: l.y }];
      if (mode === 'lrt' && l.shape !== '1x2' && lTiles.length < 2) return false;
      return lTiles.some((lt) => Math.abs(lt.x - pt.x) + Math.abs(lt.y - pt.y) <= 1);
    });
  };

  const hasTerminalAt = (pt: TileCoord) => {
    if (mode !== 'bus' && mode !== 'streetcar') return false;
    const ptTier = pt.tier ?? 0;
    if (ptTier !== 0) return false;
    return (gameState.busTerminals || []).some(
      (bt) =>
        (bt.mode || 'bus') === mode &&
        isInfraOperational(bt) &&
        !bt.incomplete &&
        bt.entrance &&
        bt.exit &&
        bt.tiles.some((t) => Math.max(Math.abs(t.x - pt.x), Math.abs(t.y - pt.y)) <= 1)
    );
  };

  // Bus and Streetcars (single-ended) require matching-tier Turnaround Loops (or matching-mode Terminals) at open endpoints
  if (mode === 'bus' || mode === 'streetcar') {
    const startOk = hasMatchingTierLoop(first) || hasTerminalAt(first);
    const endOk = hasMatchingTierLoop(last) || hasTerminalAt(last);
    if (startOk && endOk) {
      return {
        closed: true,
        reason:
          mode === 'streetcar'
            ? 'Open termini certified with Turnaround Loops / Streetcar Terminals'
            : 'Open termini equipped with Turnaround Loops / Bus Terminals',
      };
    }
    if (mode === 'streetcar') {
      return {
        closed: false,
        reason:
          'Streetcars are single-ended: close the circuit or place Turnaround Loops / Streetcar Terminals at open termini.',
      };
    }
    return {
      closed: false,
      reason: 'Route is open-ended. Use Mirror Return, Close Ring, or add Loops / Bus Terminals.',
    };
  }

  // LRT & Heavy Rail Subway (double-ended):
  // Open endpoints are valid with a matching-tier Loop, Tail Track stub, OR Crossover anywhere between the last 2 stations!
  const stationVisits: { stationId: string; startIdx: number; endIdx: number }[] = [];
  for (let i = 0; i < path.length; i++) {
    const pt = path[i];
    const ptTier = pt.tier ?? 0;
    const platHit = getStationsCoveringTile(gameState, pt.x, pt.y).find((s) =>
      (s.platforms || []).some(
        (p) => p.tier === ptTier && p.tiles.some((t) => t.x === pt.x && t.y === pt.y)
      )
    );
    const markerHit =
      platHit ||
      gameState.stations.find(
        (s) =>
          Math.abs(s.x - pt.x) + Math.abs(s.y - pt.y) <= 1 &&
          s.tiers.includes(ptTier)
      );
    if (markerHit) {
      const prev = stationVisits[stationVisits.length - 1];
      if (prev && prev.stationId === markerHit.id) {
        prev.endIdx = i;
      } else {
        stationVisits.push({ stationId: markerHit.id, startIdx: i, endIdx: i });
      }
    }
  }

  const hasCrossoverInRange = (fromIdx: number, toIdx: number) => {
    const lo = Math.max(0, Math.min(fromIdx, toIdx));
    const hi = Math.min(path.length - 1, Math.max(fromIdx, toIdx));
    for (let k = lo; k <= hi; k++) {
      const pt = path[k];
      const ptTier = pt.tier ?? 0;
      const hit = gameState.tracks.some(
        (tr) =>
          tr.x === pt.x &&
          tr.y === pt.y &&
          tr.tier === ptTier &&
          isTrackCompatibleWithMode(tr, mode) &&
          (tr.hasCrossover || tr.isTailTrack)
      );
      if (hit) return true;
    }
    return false;
  };

  const checkRailTerminus = (isStart: boolean): boolean => {
    const pt = isStart ? first : last;
    if (hasMatchingTierLoop(pt)) return true;
    if (hasTailTrackNearTerminal(gameState, pt, mode)) return true;
    if (stationVisits.length >= 2) {
      if (isStart) {
        const secondStnEnd = stationVisits[1].endIdx;
        if (hasCrossoverInRange(0, secondStnEnd)) return true;
      } else {
        const secondLastStnStart = stationVisits[stationVisits.length - 2].startIdx;
        if (hasCrossoverInRange(secondLastStnStart, path.length - 1)) return true;
      }
    }
    return false;
  };

  if (checkRailTerminus(true) && checkRailTerminus(false)) {
    return {
      closed: true,
      reason: 'Termini certified with Crossover / Tail Track / Loop',
    };
  }

  const touches1x1Loop = (pt: TileCoord) => {
    const ptTier = pt.tier ?? 0;
    return gameState.loops.some((l) => {
      if (!isInfraOperational(l) || (l.tier ?? 0) !== ptTier) return false;
      const lTiles = l.tiles && l.tiles.length > 0 ? l.tiles : [{ x: l.x, y: l.y }];
      if (l.shape === '1x2' || lTiles.length >= 2) return false;
      return lTiles.some((lt) => Math.abs(lt.x - pt.x) + Math.abs(lt.y - pt.y) <= 1);
    });
  };
  if (mode === 'lrt' && (touches1x1Loop(first) || touches1x1Loop(last))) {
    return {
      closed: false,
      reason:
        '1×1 tight loops are Streetcar-only (11m radius). LRVs require a 1×2 Loop (25m), Crossover (✕), or Tail Track.',
    };
  }

  return {
    closed: false,
    reason:
      'Open LRT/Subway termini require a Crossover (✕) between the last 2 stations, a Tail Track stub, or a 1×2 Turnaround Loop.',
  };
}

export function autoCloseRouteLoop(
  gameState: GameState,
  previewPath: TileCoord[],
  mode: TransitMode
): TileCoord[] {
  if (!previewPath || previewPath.length < 2) return [];
  const start = previewPath[0];
  const end = previewPath[previewPath.length - 1];
  if (start.x === end.x && start.y === end.y && (start.tier ?? 0) === (end.tier ?? 0)) {
    return [];
  }

  const prev = previewPath[previewPath.length - 2];
  const initHeading = { dx: end.x - prev.x, dy: end.y - prev.y };
  const startNext = previewPath[1];
  const startOutHeading = { dx: startNext.x - start.x, dy: startNext.y - start.y };
  const hasStartHeading = startOutHeading.dx !== 0 || startOutHeading.dy !== 0;

  const hasLoopAtStart =
    gameState.loops.some((l) => {
      if ((l.tier ?? 0) !== (start.tier ?? 0)) return false;
      const lTiles = l.tiles && l.tiles.length > 0 ? l.tiles : [{ x: l.x, y: l.y }];
      if (mode === 'lrt' && l.shape !== '1x2' && lTiles.length < 2) return false;
      return lTiles.some((lt) => Math.abs(lt.x - start.x) + Math.abs(lt.y - start.y) <= 1);
    }) ||
    ((mode === 'bus' || mode === 'streetcar') &&
      (start.tier ?? 0) === 0 &&
      (gameState.busTerminals || []).some(
        (bt) =>
          (bt.mode || 'bus') === mode &&
          isInfraOperational(bt) &&
          !bt.incomplete &&
          bt.entrance &&
          bt.exit &&
          bt.tiles.some((t) => t.x === start.x && t.y === start.y)
      ));

  const avoid = new Set<string>();
  for (let i = 2; i < previewPath.length - 2; i++) {
    avoid.add(`${previewPath[i].x},${previewPath[i].y}`);
  }

  const needAlignedArrival =
    (mode === 'bus' || mode === 'streetcar') && hasStartHeading && !hasLoopAtStart;

  if (needAlignedArrival) {
    const strictAligned = findCorridorPath(gameState, end, start, mode, initHeading, avoid, {
      preventHairpinUTurns: true,
      requiredEndHeading: startOutHeading,
    });
    if (strictAligned.length >= 2) return strictAligned;

    const relaxedAvoidAligned = findCorridorPath(
      gameState,
      end,
      start,
      mode,
      initHeading,
      undefined,
      {
        preventHairpinUTurns: true,
        requiredEndHeading: startOutHeading,
      }
    );
    if (relaxedAvoidAligned.length >= 2) return relaxedAvoidAligned;
  }

  const noHairpinLeg = findCorridorPath(gameState, end, start, mode, initHeading, avoid, {
    preventHairpinUTurns: true,
  });
  if (noHairpinLeg.length >= 2) return noHairpinLeg;

  const noHairpinRelaxed = findCorridorPath(
    gameState,
    end,
    start,
    mode,
    initHeading,
    undefined,
    { preventHairpinUTurns: true }
  );
  if (noHairpinRelaxed.length >= 2) return noHairpinRelaxed;

  return findCorridorPath(gameState, end, start, mode, initHeading, undefined, {
    preventHairpinUTurns: false,
  });
}

function projectMirroredCorridorTile(
  gameState: GameState,
  pt: TileCoord,
  outDx: number,
  outDy: number,
  mode: TransitMode,
  trackMap: Map<string, RailCellEntry[]>
): { coord: TileCoord; termId?: string } | null {
  const ti = idxOf(pt.x, pt.y);
  const rTier = gameState.roadTierArr[ti];

  if ((mode === 'bus' || mode === 'streetcar') && (pt.tier ?? 0) === 0) {
    const term = (gameState.busTerminals || []).find(
      (bt) =>
        (bt.mode || 'bus') === mode &&
        isInfraOperational(bt) &&
        !bt.incomplete &&
        bt.entrance &&
        bt.exit &&
        bt.tiles.some((t) => t.x === pt.x && t.y === pt.y)
    );
    if (term && term.entrance) {
      return { coord: { x: term.entrance.x, y: term.entrance.y, tier: 0 }, termId: term.id };
    }
  }

  if (mode !== 'bus') {
    const effTier = getEffectiveSurfaceRoadTierAt(gameState, pt.x, pt.y, outDx, outDy);
    if ((mode === 'streetcar' || mode === 'lrt') && (pt.tier ?? 0) === 0 && isDividedTwoTileRoadTier(effTier)) {
      const artDir = getArterialCarriagewayDirs(gameState, pt.x, pt.y);
      if (
        (artDir.allowedDx !== 0 && outDy !== 0 && outDx === 0) ||
        (artDir.allowedDy !== 0 && outDx !== 0 && outDy === 0)
      ) {
        return null;
      }
      const twin = getArterialTwinTile(gameState, pt.x, pt.y, outDx, outDy);
      const twinHasTrack =
        Boolean(twin) &&
        (trackMap.get(`${twin!.x},${twin!.y}`) || []).some((e) => e.tier === 0);
      if (twinHasTrack) {
        if (isSurfaceIntersectionTile(gameState, pt.x, pt.y)) return null;
        return { coord: { x: twin!.x, y: twin!.y, tier: 0 } };
      }
    }
    return { coord: { x: pt.x, y: pt.y, tier: pt.tier } };
  }

  if (rTier === 6) return null;

  if (rTier === 5) {
    const grade = gameState.roadGradeArr[ti];
    const axis = gameState.roadAxisArr[ti];
    const lane = getHighwayCarriagewayDirs(gameState, pt.x, pt.y);
    const travelingAlongHwy =
      (outDx !== 0 && lane.allowedDx === outDx) ||
      (outDy !== 0 && lane.allowedDy === outDy);
    if ((grade === 1 || grade === 2) && !travelingAlongHwy) {
      // Surface street crossing over/under highway: preserve surface tile
      return { coord: { x: pt.x, y: pt.y, tier: 0 } };
    }
    if ((axis === 'NW' || axis === 'NE') && (lane.allowedDx !== 0 || lane.allowedDy !== 0)) {
      const cands: [number, number][] =
        axis === 'NW'
          ? lane.allowedDx === -1
            ? [[-1, 1], [0, 2], [-2, 0]]
            : [[1, -1], [0, -2], [2, 0]]
          : lane.allowedDx === -1
          ? [[1, 1], [0, 2], [2, 0]]
          : [[-1, -1], [0, -2], [-2, 0]];
      for (const [ox, oy] of cands) {
        const tx = pt.x + ox;
        const ty = pt.y + oy;
        if (!inBounds(tx, ty) || gameState.roadTierArr[idxOf(tx, ty)] !== 5) continue;
        const twinLane = getHighwayCarriagewayDirs(gameState, tx, ty);
        if (twinLane.allowedDx === -lane.allowedDx && twinLane.allowedDy === -lane.allowedDy) {
          return { coord: { x: tx, y: ty, tier: 0 } };
        }
      }
      return null;
    }
    if (lane.allowedDx !== 0) {
      const ny = pt.y + (lane.allowedDx === -1 ? 2 : -2);
      if (inBounds(pt.x, ny) && gameState.roadTierArr[idxOf(pt.x, ny)] === 5) {
        return { coord: { x: pt.x, y: ny, tier: 0 } };
      }
    }
    if (lane.allowedDy !== 0) {
      const nx = pt.x + (lane.allowedDy === 1 ? 2 : -2);
      if (inBounds(nx, pt.y) && gameState.roadTierArr[idxOf(nx, pt.y)] === 5) {
        return { coord: { x: nx, y: pt.y, tier: 0 } };
      }
    }
    return null;
  }

  if (isDividedTwoTileRoadTier(rTier)) {
    // Skip intersection tiles on divided arterials so bridging routes cleanly across corners/junctions
    if (isSurfaceIntersectionTile(gameState, pt.x, pt.y)) return null;
    const twin = getArterialTwinTile(gameState, pt.x, pt.y, outDx, outDy);
    if (twin) return { coord: { x: twin.x, y: twin.y, tier: 0 } };
  }

  return { coord: { x: pt.x, y: pt.y, tier: 0 } };
}

function canDirectStepBus(
  gameState: GameState,
  from: TileCoord,
  to: TileCoord,
  currHeading: { dx: number; dy: number } | undefined
): boolean {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const fi = idxOf(from.x, from.y);
  const ti = idxOf(to.x, to.y);
  const fr = gameState.roadTierArr[fi];
  const tr = gameState.roadTierArr[ti];
  const isDiagStep = Math.abs(dx) === 1 && Math.abs(dy) === 1;
  if (Math.abs(dx) + Math.abs(dy) !== 1 && !(isDiagStep && fr === 5 && tr === 5)) return false;
  if (currHeading && dx === -currHeading.dx && dy === -currHeading.dy) return false;
  if ((!isSurfaceRoadTier(tr) && tr !== 5) || fr === 6) return false;

  const fGrade = gameState.roadGradeArr[fi];
  const tGrade = gameState.roadGradeArr[ti];
  const fHwy = fr === 5 && (fGrade === 0 || fGrade === 3);
  const tHwy = tr === 5 && (tGrade === 0 || tGrade === 3);
  if (fHwy !== tHwy) return false;

  if (tr === 5) {
    if (tGrade === 1 && dx === 0) return false;
    if (tGrade === 2 && dy === 0) return false;
    if (tHwy) {
      const fAxis = gameState.roadAxisArr[fi];
      const tAxis = gameState.roadAxisArr[ti];
      const fDiag = fAxis === 'NW' || fAxis === 'NE';
      const tDiag = tAxis === 'NW' || tAxis === 'NE';
      const fromLane = getHighwayCarriagewayDirs(gameState, from.x, from.y);
      const lane = getHighwayCarriagewayDirs(gameState, to.x, to.y);
      if (lane.allowedDx === 0 && lane.allowedDy === 0) return false;
      if (fDiag && tDiag) {
        if (dx !== lane.allowedDx || dy !== lane.allowedDy) return false;
      } else if (fDiag !== tDiag) {
        const shareDx = fromLane.allowedDx !== 0 && lane.allowedDx === fromLane.allowedDx;
        const shareDy = fromLane.allowedDy !== 0 && lane.allowedDy === fromLane.allowedDy;
        if (!shareDx && !shareDy) return false;
        if (
          dx !== 0 &&
          ((fromLane.allowedDx !== 0 && fromLane.allowedDx !== dx) ||
            (lane.allowedDx !== 0 && lane.allowedDx !== dx) ||
            (fromLane.allowedDx !== dx && lane.allowedDx !== dx))
        ) {
          return false;
        }
        if (
          dy !== 0 &&
          ((fromLane.allowedDy !== 0 && fromLane.allowedDy !== dy) ||
            (lane.allowedDy !== 0 && lane.allowedDy !== dy) ||
            (fromLane.allowedDy !== dy && lane.allowedDy !== dy))
        ) {
          return false;
        }
      } else {
        if (isDiagStep) return false;
        if (dx !== 0 && lane.allowedDx !== dx) return false;
        if (dy !== 0 && lane.allowedDy !== dy) return false;
      }
    }
  } else {
    const currArt = getArterialCarriagewayDirs(gameState, from.x, from.y);
    if (currArt.allowedDx !== 0 && (dx !== currArt.allowedDx || dy !== 0)) return false;
    if (currArt.allowedDy !== 0 && (dy !== currArt.allowedDy || dx !== 0)) return false;

    const nextArt = getArterialCarriagewayDirs(gameState, to.x, to.y);
    if (nextArt.allowedDx !== 0 && (dx !== nextArt.allowedDx || dy !== 0)) return false;
    if (nextArt.allowedDy !== 0 && (dy !== nextArt.allowedDy || dx !== 0)) return false;
  }

  return true;
}

/**
 * "Return the Way We Came":
 * 1) Checks if the player already began drawing a partial turnback loop near the last waypoint
 *    (excluding the straight approach itself) and completes a legal beeline rejoin onto the corridor.
 * 2) Otherwise executes a legal turnaround at/beyond the last waypoint (around the block back through
 *    the last waypoint on local streets, or P-turn across the median on divided roads), then
 *    mirrors the outbound corridor tile-by-tile back to Waypoint #1.
 */
export function mirrorReturnRouteLoop(
  gameState: GameState,
  previewPath: TileCoord[],
  _waypoints: TileCoord[],
  mode: TransitMode
): TileCoord[] {
  if (!previewPath || previewPath.length < 2) return [];
  const start = previewPath[0];
  const end = previewPath[previewPath.length - 1];
  if (start.x === end.x && start.y === end.y && (start.tier ?? 0) === (end.tier ?? 0)) {
    return [];
  }

  const startNext = previewPath[1];
  const startOutHeading = { dx: startNext.x - start.x, dy: startNext.y - start.y };
  const hasStartHeading = startOutHeading.dx !== 0 || startOutHeading.dy !== 0;
  const prevEnd = previewPath[previewPath.length - 2];
  const endHeading = { dx: end.x - prevEnd.x, dy: end.y - prevEnd.y };
  const trackMap = buildRailTrackMap(gameState, mode);

  const hasTrackLoopAtPt = (pt: TileCoord) =>
    gameState.loops.some((l) => {
      if (!isInfraOperational(l) || (l.tier ?? 0) !== (pt.tier ?? 0)) return false;
      const lTiles = l.tiles && l.tiles.length > 0 ? l.tiles : [{ x: l.x, y: l.y }];
      if (mode === 'lrt' && l.shape !== '1x2' && lTiles.length < 2) return false;
      return lTiles.some((lt) => Math.abs(lt.x - pt.x) + Math.abs(lt.y - pt.y) <= 1);
    });

  const findOccupyingTerminal = (pt: TileCoord): BusTerminal | undefined => {
    if ((mode !== 'bus' && mode !== 'streetcar') || (pt.tier ?? 0) !== 0) return undefined;
    return (gameState.busTerminals || []).find(
      (bt) =>
        (bt.mode || 'bus') === mode &&
        isInfraOperational(bt) &&
        !bt.incomplete &&
        bt.entrance &&
        bt.exit &&
        bt.tiles.some((t) => t.x === pt.x && t.y === pt.y)
    );
  };

  const findNearbyTerminal = (pt: TileCoord): BusTerminal | undefined => {
    if ((mode !== 'bus' && mode !== 'streetcar') || (pt.tier ?? 0) !== 0) return undefined;
    const candidates = (gameState.busTerminals || []).filter(
      (bt) =>
        (bt.mode || 'bus') === mode &&
        isInfraOperational(bt) &&
        !bt.incomplete &&
        bt.entrance &&
        bt.exit &&
        bt.tiles.some((t) => Math.max(Math.abs(t.x - pt.x), Math.abs(t.y - pt.y)) <= 2)
    );
    if (candidates.length === 0) return undefined;
    candidates.sort((a, b) => {
      const da = Math.abs((a.entrance?.x ?? 0) - pt.x) + Math.abs((a.entrance?.y ?? 0) - pt.y);
      const db = Math.abs((b.entrance?.x ?? 0) - pt.x) + Math.abs((b.entrance?.y ?? 0) - pt.y);
      return da - db;
    });
    return candidates[0];
  };

  const startTerm = findOccupyingTerminal(start);
  const endTerm = findOccupyingTerminal(end);
  const nearbyEndTerm = !endTerm ? findNearbyTerminal(end) : undefined;

  const hasLoopAtStart = hasTrackLoopAtPt(start) || Boolean(startTerm);
  const hasLoopAtEnd = hasTrackLoopAtPt(end);
  const canRailReverseAtEnd =
    mode !== 'bus' &&
    mode !== 'streetcar' &&
    (hasTailTrackNearTerminal(gameState, end, mode) ||
      getStationsCoveringTile(gameState, end.x, end.y, end.tier, true).length > 0 ||
      (trackMap.get(`${end.x},${end.y}`) || []).some(
        (e) => e.tier === (end.tier ?? 0) && e.hasCrossover
      ));

  let outboundSliceEndIdx = previewPath.length - 1;
  const closingPath: TileCoord[] = [end];
  let currPt: TileCoord = end;
  let currHeading: { dx: number; dy: number } | undefined;
  let allowDirectReverseAtEnd = false;
  let routedTerminal: BusTerminal | undefined;

  // Step 0: If ending inside (or immediately beside) a Bus/Streetcar Terminal,
  // route cleanly into its Entrance -> bays -> Exit onto the street instead of U-turning on the road.
  if (!hasLoopAtEnd && !canRailReverseAtEnd && endTerm && endTerm.exit) {
    const ext = endTerm.exit;
    const extDir = EDGE_DELTAS[ext.edgeDir];
    const exitOutside: TileCoord = { x: ext.x + extDir.dx, y: ext.y + extDir.dy, tier: 0 };
    let outLeg = findCorridorPath(gameState, end, exitOutside, mode, endHeading, undefined, {
      preventHairpinUTurns: false,
      maxIterations: 900,
      maxCost: 30,
    });
    if (outLeg.length < 2) {
      outLeg = findCorridorPath(gameState, end, exitOutside, mode, undefined, undefined, {
        preventHairpinUTurns: false,
        maxIterations: 900,
        maxCost: 30,
      });
    }
    if (outLeg.length >= 2) {
      for (let i = 1; i < outLeg.length; i++) closingPath.push(outLeg[i]);
      currPt = closingPath[closingPath.length - 1];
      const prev = closingPath[closingPath.length - 2];
      currHeading = { dx: currPt.x - prev.x, dy: currPt.y - prev.y };
      routedTerminal = endTerm;
    }
  } else if (
    !hasLoopAtEnd &&
    !canRailReverseAtEnd &&
    nearbyEndTerm &&
    nearbyEndTerm.entrance &&
    nearbyEndTerm.exit
  ) {
    const ent = nearbyEndTerm.entrance;
    const ext = nearbyEndTerm.exit;
    const entDir = EDGE_DELTAS[ent.edgeDir];
    const extDir = EDGE_DELTAS[ext.edgeDir];
    const entCoord: TileCoord = { x: ent.x, y: ent.y, tier: 0 };
    const exitOutside: TileCoord = { x: ext.x + extDir.dx, y: ext.y + extDir.dy, tier: 0 };
    const intoEntHeading = { dx: -entDir.dx, dy: -entDir.dy };

    const legIn = findCorridorPath(gameState, end, entCoord, mode, endHeading, undefined, {
      preventHairpinUTurns: true,
      requiredEndHeading: intoEntHeading,
      maxIterations: 1600,
      maxCost: 14,
    });
    if (legIn.length >= 2 && legIn.length <= 13) {
      let legOut = findCorridorPath(gameState, entCoord, exitOutside, mode, intoEntHeading, undefined, {
        preventHairpinUTurns: false,
        maxIterations: 900,
        maxCost: 30,
      });
      if (legOut.length < 2) {
        legOut = findCorridorPath(gameState, entCoord, exitOutside, mode, undefined, undefined, {
          preventHairpinUTurns: false,
          maxIterations: 900,
          maxCost: 30,
        });
      }
      if (legOut.length >= 2) {
        for (let i = 1; i < legIn.length; i++) closingPath.push(legIn[i]);
        for (let i = 1; i < legOut.length; i++) closingPath.push(legOut[i]);
        currPt = closingPath[closingPath.length - 1];
        const prev = closingPath[closingPath.length - 2];
        currHeading = { dx: currPt.x - prev.x, dy: currPt.y - prev.y };
        routedTerminal = nearbyEndTerm;
      }
    }
  }

  // Step 1: Partial-turnback scan near the last waypoint (when ending on a live road without a turnaround)
  let foundPartialRejoin = false;
  if (!routedTerminal && !hasLoopAtEnd && !canRailReverseAtEnd && previewPath.length >= 6) {
    const minScanIdx = Math.max(1, previewPath.length - 28);
    for (let idx = previewPath.length - 4; idx >= minScanIdx; idx--) {
      const cand = previewPath[idx];
      const manhattan = Math.abs(end.x - cand.x) + Math.abs(end.y - cand.y);
      const pathSteps = previewPath.length - 1 - idx;
      if (manhattan > 12 || pathSteps - manhattan < 4) continue;

      const candNext = previewPath[idx + 1];
      const outDx = candNext.x - cand.x;
      const outDy = candNext.y - cand.y;
      if (Math.abs(outDx) + Math.abs(outDy) !== 1) continue;

      if (mode === 'bus') {
        const cTier = gameState.roadTierArr[idxOf(cand.x, cand.y)];
        if (cTier === 6 || isSurfaceIntersectionTile(gameState, cand.x, cand.y)) continue;
      }

      const proj = projectMirroredCorridorTile(gameState, cand, outDx, outDy, mode, trackMap);
      if (!proj) continue;
      const rejoinTile = proj.coord;
      const retHeading = { dx: -outDx, dy: -outDy };

      let rejoinLeg = findCorridorPath(gameState, end, rejoinTile, mode, endHeading, undefined, {
        preventHairpinUTurns: true,
        requiredEndHeading: retHeading,
        maxIterations: 900,
        maxCost: manhattan + 11,
      });
      let cutIdx = idx;

      if ((rejoinLeg.length < 2 || rejoinLeg.length > manhattan + 8) && idx >= 2) {
        const prevCand = previewPath[idx - 1];
        const prevDx = cand.x - prevCand.x;
        const prevDy = cand.y - prevCand.y;
        if (prevDx === outDx && prevDy === outDy) {
          const prevProj = projectMirroredCorridorTile(
            gameState,
            prevCand,
            prevDx,
            prevDy,
            mode,
            trackMap
          );
          if (prevProj) {
            const sideLeg = findCorridorPath(
              gameState,
              end,
              prevProj.coord,
              mode,
              endHeading,
              undefined,
              {
                preventHairpinUTurns: true,
                requiredEndHeading: retHeading,
                maxIterations: 900,
                maxCost: manhattan + 12,
              }
            );
            if (sideLeg.length >= 2 && sideLeg.length <= manhattan + 9) {
              rejoinLeg = sideLeg;
              cutIdx = idx - 1;
            }
          }
        }
      }

      if (rejoinLeg.length >= 2 && rejoinLeg.length <= manhattan + 9) {
        for (let i = 1; i < rejoinLeg.length; i++) closingPath.push(rejoinLeg[i]);
        currPt = closingPath[closingPath.length - 1];
        const prev = closingPath[closingPath.length - 2];
        currHeading = { dx: currPt.x - prev.x, dy: currPt.y - prev.y };
        outboundSliceEndIdx = cutIdx;
        foundPartialRejoin = true;
        break;
      }
    }
  }

  // Skip trailing outbound tiles that are already inside the terminus terminal before mirroring return corridor
  let mirrorStartIdx = outboundSliceEndIdx;
  if (routedTerminal) {
    while (
      mirrorStartIdx >= 1 &&
      routedTerminal.tiles.some(
        (t) => t.x === previewPath[mirrorStartIdx].x && t.y === previewPath[mirrorStartIdx].y
      )
    ) {
      mirrorStartIdx--;
    }
  }

  // Build exact tile-by-tile mirrored corridor from mirrorStartIdx back to Waypoint #1
  const buildMirroredTargets = (endIdx: number): TileCoord[] => {
    const out: TileCoord[] = [];
    let lastTermId: string | undefined;
    for (let i = endIdx; i >= 1; i--) {
      const pt = previewPath[i];
      let outDx = 0;
      let outDy = 0;
      if (i < previewPath.length - 1) {
        outDx = previewPath[i + 1].x - pt.x;
        outDy = previewPath[i + 1].y - pt.y;
      }
      if (Math.abs(outDx) + Math.abs(outDy) !== 1 && i > 0) {
        outDx = pt.x - previewPath[i - 1].x;
        outDy = pt.y - previewPath[i - 1].y;
      }

      const proj = projectMirroredCorridorTile(gameState, pt, outDx, outDy, mode, trackMap);
      if (!proj) {
        lastTermId = undefined;
        continue;
      }
      if (proj.termId && proj.termId === lastTermId) continue;
      lastTermId = proj.termId;

      const prev = out[out.length - 1];
      if (
        !prev ||
        prev.x !== proj.coord.x ||
        prev.y !== proj.coord.y ||
        (prev.tier ?? 0) !== (proj.coord.tier ?? 0)
      ) {
        out.push(proj.coord);
      }
    }
    return out;
  };

  const mirroredTargets = buildMirroredTargets(mirrorStartIdx);

  let firstCorridorHeading: { dx: number; dy: number } | undefined;
  if (mirroredTargets.length >= 2) {
    const dx0 = mirroredTargets[1].x - mirroredTargets[0].x;
    const dy0 = mirroredTargets[1].y - mirroredTargets[0].y;
    if (Math.abs(dx0) + Math.abs(dy0) === 1) {
      firstCorridorHeading = { dx: dx0, dy: dy0 };
    }
  }

  const endRoadTier = gameState.roadTierArr[idxOf(end.x, end.y)];
  const avoidImmediateEndFlip = new Set<string>();

  // Step 2: Legal turnaround at the end if no terminal turnaround or partial turnback was used
  if (!routedTerminal && !foundPartialRejoin) {
    if (hasLoopAtEnd || canRailReverseAtEnd) {
      currHeading = undefined;
      allowDirectReverseAtEnd = true;
    } else if (mode === 'bus' && isDividedTwoTileRoadTier(endRoadTier)) {
      const endTwin = getArterialTwinTile(gameState, end.x, end.y, endHeading.dx, endHeading.dy);
      if (endTwin) avoidImmediateEndFlip.add(`${endTwin.x},${endTwin.y}`);
      const prevTwin = getArterialTwinTile(
        gameState,
        prevEnd.x,
        prevEnd.y,
        endHeading.dx,
        endHeading.dy
      );
      if (prevTwin) avoidImmediateEndFlip.add(`${prevTwin.x},${prevTwin.y}`);

      let turned = false;
      if (endTwin && !isSurfaceIntersectionTile(gameState, end.x, end.y)) {
        const pTurnLeg = findCorridorPath(
          gameState,
          end,
          { x: endTwin.x, y: endTwin.y, tier: 0 },
          mode,
          endHeading,
          avoidImmediateEndFlip,
          {
            preventHairpinUTurns: true,
            requiredEndHeading: { dx: -endHeading.dx, dy: -endHeading.dy },
            maxIterations: 7500,
            maxCost: 105,
          }
        );
        if (pTurnLeg.length >= 2 && pTurnLeg.length <= 92) {
          for (let i = 1; i < pTurnLeg.length; i++) closingPath.push(pTurnLeg[i]);
          currPt = closingPath[closingPath.length - 1];
          const prev = closingPath[closingPath.length - 2];
          currHeading = { dx: currPt.x - prev.x, dy: currPt.y - prev.y };
          turned = true;
        }
      }
      if (!turned) {
        currHeading = endHeading;
      }
    } else if (mode === 'bus' && (endRoadTier === 1 || endRoadTier === 2)) {
      const dirs: [number, number][] = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ];
      let bestBlockTurn: TileCoord[] | null = null;
      for (const [dx, dy] of dirs) {
        if (dx === -endHeading.dx && dy === -endHeading.dy) continue;
        const nb = { x: end.x + dx, y: end.y + dy, tier: 0 };
        if (!inBounds(nb.x, nb.y)) continue;
        if (!canDirectStepBus(gameState, end, nb, endHeading)) continue;
        const leg = findCorridorPath(gameState, nb, end, mode, { dx, dy }, undefined, {
          preventHairpinUTurns: true,
          requiredEndHeading: { dx: -endHeading.dx, dy: -endHeading.dy },
          maxIterations: 8500,
          maxCost: 112,
        });
        if (leg.length >= 2 && leg.length <= 96) {
          if (!bestBlockTurn || leg.length < bestBlockTurn.length) {
            bestBlockTurn = leg;
          }
        }
      }
      if (bestBlockTurn) {
        for (const p of bestBlockTurn) closingPath.push(p);
        currPt = end;
        currHeading = { dx: -endHeading.dx, dy: -endHeading.dy };
      } else if (mirroredTargets.length >= 3) {
        let spurTurned = false;
        const rejoinIdx = Math.min(2, mirroredTargets.length - 1);
        const rejoinTgt = mirroredTargets[rejoinIdx];
        for (const [dx, dy] of dirs) {
          if (dx === -endHeading.dx && dy === -endHeading.dy) continue;
          const nb = { x: end.x + dx, y: end.y + dy, tier: 0 };
          if (!inBounds(nb.x, nb.y)) continue;
          if (!canDirectStepBus(gameState, end, nb, endHeading)) continue;
          const leg = findCorridorPath(gameState, nb, rejoinTgt, mode, { dx, dy }, undefined, {
            preventHairpinUTurns: true,
            requiredEndHeading: firstCorridorHeading,
            maxIterations: 8500,
            maxCost: 112,
          });
          if (leg.length >= 2 && leg.length <= 96) {
            for (const p of leg) closingPath.push(p);
            currPt = closingPath[closingPath.length - 1];
            const prev = closingPath[closingPath.length - 2];
            currHeading = { dx: currPt.x - prev.x, dy: currPt.y - prev.y };
            spurTurned = true;
            break;
          }
        }
        if (!spurTurned) {
          allowDirectReverseAtEnd = true;
          currHeading = undefined;
        }
      } else {
        allowDirectReverseAtEnd = true;
        currHeading = undefined;
      }
    } else {
      currHeading = endHeading;
    }
  }

  // Step 3: Follow mirroredTargets cleanly
  let alignedFirstEntry = foundPartialRejoin || allowDirectReverseAtEnd;
  for (let tIdx = 0; tIdx < mirroredTargets.length; tIdx++) {
    const tgt = mirroredTargets[tIdx];
    if (
      tgt.x === currPt.x &&
      tgt.y === currPt.y &&
      (tgt.tier ?? 0) === (currPt.tier ?? 0)
    ) {
      continue;
    }

    if (mode === 'bus' && canDirectStepBus(gameState, currPt, tgt, currHeading)) {
      const dx = tgt.x - currPt.x;
      const dy = tgt.y - currPt.y;
      closingPath.push(tgt);
      currPt = tgt;
      currHeading = { dx, dy };
      alignedFirstEntry = true;
      continue;
    }

    const useAvoidFlip =
      tIdx === 0 &&
      avoidImmediateEndFlip.size > 0 &&
      !avoidImmediateEndFlip.has(`${tgt.x},${tgt.y}`)
        ? avoidImmediateEndFlip
        : undefined;

    let seg: TileCoord[] = [];
    if (!alignedFirstEntry && firstCorridorHeading) {
      seg = findCorridorPath(gameState, currPt, tgt, mode, currHeading, useAvoidFlip, {
        preventHairpinUTurns: true,
        requiredEndHeading: firstCorridorHeading,
      });
      if (seg.length < 2 && useAvoidFlip) {
        seg = findCorridorPath(gameState, currPt, tgt, mode, currHeading, undefined, {
          preventHairpinUTurns: true,
          requiredEndHeading: firstCorridorHeading,
        });
      }
    }

    if (seg.length < 2) {
      seg = findCorridorPath(gameState, currPt, tgt, mode, currHeading, useAvoidFlip, {
        preventHairpinUTurns: !(tIdx === 0 && allowDirectReverseAtEnd),
      });
      if (seg.length < 2 && useAvoidFlip) {
        seg = findCorridorPath(gameState, currPt, tgt, mode, currHeading, undefined, {
          preventHairpinUTurns: true,
        });
      }
    }

    const manhattan = Math.abs(tgt.x - currPt.x) + Math.abs(tgt.y - currPt.y);
    if (
      (seg.length < 2 || seg.length > manhattan + 14) &&
      tIdx + 1 < mirroredTargets.length
    ) {
      let skipped = false;
      for (let look = 1; look <= 3 && tIdx + look < mirroredTargets.length; look++) {
        const nextTgt = mirroredTargets[tIdx + look];
        const nextMan = Math.abs(nextTgt.x - currPt.x) + Math.abs(nextTgt.y - currPt.y);
        const altSeg = findCorridorPath(gameState, currPt, nextTgt, mode, currHeading, undefined, {
          preventHairpinUTurns: !(tIdx === 0 && allowDirectReverseAtEnd),
        });
        if (
          altSeg.length >= 2 &&
          altSeg.length <= nextMan + 8 &&
          (seg.length < 2 || altSeg.length + 2 < seg.length)
        ) {
          seg = altSeg;
          tIdx += look;
          skipped = true;
          break;
        }
      }
      if (!skipped && seg.length < 2) continue;
    }

    if (seg.length >= 2) {
      for (let i = 1; i < seg.length; i++) closingPath.push(seg[i]);
      currPt = closingPath[closingPath.length - 1];
      const pPrev = closingPath[closingPath.length - 2];
      currHeading = { dx: currPt.x - pPrev.x, dy: currPt.y - pPrev.y };
      alignedFirstEntry = true;
    }
  }

  // Step 4: Re-enter Waypoint #1 cleanly
  if (
    currPt.x === start.x &&
    currPt.y === start.y &&
    (currPt.tier ?? 0) === (start.tier ?? 0)
  ) {
    return closingPath;
  }

  const startRoadTier = gameState.roadTierArr[idxOf(start.x, start.y)];
  const startOnDividedRoad =
    (isDividedTwoTileRoadTier(startRoadTier) || startRoadTier === 5) && (start.tier ?? 0) === 0;

  if (mode === 'bus' && !startOnDividedRoad && canDirectStepBus(gameState, currPt, start, currHeading)) {
    closingPath.push(start);
    return closingPath;
  }

  const avoidOriginTail = new Set<string>();
  const tailKeep = Math.min(4, Math.max(2, previewPath.length - 2));
  for (let i = 2; i < tailKeep; i++) {
    avoidOriginTail.add(`${previewPath[i].x},${previewPath[i].y}`);
  }

  const needAlignedArrival =
    (mode === 'bus' || mode === 'streetcar') &&
    hasStartHeading &&
    !hasLoopAtStart &&
    startOnDividedRoad;

  let finalSeg: TileCoord[] = [];
  if (needAlignedArrival) {
    finalSeg = findCorridorPath(gameState, currPt, start, mode, currHeading, avoidOriginTail, {
      preventHairpinUTurns: true,
      requiredEndHeading: startOutHeading,
    });
    if (finalSeg.length < 2) {
      finalSeg = findCorridorPath(gameState, currPt, start, mode, currHeading, undefined, {
        preventHairpinUTurns: true,
        requiredEndHeading: startOutHeading,
      });
    }
  }
  if (finalSeg.length < 2) {
    finalSeg = findCorridorPath(gameState, currPt, start, mode, currHeading, undefined, {
      preventHairpinUTurns: !(mirroredTargets.length === 0 && allowDirectReverseAtEnd),
    });
  }
  if (finalSeg.length < 2) {
    return autoCloseRouteLoop(gameState, previewPath, mode);
  }

  for (let i = 1; i < finalSeg.length; i++) closingPath.push(finalSeg[i]);
  return closingPath;
}
