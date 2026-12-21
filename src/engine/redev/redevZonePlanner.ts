import {
  GRID_H,
  GRID_W,
  GameState,
  RedevelopmentRoadPatch,
  RedevelopmentZone,
  isConcessionRoadTier,
  isStreetcarForbiddenRoadTier,
  isSurfaceRoadTier,
} from '../../types/game';
import { findAirportExpansionPlan } from '../city/airportGen';
import { BFS_DIRS, idxOf, inBounds, mulberry32 } from '../city/genHelpers';
import {
  planAmusementParkRedevelopment,
  planArenaDistrictRedevelopment,
} from './redevLandmarkPlanner';
import { isTileInRect } from './redevScoringAndDiscount';

const NEIGHBORHOOD_NAMES = [
  'Weston Commons',
  'Rosedale Terrace',
  'Mimico Village',
  'Leslieville Junction',
  'Kensington Quarter',
  'St. Lawrence North',
  'Mount Pleasant',
  'Liberty Crossing',
  'Danforth Heights',
  'Junction Triangle',
  'Swansea Park',
  'Caledonia South',
  'Gerrard India',
  'Runnymede Gardens',
  'Cabbagetown North',
  'Davenport Ridge',
] as const;

function buildProtectedSetsForZone(st: GameState, rect: { x: number; y: number; w: number; h: number }) {
  const hardProtectedTiles = new Set<number>();
  const streetcarAnchorTiles: number[] = [];
  const busAnchorTiles: number[] = [];
  const rampAnchorTiles: number[] = [];
  const accessAnchorTiles: number[] = [];

  const mark = (x: number, y: number) => {
    if (inBounds(x, y)) hardProtectedTiles.add(idxOf(x, y));
  };

  for (const t of st.beachTiles || []) mark(t.x, t.y);
  for (const t of st.islandTiles || []) mark(t.x, t.y);

  for (const poi of st.pois) {
    if (poi.tiles?.length) {
      for (const t of poi.tiles) {
        mark(t.x, t.y);
        if (isTileInRect(t.x, t.y, rect)) {
          accessAnchorTiles.push(idxOf(t.x, t.y));
        }
      }
    } else if (poi.rect) {
      for (let dy = 0; dy < poi.rect.h; dy++) {
        for (let dx = 0; dx < poi.rect.w; dx++) {
          mark(poi.rect.x + dx, poi.rect.y + dy);
          if (isTileInRect(poi.rect.x + dx, poi.rect.y + dy, rect)) {
            accessAnchorTiles.push(idxOf(poi.rect.x + dx, poi.rect.y + dy));
          }
        }
      }
    } else {
      mark(poi.x, poi.y);
      if (isTileInRect(poi.x, poi.y, rect)) accessAnchorTiles.push(idxOf(poi.x, poi.y));
    }
    if (poi.waterRect) {
      for (let dy = 0; dy < poi.waterRect.h; dy++) {
        for (let dx = 0; dx < poi.waterRect.w; dx++) {
          mark(poi.waterRect.x + dx, poi.waterRect.y + dy);
        }
      }
    }
  }

  for (const sch of st.schools || []) {
    for (let dy = 0; dy < sch.rect.h; dy++) {
      for (let dx = 0; dx < sch.rect.w; dx++) {
        mark(sch.rect.x + dx, sch.rect.y + dy);
        if (isTileInRect(sch.rect.x + dx, sch.rect.y + dy, rect)) {
          accessAnchorTiles.push(idxOf(sch.rect.x + dx, sch.rect.y + dy));
        }
      }
    }
  }

  for (const pk of st.majorParks || []) {
    for (let dy = 0; dy < pk.rect.h; dy++) {
      for (let dx = 0; dx < pk.rect.w; dx++) {
        mark(pk.rect.x + dx, pk.rect.y + dy);
      }
    }
  }

  for (const s of st.stations) {
    mark(s.x, s.y);
    if (isTileInRect(s.x, s.y, rect)) accessAnchorTiles.push(idxOf(s.x, s.y));
    if (s.bikeHubTile) mark(s.bikeHubTile.x, s.bikeHubTile.y);
    for (const p of s.platforms || []) {
      for (const pt of p.tiles) mark(pt.x, pt.y);
    }
  }

  for (const bt of st.busTerminals || []) {
    const allPts = [
      ...bt.tiles,
      ...(bt.stationTiles || []),
      ...(bt.kissAndRideTiles || []),
    ];
    for (const pt of allPts) {
      mark(pt.x, pt.y);
      if (isTileInRect(pt.x, pt.y, rect)) {
        if (bt.mode === 'streetcar') streetcarAnchorTiles.push(idxOf(pt.x, pt.y));
        else busAnchorTiles.push(idxOf(pt.x, pt.y));
      }
    }
    if (bt.entrance) mark(bt.entrance.x, bt.entrance.y);
    if (bt.exit) mark(bt.exit.x, bt.exit.y);
  }

  for (const lp of st.loops || []) {
    const tiles = lp.tiles?.length ? lp.tiles : [{ x: lp.x, y: lp.y }];
    for (const t of tiles) {
      mark(t.x, t.y);
      if ((lp.tier ?? 0) === 0 && isTileInRect(t.x, t.y, rect)) {
        streetcarAnchorTiles.push(idxOf(t.x, t.y));
      }
    }
  }

  for (const dep of st.depots) {
    for (let dy = 0; dy < dep.h; dy++) {
      for (let dx = 0; dx < dep.w; dx++) {
        const px = dep.x + dx;
        const py = dep.y + dy;
        mark(px, py);
        if (isTileInRect(px, py, rect)) {
          if (dep.specId.startsWith('sc_')) streetcarAnchorTiles.push(idxOf(px, py));
          else if (dep.specId.startsWith('bus_')) busAnchorTiles.push(idxOf(px, py));
        }
      }
    }
  }

  for (const kr of st.kissRides || []) {
    mark(kr.x, kr.y);
    if (isTileInRect(kr.x, kr.y, rect)) accessAnchorTiles.push(idxOf(kr.x, kr.y));
  }

  for (const pr of st.parkRides || []) {
    mark(pr.x, pr.y);
    if (isTileInRect(pr.x, pr.y, rect)) accessAnchorTiles.push(idxOf(pr.x, pr.y));
  }

  for (const tr of st.tracks) {
    if (tr.tier === 0) {
      mark(tr.x, tr.y);
      if (tr.id === 'track_sc_mixed' && isTileInRect(tr.x, tr.y, rect)) {
        streetcarAnchorTiles.push(idxOf(tr.x, tr.y));
      }
    }
  }

  for (const br of st.bridges || []) {
    mark(br.x, br.y);
  }

  for (let y = rect.y; y < rect.y + rect.h; y++) {
    for (let x = rect.x; x < rect.x + rect.w; x++) {
      if (!inBounds(x, y)) continue;
      const ti = idxOf(x, y);
      if (st.roadTierArr[ti] === 6) rampAnchorTiles.push(ti);
    }
  }

  return {
    hardProtectedTiles,
    streetcarAnchorTiles,
    busAnchorTiles,
    rampAnchorTiles,
    accessAnchorTiles,
  };
}

function validateRoadNetworkContinuity(
  st: GameState,
  candidateRoadTierArr: number[],
  zone: { x: number; y: number; w: number; h: number },
  anchors: {
    streetcarAnchorTiles: number[];
    busAnchorTiles: number[];
    rampAnchorTiles: number[];
    accessAnchorTiles: number[];
  }
): boolean {
  const minX = Math.max(0, zone.x - 18);
  const maxX = Math.min(GRID_W - 1, zone.x + zone.w + 17);
  const minY = Math.max(0, zone.y - 18);
  const maxY = Math.min(GRID_H - 1, zone.y + zone.h + 17);

  const canReachOutsideWithPredicate = (
    startTiles: number[],
    tierOk: (tier: number) => boolean
  ): boolean => {
    for (const startIdx of startTiles) {
      const sx = startIdx % GRID_W;
      const sy = Math.floor(startIdx / GRID_W);
      const queue: number[] = [];
      const visited = new Set<number>();
      for (const [dx, dy] of [[0, 0], ...BFS_DIRS] as const) {
        const nx = sx + dx;
        const ny = sy + dy;
        if (!inBounds(nx, ny)) continue;
        const ni = idxOf(nx, ny);
        if (tierOk(candidateRoadTierArr[ni])) {
          queue.push(ni);
          visited.add(ni);
        }
      }
      if (queue.length === 0) return false;

      let reachedOutside = false;
      let head = 0;
      while (head < queue.length && head < 2800) {
        const ci = queue[head++];
        const cx = ci % GRID_W;
        const cy = Math.floor(ci / GRID_W);
        if (
          cx <= minX + 2 ||
          cx >= maxX - 2 ||
          cy <= minY + 2 ||
          cy >= maxY - 2 ||
          !isTileInRect(cx, cy, {
            x: zone.x - 6,
            y: zone.y - 6,
            w: zone.w + 12,
            h: zone.h + 12,
          })
        ) {
          reachedOutside = true;
          break;
        }

        for (const [dx, dy] of BFS_DIRS) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (nx < minX || nx > maxX || ny < minY || ny > maxY) continue;
          const ni = idxOf(nx, ny);
          if (visited.has(ni)) continue;
          const nt = candidateRoadTierArr[ni];
          if (nt === 5) {
            const g = st.roadGradeArr[ni];
            if (!((g === 1 && dy === 0) || (g === 2 && dx === 0))) continue;
          } else if (!tierOk(nt)) {
            continue;
          }
          visited.add(ni);
          queue.push(ni);
        }
      }
      if (!reachedOutside) return false;
    }
    return true;
  };

  if (
    anchors.streetcarAnchorTiles.length > 0 &&
    !canReachOutsideWithPredicate(
      anchors.streetcarAnchorTiles,
      (t) => isSurfaceRoadTier(t) && t >= 2 && !isStreetcarForbiddenRoadTier(t)
    )
  ) {
    return false;
  }

  if (
    anchors.busAnchorTiles.length > 0 &&
    !canReachOutsideWithPredicate(
      anchors.busAnchorTiles,
      (t) => isSurfaceRoadTier(t) && t >= 2
    )
  ) {
    return false;
  }

  if (
    anchors.rampAnchorTiles.length > 0 &&
    !canReachOutsideWithPredicate(
      anchors.rampAnchorTiles,
      (t) => t === 3 || t === 4 || t === 6 || t === 8
    )
  ) {
    return false;
  }

  if (
    anchors.accessAnchorTiles.length > 0 &&
    !canReachOutsideWithPredicate(anchors.accessAnchorTiles, (t) => isSurfaceRoadTier(t))
  ) {
    return false;
  }

  return true;
}

export function planRedevelopmentZone(st: GameState): RedevelopmentZone | null {
  const rng = mulberry32(
    (st.seed ^ ((st.day || 1) * 7919) ^ ((st.redevelopmentCount || 0) * 131 + 17)) >>> 0
  );

  const landmarkDeps = {
    buildProtectedSetsForZone,
    validateRoadNetworkContinuity,
  };

  // Late-game milestone Amusement Park Redevelopment (100k+ daily riders, 80+ km routes, 3+ active modes)
  const amusePlan = planAmusementParkRedevelopment(st, rng, landmarkDeps);
  if (amusePlan) return amusePlan;

  // Post-2.5yr Civic Arena District Redevelopment (eligible on all maps once day >= 912)
  const arenaPlan = planArenaDistrictRedevelopment(st, rng, landmarkDeps);
  if (arenaPlan) return arenaPlan;

  // Rare Urban Evolution Airport Expansion event (after at least 1 prior neighbourhood event)
  if (
    st.airportComplex &&
    !st.airportComplex.expanded &&
    (st.redevelopmentCount || 0) >= 1 &&
    (st.airportComplex.runwayRects?.length ?? 1) < 3 &&
    rng() < 0.16
  ) {
    const fullProtect = buildProtectedSetsForZone(st, { x: 0, y: 0, w: GRID_W, h: GRID_H });
    const exp = findAirportExpansionPlan(st, rng, fullProtect.hardProtectedTiles);
    if (exp) {
      const { rect, plan } = exp;
      const workingRoad = st.roadTierArr.slice();
      const roadPatches: RedevelopmentRoadPatch[] = [];
      for (const t of plan.newTiles) {
        const ti = idxOf(t.x, t.y);
        if (workingRoad[ti] > 0) {
          roadPatches.push({
            x: t.x,
            y: t.y,
            prevTier: workingRoad[ti],
            prevAxis: st.roadAxisArr[ti] || '',
            prevGrade: st.roadGradeArr[ti] || 0,
            nextTier: 0,
            nextAxis: '',
            nextGrade: 0,
          });
          workingRoad[ti] = 0;
        }
      }
      const zoneProtect = buildProtectedSetsForZone(st, rect);
      if (validateRoadNetworkContinuity(st, workingRoad, rect, zoneProtect)) {
        const phase1Days = 105;
        const phase2Days = 75;
        const announcedDay = st.day;
        const phase1StartDay = announcedDay + 30;
        const phase1EndDay = phase1StartDay + phase1Days;
        const phase2EndDay = phase1EndDay + phase2Days;
        const moveInRampEndDay = phase2EndDay + 90;
        let mixedTrackTilesAtNotice = 0;
        for (const tr of st.tracks) {
          if (tr.id === 'track_sc_mixed' && tr.tier === 0 && isTileInRect(tr.x, tr.y, rect)) {
            mixedTrackTilesAtNotice++;
          }
        }
        const summaryBullets: string[] = [
          `Expansion: ${rect.w}×${rect.h} airfield footprint (${phase1Days}d earthworks · ${phase2Days}d commissioning)`,
          `Adds a ${plan.newRunwayRect.w}×${plan.newRunwayRect.h} parallel/staggered runway${
            plan.newTerminalRect ? ' and new passenger concourse wing' : ''
          } while keeping Airport Parkway and city arterials open.`,
        ];
        if (mixedTrackTilesAtNotice > 0) {
          summaryBullets.push(
            `${mixedTrackTilesAtNotice} mixed-traffic streetcar track tile(s) inside zone — demolish during 30d Notice for 60–75% salvage + 10–15% 180d rebuild discount.`
          );
        }
        return {
          id: `redev_${st.day}_${st.redevelopmentCount || 0}`,
          kind: 'airport_expansion',
          neighborhoodName: `${st.airportComplex.name} Expansion`,
          x: rect.x,
          y: rect.y,
          w: rect.w,
          h: rect.h,
          status: 'notice',
          announcedDay,
          phase1StartDay,
          phase1EndDay,
          phase2EndDay,
          moveInRampEndDay,
          hadMixedTrackAtNotice: mixedTrackTilesAtNotice > 0,
          mixedTrackTilesAtNotice,
          summaryBullets,
          roadPatches,
          airportExpansion: plan,
        };
      }
    }
  }

  let chosenRect: { x: number; y: number; w: number; h: number } | null = null;
  for (let attempt = 0; attempt < 45; attempt++) {
    const w = 10 + Math.floor(rng() * 16); // 10..25
    const h = 10 + Math.floor(rng() * 16); // 10..25
    const x = 6 + Math.floor(rng() * (GRID_W - w - 12));
    const y = 6 + Math.floor(rng() * (GRID_H - h - 12));

    let waterCount = 0;
    let roadCount = 0;
    let urbanCount = 0;
    let specialOverlap = 0;
    const area = w * h;

    for (let cy = y; cy < y + h; cy++) {
      for (let cx = x; cx < x + w; cx++) {
        const ti = idxOf(cx, cy);
        const z = st.zoneArr[ti];
        if (z === 0) waterCount++;
        if (isSurfaceRoadTier(st.roadTierArr[ti])) roadCount++;
        if (z === 2 || z === 3 || z === 4 || z === 6) urbanCount++;
        if (st.airportComplex) {
          const rws =
            st.airportComplex.runwayRects && st.airportComplex.runwayRects.length > 0
              ? st.airportComplex.runwayRects
              : [st.airportComplex.runwayRect];
          const trs =
            st.airportComplex.terminalRects && st.airportComplex.terminalRects.length > 0
              ? st.airportComplex.terminalRects
              : [st.airportComplex.terminalRect];
          if (rws.some((r) => isTileInRect(cx, cy, r)) || trs.some((r) => isTileInRect(cx, cy, r))) {
            specialOverlap++;
          }
        }
        if (
          st.universityComplex &&
          isTileInRect(cx, cy, st.universityComplex.quadRect)
        ) {
          specialOverlap++;
        }
      }
    }

    if (waterCount / area >= 0.15) continue;
    if (specialOverlap > 4) continue;
    if (roadCount < 10 || urbanCount < Math.round(area * 0.3)) continue;
    chosenRect = { x, y, w, h };
    break;
  }

  if (!chosenRect) {
    chosenRect = {
      x: Math.max(8, Math.min(GRID_W - 26, Math.floor(GRID_W * 0.42))),
      y: Math.max(8, Math.min(GRID_H - 26, Math.floor(GRID_H * 0.45))),
      w: 14,
      h: 14,
    };
  }

  const { x, y, w, h } = chosenRect;
  const totalBuildDays = 150 + Math.round(((w * h - 100) / 525) * 120); // 150..270d
  const phase1Days = Math.round(totalBuildDays * 0.55);
  const phase2Days = totalBuildDays - phase1Days;
  const noticeDays = 30;
  const announcedDay = st.day;
  const phase1StartDay = announcedDay + noticeDays;
  const phase1EndDay = phase1StartDay + phase1Days;
  const phase2EndDay = phase1EndDay + phase2Days;
  const moveInRampEndDay = phase2EndDay + 90;

  let enclosingWardName = '';
  if (st.neighbourhoods?.length && st.neighbourhoodArr?.length) {
    const counts = new Map<number, number>();
    for (let cy = y; cy < y + h; cy++) {
      for (let cx = x; cx < x + w; cx++) {
        if (!inBounds(cx, cy)) continue;
        const wIdx = st.neighbourhoodArr[idxOf(cx, cy)];
        if (wIdx !== undefined && wIdx >= 0 && st.neighbourhoods[wIdx]) {
          counts.set(wIdx, (counts.get(wIdx) || 0) + 1);
        }
      }
    }
    let bestW = -1;
    let bestC = 0;
    for (const [wIdx, cnt] of counts.entries()) {
      if (cnt > bestC) {
        bestC = cnt;
        bestW = wIdx;
      }
    }
    if (bestW >= 0) enclosingWardName = st.neighbourhoods[bestW].name;
  }

  const centerStreet =
    st.vStreetNames?.[Math.floor(x + w / 2)] ||
    st.hStreetNames?.[Math.floor(y + h / 2)] ||
    '';
  const baseHood =
    NEIGHBORHOOD_NAMES[((st.redevelopmentCount || 0) + Math.floor(rng() * NEIGHBORHOOD_NAMES.length)) % NEIGHBORHOOD_NAMES.length];
  const neighborhoodName =
    enclosingWardName || (centerStreet && rng() < 0.4 ? `${centerStreet} Quarter` : baseHood);

  const protectedInfo = buildProtectedSetsForZone(st, chosenRect);
  const workingRoad = st.roadTierArr.slice();
  const patchMap = new Map<number, RedevelopmentRoadPatch>();

  const setPatch = (px: number, py: number, nextTier: number, nextAxis: string, nextGrade = 0) => {
    const ti = idxOf(px, py);
    patchMap.set(ti, {
      x: px,
      y: py,
      prevTier: st.roadTierArr[ti],
      prevAxis: st.roadAxisArr[ti] || '',
      prevGrade: st.roadGradeArr[ti] || 0,
      nextTier,
      nextAxis,
      nextGrade,
    });
    workingRoad[ti] = nextTier;
  };

  let urbanizedConcession = false;
  let walkableDowngradeCount = 0;
  let newStreetTiles = 0;

  // 1) Check Concession Highway Urbanization Exception
  for (let cy = y; cy < y + h; cy++) {
    for (let cx = x; cx < x + w; cx++) {
      const ti = idxOf(cx, cy);
      const rt = workingRoad[ti];
      if (!isConcessionRoadTier(rt)) continue;
      if (st.regionalRowArr[ti] > 0) continue;

      const ax = st.roadAxisArr[ti] || 'H';
      let sideADense = false;
      let sideBDense = false;
      for (let d = 1; d <= 3; d++) {
        const axA = ax === 'V' ? cx - d : cx;
        const ayA = ax === 'V' ? cy : cy - d;
        const axB = ax === 'V' ? cx + d : cx;
        const ayB = ax === 'V' ? cy : cy + d;
        if (inBounds(axA, ayA)) {
          const iA = idxOf(axA, ayA);
          const zA = st.zoneArr[iA];
          if ((zA === 2 || zA === 3 || zA === 6) && (st.densityArr[iA] || 0) >= 2 && st.roadTierArr[iA] === 0) {
            sideADense = true;
          }
        }
        if (inBounds(axB, ayB)) {
          const iB = idxOf(axB, ayB);
          const zB = st.zoneArr[iB];
          if ((zB === 2 || zB === 3 || zB === 6) && (st.densityArr[iB] || 0) >= 2 && st.roadTierArr[iB] === 0) {
            sideBDense = true;
          }
        }
      }

      if (sideADense && sideBDense) {
        const nextTier = rt === 8 ? 4 : 3;
        setPatch(cx, cy, nextTier, ax, st.roadGradeArr[ti] || 0);
        urbanizedConcession = true;
      }
    }
  }

  // 2) Walkable City Downgrades / Street Calming on non-protected internal streets
  const wantsWalkableDowngrades = rng() < 0.65;
  if (wantsWalkableDowngrades) {
    for (let cy = y + 1; cy < y + h - 1; cy++) {
      for (let cx = x + 1; cx < x + w - 1; cx++) {
        const ti = idxOf(cx, cy);
        if (protectedInfo.hardProtectedTiles.has(ti)) continue;
        if (st.regionalRowArr[ti] > 0) continue;
        const rt = workingRoad[ti];
        if (rt === 5 || rt === 6 || isConcessionRoadTier(rt)) continue;

        let candidateNext = rt;
        if (rt === 4 && st.roadAxisArr[ti] !== 'X') {
          candidateNext = 3; // Calm 6-lane arterial -> 4-lane complete street
        } else if (rt === 2 && (cx + cy) % 3 !== 0) {
          candidateNext = 1; // Traffic-calm selected collectors -> local complete street
        }
        if (candidateNext !== rt) {
          setPatch(cx, cy, candidateNext, st.roadAxisArr[ti] || 'H', st.roadGradeArr[ti] || 0);
          walkableDowngradeCount++;
        }
      }
    }
  }

  // Validate continuity via External BFS; if any constraint fails, strip walkable downgrades first, then re-check
  let passesBfs = validateRoadNetworkContinuity(st, workingRoad, chosenRect, protectedInfo);
  if (!passesBfs && walkableDowngradeCount > 0) {
    for (const [ti, p] of Array.from(patchMap.entries())) {
      if (p.prevTier === 2 && p.nextTier === 1) {
        workingRoad[ti] = p.prevTier;
        patchMap.delete(ti);
        walkableDowngradeCount--;
      }
    }
    passesBfs = validateRoadNetworkContinuity(st, workingRoad, chosenRect, protectedInfo);
    if (!passesBfs) {
      for (const [ti, p] of Array.from(patchMap.entries())) {
        if (!isConcessionRoadTier(p.prevTier)) {
          workingRoad[ti] = p.prevTier;
          patchMap.delete(ti);
        }
      }
      walkableDowngradeCount = 0;
    }
  }

  // 3) Guarantee <= 4-tile distance to surface road inside the redevelopment zone
  for (let cy = y + 2; cy < y + h - 2; cy += 3) {
    for (let cx = x + 2; cx < x + w - 2; cx += 3) {
      const ti = idxOf(cx, cy);
      if (
        st.zoneArr[ti] === 0 ||
        st.zoneArr[ti] === 5 ||
        workingRoad[ti] > 0 ||
        protectedInfo.hardProtectedTiles.has(ti) ||
        st.regionalRowArr[ti] > 0
      ) {
        continue;
      }
      let hasNearbySurface = false;
      for (let dy = -4; dy <= 4 && !hasNearbySurface; dy++) {
        for (let dx = -4; dx <= 4; dx++) {
          if (Math.abs(dx) + Math.abs(dy) > 4) continue;
          const nx = cx + dx;
          const ny = cy + dy;
          if (inBounds(nx, ny) && isSurfaceRoadTier(workingRoad[idxOf(nx, ny)])) {
            hasNearbySurface = true;
            break;
          }
        }
      }
      if (!hasNearbySurface) {
        for (let step = 0; step <= 4; step++) {
          const sx = cx + step;
          if (!inBounds(sx, cy)) break;
          const si = idxOf(sx, cy);
          if (
            st.zoneArr[si] === 0 ||
            st.zoneArr[si] === 5 ||
            protectedInfo.hardProtectedTiles.has(si) ||
            st.regionalRowArr[si] > 0
          ) {
            break;
          }
          if (isSurfaceRoadTier(workingRoad[si])) break;
          setPatch(sx, cy, 1, 'H', 0);
          newStreetTiles++;
        }
      }
    }
  }

  // Count existing mixed streetcar tracks in zone
  let mixedTrackTilesAtNotice = 0;
  for (const tr of st.tracks) {
    if (tr.id === 'track_sc_mixed' && tr.tier === 0 && isTileInRect(tr.x, tr.y, chosenRect)) {
      mixedTrackTilesAtNotice++;
    }
  }

  const roadPatches = Array.from(patchMap.values());
  const summaryBullets: string[] = [
    `Zone: ${w}×${h} parcels (${phase1Days}d closure · ${phase2Days}d move-in)`,
  ];
  if (urbanizedConcession) {
    summaryBullets.push(
      'Dense growth on both sides converts the County Road / Highway stretch to a 50–60 km/h urban arterial (unlocks streetcars along that strip).'
    );
  }
  if (walkableDowngradeCount > 0) {
    summaryBullets.push(
      `Walkable-city overhaul calms ${walkableDowngradeCount} street tile(s) while preserving transit category continuity.`
    );
  } else if (newStreetTiles > 0) {
    summaryBullets.push(
      `Adds ${newStreetTiles} local access street tile(s) while keeping highways, ramps, and POIs intact.`
    );
  } else {
    summaryBullets.push('Rehabilitates utilities and streetscape while protecting all transit facilities.');
  }
  if (mixedTrackTilesAtNotice > 0) {
    summaryBullets.push(
      `${mixedTrackTilesAtNotice} mixed-traffic streetcar track tile(s) inside zone — demolish during 30d Notice for 60–75% salvage + 10–15% 180d rebuild discount.`
    );
  }

  return {
    id: `redev_${st.day}_${st.redevelopmentCount || 0}`,
    neighborhoodName,
    x,
    y,
    w,
    h,
    status: 'notice',
    announcedDay,
    phase1StartDay,
    phase1EndDay,
    phase2EndDay,
    moveInRampEndDay,
    urbanizedConcession,
    hadMixedTrackAtNotice: mixedTrackTilesAtNotice > 0,
    mixedTrackTilesAtNotice,
    summaryBullets,
    roadPatches,
  };
}
