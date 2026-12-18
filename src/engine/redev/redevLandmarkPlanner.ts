import {
  GRID_H,
  GRID_W,
  GameState,
  KM_PER_TILE,
  RedevelopmentRoadPatch,
  RedevelopmentZone,
  TileRect,
  isSurfaceRoadTier,
} from '../../types/game';
import { idxOf, inBounds } from '../city/genHelpers';
import { isTileInRect } from './redevScoringAndDiscount';

export interface ProtectedZoneSets {
  hardProtectedTiles: Set<number>;
  streetcarAnchorTiles: number[];
  busAnchorTiles: number[];
  rampAnchorTiles: number[];
  accessAnchorTiles: number[];
}

export interface LandmarkPlannerDeps {
  buildProtectedSetsForZone: (st: GameState, rect: TileRect) => ProtectedZoneSets;
  validateRoadNetworkContinuity: (
    st: GameState,
    candidateRoadTierArr: number[],
    zone: TileRect,
    anchors: ProtectedZoneSets
  ) => boolean;
}

function overlapsComplexes(st: GameState, cx: number, cy: number): boolean {
  if (st.airportComplex) {
    const rws =
      st.airportComplex.runwayRects && st.airportComplex.runwayRects.length > 0
        ? st.airportComplex.runwayRects
        : [st.airportComplex.runwayRect];
    const trs =
      st.airportComplex.terminalRects && st.airportComplex.terminalRects.length > 0
        ? st.airportComplex.terminalRects
        : [st.airportComplex.terminalRect];
    if (
      rws.some((r) => isTileInRect(cx, cy, r)) ||
      trs.some((r) => isTileInRect(cx, cy, r))
    ) {
      return true;
    }
  }
  if (st.universityComplex && isTileInRect(cx, cy, st.universityComplex.quadRect)) {
    return true;
  }
  return false;
}

function tryBuildLandmarkParcel(
  st: GameState,
  deps: LandmarkPlannerDeps,
  outerRect: TileRect,
  landmarkRect: TileRect,
  allowMajorArterialCut: boolean
): { roadPatches: RedevelopmentRoadPatch[]; mixedTrackTilesAtNotice: number } | null {
  const zoneProtect = deps.buildProtectedSetsForZone(st, outerRect);
  const workingRoad = st.roadTierArr.slice();
  const roadPatches: RedevelopmentRoadPatch[] = [];

  for (let ly = landmarkRect.y; ly < landmarkRect.y + landmarkRect.h; ly++) {
    for (let lx = landmarkRect.x; lx < landmarkRect.x + landmarkRect.w; lx++) {
      if (!inBounds(lx, ly)) return null;
      const ti = idxOf(lx, ly);
      if (st.zoneArr[ti] === 0) return null;
      if (st.regionalRowArr[ti] > 0) return null;
      if (zoneProtect.hardProtectedTiles.has(ti)) return null;
      if (overlapsComplexes(st, lx, ly)) return null;
      const rt = workingRoad[ti];
      if (rt === 5 || rt === 6) return null;
      if (!allowMajorArterialCut && rt >= 3) return null;
      if (rt > 0) {
        roadPatches.push({
          x: lx,
          y: ly,
          prevTier: rt,
          prevAxis: st.roadAxisArr[ti] || '',
          prevGrade: st.roadGradeArr[ti] || 0,
          nextTier: 0,
          nextAxis: '',
          nextGrade: 0,
        });
        workingRoad[ti] = 0;
      }
    }
  }

  // Require at least 2 surface road tiles bordering the landmark footprint for transit access
  let perimeterRoadTouches = 0;
  for (let lx = landmarkRect.x; lx < landmarkRect.x + landmarkRect.w; lx++) {
    for (const py of [landmarkRect.y - 1, landmarkRect.y + landmarkRect.h]) {
      if (inBounds(lx, py) && isSurfaceRoadTier(workingRoad[idxOf(lx, py)])) {
        perimeterRoadTouches++;
      }
    }
  }
  for (let ly = landmarkRect.y; ly < landmarkRect.y + landmarkRect.h; ly++) {
    for (const px of [landmarkRect.x - 1, landmarkRect.x + landmarkRect.w]) {
      if (inBounds(px, ly) && isSurfaceRoadTier(workingRoad[idxOf(px, ly)])) {
        perimeterRoadTouches++;
      }
    }
  }
  if (perimeterRoadTouches < 2) return null;

  if (!deps.validateRoadNetworkContinuity(st, workingRoad, outerRect, zoneProtect)) {
    return null;
  }

  let mixedTrackTilesAtNotice = 0;
  for (const tr of st.tracks) {
    if (tr.id === 'track_sc_mixed' && tr.tier === 0 && isTileInRect(tr.x, tr.y, outerRect)) {
      mixedTrackTilesAtNotice++;
    }
  }

  return { roadPatches, mixedTrackTilesAtNotice };
}

export function planAmusementParkRedevelopment(
  st: GameState,
  rng: () => number,
  deps: LandmarkPlannerDeps
): RedevelopmentZone | null {
  if ((st.pois || []).some((p) => p.type === 'amusement_park')) return null;
  if (st.redevelopmentHistory?.some((h) => h.id.includes('_amuse_'))) return null;
  if ((st.dailyRidership || 0) < 100_000) return null;

  let totalRouteKm = 0;
  const activeModes = new Set<string>();
  for (const rt of st.routes || []) {
    if (rt.isBlueprint || rt.paused || rt.cityMandatePaused) continue;
    if (!rt.path || rt.path.length < 2) continue;
    totalRouteKm += (rt.path.length - 1) * KM_PER_TILE;
    activeModes.add(rt.mode);
  }
  const ferryCandidate = st.ferryRoute as
    | (typeof st.ferryRoute & {
        playerOwned?: boolean;
        isOwnedByPlayer?: boolean;
        paused?: boolean;
      })
    | undefined;
  if (
    ferryCandidate &&
    (ferryCandidate.playerOwned || ferryCandidate.isOwnedByPlayer) &&
    !ferryCandidate.paused &&
    ferryCandidate.waterPath?.length >= 2
  ) {
    totalRouteKm += (ferryCandidate.waterPath.length - 1) * KM_PER_TILE;
    activeModes.add('ferry');
  }

  if (totalRouteKm < 80 || activeModes.size < 3) return null;
  if (rng() >= 0.72) return null;

  const sizeOptions: [number, number][] =
    rng() < 0.5 ? [[7, 6], [6, 7], [7, 7]] : [[6, 7], [7, 6], [7, 7]];

  const candidateCenters: { ox: number; oy: number; ow: number; oh: number; nearWater: boolean }[] =
    [];
  for (let attempt = 0; attempt < 90; attempt++) {
    const ow = 12 + Math.floor(rng() * 4); // 12..15
    const oh = 12 + Math.floor(rng() * 4); // 12..15
    const biasWater = attempt < 55;
    const ox = 6 + Math.floor(rng() * (GRID_W - ow - 12));
    const oy = biasWater
      ? Math.max(8, GRID_H - 68) + Math.floor(rng() * Math.max(1, 56 - oh))
      : 8 + Math.floor(rng() * (GRID_H - oh - 16));
    if (ox + ow >= GRID_W - 4 || oy + oh >= GRID_H - 4) continue;

    let waterCount = 0;
    let roadCount = 0;
    let specialOverlap = 0;
    for (let cy = oy; cy < oy + oh; cy++) {
      for (let cx = ox; cx < ox + ow; cx++) {
        const ti = idxOf(cx, cy);
        if (st.zoneArr[ti] === 0) waterCount++;
        if (isSurfaceRoadTier(st.roadTierArr[ti])) roadCount++;
        if (overlapsComplexes(st, cx, cy)) specialOverlap++;
      }
    }
    const area = ow * oh;
    if (waterCount / area >= 0.14 || specialOverlap > 0 || roadCount < 8) continue;

    let nearWater = waterCount > 0 || oy + oh >= GRID_H - 54;
    if (!nearWater) {
      for (let dy = -6; dy <= oh + 6 && !nearWater; dy += 3) {
        for (let dx = -6; dx <= ow + 6; dx += 3) {
          if (inBounds(ox + dx, oy + dy) && st.zoneArr[idxOf(ox + dx, oy + dy)] === 0) {
            nearWater = true;
            break;
          }
        }
      }
    }
    candidateCenters.push({ ox, oy, ow, oh, nearWater });
  }

  candidateCenters.sort((a, b) => Number(b.nearWater) - Number(a.nearWater));

  for (const cand of candidateCenters) {
    const outerRect: TileRect = { x: cand.ox, y: cand.oy, w: cand.ow, h: cand.oh };
    for (const [lw, lh] of sizeOptions) {
      if (lw + 4 > cand.ow || lh + 4 > cand.oh) continue;
      const landmarkRect: TileRect = {
        x: cand.ox + Math.floor((cand.ow - lw) / 2),
        y: cand.oy + Math.floor((cand.oh - lh) / 2),
        w: lw,
        h: lh,
      };
      const built = tryBuildLandmarkParcel(st, deps, outerRect, landmarkRect, false);
      if (!built) continue;

      const phase1Days = 110;
      const phase2Days = 80;
      const announcedDay = st.day;
      const phase1StartDay = announcedDay + 30;
      const phase1EndDay = phase1StartDay + phase1Days;
      const phase2EndDay = phase1EndDay + phase2Days;
      const moveInRampEndDay = phase2EndDay + 90;
      const parkName = cand.nearWater
        ? 'Lakeside Amusement Park'
        : `${st.cityName} Wonderland & Midway`;

      const summaryBullets: string[] = [
        `Ridership Milestone Unlocked (${(st.dailyRidership || 0).toLocaleString()} riders · ${totalRouteKm.toFixed(1)} km · ${activeModes.size} active modes).`,
        `Constructs ${lw}×${lh} ${parkName} inside a ${cand.ow}×${cand.oh} transit-oriented entertainment district (${phase1Days}d earthworks · ${phase2Days}d ride commissioning).`,
        'Preserves surrounding collector/arterial access roads while converting interior parcels into midway grounds.',
      ];
      if (built.mixedTrackTilesAtNotice > 0) {
        summaryBullets.push(
          `${built.mixedTrackTilesAtNotice} mixed-traffic streetcar track tile(s) inside zone — demolish during 30d Notice for 60–75% salvage + 10–15% 180d rebuild discount.`
        );
      }

      return {
        id: `redev_amuse_${st.day}_${st.redevelopmentCount || 0}`,
        kind: 'amusement_park',
        neighborhoodName: parkName,
        x: outerRect.x,
        y: outerRect.y,
        w: outerRect.w,
        h: outerRect.h,
        status: 'notice',
        announcedDay,
        phase1StartDay,
        phase1EndDay,
        phase2EndDay,
        moveInRampEndDay,
        hadMixedTrackAtNotice: built.mixedTrackTilesAtNotice > 0,
        mixedTrackTilesAtNotice: built.mixedTrackTilesAtNotice,
        summaryBullets,
        roadPatches: built.roadPatches,
        landmarkPlan: {
          type: 'amusement_park',
          name: parkName,
          icon: '🎡',
          rect: landmarkRect,
          weight: 94,
          shiftPattern: 'weekend',
          zoneVal: 5,
          densityVal: 0,
        },
      };
    }
  }

  return null;
}

export function planArenaDistrictRedevelopment(
  st: GameState,
  rng: () => number,
  deps: LandmarkPlannerDeps
): RedevelopmentZone | null {
  if ((st.day || 1) < 912) return null; // minimum 2.5 years on the job
  if (st.redevelopmentHistory?.some((h) => h.id.includes('_arena_'))) return null;
  const existingArenas = (st.pois || []).filter((p) => p.type === 'arena');
  if (existingArenas.length >= 3) return null;

  const triggerChance = st.day >= 1200 ? 0.65 : 0.4;
  if (rng() >= triggerChance) return null;

  const usedNames = new Set((st.pois || []).map((p) => p.name));
  const arenaNamePool = [
    'Metro Civic Coliseum',
    `${st.cityName} Pavilion Gardens`,
    'Dominion Concert Bowl',
    'Harbourfront Forum',
    'Centennial Sportsplex',
  ];
  const arenaName =
    arenaNamePool.find((n) => !usedNames.has(n)) || `${st.cityName} Arena District`;
  const dimOptions: [number, number][] =
    rng() < 0.5 ? [[4, 3], [3, 4], [4, 4]] : [[3, 4], [4, 3], [4, 4]];

  for (let attempt = 0; attempt < 75; attempt++) {
    const ow = 10 + Math.floor(rng() * 4); // 10..13
    const oh = 10 + Math.floor(rng() * 4); // 10..13
    const ox = 8 + Math.floor(rng() * (GRID_W - ow - 16));
    const oy = 8 + Math.floor(rng() * (GRID_H - oh - 22));

    const cxMid = ox + ow * 0.5;
    const cyMid = oy + oh * 0.5;
    if (existingArenas.some((a) => Math.hypot(a.x - cxMid, a.y - cyMid) < 28)) continue;

    let waterCount = 0;
    let roadCount = 0;
    let urbanCount = 0;
    let specialOverlap = 0;
    for (let cy = oy; cy < oy + oh; cy++) {
      for (let cx = ox; cx < ox + ow; cx++) {
        const ti = idxOf(cx, cy);
        const z = st.zoneArr[ti];
        if (z === 0) waterCount++;
        if (isSurfaceRoadTier(st.roadTierArr[ti])) roadCount++;
        if (z === 2 || z === 3 || z === 4 || z === 6) urbanCount++;
        if (overlapsComplexes(st, cx, cy)) specialOverlap++;
      }
    }
    const area = ow * oh;
    if (waterCount / area >= 0.1 || specialOverlap > 0) continue;
    if (roadCount < 8 || urbanCount < Math.round(area * 0.3)) continue;

    const outerRect: TileRect = { x: ox, y: oy, w: ow, h: oh };
    for (const [lw, lh] of dimOptions) {
      if (lw + 4 > ow || lh + 4 > oh) continue;
      const landmarkRect: TileRect = {
        x: ox + Math.floor((ow - lw) / 2),
        y: oy + Math.floor((oh - lh) / 2),
        w: lw,
        h: lh,
      };
      const built = tryBuildLandmarkParcel(st, deps, outerRect, landmarkRect, false);
      if (!built) continue;

      const phase1Days = 95;
      const phase2Days = 70;
      const announcedDay = st.day;
      const phase1StartDay = announcedDay + 30;
      const phase1EndDay = phase1StartDay + phase1Days;
      const phase2EndDay = phase1EndDay + phase2Days;
      const moveInRampEndDay = phase2EndDay + 90;

      const summaryBullets: string[] = [
        `Constructs a ${lw}×${lh} sports & live entertainment venue (${arenaName}) inside a ${ow}×${oh} civic parcel (${phase1Days}d closure · ${phase2Days}d fit-out).`,
        'Upsizes adjacent commercial/residential blocks while preserving surrounding transit street continuity.',
      ];
      if (built.mixedTrackTilesAtNotice > 0) {
        summaryBullets.push(
          `${built.mixedTrackTilesAtNotice} mixed-traffic streetcar track tile(s) inside zone — demolish during 30d Notice for 60–75% salvage + 10–15% 180d rebuild discount.`
        );
      }

      return {
        id: `redev_arena_${st.day}_${st.redevelopmentCount || 0}`,
        kind: 'arena_district',
        neighborhoodName: arenaName,
        x: outerRect.x,
        y: outerRect.y,
        w: outerRect.w,
        h: outerRect.h,
        status: 'notice',
        announcedDay,
        phase1StartDay,
        phase1EndDay,
        phase2EndDay,
        moveInRampEndDay,
        hadMixedTrackAtNotice: built.mixedTrackTilesAtNotice > 0,
        mixedTrackTilesAtNotice: built.mixedTrackTilesAtNotice,
        summaryBullets,
        roadPatches: built.roadPatches,
        landmarkPlan: {
          type: 'arena',
          name: arenaName,
          icon: '🏟️',
          rect: landmarkRect,
          weight: 82,
          shiftPattern: 'event',
          zoneVal: 6,
          densityVal: 3,
        },
      };
    }
  }

  return null;
}
