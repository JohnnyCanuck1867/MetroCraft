import {
  AirportComplex,
  GRID_H,
  GRID_W,
  POI,
  PortComplex,
  SchoolComplex,
  TileCoord,
  UniversityComplex,
  isSurfaceRoadTier,
} from '../../types/game';
import {
  BFS_DIRS,
  CityGridBuffers,
  computeWaterFerryPath,
  findNonRoadParcel,
  hasRoadAdjacentEdge,
  idxOf,
  inBounds,
  markAxis,
  pruneDeadEndStreets,
  recomputeSurfaceRoadAxes,
} from './genHelpers';
import type { AnchorPark } from './campusAndPoiGen';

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
    const okTier = (rt: number) =>
      isSurfaceRoadTier(rt) && (minTier <= 1 || rt >= minTier);
    for (let dx = 0; dx < sw; dx++) {
      const nIdx = inBounds(sx + dx, sy - 1) ? idxOf(sx + dx, sy - 1) : -1;
      const sIdx = inBounds(sx + dx, sy + sh) ? idxOf(sx + dx, sy + sh) : -1;
      if (nIdx >= 0 && okTier(roadTierArr[nIdx])) return true;
      if (sIdx >= 0 && okTier(roadTierArr[sIdx])) return true;
    }
    for (let dy = 0; dy < sh; dy++) {
      const wIdx = inBounds(sx - 1, sy + dy) ? idxOf(sx - 1, sy + dy) : -1;
      const eIdx = inBounds(sx + sw, sy + dy) ? idxOf(sx + sw, sy + dy) : -1;
      if (wIdx >= 0 && okTier(roadTierArr[wIdx])) return true;
      if (eIdx >= 0 && okTier(roadTierArr[eIdx])) return true;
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
    const anchors =
      airportComplex.passengerAnchors && airportComplex.passengerAnchors.length > 0
        ? airportComplex.passengerAnchors
        : [airportAnchor];
    anchors.forEach((anc, idx) => {
      const suffix = String.fromCharCode(65 + idx);
      pois.push({
        x: anc.x,
        y: anc.y,
        type: 'airport',
        name: idx === 0 ? airportComplex.name : `Concourse ${suffix}`,
        icon: '✈️',
        weight: idx === 0 ? 96 : 84,
        shiftPattern: 'airport',
      });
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

  // 3-4 Major Regional Malls (1 downtown flagship <= 5x5 + 2-3 suburban regional malls capped at 6x6)
  const stampContiguousMall = (
    targetX: number,
    targetY: number,
    boxW: number,
    boxH: number,
    minTiles: number,
    maxTiles: number,
    minRoadTier: number,
    name: string,
    weight: number
  ): boolean => {
    const bw = Math.min(6, Math.max(3, boxW));
    const bh = Math.min(6, Math.max(3, boxH));
    const isLegalMallTile = (tx: number, ty: number): boolean => {
      if (!inBounds(tx, ty)) return false;
      const ti = idxOf(tx, ty);
      const z = zoneArr[ti];
      if (z === 0 || z === 5 || z === 6) return false;
      if (roadTierArr[ti] >= 2) return false;
      if (regionalRowArr[ti] > 0) return false;
      if (
        airportTileSet.has(ti) ||
        buf.airportClearwaySet?.has(ti) ||
        universityTileSet.has(ti) ||
        portTileSet.has(ti)
      ) {
        return false;
      }
      return true;
    };

    const notchVariant = Math.floor(buf.rng() * 4);
    for (let r = 0; r <= 24; r++) {
      for (let oy = -r; oy <= r; oy++) {
        for (let ox = -r; ox <= r; ox++) {
          if (Math.max(Math.abs(ox), Math.abs(oy)) !== r) continue;
          const sx = targetX + ox;
          const sy = targetY + oy;

          // Collect legal candidate tiles within bounded <= 6x6 box
          const mask: boolean[][] = Array.from({ length: bh }, () =>
            new Array(bw).fill(false)
          );
          for (let dy = 0; dy < bh; dy++) {
            for (let dx = 0; dx < bw; dx++) {
              mask[dy][dx] = isLegalMallTile(sx + dx, sy + dy);
            }
          }

          // Carve an organic corner notch (1x2 or 2x2) when box >= 4x4 so malls have distinct non-boxy silhouettes
          if (bw >= 4 && bh >= 4) {
            const nw = bw >= 5 ? 2 : 1;
            const nh = bh >= 5 ? 2 : 1;
            for (let dy = 0; dy < nh; dy++) {
              for (let dx = 0; dx < nw; dx++) {
                const cx = notchVariant === 0 || notchVariant === 2 ? dx : bw - 1 - dx;
                const cy = notchVariant < 2 ? dy : bh - 1 - dy;
                mask[cy][cx] = false;
              }
            }
            if (bw >= 5 && bh >= 5 && buf.rng() < 0.65) {
              const ox2 = notchVariant % 2 === 0 ? bw - 1 : 0;
              const oy2 = notchVariant < 2 ? bh - 1 : 0;
              mask[oy2][ox2] = false;
            }
          }

          // Find largest 4-connected component inside the box
          const seen = Array.from({ length: bh }, () => new Array(bw).fill(false));
          let bestComp: TileCoord[] = [];
          for (let sy0 = 0; sy0 < bh; sy0++) {
            for (let sx0 = 0; sx0 < bw; sx0++) {
              if (!mask[sy0][sx0] || seen[sy0][sx0]) continue;
              const q: [number, number][] = [[sx0, sy0]];
              seen[sy0][sx0] = true;
              const comp: TileCoord[] = [];
              let head = 0;
              while (head < q.length) {
                const [cx, cy] = q[head++];
                comp.push({ x: sx + cx, y: sy + cy });
                for (const [ddx, ddy] of [
                  [1, 0],
                  [-1, 0],
                  [0, 1],
                  [0, -1],
                ]) {
                  const nx = cx + ddx;
                  const ny = cy + ddy;
                  if (nx >= 0 && nx < bw && ny >= 0 && ny < bh && mask[ny][nx] && !seen[ny][nx]) {
                    seen[ny][nx] = true;
                    q.push([nx, ny]);
                  }
                }
              }
              if (comp.length > bestComp.length) bestComp = comp;
            }
          }

          if (bestComp.length < minTiles) continue;
          if (bestComp.length > maxTiles) {
            bestComp = bestComp.slice(0, maxTiles);
          }

          // Compute tight bounds & verify >= 3x3 span and <= 6x6 max footprint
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

          // Require perimeter surface road frontage at minRoadTier (Collector/Arterial)
          const compSet = new Set(bestComp.map((t) => idxOf(t.x, t.y)));
          let hasRoadFrontage = false;
          for (const t of bestComp) {
            for (const [ddx, ddy] of [
              [1, 0],
              [-1, 0],
              [0, 1],
              [0, -1],
            ]) {
              const ax = t.x + ddx;
              const ay = t.y + ddy;
              if (!inBounds(ax, ay)) continue;
              const ai = idxOf(ax, ay);
              if (compSet.has(ai)) continue;
              const art = roadTierArr[ai];
              if (isSurfaceRoadTier(art) && art >= minRoadTier) {
                hasRoadFrontage = true;
                break;
              }
            }
            if (hasRoadFrontage) break;
          }
          if (!hasRoadFrontage) continue;

          // Keep clear spacing from existing POIs
          const cxAvg = bestComp.reduce((s, t) => s + t.x, 0) / bestComp.length;
          const cyAvg = bestComp.reduce((s, t) => s + t.y, 0) / bestComp.length;
          if (pois.some((p) => Math.hypot(p.x - cxAvg, p.y - cyAvg) < 10)) continue;

          // Stamp contiguous mall tiles and clean any overwritten local street stubs
          let clearedLocal = false;
          for (const t of bestComp) {
            const ti = idxOf(t.x, t.y);
            if (roadTierArr[ti] === 1) {
              roadTierArr[ti] = 0;
              roadAxisArr[ti] = '';
              roadGradeArr[ti] = 0;
              clearedLocal = true;
            }
            zoneArr[ti] = 6;
            densityArr[ti] = 3;
          }
          if (clearedLocal) {
            pruneDeadEndStreets(buf);
            recomputeSurfaceRoadAxes(buf);
          }

          // Pick anchor tile closest to geometric center inside the mall footprint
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
    return false;
  };

  // 1 Downtown flagship mall + 3 suburban regional shopping centres (fictional regional & street-anchored names)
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
        const ax = roadAxisArr[ni];
        const raw =
          ax === 'V'
            ? buf.vStreetNames[nx] || buf.hStreetNames[ny]
            : buf.hStreetNames[ny] || buf.vStreetNames[nx];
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
      const chosen = dtOpts[Math.floor(buf.rng() * dtOpts.length)];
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

  stampContiguousMall(dtX - 4, dtY - 10, 5, 4, 12, 18, 2, pickMallName(dtX - 2, dtY - 8, true), 88);
  stampContiguousMall(68, 72, 6, 5, 16, 24, 2, pickMallName(71, 74, false), 84);
  stampContiguousMall(134, 48, 5, 6, 15, 24, 2, pickMallName(136, 51, false), 82);
  stampContiguousMall(198, 56, 6, 6, 16, 24, 2, pickMallName(201, 59, false), 84);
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

export function placeFerryTerminalsAndRoute(
  buf: CityGridBuffers,
  pois: POI[]
): {
  ferryTerminals: { x: number; y: number; name: string }[];
  ferryCalc: { path: TileCoord[]; isSightseeingLoop: boolean };
} {
  const {
    dtX,
    zoneArr,
    densityArr,
    roadTierArr,
    roadAxisArr,
    roadGradeArr,
    regionalRowArr,
    islandTileSet,
    airportTileSet,
    airportClearwaySet,
    universityTileSet,
    portTileSet,
  } = buf;

  const isMainlandFerryTileOk = (tx: number, ty: number, allowLocalRoad: boolean): boolean => {
    if (!inBounds(tx, ty)) return false;
    const ti = idxOf(tx, ty);
    if (islandTileSet.has(ti)) return false;
    const z = zoneArr[ti];
    if (z === 0 || z === 5 || z === 6) return false;
    if (allowLocalRoad ? roadTierArr[ti] >= 2 : roadTierArr[ti] > 0) return false;
    if (regionalRowArr[ti] > 0) return false;
    if (
      airportTileSet.has(ti) ||
      airportClearwaySet?.has(ti) ||
      universityTileSet.has(ti) ||
      portTileSet.has(ti)
    ) {
      return false;
    }
    return true;
  };

  const countLakeWaterFacing = (sx: number, sy: number): { southWater: number; totalWater: number; dockTile: TileCoord | null } => {
    let southWater = 0;
    let totalWater = 0;
    let dockTile: TileCoord | null = null;
    for (let dy = 0; dy < 2; dy++) {
      for (let dx = 0; dx < 2; dx++) {
        const tx = sx + dx;
        const ty = sy + dy;
        let touchesLake = false;
        if (dy === 1 && inBounds(tx, ty + 1) && zoneArr[idxOf(tx, ty + 1)] === 0) {
          southWater++;
          touchesLake = true;
        } else if (
          (dx === 0 && inBounds(tx - 1, ty) && zoneArr[idxOf(tx - 1, ty)] === 0) ||
          (dx === 1 && inBounds(tx + 1, ty) && zoneArr[idxOf(tx + 1, ty)] === 0)
        ) {
          touchesLake = true;
        }
        if (touchesLake) {
          totalWater++;
          if (!dockTile || dy === 1) dockTile = { x: tx, y: ty };
        }
      }
    }
    return { southWater, totalWater, dockTile };
  };

  const findTier2SpurToRect = (sx: number, sy: number): number[] | null => {
    const startTiles: number[] = [];
    const parent = new Map<number, number>();
    const rectSet = new Set([
      idxOf(sx, sy),
      idxOf(sx + 1, sy),
      idxOf(sx, sy + 1),
      idxOf(sx + 1, sy + 1),
    ]);
    for (let dy = -1; dy <= 2; dy++) {
      for (let dx = -1; dx <= 2; dx++) {
        if (dx >= 0 && dx < 2 && dy >= 0 && dy < 2) continue;
        if ((dx < 0 || dx > 1) && (dy < 0 || dy > 1)) continue; // edge-adjacent only
        const nx = sx + dx;
        const ny = sy + dy;
        if (!inBounds(nx, ny)) continue;
        const ni = idxOf(nx, ny);
        if (zoneArr[ni] === 0 || islandTileSet.has(ni)) continue;
        const rt = roadTierArr[ni];
        if (isSurfaceRoadTier(rt) && rt >= 2 && rt <= 4) {
          return []; // already directly touches Tier >= 2 road
        }
        if (rt <= 1 && regionalRowArr[ni] === 0 && !portTileSet.has(ni)) {
          startTiles.push(ni);
          parent.set(ni, -1);
        }
      }
    }
    const q = [...startTiles];
    let head = 0;
    while (head < q.length && head < 500) {
      const ci = q[head++];
      const cx = ci % GRID_W;
      const cy = Math.floor(ci / GRID_W);
      if (q.length > 180) break;
      for (const [ddx, ddy] of BFS_DIRS) {
        const nx = cx + ddx;
        const ny = cy + ddy;
        if (!inBounds(nx, ny)) continue;
        const ni = idxOf(nx, ny);
        if (rectSet.has(ni) || parent.has(ni) || islandTileSet.has(ni)) continue;
        const rt = roadTierArr[ni];
        if (isSurfaceRoadTier(rt) && rt >= 2 && rt <= 4) {
          const path: number[] = [];
          let cur: number | undefined = ci;
          while (cur !== undefined && cur !== -1) {
            path.push(cur);
            cur = parent.get(cur);
          }
          return path.length <= 12 ? path : null;
        }
        if (
          zoneArr[ni] === 0 ||
          zoneArr[ni] === 5 ||
          zoneArr[ni] === 6 ||
          rt >= 5 ||
          regionalRowArr[ni] > 0 ||
          airportTileSet.has(ni) ||
          airportClearwaySet?.has(ni) ||
          universityTileSet.has(ni) ||
          portTileSet.has(ni)
        ) {
          continue;
        }
        parent.set(ni, ci);
        q.push(ni);
      }
    }
    return null;
  };

  let mainlandDock = { x: dtX, y: GRID_H - 24, name: 'Harbourfront Ferry Terminal' };
  let mainlandPlaced = false;

  for (let pass = 0; pass < 2 && !mainlandPlaced; pass++) {
    const allowLocal = pass === 1;
    for (let dist = 0; dist <= 46 && !mainlandPlaced; dist++) {
      const offsets = dist === 0 ? [0] : [-dist, dist];
      for (const ox of offsets) {
        const sx = dtX + ox;
        if (sx < 6 || sx >= GRID_W - 8) continue;
        for (let sy = GRID_H - 5; sy >= Math.max(125, GRID_H - 56); sy--) {
          if (
            !isMainlandFerryTileOk(sx, sy, allowLocal) ||
            !isMainlandFerryTileOk(sx + 1, sy, allowLocal) ||
            !isMainlandFerryTileOk(sx, sy + 1, allowLocal) ||
            !isMainlandFerryTileOk(sx + 1, sy + 1, allowLocal)
          ) {
            continue;
          }
          const waterInfo = countLakeWaterFacing(sx, sy);
          if (waterInfo.southWater < 1 && waterInfo.totalWater < 2) continue;
          if (!waterInfo.dockTile) continue;
          if (pois.some((p) => Math.abs(p.x - sx) < 5 && Math.abs(p.y - sy) < 5)) continue;

          const spur = findTier2SpurToRect(sx, sy);
          if (!spur) continue;
          if (pass === 0 && spur.length > 0) continue; // Pass 0 prefers existing Tier >= 2 abutment

          let touchedRoads = spur.length > 0;
          for (let dy = 0; dy < 2; dy++) {
            for (let dx = 0; dx < 2; dx++) {
              const ti = idxOf(sx + dx, sy + dy);
              if (roadTierArr[ti] === 1) {
                roadTierArr[ti] = 0;
                roadAxisArr[ti] = '';
                roadGradeArr[ti] = 0;
                touchedRoads = true;
              }
              zoneArr[ti] = 6;
              densityArr[ti] = 3;
            }
          }
          for (let si = 0; si < spur.length; si++) {
            const tileIdx = spur[si];
            const cx = tileIdx % GRID_W;
            const prevIdx = si > 0 ? spur[si - 1] : idxOf(sx, sy);
            const px = prevIdx % GRID_W;
            roadTierArr[tileIdx] = 2;
            markAxis(roadAxisArr, tileIdx, cx !== px ? 'H' : 'V');
          }
          if (touchedRoads) {
            pruneDeadEndStreets(buf);
            recomputeSurfaceRoadAxes(buf);
          }

          pois.push({
            x: sx,
            y: sy,
            rect: { x: sx, y: sy, w: 2, h: 2 },
            type: 'ferry_terminal',
            name: 'Harbourfront Ferry Terminal',
            icon: '⛴️',
            weight: 80,
            shiftPattern: 'weekend',
          });
          mainlandDock = {
            x: waterInfo.dockTile.x,
            y: waterInfo.dockTile.y,
            name: 'Harbourfront Ferry Terminal',
          };
          mainlandPlaced = true;
          break;
        }
        if (mainlandPlaced) break;
      }
    }
  }

  let islandDock: { x: number; y: number; name: string } | null = null;
  if (islandTileSet.size > 0) {
    let bestScore = Infinity;
    let bestOrigin: { x: number; y: number; dock: TileCoord } | null = null;
    for (const ti of islandTileSet) {
      const ix = ti % GRID_W;
      const iy = Math.floor(ti / GRID_W);
      if (!inBounds(ix + 1, iy + 1)) continue;
      if (
        !islandTileSet.has(idxOf(ix + 1, iy)) ||
        !islandTileSet.has(idxOf(ix, iy + 1)) ||
        !islandTileSet.has(idxOf(ix + 1, iy + 1))
      ) {
        continue;
      }
      let northWaterDock: TileCoord | null = null;
      if (inBounds(ix, iy - 1) && zoneArr[idxOf(ix, iy - 1)] === 0) {
        northWaterDock = { x: ix, y: iy };
      } else if (inBounds(ix + 1, iy - 1) && zoneArr[idxOf(ix + 1, iy - 1)] === 0) {
        northWaterDock = { x: ix + 1, y: iy };
      }
      if (!northWaterDock) continue;
      const distToMain = Math.hypot(ix - mainlandDock.x, iy - mainlandDock.y);
      if (distToMain < bestScore) {
        bestScore = distToMain;
        bestOrigin = { x: ix, y: iy, dock: northWaterDock };
      }
    }

    if (bestOrigin) {
      for (let dy = 0; dy < 2; dy++) {
        for (let dx = 0; dx < 2; dx++) {
          const ti = idxOf(bestOrigin.x + dx, bestOrigin.y + dy);
          zoneArr[ti] = 6;
          densityArr[ti] = 2;
        }
      }
      pois.push({
        x: bestOrigin.x,
        y: bestOrigin.y,
        rect: { x: bestOrigin.x, y: bestOrigin.y, w: 2, h: 2 },
        type: 'ferry_terminal',
        name: 'Centre Island Dock',
        icon: '⛴️',
        weight: 64,
        shiftPattern: 'weekend',
      });
      islandDock = {
        x: bestOrigin.dock.x,
        y: bestOrigin.dock.y,
        name: 'Centre Island Dock',
      };
    } else {
      for (const ti of islandTileSet) {
        const ix = ti % GRID_W;
        const iy = Math.floor(ti / GRID_W);
        if (inBounds(ix, iy - 1) && zoneArr[idxOf(ix, iy - 1)] === 0) {
          islandDock = { x: ix, y: iy, name: 'Centre Island Dock' };
          break;
        }
      }
    }
  }

  const ferryTerminals = islandDock ? [mainlandDock, islandDock] : [mainlandDock];
  const ferryCalc = computeWaterFerryPath(zoneArr, mainlandDock, islandDock || mainlandDock);
  return { ferryTerminals, ferryCalc };
}
