import {
  BusTerminal,
  GameState,
  TileCoord,
  TransitMode,
  isInfraOperational,
  isStreetcarForbiddenRoadTier,
} from '../../types/game';
import { idxOf, inBounds } from '../cityGenerator';
import { isRailSystemCompatibleWithMode } from '../railConnectivity';
import { EDGE_DELTAS } from '../terminals';
import {
  PathNode,
  RailCellEntry,
  buildBlockedFencePairs,
  buildRailTrackMap,
  expandBusCorridorStep,
  getAvailableRailTiersAtTile,
} from './corridorAStarHelpers';
import {
  getArterialCarriagewayDirs,
  getArterialTwinTile,
  getConcessionCrossStreetAxes,
  getOverpassCrossingRoadTier,
  isOverpassSurfaceTraversal,
} from './roadLanesAndStreetcar';

export type { RailCellEntry };
export { buildRailTrackMap, getAvailableRailTiersAtTile };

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
  const blockedFencePairs = buildBlockedFencePairs(gameState, mode);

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
        expandBusCorridorStep({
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
