import {
  GRID_H,
  GRID_W,
  NeighbourhoodBoundarySegment,
  NeighbourhoodKind,
  TOTAL_TILES,
} from '../../types/game';
import { BFS_DIRS, idxOf, inBounds } from './genHelpers';

export type DistrictScaleMode = 'low' | 'standard' | 'high';

export const TARGET_POP_BY_SCALE: Record<DistrictScaleMode, number> = {
  low: 45000,
  standard: 30000,
  high: 20000,
};

export const CORE_NEIGHBOURHOOD_NAMES = [
  'St. Lawrence',
  'Kensington',
  'The Annex',
  'Yorkville',
  'Cabbagetown',
  'Liberty Village',
  'Trinity Bellwoods',
  'Harbourfront',
  'Queen West',
  'King East',
  'Spadina Quarter',
  'Church Wellesley',
  'Corktown',
  'Regent Park',
  'Grange Park',
  'Fashion District',
];

export const INNER_NEIGHBOURHOOD_NAMES = [
  'Rosedale',
  'Riverdale',
  'Leslieville',
  'High Park',
  'Swansea',
  'Parkdale',
  'Sunnyside',
  'The Junction',
  'Davenport',
  'Seaton Village',
  'Little Italy',
  'Dufferin Grove',
  'Christie Pits',
  'Bloor West',
  'Davisville',
  'Mount Pleasant',
  'Leaside',
  'Forest Hill',
  'Casa Loma',
  'Deer Park',
  'Danforth',
  'Playter Estates',
  'Greektown',
  'Broadview',
  'Junction Triangle',
  'Brockton',
];

export const OUTER_NEIGHBOURHOOD_NAMES = [
  'Downsview',
  'Malton',
  'Rexdale',
  'Rockcliffe',
  'Uplands',
  'Willowdale',
  'Don Mills',
  'Weston',
  'Mimico',
  'New Toronto',
  'Long Branch',
  'Etobicoke Creek',
  'Kingsway',
  'Humber Valley',
  'Baby Point',
  'Birch Cliff',
  'Guildwood',
  'Agincourt',
  'Wexford',
  'Rouge Hill',
  'Scarborough Bluffs',
  'Glebe',
  'Westboro',
  'Hintonburg',
  'Sandy Hill',
  'New Edinburgh',
  'Alta Vista',
  'Outremont',
  'Westmount',
  'Verdun',
  'St. Henri',
  'Kitsilano',
  'Fairview',
  'Oakridge',
  'Marpole',
  'Caledonia',
  'York Mills',
  'Lawrence Park',
  'Thorncliffe',
  'Flemingdon',
  'Bathurst Manor',
  'Bayview Village',
  'Newtonbrook',
  'Lansing',
  'Armour Heights',
  'Bridle Path',
  'Hoggs Hollow',
  'Eglinton East',
  'Clairlea',
  'Cliffside',
  'Bendale',
  'Malvern',
  'Islington',
  'Richview',
  'Alderwood',
  'Markland Wood',
];

export const ISLAND_FALLBACK_NAMES = [
  'Harbour Island',
  'Centre Island',
  'West Island',
  'East Island',
  'Ward Island',
  'Algonquin Island',
  'Gibraltar Point',
];

export function tilePopulation(zone: number, density: number): number {
  if (zone === 2) return density === 3 ? 420 : density === 2 ? 190 : 75;
  if (zone === 3) return density === 3 ? 110 : 40;
  return 0;
}

export function getTargetPopulation(scale: DistrictScaleMode = 'standard'): number {
  return TARGET_POP_BY_SCALE[scale] ?? TARGET_POP_BY_SCALE.standard;
}

export function solveFourColorGraph(
  nodeCount: number,
  adj: Set<number>[],
  fixedColors?: (number | null)[]
): (0 | 1 | 2 | 3)[] {
  const colors = new Array<number>(nodeCount).fill(-1);
  if (fixedColors) {
    for (let i = 0; i < nodeCount; i++) {
      const c = fixedColors[i];
      if (c !== null && c !== undefined && c >= 0 && c <= 3) {
        colors[i] = c;
      }
    }
  }

  // Clear any fixed color conflict before incremental DSATUR
  for (let u = 0; u < nodeCount; u++) {
    if (colors[u] === -1) continue;
    for (const v of adj[u]) {
      if (colors[v] === colors[u]) {
        colors[v] = -1;
      }
    }
  }

  const freeColorFor = (u: number): number => {
    const used = new Uint8Array(4);
    for (const v of adj[u]) {
      const c = colors[v];
      if (c >= 0 && c <= 3) used[c] = 1;
    }
    for (let c = 0; c < 4; c++) {
      if (!used[c]) return c;
    }
    return -1;
  };

  // Kempe-chain swap: try freeing color c1 at node u by flipping a (c1, c2) component
  const tryKempeFree = (u: number): number => {
    const byColor: number[][] = [[], [], [], []];
    for (const v of adj[u]) {
      const c = colors[v];
      if (c >= 0 && c <= 3) byColor[c].push(v);
    }
    for (let c1 = 0; c1 < 4; c1++) {
      if (byColor[c1].length === 0) return c1;
    }
    for (let c1 = 0; c1 < 4; c1++) {
      for (let c2 = 0; c2 < 4; c2++) {
        if (c1 === c2) continue;
        // Collect connected (c1, c2)-chains starting from u's c1-neighbors
        const chainNodes = new Set<number>();
        const q: number[] = [];
        for (const start of byColor[c1]) {
          if (!chainNodes.has(start)) {
            chainNodes.add(start);
            q.push(start);
          }
        }
        let head = 0;
        let touchesC2NeighborOfU = false;
        const c2Set = new Set(byColor[c2]);
        while (head < q.length) {
          const curr = q[head++];
          if (c2Set.has(curr)) {
            touchesC2NeighborOfU = true;
            break;
          }
          for (const nb of adj[curr]) {
            if (nb === u || chainNodes.has(nb)) continue;
            if (colors[nb] === c1 || colors[nb] === c2) {
              chainNodes.add(nb);
              q.push(nb);
            }
          }
        }
        if (!touchesC2NeighborOfU) {
          for (const node of chainNodes) {
            colors[node] = colors[node] === c1 ? c2 : c1;
          }
          return c1;
        }
      }
    }
    return -1;
  };

  while (true) {
    let pick = -1;
    let bestSat = -1;
    let bestDeg = -1;
    for (let u = 0; u < nodeCount; u++) {
      if (colors[u] !== -1) continue;
      const used = new Uint8Array(4);
      let sat = 0;
      for (const v of adj[u]) {
        const c = colors[v];
        if (c >= 0 && c <= 3 && !used[c]) {
          used[c] = 1;
          sat++;
        }
      }
      const deg = adj[u].size;
      if (sat > bestSat || (sat === bestSat && deg > bestDeg)) {
        bestSat = sat;
        bestDeg = deg;
        pick = u;
      }
    }
    if (pick < 0) break;

    let chosen = freeColorFor(pick);
    if (chosen < 0) {
      chosen = tryKempeFree(pick);
    }
    if (chosen >= 0) {
      colors[pick] = chosen;
    } else {
      // Exact full-graph DSATUR backtracking fallback from scratch if greedy hits an obstruction
      const fresh = new Array<number>(nodeCount).fill(-1);
      let steps = 0;
      const backtrack = (): boolean => {
        if (++steps > 60000) return false;
        let nextU = -1;
        let maxS = -1;
        let maxD = -1;
        for (let u = 0; u < nodeCount; u++) {
          if (fresh[u] !== -1) continue;
          const used = new Uint8Array(4);
          let s = 0;
          for (const v of adj[u]) {
            const c = fresh[v];
            if (c >= 0 && !used[c]) {
              used[c] = 1;
              s++;
            }
          }
          if (s === 4) return false;
          if (s > maxS || (s === maxS && adj[u].size > maxD)) {
            maxS = s;
            maxD = adj[u].size;
            nextU = u;
          }
        }
        if (nextU < 0) return true;
        const used = new Uint8Array(4);
        for (const v of adj[nextU]) {
          if (fresh[v] >= 0) used[fresh[v]] = 1;
        }
        for (let c = 0; c < 4; c++) {
          if (used[c]) continue;
          fresh[nextU] = c;
          if (backtrack()) return true;
          fresh[nextU] = -1;
        }
        return false;
      };
      if (backtrack()) {
        return fresh.map((c) => ((c >= 0 && c <= 3 ? c : 0) as 0 | 1 | 2 | 3));
      }
      colors[pick] = 0;
    }
  }

  return colors.map((c) => ((c >= 0 && c <= 3 ? c : 0) as 0 | 1 | 2 | 3));
}

export function buildWardAdjacency(wardCount: number, wardArr: Int32Array | number[]): Set<number>[] {
  const adj = Array.from({ length: wardCount }, () => new Set<number>());
  for (let y = 0; y < GRID_H; y++) {
    for (let x = 0; x < GRID_W; x++) {
      const a = wardArr[idxOf(x, y)];
      if (a < 0 || a >= wardCount) continue;
      if (x + 1 < GRID_W) {
        const b = wardArr[idxOf(x + 1, y)];
        if (b >= 0 && b < wardCount && a !== b) {
          adj[a].add(b);
          adj[b].add(a);
        }
      }
      if (y + 1 < GRID_H) {
        const b = wardArr[idxOf(x, y + 1)];
        if (b >= 0 && b < wardCount && a !== b) {
          adj[a].add(b);
          adj[b].add(a);
        }
      }
    }
  }
  return adj;
}

export function computePoleAndSegments(
  wardCount: number,
  wardArr: Int32Array | number[],
  roadTierArr?: number[],
  roadAxisArr?: string[]
): {
  tileLists: number[][];
  labelCoords: { labelX: number; labelY: number; minX: number; minY: number; maxX: number; maxY: number }[];
  boundarySegments: NeighbourhoodBoundarySegment[][];
} {
  const tileLists: number[][] = Array.from({ length: wardCount }, () => []);
  const minXs = new Array<number>(wardCount).fill(GRID_W);
  const minYs = new Array<number>(wardCount).fill(GRID_H);
  const maxXs = new Array<number>(wardCount).fill(0);
  const maxYs = new Array<number>(wardCount).fill(0);
  const sumXs = new Float64Array(wardCount);
  const sumYs = new Float64Array(wardCount);

  const distToEdge = new Int16Array(TOTAL_TILES).fill(-1);
  const bfsQ: number[] = [];

  for (let y = 0; y < GRID_H; y++) {
    for (let x = 0; x < GRID_W; x++) {
      const ti = idxOf(x, y);
      const w = wardArr[ti];
      if (w < 0 || w >= wardCount) continue;
      tileLists[w].push(ti);
      if (x < minXs[w]) minXs[w] = x;
      if (x > maxXs[w]) maxXs[w] = x;
      if (y < minYs[w]) minYs[w] = y;
      if (y > maxYs[w]) maxYs[w] = y;
      sumXs[w] += x + 0.5;
      sumYs[w] += y + 0.5;

      let isBorder = x === 0 || x === GRID_W - 1 || y === 0 || y === GRID_H - 1;
      if (!isBorder) {
        for (const [dx, dy] of BFS_DIRS) {
          if (wardArr[idxOf(x + dx, y + dy)] !== w) {
            isBorder = true;
            break;
          }
        }
      }
      if (isBorder) {
        distToEdge[ti] = 0;
        bfsQ.push(ti);
      }
    }
  }

  let head = 0;
  while (head < bfsQ.length) {
    const ci = bfsQ[head++];
    const w = wardArr[ci];
    const d = distToEdge[ci];
    const cx = ci % GRID_W;
    const cy = Math.floor(ci / GRID_W);
    for (const [dx, dy] of BFS_DIRS) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (!inBounds(nx, ny)) continue;
      const ni = idxOf(nx, ny);
      if (wardArr[ni] === w && distToEdge[ni] === -1) {
        distToEdge[ni] = d + 1;
        bfsQ.push(ni);
      }
    }
  }

  const labelCoords = tileLists.map((tiles, w) => {
    if (tiles.length === 0) {
      return { labelX: 0, labelY: 0, minX: 0, minY: 0, maxX: 0, maxY: 0 };
    }
    const cxMean = sumXs[w] / tiles.length;
    const cyMean = sumYs[w] / tiles.length;
    let bestScore = -Infinity;
    let bestX = cxMean;
    let bestY = cyMean;
    for (const ti of tiles) {
      const x = (ti % GRID_W) + 0.5;
      const y = Math.floor(ti / GRID_W) + 0.5;
      const edgeD = Math.max(0, distToEdge[ti]);
      const centDist = Math.hypot(x - cxMean, y - cyMean);
      const score = edgeD * 2.5 - centDist * 0.2;
      if (score > bestScore) {
        bestScore = score;
        bestX = x;
        bestY = y;
      }
    }
    return {
      labelX: +bestX.toFixed(2),
      labelY: +bestY.toFixed(2),
      minX: minXs[w],
      minY: minYs[w],
      maxX: maxXs[w],
      maxY: maxYs[w],
    };
  });

  const isSingleTileRoadForAxis = (cx: number, cy: number, axis: 'H' | 'V'): boolean => {
    if (!roadTierArr || !roadAxisArr || !inBounds(cx, cy)) return false;
    const ti = idxOf(cx, cy);
    const rt = roadTierArr[ti];
    if (rt <= 0 || rt === 5 || rt === 6) return false;
    const ax = roadAxisArr[ti] || '';
    if (ax === 'NW' || ax === 'NE') return false;
    if (axis === 'H' && ax === 'V') return false;
    if (axis === 'V' && ax === 'H') return false;
    if (rt === 3 || rt === 4 || rt === 8) {
      if (
        axis === 'H' &&
        ((inBounds(cx, cy - 1) && roadTierArr[idxOf(cx, cy - 1)] === rt) ||
          (inBounds(cx, cy + 1) && roadTierArr[idxOf(cx, cy + 1)] === rt))
      ) {
        return false;
      }
      if (
        axis === 'V' &&
        ((inBounds(cx - 1, cy) && roadTierArr[idxOf(cx - 1, cy)] === rt) ||
          (inBounds(cx + 1, cy) && roadTierArr[idxOf(cx + 1, cy)] === rt))
      ) {
        return false;
      }
    }
    return true;
  };

  // Precompute horizontal (GRID_W x (GRID_H+1)) and vertical ((GRID_W+1) x GRID_H) edge ownership & centerline shifts
  const hStride = GRID_W;
  const hTopW = new Int32Array(GRID_W * (GRID_H + 1)).fill(-1);
  const hBotW = new Int32Array(GRID_W * (GRID_H + 1)).fill(-1);
  const hShiftArr = new Float32Array(GRID_W * (GRID_H + 1));

  for (let y = 0; y <= GRID_H; y++) {
    for (let x = 0; x < GRID_W; x++) {
      const eIdx = y * hStride + x;
      const wT = y > 0 ? wardArr[idxOf(x, y - 1)] : -1;
      const wB = y < GRID_H ? wardArr[idxOf(x, y)] : -1;
      if (wT === wB || (wT < 0 && wB < 0)) continue;
      hTopW[eIdx] = wT;
      hBotW[eIdx] = wB;
      if (wT >= 0 && wB >= 0) {
        const bRoad = isSingleTileRoadForAxis(x, y, 'H') && y + 1 < GRID_H && wardArr[idxOf(x, y + 1)] === wB;
        const tRoad = isSingleTileRoadForAxis(x, y - 1, 'H') && y >= 2 && wardArr[idxOf(x, y - 2)] === wT;
        if (bRoad && !tRoad) hShiftArr[eIdx] = 0.5;
        else if (tRoad && !bRoad) hShiftArr[eIdx] = -0.5;
      }
    }
  }

  const vStride = GRID_W + 1;
  const vLeftW = new Int32Array((GRID_W + 1) * GRID_H).fill(-1);
  const vRightW = new Int32Array((GRID_W + 1) * GRID_H).fill(-1);
  const vShiftArr = new Float32Array((GRID_W + 1) * GRID_H);

  for (let y = 0; y < GRID_H; y++) {
    for (let x = 0; x <= GRID_W; x++) {
      const eIdx = y * vStride + x;
      const wL = x > 0 ? wardArr[idxOf(x - 1, y)] : -1;
      const wR = x < GRID_W ? wardArr[idxOf(x, y)] : -1;
      if (wL === wR || (wL < 0 && wR < 0)) continue;
      vLeftW[eIdx] = wL;
      vRightW[eIdx] = wR;
      if (wL >= 0 && wR >= 0) {
        const rRoad = isSingleTileRoadForAxis(x, y, 'V') && x + 1 < GRID_W && wardArr[idxOf(x + 1, y)] === wR;
        const lRoad = isSingleTileRoadForAxis(x - 1, y, 'V') && x >= 2 && wardArr[idxOf(x - 2, y)] === wL;
        if (rRoad && !lRoad) vShiftArr[eIdx] = 0.5;
        else if (lRoad && !rRoad) vShiftArr[eIdx] = -0.5;
      }
    }
  }

  const isHActiveFor = (w: number, x: number, y: number): boolean => {
    if (x < 0 || x >= GRID_W || y < 0 || y > GRID_H) return false;
    const eIdx = y * hStride + x;
    return hTopW[eIdx] === w || hBotW[eIdx] === w;
  };
  const isVActiveFor = (w: number, x: number, y: number): boolean => {
    if (x < 0 || x > GRID_W || y < 0 || y >= GRID_H) return false;
    const eIdx = y * vStride + x;
    return vLeftW[eIdx] === w || vRightW[eIdx] === w;
  };

  // Resolve corner shifts at vertex (vx, vy) relative to an H edge on side insideIsBottom
  const cornerDxForH = (w: number, vx: number, vy: number, insideIsBottom: boolean): number => {
    const cyIn = insideIsBottom ? vy : vy - 1;
    const cyOut = insideIsBottom ? vy - 1 : vy;
    if (isVActiveFor(w, vx, cyIn)) return vShiftArr[cyIn * vStride + vx];
    if (isVActiveFor(w, vx, cyOut)) return vShiftArr[cyOut * vStride + vx];
    return 0;
  };
  const cornerDyForV = (w: number, vx: number, vy: number, insideIsRight: boolean): number => {
    const cxIn = insideIsRight ? vx : vx - 1;
    const cxOut = insideIsRight ? vx - 1 : vx;
    if (isHActiveFor(w, cxIn, vy)) return hShiftArr[vy * hStride + cxIn];
    if (isHActiveFor(w, cxOut, vy)) return hShiftArr[vy * hStride + cxOut];
    return 0;
  };

  type RawSegment = NeighbourhoodBoundarySegment;
  const hRawByWard = Array.from({ length: wardCount }, () => new Map<string, { x1: number; x2: number; y: number; inY: -1 | 1 }[]>());
  const vRawByWard = Array.from({ length: wardCount }, () => new Map<string, { y1: number; y2: number; x: number; inX: -1 | 1 }[]>());

  for (let y = 0; y <= GRID_H; y++) {
    for (let x = 0; x < GRID_W; x++) {
      const eIdx = y * hStride + x;
      const wT = hTopW[eIdx];
      const wB = hBotW[eIdx];
      const sy = y + hShiftArr[eIdx];

      const emitH = (w: number, inY: -1 | 1) => {
        const insideBottom = inY === 1;
        const x1 = x + cornerDxForH(w, x, y, insideBottom);
        const x2 = x + 1 + cornerDxForH(w, x + 1, y, insideBottom);
        if (x2 <= x1) return;
        const key = `${sy}:${inY}`;
        const list = hRawByWard[w].get(key) || [];
        list.push({ x1, x2, y: sy, inY });
        hRawByWard[w].set(key, list);

        // If the preceding collinear H edge on the same ward had a different centerline shift, bridge the 0.5 step
        if (
          x > 0 &&
          isHActiveFor(w, x - 1, y) &&
          !isVActiveFor(w, x, y - 1) &&
          !isVActiveFor(w, x, y)
        ) {
          const prevShift = hShiftArr[y * hStride + (x - 1)];
          if (prevShift !== hShiftArr[eIdx]) {
            const bridgeX = x + cornerDxForH(w, x, y, insideBottom);
            const yLow = Math.min(y + prevShift, sy);
            const yHigh = Math.max(y + prevShift, sy);
            const bInX = (prevShift < hShiftArr[eIdx] ? (insideBottom ? 1 : -1) : (insideBottom ? -1 : 1)) as -1 | 1;
            const vKey = `${bridgeX}:${bInX}`;
            const vList = vRawByWard[w].get(vKey) || [];
            vList.push({ y1: yLow, y2: yHigh, x: bridgeX, inX: bInX });
            vRawByWard[w].set(vKey, vList);
          }
        }
      };

      if (wT >= 0 && wT < wardCount) emitH(wT, -1);
      if (wB >= 0 && wB < wardCount) emitH(wB, 1);
    }
  }

  for (let y = 0; y < GRID_H; y++) {
    for (let x = 0; x <= GRID_W; x++) {
      const eIdx = y * vStride + x;
      const wL = vLeftW[eIdx];
      const wR = vRightW[eIdx];
      const sx = x + vShiftArr[eIdx];

      const emitV = (w: number, inX: -1 | 1) => {
        const insideRight = inX === 1;
        const y1 = y + cornerDyForV(w, x, y, insideRight);
        const y2 = y + 1 + cornerDyForV(w, x, y + 1, insideRight);
        if (y2 <= y1) return;
        const key = `${sx}:${inX}`;
        const list = vRawByWard[w].get(key) || [];
        list.push({ y1, y2, x: sx, inX });
        vRawByWard[w].set(key, list);

        if (
          y > 0 &&
          isVActiveFor(w, x, y - 1) &&
          !isHActiveFor(w, x - 1, y) &&
          !isHActiveFor(w, x, y)
        ) {
          const prevShift = vShiftArr[(y - 1) * vStride + x];
          if (prevShift !== vShiftArr[eIdx]) {
            const bridgeY = y + cornerDyForV(w, x, y, insideRight);
            const xLow = Math.min(x + prevShift, sx);
            const xHigh = Math.max(x + prevShift, sx);
            const bInY = (prevShift < vShiftArr[eIdx] ? (insideRight ? 1 : -1) : (insideRight ? -1 : 1)) as -1 | 1;
            const hKey = `${bridgeY}:${bInY}`;
            const hList = hRawByWard[w].get(hKey) || [];
            hList.push({ x1: xLow, x2: xHigh, y: bridgeY, inY: bInY });
            hRawByWard[w].set(hKey, hList);
          }
        }
      };

      if (wL >= 0 && wL < wardCount) emitV(wL, -1);
      if (wR >= 0 && wR < wardCount) emitV(wR, 1);
    }
  }

  const boundarySegments: RawSegment[][] = Array.from({ length: wardCount }, () => []);

  for (let w = 0; w < wardCount; w++) {
    for (const spans of hRawByWard[w].values()) {
      spans.sort((p, q) => p.x1 - q.x1);
      let curA = spans[0].x1;
      let curB = spans[0].x2;
      const yCoord = spans[0].y;
      const inY = spans[0].inY;
      for (let i = 1; i < spans.length; i++) {
        if (spans[i].x1 <= curB + 1e-6) {
          curB = Math.max(curB, spans[i].x2);
        } else {
          boundarySegments[w].push({ x1: curA, y1: yCoord, x2: curB, y2: yCoord, inX: 0, inY });
          curA = spans[i].x1;
          curB = spans[i].x2;
        }
      }
      boundarySegments[w].push({ x1: curA, y1: yCoord, x2: curB, y2: yCoord, inX: 0, inY });
    }

    for (const spans of vRawByWard[w].values()) {
      spans.sort((p, q) => p.y1 - q.y1);
      let curA = spans[0].y1;
      let curB = spans[0].y2;
      const xCoord = spans[0].x;
      const inX = spans[0].inX;
      for (let i = 1; i < spans.length; i++) {
        if (spans[i].y1 <= curB + 1e-6) {
          curB = Math.max(curB, spans[i].y2);
        } else {
          boundarySegments[w].push({ x1: xCoord, y1: curA, x2: xCoord, y2: curB, inX, inY: 0 });
          curA = spans[i].y1;
          curB = spans[i].y2;
        }
      }
      boundarySegments[w].push({ x1: xCoord, y1: curA, x2: xCoord, y2: curB, inX, inY: 0 });
    }
  }

  return { tileLists, labelCoords, boundarySegments };
}

export function pickUniqueWardName(
  kind: NeighbourhoodKind,
  distFromDt: number,
  rng: () => number,
  usedNames: Set<string>,
  islandHint?: string
): string {
  if (kind === 'port') {
    const portCandidates = ['Portlands', 'The Portlands', 'Harbour Portlands'];
    for (const cand of portCandidates) {
      if (!usedNames.has(cand.toLowerCase())) {
        usedNames.add(cand.toLowerCase());
        return cand;
      }
    }
  }

  if (kind === 'island') {
    if (islandHint && !usedNames.has(islandHint.toLowerCase())) {
      usedNames.add(islandHint.toLowerCase());
      return islandHint;
    }
    for (const isl of ISLAND_FALLBACK_NAMES) {
      if (!usedNames.has(isl.toLowerCase())) {
        usedNames.add(isl.toLowerCase());
        return isl;
      }
    }
  }

  const tierPool =
    kind === 'urban' && distFromDt <= 36
      ? [...CORE_NEIGHBOURHOOD_NAMES, ...INNER_NEIGHBOURHOOD_NAMES, ...OUTER_NEIGHBOURHOOD_NAMES]
      : kind === 'rural' || distFromDt >= 54
      ? [...OUTER_NEIGHBOURHOOD_NAMES, ...INNER_NEIGHBOURHOOD_NAMES]
      : [...INNER_NEIGHBOURHOOD_NAMES, ...OUTER_NEIGHBOURHOOD_NAMES, ...CORE_NEIGHBOURHOOD_NAMES];

  const offset = Math.floor(rng() * tierPool.length);
  for (let i = 0; i < tierPool.length; i++) {
    const cand = tierPool[(offset + i) % tierPool.length];
    if (!usedNames.has(cand.toLowerCase())) {
      usedNames.add(cand.toLowerCase());
      return cand;
    }
  }

  for (const prefix of ['North', 'West', 'East', 'Upper']) {
    for (const base of OUTER_NEIGHBOURHOOD_NAMES) {
      const cand = `${prefix} ${base}`;
      if (!usedNames.has(cand.toLowerCase())) {
        usedNames.add(cand.toLowerCase());
        return cand;
      }
    }
  }
  const fallback = `Ward ${usedNames.size + 1}`;
  usedNames.add(fallback.toLowerCase());
  return fallback;
}

export function isWardContiguous(wardIdx: number, wardArr: Int32Array, tiles: number[]): boolean {
  if (tiles.length <= 1) return true;
  const seen = new Set<number>([tiles[0]]);
  const q: number[] = [tiles[0]];
  let head = 0;
  while (head < q.length) {
    const ci = q[head++];
    const cx = ci % GRID_W;
    const cy = Math.floor(ci / GRID_W);
    for (const [dx, dy] of BFS_DIRS) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (!inBounds(nx, ny)) continue;
      const ni = idxOf(nx, ny);
      if (wardArr[ni] === wardIdx && !seen.has(ni)) {
        seen.add(ni);
        q.push(ni);
      }
    }
  }
  return seen.size === tiles.length;
}
