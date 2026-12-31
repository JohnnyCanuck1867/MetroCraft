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
import { computePoleAndSegments } from './neighbourhoodBoundaries';
import {
  DistrictScaleMode,
  RegionalLineGeom,
  buildWardAdjacency,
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
} from './neighbourhoodPartition';
import { topUpUnderpopulatedWards } from './neighbourhoodRebalance';

export { type DistrictScaleMode, tilePopulation } from './neighbourhoodHelpers';
export { rebalanceNeighbourhoodsJan1 } from './neighbourhoodRebalance';

export interface GenerateNeighbourhoodsInput {
  seed: number;
  dtX: number;
  dtY: number;
  zoneArr: number[];
  densityArr: number[];
  roadTierArr: number[];
  roadAxisArr?: string[];
  regionalRowArr: number[];
  regionalLines?: RegionalLineGeom[];
  portComplex?: PortComplex;
  ferryTerminals?: { x: number; y: number; name: string }[];
  pois?: POI[];
  majorParks?: { rect?: { x: number; y: number; w: number; h: number } }[];
  universityComplex?: { tiles?: { x: number; y: number }[] };
  protectedTileSet?: Set<number>;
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
    regionalLines,
    portComplex,
    ferryTerminals,
    pois,
    majorParks,
    universityComplex,
    protectedTileSet,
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
    targetPop,
    { pois, majorParks, universityTiles: universityComplex?.tiles }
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
    const portWardIdx = wardMetas.length;
    let pMinX = GRID_W;
    let pMaxX = 0;
    let pMinY = GRID_H;
    let pMaxY = 0;
    for (const ti of portTileSet) {
      wardArr[ti] = portWardIdx;
      pop += tilePopulation(zoneArr[ti], densityArr[ti]);
      const tx = ti % GRID_W;
      const ty = Math.floor(ti / GRID_W);
      if (tx < pMinX) pMinX = tx;
      if (tx > pMaxX) pMaxX = tx;
      if (ty < pMinY) pMinY = ty;
      if (ty > pMaxY) pMaxY = ty;
    }

    // Collect whole road-bounded atomic blocks wrapping the Portlands dock apron so borders
    // snap to straight streets instead of tracing jagged pixel-by-pixel developed edges.
    const touchBlocks = new Set<number>();
    for (const ti of portTileSet) {
      const cx = ti % GRID_W;
      const cy = Math.floor(ti / GRID_W);
      for (const [dx, dy] of BFS_DIRS) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (!inBounds(nx, ny)) continue;
        const ni = idxOf(nx, ny);
        const bid = blockArr[ni];
        if (bid >= 0) touchBlocks.add(bid);
      }
    }

    const candidateByDonor = new Map<number, number[]>();
    const addCandidate = (ti: number) => {
      const owner = wardArr[ti];
      if (owner < 0 || owner === portWardIdx) return;
      const list = candidateByDonor.get(owner) || [];
      list.push(ti);
      candidateByDonor.set(owner, list);
    };

    const claimedTiles = new Set<number>();
    const queueApronTile = (ti: number) => {
      if (claimedTiles.has(ti) || portTileSet.has(ti) || zoneArr[ti] === 0) return;
      claimedTiles.add(ti);
      addCandidate(ti);
    };

    // Expand across whole blocks containing waterfront residential/commercial/civic apron
    // (one ring touching the docks, plus small adjacent developed apron blocks flanking the dock width).
    const approvedBlocks = new Set<number>();
    for (const bid of touchBlocks) {
      const blk = blocks[bid];
      if (!blk) continue;
      let hasDev = false;
      let devMinY = GRID_H;
      let devMaxY = 0;
      let devMinX = GRID_W;
      let devMaxX = 0;
      for (const ti of blk.tiles) {
        const z = zoneArr[ti];
        if (z === 2 || z === 3 || z === 6) {
          hasDev = true;
          const tx = ti % GRID_W;
          const ty = Math.floor(ti / GRID_W);
          if (ty < devMinY) devMinY = ty;
          if (ty > devMaxY) devMaxY = ty;
          if (tx < devMinX) devMinX = tx;
          if (tx > devMaxX) devMaxX = tx;
        }
      }
      if (!hasDev) continue;

      if (blk.tiles.length <= 260 || blk.urbanTiles >= blk.tiles.length * 0.25) {
        // Normal street-bounded block: claim the whole block for dead-straight road edges
        approvedBlocks.add(bid);
        for (const ti of blk.tiles) queueApronTile(ti);
      } else {
        // Large mostly-empty rural concession touching the docks: square off cleanly
        // along the bounding road row just above the waterfront apron strip
        let cutTopY = Math.max(0, devMinY - 1);
        for (let y = Math.max(0, devMinY - 3); y <= devMinY; y++) {
          let roadHits = 0;
          let spanHits = 0;
          for (let x = Math.max(pMinX - 4, devMinX); x <= Math.min(pMaxX + 4, devMaxX); x++) {
            if (!inBounds(x, y)) continue;
            spanHits++;
            if (roadTierArr[idxOf(x, y)] > 0) roadHits++;
          }
          if (spanHits > 0 && roadHits >= spanHits * 0.6) {
            cutTopY = y;
            break;
          }
        }
        const cutMinX = Math.min(pMinX, devMinX);
        const cutMaxX = Math.max(pMaxX, devMaxX);
        for (const ti of blk.tiles) {
          const tx = ti % GRID_W;
          const ty = Math.floor(ti / GRID_W);
          if (ty >= cutTopY && tx >= cutMinX && tx <= cutMaxX) {
            queueApronTile(ti);
          }
        }
      }
    }

    // Apply apron transfer per donor ward; if a small donor is left empty or fragmented,
    // absorb its remaining components into their best shared-border mainland neighbour.
    const portTileList = Array.from(portTileSet);
    const emptiedWards = new Set<number>();
    for (const [donorW, tiles] of candidateByDonor.entries()) {
      const meta = wardMetas[donorW];
      if (!meta || meta.kind === 'port' || meta.kind === 'island' || emptiedWards.has(donorW)) continue;
      let movePop = 0;
      for (const ti of tiles) movePop += tilePopulation(zoneArr[ti], densityArr[ti]);
      const moveSet = new Set(tiles);
      const remainingDonorTiles: number[] = [];
      for (let ti = 0; ti < TOTAL_TILES; ti++) {
        if (wardArr[ti] === donorW && !moveSet.has(ti)) remainingDonorTiles.push(ti);
      }
      const nextPortTiles = portTileList.concat(tiles);
      for (const ti of tiles) wardArr[ti] = portWardIdx;
      const portStillOk = isWardContiguous(portWardIdx, wardArr, nextPortTiles);
      if (!portStillOk) {
        for (const ti of tiles) wardArr[ti] = donorW;
        continue;
      }

      if (remainingDonorTiles.length === 0) {
        meta.pop = 0;
        emptiedWards.add(donorW);
        pop += movePop;
        for (const ti of tiles) portTileList.push(ti);
        continue;
      }

      if (remainingDonorTiles.length >= 90 && isWardContiguous(donorW, wardArr, remainingDonorTiles)) {
        meta.pop = Math.max(0, meta.pop - movePop);
        pop += movePop;
        for (const ti of tiles) portTileList.push(ti);
        continue;
      }

      const visited = new Set<number>();
      const compAssignments: { comp: number[]; compPop: number; targetW: number }[] = [];
      for (const startTi of remainingDonorTiles) {
        if (visited.has(startTi)) continue;
        const comp: number[] = [startTi];
        const q: number[] = [startTi];
        visited.add(startTi);
        let compPop = 0;
        const adjCounts = new Map<number, number>();
        let qHead = 0;
        let touchesPort = false;
        while (qHead < q.length) {
          const ci = q[qHead++];
          compPop += tilePopulation(zoneArr[ci], densityArr[ci]);
          const cx = ci % GRID_W;
          const cy = Math.floor(ci / GRID_W);
          for (const [dx, dy] of BFS_DIRS) {
            const nx = cx + dx;
            const ny = cy + dy;
            if (!inBounds(nx, ny)) continue;
            const ni = idxOf(nx, ny);
            const nw = wardArr[ni];
            if (nw === donorW && !visited.has(ni)) {
              visited.add(ni);
              q.push(ni);
              comp.push(ni);
            } else if (nw === portWardIdx) {
              touchesPort = true;
            } else if (
              nw >= 0 &&
              nw !== donorW &&
              !emptiedWards.has(nw) &&
              wardMetas[nw]?.kind !== 'island'
            ) {
              adjCounts.set(nw, (adjCounts.get(nw) || 0) + 1);
            }
          }
        }

        // Population-proximity rule: only merge a fragmented donor sliver into an adjacent
        // mainland district when that district's population actually sits near the Portlands border.
        const PROX_RADIUS = 10;
        let cMinX = GRID_W;
        let cMaxX = 0;
        let cMinY = GRID_H;
        let cMaxY = 0;
        const borderSample: [number, number][] = [];
        for (let i = 0; i < comp.length; i++) {
          const ci = comp[i];
          const cx = ci % GRID_W;
          const cy = Math.floor(ci / GRID_W);
          if (cx < cMinX) cMinX = cx;
          if (cx > cMaxX) cMaxX = cx;
          if (cy < cMinY) cMinY = cy;
          if (cy > cMaxY) cMaxY = cy;
          if (i % 2 === 0) borderSample.push([cx, cy]);
        }
        const nearPopByCand = new Map<number, number>();
        if (adjCounts.size > 0) {
          const bx0 = Math.max(0, Math.min(cMinX, pMinX) - PROX_RADIUS);
          const bx1 = Math.min(GRID_W - 1, Math.max(cMaxX, pMaxX) + PROX_RADIUS);
          const by0 = Math.max(0, Math.min(cMinY, pMinY) - PROX_RADIUS);
          const by1 = Math.min(GRID_H - 1, Math.max(cMaxY, pMaxY) + PROX_RADIUS);
          for (let y = by0; y <= by1; y++) {
            for (let x = bx0; x <= bx1; x++) {
              const ti = idxOf(x, y);
              const nw = wardArr[ti];
              if (!adjCounts.has(nw)) continue;
              const tp = tilePopulation(zoneArr[ti], densityArr[ti]);
              if (tp <= 0) continue;
              let near = false;
              for (let k = 0; k < borderSample.length; k++) {
                if (
                  Math.abs(x - borderSample[k][0]) + Math.abs(y - borderSample[k][1]) <= PROX_RADIUS
                ) {
                  near = true;
                  break;
                }
              }
              if (!near) {
                for (let k = 0; k < portTileList.length; k += 4) {
                  const pt = portTileList[k];
                  if (
                    Math.abs(x - (pt % GRID_W)) + Math.abs(y - Math.floor(pt / GRID_W)) <=
                    PROX_RADIUS
                  ) {
                    near = true;
                    break;
                  }
                }
              }
              if (near) nearPopByCand.set(nw, (nearPopByCand.get(nw) || 0) + tp);
            }
          }
        }

        let bestProxW = -1;
        let bestProxShared = 0;
        let bestProxPop = 0;
        let bestAnyW = -1;
        let bestAnyShared = 0;
        for (const [candW, shared] of adjCounts.entries()) {
          if (shared > bestAnyShared) {
            bestAnyShared = shared;
            bestAnyW = candW;
          }
          const nearPop = nearPopByCand.get(candW) || 0;
          const candPop = wardMetas[candW]?.pop || 0;
          const qualifies = nearPop >= 500 || (candPop > 0 && nearPop / candPop >= 0.25);
          if (
            qualifies &&
            (shared > bestProxShared || (shared === bestProxShared && nearPop > bestProxPop))
          ) {
            bestProxShared = shared;
            bestProxPop = nearPop;
            bestProxW = candW;
          }
        }
        const targetW =
          bestProxW >= 0 ? bestProxW : touchesPort ? portWardIdx : bestAnyW >= 0 ? bestAnyW : portWardIdx;
        compAssignments.push({
          comp,
          compPop,
          targetW,
        });
      }

      for (const { comp, compPop, targetW } of compAssignments) {
        for (const ci of comp) {
          wardArr[ci] = targetW;
          if (targetW === portWardIdx) portTileList.push(ci);
        }
        if (targetW === portWardIdx) {
          pop += compPop;
        } else {
          wardMetas[targetW].pop += compPop;
        }
      }
      meta.pop = 0;
      emptiedWards.add(donorW);
      pop += movePop;
      for (const ti of tiles) portTileList.push(ti);
    }

    // Fill any single enclosed empty notch inside the squared Portlands bounding rectangle
    // directly adjacent to Portlands on 3+ sides so its outer edge stays crisp and flat.
    const portFillPass: { ti: number; fromW: number }[] = [];
    for (let y = Math.max(1, pMinY - 12); y <= Math.min(GRID_H - 2, pMaxY + 2); y++) {
      for (let x = Math.max(1, pMinX - 4); x <= Math.min(GRID_W - 2, pMaxX + 4); x++) {
        const ti = idxOf(x, y);
        const curW = wardArr[ti];
        if (curW < 0 || curW === portWardIdx || emptiedWards.has(curW) || zoneArr[ti] === 0) continue;
        let portSides = 0;
        for (const [dx, dy] of BFS_DIRS) {
          if (wardArr[idxOf(x + dx, y + dy)] === portWardIdx) portSides++;
        }
        if (portSides >= 3) portFillPass.push({ ti, fromW: curW });
      }
    }
    for (const { ti, fromW } of portFillPass) {
      const p = tilePopulation(zoneArr[ti], densityArr[ti]);
      wardArr[ti] = portWardIdx;
      pop += p;
      if (wardMetas[fromW]) wardMetas[fromW].pop = Math.max(0, wardMetas[fromW].pop - p);
    }

    wardMetas.push({ kind: 'port', pop });

    // Compact any emptied donor wards so every ward index stays valid and populated
    if (emptiedWards.size > 0) {
      const remap = new Int32Array(wardMetas.length).fill(-1);
      const compacted: WardMeta[] = [];
      for (let w = 0; w < wardMetas.length; w++) {
        if (emptiedWards.has(w)) continue;
        remap[w] = compacted.length;
        compacted.push(wardMetas[w]);
      }
      for (let ti = 0; ti < TOTAL_TILES; ti++) {
        const w = wardArr[ti];
        if (w >= 0 && w < remap.length) wardArr[ti] = remap[w];
      }
      wardMetas.length = 0;
      wardMetas.push(...compacted);
    }
  }

  // Separate real island neighbourhoods (>= 40 tiles) from tiny islets/sandbars (< 40 tiles)
  const MIN_ISLAND_WARD_TILES = 40;
  const filteredIslands: { tiles: number[]; meanX: number; meanY: number }[] = [];
  for (const rawIslTiles of islandComponents) {
    const islTiles = rawIslTiles.filter((ti) => !portTileSet.has(ti));
    if (islTiles.length === 0) continue;
    let sx = 0;
    let sy = 0;
    for (const ti of islTiles) {
      sx += ti % GRID_W;
      sy += Math.floor(ti / GRID_W);
    }
    filteredIslands.push({
      tiles: islTiles,
      meanX: sx / islTiles.length,
      meanY: sy / islTiles.length,
    });
  }

  const largeIslands = filteredIslands
    .filter((isl) => isl.tiles.length >= MIN_ISLAND_WARD_TILES)
    .sort((a, b) => a.meanX - b.meanX);
  const tinyIslets = filteredIslands.filter((isl) => isl.tiles.length < MIN_ISLAND_WARD_TILES);

  // Assign real islands west-to-east so cardinal names always match geographic order
  const cardinalOrder = ['West Island', 'Centre Island', 'East Island', 'Harbour Island'];
  for (let i = 0; i < largeIslands.length; i++) {
    const isl = largeIslands[i];
    const islSet = new Set(isl.tiles);
    let pop = 0;
    for (const ti of isl.tiles) pop += tilePopulation(zoneArr[ti], densityArr[ti]);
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
    // Enforce geographic west-to-east consistency whenever a dock hint uses a cardinal name
    if (largeIslands.length >= 2 && hint && /^(west|centre|center|east)\s+island$/i.test(hint)) {
      hint =
        largeIslands.length === 2
          ? i === 0
            ? 'West Island'
            : 'East Island'
          : cardinalOrder[Math.min(i, cardinalOrder.length - 1)];
    }
    const wIdx = wardMetas.length;
    wardMetas.push({ kind: 'island', pop, islandHint: hint });
    for (const ti of isl.tiles) wardArr[ti] = wIdx;
  }

  // Merge tiny islets (< 40 tiles) into whichever larger island or mainland neighbourhood is closest
  for (const islet of tinyIslets) {
    let bestW = -1;
    let bestDistSq = Infinity;
    for (let ti = 0; ti < TOTAL_TILES; ti++) {
      const w = wardArr[ti];
      if (w < 0) continue;
      const tx = ti % GRID_W;
      const ty = Math.floor(ti / GRID_W);
      const dx = tx - islet.meanX;
      const dy = ty - islet.meanY;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestDistSq) {
        bestDistSq = d2;
        bestW = w;
      }
    }
    if (bestW >= 0) {
      let isletPop = 0;
      for (const ti of islet.tiles) {
        wardArr[ti] = bestW;
        isletPop += tilePopulation(zoneArr[ti], densityArr[ti]);
      }
      wardMetas[bestW].pop += isletPop;
    } else {
      let pop = 0;
      for (const ti of islet.tiles) pop += tilePopulation(zoneArr[ti], densityArr[ti]);
      const wIdx = wardMetas.length;
      wardMetas.push({ kind: 'island', pop });
      for (const ti of islet.tiles) wardArr[ti] = wIdx;
    }
  }

  alignDividedRoadBorders(wardArr, zoneArr, roadTierArr);

  topUpUnderpopulatedWards({
    scale,
    wardArr,
    wardMetas,
    zoneArr,
    densityArr,
    roadTierArr,
    regionalRowArr,
    pois,
    majorParks,
    universityComplex,
    protectedTileSet,
  });

  const totalWards = wardMetas.length;
  const adj = buildWardAdjacency(totalWards, wardArr);
  const colors = solveFourColorGraph(totalWards, adj);
  const geom = computePoleAndSegments(
    totalWards,
    wardArr,
    roadTierArr,
    roadAxisArr,
    regionalRowArr,
    regionalLines
  );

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
