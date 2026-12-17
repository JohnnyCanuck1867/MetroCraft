import {
  GRID_H,
  GRID_W,
  GameState,
  RedevelopmentRoadPatch,
  RedevelopmentZone,
  ReputationModifier,
  TILE_SIZE,
  TOTAL_TILES,
  TransitRoute,
  isConcessionRoadTier,
  isDividedTwoTileRoadTier,
  isStreetcarForbiddenRoadTier,
  isSurfaceRoadTier,
} from '../types/game';
import { findAirportExpansionPlan } from './city/airportGen';
import { BFS_DIRS, classifyRegionalCrossings, idxOf, inBounds, mulberry32 } from './city/genHelpers';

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

export function isTileInRect(
  x: number,
  y: number,
  rect: { x: number; y: number; w: number; h: number }
): boolean {
  return x >= rect.x && x < rect.x + rect.w && y >= rect.y && y < rect.y + rect.h;
}

export function isRedevelopmentFeatureEnabled(st: Pick<GameState, 'settings'>): boolean {
  return st.settings?.enableRedevelopments !== false;
}

export function isRouteTouchingZoneAboveDeep(
  route: Pick<TransitRoute, 'path'>,
  zone: Pick<RedevelopmentZone, 'x' | 'y' | 'w' | 'h'>
): boolean {
  if (!route.path || route.path.length === 0) return false;
  for (const pt of route.path) {
    if (isTileInRect(pt.x, pt.y, zone) && (pt.tier ?? 0) >= -1) {
      return true;
    }
  }
  return false;
}

export function isTileInPhase1Rsz(st: Pick<GameState, 'activeRedevelopment'>, x: number, y: number): boolean {
  const z = st.activeRedevelopment;
  return Boolean(z && z.status === 'phase1' && isTileInRect(x, y, z));
}

export function ensureRedevelopmentScheduled(st: GameState): void {
  if (!isRedevelopmentFeatureEnabled(st)) return;
  if (st.activeRedevelopment) return;
  if (typeof st.nextRedevelopmentDay === 'number' && st.nextRedevelopmentDay > 0) return;

  const rng = mulberry32((st.seed ^ ((st.day || 1) * 7919) ^ ((st.redevelopmentCount || 0) * 1013)) >>> 0);
  const count = st.redevelopmentCount || 0;
  const minWait = count === 0 ? 90 : 360;
  const spanWait = count === 0 ? 91 : 181;
  st.nextRedevelopmentDay = (st.day || 1) + minWait + Math.floor(rng() * spanWait);
}

export function getNetTimedReputationDelta(st: GameState): number {
  const mods = st.reputationModifiers;
  if (!mods || mods.length === 0) return 0;
  const active: ReputationModifier[] = [];
  let sum = 0;
  for (const m of mods) {
    const elapsed = Math.max(0, st.day - m.startDay);
    if (elapsed >= m.durationDays || m.durationDays <= 0) continue;
    const weight = 1 - elapsed / m.durationDays;
    sum += m.initialDelta * weight;
    active.push(m);
  }
  st.reputationModifiers = active;
  return sum;
}

export function applyTimedReputationRoll(
  st: GameState,
  zone: RedevelopmentZone,
  rngSeedOffset: number,
  reasonLabel: string
): { delta: number; durationDays: number } | null {
  if (zone.reputationRollApplied) return null;
  zone.reputationRollApplied = true;
  if (!st.reputationModifiers) st.reputationModifiers = [];
  const rng = mulberry32((st.seed ^ (st.day * 3571) ^ rngSeedOffset) >>> 0);
  const sign = rng() < 0.5 ? -1 : 1;
  // +/- 1.5% to +/- 5.0% in 0.1% steps, decaying linearly over 9-12 months (270..365d)
  const magnitude = +(1.5 + Math.floor(rng() * 36) * 0.1).toFixed(1);
  const initialDelta = +(sign * Math.min(5.0, magnitude)).toFixed(1);
  const durationDays = 270 + Math.floor(rng() * 96);

  st.reputationModifiers.push({
    id: `rep_${zone.id}_${st.day}`,
    label: `${zone.neighborhoodName}: ${reasonLabel}`,
    initialDelta,
    startDay: st.day,
    durationDays,
  });

  return { delta: initialDelta, durationDays };
}

export function getActiveRedevelopmentDiscount(
  st: Pick<GameState, 'day' | 'activeRedevelopment' | 'recentTrackDiscount'>,
  x: number,
  y: number
): number {
  const z = st.activeRedevelopment;
  if (
    z &&
    z.discountPct &&
    z.discountPct > 0 &&
    z.discountExpiresDay &&
    st.day < z.discountExpiresDay &&
    isTileInRect(x, y, z)
  ) {
    return z.discountPct / 100;
  }
  const r = st.recentTrackDiscount;
  if (r && r.pct > 0 && st.day < r.expiresDay && isTileInRect(x, y, r)) {
    return r.pct / 100;
  }
  return 0;
}

export function getRedevelopmentTrackCost(
  st: Pick<GameState, 'day' | 'activeRedevelopment' | 'recentTrackDiscount'>,
  x: number,
  y: number,
  baseCost: number
): number {
  const disc = getActiveRedevelopmentDiscount(st, x, y);
  if (disc <= 0) return baseCost;
  return +(baseCost * (1 - disc)).toFixed(3);
}

export function getRedevelopmentDemandMultiplier(
  st: Pick<GameState, 'day' | 'activeRedevelopment' | 'redevelopmentDemandRamps'>,
  x: number,
  y: number
): number {
  const z = st.activeRedevelopment;
  if (z && z.status === 'phase2' && isTileInRect(x, y, z)) {
    return 0.25;
  }
  const ramps = st.redevelopmentDemandRamps;
  if (ramps && ramps.length > 0) {
    for (const r of ramps) {
      if (!isTileInRect(x, y, r)) continue;
      if (st.day >= r.endDay) continue;
      const span = Math.max(1, r.endDay - r.startDay);
      const t = Math.max(0, Math.min(1, (st.day - r.startDay) / span));
      return 0.25 + 0.75 * t;
    }
  }
  return 1.0;
}

export function handleMixedTrackDemolishInRedevelopment(
  st: GameState,
  tx: number,
  ty: number,
  baseTileCost: number
): { refundAmount: number; extraMessage?: string } | null {
  const z = st.activeRedevelopment;
  if (!z || !isTileInRect(tx, ty, z)) return null;

  if (z.status === 'notice') {
    const hash = Math.abs((tx * 73856093) ^ (ty * 19349663) ^ st.seed);
    const salvageRate = 0.6 + (hash % 16) / 100; // 60%..75%
    let extraMessage: string | undefined;

    if (!z.mixedTrackSalvagedEarly) {
      z.mixedTrackSalvagedEarly = true;
      const discPct = 10 + (hash % 6); // 10%..15%
      z.discountPct = discPct;
      z.discountExpiresDay = z.phase1StartDay + 180;
      const roll = applyTimedReputationRoll(
        st,
        z,
        881,
        'Cooperated with early track salvage'
      );
      const repStr = roll
        ? ` Reputation impact: ${roll.delta >= 0 ? '+' : ''}${roll.delta.toFixed(1)}% over ${Math.round(
            roll.durationDays / 30
          )} mos.`
        : '';
      extraMessage = `City salvage bonus active (${Math.round(
        salvageRate * 100
      )}% refund + ${discPct}% track-rebuild discount in ${z.neighborhoodName} for 180d).${repStr}`;
    }

    return {
      refundAmount: +(baseTileCost * salvageRate).toFixed(3),
      extraMessage,
    };
  }

  if (z.status === 'phase1') {
    const totalP1 = Math.max(1, z.phase1EndDay - z.phase1StartDay);
    const progress = (st.day - z.phase1StartDay) / totalP1;
    if (progress < 0.5) {
      let extraMessage: string | undefined;
      if (!z.phase1ExtendedDays) {
        z.phase1ExtendedDays = 30;
        z.phase1EndDay += 30;
        z.phase2EndDay += 30;
        z.moveInRampEndDay += 30;
        const roll = applyTimedReputationRoll(
          st,
          z,
          997,
          'Mid-project streetcar track demolition'
        );
        const repStr = roll
          ? ` (${roll.delta >= 0 ? '+' : ''}${roll.delta.toFixed(1)}% rep over ${Math.round(
              roll.durationDays / 30
            )} mos)`
          : '';
        extraMessage = `Demolished mixed track during Phase 1 first half — city extended Phase 1 by +30 days for full street rebuild.${repStr}`;
      }
      return {
        refundAmount: +(baseTileCost * 0.5).toFixed(3),
        extraMessage,
      };
    }
  }

  return null;
}

export function clearRemainingMixedTracksDuringNotice(st: GameState): {
  removedCount: number;
  refundTotal: number;
  discountPct: number;
  repDelta: number | null;
} {
  const z = st.activeRedevelopment;
  if (!z || (z.status !== 'notice' && z.status !== 'phase1')) {
    return { removedCount: 0, refundTotal: 0, discountPct: 0, repDelta: null };
  }
  if (z.status === 'phase1') {
    const progress =
      (st.day - z.phase1StartDay) / Math.max(1, z.phase1EndDay - z.phase1StartDay);
    if (progress >= 0.5) {
      return { removedCount: 0, refundTotal: 0, discountPct: 0, repDelta: null };
    }
  }

  let removedCount = 0;
  let refundTotal = 0;
  const keptTracks: GameState['tracks'] = [];

  for (const tr of st.tracks) {
    if (tr.id === 'track_sc_mixed' && tr.tier === 0 && isTileInRect(tr.x, tr.y, z)) {
      const isPaid = !tr.isBlueprint && tr.constructionState !== 'draft';
      if (isPaid) {
        const res = handleMixedTrackDemolishInRedevelopment(st, tr.x, tr.y, 0.15);
        refundTotal += res?.refundAmount ?? 0.15 * 0.5;
      }
      removedCount++;
    } else {
      keptTracks.push(tr);
    }
  }

  if (removedCount > 0) {
    st.tracks = keptTracks;
    if (refundTotal > 0) {
      if (st.gameMode === 'budget') st.treasury += refundTotal;
      st.ledgerEntries.unshift({
        day: st.day,
        category: 'infra',
        label: `City Redevelopment Salvage (${z.neighborhoodName}, ${removedCount} tiles)`,
        amount: +refundTotal.toFixed(2),
      });
    }
  }

  const latestRoll =
    st.reputationModifiers && st.reputationModifiers.length > 0
      ? st.reputationModifiers[st.reputationModifiers.length - 1].initialDelta
      : null;

  return {
    removedCount,
    refundTotal: +refundTotal.toFixed(2),
    discountPct: z.discountPct || 0,
    repDelta: latestRoll,
  };
}

function buildProtectedSetsForZone(st: GameState, rect: { x: number; y: number; w: number; h: number }) {
  const hardProtectedTiles = new Set<number>();
  const streetcarAnchorTiles: number[] = [];
  const busAnchorTiles: number[] = [];
  const rampAnchorTiles: number[] = [];
  const accessAnchorTiles: number[] = [];

  const mark = (x: number, y: number) => {
    if (inBounds(x, y)) hardProtectedTiles.add(idxOf(x, y));
  };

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
      // Seed from valid road tiles at or adjacent (<=1 tile) to this anchor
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
        // Reaching >= 8 tiles outside zone confirms outward link to broader city network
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

  // Streetcar anchors & tracks must keep Tier 2/3/4 (<70 km/h, not local tier 1) network continuity
  if (
    anchors.streetcarAnchorTiles.length > 0 &&
    !canReachOutsideWithPredicate(
      anchors.streetcarAnchorTiles,
      (t) => isSurfaceRoadTier(t) && t >= 2 && !isStreetcarForbiddenRoadTier(t)
    )
  ) {
    return false;
  }

  // Bus divisions/terminals must retain Tier >= 2 (collector/arterial/concession) outward reachability
  if (
    anchors.busAnchorTiles.length > 0 &&
    !canReachOutsideWithPredicate(
      anchors.busAnchorTiles,
      (t) => isSurfaceRoadTier(t) && t >= 2
    )
  ) {
    return false;
  }

  // Highway ramps must stay connected to arterial+ (>=3) or highway (5)
  if (
    anchors.rampAnchorTiles.length > 0 &&
    !canReachOutsideWithPredicate(
      anchors.rampAnchorTiles,
      (t) => t === 3 || t === 4 || t === 6 || t === 8
    )
  ) {
    return false;
  }

  // POIs / stations / K&R / P&R must keep surface road access out to city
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

  const centerStreet =
    st.vStreetNames?.[Math.floor(x + w / 2)] ||
    st.hStreetNames?.[Math.floor(y + h / 2)] ||
    '';
  const baseHood =
    NEIGHBORHOOD_NAMES[((st.redevelopmentCount || 0) + Math.floor(rng() * NEIGHBORHOOD_NAMES.length)) % NEIGHBORHOOD_NAMES.length];
  const neighborhoodName = centerStreet && rng() < 0.4 ? `${centerStreet} Quarter` : baseHood;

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
          // Tentatively apply to workingRoad; BFS check later will rollback invalid patches
          setPatch(cx, cy, candidateNext, st.roadAxisArr[ti] || 'H', st.roadGradeArr[ti] || 0);
          walkableDowngradeCount++;
        }
      }
    }
  }

  // Validate continuity via External BFS; if any constraint fails, strip walkable downgrades first, then re-check
  let passesBfs = validateRoadNetworkContinuity(st, workingRoad, chosenRect, protectedInfo);
  if (!passesBfs && walkableDowngradeCount > 0) {
    // Roll back Tier 2->1 local calming patches that might choke streetcars/buses, keeping urbanization
    for (const [ti, p] of Array.from(patchMap.entries())) {
      if (p.prevTier === 2 && p.nextTier === 1) {
        workingRoad[ti] = p.prevTier;
        patchMap.delete(ti);
        walkableDowngradeCount--;
      }
    }
    passesBfs = validateRoadNetworkContinuity(st, workingRoad, chosenRect, protectedInfo);
    if (!passesBfs) {
      // Roll back remaining walkable downgrades if an anchor still failed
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

export function tickDailyRedevelopments(st: GameState): string[] {
  const messages: string[] = [];

  // Prune expired post-completion move-in demand ramps
  if (st.redevelopmentDemandRamps && st.redevelopmentDemandRamps.length > 0) {
    st.redevelopmentDemandRamps = st.redevelopmentDemandRamps.filter((r) => st.day < r.endDay);
  }
  if (st.recentTrackDiscount && st.day >= st.recentTrackDiscount.expiresDay) {
    st.recentTrackDiscount = null;
  }

  ensureRedevelopmentScheduled(st);

  // Trigger a new Notice if due and enabled
  if (!st.activeRedevelopment && isRedevelopmentFeatureEnabled(st)) {
    if (st.nextRedevelopmentDay && st.day >= st.nextRedevelopmentDay) {
      const planned = planRedevelopmentZone(st);
      if (planned) {
        st.activeRedevelopment = planned;
        messages.push(
          `${
            planned.kind === 'airport_expansion' ? 'Airport Authority Notice' : 'City Planning Notice'
          }: ${planned.neighborhoodName} (${planned.w}×${planned.h}) begins Phase 1 construction in 30 days.`
        );
      }
    }
  }

  const z = st.activeRedevelopment;
  if (!z) return messages;

  // Notice -> Phase 1
  if (z.status === 'notice' && st.day >= z.phase1StartDay) {
    z.status = 'phase1';

    let pausedCount = 0;
    for (const rt of st.routes) {
      if (rt.isBlueprint) continue;
      if (isRouteTouchingZoneAboveDeep(rt, z)) {
        rt.paused = true;
        rt.cityMandatePaused = true;
        rt.cityMandateReason = `Service suspended by City of ${st.cityName} mandate during construction.`;
        rt.fleetAllocations = [];
        pausedCount++;
      }
    }

    // Check if mixed track remained untouched -> city builds around those tiles; roll rep modifier once if not rolled
    const remainingMixed = st.tracks.filter(
      (tr) => tr.id === 'track_sc_mixed' && tr.tier === 0 && isTileInRect(tr.x, tr.y, z)
    ).length;
    if (remainingMixed > 0 && !z.reputationRollApplied) {
      const roll = applyTimedReputationRoll(
        st,
        z,
        547,
        'Stood ground on mixed-traffic streetcar corridor'
      );
      if (roll) {
        messages.push(
          `City works around ${remainingMixed} existing mixed track tile(s) in ${z.neighborhoodName} (${
            roll.delta >= 0 ? '+' : ''
          }${roll.delta.toFixed(1)}% reputation over ${Math.round(roll.durationDays / 30)} mos).`
        );
      }
    }

    messages.push(
      `Phase 1 started in ${z.neighborhoodName}: ${
        pausedCount > 0
          ? `${pausedCount} surface/shallow route(s) suspended by City of ${st.cityName} mandate`
          : 'roads closed to surface transit'
      }. Deep (-2/-3) tunnels operate at 28 km/h RSZ.`
    );
    return messages;
  }

  // Phase 1 -> Phase 2 (Roads Reopen!)
  if (z.status === 'phase1' && st.day >= z.phase1EndDay) {
    z.status = 'phase2';

    const survivingMixed = new Set<number>();
    for (const tr of st.tracks) {
      if (tr.id === 'track_sc_mixed' && tr.tier === 0 && isTileInRect(tr.x, tr.y, z)) {
        survivingMixed.add(idxOf(tr.x, tr.y));
      }
    }

    let appliedPatches = 0;
    for (const p of z.roadPatches) {
      const ti = idxOf(p.x, p.y);
      // Skip street tiles still carrying un-demolished mixed streetcar tracks unless Concession urbanization intentionally unlocked them
      if (survivingMixed.has(ti) && !isConcessionRoadTier(p.prevTier)) {
        continue;
      }
      if (st.roadTierArr[ti] === 5 || st.roadTierArr[ti] === 6) continue;
      st.roadTierArr[ti] = p.nextTier;
      st.roadAxisArr[ti] = p.nextAxis;
      st.roadGradeArr[ti] = p.nextGrade;
      appliedPatches++;
    }

    // Densify urbanized parcels lightly as part of Phase 2 move-in readiness
    if (z.kind !== 'airport_expansion') {
      for (let cy = z.y; cy < z.y + z.h; cy++) {
        for (let cx = z.x; cx < z.x + z.w; cx++) {
          if (!inBounds(cx, cy)) continue;
          const ti = idxOf(cx, cy);
          if (st.roadTierArr[ti] === 0 && (st.zoneArr[ti] === 2 || st.zoneArr[ti] === 3)) {
            st.densityArr[ti] = Math.min(3, Math.max(st.densityArr[ti], 2));
          }
        }
      }
    }

    st.regionalCrossings = classifyRegionalCrossings({
      zoneArr: st.zoneArr,
      densityArr: st.densityArr,
      roadTierArr: st.roadTierArr,
      regionalRowArr: st.regionalRowArr,
    });

    messages.push(
      `Roads reopened in ${z.neighborhoodName} (${appliedPatches} parcel updates) — Phase 2 move-in active. Suspended routes may now be verified & reopened.`
    );
    return messages;
  }

  // Phase 2 -> Complete (Begin 90-day 25% -> 100% ramp)
  if (z.status === 'phase2' && st.day >= z.phase2EndDay) {
    if (!st.redevelopmentHistory) st.redevelopmentHistory = [];
    st.redevelopmentHistory.unshift({
      id: z.id,
      neighborhoodName: z.neighborhoodName,
      completedDay: st.day,
    });
    st.redevelopmentHistory = st.redevelopmentHistory.slice(0, 12);

    if (!st.redevelopmentDemandRamps) st.redevelopmentDemandRamps = [];
    st.redevelopmentDemandRamps.push({
      x: z.x,
      y: z.y,
      w: z.w,
      h: z.h,
      startDay: z.phase2EndDay,
      endDay: z.moveInRampEndDay,
    });

    if (z.discountPct && z.discountExpiresDay && st.day < z.discountExpiresDay) {
      st.recentTrackDiscount = {
        x: z.x,
        y: z.y,
        w: z.w,
        h: z.h,
        pct: z.discountPct,
        expiresDay: z.discountExpiresDay,
      };
    }

    if (z.kind === 'airport_expansion' && z.airportExpansion && st.airportComplex) {
      const exp = z.airportExpansion;
      const existingTileSet = new Set(st.airportComplex.tiles.map((t) => idxOf(t.x, t.y)));
      for (const t of exp.newTiles) {
        const ti = idxOf(t.x, t.y);
        st.zoneArr[ti] = 6;
        st.densityArr[ti] = 3;
        if (st.roadTierArr[ti] < 5) {
          st.roadTierArr[ti] = 0;
          st.roadAxisArr[ti] = '';
          st.roadGradeArr[ti] = 0;
        }
        if (!existingTileSet.has(ti)) {
          existingTileSet.add(ti);
          st.airportComplex.tiles.push({ x: t.x, y: t.y });
        }
      }
      st.airportComplex.runwayRects = [
        ...(st.airportComplex.runwayRects ?? [st.airportComplex.runwayRect]),
        exp.newRunwayRect,
      ];
      if (exp.newTerminalRect) {
        st.airportComplex.terminalRects = [
          ...(st.airportComplex.terminalRects ?? [st.airportComplex.terminalRect]),
          exp.newTerminalRect,
        ];
      }
      if (exp.newAnchor) {
        const anchors = st.airportComplex.passengerAnchors ?? [];
        anchors.push(exp.newAnchor);
        st.airportComplex.passengerAnchors = anchors;
        st.pois.push({
          x: exp.newAnchor.x,
          y: exp.newAnchor.y,
          type: 'airport',
          name: `Concourse ${String.fromCharCode(64 + anchors.length)}`,
          icon: '✈️',
          weight: 86,
          shiftPattern: 'airport',
        });
      }
      st.airportComplex.expanded = true;
      st.regionalCrossings = classifyRegionalCrossings({
        zoneArr: st.zoneArr,
        densityArr: st.densityArr,
        roadTierArr: st.roadTierArr,
        regionalRowArr: st.regionalRowArr,
      });
    }

    st.redevelopmentCount = (st.redevelopmentCount || 0) + 1;
    st.activeRedevelopment = null;

    const rng = mulberry32((st.seed ^ (st.day * 2113) ^ st.redevelopmentCount) >>> 0);
    st.nextRedevelopmentDay = st.day + 360 + Math.floor(rng() * 181); // 360..540 days

    messages.push(
      z.kind === 'airport_expansion'
        ? `${z.neighborhoodName} completed! New runway and passenger facilities are now operational.`
        : `${z.neighborhoodName} redevelopment completed! Passenger traffic ramps to full baseline over the next 90 days.`
    );
  }

  return messages;
}

export function renderRedevelopmentOverlay(
  ctx: CanvasRenderingContext2D,
  gameState: GameState,
  zoom: number
): void {
  const z = gameState.activeRedevelopment;
  if (!z) return;

  const px = z.x * TILE_SIZE;
  const py = z.y * TILE_SIZE;
  const pw = z.w * TILE_SIZE;
  const ph = z.h * TILE_SIZE;

  ctx.save();

  if (z.status === 'notice') {
    // Proposed street outlines in glowy white
    for (const p of z.roadPatches) {
      if (p.nextTier > 0) {
        const tx = p.x * TILE_SIZE;
        const ty = p.y * TILE_SIZE;
        ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
        ctx.fillRect(tx + 2, ty + 2, TILE_SIZE - 4, TILE_SIZE - 4);
        ctx.strokeStyle = 'rgba(248, 250, 252, 0.85)';
        ctx.lineWidth = Math.max(1.2, 2.2 / zoom);
        ctx.strokeRect(tx + 3, ty + 3, TILE_SIZE - 6, TILE_SIZE - 6);
      }
    }

    ctx.fillStyle = 'rgba(249, 115, 22, 0.08)';
    ctx.fillRect(px, py, pw, ph);

    ctx.strokeStyle = '#fb923c';
    ctx.lineWidth = Math.max(2, 3.2 / zoom);
    ctx.setLineDash([10 / zoom, 6 / zoom]);
    ctx.strokeRect(px, py, pw, ph);
    ctx.setLineDash([]);
  } else if (z.status === 'phase1') {
    ctx.fillStyle = 'rgba(249, 115, 22, 0.26)';
    ctx.fillRect(px, py, pw, ph);
    ctx.strokeStyle = '#f97316';
    ctx.lineWidth = Math.max(2.2, 3.6 / zoom);
    ctx.strokeRect(px, py, pw, ph);
  } else if (z.status === 'phase2') {
    ctx.fillStyle = 'rgba(16, 185, 129, 0.10)';
    ctx.fillRect(px, py, pw, ph);
    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = Math.max(1.8, 2.8 / zoom);
    ctx.setLineDash([8 / zoom, 5 / zoom]);
    ctx.strokeRect(px, py, pw, ph);
    ctx.setLineDash([]);
  }

  if (zoom >= 0.28) {
    const label =
      z.status === 'notice'
        ? `CITY NOTICE · ${z.neighborhoodName.toUpperCase()} (${Math.max(0, z.phase1StartDay - gameState.day)}d)`
        : z.status === 'phase1'
        ? `PHASE 1 CLOSURE · ${z.neighborhoodName.toUpperCase()} (${Math.max(0, z.phase1EndDay - gameState.day)}d)`
        : `PHASE 2 MOVE-IN · ${z.neighborhoodName.toUpperCase()} (${Math.max(0, z.phase2EndDay - gameState.day)}d)`;
    const fontSize = Math.max(10, Math.round(11 / Math.max(0.45, zoom)));
    ctx.font = `800 ${fontSize}px Inter, system-ui, sans-serif`;
    const metrics = ctx.measureText(label);
    const padX = Math.max(6, 8 / zoom);
    const boxW = metrics.width + padX * 2;
    const boxH = fontSize + 8 / Math.max(0.5, zoom);
    ctx.fillStyle = 'rgba(2, 6, 23, 0.88)';
    ctx.fillRect(px, py - boxH - 2, boxW, boxH);
    ctx.strokeStyle = z.status === 'phase2' ? '#34d399' : '#f97316';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(px, py - boxH - 2, boxW, boxH);
    ctx.fillStyle = z.status === 'phase2' ? '#6ee7b7' : '#fdba74';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, px + padX, py - boxH / 2 - 2);
  }

  ctx.restore();
}
