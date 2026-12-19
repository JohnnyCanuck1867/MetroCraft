import {
  BusTerminal,
  GameState,
  TileCoord,
  TransitMode,
  isInfraOperational,
  isStreetcarForbiddenRoadTier,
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
  getArterialTwinTile,
  getConcessionCrossStreetAxes,
  getOverpassCrossingRoadTier,
  getHighwayCarriagewayDirs,
  isOverpassSurfaceTraversal,
} from './roadLanesAndStreetcar';

interface PathNode {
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

export interface CorridorPathOptions {
  preventHairpinUTurns?: boolean;
  requiredEndHeading?: { dx: number; dy: number };
  maxIterations?: number;
  maxCost?: number;
  gradeSeparatedOnly?: boolean;
}

function runCorridorAStar(
  gameState: GameState,
  start: TileCoord,
  end: TileCoord,
  mode: TransitMode,
  initialHeading: { dx: number; dy: number } | undefined,
  avoidCoords: Set<string> | undefined,
  preventHairpin: boolean,
  requiredEndHeading: { dx: number; dy: number } | undefined,
  maxIterations = 24000,
  maxCost = Infinity,
  gradeSeparatedOnly = false
): TileCoord[] {
  const startTier = start.tier;
  const endTier = end.tier;

  const loopSetByTier = new Set<string>();
  for (const l of gameState.loops) {
    if (!isInfraOperational(l)) continue;
    const lt = l.tier ?? 0;
    const lTiles = l.tiles && l.tiles.length > 0 ? l.tiles : [{ x: l.x, y: l.y }];
    if (mode === 'lrt' && l.shape !== '1x2' && lTiles.length < 2) continue;
    for (const pt of lTiles) {
      loopSetByTier.add(`${pt.x},${pt.y}:${lt}`);
    }
  }
  const terminalByTileKey = new Map<string, BusTerminal>();
  if (mode === 'bus' || (mode === 'streetcar' && !gradeSeparatedOnly)) {
    for (const term of gameState.busTerminals || []) {
      const termMode = term.mode || 'bus';
      if (termMode !== mode) continue;
      if (!isInfraOperational(term) || term.incomplete || !term.entrance || !term.exit) continue;
      for (const t of term.tiles) {
        terminalByTileKey.set(`${t.x},${t.y}`, term);
      }
    }
  }

  const stationSet = new Set<string>();
  for (const s of gameState.stations) {
    if (!isInfraOperational(s)) continue;
    if (mode === 'bus') {
      stationSet.add(`${s.x},${s.y}`);
      for (const p of s.platforms || []) {
        if (!isInfraOperational(p)) continue;
        for (const t of p.tiles) stationSet.add(`${t.x},${t.y}`);
      }
      continue;
    }
    const agMatch = (s.aboveGroundPlatforms || []).some(
      (ag) =>
        isInfraOperational(ag) &&
        isRailSystemCompatibleWithMode(ag.railSystem, mode, s.mode, s.isUnion)
    );
    const legacySurfaceMatch =
      s.aboveGroundPlatforms === undefined &&
      s.tiers.some((t) => t >= 0) &&
      isRailSystemCompatibleWithMode(undefined, mode, s.mode, s.isUnion);
    if (agMatch || legacySurfaceMatch) {
      stationSet.add(`${s.x},${s.y}`);
    }
    for (const p of s.platforms || []) {
      if (!isInfraOperational(p)) continue;
      if (!isRailSystemCompatibleWithMode(p.railSystem, mode, s.mode, s.isUnion)) continue;
      for (const t of p.tiles) stationSet.add(`${t.x},${t.y}`);
    }
  }

  const trackMap = buildRailTrackMap(gameState, mode, { gradeSeparatedOnly });

  // Strict Rail Validation: endpoints must be rail-coded at matching compatible tier
  if (mode !== 'bus') {
    const startEntries = trackMap.get(`${start.x},${start.y}`) || [];
    const endEntries = trackMap.get(`${end.x},${end.y}`) || [];
    const validStart =
      startTier !== undefined
        ? startEntries.some((e) => e.tier === startTier)
        : startEntries.length > 0;
    const validEnd =
      endTier !== undefined
        ? endEntries.some((e) => e.tier === endTier)
        : endEntries.length > 0;
    if (!validStart || !validEnd) return [];
  }

  const startTi = idxOf(start.x, start.y);
  const startRoadTier = gameState.roadTierArr[startTi];
  const startOnHighway =
    mode === 'bus' &&
    startRoadTier === 5 &&
    (gameState.roadGradeArr[startTi] === 0 || gameState.roadGradeArr[startTi] === 3);

  const open: PathNode[] = [];
  if (mode !== 'bus') {
    const tList = trackMap.get(`${start.x},${start.y}`) || [];
    const seenTiers = new Set<number>();
    for (const t of tList) {
      if (startTier !== undefined && t.tier !== startTier) continue;
      if (!seenTiers.has(t.tier)) {
        seenTiers.add(t.tier);
        open.push({
          x: start.x,
          y: start.y,
          prevDx: initialHeading ? initialHeading.dx : 0,
          prevDy: initialHeading ? initialHeading.dy : 0,
          preTurnDx: 0,
          preTurnDy: 0,
          straightRun: 3,
          onHighway: false,
          tier: t.tier,
          g: 0,
          f: Math.hypot(end.x - start.x, end.y - start.y),
          parent: null,
        });
      }
    }
    if (open.length === 0) return [];
  } else {
    open.push({
      x: start.x,
      y: start.y,
      prevDx: initialHeading ? initialHeading.dx : 0,
      prevDy: initialHeading ? initialHeading.dy : 0,
      preTurnDx: 0,
      preTurnDy: 0,
      straightRun: 3,
      onHighway: startOnHighway,
      tier: startTier ?? 0,
      g: 0,
      f: Math.hypot(end.x - start.x, end.y - start.y),
      parent: null,
    });
  }

  const visited = new Map<string, number>();
  const dirs: [number, number][] = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  const oneWayDirs = mode === 'bus' ? gameState.oneWayRoadDirs : undefined;
  let blockedFencePairs: Set<string> | undefined;
  if (mode === 'bus' && gameState.airportFenceEdges && gameState.airportFenceEdges.length > 0) {
    blockedFencePairs = new Set<string>();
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
  }

  let iterations = 0;
  while (open.length > 0 && iterations < maxIterations) {
    iterations++;
    let bestIdx = 0;
    for (let i = 1; i < open.length; i++) {
      if (open[i].f < open[bestIdx].f) bestIdx = i;
    }
    const curr = open[bestIdx];
    open[bestIdx] = open[open.length - 1];
    open.pop();
    if (curr.f > maxCost) continue;

    if (
      curr.x === end.x &&
      curr.y === end.y &&
      (mode === 'bus' || endTier === undefined || curr.tier === endTier)
    ) {
      const endHeadingOk =
        !requiredEndHeading ||
        (curr.prevDx === requiredEndHeading.dx && curr.prevDy === requiredEndHeading.dy);
      if (endHeadingOk) {
        const path: TileCoord[] = [];
        let p: PathNode | null = curr;
        while (p) {
          path.unshift({ x: p.x, y: p.y, tier: p.tier });
          p = p.parent;
        }
        return path;
      }
    }

    const currTi = idxOf(curr.x, curr.y);
    const currRoadTier = gameState.roadTierArr[currTi];
    const currGrade = gameState.roadGradeArr[currTi];
    const currTerm =
      mode === 'bus' || (mode === 'streetcar' && curr.tier === 0)
        ? terminalByTileKey.get(`${curr.x},${curr.y}`)
        : undefined;
    const currEntries = mode !== 'bus' ? trackMap.get(`${curr.x},${curr.y}`) || [] : [];
    const hasCurrCrossover = currEntries.some((e) => e.tier === curr.tier && e.hasCrossover);
    const canUTurnHere =
      loopSetByTier.has(`${curr.x},${curr.y}:${curr.tier}`) ||
      Boolean(currTerm) ||
      (mode !== 'bus' && (stationSet.has(`${curr.x},${curr.y}`) || hasCurrCrossover));

    const stepDirs: [number, number][] =
      currTerm || (mode === 'bus' && curr.onHighway && currRoadTier === 5)
        ? [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
            [1, 1],
            [1, -1],
            [-1, 1],
            [-1, -1],
          ]
        : dirs;

    for (const [dx, dy] of stepDirs) {
      if (
        !canUTurnHere &&
        curr.prevDx !== 0 &&
        dx === -curr.prevDx &&
        dy === -curr.prevDy
      ) {
        continue;
      }
      if (
        !canUTurnHere &&
        curr.prevDy !== 0 &&
        dx === -curr.prevDx &&
        dy === -curr.prevDy
      ) {
        continue;
      }

      const hadPrevHeading = curr.prevDx !== 0 || curr.prevDy !== 0;
      if (
        curr.crossedMedianDir &&
        !canUTurnHere &&
        !hasCurrCrossover &&
        (dx !== curr.crossedMedianDir.dx || dy !== curr.crossedMedianDir.dy)
      ) {
        continue;
      }
      const isStraight = hadPrevHeading && dx === curr.prevDx && dy === curr.prevDy;
      const isTurn = hadPrevHeading && !isStraight;
      if (
        preventHairpin &&
        !canUTurnHere &&
        isTurn &&
        curr.straightRun <= 1 &&
        curr.preTurnDx === -dx &&
        curr.preTurnDy === -dy
      ) {
        continue;
      }

      const nextPreTurnDx = !hadPrevHeading ? 0 : isStraight ? curr.preTurnDx : curr.prevDx;
      const nextPreTurnDy = !hadPrevHeading ? 0 : isStraight ? curr.preTurnDy : curr.prevDy;
      const nextStraightRun = !hadPrevHeading
        ? 3
        : isStraight
        ? Math.min(3, curr.straightRun + 1)
        : 1;
      const turnSig =
        nextStraightRun >= 3 ? '3' : `${nextStraightRun},${nextPreTurnDx},${nextPreTurnDy}`;

      const nx = curr.x + dx;
      const ny = curr.y + dy;
      if (!inBounds(nx, ny)) continue;

      const ni = idxOf(nx, ny);

      if (mode === 'bus') {
        if (blockedFencePairs && blockedFencePairs.has(`${curr.x},${curr.y}|${nx},${ny}`)) {
          continue;
        }
        if (oneWayDirs) {
          const currOw = oneWayDirs[`${curr.x},${curr.y}`];
          if (currOw) {
            const owDx = currOw === 'E' ? 1 : currOw === 'W' ? -1 : 0;
            const owDy = currOw === 'S' ? 1 : currOw === 'N' ? -1 : 0;
            if (dx !== owDx || dy !== owDy) continue;
          }
          const nextOw = oneWayDirs[`${nx},${ny}`];
          if (nextOw) {
            const owDx = nextOw === 'E' ? 1 : nextOw === 'W' ? -1 : 0;
            const owDy = nextOw === 'S' ? 1 : nextOw === 'N' ? -1 : 0;
            if (dx === -owDx && dy === -owDy) continue;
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
            if ((visited.get(stateKey) ?? Infinity) <= ng) continue;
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
            continue;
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
            if ((visited.get(stateKey) ?? Infinity) <= ng) continue;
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
          continue;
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
            if ((visited.get(stateKey) ?? Infinity) <= ng) continue;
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
            continue;
          }

          const isSpecialOffRoad =
            (nx === end.x &&
              ny === end.y &&
              (stationSet.has(`${nx},${ny}`) || loopSetByTier.has(`${nx},${ny}:0`))) ||
            loopSetByTier.has(`${nx},${ny}:0`);
          if (!isSpecialOffRoad) continue;

          const stateKey = `${nx},${ny},${dx},${dy},0,${turnSig}`;
          const ng = curr.g + 2.5;
          if ((visited.get(stateKey) ?? Infinity) <= ng) continue;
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
          continue;
        }

        let nextOnHighway = curr.onHighway;
        const canCrossHereH = nextGrade === 1 && dx !== 0 && dy === 0;
        const canCrossHereV = nextGrade === 2 && dy !== 0 && dx === 0;
        const nextLane = nextRoadTier === 5 ? getHighwayCarriagewayDirs(gameState, nx, ny) : null;

        let isHwyBendStep = false;
        if (!curr.onHighway) {
          if (nextRoadTier === 5) {
            if (currRoadTier === 6) {
              if (nextGrade === 1 || nextGrade === 2) continue;
              if (!nextLane || (nextLane.allowedDx === 0 && nextLane.allowedDy === 0)) continue;
              if (dx !== 0 && nextLane.allowedDy === 0 && nextLane.allowedDx !== dx) continue;
              if (dy !== 0 && nextLane.allowedDx === 0 && nextLane.allowedDy !== dy) continue;
              nextOnHighway = true;
            } else if ((canCrossHereH || canCrossHereV) && isSurfaceRoadTier(currRoadTier)) {
              const currArt = getArterialCarriagewayDirs(gameState, curr.x, curr.y);
              if (currArt.allowedDx !== 0 && (dx !== currArt.allowedDx || dy !== 0)) continue;
              if (currArt.allowedDy !== 0 && (dy !== currArt.allowedDy || dx !== 0)) continue;
              const nextArt = getArterialCarriagewayDirs(gameState, nx, ny);
              if (nextArt.allowedDx !== 0 && (dx !== nextArt.allowedDx || dy !== 0)) continue;
              if (nextArt.allowedDy !== 0 && (dy !== nextArt.allowedDy || dx !== 0)) continue;
              nextOnHighway = false;
            } else if (currRoadTier === 5 && currGrade > 0 && nextGrade === currGrade) {
              if (curr.prevDx !== dx || curr.prevDy !== dy) continue;
              const currArt = getArterialCarriagewayDirs(gameState, curr.x, curr.y);
              if (currArt.allowedDx !== 0 && (dx !== currArt.allowedDx || dy !== 0)) continue;
              if (currArt.allowedDy !== 0 && (dy !== currArt.allowedDy || dx !== 0)) continue;
              const nextArt = getArterialCarriagewayDirs(gameState, nx, ny);
              if (nextArt.allowedDx !== 0 && (dx !== nextArt.allowedDx || dy !== 0)) continue;
              if (nextArt.allowedDy !== 0 && (dy !== nextArt.allowedDy || dx !== 0)) continue;
              nextOnHighway = false;
            } else {
              continue;
            }
          } else if (currRoadTier === 5 && currGrade > 0) {
            if (nextRoadTier === 6 || curr.prevDx !== dx || curr.prevDy !== dy) continue;
            const currArt = getArterialCarriagewayDirs(gameState, curr.x, curr.y);
            if (currArt.allowedDx !== 0 && (dx !== currArt.allowedDx || dy !== 0)) continue;
            if (currArt.allowedDy !== 0 && (dy !== currArt.allowedDy || dx !== 0)) continue;
            const nextArt = getArterialCarriagewayDirs(gameState, nx, ny);
            if (nextArt.allowedDx !== 0 && (dx !== nextArt.allowedDx || dy !== 0)) continue;
            if (nextArt.allowedDy !== 0 && (dy !== nextArt.allowedDy || dx !== 0)) continue;
            nextOnHighway = false;
          } else {
            // Blanket RHT enforcement on 2-tile divided arterials (tiers 3 & 4)
            const currArt = getArterialCarriagewayDirs(gameState, curr.x, curr.y);
            if (currArt.allowedDx !== 0 && (dx !== currArt.allowedDx || dy !== 0)) continue;
            if (currArt.allowedDy !== 0 && (dy !== currArt.allowedDy || dx !== 0)) continue;

            const nextArt = getArterialCarriagewayDirs(gameState, nx, ny);
            if (nextArt.allowedDx !== 0 && (dx !== nextArt.allowedDx || dy !== 0)) continue;
            if (nextArt.allowedDy !== 0 && (dy !== nextArt.allowedDy || dx !== 0)) continue;

            nextOnHighway = false;
          }
        } else {
          if (nextRoadTier === 5) {
            if (!nextLane || (nextLane.allowedDx === 0 && nextLane.allowedDy === 0)) continue;
            const currAxis = gameState.roadAxisArr[currTi];
            const nextAxis = gameState.roadAxisArr[ni];
            const currDiag = currAxis === 'NW' || currAxis === 'NE';
            const nextDiag = nextAxis === 'NW' || nextAxis === 'NE';
            isHwyBendStep = currDiag || nextDiag;
            if (currRoadTier === 5 && (curr.prevDx !== 0 || curr.prevDy !== 0)) {
              const currLane = getHighwayCarriagewayDirs(gameState, curr.x, curr.y);
              if (currLane.allowedDx === 0 && currLane.allowedDy === 0) continue;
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
                    continue;
                  }
                } else if (currDiag !== nextDiag) {
                  const shareDx =
                    currLane.allowedDx !== 0 && nextLane.allowedDx === currLane.allowedDx;
                  const shareDy =
                    currLane.allowedDy !== 0 && nextLane.allowedDy === currLane.allowedDy;
                  if (!shareDx && !shareDy) continue;
                  if (
                    dx !== 0 &&
                    ((currLane.allowedDx !== 0 && currLane.allowedDx !== dx) ||
                      (nextLane.allowedDx !== 0 && nextLane.allowedDx !== dx) ||
                      (currLane.allowedDx !== dx && nextLane.allowedDx !== dx))
                  ) {
                    continue;
                  }
                  if (
                    dy !== 0 &&
                    ((currLane.allowedDy !== 0 && currLane.allowedDy !== dy) ||
                      (nextLane.allowedDy !== 0 && nextLane.allowedDy !== dy) ||
                      (currLane.allowedDy !== dy && nextLane.allowedDy !== dy))
                  ) {
                    continue;
                  }
                } else {
                  const prevAxis = curr.parent
                    ? gameState.roadAxisArr[idxOf(curr.parent.x, curr.parent.y)]
                    : '';
                  const arrivedFromDiag = prevAxis === 'NW' || prevAxis === 'NE';
                  if (dx !== 0 && nextLane.allowedDx !== dx) continue;
                  if (dy !== 0 && nextLane.allowedDy !== dy) continue;
                  if (arrivedFromDiag) {
                    if (currLane.allowedDx !== 0 && dx !== currLane.allowedDx) continue;
                    if (currLane.allowedDy !== 0 && dy !== currLane.allowedDy) continue;
                  } else if (dx !== curr.prevDx || dy !== curr.prevDy) {
                    continue;
                  }
                }
              } else {
                if (dx !== 0 && nextLane.allowedDx !== dx) continue;
                if (dy !== 0 && nextLane.allowedDy !== dy) continue;
                if (dx !== 0 && currLane.allowedDx !== dx) continue;
                if (dy !== 0 && currLane.allowedDy !== dy) continue;
              }
            } else {
              if (dx !== 0 && nextLane.allowedDx !== dx) continue;
              if (dy !== 0 && nextLane.allowedDy !== dy) continue;
            }
            nextOnHighway = true;
          } else if (nextRoadTier === 6) {
            if (Math.abs(dx) + Math.abs(dy) !== 1) continue;
            const currLane = getHighwayCarriagewayDirs(gameState, curr.x, curr.y);
            if (currLane.allowedDx !== 0 && dy === 0) continue;
            if (currLane.allowedDy !== 0 && dx === 0) continue;
            nextOnHighway = false;
          } else {
            continue;
          }
        }

        const overlapPenalty = avoidCoords?.has(`${nx},${ny}`) ? 4.5 : 0;
        const stepCost =
          Math.hypot(dx, dy) + (isTurn ? (isHwyBendStep ? 0.15 : 1.85) : 0) + overlapPenalty;
        const stateKey = `${nx},${ny},${dx},${dy},${nextOnHighway ? 1 : 0},${turnSig}`;
        const ng = curr.g + stepCost;
        if ((visited.get(stateKey) ?? Infinity) <= ng) continue;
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
      } else {
        const nextTerm = curr.tier === 0 ? terminalByTileKey.get(`${nx},${ny}`) : undefined;

        // Streetcar currently INSIDE an off-street Streetcar Terminal
        if (currTerm) {
          if (nextTerm && nextTerm.id === currTerm.id) {
            const stepCost = Math.hypot(dx, dy) * 0.9;
            const stateKey = `${nx},${ny},${dx},${dy},0,term`;
            const ng = curr.g + stepCost;
            if ((visited.get(stateKey) ?? Infinity) <= ng) continue;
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
            continue;
          }

          if (
            currTerm.exit &&
            curr.x === currTerm.exit.x &&
            curr.y === currTerm.exit.y &&
            dx === EDGE_DELTAS[currTerm.exit.edgeDir].dx &&
            dy === EDGE_DELTAS[currTerm.exit.edgeDir].dy
          ) {
            const trExitList = trackMap.get(`${nx},${ny}`) || [];
            if (trExitList.some((e) => e.tier === 0)) {
              const stateKey = `${nx},${ny},${dx},${dy},0,exit`;
              const ng = curr.g + 1.0;
              if ((visited.get(stateKey) ?? Infinity) <= ng) continue;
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
          }
          continue;
        }

        // Entering an off-street Streetcar Terminal ONLY via its Entrance edge
        if (nextTerm && curr.tier === 0) {
          if (
            nextTerm.entrance &&
            nx === nextTerm.entrance.x &&
            ny === nextTerm.entrance.y &&
            dx === -EDGE_DELTAS[nextTerm.entrance.edgeDir].dx &&
            dy === -EDGE_DELTAS[nextTerm.entrance.edgeDir].dy
          ) {
            const stateKey = `${nx},${ny},${dx},${dy},0,ent`;
            const ng = curr.g + 1.2;
            if ((visited.get(stateKey) ?? Infinity) <= ng) continue;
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
          }
          continue;
        }

        const trList = trackMap.get(`${nx},${ny}`);
        if (!trList || trList.length === 0) continue;

        const currPlat = currEntries.find((t) => t.tier === curr.tier && t.platId);
        const portalOut = currEntries.filter(
          (t) =>
            t.tier === curr.tier &&
            t.isPortal &&
            t.portalOtherX === nx &&
            t.portalOtherY === ny
        );

        const seenNextTiers = new Set<number>();

        for (const tr of trList) {
          const sameTierMove = tr.tier === curr.tier;
          const portalTransition = portalOut.some((po) => po.portalOtherTier === tr.tier);
          if (!sameTierMove && !portalTransition) continue;

          if (seenNextTiers.has(tr.tier)) continue;

          const samePlatform =
            Boolean(currPlat && tr.platId && currPlat.platId === tr.platId && tr.tier === curr.tier);

          if (currPlat) {
            const alignedWithCurrPlat = currPlat.platOri === 'H' ? dy === 0 : dx === 0;
            if (!alignedWithCurrPlat) continue;
            if (!samePlatform && !currPlat.isPlatEnd) continue;
          }

          if (tr.platId && !samePlatform) {
            const alignedWithNextPlat = tr.platOri === 'H' ? dy === 0 : dx === 0;
            if (!tr.isPlatEnd || !alignedWithNextPlat) continue;
          }

          // Streetcar mixed-traffic tracks cannot run longitudinally along roads with speed >= 70 km/h
          // (Provincial Highways, Concession Highways 7/8), EXCEPT across highway overpasses (grade 1/2)
          // carrying a < 70 km/h surface road along the overpass deck axis.
          if (mode === 'streetcar' && curr.tier === 0 && tr.tier === 0) {
            const currRT = gameState.roadTierArr[idxOf(curr.x, curr.y)];
            const nextRT = gameState.roadTierArr[ni];
            const currHasMixed = currEntries.some((e) => e.tier === 0 && e.id === 'track_sc_mixed');
            const nextIsMixed = tr.id === 'track_sc_mixed';
            if (currHasMixed || nextIsMixed) {
              if (currRT === 6 || nextRT === 6) continue;
              if (currRT === 5) {
                const cCrossing = getOverpassCrossingRoadTier(gameState, curr.x, curr.y);
                if (
                  !isOverpassSurfaceTraversal(currGrade, dx, dy) ||
                  cCrossing <= 0 ||
                  isStreetcarForbiddenRoadTier(cCrossing)
                ) {
                  continue;
                }
              }
              if (nextRT === 5) {
                const nextGrade = gameState.roadGradeArr[ni];
                const nCrossing = getOverpassCrossingRoadTier(gameState, nx, ny);
                if (
                  !isOverpassSurfaceTraversal(nextGrade, dx, dy) ||
                  nCrossing <= 0 ||
                  isStreetcarForbiddenRoadTier(nCrossing)
                ) {
                  continue;
                }
              }
              const moveAxis: 'H' | 'V' = dx !== 0 ? 'H' : 'V';
              if (currRT !== 5 && isStreetcarForbiddenRoadTier(currRT)) {
                const currCross = getConcessionCrossStreetAxes(gameState, curr.x, curr.y);
                if (!(moveAxis === 'H' ? currCross.allowH : currCross.allowV)) continue;
              }
              if (nextRT !== 5 && isStreetcarForbiddenRoadTier(nextRT)) {
                const nextCross = getConcessionCrossStreetAxes(gameState, nx, ny);
                if (!(moveAxis === 'H' ? nextCross.allowH : nextCross.allowV)) continue;
              }
            }
          }

          // RHT for double-track streetcars/LRT ALONG 2-tile divided roads (tiers 3, 4, 8),
          // while permitting continuous perpendicular crossings into loops, terminals, stations, crossovers, or side streets
          // and blocking opposite-carriageway magic lane hops mid-block.
          let nextCrossedMedianDir: { dx: number; dy: number } | undefined;
          if ((mode === 'streetcar' || mode === 'lrt') && curr.tier === 0 && tr.tier === 0) {
            const hasRailCellAt = (qx: number, qy: number) =>
              inBounds(qx, qy) &&
              ((trackMap.get(`${qx},${qy}`) || []).some((e) => e.tier === 0) ||
                loopSetByTier.has(`${qx},${qy}:0`) ||
                terminalByTileKey.has(`${qx},${qy}`));

            const currArt = getArterialCarriagewayDirs(gameState, curr.x, curr.y);
            if (currArt.allowedDx !== 0 || currArt.allowedDy !== 0) {
              const currTwin = getArterialTwinTile(gameState, curr.x, curr.y);
              const twinHasTrack =
                currTwin &&
                (trackMap.get(`${currTwin.x},${currTwin.y}`) || []).some((e) => e.tier === 0);
              if (twinHasTrack) {
                const movingPerp =
                  (currArt.allowedDx !== 0 && dy !== 0 && dx === 0) ||
                  (currArt.allowedDy !== 0 && dx !== 0 && dy === 0);
                if (!movingPerp) {
                  if (currArt.allowedDx !== 0 && (dx !== currArt.allowedDx || dy !== 0)) continue;
                  if (currArt.allowedDy !== 0 && (dy !== currArt.allowedDy || dx !== 0)) continue;
                } else {
                  const steppingToTwin = Boolean(currTwin && currTwin.x === nx && currTwin.y === ny);
                  const comingFromCross =
                    curr.prevDx === dx &&
                    curr.prevDy === dy &&
                    hasRailCellAt(curr.x - dx, curr.y - dy);
                  const goingToCross = hasRailCellAt(nx + dx, ny + dy);
                  const hasCrossSwitch = hasCurrCrossover || Boolean(tr.hasCrossover);
                  const perpSupported =
                    !steppingToTwin || hasCrossSwitch || comingFromCross || goingToCross;
                  if (!perpSupported) continue;
                  if (steppingToTwin && !hasCrossSwitch && !comingFromCross && goingToCross) {
                    nextCrossedMedianDir = { dx, dy };
                  }
                }
              }
            }

            const nextArt = getArterialCarriagewayDirs(gameState, nx, ny);
            if (nextArt.allowedDx !== 0 || nextArt.allowedDy !== 0) {
              const nextTwin = getArterialTwinTile(gameState, nx, ny);
              const twinHasTrack =
                nextTwin &&
                (trackMap.get(`${nextTwin.x},${nextTwin.y}`) || []).some((e) => e.tier === 0);
              if (twinHasTrack) {
                const movingPerp =
                  (nextArt.allowedDx !== 0 && dy !== 0 && dx === 0) ||
                  (nextArt.allowedDy !== 0 && dx !== 0 && dy === 0);
                if (!movingPerp) {
                  if (nextArt.allowedDx !== 0 && (dx !== nextArt.allowedDx || dy !== 0)) continue;
                  if (nextArt.allowedDy !== 0 && (dy !== nextArt.allowedDy || dx !== 0)) continue;
                } else {
                  const comingFromTwin = Boolean(nextTwin && nextTwin.x === curr.x && nextTwin.y === curr.y);
                  const comingFromCross =
                    curr.prevDx === dx &&
                    curr.prevDy === dy &&
                    hasRailCellAt(curr.x - dx, curr.y - dy);
                  const goingToCross = hasRailCellAt(nx + dx, ny + dy);
                  const hasCrossSwitch = hasCurrCrossover || Boolean(tr.hasCrossover);
                  const perpSupported =
                    !comingFromTwin || hasCrossSwitch || comingFromCross || goingToCross;
                  if (!perpSupported) continue;
                  if (comingFromTwin && !hasCrossSwitch && !comingFromCross && goingToCross) {
                    nextCrossedMedianDir = { dx, dy };
                  }
                }
              }
            }
          }

          seenNextTiers.add(tr.tier);
          const overlapPenalty = avoidCoords?.has(`${nx},${ny}`) ? 4.5 : 0;
          const stepCost = 1.0 + (isTurn ? 1.25 : 0) + overlapPenalty + (portalTransition ? 0.2 : 0);
          const crossSig = nextCrossedMedianDir
            ? `${nextCrossedMedianDir.dx},${nextCrossedMedianDir.dy}`
            : '0';
          const stateKey = `${nx},${ny},${dx},${dy},${tr.tier},${turnSig},${crossSig}`;
          const ng = curr.g + stepCost;
          if ((visited.get(stateKey) ?? Infinity) <= ng) continue;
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
            tier: tr.tier,
            crossedMedianDir: nextCrossedMedianDir,
            g: ng,
            f: ng + Math.hypot(end.x - nx, end.y - ny) * 1.04,
            parent: curr,
          });
        }
      }
    }
  }

  return [];
}

export function findCorridorPath(
  gameState: GameState,
  start: TileCoord,
  end: TileCoord,
  mode: TransitMode,
  initialHeading?: { dx: number; dy: number },
  avoidCoords?: Set<string>,
  options?: CorridorPathOptions
): TileCoord[] {
  const startTier = start.tier;
  const endTier = end.tier;
  const gradeSeparatedOnly = Boolean(options?.gradeSeparatedOnly);

  if (start.x === end.x && start.y === end.y) {
    if (mode !== 'bus') {
      const avail = getAvailableRailTiersAtTile(
        gameState,
        start.x,
        start.y,
        mode,
        gradeSeparatedOnly
      );
      if (avail.length === 0) return [];
      const chosenTier =
        startTier !== undefined && avail.includes(startTier)
          ? startTier
          : endTier !== undefined && avail.includes(endTier)
          ? endTier
          : avail[0];
      return [{ x: start.x, y: start.y, tier: chosenTier }];
    }
    return [{ x: start.x, y: start.y, tier: startTier ?? 0 }];
  }

  if (options !== undefined) {
    return runCorridorAStar(
      gameState,
      start,
      end,
      mode,
      initialHeading,
      avoidCoords,
      options.preventHairpinUTurns ?? (mode === 'bus' || mode === 'streetcar'),
      options.requiredEndHeading,
      options.maxIterations ?? 24000,
      options.maxCost ?? Infinity,
      gradeSeparatedOnly
    );
  }

  const defaultPreventHairpin = mode === 'bus' || mode === 'streetcar';
  const strict = runCorridorAStar(
    gameState,
    start,
    end,
    mode,
    initialHeading,
    avoidCoords,
    defaultPreventHairpin,
    undefined
  );
  if (strict.length >= 2 || !defaultPreventHairpin) return strict;

  return runCorridorAStar(
    gameState,
    start,
    end,
    mode,
    initialHeading,
    avoidCoords,
    false,
    undefined
  );
}
