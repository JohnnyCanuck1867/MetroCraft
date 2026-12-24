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

export const isDevelopedZone = (z: number): boolean => z === 2 || z === 3 || z === 4 || z === 6;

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
