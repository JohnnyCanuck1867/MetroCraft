import { GRID_H, GRID_W, TOTAL_TILES } from '../../types/game';
import { BFS_DIRS, idxOf, inBounds } from './genHelpers';
import { tilePopulation } from './neighbourhoodHelpers';

export interface AtomicBlock {
  id: number;
  tiles: number[];
  pop: number;
  urbanTiles: number;
}

interface MergeEdge {
  sharedEdges: number;
  highwayCrossEdges: number;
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

export function splitLargeParcel(
  tiles: number[],
  zoneArr: number[],
  densityArr: number[],
  roadTierArr: number[],
  targetPop: number
): number[][] {
  const tileSet = new Set(tiles);
  const results: number[][] = [];

  const splitRecursive = (sub: number[], depth: number) => {
    let pop = 0;
    let minX = GRID_W;
    let maxX = 0;
    let minY = GRID_H;
    let maxY = 0;
    for (const ti of sub) {
      pop += tilePopulation(zoneArr[ti], densityArr[ti]);
      const x = ti % GRID_W;
      const y = Math.floor(ti / GRID_W);
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }

    const needsSplit =
      depth < 5 &&
      ((pop > targetPop * 1.15 && sub.length >= 36) || sub.length > 820);
    if (!needsSplit) {
      results.push(sub);
      return;
    }

    const subSet = new Set(sub);
    // Try splitting by Tier >= 2 roads first, then Tier >= 1 roads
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
        // Assign road tiles inside this parcel outward via BFS from parts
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
        const nonEmpty = parts.filter((p) => p.length > 0);
        if (nonEmpty.length >= 2) {
          for (const part of nonEmpty) {
            splitRecursive(part, depth + 1);
          }
          return;
        }
      }
    }

    // Geographic bisection fallback for large unroaded rural concessions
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
    if (left.length > 0 && right.length > 0) {
      splitRecursive(left, depth + 1);
      splitRecursive(right, depth + 1);
    } else {
      results.push(sub);
    }
  };

  splitRecursive(tiles, 0);
  void tileSet;
  return results.filter((p) => p.length > 0);
}

export function buildMainlandAtomicBlocks(
  zoneArr: number[],
  densityArr: number[],
  roadTierArr: number[],
  regionalRowArr: number[],
  mainlandMask: Uint8Array,
  portTileSet: Set<number>,
  targetPop: number
): { blockArr: Int32Array; blocks: AtomicBlock[] } {
  const blockArr = new Int32Array(TOTAL_TILES).fill(-1);
  const rawParcels: number[][] = [];
  const queue: number[] = [];

  const isMainlandCandidate = (ti: number) =>
    mainlandMask[ti] === 1 && zoneArr[ti] !== 0 && !portTileSet.has(ti);

  const isPrimaryBarrier = (ti: number) =>
    regionalRowArr[ti] > 0 || roadTierArr[ti] >= 3;

  // Flood fill contiguous parcels avoiding primary barriers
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

  // Split oversized parcels along collectors/locals/geographic cut
  const refinedParcels: number[][] = [];
  blockArr.fill(-1);
  for (const parcel of rawParcels) {
    const pieces = splitLargeParcel(parcel, zoneArr, densityArr, roadTierArr, targetPop);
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

  // Enforce single connected component per block after barrier expansion
  const finalBlocks: AtomicBlock[] = [];
  const finalBlockArr = new Int32Array(TOTAL_TILES).fill(-1);
  const visited = new Uint8Array(TOTAL_TILES);
  for (const raw of refinedParcels) {
    for (const start of raw) {
      if (visited[start]) continue;
      const originBid = blockArr[start];
      const bid = finalBlocks.length;
      const comp: number[] = [];
      let pop = 0;
      let urbanTiles = 0;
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
        if (z === 2 || z === 3 || z === 4 || z === 6) urbanTiles++;
        const cx = ci % GRID_W;
        const cy = Math.floor(ci / GRID_W);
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
      finalBlocks.push({ id: bid, tiles: comp, pop, urbanTiles });
    }
  }

  return { blockArr: finalBlockArr, blocks: finalBlocks };
}

export function mergeBlocksIntoWards(
  blocks: AtomicBlock[],
  blockArr: Int32Array,
  roadTierArr: number[],
  regionalRowArr: number[],
  targetPop: number
): { wardArr: Int32Array; wardTilesList: number[][]; wardPops: number[]; wardUrban: number[] } {
  const n = blocks.length;
  const parent = new Int32Array(n);
  const wPop = new Float64Array(n);
  const wUrban = new Int32Array(n);
  const wTileCount = new Int32Array(n);
  const alive = new Uint8Array(n).fill(1);
  const adj = Array.from({ length: n }, () => new Map<number, MergeEdge>());

  for (let i = 0; i < n; i++) {
    parent[i] = i;
    wPop[i] = blocks[i].pop;
    wUrban[i] = blocks[i].urbanTiles;
    wTileCount[i] = blocks[i].tiles.length;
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
    wUrban[keep] += wUrban[drop];
    wTileCount[keep] += wTileCount[drop];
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

  // Pass 1: Merge under-target blocks cleanly into compact same-side neighbours
  const maxPopCap = targetPop * 1.32;
  const maxRuralTiles = 2500;
  const maxUrbanTiles = 1350;

  let merged = true;
  while (merged) {
    merged = false;
    const order: number[] = [];
    for (let i = 0; i < n; i++) {
      if (alive[i]) order.push(i);
    }
    order.sort((a, b) => {
      if (wPop[a] !== wPop[b]) return wPop[a] - wPop[b];
      return wTileCount[a] - wTileCount[b];
    });

    for (const u of order) {
      if (!alive[u]) continue;
      const isTiny = wTileCount[u] < 85 || wPop[u] < 3500;
      const isRuralU = wUrban[u] / Math.max(1, wTileCount[u]) < 0.14;
      const uMaxTiles = isRuralU ? maxRuralTiles : maxUrbanTiles;
      if (wPop[u] >= targetPop * 0.88 && !isTiny) continue;
      if (wTileCount[u] >= uMaxTiles * 0.9) continue;

      let bestV = -1;
      let bestScore = -Infinity;
      for (const [v, edge] of adj[u].entries()) {
        if (!alive[v]) continue;
        const combPop = wPop[u] + wPop[v];
        const combTiles = wTileCount[u] + wTileCount[v];
        const combUrbanRatio = (wUrban[u] + wUrban[v]) / Math.max(1, combTiles);
        const capTiles = combUrbanRatio < 0.14 ? maxRuralTiles : maxUrbanTiles;
        if (!isTiny && (combPop > maxPopCap || combTiles > capTiles)) continue;
        if (isTiny && combPop > targetPop * 1.65 && combTiles > capTiles * 1.25) continue;

        const popFit = 1 - Math.abs(combPop - targetPop) / targetPop;
        const compactBonus = edge.sharedEdges / Math.sqrt(Math.max(1, combTiles));
        const sameCharacter =
          (wUrban[u] / Math.max(1, wTileCount[u]) >= 0.25) ===
          (wUrban[v] / Math.max(1, wTileCount[v]) >= 0.25)
            ? 0.45
            : 0;
        const hwyPenalty =
          edge.highwayCrossEdges >= edge.sharedEdges * 0.65 && !isTiny ? -4.5 : 0;
        const score = popFit * 2.2 + compactBonus * 0.75 + sameCharacter + hwyPenalty;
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

  // Pass 2: Absorb remaining tiny slivers (< 90 tiles or < 4,500 pop with small footprint)
  let absorbed = true;
  while (absorbed) {
    absorbed = false;
    for (let u = 0; u < n; u++) {
      if (!alive[u]) continue;
      if (wTileCount[u] >= 90 && !(wPop[u] < 4500 && wTileCount[u] < 240)) continue;
      let bestV = -1;
      let bestScore = -Infinity;
      for (const [v, edge] of adj[u].entries()) {
        if (!alive[v]) continue;
        const combPop = wPop[u] + wPop[v];
        const score =
          edge.sharedEdges * 2 -
          Math.max(0, combPop - targetPop * 1.35) * 0.0005 -
          edge.highwayCrossEdges * 0.8;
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

  const wardArr = new Int32Array(TOTAL_TILES).fill(-1);
  const rootToWardIdx = new Map<number, number>();
  const wardTilesList: number[][] = [];
  const wardPops: number[] = [];
  const wardUrban: number[] = [];

  for (let i = 0; i < TOTAL_TILES; i++) {
    const bid = blockArr[i];
    if (bid < 0) continue;
    const root = find(bid);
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
}
