import { GRID_H, GRID_W, POI, TOTAL_TILES, TileCoord } from '../../types/game';
import { BFS_DIRS, idxOf, inBounds } from './genHelpers';
import { tilePopulation } from './neighbourhoodHelpers';

export interface AtomicBlock {
  id: number;
  tiles: number[];
  pop: number;
  urbanTiles: number;
  emptyTiles: number;
  footprint: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  hasLandmark: boolean;
}

export interface LandmarkProtectInput {
  pois?: POI[];
  majorParks?: { rect?: { x: number; y: number; w: number; h: number } }[];
  universityTiles?: TileCoord[];
}

interface MergeEdge {
  sharedEdges: number;
  highwayCrossEdges: number;
}

const isDevelopedZone = (z: number): boolean => z === 2 || z === 3 || z === 4 || z === 6;

export const tileFootprintWeight = (z: number): number => (isDevelopedZone(z) ? 1.0 : 0.4);

export function getTargetFootprint(targetPop: number): number {
  if (targetPop <= 22000) return 380;
  if (targetPop >= 40000) return 700;
  return 520;
}

function buildLandmarkGroupMap(
  zoneArr: number[],
  mainlandMask: Uint8Array,
  portTileSet: Set<number>,
  input?: LandmarkProtectInput
): Int32Array {
  const groupArr = new Int32Array(TOTAL_TILES).fill(-1);
  if (!input) return groupArr;

  let nextGid = 0;
  const stampTile = (x: number, y: number, gid: number) => {
    if (!inBounds(x, y)) return;
    const ti = idxOf(x, y);
    if (mainlandMask[ti] !== 1 || zoneArr[ti] === 0 || portTileSet.has(ti)) return;
    if (groupArr[ti] < 0) groupArr[ti] = gid;
  };
  const stampRect = (r: { x: number; y: number; w: number; h: number }, gid: number) => {
    for (let dy = 0; dy < r.h; dy++) {
      for (let dx = 0; dx < r.w; dx++) {
        stampTile(r.x + dx, r.y + dy, gid);
      }
    }
  };

  for (const poi of input.pois || []) {
    if (poi.type === 'airport' || poi.type === 'ferry_terminal' || poi.type === 'lighthouse') {
      continue;
    }
    const hasTiles = poi.tiles && poi.tiles.length >= 2;
    const hasRect = poi.rect && poi.rect.w * poi.rect.h >= 2;
    const hasSec = Boolean(poi.secondaryRect);
    if (!hasTiles && !hasRect && !hasSec) continue;

    const gid = nextGid++;
    if (poi.tiles) {
      for (const t of poi.tiles) stampTile(t.x, t.y, gid);
    }
    if (poi.rect) stampRect(poi.rect, gid);
    if (poi.secondaryRect) {
      stampRect(poi.secondaryRect, gid);
      // Include the local dividing street strip between twin-block landmarks (e.g. Historic Market)
      if (poi.rect) {
        const minX = Math.min(poi.rect.x, poi.secondaryRect.x);
        const maxX = Math.max(
          poi.rect.x + poi.rect.w - 1,
          poi.secondaryRect.x + poi.secondaryRect.w - 1
        );
        const minY = Math.min(poi.rect.y, poi.secondaryRect.y);
        const maxY = Math.max(
          poi.rect.y + poi.rect.h - 1,
          poi.secondaryRect.y + poi.secondaryRect.h - 1
        );
        if (maxX - minX <= 16 && maxY - minY <= 16) {
          for (let y = minY; y <= maxY; y++) {
            for (let x = minX; x <= maxX; x++) {
              stampTile(x, y, gid);
            }
          }
        }
      }
    }
  }

  for (const park of input.majorParks || []) {
    if (park.rect && park.rect.w * park.rect.h >= 4) {
      stampRect(park.rect, nextGid++);
    }
  }

  if (input.universityTiles && input.universityTiles.length >= 2) {
    const gid = nextGid++;
    for (const t of input.universityTiles) stampTile(t.x, t.y, gid);
  }

  return groupArr;
}

export function extractIslandComponents(
  zoneArr: number[],
  roadTierArr: number[],
  dtX: number,
  dtY: number
): { mainlandMask: Uint8Array; islandComponents: number[][] } {
  // Traverse both land (zone !== 0) and river road bridges (roadTier > 0) so West/East riverbanks
  // belong to one contiguous mainland while ferry-only offshore islands stay isolated.
  const compId = new Int32Array(TOTAL_TILES).fill(-1);
  const components: number[][] = [];
  const queue: number[] = [];

  for (let i = 0; i < TOTAL_TILES; i++) {
    if ((zoneArr[i] === 0 && roadTierArr[i] === 0) || compId[i] !== -1) continue;
    const cid = components.length;
    const tiles: number[] = [];
    compId[i] = cid;
    queue.length = 0;
    queue.push(i);
    let head = 0;
    while (head < queue.length) {
      const ci = queue[head++];
      if (zoneArr[ci] !== 0) tiles.push(ci);
      const cx = ci % GRID_W;
      const cy = Math.floor(ci / GRID_W);
      for (const [dx, dy] of BFS_DIRS) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (!inBounds(nx, ny)) continue;
        const ni = idxOf(nx, ny);
        if ((zoneArr[ni] !== 0 || roadTierArr[ni] > 0) && compId[ni] === -1) {
          compId[ni] = cid;
          queue.push(ni);
        }
      }
    }
    components.push(tiles);
  }

  let mainlandCid = inBounds(dtX, dtY) ? compId[idxOf(dtX, dtY)] : -1;
  if (mainlandCid < 0) {
    let bestLen = -1;
    for (let c = 0; c < components.length; c++) {
      if (components[c].length > bestLen) {
        bestLen = components[c].length;
        mainlandCid = c;
      }
    }
  }

  const mainlandMask = new Uint8Array(TOTAL_TILES);
  const islandComponents: number[][] = [];
  for (let c = 0; c < components.length; c++) {
    if (c === mainlandCid) {
      for (const ti of components[c]) mainlandMask[ti] = 1;
    } else if (components[c].length > 0) {
      islandComponents.push(components[c]);
    }
  }

  return { mainlandMask, islandComponents };
}

function keepLandmarksWholeAcrossParts(parts: number[][], landmarkGroupArr?: Int32Array): number[][] {
  if (!landmarkGroupArr || parts.length < 2) return parts;
  const gToCounts = new Map<number, Map<number, number>>();
  for (let p = 0; p < parts.length; p++) {
    for (const ti of parts[p]) {
      const g = landmarkGroupArr[ti];
      if (g < 0) continue;
      let m = gToCounts.get(g);
      if (!m) {
        m = new Map();
        gToCounts.set(g, m);
      }
      m.set(p, (m.get(p) || 0) + 1);
    }
  }
  const gToWinner = new Map<number, number>();
  for (const [g, m] of gToCounts.entries()) {
    if (m.size <= 1) continue;
    let bestP = 0;
    let bestC = -1;
    for (const [p, c] of m.entries()) {
      if (c > bestC) {
        bestC = c;
        bestP = p;
      }
    }
    gToWinner.set(g, bestP);
  }
  if (gToWinner.size === 0) return parts;

  const out: number[][] = parts.map(() => []);
  for (let p = 0; p < parts.length; p++) {
    for (const ti of parts[p]) {
      const g = landmarkGroupArr[ti];
      const winner = g >= 0 ? gToWinner.get(g) : undefined;
      out[winner !== undefined ? winner : p].push(ti);
    }
  }
  return out.filter((arr) => arr.length > 0);
}

export function splitLargeParcel(
  tiles: number[],
  zoneArr: number[],
  densityArr: number[],
  roadTierArr: number[],
  targetPop: number,
  landmarkGroupArr?: Int32Array
): number[][] {
  const targetFp = getTargetFootprint(targetPop);
  const results: number[][] = [];
  void densityArr;

  const splitRecursive = (sub: number[], depth: number) => {
    let fp = 0;
    let minX = GRID_W;
    let maxX = 0;
    let minY = GRID_H;
    let maxY = 0;
    for (const ti of sub) {
      fp += tileFootprintWeight(zoneArr[ti]);
      const x = ti % GRID_W;
      const y = Math.floor(ti / GRID_W);
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }

    const needsSplit =
      depth < 5 && ((fp > targetFp * 1.15 && sub.length >= 64) || sub.length > 760);
    if (!needsSplit) {
      results.push(sub);
      return;
    }

    const subSet = new Set(sub);
    // Try splitting by major collectors (Tier >= 2) first, then local streets (Tier >= 1)
    for (const minRoadTier of [2, 1]) {
      const localComp = new Map<number, number>();
      const parts: number[][] = [];
      const roadTiles: number[] = [];
      const q: number[] = [];
      for (const ti of sub) {
        if (roadTierArr[ti] >= minRoadTier) {
          roadTiles.push(ti);
          continue;
        }
        if (localComp.has(ti)) continue;
        const pid = parts.length;
        const pTiles: number[] = [];
        localComp.set(ti, pid);
        q.length = 0;
        q.push(ti);
        let head = 0;
        while (head < q.length) {
          const ci = q[head++];
          pTiles.push(ci);
          const cx = ci % GRID_W;
          const cy = Math.floor(ci / GRID_W);
          for (const [dx, dy] of BFS_DIRS) {
            const nx = cx + dx;
            const ny = cy + dy;
            if (!inBounds(nx, ny)) continue;
            const ni = idxOf(nx, ny);
            if (!subSet.has(ni) || roadTierArr[ni] >= minRoadTier || localComp.has(ni)) continue;
            localComp.set(ni, pid);
            q.push(ni);
          }
        }
        parts.push(pTiles);
      }

      if (parts.length >= 2) {
        const bfsQ: number[] = [];
        for (const [ti] of localComp) bfsQ.push(ti);
        let bHead = 0;
        while (bHead < bfsQ.length) {
          const ci = bfsQ[bHead++];
          const pid = localComp.get(ci)!;
          const cx = ci % GRID_W;
          const cy = Math.floor(ci / GRID_W);
          for (const [dx, dy] of BFS_DIRS) {
            const nx = cx + dx;
            const ny = cy + dy;
            if (!inBounds(nx, ny)) continue;
            const ni = idxOf(nx, ny);
            if (!subSet.has(ni) || localComp.has(ni)) continue;
            localComp.set(ni, pid);
            parts[pid].push(ni);
            bfsQ.push(ni);
          }
        }
        for (const ti of roadTiles) {
          if (!localComp.has(ti)) parts[0].push(ti);
        }
        const nonEmpty = keepLandmarksWholeAcrossParts(
          parts.filter((p) => p.length > 0),
          landmarkGroupArr
        );
        if (nonEmpty.length >= 2) {
          for (const part of nonEmpty) {
            splitRecursive(part, depth + 1);
          }
          return;
        }
      }
    }

    // Clean straight geographic bisection fallback for large unroaded rural concessions
    const spanX = maxX - minX;
    const spanY = maxY - minY;
    const cutVertical = spanX >= spanY;
    const mid = cutVertical ? (minX + maxX) / 2 : (minY + maxY) / 2;
    const left: number[] = [];
    const right: number[] = [];
    for (const ti of sub) {
      const coord = cutVertical ? ti % GRID_W : Math.floor(ti / GRID_W);
      if (coord <= mid) left.push(ti);
      else right.push(ti);
    }
    const balanced = keepLandmarksWholeAcrossParts(
      [left, right].filter((p) => p.length > 0),
      landmarkGroupArr
    );
    if (balanced.length >= 2) {
      for (const part of balanced) splitRecursive(part, depth + 1);
    } else {
      results.push(sub);
    }
  };

  splitRecursive(tiles, 0);
  return results.filter((p) => p.length > 0);
}

export function buildMainlandAtomicBlocks(
  zoneArr: number[],
  densityArr: number[],
  roadTierArr: number[],
  regionalRowArr: number[],
  mainlandMask: Uint8Array,
  portTileSet: Set<number>,
  targetPop: number,
  landmarks?: LandmarkProtectInput
): { blockArr: Int32Array; blocks: AtomicBlock[] } {
  const blockArr = new Int32Array(TOTAL_TILES).fill(-1);
  const rawParcels: number[][] = [];
  const queue: number[] = [];
  const landmarkGroupArr = buildLandmarkGroupMap(zoneArr, mainlandMask, portTileSet, landmarks);

  const isMainlandCandidate = (ti: number) =>
    mainlandMask[ti] === 1 && zoneArr[ti] !== 0 && !portTileSet.has(ti);

  const isPrimaryBarrier = (ti: number) =>
    landmarkGroupArr[ti] < 0 && (regionalRowArr[ti] > 0 || roadTierArr[ti] >= 3);

  // Flood fill contiguous parcels avoiding primary barriers (protected landmarks bridge across streets)
  for (let i = 0; i < TOTAL_TILES; i++) {
    if (!isMainlandCandidate(i) || isPrimaryBarrier(i) || blockArr[i] !== -1) continue;
    const pid = rawParcels.length;
    const tiles: number[] = [];
    blockArr[i] = pid;
    queue.length = 0;
    queue.push(i);
    let head = 0;
    while (head < queue.length) {
      const ci = queue[head++];
      tiles.push(ci);
      const cx = ci % GRID_W;
      const cy = Math.floor(ci / GRID_W);
      for (const [dx, dy] of BFS_DIRS) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (!inBounds(nx, ny)) continue;
        const ni = idxOf(nx, ny);
        if (!isMainlandCandidate(ni) || isPrimaryBarrier(ni) || blockArr[ni] !== -1) continue;
        blockArr[ni] = pid;
        queue.push(ni);
      }
    }
    rawParcels.push(tiles);
  }

  // Split oversized parcels along collectors/locals/straight geographic cut (keeping landmarks intact)
  const refinedParcels: number[][] = [];
  blockArr.fill(-1);
  for (const parcel of rawParcels) {
    const pieces = splitLargeParcel(
      parcel,
      zoneArr,
      densityArr,
      roadTierArr,
      targetPop,
      landmarkGroupArr
    );
    for (const piece of pieces) {
      const bid = refinedParcels.length;
      refinedParcels.push(piece);
      for (const ti of piece) blockArr[ti] = bid;
    }
  }

  // Assign primary barrier land tiles via multi-source BFS outward so road medians divide cleanly
  const barrierQ: number[] = [];
  for (let i = 0; i < TOTAL_TILES; i++) {
    if (blockArr[i] >= 0) barrierQ.push(i);
  }
  let bHead = 0;
  while (bHead < barrierQ.length) {
    const ci = barrierQ[bHead++];
    const bid = blockArr[ci];
    const cx = ci % GRID_W;
    const cy = Math.floor(ci / GRID_W);
    for (const [dx, dy] of BFS_DIRS) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (!inBounds(nx, ny)) continue;
      const ni = idxOf(nx, ny);
      if (!isMainlandCandidate(ni) || blockArr[ni] !== -1) continue;
      blockArr[ni] = bid;
      refinedParcels[bid].push(ni);
      barrierQ.push(ni);
    }
  }

  // Any completely isolated mainland barrier component gets its own atomic block
  for (let i = 0; i < TOTAL_TILES; i++) {
    if (!isMainlandCandidate(i) || blockArr[i] !== -1) continue;
    const bid = refinedParcels.length;
    const iso: number[] = [];
    blockArr[i] = bid;
    queue.length = 0;
    queue.push(i);
    let head = 0;
    while (head < queue.length) {
      const ci = queue[head++];
      iso.push(ci);
      const cx = ci % GRID_W;
      const cy = Math.floor(ci / GRID_W);
      for (const [dx, dy] of BFS_DIRS) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (!inBounds(nx, ny)) continue;
        const ni = idxOf(nx, ny);
        if (!isMainlandCandidate(ni) || blockArr[ni] !== -1) continue;
        blockArr[ni] = bid;
        queue.push(ni);
      }
    }
    refinedParcels.push(iso);
  }

  // Fuse any blocks that still share tiles of the same protected landmark (e.g. twin-block Historic Market)
  const parentB = new Int32Array(refinedParcels.length);
  for (let i = 0; i < parentB.length; i++) parentB[i] = i;
  const findB = (x: number): number => {
    let r = x;
    while (parentB[r] !== r) r = parentB[r];
    while (parentB[x] !== r) {
      const p = parentB[x];
      parentB[x] = r;
      x = p;
    }
    return r;
  };
  const firstBlockForGroup = new Map<number, number>();
  for (let ti = 0; ti < TOTAL_TILES; ti++) {
    const gid = landmarkGroupArr[ti];
    const bid = blockArr[ti];
    if (gid < 0 || bid < 0) continue;
    const prev = firstBlockForGroup.get(gid);
    if (prev === undefined) {
      firstBlockForGroup.set(gid, findB(bid));
    } else {
      const ra = findB(prev);
      const rb = findB(bid);
      if (ra !== rb) parentB[rb] = ra;
    }
  }
  const mergedParcelMap = new Map<number, number[]>();
  for (let i = 0; i < refinedParcels.length; i++) {
    const root = findB(i);
    let arr = mergedParcelMap.get(root);
    if (!arr) {
      arr = [];
      mergedParcelMap.set(root, arr);
    }
    for (const ti of refinedParcels[i]) {
      arr.push(ti);
      blockArr[ti] = root;
    }
  }

  // Enforce single connected component per block (while keeping fused landmark groups whole)
  const finalBlocks: AtomicBlock[] = [];
  const finalBlockArr = new Int32Array(TOTAL_TILES).fill(-1);
  const visited = new Uint8Array(TOTAL_TILES);
  for (const raw of mergedParcelMap.values()) {
    for (const start of raw) {
      if (visited[start]) continue;
      const originBid = blockArr[start];
      const bid = finalBlocks.length;
      const comp: number[] = [];
      let pop = 0;
      let urbanTiles = 0;
      let footprint = 0;
      let minX = GRID_W;
      let maxX = 0;
      let minY = GRID_H;
      let maxY = 0;
      let hasLandmark = false;
      visited[start] = 1;
      queue.length = 0;
      queue.push(start);
      let head = 0;
      while (head < queue.length) {
        const ci = queue[head++];
        comp.push(ci);
        finalBlockArr[ci] = bid;
        const z = zoneArr[ci];
        pop += tilePopulation(z, densityArr[ci]);
        if (isDevelopedZone(z)) urbanTiles++;
        footprint += tileFootprintWeight(z);
        if (landmarkGroupArr[ci] >= 0) hasLandmark = true;
        const cx = ci % GRID_W;
        const cy = Math.floor(ci / GRID_W);
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;
        for (const [dx, dy] of BFS_DIRS) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (!inBounds(nx, ny)) continue;
          const ni = idxOf(nx, ny);
          if (!visited[ni] && blockArr[ni] === originBid) {
            visited[ni] = 1;
            queue.push(ni);
          }
        }
      }
      finalBlocks.push({
        id: bid,
        tiles: comp,
        pop,
        urbanTiles,
        emptyTiles: Math.max(0, comp.length - urbanTiles),
        footprint,
        minX,
        maxX,
        minY,
        maxY,
        hasLandmark,
      });
    }
  }

  return { blockArr: finalBlockArr, blocks: finalBlocks };
}

function shapeCompactness(
  tileCount: number,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number
): { fill: number; aspect: number; score: number } {
  const spanX = Math.max(1, maxX - minX + 1);
  const spanY = Math.max(1, maxY - minY + 1);
  const fill = tileCount / Math.max(1, spanX * spanY);
  const aspect = Math.max(spanX, spanY) / Math.min(spanX, spanY);
  const score = fill * 3.0 - Math.max(0, aspect - 1.6) * 1.15;
  return { fill, aspect, score };
}

export function mergeBlocksIntoWards(
  blocks: AtomicBlock[],
  blockArr: Int32Array,
  roadTierArr: number[],
  regionalRowArr: number[],
  targetPop: number
): { wardArr: Int32Array; wardTilesList: number[][]; wardPops: number[]; wardUrban: number[] } {
  const n = blocks.length;
  const targetFp = getTargetFootprint(targetPop);
  const maxFp = targetFp * 1.5; // ±50% planning district tolerance
  const minFp = targetFp * 0.5;

  const parent = new Int32Array(n);
  const wPop = new Float64Array(n);
  const wFp = new Float64Array(n);
  const wUrban = new Int32Array(n);
  const wTileCount = new Int32Array(n);
  const wMinX = new Int32Array(n);
  const wMaxX = new Int32Array(n);
  const wMinY = new Int32Array(n);
  const wMaxY = new Int32Array(n);
  const alive = new Uint8Array(n).fill(1);
  const adj = Array.from({ length: n }, () => new Map<number, MergeEdge>());

  for (let i = 0; i < n; i++) {
    parent[i] = i;
    wPop[i] = blocks[i].pop;
    wFp[i] = blocks[i].footprint;
    wUrban[i] = blocks[i].urbanTiles;
    wTileCount[i] = blocks[i].tiles.length;
    wMinX[i] = blocks[i].minX;
    wMaxX[i] = blocks[i].maxX;
    wMinY[i] = blocks[i].minY;
    wMaxY[i] = blocks[i].maxY;
  }

  const find = (x: number): number => {
    let r = x;
    while (parent[r] !== r) r = parent[r];
    while (parent[x] !== r) {
      const p = parent[x];
      parent[x] = r;
      x = p;
    }
    return r;
  };

  for (let y = 0; y < GRID_H; y++) {
    for (let x = 0; x < GRID_W; x++) {
      const ti = idxOf(x, y);
      const a = blockArr[ti];
      if (a < 0) continue;
      if (x + 1 < GRID_W) {
        const ni = idxOf(x + 1, y);
        const b = blockArr[ni];
        if (b >= 0 && a !== b) {
          const isHwy =
            roadTierArr[ti] === 5 ||
            roadTierArr[ni] === 5 ||
            regionalRowArr[ti] > 0 ||
            regionalRowArr[ni] > 0;
          const ea = adj[a].get(b) || { sharedEdges: 0, highwayCrossEdges: 0 };
          ea.sharedEdges++;
          if (isHwy) ea.highwayCrossEdges++;
          adj[a].set(b, ea);
          const eb = adj[b].get(a) || { sharedEdges: 0, highwayCrossEdges: 0 };
          eb.sharedEdges++;
          if (isHwy) eb.highwayCrossEdges++;
          adj[b].set(a, eb);
        }
      }
      if (y + 1 < GRID_H) {
        const ni = idxOf(x, y + 1);
        const b = blockArr[ni];
        if (b >= 0 && a !== b) {
          const isHwy =
            roadTierArr[ti] === 5 ||
            roadTierArr[ni] === 5 ||
            regionalRowArr[ti] > 0 ||
            regionalRowArr[ni] > 0;
          const ea = adj[a].get(b) || { sharedEdges: 0, highwayCrossEdges: 0 };
          ea.sharedEdges++;
          if (isHwy) ea.highwayCrossEdges++;
          adj[a].set(b, ea);
          const eb = adj[b].get(a) || { sharedEdges: 0, highwayCrossEdges: 0 };
          eb.sharedEdges++;
          if (isHwy) eb.highwayCrossEdges++;
          adj[b].set(a, eb);
        }
      }
    }
  }

  const mergeInto = (keep: number, drop: number) => {
    parent[drop] = keep;
    alive[drop] = 0;
    wPop[keep] += wPop[drop];
    wFp[keep] += wFp[drop];
    wUrban[keep] += wUrban[drop];
    wTileCount[keep] += wTileCount[drop];
    if (wMinX[drop] < wMinX[keep]) wMinX[keep] = wMinX[drop];
    if (wMaxX[drop] > wMaxX[keep]) wMaxX[keep] = wMaxX[drop];
    if (wMinY[drop] < wMinY[keep]) wMinY[keep] = wMinY[drop];
    if (wMaxY[drop] > wMaxY[keep]) wMaxY[keep] = wMaxY[drop];
    for (const [nb, edge] of adj[drop].entries()) {
      adj[nb].delete(drop);
      if (nb === keep) continue;
      const curK = adj[keep].get(nb) || { sharedEdges: 0, highwayCrossEdges: 0 };
      curK.sharedEdges += edge.sharedEdges;
      curK.highwayCrossEdges += edge.highwayCrossEdges;
      adj[keep].set(nb, curK);
      adj[nb].set(keep, { ...curK });
    }
    adj[keep].delete(keep);
    adj[drop].clear();
  };

  // Pass 1: Compactness-first planning district merging with ±50% built-up footprint tolerance
  let merged = true;
  while (merged) {
    merged = false;
    const order: number[] = [];
    for (let i = 0; i < n; i++) {
      if (alive[i]) order.push(i);
    }
    order.sort((a, b) => {
      if (wFp[a] !== wFp[b]) return wFp[a] - wFp[b];
      return wTileCount[a] - wTileCount[b];
    });

    for (const u of order) {
      if (!alive[u]) continue;
      const isTiny = wTileCount[u] < 95 || wFp[u] < minFp * 0.85;
      if (wFp[u] >= targetFp * 0.8 && !isTiny) continue;

      const uUrbanRatio = wUrban[u] / Math.max(1, wTileCount[u]);
      let bestV = -1;
      let bestScore = -Infinity;
      for (const [v, edge] of adj[u].entries()) {
        if (!alive[v]) continue;
        const combFp = wFp[u] + wFp[v];
        const combTiles = wTileCount[u] + wTileCount[v];
        if (!isTiny && combFp > maxFp) continue;
        if (isTiny && combFp > targetFp * 1.75) continue;

        const cMinX = wMinX[u] < wMinX[v] ? wMinX[u] : wMinX[v];
        const cMaxX = wMaxX[u] > wMaxX[v] ? wMaxX[u] : wMaxX[v];
        const cMinY = wMinY[u] < wMinY[v] ? wMinY[u] : wMinY[v];
        const cMaxY = wMaxY[u] > wMaxY[v] ? wMaxY[u] : wMaxY[v];
        const { score: compactScore } = shapeCompactness(combTiles, cMinX, cMaxX, cMinY, cMaxY);

        const edgeRatio = edge.sharedEdges / Math.sqrt(Math.max(1, combTiles));
        const fpFit = 1 - Math.abs(combFp - targetFp) / targetFp;
        const overflowPenalty = combFp > maxFp ? (combFp - maxFp) / targetFp * -3.0 : 0;

        const vUrbanRatio = wUrban[v] / Math.max(1, wTileCount[v]);
        const urbanDiff = Math.abs(uUrbanRatio - vUrbanRatio);
        // Continuous density affinity keeps small developed spillovers with developed neighbours
        const charAffinity = (1 - urbanDiff) * 1.45 - urbanDiff * 0.9;
        const hwyPenalty =
          edge.highwayCrossEdges >= edge.sharedEdges * 0.55 && !isTiny ? -4.8 : 0;

        const score =
          compactScore * 1.55 +
          edgeRatio * 1.05 +
          fpFit * 0.8 +
          charAffinity +
          overflowPenalty +
          hwyPenalty;

        if (score > bestScore) {
          bestScore = score;
          bestV = v;
        }
      }
      if (bestV >= 0) {
        mergeInto(bestV, u);
        merged = true;
        break;
      }
    }
  }

  // Pass 2: Absorb only truly tiny slivers or tiny-footprint leftovers (no rigid political pop floor)
  let absorbed = true;
  while (absorbed) {
    absorbed = false;
    for (let u = 0; u < n; u++) {
      if (!alive[u]) continue;
      if (wTileCount[u] >= 90 && wFp[u] >= targetFp * 0.42) continue;

      const uUrbanRatio = wUrban[u] / Math.max(1, wTileCount[u]);
      let bestV = -1;
      let bestScore = -Infinity;
      for (const [v, edge] of adj[u].entries()) {
        if (!alive[v]) continue;
        const combFp = wFp[u] + wFp[v];
        const combTiles = wTileCount[u] + wTileCount[v];
        const cMinX = wMinX[u] < wMinX[v] ? wMinX[u] : wMinX[v];
        const cMaxX = wMaxX[u] > wMaxX[v] ? wMaxX[u] : wMaxX[v];
        const cMinY = wMinY[u] < wMinY[v] ? wMinY[u] : wMinY[v];
        const cMaxY = wMaxY[u] > wMaxY[v] ? wMaxY[u] : wMaxY[v];
        const { score: compactScore } = shapeCompactness(combTiles, cMinX, cMaxX, cMinY, cMaxY);

        const vUrbanRatio = wUrban[v] / Math.max(1, wTileCount[v]);
        const urbanDiff = Math.abs(uUrbanRatio - vUrbanRatio);
        const charBonus = (1 - urbanDiff) * 3.5 - urbanDiff * 2.2;
        const overPenalty = Math.max(0, combFp - maxFp) / targetFp * 6.0;
        const score =
          edge.sharedEdges * 0.35 +
          compactScore * 4.5 +
          charBonus -
          overPenalty -
          edge.highwayCrossEdges * 0.4;
        if (score > bestScore) {
          bestScore = score;
          bestV = v;
        }
      }
      if (bestV >= 0) {
        mergeInto(bestV, u);
        absorbed = true;
        break;
      }
    }
  }

  // Pass 3: Shape-safe suburban/rural empty-land balance
  // Transfers whole predominantly-empty blocks only when both wards hold >= 150 empty tiles,
  // differ by > 180 empty tiles, share no highway/rail barrier, and compactness stays healthy.
  const blockOwner = new Int32Array(n);
  const blockEmpty = new Int32Array(n);
  for (let b = 0; b < n; b++) {
    blockOwner[b] = find(b);
    blockEmpty[b] = blocks[b].emptyTiles;
  }

  const blockAdj: Map<number, MergeEdge>[] = Array.from({ length: n }, () => new Map());
  for (let y = 0; y < GRID_H; y++) {
    for (let x = 0; x < GRID_W; x++) {
      const ti = idxOf(x, y);
      const a = blockArr[ti];
      if (a < 0) continue;
      const nbs = [
        x + 1 < GRID_W ? idxOf(x + 1, y) : -1,
        y + 1 < GRID_H ? idxOf(x, y + 1) : -1,
      ];
      for (const ni of nbs) {
        if (ni < 0) continue;
        const b = blockArr[ni];
        if (b >= 0 && a !== b) {
          const isHwy =
            roadTierArr[ti] === 5 ||
            roadTierArr[ni] === 5 ||
            regionalRowArr[ti] > 0 ||
            regionalRowArr[ni] > 0;
          const ea = blockAdj[a].get(b) || { sharedEdges: 0, highwayCrossEdges: 0 };
          ea.sharedEdges++;
          if (isHwy) ea.highwayCrossEdges++;
          blockAdj[a].set(b, ea);
          const eb = blockAdj[b].get(a) || { sharedEdges: 0, highwayCrossEdges: 0 };
          eb.sharedEdges++;
          if (isHwy) eb.highwayCrossEdges++;
          blockAdj[b].set(a, eb);
        }
      }
    }
  }

  const wardBlocks = new Map<number, Set<number>>();
  const wardEmpty = new Map<number, number>();
  for (let b = 0; b < n; b++) {
    const r = blockOwner[b];
    if (!wardBlocks.has(r)) {
      wardBlocks.set(r, new Set());
      wardEmpty.set(r, 0);
    }
    wardBlocks.get(r)!.add(b);
    wardEmpty.set(r, (wardEmpty.get(r) || 0) + blockEmpty[b]);
  }

  const computeWardBounds = (owner: number, excludeBlock = -1, addBlock = -1) => {
    let minX = GRID_W;
    let maxX = 0;
    let minY = GRID_H;
    let maxY = 0;
    let count = 0;
    const set = wardBlocks.get(owner);
    if (set) {
      for (const bid of set) {
        if (bid === excludeBlock) continue;
        const blk = blocks[bid];
        count += blk.tiles.length;
        if (blk.minX < minX) minX = blk.minX;
        if (blk.maxX > maxX) maxX = blk.maxX;
        if (blk.minY < minY) minY = blk.minY;
        if (blk.maxY > maxY) maxY = blk.maxY;
      }
    }
    if (addBlock >= 0) {
      const blk = blocks[addBlock];
      count += blk.tiles.length;
      if (blk.minX < minX) minX = blk.minX;
      if (blk.maxX > maxX) maxX = blk.maxX;
      if (blk.minY < minY) minY = blk.minY;
      if (blk.maxY > maxY) maxY = blk.maxY;
    }
    return shapeCompactness(count, minX, maxX, minY, maxY);
  };

  const isWardBlockSetContiguous = (owner: number, excludeBlock: number): boolean => {
    const set = wardBlocks.get(owner);
    if (!set || set.size <= 2) return set ? set.size === 2 : false;
    let start = -1;
    for (const bid of set) {
      if (bid !== excludeBlock) {
        start = bid;
        break;
      }
    }
    if (start < 0) return false;
    const seen = new Set<number>([start]);
    const q = [start];
    let head = 0;
    while (head < q.length) {
      const curr = q[head++];
      for (const nb of blockAdj[curr].keys()) {
        if (nb !== excludeBlock && set.has(nb) && !seen.has(nb)) {
          seen.add(nb);
          q.push(nb);
        }
      }
    }
    return seen.size === set.size - 1;
  };

  for (let step = 0; step < 30; step++) {
    let bestBlock = -1;
    let bestTo = -1;
    let bestGain = 0;
    let bestShared = 0;

    for (let b = 0; b < n; b++) {
      if (blocks[b].hasLandmark) continue;
      const bLen = blocks[b].tiles.length;
      const bEmp = blockEmpty[b];
      if (bEmp < 16 || bEmp < bLen * 0.75) continue;

      const fromW = blockOwner[b];
      const fromEmp = wardEmpty.get(fromW) || 0;
      if (fromEmp < 150) continue;
      if ((wardBlocks.get(fromW)?.size || 0) <= 1) continue;

      let fromShared = 0;
      const toShared = new Map<number, MergeEdge>();
      for (const [nb, edge] of blockAdj[b].entries()) {
        const tw = blockOwner[nb];
        if (tw === fromW) {
          fromShared += edge.sharedEdges;
          continue;
        }
        const agg = toShared.get(tw) || { sharedEdges: 0, highwayCrossEdges: 0 };
        agg.sharedEdges += edge.sharedEdges;
        agg.highwayCrossEdges += edge.highwayCrossEdges;
        toShared.set(tw, agg);
      }

      const oldFromShape = computeWardBounds(fromW);
      const newFromShape = computeWardBounds(fromW, b);
      // Never notch out the donor ward
      if (newFromShape.fill < oldFromShape.fill - 0.03) continue;

      for (const [toW, edge] of toShared.entries()) {
        const toEmp = wardEmpty.get(toW) || 0;
        if (toEmp < 150) continue;
        if (edge.sharedEdges < fromShared * 0.95) continue;
        const oldDiff = fromEmp - toEmp;
        if (oldDiff <= 180) continue;
        if (edge.highwayCrossEdges >= edge.sharedEdges * 0.5) continue;
        if (wFp[toW] + blocks[b].footprint > maxFp * 1.1) continue;

        const oldToShape = computeWardBounds(toW);
        const newToShape = computeWardBounds(toW, -1, b);
        if (newToShape.fill < oldToShape.fill - 0.03) continue;
        const deltaCompact =
          newFromShape.score + newToShape.score - (oldFromShape.score + oldToShape.score);
        if (deltaCompact < -0.02) continue;

        const newDiff = Math.abs(oldDiff - 2 * bEmp);
        const gain = oldDiff - newDiff;
        if (gain < 16) continue;
        if (gain > bestGain || (gain === bestGain && edge.sharedEdges > bestShared)) {
          if (!isWardBlockSetContiguous(fromW, b)) continue;
          bestGain = gain;
          bestShared = edge.sharedEdges;
          bestBlock = b;
          bestTo = toW;
        }
      }
    }

    if (bestBlock < 0 || bestTo < 0) break;
    const fromW = blockOwner[bestBlock];
    const bEmp = blockEmpty[bestBlock];
    blockOwner[bestBlock] = bestTo;
    wardBlocks.get(fromW)!.delete(bestBlock);
    wardBlocks.get(bestTo)!.add(bestBlock);
    wardEmpty.set(fromW, (wardEmpty.get(fromW) || 0) - bEmp);
    wardEmpty.set(bestTo, (wardEmpty.get(bestTo) || 0) + bEmp);
    wPop[fromW] -= blocks[bestBlock].pop;
    wPop[bestTo] += blocks[bestBlock].pop;
    wFp[fromW] -= blocks[bestBlock].footprint;
    wFp[bestTo] += blocks[bestBlock].footprint;
    wUrban[fromW] -= blocks[bestBlock].urbanTiles;
    wUrban[bestTo] += blocks[bestBlock].urbanTiles;
    wTileCount[fromW] -= blocks[bestBlock].tiles.length;
    wTileCount[bestTo] += blocks[bestBlock].tiles.length;
  }

  const wardArr = new Int32Array(TOTAL_TILES).fill(-1);
  const rootToWardIdx = new Map<number, number>();
  const wardTilesList: number[][] = [];
  const wardPops: number[] = [];
  const wardUrban: number[] = [];

  for (let i = 0; i < TOTAL_TILES; i++) {
    const bid = blockArr[i];
    if (bid < 0) continue;
    const root = blockOwner[bid];
    let wIdx = rootToWardIdx.get(root);
    if (wIdx === undefined) {
      wIdx = wardTilesList.length;
      rootToWardIdx.set(root, wIdx);
      wardTilesList.push([]);
      wardPops.push(Math.round(wPop[root]));
      wardUrban.push(wUrban[root]);
    }
    wardArr[i] = wIdx;
    wardTilesList[wIdx].push(i);
  }

  return { wardArr, wardTilesList, wardPops, wardUrban };
}

/**
 * Splits 2-tile divided arterials (Tier 3/4) cleanly along their median whenever opposite
 * sides belong to different wards, preventing the ward seam from hugging an outer curb.
 */
export function alignDividedRoadBorders(
  wardArr: Int32Array | number[],
  zoneArr: number[],
  roadTierArr: number[]
): void {
  const isDiv = (rt: number) => rt === 3 || rt === 4;

  // Vertical carriageway pairs along horizontal divided arterials
  for (let y = 1; y < GRID_H - 2; y++) {
    for (let x = 0; x < GRID_W; x++) {
      const i0 = idxOf(x, y);
      const i1 = idxOf(x, y + 1);
      if (zoneArr[i0] === 0 || zoneArr[i1] === 0) continue;
      const rt = roadTierArr[i0];
      if (!isDiv(rt) || roadTierArr[i1] !== rt) continue;
      if (roadTierArr[idxOf(x, y - 1)] === rt || roadTierArr[idxOf(x, y + 2)] === rt) continue;

      const wNorth = wardArr[idxOf(x, y - 1)];
      const wSouth = wardArr[idxOf(x, y + 2)];
      if (wNorth >= 0 && wSouth >= 0 && wNorth !== wSouth) {
        wardArr[i0] = wNorth;
        wardArr[i1] = wSouth;
      }
    }
  }

  // Horizontal carriageway pairs along vertical divided arterials
  for (let y = 0; y < GRID_H; y++) {
    for (let x = 1; x < GRID_W - 2; x++) {
      const i0 = idxOf(x, y);
      const i1 = idxOf(x + 1, y);
      if (zoneArr[i0] === 0 || zoneArr[i1] === 0) continue;
      const rt = roadTierArr[i0];
      if (!isDiv(rt) || roadTierArr[i1] !== rt) continue;
      if (roadTierArr[idxOf(x - 1, y)] === rt || roadTierArr[idxOf(x + 2, y)] === rt) continue;

      const wWest = wardArr[idxOf(x - 1, y)];
      const wEast = wardArr[idxOf(x + 2, y)];
      if (wWest >= 0 && wEast >= 0 && wWest !== wEast) {
        wardArr[i0] = wWest;
        wardArr[i1] = wEast;
      }
    }
  }

  // Carry horizontal/vertical seams straight across 1-6 tile highway or major intersection boxes
  // (e.g. a 2-tile divided arterial crossing a 4-lane Tier 5 highway where sideways fill splits lanes).
  const isCrossH = (x: number, y: number) => {
    const i0 = idxOf(x, y);
    const i1 = idxOf(x, y + 1);
    if (zoneArr[i0] === 0 || zoneArr[i1] === 0) return false;
    if (roadTierArr[i0] < 3 || roadTierArr[i1] < 3) return false;
    return (
      roadTierArr[i0] === 5 ||
      roadTierArr[i1] === 5 ||
      (y > 0 && y + 2 < GRID_H && roadTierArr[idxOf(x, y - 1)] >= 3 && roadTierArr[idxOf(x, y + 2)] >= 3)
    );
  };

  for (let y = 1; y < GRID_H - 2; y++) {
    let x = 1;
    while (x < GRID_W - 1) {
      if (!isCrossH(x, y)) {
        x++;
        continue;
      }
      let end = x;
      while (end < GRID_W - 1 && end - x < 8 && isCrossH(end, y)) {
        end++;
      }
      const span = end - x;
      if (span >= 1 && span <= 8 && x > 0 && end < GRID_W) {
        const wNLeft = wardArr[idxOf(x - 1, y)];
        const wSLeft = wardArr[idxOf(x - 1, y + 1)];
        const wNRight = wardArr[idxOf(end, y)];
        const wSRight = wardArr[idxOf(end, y + 1)];
        if (wNLeft >= 0 && wSLeft >= 0 && wNRight >= 0 && wSRight >= 0) {
          const mid = x + Math.floor(span / 2);
          if (wNLeft !== wSLeft && wNLeft === wNRight && wSLeft === wSRight) {
            for (let cx = x; cx < end; cx++) {
              wardArr[idxOf(cx, y)] = wNLeft;
              wardArr[idxOf(cx, y + 1)] = wSLeft;
            }
          } else if (
            wSLeft === wSRight &&
            wNLeft !== wNRight &&
            wNLeft !== wSLeft &&
            wNRight !== wSLeft
          ) {
            for (let cx = x; cx < end; cx++) {
              wardArr[idxOf(cx, y)] = cx < mid ? wNLeft : wNRight;
              wardArr[idxOf(cx, y + 1)] = wSLeft;
            }
          } else if (
            wNLeft === wNRight &&
            wSLeft !== wSRight &&
            wSLeft !== wNLeft &&
            wSRight !== wNLeft
          ) {
            for (let cx = x; cx < end; cx++) {
              wardArr[idxOf(cx, y)] = wNLeft;
              wardArr[idxOf(cx, y + 1)] = cx < mid ? wSLeft : wSRight;
            }
          } else if (wNLeft !== wSLeft && wNRight !== wSRight) {
            for (let cx = x; cx < end; cx++) {
              wardArr[idxOf(cx, y)] = cx < mid ? wNLeft : wNRight;
              wardArr[idxOf(cx, y + 1)] = cx < mid ? wSLeft : wSRight;
            }
          }
        }
      }
      x = Math.max(end, x + 1);
    }
  }

  const isCrossV = (x: number, y: number) => {
    const i0 = idxOf(x, y);
    const i1 = idxOf(x + 1, y);
    if (zoneArr[i0] === 0 || zoneArr[i1] === 0) return false;
    if (roadTierArr[i0] < 3 || roadTierArr[i1] < 3) return false;
    return (
      roadTierArr[i0] === 5 ||
      roadTierArr[i1] === 5 ||
      (x > 0 && x + 2 < GRID_W && roadTierArr[idxOf(x - 1, y)] >= 3 && roadTierArr[idxOf(x + 2, y)] >= 3)
    );
  };

  for (let x = 1; x < GRID_W - 2; x++) {
    let y = 1;
    while (y < GRID_H - 1) {
      if (!isCrossV(x, y)) {
        y++;
        continue;
      }
      let end = y;
      while (end < GRID_H - 1 && end - y < 8 && isCrossV(x, end)) {
        end++;
      }
      const span = end - y;
      if (span >= 1 && span <= 8 && y > 0 && end < GRID_H) {
        const wWTop = wardArr[idxOf(x, y - 1)];
        const wETop = wardArr[idxOf(x + 1, y - 1)];
        const wWBot = wardArr[idxOf(x, end)];
        const wEBot = wardArr[idxOf(x + 1, end)];
        if (wWTop >= 0 && wETop >= 0 && wWBot >= 0 && wEBot >= 0) {
          const mid = y + Math.floor(span / 2);
          if (wWTop !== wETop && wWTop === wWBot && wETop === wEBot) {
            for (let cy = y; cy < end; cy++) {
              wardArr[idxOf(x, cy)] = wWTop;
              wardArr[idxOf(x + 1, cy)] = wETop;
            }
          } else if (
            wETop === wEBot &&
            wWTop !== wWBot &&
            wWTop !== wETop &&
            wWBot !== wETop
          ) {
            for (let cy = y; cy < end; cy++) {
              wardArr[idxOf(x, cy)] = cy < mid ? wWTop : wWBot;
              wardArr[idxOf(x + 1, cy)] = wETop;
            }
          } else if (
            wWTop === wWBot &&
            wETop !== wEBot &&
            wETop !== wWTop &&
            wEBot !== wWTop
          ) {
            for (let cy = y; cy < end; cy++) {
              wardArr[idxOf(x, cy)] = wWTop;
              wardArr[idxOf(x + 1, cy)] = cy < mid ? wETop : wEBot;
            }
          } else if (wWTop !== wETop && wWBot !== wEBot) {
            for (let cy = y; cy < end; cy++) {
              wardArr[idxOf(x, cy)] = cy < mid ? wWTop : wWBot;
              wardArr[idxOf(x + 1, cy)] = cy < mid ? wETop : wEBot;
            }
          }
        }
      }
      y = Math.max(end, y + 1);
    }
  }
}
