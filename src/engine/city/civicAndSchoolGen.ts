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
  CityGridBuffers,
  findNonRoadParcel,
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
import type { AnchorPark } from './campusAndPoiGen';

interface TileLegalityOpts {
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
  const isParallelToPlannedArterial = (tx: number, ty: number, axis: 'H' | 'V'): boolean => {
    const art = buf.plannedArterials;
    if (!art) return false;
    if (axis === 'H') return art.hYs.some((ay) => ty === ay - 1 || ty === ay + 2);
    return art.vXs.some((ax) => tx === ax - 1 || tx === ax + 2);
  };

  const stemTiles = airportComplex.midfieldStemTiles ?? [];
  for (const pt of stemTiles) {
    const ti = idxOf(pt.x, pt.y);
    const ax: 'H' | 'V' = buf.roadAxisArr[ti] === 'V' ? 'V' : 'H';
    pushAnchor(pt.x, pt.y, ax, -2);
  }
  for (const pt of parkwayTiles) {
    const ti = idxOf(pt.x, pt.y);
    const ax: 'H' | 'V' = buf.roadAxisArr[ti] === 'V' ? 'V' : 'H';
    pushAnchor(pt.x, pt.y, ax, 0);
  }
  for (const st of airportStubs) {
    for (let s = 1; s <= 6; s++) {
      const rx = st.x + st.dirX * s;
      const ry = st.y + st.dirY * s;
      if (!inBounds(rx, ry)) break;
      const ri = idxOf(rx, ry);
      if (zoneArr[ri] === 0 || zoneArr[ri] === 5 || isPlannedHighwayTile(buf, rx, ry)) break;
      if (isPlannedArterialTile(rx, ry) || isParallelToPlannedArterial(rx, ry, st.axis)) break;
      pushAnchor(rx, ry, st.axis, s);
    }
  }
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
    rng,
    dtX,
    dtY,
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

  const tryStampRectPOI = (
    targetX: number,
    targetY: number,
    sw: number,
    sh: number,
    type: string,
    name: string,
    icon: string,
    weight: number,
    shiftPattern: string,
    opts: {
      minRoadTier?: number;
      minGap?: number;
      maxRadius?: number;
      allowOverwriteLocal?: boolean;
      zoneVal?: number;
      densityVal?: number;
      minDistFromDowntown?: number;
    } = {}
  ): boolean => {
    const {
      minRoadTier = 1,
      minGap = 7,
      maxRadius = 22,
      allowOverwriteLocal = false,
      zoneVal = 6,
      densityVal = 3,
      minDistFromDowntown = 0,
    } = opts;
    for (let r = 0; r <= maxRadius; r++) {
      for (let oy = -r; oy <= r; oy++) {
        for (let ox = -r; ox <= r; ox++) {
          if (Math.max(Math.abs(ox), Math.abs(oy)) !== r) continue;
          const sx = targetX + ox;
          const sy = targetY + oy;
          if (!canPlaceRect(sx, sy, sw, sh, { allowOverwriteLocal })) continue;
          if (!hasSurfaceRoadContact(sx, sy, sw, sh, minRoadTier)) continue;

          const cx = sx + sw / 2;
          const cy = sy + sh / 2;
          if (minDistFromDowntown > 0 && Math.hypot(cx - dtX, cy - dtY) < minDistFromDowntown) {
            continue;
          }
          if (!isSeparatedFromPois(cx, cy, minGap)) continue;

          clearLocalAndStampTiles(rectToTiles(sx, sy, sw, sh), zoneVal, densityVal);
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

  const tryTargetsWithSizes = (
    targets: TileCoord[],
    sizes: [number, number][],
    type: string,
    name: string,
    icon: string,
    weight: number,
    shiftPattern: string,
    opts: {
      minRoadTier?: number;
      fallbackRoadTier?: number;
      minGap?: number;
      maxRadius?: number;
      allowOverwriteLocal?: boolean;
      zoneVal?: number;
      densityVal?: number;
      minDistFromDowntown?: number;
    } = {}
  ): boolean => {
    const primaryTier = opts.minRoadTier ?? 1;
    const tiers =
      opts.fallbackRoadTier && opts.fallbackRoadTier < primaryTier
        ? [primaryTier, opts.fallbackRoadTier]
        : [primaryTier];
    for (const roadTier of tiers) {
      for (const [sw, sh] of sizes) {
        for (const tgt of targets) {
          if (
            tryStampRectPOI(tgt.x, tgt.y, sw, sh, type, name, icon, weight, shiftPattern, {
              ...opts,
              minRoadTier: roadTier,
            })
          ) {
            return true;
          }
        }
      }
    }
    return false;
  };

  const buildSeededRadialTargets = (
    cx: number,
    cy: number,
    count: number,
    minR: number,
    maxR: number
  ): TileCoord[] => {
    const baseAngle = rng() * Math.PI * 2;
    const out: TileCoord[] = [];
    for (let i = 0; i < count; i++) {
      const a = baseAngle + (i * Math.PI * 2) / count + (rng() - 0.5) * 0.48;
      const rad = minR + rng() * (maxR - minR);
      out.push({
        x: Math.max(8, Math.min(GRID_W - 14, Math.round(cx + Math.cos(a) * rad))),
        y: Math.max(8, Math.min(GRID_H - 14, Math.round(cy + Math.sin(a) * rad))),
      });
    }
    return out;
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

  // 1. Anchor Parks, University, Airport & Port POIs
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
      const isSecondary =
        Boolean(airportComplex.secondaryAnchor) &&
        anc.x === airportComplex.secondaryAnchor!.x &&
        anc.y === airportComplex.secondaryAnchor!.y;
      const suffix = String.fromCharCode(65 + idx);
      pois.push({
        x: anc.x,
        y: anc.y,
        type: 'airport',
        name:
          idx === 0
            ? airportComplex.name
            : isSecondary && airportComplex.secondaryName
            ? airportComplex.secondaryName
            : `Concourse ${suffix}`,
        icon: '✈️',
        weight: idx === 0 || isSecondary ? 96 : 84,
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

  // 2. Randomized Downtown Civic Cluster (3x2/2x2 City Hall, Reference Library, Hospital, Convention Centre, Arena)
  const dtTargets = buildSeededRadialTargets(dtX, dtY, 8, 4, 14);
  const rotatedSlots = (offsetIdx: number): TileCoord[] => [
    ...dtTargets.slice(offsetIdx),
    ...dtTargets.slice(0, offsetIdx),
  ];

  // City Hall (3x2 or 2x3 preferred near downtown core, 2x2 fallback)
  const chCoreTargets = [
    ...buildSeededRadialTargets(dtX, dtY, 4, 2, 7),
    ...rotatedSlots(0),
  ];
  const chDims: [number, number][] = rng() < 0.5 ? [[3, 2], [2, 3], [2, 2]] : [[2, 3], [3, 2], [2, 2]];
  if (
    !tryTargetsWithSizes(chCoreTargets, chDims, 'city_hall', 'City Hall', '🏛️', 68, 'office', {
      minRoadTier: 2,
      fallbackRoadTier: 1,
      minGap: 5,
      maxRadius: 16,
      allowOverwriteLocal: true,
    })
  ) {
    placePOI(dtX - 3, dtY - 3, 'city_hall', 'City Hall', '🏛️', 68, 'office');
  }

  // SportsBall Place (4x4 Arena)
  tryTargetsWithSizes(rotatedSlots(1), [[4, 4]], 'arena', 'SportsBall Place', '🏟️', 88, 'event', {
    minRoadTier: 3,
    fallbackRoadTier: 2,
    minGap: 7,
    maxRadius: 18,
  });

  const jit = (span: number) => Math.round((rng() - 0.5) * span * 2);

  // 30% seeded startup chance for a second Concert / Sports Arena outside the core bowl
  if (rng() < 0.30) {
    const secondArenaNames = [
      'Concord Concert Bowl',
      'Harbourfront Amphitheatre',
      `${cityName} Civic Arena`,
      'Centennial Music Pavilion',
    ];
    const secName = secondArenaNames[Math.floor(rng() * secondArenaNames.length)];
    const secTargets: TileCoord[] = [
      { x: 64 + jit(6), y: 68 + jit(6) },
      { x: 192 + jit(6), y: 72 + jit(6) },
      { x: 118 + jit(10), y: 46 + jit(6) },
      { x: dtX + 28 + jit(6), y: dtY - 16 + jit(6) },
      { x: dtX - 28 + jit(6), y: dtY - 14 + jit(6) },
    ].sort(() => rng() - 0.5);
    tryTargetsWithSizes(
      secTargets,
      rng() < 0.5 ? [[3, 4], [4, 3], [3, 3]] : [[4, 3], [3, 4], [3, 3]],
      'arena',
      secName,
      '🎵',
      76,
      'event',
      {
        minRoadTier: 2,
        fallbackRoadTier: 1,
        minGap: 14,
        maxRadius: 16,
        minDistFromDowntown: 24,
      }
    );
  }

  // Downtown Hospital (General & Civic Hospital, 3x2 / 2x3)
  const dtHospDims: [number, number][] = rng() < 0.5 ? [[3, 2], [2, 3]] : [[2, 3], [3, 2]];
  tryTargetsWithSizes(rotatedSlots(3), dtHospDims, 'hospital', 'General & Civic Hospital', 'H', 90, 'hospital24', {
    minRoadTier: 2,
    fallbackRoadTier: 1,
    minGap: 6,
    maxRadius: 18,
  });

  // Downtown Convention Centre (3x2 / 2x3)
  const dtConvDims: [number, number][] = rng() < 0.5 ? [[3, 2], [2, 3]] : [[2, 3], [3, 2]];
  tryTargetsWithSizes(
    rotatedSlots(5),
    dtConvDims,
    'convention',
    `Metro ${cityName} Convention Centre`,
    '🏛️',
    78,
    'event',
    {
      minRoadTier: 2,
      fallbackRoadTier: 1,
      minGap: 6,
      maxRadius: 18,
    }
  );

  // Central Reference Library (2x3 / 3x2 / 2x2)
  const libDims: [number, number][] = rng() < 0.5 ? [[2, 3], [3, 2], [2, 2]] : [[3, 2], [2, 3], [2, 2]];
  tryTargetsWithSizes(rotatedSlots(7), libDims, 'library', 'Central Reference Library', '📖', 54, 'retail', {
    minRoadTier: 1,
    minGap: 5,
    maxRadius: 18,
  });

  // Second Convention Centre near the Airport (fallback only if Phase 1A parkway anchor found no room)
  const hasAirportConvention = pois.some(
    (p) => p.type === 'convention' && p.name.includes('Airport Convention Centre')
  );
  if (airportComplex && !hasAirportConvention) {
    const pwTiles = airportComplex.parkwayTiles ?? [];
    const anchorPt = pwTiles.length > 0 ? pwTiles[pwTiles.length - 1] : airportAnchor;
    const airConvTargets = buildSeededRadialTargets(anchorPt.x, anchorPt.y, 4, 8, 22);
    const airConvDims: [number, number][] = rng() < 0.5 ? [[3, 2], [2, 3]] : [[2, 3], [3, 2]];
    tryTargetsWithSizes(
      airConvTargets,
      airConvDims,
      'convention',
      `${cityName} Airport Convention Centre`,
      '🏛️',
      74,
      'event',
      {
        minRoadTier: 2,
        fallbackRoadTier: 1,
        minGap: 7,
        maxRadius: 22,
      }
    );
  }

  // Regional Hospitals (with gentle seeded offset jitter)
  tryStampRectPOI(66 + jit(4), 70 + jit(4), 2, 2, 'hospital', 'Northview Regional Hospital', 'H', 80, 'hospital24', {
    minRoadTier: 1,
    minGap: 6,
  });
  tryStampRectPOI(200 + jit(4), 78 + jit(4), 2, 2, 'hospital', 'Eastside General Hospital', 'H', 80, 'hospital24', {
    minRoadTier: 1,
    minGap: 6,
  });
  tryStampRectPOI(154 + jit(4), 46 + jit(4), 2, 3, 'hospital', 'Sunnybrook Trauma Centre', 'H', 85, 'hospital24', {
    minRoadTier: 1,
    minGap: 6,
  });

  placePOI(38, 122, 'industrial', 'Westport Logistics & Tech Park', '🏭', 76, 'industrial');
  placePOI(218, 84, 'industrial', 'Eastside Manufacturing Park', '🏭', 72, 'industrial');

  if (!pois.some((p) => p.type === 'park_zoo')) {
    placePOI(178 + jit(18), 22 + jit(6), 'park_zoo', 'Highland Park & Metro Zoo', '🦁', 74, 'weekend');
  }

  // Optional (50% seeded) compact 2x2 Riverbank Petting Zoo near the eastern river valley
  if (rng() < 0.50) {
    const petTargets: TileCoord[] = [];
    for (let y = 34; y <= 116; y += 12) {
      const ravineX = Math.floor(GRID_W * 0.68) + Math.sin(y * 0.065) * 11;
      for (const sideOffset of [-6, 6]) {
        const px = Math.round(ravineX + sideOffset);
        if (px >= 12 && px <= GRID_W - 16) {
          petTargets.push({ x: px, y });
        }
      }
    }
    petTargets.sort(() => rng() - 0.5);
    tryTargetsWithSizes(
      petTargets,
      [[2, 2], [2, 3], [3, 2]],
      'petting_zoo',
      'Riverside Petting Zoo & Farm',
      '🐐',
      44,
      'weekend',
      {
        minRoadTier: 1,
        minGap: 9,
        maxRadius: 8,
        allowOverwriteLocal: true,
        zoneVal: 5,
        densityVal: 0,
      }
    );
  }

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
