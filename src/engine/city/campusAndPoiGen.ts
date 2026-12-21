import {
  GRID_H,
  GRID_W,
  TileCoord,
  UniversityComplex,
  isSurfaceRoadTier,
} from '../../types/game';
import {
  BFS_DIRS,
  CityGridBuffers,
  hasParallelSurfaceRoadNeighbor,
  idxOf,
  inBounds,
  markAxis,
} from './genHelpers';
import {
  MASK_CLEARWAY,
  MASK_MACRO_FRONTAGE,
  MASK_MACRO_HARD,
  MASK_RAIL_CORRIDOR,
  MASK_RAIL_STATION,
  MASK_SUPER_PARCEL,
  ensureReservationState,
  getConsecutiveRailOverlapLen,
  hasMaskFlag,
  isPlannedHighwayTile,
  markSetOnMask,
} from './macroReservation';

export { placeAirportComplex, placeUnionHub } from './airportAndHubGen';
export {
  placeAirportConventionCentreOnParkway,
  placeCivicPoisAndSchools,
} from './civicAndSchoolGen';
export { placeFerryTerminalsAndRoute } from './ferryGen';
export { placePortComplex } from './portGen';

export interface AnchorPark {
  x: number;
  y: number;
  w: number;
  h: number;
  name: string;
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
    regionalRowArr,
    airportTileSet,
    universityTileSet,
    reservationMask,
  } = buf;
  let universityAnchor: TileCoord = { x: dtX - 16, y: dtY - 12 };
  const hasAnyRoad = buf.isPreRoadPhase
    ? false
    : !reservationMask || roadTierArr.some((t) => isSurfaceRoadTier(t));

  const districtCenters: TileCoord[] = [
    { x: 74, y: 80 },
    { x: 102, y: 80 },
    { x: 132, y: 80 },
    { x: 140, y: 56 },
    { x: 102, y: 56 },
    { x: 66, y: 56 },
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
      for (let radius = 0; radius <= 12; radius++) {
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
            let urbanTiles = 0;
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
                    airportTileSet.has(ti) ||
                    (regionalRowArr[ti] ?? 0) > 0 ||
                    isPlannedHighwayTile(buf, rx, ry) ||
                    hasMaskFlag(
                      reservationMask,
                      ti,
                      MASK_MACRO_HARD | MASK_CLEARWAY | MASK_RAIL_CORRIDOR | MASK_RAIL_STATION | MASK_SUPER_PARCEL
                    )
                  ) {
                    valid = false;
                    break;
                  }
                  if (zoneArr[ti] === 2 || zoneArr[ti] === 3) urbanTiles++;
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

            let score = 0;
            if (hasAnyRoad) {
              const { contactCount, collectorOrArterialContacts } = countUniversityRoadContact(
                roadTierArr,
                candSet,
                tiles
              );
              if (contactCount < 4) continue;
              score =
                contactCount * 2 +
                collectorOrArterialContacts * 3 -
                radius * 0.8 +
                rng() * 1.5;
            } else {
              // Pre-road mode: keep campus perimeter clear of water/hard obstacles & prefer built urban sectors
              let perimeterOk = true;
              for (let ux = bx - 1; ux <= bx + 10 && perimeterOk; ux++) {
                for (const uy of [by - 1, by + 10]) {
                  if (!inBounds(ux, uy)) {
                    perimeterOk = false;
                    break;
                  }
                  const ui = idxOf(ux, uy);
                  if (
                    zoneArr[ui] === 0 ||
                    isPlannedHighwayTile(buf, ux, uy) ||
                    hasMaskFlag(reservationMask, ui, MASK_MACRO_HARD | MASK_CLEARWAY | MASK_RAIL_STATION)
                  ) {
                    perimeterOk = false;
                    break;
                  }
                }
              }
              if (!perimeterOk) continue;
              score = urbanTiles * 0.65 - radius * 0.8 + rng() * 1.5;
            }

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
      if (bestRef.current && bestRef.current.score >= (hasAnyRoad ? 16 : 18)) return bestRef.current;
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
  const loopTiles: number[] = [];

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
        !isPlannedHighwayTile(buf, ux, uy) &&
        !hasMaskFlag(reservationMask, ui, MASK_MACRO_HARD | MASK_CLEARWAY | MASK_RAIL_STATION) &&
        getConsecutiveRailOverlapLen(buf, ux, uy, 'H', 4) < 4 &&
        touchesCampus8(ux, uy) &&
        !hasParallelSurfaceRoadNeighbor(roadTierArr, roadAxisArr, ux, uy, 'H') &&
        (!isCorner || !hasParallelSurfaceRoadNeighbor(roadTierArr, roadAxisArr, ux, uy, 'V'))
      ) {
        roadTierArr[ui] = 2;
        markAxis(roadAxisArr, ui, 'H');
        loopTiles.push(ui);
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
        !isPlannedHighwayTile(buf, ux, uy) &&
        !hasMaskFlag(reservationMask, ui, MASK_MACRO_HARD | MASK_CLEARWAY | MASK_RAIL_STATION) &&
        getConsecutiveRailOverlapLen(buf, ux, uy, 'V', 4) < 4 &&
        touchesCampus8(ux, uy) &&
        !hasParallelSurfaceRoadNeighbor(roadTierArr, roadAxisArr, ux, uy, 'V')
      ) {
        roadTierArr[ui] = 2;
        markAxis(roadAxisArr, ui, 'V');
        loopTiles.push(ui);
      }
    }
  }

  // Prune isolated dead-end teeth from campus loop perimeter.
  // During pre-road Phase 1A, only drop disconnected singletons (deg === 0) so open loop sides
  // aren't peeled away before Phase 2/3 connects the campus stubs to the street grid.
  if (loopTiles.length > 0) {
    let pruned = true;
    while (pruned) {
      pruned = false;
      for (let idx = loopTiles.length - 1; idx >= 0; idx--) {
        const li = loopTiles[idx];
        const lx = li % GRID_W;
        const ly = Math.floor(li / GRID_W);
        let deg = 0;
        for (const [dx, dy] of BFS_DIRS) {
          const nx = lx + dx;
          const ny = ly + dy;
          if (inBounds(nx, ny) && isSurfaceRoadTier(roadTierArr[idxOf(nx, ny)])) deg++;
        }
        if (hasAnyRoad ? deg <= 1 : deg === 0) {
          roadTierArr[li] = 0;
          roadAxisArr[li] = '';
          roadGradeArr[li] = 0;
          loopTiles.splice(idx, 1);
          pruned = true;
        }
      }
    }
  }

  if (reservationMask) {
    const { mask, stubs } = ensureReservationState(buf);
    markSetOnMask(mask, universityTileSet, MASK_MACRO_HARD);
    for (const li of loopTiles) mask[li] |= MASK_MACRO_FRONTAGE;
    if (!hasAnyRoad) {
      const northX = bestChoice.bx + 4;
      const southX = bestChoice.bx + 4;
      const westY = bestChoice.by + 5;
      const eastY = bestChoice.by + 5;
      if (inBounds(northX, uMinY) && roadTierArr[idxOf(northX, uMinY)] >= 2) {
        stubs.push({
          id: `univ_north_${northX}_${uMinY}`,
          source: 'university',
          x: northX,
          y: uMinY,
          dirX: 0,
          dirY: -1,
          axis: 'V',
          tier: 2,
        });
      }
      if (inBounds(southX, uMaxY) && roadTierArr[idxOf(southX, uMaxY)] >= 2) {
        stubs.push({
          id: `univ_south_${southX}_${uMaxY}`,
          source: 'university',
          x: southX,
          y: uMaxY,
          dirX: 0,
          dirY: 1,
          axis: 'V',
          tier: 2,
        });
      }
      if (inBounds(uMinX, westY) && roadTierArr[idxOf(uMinX, westY)] >= 2) {
        stubs.push({
          id: `univ_west_${uMinX}_${westY}`,
          source: 'university',
          x: uMinX,
          y: westY,
          dirX: -1,
          dirY: 0,
          axis: 'H',
          tier: 2,
        });
      }
      if (inBounds(uMaxX, eastY) && roadTierArr[idxOf(uMaxX, eastY)] >= 2) {
        stubs.push({
          id: `univ_east_${uMaxX}_${eastY}`,
          source: 'university',
          x: uMaxX,
          y: eastY,
          dirX: 1,
          dirY: 0,
          axis: 'H',
          tier: 2,
        });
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
      const fxMin = lib.x;
      const fxMax = lib.x + lib.w - 1;
      for (let fx = fxMin; fx <= fxMax; fx++) {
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
      const connectSeedToRoad = (seedPts: number[], excludeSet: Set<number>) => {
        const parent = new Map<number, number>();
        const q: number[] = [];
        for (const fi of seedPts) {
          parent.set(fi, -1);
          q.push(fi);
        }
        let hitRoad: number | null = null;
        let head = 0;
        while (head < q.length && head < 2400) {
          const ci = q[head++];
          const cx = ci % GRID_W;
          const cy = Math.floor(ci / GRID_W);
          if (isSurfaceRoadTier(roadTierArr[ci]) && !excludeSet.has(ci)) {
            hitRoad = ci;
            break;
          }
          for (const [dx, dy] of BFS_DIRS) {
            const nx = cx + dx;
            const ny = cy + dy;
            if (!inBounds(nx, ny)) continue;
            const ni = idxOf(nx, ny);
            if (parent.has(ni)) continue;
            if (
              zoneArr[ni] === 0 ||
              zoneArr[ni] === 5 ||
              universityTileSet.has(ni) ||
              airportTileSet.has(ni)
            ) {
              continue;
            }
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
            excludeSet.add(cur);
            cur = prev;
          }
          return true;
        }
        return false;
      };

      const frontageSet = new Set<number>();
      for (let fx = fxMin; fx <= fxMax; fx++) {
        if (inBounds(fx, fy) && isSurfaceRoadTier(roadTierArr[idxOf(fx, fy)])) {
          frontageSet.add(idxOf(fx, fy));
        }
      }
      if (frontageSet.size > 0) {
        const leftSeed = inBounds(fxMin, fy) && isSurfaceRoadTier(roadTierArr[idxOf(fxMin, fy)])
          ? [idxOf(fxMin, fy)]
          : Array.from(frontageSet).slice(0, 1);
        const rightSeed = inBounds(fxMax, fy) && isSurfaceRoadTier(roadTierArr[idxOf(fxMax, fy)])
          ? [idxOf(fxMax, fy)]
          : Array.from(frontageSet).slice(-1);
        connectSeedToRoad(leftSeed, new Set(frontageSet));
        connectSeedToRoad(rightSeed, new Set(frontageSet));
      }
    }
  }
}
