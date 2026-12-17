import {
  GameState,
  RedevelopmentZone,
  ReputationModifier,
  TransitRoute,
} from '../../types/game';
import { mulberry32 } from '../city/genHelpers';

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
