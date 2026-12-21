import {
  AirportComplex,
  GRID_H,
  GRID_W,
  POI,
  SchoolComplex,
  TileCoord,
  isSurfaceRoadTier,
} from '../../types/game';
import {
  CityGridBuffers,
  idxOf,
  inBounds,
  pruneDeadEndStreets,
  recomputeSurfaceRoadAxes,
} from './genHelpers';
import {
  MASK_CLEARWAY,
  MASK_MACRO_FRONTAGE,
  MASK_MACRO_HARD,
  MASK_RAIL_CORRIDOR,
  MASK_RAIL_STATION,
  MASK_SUPER_PARCEL,
  ensureReservationState,
  hasMaskFlag,
  isPlannedHighwayTile,
  markSetOnMask,
} from './macroReservation';

export interface TileLegalityOpts {
  allowOverwriteLocal?: boolean;
  minUrbanOnly?: boolean;
}

/**
 * Anchors the Airport Convention Centre (3×2 or 2×3) directly alongside the Airport Parkway
 * (or projected straight outward parkway stub ray) during Phase 1A while keeping it strictly
 * outside all runway clearways (1..3) and approach corridors (1..5).
 */
export function placeAirportConventionCentreOnParkway(
  buf: CityGridBuffers,
  pois: POI[],
  airportComplex: AirportComplex | undefined
): boolean {
  if (!airportComplex) return false;
  const {
    cityName,
    rng,
    zoneArr,
    densityArr,
    roadTierArr,
    regionalRowArr,
    airportTileSet,
    airportClearwaySet,
    airportApproachSet,
    universityTileSet,
    portTileSet,
    connectorStubs,
  } = buf;
  const { mask } = ensureReservationState(buf);
  const parkwayTiles = airportComplex.parkwayTiles ?? [];
  const airportStubs = (connectorStubs ?? []).filter(
    (s) => s.source === 'airport_parkway' && (s.dirX !== 0 || s.dirY !== 0)
  );

  // Build candidate road-frontage anchors along realized parkway tiles first, then outward stub rays
  const anchors: { x: number; y: number; axis: 'H' | 'V'; priority: number }[] = [];
  const seenAnchor = new Set<number>();
  const pushAnchor = (x: number, y: number, axis: 'H' | 'V', priority: number) => {
    if (!inBounds(x, y)) return;
    const ai = idxOf(x, y);
    if (seenAnchor.has(ai)) return;
    seenAnchor.add(ai);
    anchors.push({ x, y, axis, priority });
  };

  const isPlannedArterialTile = (tx: number, ty: number): boolean => {
    const art = buf.plannedArterials;
    if (!art) return false;
    if (art.hYs.some((ay) => ty === ay || ty === ay + 1)) return true;
    if (art.vXs.some((ax) => tx === ax || tx === ax + 1)) return true;
    return false;
  };

  const stemTiles = airportComplex.midfieldStemTiles ?? [];
  for (const pt of stemTiles) {
    const ti = idxOf(pt.x, pt.y);
    if (!isSurfaceRoadTier(roadTierArr[ti])) continue;
    const ax: 'H' | 'V' = buf.roadAxisArr[ti] === 'V' ? 'V' : 'H';
    pushAnchor(pt.x, pt.y, ax, -2);
  }
  for (const pt of parkwayTiles) {
    const ti = idxOf(pt.x, pt.y);
    if (!isSurfaceRoadTier(roadTierArr[ti])) continue;
    const ax: 'H' | 'V' = buf.roadAxisArr[ti] === 'V' ? 'V' : 'H';
    pushAnchor(pt.x, pt.y, ax, 0);
  }
  // Do not place the convention centre against speculative Phase 1A stub rays before roads exist;
  // Phase 4 fallback in placeCivicPoisAndSchools places it against realized, connected streets.
  anchors.sort((a, b) => a.priority - b.priority);

  const isLegalConvTile = (tx: number, ty: number): boolean => {
    if (!inBounds(tx, ty)) return false;
    const ti = idxOf(tx, ty);
    const z = zoneArr[ti];
    if (z === 0 || z === 5 || z === 6) return false;
    if (roadTierArr[ti] > 0 || (regionalRowArr[ti] ?? 0) > 0) return false;
    if (isPlannedHighwayTile(buf, tx, ty) || isPlannedArterialTile(tx, ty)) return false;
    if (
      airportTileSet.has(ti) ||
      airportClearwaySet?.has(ti) ||
      airportApproachSet?.has(ti) ||
      buf.midfieldLoopCellSet?.has(ti) ||
      universityTileSet.has(ti) ||
      portTileSet.has(ti)
    ) {
      return false;
    }
    if (
      (mask[ti] &
        (MASK_MACRO_HARD |
          MASK_CLEARWAY |
          MASK_MACRO_FRONTAGE |
          MASK_RAIL_CORRIDOR |
          MASK_RAIL_STATION |
          MASK_SUPER_PARCEL)) !==
      0
    ) {
      return false;
    }
    return true;
  };

  const dimsList: [number, number][] = rng() < 0.5 ? [[3, 2], [2, 3]] : [[2, 3], [3, 2]];
  const sides = rng() < 0.5 ? ([-1, 1] as const) : ([1, -1] as const);

  // Also avoid hugging projected straight stub ray tiles themselves so the road extends cleanly past the building
  const stubRaySet = new Set<number>();
  for (const st of airportStubs) {
    for (let s = 1; s <= 10; s++) {
      const rx = st.x + st.dirX * s;
      const ry = st.y + st.dirY * s;
      if (!inBounds(rx, ry)) break;
      stubRaySet.add(idxOf(rx, ry));
    }
  }

  for (const anc of anchors) {
    for (const [w, h] of dimsList) {
      for (const side of sides) {
        for (let shift = 0; shift <= 1; shift++) {
          const sx = anc.axis === 'H' ? anc.x - shift : side < 0 ? anc.x - w : anc.x + 1;
          const sy = anc.axis === 'H' ? (side < 0 ? anc.y - h : anc.y + 1) : anc.y - shift;
          let ok = true;
          const rectTiles: TileCoord[] = [];
          for (let dy = 0; dy < h && ok; dy++) {
            for (let dx = 0; dx < w && ok; dx++) {
              const tx = sx + dx;
              const ty = sy + dy;
              if (!isLegalConvTile(tx, ty) || stubRaySet.has(idxOf(tx, ty))) {
                ok = false;
                break;
              }
              rectTiles.push({ x: tx, y: ty });
            }
          }
          if (!ok) continue;

          const convIdxSet = new Set<number>();
          for (const t of rectTiles) {
            const ti = idxOf(t.x, t.y);
            zoneArr[ti] = 3;
            densityArr[ti] = Math.max(densityArr[ti], 3);
            convIdxSet.add(ti);
          }
          markSetOnMask(mask, convIdxSet, MASK_MACRO_HARD);
          pois.push({
            type: 'convention',
            name: `${cityName} Airport Convention Centre`,
            icon: '🏛️',
            x: sx + Math.floor(w / 2),
            y: sy + Math.floor(h / 2),
            rect: { x: sx, y: sy, w, h },
            tiles: rectTiles,
            weight: 74,
            shiftPattern: 'event',
          });
          return true;
        }
      }
    }
  }
  return false;
}

export function createCivicPlacementHelpers(buf: CityGridBuffers, pois: POI[]) {
  const {
    zoneArr,
    densityArr,
    roadTierArr,
    roadAxisArr,
    roadGradeArr,
    regionalRowArr,
    airportTileSet,
    airportClearwaySet,
    airportApproachSet,
    universityTileSet,
    portTileSet,
  } = buf;

  const isTileAvailable = (
    tx: number,
    ty: number,
    opts: TileLegalityOpts = {}
  ): boolean => {
    if (!inBounds(tx, ty)) return false;
    const ti = idxOf(tx, ty);
    const z = zoneArr[ti];
    if (z === 0 || z === 5 || z === 6) return false;
    if (opts.allowOverwriteLocal ? roadTierArr[ti] >= 2 : roadTierArr[ti] > 0) return false;
    if ((regionalRowArr[ti] ?? 0) > 0) return false;
    if (isPlannedHighwayTile(buf, tx, ty)) return false;
    if (
      airportTileSet.has(ti) ||
      airportClearwaySet?.has(ti) ||
      airportApproachSet?.has(ti) ||
      universityTileSet.has(ti) ||
      portTileSet.has(ti) ||
      hasMaskFlag(
        buf.reservationMask,
        ti,
        MASK_MACRO_HARD | MASK_CLEARWAY | MASK_MACRO_FRONTAGE | MASK_RAIL_CORRIDOR | MASK_RAIL_STATION | MASK_SUPER_PARCEL
      )
    ) {
      return false;
    }
    return true;
  };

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
      if (inBounds(sx + dx, sy - 1) && okTier(roadTierArr[idxOf(sx + dx, sy - 1)])) return true;
      if (inBounds(sx + dx, sy + sh) && okTier(roadTierArr[idxOf(sx + dx, sy + sh)])) return true;
    }
    for (let dy = 0; dy < sh; dy++) {
      if (inBounds(sx - 1, sy + dy) && okTier(roadTierArr[idxOf(sx - 1, sy + dy)])) return true;
      if (inBounds(sx + sw, sy + dy) && okTier(roadTierArr[idxOf(sx + sw, sy + dy)])) return true;
    }
    return false;
  };

  const clearLocalAndStampTiles = (
    tiles: TileCoord[],
    zoneVal: number,
    densityVal: number
  ) => {
    let clearedLocal = false;
    for (const t of tiles) {
      const ti = idxOf(t.x, t.y);
      if (roadTierArr[ti] === 1) {
        roadTierArr[ti] = 0;
        roadAxisArr[ti] = '';
        roadGradeArr[ti] = 0;
        clearedLocal = true;
      }
      zoneArr[ti] = zoneVal;
      densityArr[ti] = densityVal;
    }
    if (clearedLocal) {
      pruneDeadEndStreets(buf);
      recomputeSurfaceRoadAxes(buf);
    }
  };

  const rectToTiles = (sx: number, sy: number, sw: number, sh: number): TileCoord[] => {
    const out: TileCoord[] = [];
    for (let dy = 0; dy < sh; dy++) {
      for (let dx = 0; dx < sw; dx++) {
        out.push({ x: sx + dx, y: sy + dy });
      }
    }
    return out;
  };

  const canPlaceRect = (
    sx: number,
    sy: number,
    sw: number,
    sh: number,
    opts: TileLegalityOpts = {}
  ): boolean => {
    let urbanTiles = 0;
    for (let dy = 0; dy < sh; dy++) {
      for (let dx = 0; dx < sw; dx++) {
        const tx = sx + dx;
        const ty = sy + dy;
        if (!isTileAvailable(tx, ty, opts)) return false;
        const z = zoneArr[idxOf(tx, ty)];
        if (z === 2 || z === 3) urbanTiles++;
      }
    }
    if (opts.minUrbanOnly && urbanTiles < Math.ceil((sw * sh) / 2)) return false;
    return true;
  };

  const isSeparatedFromPois = (cx: number, cy: number, minGap: number): boolean =>
    !pois.some((p) => {
      const radOffset = p.rect ? Math.max(p.rect.w, p.rect.h) * 0.25 : 0;
      return Math.hypot(p.x - cx, p.y - cy) < minGap + radOffset;
    });

  return {
    isTileAvailable,
    hasSurfaceRoadContact,
    clearLocalAndStampTiles,
    rectToTiles,
    canPlaceRect,
    isSeparatedFromPois,
  };
}

export type CivicPlacementHelpers = ReturnType<typeof createCivicPlacementHelpers>;

/**
 * Twin-Block Historic Market / Distillery District (~6-18 tiles north of bay shore,
 * straddling an intact bisecting surface street).
 */
export function placeTwinBlockHistoricMarket(
  buf: CityGridBuffers,
  pois: POI[],
  helpers: CivicPlacementHelpers
): boolean {
  const {
    cityName,
    rng,
    dtX,
    zoneArr,
    densityArr,
    roadTierArr,
    roadAxisArr,
    hStreetNames,
    vStreetNames,
  } = buf;
  const { rectToTiles, canPlaceRect, isSeparatedFromPois } = helpers;

  const getBayShoreY =
    buf.getBayShoreY ??
    ((x: number) =>
      GRID_H - 22 + Math.sin((x / GRID_W) * Math.PI * 1.5) * 14 + Math.cos(x * 0.08) * 5);
  const pickHistoricMarketName = (axis: 'H' | 'V', coord: number): string => {
    const rawStreet =
      axis === 'H' ? hStreetNames?.[coord] || '' : vStreetNames?.[coord] || '';
    const cleanedStreet = rawStreet
      .replace(/\s+(St|Ave|Rd|Blvd|Dr|Way|Cres|Ln|Pkwy|Hwy|Terr|Ct|Pl)\.?$/i, '')
      .trim();
    const candidates = [
      cleanedStreet ? `St. ${cleanedStreet} Market` : `${cityName} St. Market`,
      'Old Foundry Distillery',
      'Harbour Brickworks Market',
      `${cityName} Exchange Market`,
    ];
    return candidates[Math.floor(rng() * candidates.length)];
  };

  const xMin = Math.max(18, dtX - 30);
  const ravineLimitAtDtShore =
    Math.floor(GRID_W * 0.68) +
    Math.sin(Math.round(getBayShoreY(dtX + 12)) * 0.065) * 11;
  const xMax = Math.min(GRID_W - 20, Math.floor(ravineLimitAtDtShore) - 3);
  const targetCx = Math.round((dtX + xMax) * 0.52);

  const footprintConfigs: { len: number; depth: number; reqTier: 1 | 2; minGap: number }[] = [
    { len: 4, depth: 3, reqTier: 1, minGap: 7 },
    { len: 3, depth: 3, reqTier: 1, minGap: 7 },
    { len: 4, depth: 2, reqTier: 1, minGap: 6 },
    { len: 3, depth: 2, reqTier: 1, minGap: 6 },
    { len: 3, depth: 2, reqTier: 2, minGap: 5 },
    { len: 2, depth: 2, reqTier: 1, minGap: 5 },
  ];

  const isThroughStreetSegment = (
    axis: 'H' | 'V',
    startX: number,
    startY: number,
    len: number
  ): boolean => {
    const dx = axis === 'H' ? 1 : 0;
    const dy = axis === 'V' ? 1 : 0;
    const checkSide = (sx: number, sy: number, dir: -1 | 1): boolean => {
      for (let step = 1; step <= 14; step++) {
        const cx = sx + dx * dir * step;
        const cy = sy + dy * dir * step;
        if (!inBounds(cx, cy)) return false;
        const ci = idxOf(cx, cy);
        const rt = roadTierArr[ci];
        if (!isSurfaceRoadTier(rt)) return false;
        if (rt >= 2) return true;
        // True 4-way cross-street junction survives multi-pass dead-end pruning
        const p1x = cx - dy;
        const p1y = cy - dx;
        const p2x = cx + dy;
        const p2y = cy + dx;
        const hasP1 = inBounds(p1x, p1y) && isSurfaceRoadTier(roadTierArr[idxOf(p1x, p1y)]);
        const hasP2 = inBounds(p2x, p2y) && isSurfaceRoadTier(roadTierArr[idxOf(p2x, p2y)]);
        if (hasP1 && hasP2) return true;
      }
      return false;
    };
    const endX = startX + dx * (len - 1);
    const endY = startY + dy * (len - 1);
    return checkSide(startX, startY, -1) && checkSide(endX, endY, 1);
  };

  for (const cfg of footprintConfigs) {
    const { len, depth, reqTier, minGap } = cfg;
    let best: {
      axis: 'H' | 'V';
      coord: number;
      rectA: { x: number; y: number; w: number; h: number };
      rectB: { x: number; y: number; w: number; h: number };
      mx: number;
      my: number;
      score: number;
    } | null = null;

    for (const axis of ['H', 'V'] as const) {
      const minY = Math.max(20, Math.floor(GRID_H - 52));
      const maxY = GRID_H - 8;
      if (axis === 'H') {
        for (let y = minY; y <= maxY; y++) {
          for (let x = xMin; x <= xMax - len; x++) {
            const midX = x + Math.floor(len / 2);
            const shoreY = getBayShoreY(midX);
            const distShore = shoreY - y;
            if (distShore < 5 || distShore > 22) continue;

            let streetOk = true;
            for (let k = 0; k < len; k++) {
              const ti = idxOf(x + k, y);
              const rt = roadTierArr[ti];
              if (rt !== reqTier) {
                streetOk = false;
                break;
              }
              const ax = roadAxisArr[ti];
              if (ax !== 'H' && ax !== 'X') {
                streetOk = false;
                break;
              }
            }
            if (!streetOk || !isThroughStreetSegment('H', x, y, len)) continue;

            const rectA = { x, y: y - depth, w: len, h: depth };
            const rectB = { x, y: y + 1, w: len, h: depth };
            if (
              !canPlaceRect(rectA.x, rectA.y, rectA.w, rectA.h, { allowOverwriteLocal: false }) ||
              !canPlaceRect(rectB.x, rectB.y, rectB.w, rectB.h, { allowOverwriteLocal: false })
            ) {
              continue;
            }
            if (!isSeparatedFromPois(midX, y, minGap)) continue;

            const shorePref = Math.abs(distShore - 11.5);
            const xPref = Math.abs(midX - targetCx) * 0.25;
            const score = shorePref + xPref + (rng() - 0.5) * 1.6;
            if (!best || score < best.score) {
              best = { axis, coord: y, rectA, rectB, mx: midX, my: y, score };
            }
          }
        }
      } else {
        for (let x = xMin; x <= xMax; x++) {
          const shoreY = getBayShoreY(x);
          for (let y = Math.max(minY, Math.floor(shoreY - 22)); y <= Math.floor(shoreY - 5) - len; y++) {
            const midY = y + Math.floor(len / 2);
            const distShore = shoreY - midY;
            if (distShore < 5 || distShore > 22) continue;

            let streetOk = true;
            for (let k = 0; k < len; k++) {
              const ti = idxOf(x, y + k);
              const rt = roadTierArr[ti];
              if (rt !== reqTier) {
                streetOk = false;
                break;
              }
              const ax = roadAxisArr[ti];
              if (ax !== 'V' && ax !== 'X') {
                streetOk = false;
                break;
              }
            }
            if (!streetOk || !isThroughStreetSegment('V', x, y, len)) continue;

            const rectA = { x: x - depth, y, w: depth, h: len };
            const rectB = { x: x + 1, y, w: depth, h: len };
            if (
              !canPlaceRect(rectA.x, rectA.y, rectA.w, rectA.h, { allowOverwriteLocal: false }) ||
              !canPlaceRect(rectB.x, rectB.y, rectB.w, rectB.h, { allowOverwriteLocal: false })
            ) {
              continue;
            }
            if (!isSeparatedFromPois(x, midY, minGap)) continue;

            const shorePref = Math.abs(distShore - 11.5);
            const xPref = Math.abs(x - targetCx) * 0.25;
            const score = shorePref + xPref + (rng() - 0.5) * 1.6;
            if (!best || score < best.score) {
              best = { axis, coord: x, rectA, rectB, mx: x, my: midY, score };
            }
          }
        }
      }
    }

    if (best) {
      const tilesA = rectToTiles(best.rectA.x, best.rectA.y, best.rectA.w, best.rectA.h);
      const tilesB = rectToTiles(best.rectB.x, best.rectB.y, best.rectB.w, best.rectB.h);
      for (const t of [...tilesA, ...tilesB]) {
        const ti = idxOf(t.x, t.y);
        zoneArr[ti] = 6;
        densityArr[ti] = 3;
      }
      pois.push({
        x: best.mx,
        y: best.my,
        rect: best.rectA,
        secondaryRect: best.rectB,
        bisectAxis: best.axis,
        tiles: [...tilesA, ...tilesB],
        type: 'historic_market',
        name: pickHistoricMarketName(best.axis, best.coord),
        icon: '🧱',
        weight: 82,
        shiftPattern: 'market',
      });
      return true;
    }
  }
  return false;
}

/**
 * Places High & Grade Schools and block-interior Pocket Parks (2x2 .. 4x4) without cutting streets.
 */
export function placeSchoolsAndPocketParks(
  buf: CityGridBuffers,
  pois: POI[],
  helpers: CivicPlacementHelpers
): SchoolComplex[] {
  const { rng, zoneArr, densityArr, airportTileSet, universityTileSet } = buf;
  const {
    hasSurfaceRoadContact,
    clearLocalAndStampTiles,
    rectToTiles,
    canPlaceRect,
    isSeparatedFromPois,
  } = helpers;

  // 5. High & Grade Schools (reusing unified canPlaceRect + hasSurfaceRoadContact)
  const schools: SchoolComplex[] = [];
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
          if (!canPlaceRect(sx, sy, sw, sh, { minUrbanOnly: true })) continue;
          if (!hasSurfaceRoadContact(sx, sy, sw, sh, 1)) continue;
          let macroTooClose = false;
          for (let dy = -3; dy < sh + 3 && !macroTooClose; dy++) {
            for (let dx = -3; dx < sw + 3; dx++) {
              const bx = sx + dx;
              const by = sy + dy;
              if (!inBounds(bx, by)) continue;
              const bi = idxOf(bx, by);
              if (universityTileSet.has(bi)) {
                macroTooClose = true;
                break;
              }
              if (dx >= -2 && dx < sw + 2 && dy >= -2 && dy < sh + 2 && airportTileSet.has(bi)) {
                macroTooClose = true;
                break;
              }
            }
          }
          if (macroTooClose) continue;

          const cx = sx + sw / 2;
          const cy = sy + sh / 2;
          const tooClose = schools.some((existing) => {
            const ex = existing.rect.x + existing.rect.w / 2;
            const ey = existing.rect.y + existing.rect.h / 2;
            const minGap = kind === 'high_school' && existing.kind === 'high_school' ? 20 : 11;
            return Math.hypot(ex - cx, ey - cy) < minGap;
          });
          if (tooClose || !isSeparatedFromPois(cx, cy, 6)) continue;

          clearLocalAndStampTiles(
            rectToTiles(sx, sy, sw, sh),
            6,
            kind === 'high_school' ? 2 : 1
          );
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

  // 6. Native Block-Interior Pocket Parks (2x2 .. 4x4) fitted cleanly without cutting streets
  const parkDims: [number, number][] = [
    [2, 2], [2, 2], [2, 2], [2, 2],
    [2, 3], [3, 2], [2, 3],
    [3, 3], [3, 3],
    [3, 4], [4, 3],
    [4, 4],
  ];
  let parkAttempts = 0;
  let parksCreated = 0;
  while (parkAttempts < 420 && parksCreated < 54) {
    parkAttempts++;
    const [pw, ph] = parkDims[Math.floor(rng() * parkDims.length)];
    const px = 14 + Math.floor(rng() * (GRID_W - 28));
    const py = 14 + Math.floor(rng() * (GRID_H - 42));
    const centerZone = zoneArr[idxOf(px + 1, py + 1)];
    if (centerZone === 1 && rng() < 0.72) continue;

    if (!canPlaceRect(px, py, pw, ph, { allowOverwriteLocal: false })) continue;
    let borderParkHit = false;
    for (let dy = -1; dy <= ph && !borderParkHit; dy++) {
      for (let dx = -1; dx <= pw; dx++) {
        if (dx >= 0 && dx < pw && dy >= 0 && dy < ph) continue;
        const bx = px + dx;
        const by = py + dy;
        if (!inBounds(bx, by) || zoneArr[idxOf(bx, by)] === 5) {
          borderParkHit = true;
          break;
        }
      }
    }
    if (borderParkHit) continue;
    for (let dy = 0; dy < ph; dy++) {
      for (let dx = 0; dx < pw; dx++) {
        const ti = idxOf(px + dx, py + dy);
        zoneArr[ti] = 5;
        densityArr[ti] = 0;
      }
    }
    parksCreated++;
  }

  return schools;
}
