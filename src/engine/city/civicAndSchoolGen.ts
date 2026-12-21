import {
  AirportComplex,
  GRID_H,
  GRID_W,
  POI,
  PortComplex,
  SchoolComplex,
  TileCoord,
  UniversityComplex,
} from '../../types/game';
import {
  CityGridBuffers,
  findNonRoadParcel,
  idxOf,
  inBounds,
} from './genHelpers';
import {
  createCivicPlacementHelpers,
  placeAirportConventionCentreOnParkway,
  placeSchoolsAndPocketParks,
  placeTwinBlockHistoricMarket,
} from './civicPlacementHelpers';
import type { AnchorPark } from './campusAndPoiGen';

export { placeAirportConventionCentreOnParkway };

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
    regionalRowArr,
  } = buf;

  const helpers = createCivicPlacementHelpers(buf, pois);
  const {
    hasSurfaceRoadContact,
    clearLocalAndStampTiles,
    rectToTiles,
    canPlaceRect,
    isSeparatedFromPois,
  } = helpers;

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

  placeTwinBlockHistoricMarket(buf, pois, helpers);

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

  return placeSchoolsAndPocketParks(buf, pois, helpers);
}
