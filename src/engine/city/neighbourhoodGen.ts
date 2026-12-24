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
  RegionalLineGeom,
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
  getTargetFootprint,
  mergeBlocksIntoWards,
  splitLargeParcel,
  tileFootprintWeight,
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

  // Top up any mainland ward below 10% of the active scale target population (SM=2k, MD=3k, LG=4.5k)
  // with a compact road-adjacent village cluster (mix of Residential, Commercial, and Industrial).
  const minMainlandWardPop = Math.round(getTargetPopulation(scale) * 0.1);
  if (minMainlandWardPop > 0) {
    const landmarkBlockSet = new Set<number>();
    for (const p of pois || []) {
      if (p.tiles) {
        for (const t of p.tiles) {
          if (inBounds(t.x, t.y)) landmarkBlockSet.add(idxOf(t.x, t.y));
        }
      }
      if (p.rect) {
        for (let py = p.rect.y; py < p.rect.y + p.rect.h; py++) {
          for (let px = p.rect.x; px < p.rect.x + p.rect.w; px++) {
            if (inBounds(px, py)) landmarkBlockSet.add(idxOf(px, py));
          }
        }
      }
    }
    for (const mp of majorParks || []) {
      if (!mp?.rect) continue;
      for (let py = mp.rect.y; py < mp.rect.y + mp.rect.h; py++) {
        for (let px = mp.rect.x; px < mp.rect.x + mp.rect.w; px++) {
          if (inBounds(px, py)) landmarkBlockSet.add(idxOf(px, py));
        }
      }
    }
    if (universityComplex?.tiles) {
      for (const t of universityComplex.tiles) {
        if (inBounds(t.x, t.y)) landmarkBlockSet.add(idxOf(t.x, t.y));
      }
    }

    const wardTileBuckets: number[][] = Array.from({ length: wardMetas.length }, () => []);
    for (let ti = 0; ti < GRID_W * GRID_H; ti++) {
      const w = wardArr[ti];
      if (w >= 0 && w < wardMetas.length) wardTileBuckets[w].push(ti);
    }

    const isEligibleEmpty = (ti: number, wIdx: number): boolean => {
      if (wardArr[ti] !== wIdx) return false;
      if (zoneArr[ti] !== 1) return false;
      if (roadTierArr[ti] > 0) return false;
      if (regionalRowArr && regionalRowArr[ti] > 0) return false;
      if (landmarkBlockSet.has(ti)) return false;
      if (protectedTileSet && protectedTileSet.has(ti)) return false;
      return true;
    };

    const getMaxAdjRoadTier = (ti: number): number => {
      const x = ti % GRID_W;
      const y = Math.floor(ti / GRID_W);
      let best = 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nx = x + dx;
        const ny = y + dy;
        if (!inBounds(nx, ny)) continue;
        const rt = roadTierArr[idxOf(nx, ny)];
        if (rt >= 1 && rt <= 4 && rt > best) best = rt;
      }
      return best;
    };

    for (let wIdx = 0; wIdx < wardMetas.length; wIdx++) {
      const meta = wardMetas[wIdx];
      if (meta.kind === 'island' || meta.pop >= minMainlandWardPop) continue;
      const wTiles = wardTileBuckets[wIdx];
      if (wTiles.length === 0) continue;

      let sumX = 0;
      let sumY = 0;
      for (const ti of wTiles) {
        sumX += ti % GRID_W;
        sumY += Math.floor(ti / GRID_W);
      }
      const cx = sumX / wTiles.length;
      const cy = sumY / wTiles.length;

      // Pick village seed: highest-tier road-adjacent empty tile closest to ward center
      let seedTi = -1;
      let bestSeedScore = -Infinity;
      for (const ti of wTiles) {
        if (!isEligibleEmpty(ti, wIdx)) continue;
        const adjRt = getMaxAdjRoadTier(ti);
        if (adjRt <= 0) continue;
        const dist = Math.hypot((ti % GRID_W) - cx, Math.floor(ti / GRID_W) - cy);
        const score = adjRt * 14 - dist;
        if (score > bestSeedScore) {
          bestSeedScore = score;
          seedTi = ti;
        }
      }
      if (seedTi < 0) continue;

      const sx = seedTi % GRID_W;
      const sy = Math.floor(seedTi / GRID_W);
      const candidates: { ti: number; dist: number; adjRt: number }[] = [];
      for (const ti of wTiles) {
        if (!isEligibleEmpty(ti, wIdx)) continue;
        const dist = Math.hypot((ti % GRID_W) - sx, Math.floor(ti / GRID_W) - sy);
        if (dist > 18) continue;
        candidates.push({ ti, dist, adjRt: getMaxAdjRoadTier(ti) });
      }
      // Prefer road-adjacent tiles tightly clustered around the crossroads seed
      candidates.sort((a, b) => {
        const scoreA = a.dist - (a.adjRt > 0 ? 1.8 + a.adjRt * 0.25 : 0);
        const scoreB = b.dist - (b.adjRt > 0 ? 1.8 + b.adjRt * 0.25 : 0);
        return scoreA - scoreB;
      });

      const placedIndices: number[] = [];
      let placedComm = 0;
      const targetComm = Math.max(4, Math.min(9, Math.round(minMainlandWardPop / 550)));

      // Place Commercial strip along the central main road first
      for (const c of candidates) {
        if (placedComm >= targetComm || meta.pop >= minMainlandWardPop) break;
        if (c.adjRt <= 0) continue;
        zoneArr[c.ti] = 3;
        densityArr[c.ti] = 1;
        meta.pop += tilePopulation(3, 1);
        placedIndices.push(c.ti);
        placedComm++;
      }

      const placedSet = new Set(placedIndices);
      // Fill Residential core until reaching 10% target pop
      for (const c of candidates) {
        if (meta.pop >= minMainlandWardPop) break;
        if (placedSet.has(c.ti)) continue;
        const isCore = c.dist <= 3.5 && c.adjRt >= 2 && minMainlandWardPop >= 3000;
        const d = isCore ? 2 : 1;
        zoneArr[c.ti] = 2;
        densityArr[c.ti] = d;
        meta.pop += tilePopulation(2, d);
        placedSet.add(c.ti);
        placedIndices.push(c.ti);
      }

      // Place at most ONE contiguous road-adjacent light-Industrial block (2x2 or 3x2/2x3)
      // strictly separated from Residential tiles (no adjacent single-tile industrial speckles).
      const hasAdjacentResidential = (tx: number, ty: number): boolean => {
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = tx + dx;
            const ny = ty + dy;
            if (!inBounds(nx, ny)) continue;
            if (zoneArr[idxOf(nx, ny)] === 2) return true;
          }
        }
        return false;
      };
      const shapes: [number, number][] =
        minMainlandWardPop >= 4500
          ? [[3, 2], [2, 3], [2, 2]]
          : [[2, 2]];
      let bestIndBlock: { x: number; y: number; w: number; h: number; score: number } | null = null;
      for (const ti of wTiles) {
        const bx = ti % GRID_W;
        const by = Math.floor(ti / GRID_W);
        const dSeed = Math.hypot(bx - sx, by - sy);
        if (dSeed < 3 || dSeed > 24) continue;
        for (const [bw, bh] of shapes) {
          let valid = true;
          let maxRoadScore = 0;
          for (let dy = 0; dy < bh && valid; dy++) {
            for (let dx = 0; dx < bw && valid; dx++) {
              const px = bx + dx;
              const py = by + dy;
              if (!inBounds(px, py)) {
                valid = false;
                break;
              }
              const pi = idxOf(px, py);
              if (!isEligibleEmpty(pi, wIdx) || placedSet.has(pi) || hasAdjacentResidential(px, py)) {
                valid = false;
                break;
              }
              for (const [rx, ry] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
                const rnx = px + rx;
                const rny = py + ry;
                if (!inBounds(rnx, rny)) continue;
                const rt = roadTierArr[idxOf(rnx, rny)];
                if (rt === 5) maxRoadScore = Math.max(maxRoadScore, 6);
                else if (rt >= 3 && rt <= 4) maxRoadScore = Math.max(maxRoadScore, 5);
                else if (rt === 2) maxRoadScore = Math.max(maxRoadScore, 4);
                else if (rt === 1) maxRoadScore = Math.max(maxRoadScore, 2);
              }
            }
          }
          if (!valid || maxRoadScore === 0) continue;
          const score = maxRoadScore * 10 + bw * bh * 2 - Math.abs(dSeed - 8);
          if (!bestIndBlock || score > bestIndBlock.score) {
            bestIndBlock = { x: bx, y: by, w: bw, h: bh, score };
          }
        }
      }
      if (bestIndBlock) {
        for (let dy = 0; dy < bestIndBlock.h; dy++) {
          for (let dx = 0; dx < bestIndBlock.w; dx++) {
            const pi = idxOf(bestIndBlock.x + dx, bestIndBlock.y + dy);
            zoneArr[pi] = 4;
            densityArr[pi] = 1;
            placedSet.add(pi);
          }
        }
      }
    }
  }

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
  const targetFp = getTargetFootprint(targetPop);
  const wardArr = Int32Array.from(rawArr);
  const wards = existing.map((w) => ({ ...w }));
  const rng = mulberry32((gameState.seed ^ (currentYear * 4099)) >>> 0);

  // Build simple landmark group lookup so Jan 1 redraws never bisect multi-tile landmarks
  const landmarkGroupArr = new Int32Array(TOTAL_TILES).fill(-1);
  let nextGid = 0;
  const markL = (x: number, y: number, gid: number) => {
    if (!inBounds(x, y)) return;
    const ti = idxOf(x, y);
    if (gameState.zoneArr[ti] !== 0 && landmarkGroupArr[ti] < 0) landmarkGroupArr[ti] = gid;
  };
  for (const poi of gameState.pois || []) {
    if (poi.type === 'airport' || poi.type === 'ferry_terminal' || poi.type === 'lighthouse') continue;
    const hasTiles = poi.tiles && poi.tiles.length >= 2;
    const hasRect = poi.rect && poi.rect.w * poi.rect.h >= 2;
    if (!hasTiles && !hasRect && !poi.secondaryRect) continue;
    const gid = nextGid++;
    for (const t of poi.tiles || []) markL(t.x, t.y, gid);
    for (const r of [poi.rect, poi.secondaryRect]) {
      if (!r) continue;
      for (let dy = 0; dy < r.h; dy++) for (let dx = 0; dx < r.w; dx++) markL(r.x + dx, r.y + dy, gid);
    }
    if (poi.rect && poi.secondaryRect) {
      const lx0 = Math.min(poi.rect.x, poi.secondaryRect.x);
      const lx1 = Math.max(poi.rect.x + poi.rect.w - 1, poi.secondaryRect.x + poi.secondaryRect.w - 1);
      const ly0 = Math.min(poi.rect.y, poi.secondaryRect.y);
      const ly1 = Math.max(poi.rect.y + poi.rect.h - 1, poi.secondaryRect.y + poi.secondaryRect.h - 1);
      if (lx1 - lx0 <= 16 && ly1 - ly0 <= 16) {
        for (let y = ly0; y <= ly1; y++) for (let x = lx0; x <= lx1; x++) markL(x, y, gid);
      }
    }
  }
  for (const park of gameState.majorParks || []) {
    if (park.rect && park.rect.w * park.rect.h >= 4) {
      const gid = nextGid++;
      for (let dy = 0; dy < park.rect.h; dy++) {
        for (let dx = 0; dx < park.rect.w; dx++) markL(park.rect.x + dx, park.rect.y + dy, gid);
      }
    }
  }
  if (gameState.universityComplex?.tiles?.length) {
    const gid = nextGid++;
    for (const t of gameState.universityComplex.tiles) markL(t.x, t.y, gid);
  }

  const recomputePopAndTiles = () => {
    const lists: number[][] = Array.from({ length: wards.length }, () => []);
    const pops = new Array<number>(wards.length).fill(0);
    const fps = new Array<number>(wards.length).fill(0);
    for (let i = 0; i < TOTAL_TILES; i++) {
      const w = wardArr[i];
      if (w >= 0 && w < wards.length) {
        lists[w].push(i);
        pops[w] += tilePopulation(gameState.zoneArr[i], gameState.densityArr[i]);
        fps[w] += tileFootprintWeight(gameState.zoneArr[i]);
      }
    }
    for (let w = 0; w < wards.length; w++) {
      wards[w].population = pops[w];
      wards[w].tileCount = lists[w].length;
    }
    return { lists, pops, fps };
  };

  let { lists, pops, fps } = recomputePopAndTiles();
  const touchedWardIdx = new Set<number>();

  // Step 1: Localized border-block nudge from overgrown (>1.50x footprint) into adjacent smaller (<0.85x) wards
  for (let u = 0; u < wards.length; u++) {
    if (wards[u].kind === 'port' || wards[u].kind === 'island') continue;
    if (fps[u] <= targetFp * 1.5 || lists[u].length < 90) continue;

    // Partition ward u into street/arterial-aligned sub-blocks (keeping landmarks whole)
    const uSet = new Set(lists[u]);
    const subPieces = splitLargeParcel(
      lists[u],
      gameState.zoneArr,
      gameState.densityArr,
      gameState.roadTierArr,
      targetPop * 0.5,
      landmarkGroupArr
    );
    if (subPieces.length < 2) continue;

    // Try transferring up to 2 compact border pieces touching an under-target neighbour
    let transfers = 0;
    for (const piece of subPieces) {
      if (transfers >= 2 || fps[u] <= targetFp * 1.35) break;
      let piecePop = 0;
      let pieceFp = 0;
      const touchingWards = new Map<number, number>();
      for (const ti of piece) {
        piecePop += tilePopulation(gameState.zoneArr[ti], gameState.densityArr[ti]);
        pieceFp += tileFootprintWeight(gameState.zoneArr[ti]);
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
      if (pieceFp <= 0 || piece.length >= lists[u].length * 0.45) continue;

      let bestTarget = -1;
      let bestBorder = 0;
      for (const [v, shared] of touchingWards.entries()) {
        if (wards[v].kind === 'port' || wards[v].kind === 'island') continue;
        if (fps[v] >= targetFp * 0.85) continue;
        if (fps[v] + pieceFp > targetFp * 1.5) continue;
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
        fps[u] -= pieceFp;
        fps[bestTarget] += pieceFp;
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

  ({ lists, pops, fps } = recomputePopAndTiles());

  // Step 2: Split severely overgrown booming wards (> 1.90x footprint) cleanly in two
  let splitCount = 0;
  const usedNames = new Set(wards.map((w) => w.name.toLowerCase()));
  const originalCount = wards.length;

  for (let u = 0; u < originalCount; u++) {
    if (wards[u].kind === 'port' || wards[u].kind === 'island') continue;
    if (fps[u] <= targetFp * 1.9 || lists[u].length < 90) continue;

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

    // Snap any multi-tile landmark fully onto the side holding the majority of its tiles
    const gSide = new Map<number, [number, number]>();
    for (const ti of tiles) {
      const g = landmarkGroupArr[ti];
      if (g < 0) continue;
      const pair = gSide.get(g) || [0, 0];
      pair[owner.get(ti) ?? 0]++;
      gSide.set(g, pair);
    }
    for (const [ti, side] of owner.entries()) {
      const g = landmarkGroupArr[ti];
      if (g < 0) continue;
      const pair = gSide.get(g)!;
      const win: 0 | 1 = pair[0] >= pair[1] ? 0 : 1;
      if (side !== win) owner.set(ti, win);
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

  ({ lists, pops, fps } = recomputePopAndTiles());

  alignDividedRoadBorders(wardArr, gameState.zoneArr, gameState.roadTierArr);

  const adj = buildWardAdjacency(wards.length, wardArr);
  const fixedColors: (number | null)[] = wards.map((w, idx) =>
    idx < originalCount ? w.colorIndex : null
  );
  const resolvedColors = solveFourColorGraph(wards.length, adj, fixedColors);
  const regLinesForSnap: RegionalLineGeom[] | undefined = gameState.regionalLines?.length
    ? gameState.regionalLines
    : gameState.regionalPath?.length >= 2
    ? [{ path: gameState.regionalPath, stations: gameState.regionalStations || [] }]
    : undefined;
  const geom = computePoleAndSegments(
    wards.length,
    wardArr,
    gameState.roadTierArr,
    gameState.roadAxisArr,
    gameState.regionalRowArr,
    regLinesForSnap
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
