import {
  GRID_H,
  GRID_W,
  NeighbourhoodKind,
  TileCoord,
} from '../../types/game';
import { BFS_DIRS, idxOf, inBounds } from './genHelpers';

export interface RegionalLineGeom {
  path: TileCoord[];
  stations: { x: number; y: number; isUnion?: boolean }[];
}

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
