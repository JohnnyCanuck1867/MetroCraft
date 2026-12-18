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
import type { AnchorPark } from './campusAndPoiGen';

interface TileLegalityOpts {
  allowOverwriteLocal?: boolean;
  minUrbanOnly?: boolean;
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

  // Second Convention Centre near the Airport (3x2 / 2x3)
  if (airportComplex) {
    const airConvTargets = buildSeededRadialTargets(airportAnchor.x, airportAnchor.y, 8, 9, 20);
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
        maxRadius: 20,
      }
    );
  }

  // Regional Hospitals & Exhibition Fairgrounds (with gentle seeded offset jitter)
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

  tryTargetsWithSizes(
    [{ x: 73 + jit(3), y: dtY + 5 + jit(3) }],
    [
      [6, 6],
      [7, 6],
      [6, 5],
    ],
    'exhibition',
    'Exhibition Fairgrounds',
    '🎡',
    74,
    'event',
    {
      minRoadTier: 2,
      fallbackRoadTier: 1,
      minGap: 7,
      maxRadius: 24,
      allowOverwriteLocal: true,
    }
  );

  // 3. 3-4 Contiguous Regional Malls (<= 6x6) with fictional local-street names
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
    const notchVariant = Math.floor(rng() * 4);

    for (let r = 0; r <= 24; r++) {
      for (let oy = -r; oy <= r; oy++) {
        for (let ox = -r; ox <= r; ox++) {
          if (Math.max(Math.abs(ox), Math.abs(oy)) !== r) continue;
          const sx = targetX + ox;
          const sy = targetY + oy;

          const mask: boolean[][] = Array.from({ length: bh }, () => new Array(bw).fill(false));
          for (let dy = 0; dy < bh; dy++) {
            for (let dx = 0; dx < bw; dx++) {
              mask[dy][dx] = isTileAvailable(sx + dx, sy + dy, { allowOverwriteLocal: true });
            }
          }

          // Organic corner notch when box >= 4x4 so malls have distinct silhouettes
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
            if (bw >= 5 && bh >= 5 && rng() < 0.65) {
              const ox2 = notchVariant % 2 === 0 ? bw - 1 : 0;
              const oy2 = notchVariant < 2 ? bh - 1 : 0;
              mask[oy2][ox2] = false;
            }
          }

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

          const cxAvg = bestComp.reduce((s, t) => s + t.x, 0) / bestComp.length;
          const cyAvg = bestComp.reduce((s, t) => s + t.y, 0) / bestComp.length;
          if (!isSeparatedFromPois(cxAvg, cyAvg, 9)) continue;

          clearLocalAndStampTiles(bestComp, 6, 3);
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

  stampContiguousMall(dtX - 4, dtY - 10, 5, 4, 12, 18, 2, pickMallName(dtX - 2, dtY - 8, true), 88);
  stampContiguousMall(68, 72, 6, 5, 16, 24, 2, pickMallName(71, 74, false), 84);
  stampContiguousMall(134, 48, 5, 6, 15, 24, 2, pickMallName(136, 51, false), 82);
  stampContiguousMall(198, 56, 6, 6, 16, 24, 2, pickMallName(201, 59, false), 84);

  placePOI(38, 122, 'industrial', 'Westport Logistics & Tech Park', '🏭', 76, 'industrial');
  placePOI(218, 84, 'industrial', 'Eastside Manufacturing Park', '🏭', 72, 'industrial');

  // 4. Outer-Suburban 7x8 (or 8x7) Metro Zoo (strictly >= 65 tiles from downtown core)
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
      ? [[7, 8], [8, 7], [7, 7], [6, 8]]
      : [[8, 7], [7, 8], [7, 7], [8, 6]];
  const placedZoo = tryTargetsWithSizes(
    zooCandidates,
    zooDims,
    'park_zoo',
    'Highland Park & Metro Zoo',
    '🦁',
    74,
    'weekend',
    {
      minRoadTier: 2,
      fallbackRoadTier: 1,
      minGap: 11,
      maxRadius: 14,
      allowOverwriteLocal: true,
      zoneVal: 5,
      densityVal: 0,
      minDistFromDowntown: 65,
    }
  );
  if (!placedZoo) {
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

  return schools;
}
