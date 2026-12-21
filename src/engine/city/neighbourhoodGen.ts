import {
  GRID_H,
  GRID_W,
  GameState,
  Neighbourhood,
  NeighbourhoodKind,
  POI,
  PortComplex,
  TOTAL_TILES,
} from '../../types/game';
import { BFS_DIRS, idxOf, inBounds, mulberry32 } from './genHelpers';
import {
  DistrictScaleMode,
  buildWardAdjacency,
  computePoleAndSegments,
  getTargetPopulation,
  isWardContiguous,
  pickUniqueWardName,
  solveFourColorGraph,
  tilePopulation,
} from './neighbourhoodHelpers';
import {
  alignDividedRoadBorders,
  buildMainlandAtomicBlocks,
  extractIslandComponents,
  mergeBlocksIntoWards,
  splitLargeParcel,
} from './neighbourhoodPartition';

export { type DistrictScaleMode, tilePopulation } from './neighbourhoodHelpers';

export interface GenerateNeighbourhoodsInput {
  seed: number;
  dtX: number;
  dtY: number;
  zoneArr: number[];
  densityArr: number[];
  roadTierArr: number[];
  roadAxisArr?: string[];
  regionalRowArr: number[];
  portComplex?: PortComplex;
  ferryTerminals?: { x: number; y: number; name: string }[];
  pois?: POI[];
  scale?: DistrictScaleMode;
}

export function generateCityNeighbourhoods(input: GenerateNeighbourhoodsInput): {
  neighbourhoods: Neighbourhood[];
  neighbourhoodArr: number[];
} {
  const {
    seed,
    dtX,
    dtY,
    zoneArr,
    densityArr,
    roadTierArr,
    roadAxisArr,
    regionalRowArr,
    portComplex,
    ferryTerminals,
    pois,
    scale = 'standard',
  } = input;

  const rng = mulberry32((seed ^ 0x5f3759df) >>> 0);
  const targetPop = getTargetPopulation(scale);

  const portTileSet = new Set<number>();
  if (portComplex?.tiles) {
    for (const t of portComplex.tiles) {
      if (inBounds(t.x, t.y) && zoneArr[idxOf(t.x, t.y)] !== 0) {
        portTileSet.add(idxOf(t.x, t.y));
      }
    }
  }

  const { mainlandMask, islandComponents } = extractIslandComponents(
    zoneArr,
    roadTierArr,
    dtX,
    dtY
  );
  const { blockArr, blocks } = buildMainlandAtomicBlocks(
    zoneArr,
    densityArr,
    roadTierArr,
    regionalRowArr,
    mainlandMask,
    portTileSet,
    targetPop
  );

  const mergedMainland = mergeBlocksIntoWards(
    blocks,
    blockArr,
    roadTierArr,
    regionalRowArr,
    targetPop
  );

  // Assemble unified wardArr containing mainland wards + Portlands + Island wards
  const wardArr = new Int32Array(TOTAL_TILES).fill(-1);
  interface WardMeta {
    kind: NeighbourhoodKind;
    pop: number;
    islandHint?: string;
  }
  const wardMetas: WardMeta[] = [];

  for (let w = 0; w < mergedMainland.wardTilesList.length; w++) {
    const tiles = mergedMainland.wardTilesList[w];
    if (tiles.length === 0) continue;
    const pop = mergedMainland.wardPops[w];
    const urbanRatio = mergedMainland.wardUrban[w] / Math.max(1, tiles.length);
    const kind: NeighbourhoodKind =
      urbanRatio >= 0.44 || pop >= 18000
        ? 'urban'
        : urbanRatio >= 0.14 || pop >= 5000
        ? 'suburban'
        : 'rural';
    const wIdx = wardMetas.length;
    wardMetas.push({ kind, pop });
    for (const ti of tiles) wardArr[ti] = wIdx;
  }

  if (portTileSet.size > 0) {
    let pop = 0;
    const wIdx = wardMetas.length;
    for (const ti of portTileSet) {
      wardArr[ti] = wIdx;
      pop += tilePopulation(zoneArr[ti], densityArr[ti]);
    }
    wardMetas.push({ kind: 'port', pop });
  }

  for (const rawIslTiles of islandComponents) {
    const islTiles = rawIslTiles.filter((ti) => !portTileSet.has(ti));
    if (islTiles.length === 0) continue;
    const islSet = new Set(islTiles);
    let pop = 0;
    for (const ti of islTiles) pop += tilePopulation(zoneArr[ti], densityArr[ti]);
    let hint: string | undefined;
    for (const ft of ferryTerminals || []) {
      if (inBounds(ft.x, ft.y) && islSet.has(idxOf(ft.x, ft.y))) {
        hint = ft.name.replace(/\s+Dock$/i, '').trim();
        break;
      }
    }
    if (!hint && pois) {
      for (const poi of pois) {
        if (inBounds(poi.x, poi.y) && islSet.has(idxOf(poi.x, poi.y))) {
          if (/island/i.test(poi.name)) {
            hint = `${poi.name.split(/\s+/).slice(0, 2).join(' ')}`;
            break;
          }
        }
      }
    }
    const wIdx = wardMetas.length;
    wardMetas.push({ kind: 'island', pop, islandHint: hint });
    for (const ti of islTiles) wardArr[ti] = wIdx;
  }

  alignDividedRoadBorders(wardArr, zoneArr, roadTierArr);

  const totalWards = wardMetas.length;
  const adj = buildWardAdjacency(totalWards, wardArr);
  const colors = solveFourColorGraph(totalWards, adj);
  const geom = computePoleAndSegments(totalWards, wardArr, roadTierArr, roadAxisArr);

  const usedNames = new Set<string>();
  const neighbourhoods: Neighbourhood[] = wardMetas.map((meta, idx) => {
    const lc = geom.labelCoords[idx];
    const distFromDt = Math.hypot(lc.labelX - dtX, lc.labelY - dtY);
    const name = pickUniqueWardName(meta.kind, distFromDt, rng, usedNames, meta.islandHint);
    return {
      id: `ward_${idx + 1}`,
      name,
      kind: meta.kind,
      colorIndex: colors[idx],
      fareZone: 1,
      population: meta.pop,
      tileCount: geom.tileLists[idx].length,
      labelX: lc.labelX,
      labelY: lc.labelY,
      minX: lc.minX,
      minY: lc.minY,
      maxX: lc.maxX,
      maxY: lc.maxY,
      boundarySegments: geom.boundarySegments[idx],
    };
  });

  return {
    neighbourhoods,
    neighbourhoodArr: Array.from(wardArr),
  };
}

/**
 * Runs a minimal-diff Jan 1 municipal census adjustment when Urban Evolution is enabled.
 * Preserves existing ward IDs, names, fareZones, and ~90%+ of extant boundaries while
 * nudging shared barrier blocks or splitting booming overgrown wards (>1.85x target).
 */
export function rebalanceNeighbourhoodsJan1(
  gameState: GameState,
  currentYear: number,
  scale: DistrictScaleMode = 'standard'
): { adjustedCount: number; splitCount: number } {
  const existing = gameState.neighbourhoods;
  const rawArr = gameState.neighbourhoodArr;
  if (!existing || existing.length === 0 || !rawArr || rawArr.length !== TOTAL_TILES) {
    return { adjustedCount: 0, splitCount: 0 };
  }

  const targetPop = getTargetPopulation(scale);
  const wardArr = Int32Array.from(rawArr);
  const wards = existing.map((w) => ({ ...w }));
  const rng = mulberry32((gameState.seed ^ (currentYear * 4099)) >>> 0);

  const recomputePopAndTiles = () => {
    const lists: number[][] = Array.from({ length: wards.length }, () => []);
    const pops = new Array<number>(wards.length).fill(0);
    for (let i = 0; i < TOTAL_TILES; i++) {
      const w = wardArr[i];
      if (w >= 0 && w < wards.length) {
        lists[w].push(i);
        pops[w] += tilePopulation(gameState.zoneArr[i], gameState.densityArr[i]);
      }
    }
    for (let w = 0; w < wards.length; w++) {
      wards[w].population = pops[w];
      wards[w].tileCount = lists[w].length;
    }
    return { lists, pops };
  };

  let { lists, pops } = recomputePopAndTiles();
  const touchedWardIdx = new Set<number>();

  // Step 1: Localized border-block nudge from overgrown (>1.40x) into adjacent under-target (<0.90x) wards
  for (let u = 0; u < wards.length; u++) {
    if (wards[u].kind === 'port' || wards[u].kind === 'island') continue;
    if (pops[u] <= targetPop * 1.4 || lists[u].length < 80) continue;

    // Partition ward u into street/arterial-aligned sub-blocks
    const uSet = new Set(lists[u]);
    const subPieces = splitLargeParcel(
      lists[u],
      gameState.zoneArr,
      gameState.densityArr,
      gameState.roadTierArr,
      targetPop * 0.45
    );
    if (subPieces.length < 2) continue;

    // Try transferring up to 2 compact border pieces touching an under-target neighbour
    let transfers = 0;
    for (const piece of subPieces) {
      if (transfers >= 2 || pops[u] <= targetPop * 1.2) break;
      let piecePop = 0;
      const touchingWards = new Map<number, number>();
      for (const ti of piece) {
        piecePop += tilePopulation(gameState.zoneArr[ti], gameState.densityArr[ti]);
        const cx = ti % GRID_W;
        const cy = Math.floor(ti / GRID_W);
        for (const [dx, dy] of BFS_DIRS) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (!inBounds(nx, ny)) continue;
          const nbW = wardArr[idxOf(nx, ny)];
          if (nbW >= 0 && nbW !== u) {
            touchingWards.set(nbW, (touchingWards.get(nbW) || 0) + 1);
          }
        }
      }
      if (piecePop <= 0 || piece.length >= lists[u].length * 0.45) continue;

      let bestTarget = -1;
      let bestBorder = 0;
      for (const [v, shared] of touchingWards.entries()) {
        if (wards[v].kind === 'port' || wards[v].kind === 'island') continue;
        if (pops[v] >= targetPop * 0.9) continue;
        if (pops[v] + piecePop > targetPop * 1.28) continue;
        if (shared > bestBorder) {
          bestBorder = shared;
          bestTarget = v;
        }
      }
      if (bestTarget < 0) continue;

      for (const ti of piece) wardArr[ti] = bestTarget;
      const remainingU = lists[u].filter((ti) => !uSet.has(ti) || wardArr[ti] === u);
      if (isWardContiguous(u, wardArr, remainingU)) {
        pops[u] -= piecePop;
        pops[bestTarget] += piecePop;
        lists[u] = remainingU;
        lists[bestTarget].push(...piece);
        touchedWardIdx.add(u);
        touchedWardIdx.add(bestTarget);
        transfers++;
      } else {
        for (const ti of piece) wardArr[ti] = u;
      }
    }
  }

  ({ lists, pops } = recomputePopAndTiles());

  // Step 2: Split severely overgrown booming wards (> 1.85x target) cleanly in two
  let splitCount = 0;
  const usedNames = new Set(wards.map((w) => w.name.toLowerCase()));
  const originalCount = wards.length;

  for (let u = 0; u < originalCount; u++) {
    if (wards[u].kind === 'port' || wards[u].kind === 'island') continue;
    if (pops[u] <= targetPop * 1.85 || lists[u].length < 80) continue;

    const tiles = lists[u];
    const uSet = new Set(tiles);
    let minX = GRID_W;
    let maxX = 0;
    let minY = GRID_H;
    let maxY = 0;
    for (const ti of tiles) {
      const x = ti % GRID_W;
      const y = Math.floor(ti / GRID_W);
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }

    const horizSplit = maxX - minX >= maxY - minY;
    const seedA = horizSplit
      ? tiles.reduce((best, ti) => ((ti % GRID_W) < (best % GRID_W) ? ti : best), tiles[0])
      : tiles.reduce(
          (best, ti) => (Math.floor(ti / GRID_W) < Math.floor(best / GRID_W) ? ti : best),
          tiles[0]
        );
    const seedB = horizSplit
      ? tiles.reduce((best, ti) => ((ti % GRID_W) > (best % GRID_W) ? ti : best), tiles[0])
      : tiles.reduce(
          (best, ti) => (Math.floor(ti / GRID_W) > Math.floor(best / GRID_W) ? ti : best),
          tiles[0]
        );
    if (seedA === seedB) continue;

    // Two-source BFS balanced roughly by population so half stays close to ward u's anchor
    const owner = new Map<number, 0 | 1>([
      [seedA, 0],
      [seedB, 1],
    ]);
    const qA = [seedA];
    const qB = [seedB];
    let popA = tilePopulation(gameState.zoneArr[seedA], gameState.densityArr[seedA]);
    let popB = tilePopulation(gameState.zoneArr[seedB], gameState.densityArr[seedB]);

    while (qA.length > 0 || qB.length > 0) {
      const expandA = qA.length > 0 && (qB.length === 0 || popA <= popB);
      const q = expandA ? qA : qB;
      const side: 0 | 1 = expandA ? 0 : 1;
      const ci = q.shift()!;
      const cx = ci % GRID_W;
      const cy = Math.floor(ci / GRID_W);
      for (const [dx, dy] of BFS_DIRS) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (!inBounds(nx, ny)) continue;
        const ni = idxOf(nx, ny);
        if (!uSet.has(ni) || owner.has(ni)) continue;
        owner.set(ni, side);
        const p = tilePopulation(gameState.zoneArr[ni], gameState.densityArr[ni]);
        if (side === 0) {
          popA += p;
          qA.push(ni);
        } else {
          popB += p;
          qB.push(ni);
        }
      }
    }

    const side0 = tiles.filter((ti) => owner.get(ti) === 0);
    const side1 = tiles.filter((ti) => owner.get(ti) === 1);
    if (side0.length < 20 || side1.length < 20) continue;

    // Keep side with larger/original anchor on ward u; assign new ward to the other half
    const keepSide0 = popA >= popB;
    const carvedTiles = keepSide0 ? side1 : side0;
    const newIdx = wards.length;
    for (const ti of carvedTiles) wardArr[ti] = newIdx;

    const carvedPop = keepSide0 ? popB : popA;
    const distFromDt = Math.hypot(
      wards[u].labelX - gameState.gridW * 0.48,
      wards[u].labelY - gameState.gridH * 0.62
    );
    const newName = pickUniqueWardName(wards[u].kind, distFromDt, rng, usedNames);
    wards.push({
      id: `ward_${newIdx + 1}`,
      name: newName,
      kind: wards[u].kind,
      colorIndex: 0,
      fareZone: wards[u].fareZone,
      population: carvedPop,
      tileCount: carvedTiles.length,
      labelX: wards[u].labelX,
      labelY: wards[u].labelY,
      minX: wards[u].minX,
      minY: wards[u].minY,
      maxX: wards[u].maxX,
      maxY: wards[u].maxY,
      boundarySegments: [],
    });
    touchedWardIdx.add(u);
    touchedWardIdx.add(newIdx);
    splitCount++;
  }

  ({ lists, pops } = recomputePopAndTiles());

  alignDividedRoadBorders(wardArr, gameState.zoneArr, gameState.roadTierArr);

  const adj = buildWardAdjacency(wards.length, wardArr);
  const fixedColors: (number | null)[] = wards.map((w, idx) =>
    idx < originalCount ? w.colorIndex : null
  );
  const resolvedColors = solveFourColorGraph(wards.length, adj, fixedColors);
  const geom = computePoleAndSegments(
    wards.length,
    wardArr,
    gameState.roadTierArr,
    gameState.roadAxisArr
  );

  for (let w = 0; w < wards.length; w++) {
    const lc = geom.labelCoords[w];
    wards[w].population = pops[w];
    wards[w].tileCount = geom.tileLists[w].length;
    wards[w].colorIndex = resolvedColors[w];
    wards[w].labelX = lc.labelX;
    wards[w].labelY = lc.labelY;
    wards[w].minX = lc.minX;
    wards[w].minY = lc.minY;
    wards[w].maxX = lc.maxX;
    wards[w].maxY = lc.maxY;
    wards[w].boundarySegments = geom.boundarySegments[w];
  }

  gameState.neighbourhoods = wards;
  gameState.neighbourhoodArr = Array.from(wardArr);

  return {
    adjustedCount: touchedWardIdx.size,
    splitCount,
  };
}

export function getNeighbourhoodAtTile(
  gameState: Pick<GameState, 'neighbourhoods' | 'neighbourhoodArr'>,
  tx: number,
  ty: number
): Neighbourhood | null {
  if (!inBounds(tx, ty) || !gameState.neighbourhoods || !gameState.neighbourhoodArr) return null;
  const wIdx = gameState.neighbourhoodArr[idxOf(tx, ty)];
  if (wIdx === undefined || wIdx < 0 || wIdx >= gameState.neighbourhoods.length) return null;
  return gameState.neighbourhoods[wIdx];
}
