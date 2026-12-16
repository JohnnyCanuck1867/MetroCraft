import {
  AirportComplex,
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
  hasRoadAdjacentEdge,
  idxOf,
  inBounds,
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
