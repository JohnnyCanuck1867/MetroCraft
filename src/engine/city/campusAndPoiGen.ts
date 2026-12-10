import {
  AirportComplex,
  GRID_H,
  GRID_W,
  POI,
  PortComplex,
  SchoolComplex,
  TileCoord,
  UNION_HUB_NAMES,
  UniversityComplex,
} from '../../types/game';
import {
  BFS_DIRS,
  CityGridBuffers,
  findNonRoadParcel,
  hasParallelSurfaceRoadNeighbor,
  hasRoadAdjacentEdge,
  idxOf,
  inBounds,
  markAxis,
  pruneDeadEndStreets,
  recomputeSurfaceRoadAxes,
} from './genHelpers';
import { UnionPlacementInfo } from './regionalRailGen';

export interface AnchorPark {
  x: number;
  y: number;
  w: number;
  h: number;
  name: string;
}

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

export function countUniversityRoadContact(
  roadTierArr: number[],
  tileSet: Set<number>,
  tileList: TileCoord[]
): { contactCount: number; collectorOrArterialContacts: number } {
  let contactCount = 0;
  let collectorOrArterialContacts = 0;
  for (const t of tileList) {
    let touchesSurvivingRoad = false;
    let touchesMajorRoad = false;
    for (const [dx, dy] of BFS_DIRS) {
      const nx = t.x + dx;
      const ny = t.y + dy;
      if (!inBounds(nx, ny)) continue;
      const ni = idxOf(nx, ny);
      if (tileSet.has(ni)) continue;
      const rt = roadTierArr[ni];
      if (rt >= 2 && rt <= 4) {
        touchesSurvivingRoad = true;
        touchesMajorRoad = true;
      } else if (rt === 1) {
        let extNbrs = 0;
        for (const [ex, ey] of BFS_DIRS) {
          const rx = nx + ex;
          const ry = ny + ey;
          if (!inBounds(rx, ry)) continue;
          const ri = idxOf(rx, ry);
          if (!tileSet.has(ri) && roadTierArr[ri] >= 1 && roadTierArr[ri] <= 4) {
            extNbrs++;
          }
        }
        if (extNbrs >= 2) touchesSurvivingRoad = true;
      }
    }
    if (touchesSurvivingRoad) contactCount++;
    if (touchesMajorRoad) collectorOrArterialContacts++;
  }
  return { contactCount, collectorOrArterialContacts };
}

export function placeUniversityComplex(buf: CityGridBuffers): {
  universityComplex?: UniversityComplex;
  universityAnchor: TileCoord;
} {
  const {
    rng,
    dtX,
    dtY,
    zoneArr,
    densityArr,
    roadTierArr,
    roadGradeArr,
    roadAxisArr,
    airportTileSet,
    universityTileSet,
  } = buf;
  let universityAnchor: TileCoord = { x: dtX - 16, y: dtY - 12 };

  const districtCenters: TileCoord[] = [
    { x: 74, y: 80 },
    { x: 102, y: 80 },
    { x: 132, y: 80 },
    { x: 140, y: 56 },
    { x: 102, y: 56 },
    { x: 180, y: 56 },
    { x: 74, y: 122 },
    { x: 134, y: 124 },
    { x: 98, y: 100 },
  ].sort(() => rng() - 0.5);

  type UnivChoice = {
    score: number;
    bx: number;
    by: number;
    libraryRect: { x: number; y: number; w: number; h: number; role: 'library' };
    academicRect: { x: number; y: number; w: number; h: number; role: 'academic' };
    quadRect: { x: number; y: number; w: number; h: number; role: 'quad' };
    athleticsRect: { x: number; y: number; w: number; h: number; role: 'athletics' };
    tiles: TileCoord[];
    tileSet: Set<number>;
  };

  const pickBestUniversity = (): UnivChoice | null => {
    const bestRef: { current: UnivChoice | null } = { current: null };

    for (const center of districtCenters) {
      for (let radius = 0; radius <= 8; radius++) {
        for (let oy = -radius; oy <= radius; oy++) {
          for (let ox = -radius; ox <= radius; ox++) {
            if (Math.max(Math.abs(ox), Math.abs(oy)) !== radius) continue;
            const bx = center.x + ox;
            const by = center.y + oy;
            if (bx < 12 || bx + 10 >= GRID_W - 12 || by < 12 || by + 10 >= GRID_H - 28) continue;

            const libraryRect = { x: bx + 2, y: by, w: 6, h: 3, role: 'library' as const };
            const academicRect = { x: bx + 1, y: by + 2, w: 8, h: 6, role: 'academic' as const };
            const quadRect = { x: bx + 3, y: by + 3, w: 4, h: 3, role: 'quad' as const };
            const athleticsRect = { x: bx, y: by + 7, w: 7, h: 3, role: 'athletics' as const };
            const footprintRects = [libraryRect, academicRect, athleticsRect];

            let valid = true;
            const tiles: TileCoord[] = [];
            const seen = new Set<string>();
            const candSet = new Set<number>();

            for (const rect of footprintRects) {
              for (let ry = rect.y; ry < rect.y + rect.h && valid; ry++) {
                for (let rx = rect.x; rx < rect.x + rect.w && valid; rx++) {
                  if (!inBounds(rx, ry)) {
                    valid = false;
                    break;
                  }
                  const ti = idxOf(rx, ry);
                  if (
                    zoneArr[ti] === 0 ||
                    zoneArr[ti] === 5 ||
                    roadTierArr[ti] >= 3 ||
                    airportTileSet.has(ti)
                  ) {
                    valid = false;
                    break;
                  }
                  const k = `${rx},${ry}`;
                  if (!seen.has(k)) {
                    seen.add(k);
                    tiles.push({ x: rx, y: ry });
                    candSet.add(ti);
                  }
                }
              }
            }

            if (!valid) continue;

            const { contactCount, collectorOrArterialContacts } = countUniversityRoadContact(
              roadTierArr,
              candSet,
              tiles
            );
            if (contactCount < 4) continue;

            const score =
              contactCount * 2 +
              collectorOrArterialContacts * 3 -
              radius * 0.8 +
              rng() * 1.5;

            if (!bestRef.current || score > bestRef.current.score) {
              bestRef.current = {
                score,
                bx,
                by,
                libraryRect,
                academicRect,
                quadRect,
                athleticsRect,
                tiles,
                tileSet: candSet,
              };
            }
          }
        }
      }
      if (bestRef.current && bestRef.current.score >= 16) return bestRef.current;
    }

    return bestRef.current;
  };

  const bestChoice = pickBestUniversity();
  if (!bestChoice) return { universityComplex: undefined, universityAnchor };

  for (const t of bestChoice.tiles) {
    const ti = idxOf(t.x, t.y);
    roadTierArr[ti] = 0;
    roadAxisArr[ti] = '';
    roadGradeArr[ti] = 0;
    zoneArr[ti] = 6;
    densityArr[ti] = 3;
    universityTileSet.add(ti);
  }
  const touchesCampus8 = (cx: number, cy: number): boolean => {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dy === 0) continue;
        if (inBounds(cx + dx, cy + dy) && universityTileSet.has(idxOf(cx + dx, cy + dy))) {
          return true;
        }
      }
    }
    return false;
  };
  const uMinX = bestChoice.bx - 1;
  const uMaxX = bestChoice.bx + 10;
  const uMinY = bestChoice.by - 1;
  const uMaxY = bestChoice.by + 10;
  for (let ux = uMinX; ux <= uMaxX; ux++) {
    for (const uy of [uMinY, uMaxY]) {
      if (!inBounds(ux, uy)) continue;
      const ui = idxOf(ux, uy);
      const isCorner = ux === uMinX || ux === uMaxX;
      if (
        zoneArr[ui] !== 0 &&
        zoneArr[ui] !== 5 &&
        roadTierArr[ui] === 0 &&
        !universityTileSet.has(ui) &&
        !airportTileSet.has(ui) &&
        touchesCampus8(ux, uy) &&
        !hasParallelSurfaceRoadNeighbor(roadTierArr, roadAxisArr, ux, uy, 'H') &&
        (!isCorner || !hasParallelSurfaceRoadNeighbor(roadTierArr, roadAxisArr, ux, uy, 'V'))
      ) {
        roadTierArr[ui] = 2;
        markAxis(roadAxisArr, ui, 'H');
      }
    }
  }
  for (let uy = uMinY; uy <= uMaxY; uy++) {
    for (const ux of [uMinX, uMaxX]) {
      if (!inBounds(ux, uy)) continue;
      const ui = idxOf(ux, uy);
      if (
        zoneArr[ui] !== 0 &&
        zoneArr[ui] !== 5 &&
        roadTierArr[ui] === 0 &&
        !universityTileSet.has(ui) &&
        !airportTileSet.has(ui) &&
        touchesCampus8(ux, uy) &&
        !hasParallelSurfaceRoadNeighbor(roadTierArr, roadAxisArr, ux, uy, 'V')
      ) {
        roadTierArr[ui] = 2;
        markAxis(roadAxisArr, ui, 'V');
      }
    }
  }
  universityAnchor = { x: bestChoice.bx + 4, y: bestChoice.by + 5 };
  return {
    universityComplex: {
      name: 'Provincial University Campus',
      bounds: { x: bestChoice.bx, y: bestChoice.by, w: 10, h: 10 },
      quadRect: {
        x: bestChoice.quadRect.x,
        y: bestChoice.quadRect.y,
        w: bestChoice.quadRect.w,
        h: bestChoice.quadRect.h,
      },
      rects: [
        bestChoice.libraryRect,
        bestChoice.academicRect,
        bestChoice.quadRect,
        bestChoice.athleticsRect,
      ],
      tiles: bestChoice.tiles,
    },
    universityAnchor,
  };
}

export function ensureUniversityRoadAccess(
  buf: CityGridBuffers,
  universityComplex: UniversityComplex | undefined
): void {
  if (!universityComplex) return;
  const { zoneArr, roadTierArr, roadAxisArr, airportTileSet, universityTileSet } = buf;
  const postCheck = countUniversityRoadContact(roadTierArr, universityTileSet, universityComplex.tiles);
  if (postCheck.contactCount < 4) {
    const lib = universityComplex.rects.find((r) => r.role === 'library');
    if (lib) {
      const fy = lib.y - 1;
      for (let fx = lib.x; fx < lib.x + lib.w; fx++) {
        if (!inBounds(fx, fy)) continue;
        const fi = idxOf(fx, fy);
        if (
          zoneArr[fi] !== 0 &&
          zoneArr[fi] !== 5 &&
          roadTierArr[fi] === 0 &&
          !hasParallelSurfaceRoadNeighbor(roadTierArr, roadAxisArr, fx, fy, 'H')
        ) {
          roadTierArr[fi] = 2;
          markAxis(roadAxisArr, fi, 'H');
        }
      }
      const parent = new Map<number, number>();
      const q: number[] = [];
      for (let fx = lib.x; fx < lib.x + lib.w; fx++) {
        if (!inBounds(fx, fy)) continue;
        const fi = idxOf(fx, fy);
        if (roadTierArr[fi] >= 1 && roadTierArr[fi] <= 4) {
          parent.set(fi, -1);
          q.push(fi);
        }
      }
      let hitRoad: number | null = null;
      let head = 0;
      while (head < q.length && head < 1800) {
        const ci = q[head++];
        const cx = ci % GRID_W;
        const cy = Math.floor(ci / GRID_W);
        if (roadTierArr[ci] >= 1 && roadTierArr[ci] <= 4 && !(cy === fy && cx >= lib.x && cx < lib.x + lib.w)) {
          hitRoad = ci;
          break;
        }
        for (const [dx, dy] of BFS_DIRS) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (!inBounds(nx, ny)) continue;
          const ni = idxOf(nx, ny);
          if (parent.has(ni)) continue;
          if (zoneArr[ni] === 0 || zoneArr[ni] === 5 || universityTileSet.has(ni) || airportTileSet.has(ni)) continue;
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
  }
}

export function placePortComplex(buf: CityGridBuffers): PortComplex | undefined {
  const {
    cityName,
    rng,
    dtX,
    zoneArr,
    densityArr,
    roadTierArr,
    roadGradeArr,
    roadAxisArr,
    islandTileSet,
    airportTileSet,
    universityTileSet,
    portTileSet,
    portFrontageSet,
    hStreetNames,
    vStreetNames,
  } = buf;

  const isRiverWater = (tx: number, ty: number): boolean => {
    const ravineX = Math.floor(GRID_W * 0.68) + Math.sin(ty * 0.065) * 11;
    return Math.abs(tx - ravineX) < 6;
  };

  // Scan Great Lake shoreline for each column x (must have open lake water >= 6 tiles deep below y)
  const lakeShoreY = new Int16Array(GRID_W).fill(-1);
  for (let x = 8; x < GRID_W - 8; x++) {
    for (let y = GRID_H - 8; y >= 95; y--) {
      const ti = idxOf(x, y);
      if (zoneArr[ti] === 0 || islandTileSet.has(ti)) continue;
      let openLakeBelow = true;
      for (let wy = 1; wy <= 6; wy++) {
        const wi = idxOf(x, y + wy);
        if (!inBounds(x, y + wy) || zoneArr[wi] !== 0 || islandTileSet.has(wi)) {
          openLakeBelow = false;
          break;
        }
      }
      if (!openLakeBelow) continue;
      // Verify wide lake (not narrow river mouth)
      if (isRiverWater(x, y + 3)) continue;
      lakeShoreY[x] = y;
      break;
    }
  }

  const desiredLen = 17 + Math.floor(rng() * 7); // 17..23 (within 15..25)
  const candidateLengths = Array.from(
    new Set([desiredLen, 20, 18, 16, 15])
  );

  interface LakeCand {
    xStart: number;
    len: number;
    topY: number;
    shoreYs: number[];
    score: number;
  }
  let bestLake: LakeCand | null = null;

  for (const len of candidateLengths) {
    for (let xStart = 12; xStart <= GRID_W - 12 - len; xStart += 2) {
      // Keep well clear of Ferry Dock & Harbour Island landing at dtX
      if (xStart + len > dtX - 16 && xStart < dtX + 16) continue;

      const shoreYs: number[] = [];
      let continuous = true;
      let minSy = GRID_H;
      let maxSy = 0;

      for (let x = xStart; x < xStart + len; x++) {
        const sy = lakeShoreY[x];
        if (sy < 0) {
          continuous = false;
          break;
        }
        if (x > xStart && Math.abs(sy - lakeShoreY[x - 1]) > 2) {
          continuous = false;
          break;
        }
        shoreYs.push(sy);
        if (sy < minSy) minSy = sy;
        if (sy > maxSy) maxSy = sy;
      }
      if (!continuous) continue;
      if (maxSy - minSy > 2) continue;

      // Choose topY so port depth (sy - topY) stays strictly 4..6 tiles everywhere
      const depthSpan = maxSy - minSy;
      const topY = depthSpan === 2 ? minSy - 4 : minSy - 5;
      if (topY < 105) continue;

      // Ensure inland 4-lane arterial band (topY - 1, topY) and port interior avoid parks, highways, ramps, airport, univ
      let valid = true;
      let indScore = 0;
      let crossMajorCount = 0;
      for (let x = xStart - 1; x <= xStart + len && valid; x++) {
        const sy =
          x < xStart
            ? shoreYs[0]
            : x >= xStart + len
            ? shoreYs[len - 1]
            : shoreYs[x - xStart];
        const isCore = x >= xStart && x < xStart + len;
        for (let y = topY - 1; y <= sy && valid; y++) {
          if (!inBounds(x, y)) {
            valid = false;
            break;
          }
          const ti = idxOf(x, y);
          if (zoneArr[ti] === 0 || zoneArr[ti] === 5 || islandTileSet.has(ti)) {
            valid = false;
            break;
          }
          if (airportTileSet.has(ti) || universityTileSet.has(ti)) {
            valid = false;
            break;
          }
          if (roadTierArr[ti] >= 5) {
            valid = false;
            break;
          }
          if (isCore && y >= topY + 1) {
            if (zoneArr[ti] === 4) indScore += 3;
            else if (zoneArr[ti] === 1) indScore += 1.4;
            else if (zoneArr[ti] === 2) indScore -= 0.4;
            if (roadTierArr[ti] >= 3) crossMajorCount++;
          }
        }
        // Keep 2-tile separation north of arterial from another parallel H arterial
        for (const ny of [topY - 2, topY - 3]) {
          if (inBounds(x, ny)) {
            const ni = idxOf(x, ny);
            if (roadTierArr[ni] >= 3 && roadAxisArr[ni] === 'H') {
              valid = false;
            }
          }
        }
      }
      if (!valid) continue;

      // Prefer siting cleanly between vertical arterials (not cutting through 4-lane V arterials mid-zone) + near industrial/harbour bays
      const roadPenalty = crossMajorCount * 2.5;
      const flatBonus = (2 - depthSpan) * 8;
      const score = indScore + flatBonus - roadPenalty + len * 1.2 + rng() * 10;
      if (!bestLake || score > bestLake.score) {
        bestLake = { xStart, len, topY, shoreYs, score };
      }
    }
    if (bestLake) break;
  }

  if (bestLake) {
    const { xStart, len, topY, shoreYs } = bestLake;
    const tiles: TileCoord[] = [];
    const arterialTiles: TileCoord[] = [];

    // 1. Stamp interior Industrial Yellow (zone = 4, density 2-3) & clear stray local roads
    for (let dx = 0; dx < len; dx++) {
      const x = xStart + dx;
      const sy = shoreYs[dx];
      for (let y = topY + 1; y <= sy; y++) {
        const ti = idxOf(x, y);
        if (roadTierArr[ti] > 0 && roadTierArr[ti] <= 2) {
          roadTierArr[ti] = 0;
          roadAxisArr[ti] = '';
          roadGradeArr[ti] = 0;
        }
        if (roadTierArr[ti] === 0) {
          zoneArr[ti] = 4;
          densityArr[ti] = y === sy || y === topY + 1 ? 3 : 2;
        }
        portTileSet.add(ti);
        tiles.push({ x, y });
      }
    }

    // 2. Stamp continuous 4-lane (tier 3) divided arterial along inland edge (topY - 1 and topY)
    hStreetNames[topY - 1] = 'Portway Ave';
    hStreetNames[topY] = 'Portway Ave';
    const stampPortArterialTile = (ax: number, ay: number) => {
      if (!inBounds(ax, ay)) return false;
      const ai = idxOf(ax, ay);
      if (
        zoneArr[ai] === 0 ||
        zoneArr[ai] === 5 ||
        airportTileSet.has(ai) ||
        universityTileSet.has(ai) ||
        roadTierArr[ai] >= 5
      ) {
        return false;
      }
      if (roadTierArr[ai] < 3) roadTierArr[ai] = 3;
      markAxis(roadAxisArr, ai, 'H');
      portFrontageSet.add(ai);
      arterialTiles.push({ x: ax, y: ay });
      return true;
    };

    for (let x = xStart - 1; x <= xStart + len; x++) {
      stampPortArterialTile(x, topY - 1);
      stampPortArterialTile(x, topY);
    }

    // Extend West & East ends of the 4-lane arterial into the nearest existing arterial/collector
    for (const dir of [-1, 1] as const) {
      let cx = dir === -1 ? xStart - 2 : xStart + len + 1;
      for (let step = 0; step < 28; step++) {
        if (!inBounds(cx, topY) || !inBounds(cx, topY - 1)) break;
        const iTop = idxOf(cx, topY - 1);
        const iBot = idxOf(cx, topY);
        const alreadyRoad =
          (roadTierArr[iTop] >= 2 && roadTierArr[iTop] <= 4) ||
          (roadTierArr[iBot] >= 2 && roadTierArr[iBot] <= 4);
        const ok1 = stampPortArterialTile(cx, topY - 1);
        const ok2 = stampPortArterialTile(cx, topY);
        if (alreadyRoad || (!ok1 && !ok2)) break;
        cx += dir;
      }
    }

    // 3. Carve 2-3 internal Local (tier 1) dockside service spurs joined into a U-loop
    const minSyInPort = Math.min(...shoreYs);
    const loopY = Math.min(minSyInPort - 1, topY + 3);
    const spurXs =
      len >= 19
        ? [xStart + 3, xStart + Math.floor(len / 2), xStart + len - 4]
        : [xStart + 3, xStart + len - 4];

    for (const sx of spurXs) {
      for (let y = topY + 1; y <= loopY; y++) {
        const si = idxOf(sx, y);
        if (zoneArr[si] !== 0 && roadTierArr[si] < 3) {
          roadTierArr[si] = 1;
          markAxis(roadAxisArr, si, 'V');
          portFrontageSet.add(si);
        }
      }
    }
    if (loopY >= topY + 2) {
      for (let x = spurXs[0]; x <= spurXs[spurXs.length - 1]; x++) {
        const si = idxOf(x, loopY);
        if (zoneArr[si] !== 0 && roadTierArr[si] < 3) {
          roadTierArr[si] = 1;
          markAxis(roadAxisArr, si, 'H');
          portFrontageSet.add(si);
        }
      }
    }

    const midIdx = Math.floor(len / 2);
    const q1Idx = Math.floor(len * 0.22);
    const q3Idx = Math.floor(len * 0.78);
    const anchorAt = (idx: number): TileCoord => ({
      x: xStart + idx,
      y: Math.min(shoreYs[idx], topY + 2),
    });

    return {
      name: `Port of ${cityName}`,
      placement: 'lakefront',
      anchor: anchorAt(midIdx),
      anchors: [anchorAt(q1Idx), anchorAt(midIdx), anchorAt(q3Idx)],
      tiles,
      arterialTiles,
      berthEdgeDir: 'S',
    };
  }

  // Priority #2: Wide Riverfront Fallback (widen a section of the ravine river & place 4-6 deep x 15-20 vertical berth)
  const riverLen = 17;
  for (let yStart = 50; yStart <= 116; yStart += 4) {
    const bankXs: number[] = [];
    let ok = true;
    for (let y = yStart; y < yStart + riverLen; y++) {
      const ravineX = Math.floor(GRID_W * 0.68) + Math.sin(y * 0.065) * 11;
      let bankX = Math.round(ravineX) - 2;
      while (bankX > 120 && zoneArr[idxOf(bankX, y)] === 0) bankX--;
      if (zoneArr[idxOf(bankX, y)] === 0 || zoneArr[idxOf(bankX + 1, y)] !== 0) {
        ok = false;
        break;
      }
      bankXs.push(bankX);
    }
    if (!ok) continue;

    const minBx = Math.min(...bankXs);
    const maxBx = Math.max(...bankXs);
    if (maxBx - minBx > 2) continue;
    const leftEdgeX = maxBx - 5;

    let valid = true;
    for (let dy = 0; dy < riverLen && valid; dy++) {
      const y = yStart + dy;
      const bx = bankXs[dy];
      for (let x = leftEdgeX - 1; x <= bx && valid; x++) {
        const ti = idxOf(x, y);
        if (
          zoneArr[ti] === 0 ||
          zoneArr[ti] === 5 ||
          airportTileSet.has(ti) ||
          universityTileSet.has(ti) ||
          roadTierArr[ti] >= 5
        ) {
          valid = false;
        }
      }
    }
    if (!valid) continue;

    // Widen the river by 2 tiles on the east bank where safe so shipping channel feels spacious
    for (let dy = 0; dy < riverLen; dy++) {
      const y = yStart + dy;
      let wx = bankXs[dy] + 1;
      while (wx < GRID_W - 8 && zoneArr[idxOf(wx, y)] === 0) wx++;
      for (let k = 0; k < 2; k++) {
        if (inBounds(wx + k, y) && roadTierArr[idxOf(wx + k, y)] === 0 && zoneArr[idxOf(wx + k, y)] !== 5) {
          zoneArr[idxOf(wx + k, y)] = 0;
          densityArr[idxOf(wx + k, y)] = 0;
        }
      }
    }

    const tiles: TileCoord[] = [];
    const arterialTiles: TileCoord[] = [];
    for (let dy = 0; dy < riverLen; dy++) {
      const y = yStart + dy;
      const bx = bankXs[dy];
      for (let x = leftEdgeX + 1; x <= bx; x++) {
        const ti = idxOf(x, y);
        if (roadTierArr[ti] > 0 && roadTierArr[ti] <= 2) {
          roadTierArr[ti] = 0;
          roadAxisArr[ti] = '';
          roadGradeArr[ti] = 0;
        }
        if (roadTierArr[ti] === 0) {
          zoneArr[ti] = 4;
          densityArr[ti] = x === bx || x === leftEdgeX + 1 ? 3 : 2;
        }
        portTileSet.add(ti);
        tiles.push({ x, y });
      }
      for (const ax of [leftEdgeX - 1, leftEdgeX]) {
        const ai = idxOf(ax, y);
        if (roadTierArr[ai] < 3) roadTierArr[ai] = 3;
        markAxis(roadAxisArr, ai, 'V');
        portFrontageSet.add(ai);
        arterialTiles.push({ x: ax, y });
      }
    }
    vStreetNames[leftEdgeX - 1] = 'Portway Rd';
    vStreetNames[leftEdgeX] = 'Portway Rd';

    // Internal tier 1 U-loop spurs toward riverbank
    const loopX = Math.min(minBx - 1, leftEdgeX + 3);
    for (const sy of [yStart + 3, yStart + riverLen - 4]) {
      for (let x = leftEdgeX + 1; x <= loopX; x++) {
        const si = idxOf(x, sy);
        if (zoneArr[si] !== 0 && roadTierArr[si] < 3) {
          roadTierArr[si] = 1;
          markAxis(roadAxisArr, si, 'H');
          portFrontageSet.add(si);
        }
      }
    }
    if (loopX >= leftEdgeX + 2) {
      for (let y = yStart + 3; y <= yStart + riverLen - 4; y++) {
        const si = idxOf(loopX, y);
        if (zoneArr[si] !== 0 && roadTierArr[si] < 3) {
          roadTierArr[si] = 1;
          markAxis(roadAxisArr, si, 'V');
          portFrontageSet.add(si);
        }
      }
    }

    const midDy = Math.floor(riverLen / 2);
    return {
      name: `Port of ${cityName}`,
      placement: 'riverfront',
      anchor: { x: leftEdgeX + 2, y: yStart + midDy },
      anchors: [
        { x: leftEdgeX + 2, y: yStart + Math.floor(riverLen * 0.22) },
        { x: leftEdgeX + 2, y: yStart + midDy },
        { x: leftEdgeX + 2, y: yStart + Math.floor(riverLen * 0.78) },
      ],
      tiles,
      arterialTiles,
      berthEdgeDir: 'E',
    };
  }

  return undefined;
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

export function placeCivicPoisAndSchools(
  buf: CityGridBuffers,
  pois: POI[],
  anchorParks: AnchorPark[],
  airportComplex: AirportComplex | undefined,
  airportAnchor: TileCoord,
  universityComplex: UniversityComplex | undefined,
  universityAnchor: TileCoord,
  portComplex?: PortComplex
): SchoolComplex[] {
  const {
    cityName,
    dtX,
    dtY,
    zoneArr,
    densityArr,
    roadTierArr,
    roadAxisArr,
    roadGradeArr,
    regionalRowArr,
    airportTileSet,
    universityTileSet,
    portTileSet,
  } = buf;

  const hasSurfaceRoadContact = (
    sx: number,
    sy: number,
    sw: number,
    sh: number,
    minTier = 1
  ): boolean => {
    for (let dx = 0; dx < sw; dx++) {
      const nIdx = inBounds(sx + dx, sy - 1) ? idxOf(sx + dx, sy - 1) : -1;
      const sIdx = inBounds(sx + dx, sy + sh) ? idxOf(sx + dx, sy + sh) : -1;
      if (nIdx >= 0 && roadTierArr[nIdx] >= minTier && roadTierArr[nIdx] <= 4) return true;
      if (sIdx >= 0 && roadTierArr[sIdx] >= minTier && roadTierArr[sIdx] <= 4) return true;
    }
    for (let dy = 0; dy < sh; dy++) {
      const wIdx = inBounds(sx - 1, sy + dy) ? idxOf(sx - 1, sy + dy) : -1;
      const eIdx = inBounds(sx + sw, sy + dy) ? idxOf(sx + sw, sy + dy) : -1;
      if (wIdx >= 0 && roadTierArr[wIdx] >= minTier && roadTierArr[wIdx] <= 4) return true;
      if (eIdx >= 0 && roadTierArr[eIdx] >= minTier && roadTierArr[eIdx] <= 4) return true;
    }
    return false;
  };

  const canPlaceCivicRect = (
    sx: number,
    sy: number,
    sw: number,
    sh: number,
    allowOverwriteLocal = false
  ): boolean => {
    for (let dy = 0; dy < sh; dy++) {
      for (let dx = 0; dx < sw; dx++) {
        const tx = sx + dx;
        const ty = sy + dy;
        if (!inBounds(tx, ty)) return false;
        const ti = idxOf(tx, ty);
        const z = zoneArr[ti];
        if (z === 0 || z === 5 || z === 6) return false;
        if (allowOverwriteLocal ? roadTierArr[ti] >= 2 : roadTierArr[ti] > 0) return false;
        if (regionalRowArr[ti] > 0) return false;
        if (airportTileSet.has(ti) || universityTileSet.has(ti) || portTileSet.has(ti)) return false;
      }
    }
    return true;
  };

  const tryStampCivicPOI = (
    targetX: number,
    targetY: number,
    sw: number,
    sh: number,
    type: string,
    name: string,
    icon: string,
    weight: number,
    shiftPattern: string,
    minRoadTier = 1,
    minGap = 7,
    allowOverwriteLocal = false
  ): boolean => {
    for (let r = 0; r <= 24; r++) {
      for (let oy = -r; oy <= r; oy++) {
        for (let ox = -r; ox <= r; ox++) {
          if (Math.max(Math.abs(ox), Math.abs(oy)) !== r) continue;
          const sx = targetX + ox;
          const sy = targetY + oy;
          if (!canPlaceCivicRect(sx, sy, sw, sh, allowOverwriteLocal)) continue;
          if (!hasSurfaceRoadContact(sx, sy, sw, sh, minRoadTier)) continue;

          const cx = sx + sw / 2;
          const cy = sy + sh / 2;
          if (pois.some((p) => Math.hypot(p.x - cx, p.y - cy) < minGap)) continue;

          let clearedLocal = false;
          for (let dy = 0; dy < sh; dy++) {
            for (let dx = 0; dx < sw; dx++) {
              const ti = idxOf(sx + dx, sy + dy);
              if (roadTierArr[ti] === 1) {
                roadTierArr[ti] = 0;
                roadAxisArr[ti] = '';
                roadGradeArr[ti] = 0;
                clearedLocal = true;
              }
              zoneArr[ti] = 6;
              densityArr[ti] = 3;
            }
          }
          if (clearedLocal) {
            pruneDeadEndStreets(buf);
            recomputeSurfaceRoadAxes(buf);
          }
          pois.push({
            x: sx + Math.floor(sw / 2),
            y: sy + Math.floor(sh / 2),
            rect: { x: sx, y: sy, w: sw, h: sh },
            type,
            name,
            icon,
            weight,
            shiftPattern,
          });
          return true;
        }
      }
    }
    return false;
  };

  function placePOI(
    x: number,
    y: number,
    type: string,
    name: string,
    icon: string,
    weight: number,
    shiftPattern: string,
    allowPark = false
  ) {
    const spot = findNonRoadParcel(buf, x, y, pois, 4, allowPark, !allowPark, true);
    const pi = idxOf(spot.x, spot.y);
    if (!allowPark) {
      zoneArr[pi] = 6;
      densityArr[pi] = 3;
    }
    pois.push({ x: spot.x, y: spot.y, type, name, icon, weight, shiftPattern });
  }

  anchorParks.forEach((ap, idx) => {
    placePOI(
      ap.x + Math.floor(ap.w / 2),
      ap.y + Math.floor(ap.h / 2),
      'major_park',
      ap.name,
      '🌳',
      idx === 0 ? 88 : 80,
      'weekend',
      true
    );
  });

  if (universityComplex) {
    pois.push({
      x: universityAnchor.x,
      y: universityAnchor.y,
      type: 'university',
      name: universityComplex.name,
      icon: '🎓',
      weight: 92,
      shiftPattern: 'campus',
    });
  } else {
    placePOI(dtX - 10, dtY - 12, 'university', 'Provincial University Campus', '🎓', 92, 'campus');
  }

  if (airportComplex) {
    pois.push({
      x: airportAnchor.x,
      y: airportAnchor.y,
      type: 'airport',
      name: airportComplex.name,
      icon: '✈️',
      weight: 96,
      shiftPattern: 'airport',
    });
  } else {
    placePOI(22, 126, 'airport', `${cityName} Intl. Airport`, '✈️', 96, 'airport');
  }

  if (portComplex) {
    pois.push({
      x: portComplex.anchor.x,
      y: portComplex.anchor.y,
      type: 'port_harbour',
      name: portComplex.name,
      icon: '⚓',
      weight: 86,
      shiftPattern: 'industrial',
      hiddenIcon: true,
    });
  }

  if (
    !tryStampCivicPOI(
      dtX + 6,
      dtY + 6,
      4,
      4,
      'arena',
      'SportsBall Place',
      '🏟️',
      88,
      'event',
      3,
      7
    )
  ) {
    tryStampCivicPOI(dtX - 10, dtY + 4, 4, 4, 'arena', 'SportsBall Place', '🏟️', 88, 'event', 3, 6);
  }

  if (
    !tryStampCivicPOI(
      dtX - 6,
      dtY + 7,
      3,
      2,
      'convention',
      `Metro ${cityName} Convention Centre`,
      '🏛️',
      78,
      'event',
      1,
      6
    )
  ) {
    tryStampCivicPOI(
      dtX + 4,
      dtY - 9,
      2,
      3,
      'convention',
      `Metro ${cityName} Convention Centre`,
      '🏛️',
      78,
      'event',
      1,
      6
    );
  }

  if (
    !tryStampCivicPOI(
      dtX - 7,
      dtY - 5,
      2,
      3,
      'library',
      'Central Reference Library',
      '📚',
      52,
      'retail',
      1,
      5
    )
  ) {
    tryStampCivicPOI(dtX - 5, dtY + 2, 2, 2, 'library', 'Central Reference Library', '📚', 52, 'retail', 1, 5);
  }

  tryStampCivicPOI(dtX + 7, dtY - 7, 3, 2, 'hospital', 'General & Civic Hospital', 'H', 90, 'hospital24', 2, 6);
  tryStampCivicPOI(66, 70, 2, 2, 'hospital', 'Northview Regional Hospital', 'H', 80, 'hospital24', 1, 6);
  tryStampCivicPOI(200, 78, 2, 2, 'hospital', 'Eastside General Hospital', 'H', 80, 'hospital24', 1, 6);
  tryStampCivicPOI(154, 46, 2, 3, 'hospital', 'Sunnybrook Trauma Centre', 'H', 85, 'hospital24', 1, 6);

  placePOI(dtX - 3, dtY - 3, 'city_hall', 'City Hall & Civic Square', '🏛️', 65, 'office');
  if (
    !tryStampCivicPOI(73, dtY + 5, 6, 6, 'exhibition', 'Exhibition Fairgrounds', '🎡', 74, 'event', 2, 7, true) &&
    !tryStampCivicPOI(73, dtY + 5, 7, 6, 'exhibition', 'Exhibition Fairgrounds', '🎡', 74, 'event', 1, 7, true)
  ) {
    tryStampCivicPOI(74, dtY + 6, 6, 5, 'exhibition', 'Exhibition Fairgrounds', '🎡', 74, 'event', 1, 6, true);
  }
  placePOI(199, 52, 'mall', 'Town Centre Mall', '🛍️', 72, 'retail');
  placePOI(38, 122, 'industrial', 'Westport Logistics & Tech Park', '🏭', 76, 'industrial');
  placePOI(218, 84, 'industrial', 'Eastside Manufacturing Park', '🏭', 72, 'industrial');
  placePOI(148, 22, 'park_zoo', 'Highland Park & Metro Zoo', '🦁', 64, 'weekend');

  for (let r = 0; r <= 30; r++) {
    let placedCake = false;
    for (let oy = -r; oy <= r && !placedCake; oy++) {
      for (let ox = -r; ox <= r && !placedCake; ox++) {
        const cx = 42 + ox;
        const cy = 122 + oy;
        if (!inBounds(cx, cy)) continue;
        const ci = idxOf(cx, cy);
        if (
          zoneArr[ci] === 4 &&
          roadTierArr[ci] === 0 &&
          regionalRowArr[ci] === 0 &&
          !pois.some((p) => p.x === cx && p.y === cy)
        ) {
          pois.push({
            x: cx,
            y: cy,
            type: 'easter_egg',
            name: 'Cheesecake Factory',
            icon: '',
            weight: 18,
            shiftPattern: 'industrial',
            hiddenIcon: true,
          });
          placedCake = true;
        }
      }
    }
    if (placedCake) break;
  }

  const schools: SchoolComplex[] = [];
  const canPlaceSchoolRect = (sx: number, sy: number, sw: number, sh: number): boolean => {
    let urbanTiles = 0;
    for (let dy = 0; dy < sh; dy++) {
      for (let dx = 0; dx < sw; dx++) {
        const tx = sx + dx;
        const ty = sy + dy;
        if (!inBounds(tx, ty)) return false;
        const ti = idxOf(tx, ty);
        const z = zoneArr[ti];
        if (z === 0 || z === 5 || z === 6) return false;
        if (roadTierArr[ti] > 0 || regionalRowArr[ti] > 0) return false;
        if (airportTileSet.has(ti) || universityTileSet.has(ti) || portTileSet.has(ti)) return false;
        if (z === 2 || z === 3) urbanTiles++;
      }
    }
    return urbanTiles >= Math.ceil((sw * sh) / 2);
  };

  const tryStampSchool = (
    targetX: number,
    targetY: number,
    sw: number,
    sh: number,
    kind: 'high_school' | 'grade_school',
    name: string,
    id: string
  ) => {
    for (let r = 0; r <= 18; r++) {
      for (let oy = -r; oy <= r; oy++) {
        for (let ox = -r; ox <= r; ox++) {
          if (Math.max(Math.abs(ox), Math.abs(oy)) !== r) continue;
          const sx = targetX + ox;
          const sy = targetY + oy;
          if (!canPlaceSchoolRect(sx, sy, sw, sh)) continue;
          if (!hasRoadAdjacentEdge(roadTierArr, sx, sy, sw, sh)) continue;

          const cx = sx + sw / 2;
          const cy = sy + sh / 2;
          const tooClose = schools.some((existing) => {
            const ex = existing.rect.x + existing.rect.w / 2;
            const ey = existing.rect.y + existing.rect.h / 2;
            const minGap =
              kind === 'high_school' && existing.kind === 'high_school' ? 20 : 11;
            return Math.hypot(ex - cx, ey - cy) < minGap;
          });
          if (tooClose) continue;
          if (pois.some((p) => Math.hypot(p.x - cx, p.y - cy) < 6)) continue;

          for (let dy = 0; dy < sh; dy++) {
            for (let dx = 0; dx < sw; dx++) {
              const ti = idxOf(sx + dx, sy + dy);
              zoneArr[ti] = 6;
              densityArr[ti] = kind === 'high_school' ? 2 : 1;
            }
          }
          const rect = { x: sx, y: sy, w: sw, h: sh };
          schools.push({ id, name, kind, rect });
          pois.push({
            x: sx + Math.floor(sw / 2),
            y: sy + Math.floor(sh / 2),
            type: kind,
            name,
            icon: '🏫',
            weight: kind === 'high_school' ? 62 : 44,
            shiftPattern: 'school',
          });
          return;
        }
      }
    }
  };

  const highSchoolSpecs: { x: number; y: number; w: number; h: number; name: string }[] = [
    { x: 79, y: 85, w: 4, h: 3, name: 'Harbord Collegiate' },
    { x: 67, y: 55, w: 3, h: 4, name: 'Northview Secondary' },
    { x: 187, y: 67, w: 4, h: 3, name: 'East York Collegiate' },
    { x: 145, y: 127, w: 3, h: 3, name: 'Riverdale High School' },
  ];
  highSchoolSpecs.forEach((hs, idx) => {
    tryStampSchool(hs.x, hs.y, hs.w, hs.h, 'high_school', hs.name, `hs_${idx + 1}`);
  });

  const gradeSchoolSpecs: { x: number; y: number; w: number; h: number; name: string }[] = [
    { x: 91, y: 127, w: 2, h: 3, name: 'Banting Public School' },
    { x: 133, y: 109, w: 3, h: 2, name: 'Simcoe Elementary' },
    { x: 73, y: 115, w: 3, h: 3, name: 'High Park Junior School' },
    { x: 55, y: 79, w: 2, h: 3, name: 'Westmount Public School' },
    { x: 115, y: 67, w: 3, h: 2, name: 'Eglinton Grade School' },
    { x: 163, y: 85, w: 2, h: 3, name: 'Don Mills Elementary' },
    { x: 205, y: 85, w: 3, h: 3, name: 'Guildwood Public School' },
    { x: 175, y: 127, w: 3, h: 2, name: 'Lakeshore Elementary' },
  ];
  gradeSchoolSpecs.forEach((gs, idx) => {
    tryStampSchool(gs.x, gs.y, gs.w, gs.h, 'grade_school', gs.name, `gs_${idx + 1}`);
  });

  return schools;
}
