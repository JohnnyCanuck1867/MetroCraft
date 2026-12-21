import { GRID_H, GRID_W, POI, TileCoord, isSurfaceRoadTier } from '../../types/game';
import type { AnchorPark } from './campusAndPoiGen';
import {
  BFS_DIRS,
  CityGridBuffers,
  hasRoadAdjacentEdge,
  idxOf,
  inBounds,
} from './genHelpers';
import {
  MASK_CLEARWAY,
  MASK_ISLAND,
  MASK_MACRO_FRONTAGE,
  MASK_MACRO_HARD,
  MASK_RAIL_CORRIDOR,
  MASK_RAIL_STATION,
  MASK_SUPER_PARCEL,
  MASK_WATER,
  ensureReservationState,
  hasMaskFlag,
  isPlannedHighwayTile,
  markRectOnMask,
} from './macroReservation';

/**
 * Phase 1B (> 4x4 Super-Parcels):
 * Claims 6x6 Anchor Major Parks (x2), 7x8/8x7 Metro Zoo (>= 65 tiles from downtown),
 * 6x6 Exhibition Fairgrounds, and 3-4 contiguous Regional Malls (5x4..6x6) AFTER
 * Highways/Arterials are realized and BEFORE local/collector subdivision.
 */
export function placePhase1BSuperParcels(buf: CityGridBuffers, pois: POI[]): AnchorPark[] {
  const {
    cityName,
    rng,
    dtX,
    dtY,
    zoneArr,
    densityArr,
    roadTierArr,
    regionalRowArr,
    hStreetNames,
    vStreetNames,
    universityTileSet,
    airportTileSet,
  } = buf;
  const { mask } = ensureReservationState(buf);

  const hardBlockFlags =
    MASK_WATER |
    MASK_ISLAND |
    MASK_MACRO_HARD |
    MASK_CLEARWAY |
    MASK_MACRO_FRONTAGE |
    MASK_RAIL_CORRIDOR |
    MASK_RAIL_STATION |
    MASK_SUPER_PARCEL;

  const canPlaceSuperTile = (tx: number, ty: number): boolean => {
    if (!inBounds(tx, ty)) return false;
    const ti = idxOf(tx, ty);
    if (zoneArr[ti] === 0 || zoneArr[ti] === 5 || zoneArr[ti] === 6) return false;
    if (roadTierArr[ti] > 0 || (regionalRowArr[ti] ?? 0) > 0) return false;
    if (isPlannedHighwayTile(buf, tx, ty)) return false;
    if (hasMaskFlag(mask, ti, hardBlockFlags)) return false;
    return true;
  };

  const isClearOfMacroFacilities = (
    sx: number,
    sy: number,
    sw: number,
    sh: number,
    pad = 3
  ): boolean => {
    for (let dy = -pad; dy < sh + pad; dy++) {
      for (let dx = -pad; dx < sw + pad; dx++) {
        const bx = sx + dx;
        const by = sy + dy;
        if (!inBounds(bx, by)) continue;
        const bi = idxOf(bx, by);
        if (universityTileSet.has(bi) || airportTileSet.has(bi)) return false;
      }
    }
    return true;
  };

  const canPlaceSuperRect = (
    sx: number,
    sy: number,
    sw: number,
    sh: number,
    requireNoParkBorder = false
  ): boolean => {
    for (let dy = 0; dy < sh; dy++) {
      for (let dx = 0; dx < sw; dx++) {
        if (!canPlaceSuperTile(sx + dx, sy + dy)) return false;
      }
    }
    if (!isClearOfMacroFacilities(sx, sy, sw, sh, 3)) return false;
    if (requireNoParkBorder) {
      for (let dy = -1; dy <= sh; dy++) {
        for (let dx = -1; dx <= sw; dx++) {
          if (dx >= 0 && dx < sw && dy >= 0 && dy < sh) continue;
          const bx = sx + dx;
          const by = sy + dy;
          if (!inBounds(bx, by) || zoneArr[idxOf(bx, by)] === 5) return false;
        }
      }
    }
    return true;
  };

  const hasRoadContact = (sx: number, sy: number, sw: number, sh: number, minTier: number): boolean => {
    const okTier = (rt: number) => isSurfaceRoadTier(rt) && rt >= minTier;
    for (let dx = 0; dx < sw; dx++) {
      if (inBounds(sx + dx, sy - 1) && okTier(roadTierArr[idxOf(sx + dx, sy - 1)])) return true;
      if (inBounds(sx + dx, sy + sh) && okTier(roadTierArr[idxOf(sx + dx, sy + sh)])) return true;
    }
    for (let dy = 0; dy < sh; dy++) {
      if (inBounds(sx - 1, sy + dy) && okTier(roadTierArr[idxOf(sx - 1, sy + dy)])) return true;
      if (inBounds(sx + sw, sy + dy) && okTier(roadTierArr[idxOf(sx + sw, sy + dy)])) return true;
    }
    return false;
  };

  const isSeparatedFromPois = (cx: number, cy: number, minGap: number): boolean =>
    !pois.some((p) => {
      const radOffset = p.rect ? Math.max(p.rect.w, p.rect.h) * 0.25 : 0;
      return Math.hypot(p.x - cx, p.y - cy) < minGap + radOffset;
    });

  const stampRectTiles = (
    sx: number,
    sy: number,
    sw: number,
    sh: number,
    zoneVal: number,
    densityVal: number
  ) => {
    for (let dy = 0; dy < sh; dy++) {
      for (let dx = 0; dx < sw; dx++) {
        const ti = idxOf(sx + dx, sy + dy);
        zoneArr[ti] = zoneVal;
        densityArr[ti] = densityVal;
      }
    }
    markRectOnMask(mask, sx, sy, sw, sh, MASK_SUPER_PARCEL);
  };

  // 1. Two 6x6 Anchor Major Parks snapped adjacent to arterial corners
  const anchorParks: AnchorPark[] = [];
  const anchorCandidates = [
    { x: 75, y: 103, name: 'High Park' },
    { x: 166, y: 55, name: 'Ravine Commons Park' },
    { x: 104, y: 55, name: 'Queen Victoria Park' },
  ];
  for (const cand of anchorCandidates) {
    if (anchorParks.length >= 2) break;
    let placed = false;
    for (const requireArterial of [true, false]) {
      for (let radius = 0; radius <= 16 && !placed; radius++) {
        for (let oy = -radius; oy <= radius && !placed; oy++) {
          for (let ox = -radius; ox <= radius && !placed; ox++) {
            if (Math.max(Math.abs(ox), Math.abs(oy)) !== radius) continue;
            const tx = cand.x + ox;
            const ty = cand.y + oy;
            if (!canPlaceSuperRect(tx, ty, 6, 6, true)) continue;
            if (requireArterial && !hasRoadAdjacentEdge(roadTierArr, tx, ty, 6, 6)) continue;
            stampRectTiles(tx, ty, 6, 6, 5, 0);
            anchorParks.push({ x: tx, y: ty, w: 6, h: 6, name: cand.name });
            placed = true;
          }
        }
      }
    }
  }

  const jit = (span: number) => Math.round((rng() - 0.5) * span * 2);

  // 2. Exhibition Fairgrounds (6x6 / 7x6 / 6x5)
  const exhTargets = [{ x: 73 + jit(3), y: dtY + 5 + jit(3) }];
  const exhDims: [number, number][] = [
    [6, 6],
    [7, 6],
    [6, 5],
  ];
  let placedExh = false;
  for (const minTier of [2, 0]) {
    for (const [sw, sh] of exhDims) {
      for (const tgt of exhTargets) {
        for (let r = 0; r <= 24 && !placedExh; r++) {
          for (let oy = -r; oy <= r && !placedExh; oy++) {
            for (let ox = -r; ox <= r && !placedExh; ox++) {
              if (Math.max(Math.abs(ox), Math.abs(oy)) !== r) continue;
              const sx = tgt.x + ox;
              const sy = tgt.y + oy;
              if (!canPlaceSuperRect(sx, sy, sw, sh, false)) continue;
              if (minTier > 0 && !hasRoadContact(sx, sy, sw, sh, minTier)) continue;
              if (!isSeparatedFromPois(sx + sw / 2, sy + sh / 2, 7)) continue;
              stampRectTiles(sx, sy, sw, sh, 6, 3);
              pois.push({
                x: sx + Math.floor(sw / 2),
                y: sy + Math.floor(sh / 2),
                rect: { x: sx, y: sy, w: sw, h: sh },
                type: 'exhibition',
                name: 'Exhibition Fairgrounds',
                icon: '🎡',
                weight: 74,
                shiftPattern: 'event',
              });
              placedExh = true;
            }
          }
        }
      }
      if (placedExh) break;
    }
    if (placedExh) break;
  }

  // 3. Outer-Suburban 7x8 / 8x7 Metro Zoo (>= 65 tiles from downtown core)
  const zooCandidates: TileCoord[] = [];
  const zooSectorAngles = [
    -Math.PI * 0.85,
    -Math.PI * 0.65,
    -Math.PI * 0.5,
    -Math.PI * 0.35,
    -Math.PI * 0.15,
    Math.PI * 0.08,
    Math.PI * 0.92,
  ];
  for (const ang of zooSectorAngles) {
    for (const dist of [68, 78, 88]) {
      const zx = Math.round(dtX + Math.cos(ang + (rng() - 0.5) * 0.2) * dist);
      const zy = Math.round(dtY + Math.sin(ang + (rng() - 0.5) * 0.2) * dist);
      if (zx >= 10 && zx <= GRID_W - 18 && zy >= 10 && zy <= GRID_H - 42) {
        zooCandidates.push({ x: zx, y: zy });
      }
    }
  }
  zooCandidates.sort(() => rng() - 0.5);
  const zooDims: [number, number][] =
    rng() < 0.5
      ? [
          [7, 8],
          [8, 7],
          [7, 7],
          [6, 8],
        ]
      : [
          [8, 7],
          [7, 8],
          [7, 7],
          [8, 6],
        ];
  let placedZoo = false;
  for (const minTier of [2, 0]) {
    for (const [sw, sh] of zooDims) {
      for (const tgt of zooCandidates) {
        for (let r = 0; r <= 14 && !placedZoo; r++) {
          for (let oy = -r; oy <= r && !placedZoo; oy++) {
            for (let ox = -r; ox <= r && !placedZoo; ox++) {
              if (Math.max(Math.abs(ox), Math.abs(oy)) !== r) continue;
              const sx = tgt.x + ox;
              const sy = tgt.y + oy;
              if (!canPlaceSuperRect(sx, sy, sw, sh, true)) continue;
              if (minTier > 0 && !hasRoadContact(sx, sy, sw, sh, minTier)) continue;
              const cx = sx + sw / 2;
              const cy = sy + sh / 2;
              if (Math.hypot(cx - dtX, cy - dtY) < 65) continue;
              if (!isSeparatedFromPois(cx, cy, 11)) continue;
              stampRectTiles(sx, sy, sw, sh, 5, 0);
              pois.push({
                x: sx + Math.floor(sw / 2),
                y: sy + Math.floor(sh / 2),
                rect: { x: sx, y: sy, w: sw, h: sh },
                type: 'park_zoo',
                name: 'Highland Park & Metro Zoo',
                icon: '🦁',
                weight: 74,
                shiftPattern: 'weekend',
              });
              placedZoo = true;
            }
          }
        }
        if (placedZoo) break;
      }
      if (placedZoo) break;
    }
    if (placedZoo) break;
  }

  // 4. 3-4 Contiguous Regional Malls (<= 6x6) snapped onto Arterial corners
  const usedMallNames = new Set<string>();
  const cleanStreetBase = (rawName: string): string =>
    rawName.replace(/\s+(St|Ave|Rd|Blvd|Pkwy|Dr|Way|Cres|Line)$/i, '').trim();
  const findNearestSurfaceStreetBase = (cx: number, cy: number): string | null => {
    let bestTier = -1;
    let bestDist = Infinity;
    let bestName: string | null = null;
    for (let dy = -6; dy <= 6; dy++) {
      for (let dx = -6; dx <= 6; dx++) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (!inBounds(nx, ny)) continue;
        const ni = idxOf(nx, ny);
        const rt = roadTierArr[ni];
        if (!isSurfaceRoadTier(rt) || rt < 2) continue;
        const raw =
          buf.roadAxisArr[ni] === 'V'
            ? vStreetNames[nx] || hStreetNames[ny]
            : hStreetNames[ny] || vStreetNames[nx];
        if (!raw) continue;
        const d = Math.hypot(dx, dy);
        if (rt > bestTier || (rt === bestTier && d < bestDist)) {
          bestTier = rt;
          bestDist = d;
          bestName = cleanStreetBase(raw);
        }
      }
    }
    return bestName;
  };

  const pickMallName = (cx: number, cy: number, isDowntown: boolean): string => {
    if (isDowntown) {
      const dtOpts = [
        `${cityName} City Centre`,
        `${cityName} Galleria`,
        `The ${cityName} Exchange`,
      ];
      const chosen = dtOpts[Math.floor(rng() * dtOpts.length)];
      usedMallNames.add(chosen);
      return chosen;
    }
    const streetBase = findNearestSurfaceStreetBase(cx, cy);
    const suffixes = ['Town Centre', 'Square', 'Commons', 'Promenade'];
    if (streetBase) {
      for (const suf of suffixes) {
        const cand = `${streetBase} ${suf}`;
        if (!usedMallNames.has(cand)) {
          usedMallNames.add(cand);
          return cand;
        }
      }
    }
    const fallbacks = [
      'Northgate Mills',
      'Cedarbrook Crossing',
      'Westview Promenade',
      'Oakridge Galleria',
      'Highland Commons',
      'Maplewood Market',
    ];
    for (const fb of fallbacks) {
      if (!usedMallNames.has(fb)) {
        usedMallNames.add(fb);
        return fb;
      }
    }
    return `${cityName} Regional Centre`;
  };

  const stampContiguousMall = (
    targetX: number,
    targetY: number,
    boxW: number,
    boxH: number,
    minTiles: number,
    maxTiles: number,
    name: string,
    weight: number
  ): boolean => {
    const bw = Math.min(6, Math.max(3, boxW));
    const bh = Math.min(6, Math.max(3, boxH));
    const notchVariant = Math.floor(rng() * 4);

    for (const minTier of [2, 0]) {
      for (let r = 0; r <= 24; r++) {
        for (let oy = -r; oy <= r; oy++) {
          for (let ox = -r; ox <= r; ox++) {
            if (Math.max(Math.abs(ox), Math.abs(oy)) !== r) continue;
            const sx = targetX + ox;
            const sy = targetY + oy;
            const gridMask: boolean[][] = Array.from({ length: bh }, () =>
              new Array(bw).fill(false)
            );
            for (let dy = 0; dy < bh; dy++) {
              for (let dx = 0; dx < bw; dx++) {
                gridMask[dy][dx] = canPlaceSuperTile(sx + dx, sy + dy);
              }
            }

            if (bw >= 4 && bh >= 4) {
              const nw = bw >= 5 ? 2 : 1;
              const nh = bh >= 5 ? 2 : 1;
              for (let dy = 0; dy < nh; dy++) {
                for (let dx = 0; dx < nw; dx++) {
                  const cx = notchVariant === 0 || notchVariant === 2 ? dx : bw - 1 - dx;
                  const cy = notchVariant < 2 ? dy : bh - 1 - dy;
                  gridMask[cy][cx] = false;
                }
              }
              if (bw >= 5 && bh >= 5 && rng() < 0.65) {
                const ox2 = notchVariant % 2 === 0 ? bw - 1 : 0;
                const oy2 = notchVariant < 2 ? bh - 1 : 0;
                gridMask[oy2][ox2] = false;
              }
            }

            const seen = Array.from({ length: bh }, () => new Array(bw).fill(false));
            let bestComp: TileCoord[] = [];
            for (let sy0 = 0; sy0 < bh; sy0++) {
              for (let sx0 = 0; sx0 < bw; sx0++) {
                if (!gridMask[sy0][sx0] || seen[sy0][sx0]) continue;
                const q: [number, number][] = [[sx0, sy0]];
                seen[sy0][sx0] = true;
                const comp: TileCoord[] = [];
                let head = 0;
                while (head < q.length) {
                  const [cx, cy] = q[head++];
                  comp.push({ x: sx + cx, y: sy + cy });
                  for (const [ddx, ddy] of BFS_DIRS) {
                    const nx = cx + ddx;
                    const ny = cy + ddy;
                    if (
                      nx >= 0 &&
                      nx < bw &&
                      ny >= 0 &&
                      ny < bh &&
                      gridMask[ny][nx] &&
                      !seen[ny][nx]
                    ) {
                      seen[ny][nx] = true;
                      q.push([nx, ny]);
                    }
                  }
                }
                if (comp.length > bestComp.length) bestComp = comp;
              }
            }

            if (bestComp.length < minTiles) continue;
            if (bestComp.length > maxTiles) bestComp = bestComp.slice(0, maxTiles);

            let minX = bestComp[0].x;
            let maxX = bestComp[0].x;
            let minY = bestComp[0].y;
            let maxY = bestComp[0].y;
            for (const t of bestComp) {
              if (t.x < minX) minX = t.x;
              if (t.x > maxX) maxX = t.x;
              if (t.y < minY) minY = t.y;
              if (t.y > maxY) maxY = t.y;
            }
            const rw = maxX - minX + 1;
            const rh = maxY - minY + 1;
            if (rw < 3 || rh < 3 || rw > 6 || rh > 6) continue;
            if (!isClearOfMacroFacilities(minX, minY, rw, rh, 3)) continue;

            if (minTier > 0) {
              const compSet = new Set(bestComp.map((t) => idxOf(t.x, t.y)));
              let hasRoadFrontage = false;
              for (const t of bestComp) {
                for (const [ddx, ddy] of BFS_DIRS) {
                  const ax = t.x + ddx;
                  const ay = t.y + ddy;
                  if (!inBounds(ax, ay)) continue;
                  const ai = idxOf(ax, ay);
                  if (compSet.has(ai)) continue;
                  if (isSurfaceRoadTier(roadTierArr[ai]) && roadTierArr[ai] >= minTier) {
                    hasRoadFrontage = true;
                    break;
                  }
                }
                if (hasRoadFrontage) break;
              }
              if (!hasRoadFrontage) continue;
            }

            const cxAvg = bestComp.reduce((s, t) => s + t.x, 0) / bestComp.length;
            const cyAvg = bestComp.reduce((s, t) => s + t.y, 0) / bestComp.length;
            if (!isSeparatedFromPois(cxAvg, cyAvg, 9)) continue;

            for (const t of bestComp) {
              const ti = idxOf(t.x, t.y);
              zoneArr[ti] = 6;
              densityArr[ti] = 3;
              mask[ti] |= MASK_SUPER_PARCEL;
            }
            let anchor = bestComp[0];
            let bestDist = Infinity;
            for (const t of bestComp) {
              const d = Math.hypot(t.x - cxAvg, t.y - cyAvg);
              if (d < bestDist) {
                bestDist = d;
                anchor = t;
              }
            }
            pois.push({
              x: anchor.x,
              y: anchor.y,
              rect: { x: minX, y: minY, w: rw, h: rh },
              tiles: bestComp,
              type: 'mall',
              name,
              icon: '🛍️',
              weight,
              shiftPattern: 'retail',
            });
            return true;
          }
        }
      }
    }
    return false;
  };

  stampContiguousMall(dtX - 4, dtY - 10, 5, 4, 12, 18, pickMallName(dtX - 2, dtY - 8, true), 88);
  stampContiguousMall(68, 72, 6, 5, 16, 24, pickMallName(71, 74, false), 84);
  stampContiguousMall(134, 48, 5, 6, 15, 24, pickMallName(136, 51, false), 82);
  stampContiguousMall(198, 56, 6, 6, 16, 24, pickMallName(201, 59, false), 84);

  return anchorParks;
}
