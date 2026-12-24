import { GRID_H, GRID_W, TOTAL_TILES } from '../../types/game';
import { idxOf } from './genHelpers';
import { AtomicBlock, getTargetFootprint } from './neighbourhoodBlocks';

interface MergeEdge {
  sharedEdges: number;
  highwayCrossEdges: number;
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

  // Pass 4: Boundary notch/tab smoothing
  // Reassigns small non-landmark street-bounded pockets (including developed pockets like Casa Loma's
  // western edge) when they share noticeably more non-barrier border with a neighbour than their own
  // ward and moving them improves combined compactness without breaking donor contiguity.
  for (let step = 0; step < 24; step++) {
    let bestBlock = -1;
    let bestTo = -1;
    let bestScore = 0;

    for (let b = 0; b < n; b++) {
      if (blocks[b].hasLandmark) continue;
      const bLen = blocks[b].tiles.length;
      if (bLen > 140) continue;

      const fromW = blockOwner[b];
      if ((wardBlocks.get(fromW)?.size || 0) <= 1) continue;
      if (bLen > wTileCount[fromW] * 0.25) continue;
      if (wTileCount[fromW] - bLen < 95) continue;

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
      if (toShared.size === 0) continue;

      const oldFromShape = computeWardBounds(fromW);
      const newFromShape = computeWardBounds(fromW, b);
      if (newFromShape.fill < oldFromShape.fill - 0.015) continue;

      for (const [toW, edge] of toShared.entries()) {
        if (edge.sharedEdges < fromShared * 1.25) continue;
        if (edge.highwayCrossEdges >= edge.sharedEdges * 0.4) continue;
        if (wFp[toW] + blocks[b].footprint > maxFp * 1.15) continue;

        const oldToShape = computeWardBounds(toW);
        const newToShape = computeWardBounds(toW, -1, b);
        if (newToShape.fill < oldToShape.fill - 0.015) continue;

        const deltaCompact =
          newFromShape.score + newToShape.score - (oldFromShape.score + oldToShape.score);
        if (deltaCompact < 0.04) continue;

        const ratio = fromShared > 0 ? edge.sharedEdges / fromShared : 3;
        const score = deltaCompact * 2.0 + Math.min(ratio, 4) * 0.5;
        if (score > bestScore) {
          if (!isWardBlockSetContiguous(fromW, b)) continue;
          bestScore = score;
          bestBlock = b;
          bestTo = toW;
        }
      }
    }

    if (bestBlock < 0 || bestTo < 0) break;
    const fromW = blockOwner[bestBlock];
    blockOwner[bestBlock] = bestTo;
    wardBlocks.get(fromW)!.delete(bestBlock);
    wardBlocks.get(bestTo)!.add(bestBlock);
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
