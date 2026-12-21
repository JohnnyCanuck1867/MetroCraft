import {
  BusTerminal,
  GameState,
  TileCoord,
  TransitMode,
  isInfraOperational,
  isSurfaceRoadTier,
} from '../../types/game';
import { idxOf, inBounds } from '../cityGenerator';
import {
  isRailSystemCompatibleWithMode,
  isTrackCompatibleWithMode,
} from '../railConnectivity';
import { EDGE_DELTAS } from '../terminals';
import {
  getArterialCarriagewayDirs,
  getHighwayCarriagewayDirs,
} from './roadLanesAndStreetcar';

export interface PathNode {
  x: number;
  y: number;
  prevDx: number;
  prevDy: number;
  preTurnDx: number;
  preTurnDy: number;
  straightRun: number;
  onHighway: boolean;
  tier: number;
  crossedMedianDir?: { dx: number; dy: number };
  g: number;
  f: number;
  parent: PathNode | null;
}

export interface RailCellEntry {
  id?: string;
  tier: number;
  speed: number;
  isPortal?: boolean;
  portalOtherX?: number;
  portalOtherY?: number;
  portalOtherTier?: number;
  platId?: string;
  platOri?: 'H' | 'V';
  isPlatEnd?: boolean;
  isLoop?: boolean;
  loopId?: string;
  hasCrossover?: boolean;
}

export function buildRailTrackMap(
  gameState: GameState,
  mode: TransitMode,
  options?: { gradeSeparatedOnly?: boolean }
): Map<string, RailCellEntry[]> {
  const trackMap = new Map<string, RailCellEntry[]>();
  if (mode === 'bus') return trackMap;
  const gradeSeparatedOnly = Boolean(options?.gradeSeparatedOnly);

  for (const tr of gameState.tracks) {
    if (!isInfraOperational(tr)) continue;
    if (!isTrackCompatibleWithMode(tr, mode)) continue;
    if (gradeSeparatedOnly) {
      if (tr.id === 'track_sc_mixed') continue;
      if (tr.tier === 0 && inBounds(tr.x, tr.y) && gameState.roadTierArr[idxOf(tr.x, tr.y)] > 0) {
        continue;
      }
    }
    const k = `${tr.x},${tr.y}`;
    if (!trackMap.has(k)) trackMap.set(k, []);
    trackMap.get(k)!.push({
      id: tr.id,
      tier: tr.tier,
      speed: tr.speed,
      hasCrossover: Boolean(tr.hasCrossover || tr.isTailTrack),
    });
  }

  for (const p of gameState.portals) {
    if (!isInfraOperational(p)) continue;
    const k1 = `${p.x},${p.y}`;
    if (!trackMap.has(k1)) trackMap.set(k1, []);
    trackMap.get(k1)!.push({
      tier: p.fromTier,
      speed: 55,
      isPortal: true,
      portalOtherX: p.x2,
      portalOtherY: p.y2,
      portalOtherTier: p.toTier,
    });

    const k2 = `${p.x2},${p.y2}`;
    if (!trackMap.has(k2)) trackMap.set(k2, []);
    trackMap.get(k2)!.push({
      tier: p.toTier,
      speed: 55,
      isPortal: true,
      portalOtherX: p.x,
      portalOtherY: p.y,
      portalOtherTier: p.fromTier,
    });
  }

  for (const st of gameState.stations) {
    if (!isInfraOperational(st)) continue;
    if (st.aboveGroundPlatforms !== undefined) {
      for (const ag of st.aboveGroundPlatforms) {
        if (!isInfraOperational(ag)) continue;
        if (!isRailSystemCompatibleWithMode(ag.railSystem, mode, st.mode, st.isUnion)) continue;
        const k = `${st.x},${st.y}`;
        if (!trackMap.has(k)) trackMap.set(k, []);
        trackMap.get(k)!.push({ tier: ag.tier, speed: 55 });
      }
    } else {
      for (const t of st.tiers) {
        if (
          t >= 0 &&
          isRailSystemCompatibleWithMode(undefined, mode, st.mode, st.isUnion)
        ) {
          const k = `${st.x},${st.y}`;
          if (!trackMap.has(k)) trackMap.set(k, []);
          trackMap.get(k)!.push({ tier: t, speed: 55 });
        }
      }
    }

    for (const t of st.tiers) {
      if (
        t < 0 &&
        !(st.platforms || []).some((p) => p.tier === t && isInfraOperational(p)) &&
        isRailSystemCompatibleWithMode(undefined, mode, st.mode, st.isUnion)
      ) {
        const k = `${st.x},${st.y}`;
        if (!trackMap.has(k)) trackMap.set(k, []);
        trackMap.get(k)!.push({ tier: t, speed: 55 });
      }
    }

    for (const p of st.platforms || []) {
      if (!isInfraOperational(p)) continue;
      if (!isRailSystemCompatibleWithMode(p.railSystem, mode, st.mode, st.isUnion)) continue;
      p.tiles.forEach((pt, idx) => {
        const k = `${pt.x},${pt.y}`;
        if (!trackMap.has(k)) trackMap.set(k, []);
        trackMap.get(k)!.push({
          tier: p.tier,
          speed: 55,
          platId: p.id,
          platOri: p.orientation,
          isPlatEnd: idx === 0 || idx === p.tiles.length - 1,
        });
      });
    }
  }

  if (mode === 'streetcar' && !gradeSeparatedOnly) {
    for (const bt of gameState.busTerminals || []) {
      if (bt.mode !== 'streetcar' || !isInfraOperational(bt) || bt.incomplete) continue;
      const termSpd = bt.speedLimitKmh ?? gameState.busTerminalSpeedLimit ?? 15;
      for (const pt of bt.tiles) {
        const k = `${pt.x},${pt.y}`;
        if (!trackMap.has(k)) trackMap.set(k, []);
        trackMap.get(k)!.push({ tier: 0, speed: termSpd });
      }
    }
  }

  if (mode === 'streetcar' || mode === 'lrt') {
    for (const lp of gameState.loops || []) {
      if (!isInfraOperational(lp)) continue;
      const lpTier = lp.tier ?? 0;
      const lpTiles = lp.tiles && lp.tiles.length > 0 ? lp.tiles : [{ x: lp.x, y: lp.y }];
      // Restrict 1x1 tight loops to Streetcars; LRT requires 1x2 loops
      if (mode === 'lrt' && lp.shape !== '1x2' && lpTiles.length < 2) continue;
      const loopKeyId = `${lp.x},${lp.y}:${lpTier}`;
      for (const pt of lpTiles) {
        const k = `${pt.x},${pt.y}`;
        if (!trackMap.has(k)) trackMap.set(k, []);
        trackMap.get(k)!.push({
          tier: lpTier,
          speed: 25,
          isLoop: true,
          loopId: loopKeyId,
        });
      }
    }
  }

  return trackMap;
}

/**
 * Resolve valid rail depth tier(s) on a clicked map tile for a rail transit mode.
 */
export function getAvailableRailTiersAtTile(
  gameState: GameState,
  tx: number,
  ty: number,
  mode: TransitMode,
  gradeSeparatedOnly = false
): number[] {
  if (mode === 'bus') return [0];
  const trackMap = buildRailTrackMap(gameState, mode, { gradeSeparatedOnly });
  const entries = trackMap.get(`${tx},${ty}`) || [];
  const tiers = Array.from(new Set(entries.map((e) => e.tier)));
  tiers.sort((a, b) => b - a);
  return tiers;
}

export function buildBlockedFencePairs(
  gameState: GameState,
  mode: TransitMode
): Set<string> | undefined {
  if (mode !== 'bus' || !gameState.airportFenceEdges || gameState.airportFenceEdges.length === 0) {
    return undefined;
  }
  const blockedFencePairs = new Set<string>();
  for (const fe of gameState.airportFenceEdges) {
    if (fe.axis === 'H') {
      const x = fe.x1;
      const yTop = fe.y1 - 1;
      const yBot = fe.y1;
      blockedFencePairs.add(`${x},${yTop}|${x},${yBot}`);
      blockedFencePairs.add(`${x},${yBot}|${x},${yTop}`);
    } else {
      const y = fe.y1;
      const xLeft = fe.x1 - 1;
      const xRight = fe.x1;
      blockedFencePairs.add(`${xLeft},${y}|${xRight},${y}`);
      blockedFencePairs.add(`${xRight},${y}|${xLeft},${y}`);
    }
  }
  return blockedFencePairs;
}

export interface BusStepContext {
  gameState: GameState;
  curr: PathNode;
  currTi: number;
  currRoadTier: number;
  currGrade: number;
  currTerm: BusTerminal | undefined;
  dx: number;
  dy: number;
  nx: number;
  ny: number;
  ni: number;
  end: TileCoord;
  isTurn: boolean;
  nextPreTurnDx: number;
  nextPreTurnDy: number;
  nextStraightRun: number;
  turnSig: string;
  avoidCoords: Set<string> | undefined;
  oneWayDirs: Record<string, 'N' | 'S' | 'E' | 'W'> | undefined;
  blockedFencePairs: Set<string> | undefined;
  terminalByTileKey: Map<string, BusTerminal>;
  stationSet: Set<string>;
  loopSetByTier: Set<string>;
  visited: Map<string, number>;
  open: PathNode[];
}

export function expandBusCorridorStep(ctx: BusStepContext): void {
  const {
    gameState,
    curr,
    currTi,
    currRoadTier,
    currGrade,
    currTerm,
    dx,
    dy,
    nx,
    ny,
    ni,
    end,
    isTurn,
    nextPreTurnDx,
    nextPreTurnDy,
    nextStraightRun,
    turnSig,
    avoidCoords,
    oneWayDirs,
    blockedFencePairs,
    terminalByTileKey,
    stationSet,
    loopSetByTier,
    visited,
    open,
  } = ctx;

  if (blockedFencePairs && blockedFencePairs.has(`${curr.x},${curr.y}|${nx},${ny}`)) {
    return;
  }
  if (oneWayDirs) {
    const currOw = oneWayDirs[`${curr.x},${curr.y}`];
    if (currOw) {
      const owDx = currOw === 'E' ? 1 : currOw === 'W' ? -1 : 0;
      const owDy = currOw === 'S' ? 1 : currOw === 'N' ? -1 : 0;
      if (dx !== owDx || dy !== owDy) return;
    }
    const nextOw = oneWayDirs[`${nx},${ny}`];
    if (nextOw) {
      const owDx = nextOw === 'E' ? 1 : nextOw === 'W' ? -1 : 0;
      const owDy = nextOw === 'S' ? 1 : nextOw === 'N' ? -1 : 0;
      if (dx === -owDx && dy === -owDy) return;
    }
  }
  const nextRoadTier = gameState.roadTierArr[ni];
  const nextGrade = gameState.roadGradeArr[ni];
  const nextTerm = terminalByTileKey.get(`${nx},${ny}`);

  // Bus currently INSIDE a Bus Terminal
  if (currTerm) {
    // Moving internally inside the same Bus Terminal (orthogonal or diagonal bays)
    if (nextTerm && nextTerm.id === currTerm.id) {
      const stepCost = Math.hypot(dx, dy) * 0.9 + (isTurn ? 0.25 : 0);
      const stateKey = `${nx},${ny},${dx},${dy},0,term`;
      const ng = curr.g + stepCost;
      if ((visited.get(stateKey) ?? Infinity) <= ng) return;
      visited.set(stateKey, ng);
      open.push({
        x: nx,
        y: ny,
        prevDx: dx,
        prevDy: dy,
        preTurnDx: nextPreTurnDx,
        preTurnDy: nextPreTurnDy,
        straightRun: 3,
        onHighway: false,
        tier: 0,
        g: ng,
        f: ng + Math.hypot(end.x - nx, end.y - ny) * 1.04,
        parent: curr,
      });
      return;
    }

    // Exiting the Bus Terminal ONLY via its Exit tile across Exit edge onto a surface road (1..4)
    if (
      currTerm.exit &&
      curr.x === currTerm.exit.x &&
      curr.y === currTerm.exit.y &&
      dx === EDGE_DELTAS[currTerm.exit.edgeDir].dx &&
      dy === EDGE_DELTAS[currTerm.exit.edgeDir].dy &&
      isSurfaceRoadTier(nextRoadTier)
    ) {
      const stateKey = `${nx},${ny},${dx},${dy},0,exit`;
      const ng = curr.g + 1.0;
      if ((visited.get(stateKey) ?? Infinity) <= ng) return;
      visited.set(stateKey, ng);
      open.push({
        x: nx,
        y: ny,
        prevDx: dx,
        prevDy: dy,
        preTurnDx: 0,
        preTurnDy: 0,
        straightRun: 3,
        onHighway: false,
        tier: 0,
        g: ng,
        f: ng + Math.hypot(end.x - nx, end.y - ny) * 1.04,
        parent: curr,
      });
    }
    return;
  }

  if (nextRoadTier === 0) {
    // Entering a complete Bus Terminal ONLY from abutting street via its Entrance edge
    if (
      nextTerm &&
      nextTerm.entrance &&
      currRoadTier >= 1 &&
      isSurfaceRoadTier(currRoadTier) &&
      nx === nextTerm.entrance.x &&
      ny === nextTerm.entrance.y &&
      dx === -EDGE_DELTAS[nextTerm.entrance.edgeDir].dx &&
      dy === -EDGE_DELTAS[nextTerm.entrance.edgeDir].dy
    ) {
      const stateKey = `${nx},${ny},${dx},${dy},0,ent`;
      const ng = curr.g + 1.2;
      if ((visited.get(stateKey) ?? Infinity) <= ng) return;
      visited.set(stateKey, ng);
      open.push({
        x: nx,
        y: ny,
        prevDx: dx,
        prevDy: dy,
        preTurnDx: nextPreTurnDx,
        preTurnDy: nextPreTurnDy,
        straightRun: 3,
        onHighway: false,
        tier: 0,
        g: ng,
        f: ng + Math.hypot(end.x - nx, end.y - ny) * 1.04,
        parent: curr,
      });
      return;
    }

    const isSpecialOffRoad =
      (nx === end.x &&
        ny === end.y &&
        (stationSet.has(`${nx},${ny}`) || loopSetByTier.has(`${nx},${ny}:0`))) ||
      loopSetByTier.has(`${nx},${ny}:0`);
    if (!isSpecialOffRoad) return;

    const stateKey = `${nx},${ny},${dx},${dy},0,${turnSig}`;
    const ng = curr.g + 2.5;
    if ((visited.get(stateKey) ?? Infinity) <= ng) return;
    visited.set(stateKey, ng);
    open.push({
      x: nx,
      y: ny,
      prevDx: dx,
      prevDy: dy,
      preTurnDx: nextPreTurnDx,
      preTurnDy: nextPreTurnDy,
      straightRun: nextStraightRun,
      onHighway: false,
      tier: 0,
      g: ng,
      f: ng + Math.hypot(end.x - nx, end.y - ny) * 1.05,
      parent: curr,
    });
    return;
  }

  let nextOnHighway = curr.onHighway;
  const canCrossHereH = nextGrade === 1 && dx !== 0 && dy === 0;
  const canCrossHereV = nextGrade === 2 && dy !== 0 && dx === 0;
  const nextLane = nextRoadTier === 5 ? getHighwayCarriagewayDirs(gameState, nx, ny) : null;

  let isHwyBendStep = false;
  if (!curr.onHighway) {
    if (nextRoadTier === 5) {
      if (currRoadTier === 6) {
        if (nextGrade === 1 || nextGrade === 2) return;
        if (!nextLane || (nextLane.allowedDx === 0 && nextLane.allowedDy === 0)) return;
        if (dx !== 0 && nextLane.allowedDy === 0 && nextLane.allowedDx !== dx) return;
        if (dy !== 0 && nextLane.allowedDx === 0 && nextLane.allowedDy !== dy) return;
        nextOnHighway = true;
      } else if ((canCrossHereH || canCrossHereV) && isSurfaceRoadTier(currRoadTier)) {
        const currArt = getArterialCarriagewayDirs(gameState, curr.x, curr.y);
        if (currArt.allowedDx !== 0 && (dx !== currArt.allowedDx || dy !== 0)) return;
        if (currArt.allowedDy !== 0 && (dy !== currArt.allowedDy || dx !== 0)) return;
        const nextArt = getArterialCarriagewayDirs(gameState, nx, ny);
        if (nextArt.allowedDx !== 0 && (dx !== nextArt.allowedDx || dy !== 0)) return;
        if (nextArt.allowedDy !== 0 && (dy !== nextArt.allowedDy || dx !== 0)) return;
        nextOnHighway = false;
      } else if (currRoadTier === 5 && currGrade > 0 && nextGrade === currGrade) {
        if (curr.prevDx !== dx || curr.prevDy !== dy) return;
        const currArt = getArterialCarriagewayDirs(gameState, curr.x, curr.y);
        if (currArt.allowedDx !== 0 && (dx !== currArt.allowedDx || dy !== 0)) return;
        if (currArt.allowedDy !== 0 && (dy !== currArt.allowedDy || dx !== 0)) return;
        const nextArt = getArterialCarriagewayDirs(gameState, nx, ny);
        if (nextArt.allowedDx !== 0 && (dx !== nextArt.allowedDx || dy !== 0)) return;
        if (nextArt.allowedDy !== 0 && (dy !== nextArt.allowedDy || dx !== 0)) return;
        nextOnHighway = false;
      } else {
        return;
      }
    } else if (currRoadTier === 5 && currGrade > 0) {
      if (nextRoadTier === 6 || curr.prevDx !== dx || curr.prevDy !== dy) return;
      const currArt = getArterialCarriagewayDirs(gameState, curr.x, curr.y);
      if (currArt.allowedDx !== 0 && (dx !== currArt.allowedDx || dy !== 0)) return;
      if (currArt.allowedDy !== 0 && (dy !== currArt.allowedDy || dx !== 0)) return;
      const nextArt = getArterialCarriagewayDirs(gameState, nx, ny);
      if (nextArt.allowedDx !== 0 && (dx !== nextArt.allowedDx || dy !== 0)) return;
      if (nextArt.allowedDy !== 0 && (dy !== nextArt.allowedDy || dx !== 0)) return;
      nextOnHighway = false;
    } else {
      // Blanket RHT enforcement on 2-tile divided arterials (tiers 3 & 4)
      const currArt = getArterialCarriagewayDirs(gameState, curr.x, curr.y);
      if (currArt.allowedDx !== 0 && (dx !== currArt.allowedDx || dy !== 0)) return;
      if (currArt.allowedDy !== 0 && (dy !== currArt.allowedDy || dx !== 0)) return;

      const nextArt = getArterialCarriagewayDirs(gameState, nx, ny);
      if (nextArt.allowedDx !== 0 && (dx !== nextArt.allowedDx || dy !== 0)) return;
      if (nextArt.allowedDy !== 0 && (dy !== nextArt.allowedDy || dx !== 0)) return;

      nextOnHighway = false;
    }
  } else {
    if (nextRoadTier === 5) {
      if (!nextLane || (nextLane.allowedDx === 0 && nextLane.allowedDy === 0)) return;
      const currAxis = gameState.roadAxisArr[currTi];
      const nextAxis = gameState.roadAxisArr[ni];
      const currDiag = currAxis === 'NW' || currAxis === 'NE';
      const nextDiag = nextAxis === 'NW' || nextAxis === 'NE';
      isHwyBendStep = currDiag || nextDiag;
      if (currRoadTier === 5 && (curr.prevDx !== 0 || curr.prevDy !== 0)) {
        const currLane = getHighwayCarriagewayDirs(gameState, curr.x, curr.y);
        if (currLane.allowedDx === 0 && currLane.allowedDy === 0) return;
        const enteringFromRamp =
          curr.parent && gameState.roadTierArr[idxOf(curr.parent.x, curr.parent.y)] === 6;
        if (!enteringFromRamp) {
          if (currDiag && nextDiag) {
            if (
              dx !== currLane.allowedDx ||
              dy !== currLane.allowedDy ||
              dx !== nextLane.allowedDx ||
              dy !== nextLane.allowedDy
            ) {
              return;
            }
          } else if (currDiag !== nextDiag) {
            const shareDx =
              currLane.allowedDx !== 0 && nextLane.allowedDx === currLane.allowedDx;
            const shareDy =
              currLane.allowedDy !== 0 && nextLane.allowedDy === currLane.allowedDy;
            if (!shareDx && !shareDy) return;
            if (
              dx !== 0 &&
              ((currLane.allowedDx !== 0 && currLane.allowedDx !== dx) ||
                (nextLane.allowedDx !== 0 && nextLane.allowedDx !== dx) ||
                (currLane.allowedDx !== dx && nextLane.allowedDx !== dx))
            ) {
              return;
            }
            if (
              dy !== 0 &&
              ((currLane.allowedDy !== 0 && currLane.allowedDy !== dy) ||
                (nextLane.allowedDy !== 0 && nextLane.allowedDy !== dy) ||
                (currLane.allowedDy !== dy && nextLane.allowedDy !== dy))
            ) {
              return;
            }
          } else {
            const prevAxis = curr.parent
              ? gameState.roadAxisArr[idxOf(curr.parent.x, curr.parent.y)]
              : '';
            const arrivedFromDiag = prevAxis === 'NW' || prevAxis === 'NE';
            if (dx !== 0 && nextLane.allowedDx !== dx) return;
            if (dy !== 0 && nextLane.allowedDy !== dy) return;
            if (arrivedFromDiag) {
              if (currLane.allowedDx !== 0 && dx !== currLane.allowedDx) return;
              if (currLane.allowedDy !== 0 && dy !== currLane.allowedDy) return;
            } else if (dx !== curr.prevDx || dy !== curr.prevDy) {
              return;
            }
          }
        } else {
          if (dx !== 0 && nextLane.allowedDx !== dx) return;
          if (dy !== 0 && nextLane.allowedDy !== dy) return;
          if (dx !== 0 && currLane.allowedDx !== dx) return;
          if (dy !== 0 && currLane.allowedDy !== dy) return;
        }
      } else {
        if (dx !== 0 && nextLane.allowedDx !== dx) return;
        if (dy !== 0 && nextLane.allowedDy !== dy) return;
      }
      nextOnHighway = true;
    } else if (nextRoadTier === 6) {
      if (Math.abs(dx) + Math.abs(dy) !== 1) return;
      const currLane = getHighwayCarriagewayDirs(gameState, curr.x, curr.y);
      if (currLane.allowedDx !== 0 && dy === 0) return;
      if (currLane.allowedDy !== 0 && dx === 0) return;
      nextOnHighway = false;
    } else {
      return;
    }
  }

  const overlapPenalty = avoidCoords?.has(`${nx},${ny}`) ? 4.5 : 0;
  const stepCost =
    Math.hypot(dx, dy) + (isTurn ? (isHwyBendStep ? 0.15 : 1.85) : 0) + overlapPenalty;
  const stateKey = `${nx},${ny},${dx},${dy},${nextOnHighway ? 1 : 0},${turnSig}`;
  const ng = curr.g + stepCost;
  if ((visited.get(stateKey) ?? Infinity) <= ng) return;
  visited.set(stateKey, ng);
  open.push({
    x: nx,
    y: ny,
    prevDx: dx,
    prevDy: dy,
    preTurnDx: nextPreTurnDx,
    preTurnDy: nextPreTurnDy,
    straightRun: nextStraightRun,
    onHighway: nextOnHighway,
    tier: 0,
    g: ng,
    f: ng + Math.hypot(end.x - nx, end.y - ny) * 1.04,
    parent: curr,
  });
}
