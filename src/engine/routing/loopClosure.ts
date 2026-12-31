import {
  GameState,
  TileCoord,
  TransitMode,
  isInfraOperational,
} from '../../types/game';
import { inBounds } from '../cityGenerator';
import { isTrackCompatibleWithMode } from '../railConnectivity';
import { getStationsCoveringTile } from '../stations';
import { findCorridorPath } from './corridorAStar';

/**
 * Helper: find if a track tile or contiguous tail-track stub (up to 3 tiles past terminal)
 * provides a tail track / crossover at matching elevation tier.
 */
export function hasTailTrackNearTerminal(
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

  const needAlignedArrival =
    (mode === 'bus' || mode === 'streetcar') && hasStartHeading && !hasLoopAtStart;

  // Prefer the most direct valid return path (avoiding unnecessary detours around blocks)
  if (needAlignedArrival) {
    const directAligned = findCorridorPath(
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
    if (directAligned.length >= 2) return directAligned;
  }

  const noHairpinDirect = findCorridorPath(
    gameState,
    end,
    start,
    mode,
    initHeading,
    undefined,
    { preventHairpinUTurns: true }
  );
  if (noHairpinDirect.length >= 2) return noHairpinDirect;

  return findCorridorPath(gameState, end, start, mode, initHeading, undefined, {
    preventHairpinUTurns: false,
  });
}
