import {
  AirportComplex,
  GRID_H,
  GRID_W,
  POI,
  TileCoord,
  UNION_HUB_NAMES,
} from '../../types/game';
import {
  BFS_DIRS,
  CityGridBuffers,
  findNonRoadParcel,
  hasParallelSurfaceRoadNeighbor,
  idxOf,
  inBounds,
  markAxis,
} from './genHelpers';
import { UnionPlacementInfo } from './regionalRailGen';

export function placeAirportComplex(buf: CityGridBuffers): {
  airportComplex?: AirportComplex;
  airportAnchor: TileCoord;
} {
  const {
    cityName,
    rng,
    dtX,
    dtY,
    zoneArr,
    densityArr,
    roadTierArr,
    roadGradeArr,
    roadAxisArr,
    airportTileSet,
  } = buf;
  let airportAnchor: TileCoord = { x: 25, y: 122 };

  const isNearHighwayOrWater = (tx: number, ty: number, pad: number): boolean => {
    for (let dy = -pad; dy <= pad; dy++) {
      for (let dx = -pad; dx <= pad; dx++) {
        const cx = tx + dx;
        const cy = ty + dy;
        if (!inBounds(cx, cy)) return true;
        const ci = idxOf(cx, cy);
        if (zoneArr[ci] === 0 || roadTierArr[ci] >= 5) return true;
      }
    }
    return false;
  };

  let bestCandidate: {
    score: number;
    runwayRect: { x: number; y: number; w: number; h: number };
    terminalRect: { x: number; y: number; w: number; h: number };
    tiles: TileCoord[];
  } | null = null;

  for (let by = 8; by <= GRID_H - 42; by += 2) {
    for (let bx = 8; bx <= GRID_W - 24; bx += 2) {
      const cx = bx + 7;
      const cy = by + 3;
      if (Math.hypot(cx - dtX, cy - dtY) < 48) continue;
      if (Math.hypot(cx - 62, cy - 68) < 24) continue;
      if (Math.hypot(cx - 196, cy - 74) < 24) continue;

      const runwayRect = { x: bx, y: by + 4, w: 14, h: 3 };
      const terminalRect = { x: bx + 4, y: by, w: 6, h: 4 };
      const allRects = [runwayRect, terminalRect];

      let valid = true;
      let undevInFootprint = 0;
      let roadCuts = 0;
      const tiles: TileCoord[] = [];
      const seen = new Set<string>();

      for (const rect of allRects) {
        for (let ry = rect.y; ry < rect.y + rect.h && valid; ry++) {
          for (let rx = rect.x; rx < rect.x + rect.w && valid; rx++) {
            if (!inBounds(rx, ry)) {
              valid = false;
              break;
            }
            const ti = idxOf(rx, ry);
            if (zoneArr[ti] === 0 || zoneArr[ti] === 5 || roadTierArr[ti] >= 3) {
              valid = false;
              break;
            }
            const k = `${rx},${ry}`;
            if (!seen.has(k)) {
              seen.add(k);
              tiles.push({ x: rx, y: ry });
              if (zoneArr[ti] === 1) undevInFootprint++;
              if (roadTierArr[ti] > 0) roadCuts++;
            }
          }
        }
      }

      if (!valid) continue;
      if (undevInFootprint < Math.floor(tiles.length * 0.55)) continue;
      if (
        isNearHighwayOrWater(bx, by, 2) ||
        isNearHighwayOrWater(bx + 13, by + 6, 2) ||
        isNearHighwayOrWater(bx + 7, by + 3, 2)
      ) {
        continue;
      }

      let bufferScore = 0;
      for (let ry = by - 3; ry <= by + 9; ry++) {
        for (let rx = bx - 3; rx <= bx + 16; rx++) {
          if (!inBounds(rx, ry)) {
            bufferScore -= 3;
            continue;
          }
          const ti = idxOf(rx, ry);
          const z = zoneArr[ti];
          if (z === 1) bufferScore += 1.2;
          else if (z === 2) bufferScore -= 2.2;
          else if (z === 3 || z === 4) bufferScore -= 4.5;
          else if (z === 0) bufferScore -= 4;
          if (roadTierArr[ti] >= 5) bufferScore -= 8;
        }
      }

      const totalScore =
        undevInFootprint * 3.5 + bufferScore - roadCuts * 2.5 + rng() * 14;
      if (!bestCandidate || totalScore > bestCandidate.score) {
        bestCandidate = { score: totalScore, runwayRect, terminalRect, tiles };
      }
    }
  }

  if (!bestCandidate) {
    for (let baseY = 121; baseY >= 99; baseY -= 2) {
      const runwayRect = { x: 14, y: baseY + 4, w: 14, h: 3 };
      const terminalRect = { x: 22, y: baseY, w: 6, h: 4 };
      let valid = true;
      const tiles: TileCoord[] = [];
      const seen = new Set<string>();
      for (const rect of [runwayRect, terminalRect]) {
        for (let ry = rect.y; ry < rect.y + rect.h && valid; ry++) {
          for (let rx = rect.x; rx < rect.x + rect.w && valid; rx++) {
            if (!inBounds(rx, ry)) {
              valid = false;
              break;
            }
            const ti = idxOf(rx, ry);
            if (zoneArr[ti] === 0 || roadTierArr[ti] >= 3) {
              valid = false;
              break;
            }
            const k = `${rx},${ry}`;
            if (!seen.has(k)) {
              seen.add(k);
              tiles.push({ x: rx, y: ry });
            }
          }
        }
      }
      if (valid) {
        bestCandidate = { score: 0, runwayRect, terminalRect, tiles };
        break;
      }
    }
  }

  if (!bestCandidate) return { airportComplex: undefined, airportAnchor };

  for (const t of bestCandidate.tiles) {
    const ti = idxOf(t.x, t.y);
    roadTierArr[ti] = 0;
    roadAxisArr[ti] = '';
    roadGradeArr[ti] = 0;
    zoneArr[ti] = 6;
    densityArr[ti] = 3;
    airportTileSet.add(ti);
  }

  const term = bestCandidate.terminalRect;
  const rwRect = bestCandidate.runwayRect;
  const minAx = Math.min(term.x, rwRect.x) - 1;
  const maxAx = Math.max(term.x + term.w, rwRect.x + rwRect.w);
  const minAy = Math.min(term.y, rwRect.y) - 1;
  const maxAy = Math.max(term.y + term.h, rwRect.y + rwRect.h);
  for (let px = term.x - 1; px <= term.x + term.w; px++) {
    const py = term.y - 1;
    if (!inBounds(px, py)) continue;
    const pi = idxOf(px, py);
    if (
      zoneArr[pi] !== 0 &&
      zoneArr[pi] !== 5 &&
      roadTierArr[pi] < 5 &&
      !airportTileSet.has(pi) &&
      !hasParallelSurfaceRoadNeighbor(roadTierArr, roadAxisArr, px, py, 'H')
    ) {
      if (roadTierArr[pi] < 2) roadTierArr[pi] = 2;
      markAxis(roadAxisArr, pi, 'H');
    }
  }
  for (let py = minAy; py <= maxAy; py++) {
    for (const px of [minAx, maxAx]) {
      if (!inBounds(px, py)) continue;
      const pi = idxOf(px, py);
      if (zoneArr[pi] === 0 || zoneArr[pi] === 5 || roadTierArr[pi] >= 5 || airportTileSet.has(pi)) continue;
      const touchesTopOrTerm = py >= term.y - 1 && py <= rwRect.y + rwRect.h;
      if (
        touchesTopOrTerm &&
        (px === term.x - 1 || px === term.x + term.w) &&
        !hasParallelSurfaceRoadNeighbor(roadTierArr, roadAxisArr, px, py, 'V')
      ) {
        if (roadTierArr[pi] < 2) roadTierArr[pi] = 2;
        markAxis(roadAxisArr, pi, 'V');
      }
    }
  }
  const roadStartX = term.x + Math.floor(term.w / 2);
  const roadStartY = term.y - 1;
  if (inBounds(roadStartX, roadStartY) && zoneArr[idxOf(roadStartX, roadStartY)] !== 0) {
    const q: number[] = [];
    const parent = new Map<number, number>();
    for (let rx = term.x; rx < term.x + term.w; rx++) {
      const ey = term.y - 1;
      if (!inBounds(rx, ey)) continue;
      const ei = idxOf(rx, ey);
      if (zoneArr[ei] !== 0 && zoneArr[ei] !== 5 && roadTierArr[ei] < 5 && !airportTileSet.has(ei)) {
        parent.set(ei, -1);
        q.push(ei);
      }
    }
    let hitRoad: number | null = null;
    let head = 0;
    while (head < q.length && head < 1800) {
      const ci = q[head++];
      if (
        roadTierArr[ci] >= 2 &&
        roadTierArr[ci] <= 4 &&
        !(Math.floor(ci / GRID_W) === term.y - 1 && ci % GRID_W >= term.x && ci % GRID_W < term.x + term.w)
      ) {
        hitRoad = ci;
        break;
      }
      const cx = ci % GRID_W;
      const cy = Math.floor(ci / GRID_W);
      for (const [dx, dy] of BFS_DIRS) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (!inBounds(nx, ny)) continue;
        const ni = idxOf(nx, ny);
        if (parent.has(ni)) continue;
        if (zoneArr[ni] === 0 || zoneArr[ni] === 5 || airportTileSet.has(ni)) continue;
        if (roadTierArr[ni] >= 5) continue;
        parent.set(ni, ci);
        q.push(ni);
      }
    }
    if (hitRoad !== null) {
      let cur = hitRoad;
      while (cur !== -1) {
        const prev = parent.get(cur) ?? -1;
        if (roadTierArr[cur] === 0) {
          const cx = cur % GRID_W;
          const px = prev >= 0 ? prev % GRID_W : cx;
          roadTierArr[cur] = 2;
          markAxis(roadAxisArr, cur, cx !== px ? 'H' : 'V');
        }
        cur = prev;
      }
    }
  }

  airportAnchor = { x: term.x + 3, y: term.y + 1 };
  return {
    airportComplex: {
      name: `${cityName} Intl. Airport`,
      runwayRect: bestCandidate.runwayRect,
      terminalRect: bestCandidate.terminalRect,
      tiles: bestCandidate.tiles,
    },
    airportAnchor,
  };
}

export function placeUnionHub(buf: CityGridBuffers, pois: POI[]): UnionPlacementInfo {
  const { rng, dtX, dtY, zoneArr, densityArr, roadTierArr, airportTileSet, universityTileSet, portTileSet } = buf;
  const unionName = UNION_HUB_NAMES[Math.floor(rng() * UNION_HUB_NAMES.length)];

  const UNION_W = 3;
  const UNION_H = 2;
  let unionOrigin: TileCoord | null = null;
  for (let r = 0; r <= 20 && !unionOrigin; r++) {
    for (let oy = -r; oy <= r && !unionOrigin; oy++) {
      for (let ox = -r; ox <= r && !unionOrigin; ox++) {
        if (Math.max(Math.abs(ox), Math.abs(oy)) !== r) continue;
        const ux = dtX + 3 + ox;
        const uy = dtY + 3 + oy;
        let ok = true;
        let hasRoad = false;
        for (let dy = 0; dy < UNION_H && ok; dy++) {
          for (let dx = 0; dx < UNION_W && ok; dx++) {
            if (!inBounds(ux + dx, uy + dy)) {
              ok = false;
              break;
            }
            const ti = idxOf(ux + dx, uy + dy);
            if (
              zoneArr[ti] === 0 ||
              zoneArr[ti] === 5 ||
              roadTierArr[ti] > 0 ||
              airportTileSet.has(ti) ||
              universityTileSet.has(ti) ||
              portTileSet.has(ti)
            ) {
              ok = false;
              break;
            }
            for (const [rx, ry] of BFS_DIRS) {
              const nx = ux + dx + rx;
              const ny = uy + dy + ry;
              if (inBounds(nx, ny)) {
                const rt = roadTierArr[idxOf(nx, ny)];
                if (rt >= 1 && rt <= 4) hasRoad = true;
              }
            }
          }
        }
        if (ok && hasRoad) {
          unionOrigin = { x: ux, y: uy };
        }
      }
    }
  }
  if (!unionOrigin) {
    const fb = findNonRoadParcel(buf, dtX + 4, dtY + 4, [], 2, false, true, false);
    unionOrigin = {
      x: Math.max(2, Math.min(GRID_W - UNION_W - 2, fb.x)),
      y: Math.max(2, Math.min(GRID_H - UNION_H - 2, fb.y)),
    };
  }
  const unionRect = { x: unionOrigin.x, y: unionOrigin.y, w: UNION_W, h: UNION_H };
  for (let dy = 0; dy < UNION_H; dy++) {
    for (let dx = 0; dx < UNION_W; dx++) {
      if (inBounds(unionRect.x + dx, unionRect.y + dy)) {
        const ui = idxOf(unionRect.x + dx, unionRect.y + dy);
        zoneArr[ui] = 6;
        densityArr[ui] = 3;
      }
    }
  }
  const unionWestTile = { x: unionRect.x, y: unionRect.y + 1 };
  const unionSpot = { x: unionRect.x + 1, y: unionRect.y + 1 };
  const unionEastTile = { x: Math.min(GRID_W - 2, unionRect.x + 2), y: unionRect.y + 1 };
  const pickOffRoadThroatY = (tx: number, baseY: number): number => {
    for (const dy of [0, -1, 1, -2, 2, -3, 3]) {
      const cy = Math.max(4, Math.min(GRID_H - 28, baseY + dy));
      if (!inBounds(tx, cy)) continue;
      const ci = idxOf(tx, cy);
      if (zoneArr[ci] !== 0 && roadTierArr[ci] === 0) return cy;
    }
    return baseY;
  };
  const westThroatX = Math.max(4, unionRect.x - 6);
  const eastThroatX = Math.min(GRID_W - 5, unionRect.x + UNION_W + 5);
  const westThroat = { x: westThroatX, y: pickOffRoadThroatY(westThroatX, unionRect.y + 1) };
  const eastThroat = { x: eastThroatX, y: pickOffRoadThroatY(eastThroatX, unionRect.y + 1) };

  pois.push({
    x: unionRect.x,
    y: unionRect.y,
    rect: unionRect,
    type: 'union_hub',
    name: unionName,
    icon: '🚆',
    weight: 100,
    shiftPattern: 'commuter',
  });

  return {
    unionName,
    unionRect,
    unionSpot,
    unionWestTile,
    unionEastTile,
    westThroat,
    eastThroat,
  };
}
