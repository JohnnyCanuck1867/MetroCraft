import { PlatformTier } from '../../../types/game';
import {
  CUTAWAY_CENTER,
  CUTAWAY_DRAFT_COSTS,
  CUTAWAY_GRID,
  CutawayAnchorMatch,
  CutawayCorridor,
  CutawayCorridorValidation,
  CutawayFacility,
  CutawayLayout,
  CutawayMode,
  CutawayPayload,
  CutawayPlatform,
  CutawayPortal,
  CutawayRetailSlot,
  CutawayRoadTile,
  CutawayShaft,
  CutawayState,
  CutawayValidation,
  CutawayWaterCell,
  CutawayWcSlot,
  MAX_CORRIDOR_CHAIN,
  MAX_RETAIL_BAYS,
} from './cutawayTypes';

export function ptKey(x: number, y: number): string {
  return `${x},${y}`;
}

export function inCutawayBounds(x: number, y: number): boolean {
  return x >= 0 && x < CUTAWAY_GRID && y >= 0 && y < CUTAWAY_GRID;
}

export function cutawayTierLabel(t: number): string {
  return t > 0 ? `+${t}` : String(t);
}

export function getPlatformTilesLocal(p: {
  x: number;
  y: number;
  orientation: 'H' | 'V';
}): [number, number][] {
  return p.orientation === 'H'
    ? [
        [p.x, p.y],
        [p.x + 1, p.y],
        [p.x + 2, p.y],
      ]
    : [
        [p.x, p.y],
        [p.x, p.y + 1],
        [p.x, p.y + 2],
      ];
}

export function getPlatformsOn(state: CutawayState, tier: PlatformTier): CutawayPlatform[] {
  return state.platforms.filter((p) => p.tier === tier);
}

export function getCorridorsOn(state: CutawayState, tier: PlatformTier): CutawayCorridor[] {
  return state.corridors.filter((c) => c.tier === tier);
}

export function getShaftOn(state: CutawayState, tier: number): CutawayShaft | null {
  return state.shafts.find((s) => s.tier === tier) || null;
}

export function getWaterInfo(
  payload: CutawayPayload,
  x: number,
  y: number
): CutawayWaterCell | null {
  return payload.surface.water.find((w) => w.x === x && w.y === y) || null;
}

export function getRoadAt(
  payload: CutawayPayload,
  x: number,
  y: number
): CutawayRoadTile | null {
  return payload.surface.roads.find((r) => r.x === x && r.y === y) || null;
}

export function getFacilityAt(
  payload: CutawayPayload,
  x: number,
  y: number
): CutawayFacility | null {
  return (
    payload.surface.facilities.find((f) => f.tiles.some((t) => t[0] === x && t[1] === y)) || null
  );
}

export function getPortalAt(
  payload: CutawayPayload,
  tier: number,
  x: number,
  y: number
): CutawayPortal | null {
  for (const por of payload.portals || []) {
    if (por.fromTier === tier && por.x1 === x && por.y1 === y) return por;
    if (por.toTier === tier && por.x2 === x && por.y2 === y) return por;
    // Also guard the ramp deck footprint across both endpoint tiles on the upper/lower tiers
    if (por.fromTier === tier || por.toTier === tier) {
      if ((por.x1 === x && por.y1 === y) || (por.x2 === x && por.y2 === y)) {
        return por;
      }
    }
  }
  return null;
}

export function getCorridorSeedTiles(
  state: CutawayState,
  tier: PlatformTier,
  excludeId: string | null = null
): [number, number][] {
  const seeds = new Map<string, [number, number]>();
  if (tier === 0 || getShaftOn(state, tier)) {
    seeds.set(ptKey(CUTAWAY_CENTER.x, CUTAWAY_CENTER.y), [CUTAWAY_CENTER.x, CUTAWAY_CENTER.y]);
  }
  for (const p of getPlatformsOn(state, tier)) {
    if (p.id === excludeId) continue;
    for (const t of getPlatformTilesLocal(p)) {
      seeds.set(ptKey(t[0], t[1]), t);
    }
  }
  return Array.from(seeds.values());
}

export function computeCorridorDistances(
  state: CutawayState,
  tier: PlatformTier,
  extraCorridor: CutawayCorridor | null = null
): Map<string, number> {
  const list = getCorridorsOn(state, tier).slice();
  if (extraCorridor && extraCorridor.tier === tier) {
    const idx = list.findIndex((c) => c.id === extraCorridor.id);
    if (idx >= 0) list[idx] = extraCorridor;
    else list.push(extraCorridor);
  }

  const byKey = new Map<string, CutawayCorridor>();
  for (const c of list) {
    byKey.set(ptKey(c.x, c.y), c);
  }

  const distMap = new Map<string, number>();
  const queue: CutawayCorridor[] = [];
  const seeds = getCorridorSeedTiles(state, tier);

  for (const [sx, sy] of seeds) {
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const c = byKey.get(ptKey(sx + dx, sy + dy));
      if (c && !distMap.has(c.id)) {
        distMap.set(c.id, 1);
        queue.push(c);
      }
    }
  }

  while (queue.length > 0) {
    const cur = queue.shift()!;
    const d = distMap.get(cur.id)!;
    if (d >= MAX_CORRIDOR_CHAIN) continue;
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const next = byKey.get(ptKey(cur.x + dx, cur.y + dy));
      if (next && !distMap.has(next.id)) {
        distMap.set(next.id, d + 1);
        queue.push(next);
      }
    }
  }

  return distMap;
}

export function validateCorridor(
  state: CutawayState,
  payload: CutawayPayload,
  c: CutawayCorridor
): CutawayCorridorValidation {
  if (!inCutawayBounds(c.x, c.y)) {
    return { valid: false, reason: 'Outside 7×7 grid', dist: null };
  }
  if (c.x === CUTAWAY_CENTER.x && c.y === CUTAWAY_CENTER.y) {
    return { valid: false, reason: 'Reserved for central core', dist: null };
  }
  if (getPortalAt(payload, c.tier, c.x, c.y)) {
    return { valid: false, reason: 'Blocked by portal / ramp', dist: null };
  }

  for (const p of getPlatformsOn(state, c.tier)) {
    if (getPlatformTilesLocal(p).some((t) => t[0] === c.x && t[1] === c.y)) {
      return { valid: false, reason: 'Cannot overlap platform', dist: null };
    }
  }

  if (isShortEndAdjacentToPlatform(state, c.tier, c.x, c.y)) {
    return { valid: false, reason: 'Track end — place on long side', dist: null };
  }

  for (const o of getCorridorsOn(state, c.tier)) {
    if (o.id !== c.id && o.x === c.x && o.y === c.y) {
      return { valid: false, reason: 'Tile occupied by corridor', dist: null };
    }
  }

  const water = getWaterInfo(payload, c.x, c.y);
  const road = getRoadAt(payload, c.x, c.y);
  const fac = getFacilityAt(payload, c.x, c.y);

  if (c.tier === 1) {
    if (road && road.lanes >= 2) {
      return { valid: false, reason: 'Blocked by 2+ lane road', dist: null };
    }
    if (fac && (fac.kind === 'airport' || fac.kind === 'clearway')) {
      return { valid: false, reason: 'Blocked by airport clearway', dist: null };
    }
  } else if (c.tier === 0) {
    if (water) return { valid: false, reason: 'Surface corridor cannot sit on water', dist: null };
    if (road) return { valid: false, reason: 'Surface corridor cannot sit on road', dist: null };
    if (fac) return { valid: false, reason: `Blocked by ${fac.label || fac.kind}`, dist: null };
  } else if (c.tier === -1) {
    if (water) {
      return { valid: false, reason: 'Shallow (-1) corridor cannot sit on water', dist: null };
    }
  }

  const distMap = computeCorridorDistances(state, c.tier, c);
  const dist = distMap.get(c.id);
  if (dist === undefined) {
    return {
      valid: false,
      reason: `Must chain ≤${MAX_CORRIDOR_CHAIN} tiles from core/shaft/platform`,
      dist: null,
    };
  }

  return { valid: true, reason: '', dist };
}

export function getValidCorridorTiles(state: CutawayState, tier: PlatformTier): [number, number][] {
  const distMap = computeCorridorDistances(state, tier);
  return getCorridorsOn(state, tier)
    .filter((c) => distMap.has(c.id))
    .map((c) => [c.x, c.y]);
}

export function getMaxPlatforms(state: CutawayState, tier: PlatformTier): number {
  if (tier === 0) return 1;
  if (tier === -1) return getShaftOn(state, -1) ? 0 : 1;
  if (tier === 1) {
    return getPlatformsOn(state, 0).length > 0 || getValidCorridorTiles(state, 0).length > 0
      ? 2
      : 1;
  }
  if (tier === -2) {
    if (getShaftOn(state, -2)) return 0;
    if (getPlatformsOn(state, -1).length > 0) return 2;
    if (getShaftOn(state, -1) || getValidCorridorTiles(state, -1).length > 0) return 1;
    return 0;
  }
  if (tier === -3) {
    if (getPlatformsOn(state, -2).length > 0) return 2;
    if (getShaftOn(state, -2) || getValidCorridorTiles(state, -2).length > 0) return 1;
    return 0;
  }
  return 0;
}

export function getAnchorSourceTier(tier: PlatformTier): PlatformTier {
  if (tier === 1 || tier === 0 || tier === -1) return 0;
  if (tier === -2) return -1;
  if (tier === -3) return -2;
  return 0;
}

export function getValidAnchorTiles(state: CutawayState, tier: PlatformTier): [number, number][] {
  const set = new Map<string, [number, number]>();
  const pushTile = (x: number, y: number) => set.set(ptKey(x, y), [x, y]);

  if (tier === 0 || tier === -1) {
    pushTile(CUTAWAY_CENTER.x, CUTAWAY_CENTER.y);
    return Array.from(set.values());
  }
  if (tier === 1) {
    pushTile(CUTAWAY_CENTER.x, CUTAWAY_CENTER.y);
    getPlatformsOn(state, 0).forEach((p) =>
      getPlatformTilesLocal(p).forEach((t) => pushTile(t[0], t[1]))
    );
    getValidCorridorTiles(state, 0).forEach((t) => pushTile(t[0], t[1]));
    return Array.from(set.values());
  }
  if (tier === -2) {
    if (getShaftOn(state, -1)) pushTile(CUTAWAY_CENTER.x, CUTAWAY_CENTER.y);
    getPlatformsOn(state, -1).forEach((p) =>
      getPlatformTilesLocal(p).forEach((t) => pushTile(t[0], t[1]))
    );
    getValidCorridorTiles(state, -1).forEach((t) => pushTile(t[0], t[1]));
    return Array.from(set.values());
  }
  if (tier === -3) {
    if (getShaftOn(state, -2)) pushTile(CUTAWAY_CENTER.x, CUTAWAY_CENTER.y);
    getPlatformsOn(state, -2).forEach((p) =>
      getPlatformTilesLocal(p).forEach((t) => pushTile(t[0], t[1]))
    );
    getValidCorridorTiles(state, -2).forEach((t) => pushTile(t[0], t[1]));
    return Array.from(set.values());
  }
  return [];
}

export function isPlatformAlignedWithTrack(payload: CutawayPayload, p: CutawayPlatform): boolean {
  if (!payload || !Array.isArray(payload.tracks)) return false;
  const tiles = getPlatformTilesLocal(p);
  const tracks = payload.tracks.filter((tr) => tr.tier === p.tier);
  for (const tr of tracks) {
    if (tr.mode && tr.mode !== p.mode) continue;
    let matchCount = 0;
    for (const [tx, ty] of tiles) {
      if (tr.path.some((pt) => pt[0] === tx && pt[1] === ty)) matchCount++;
    }
    if (matchCount >= 2) return true;
  }
  return false;
}

export function validatePlatform(
  state: CutawayState,
  payload: CutawayPayload,
  p: CutawayPlatform
): CutawayValidation {
  const tiles = getPlatformTilesLocal(p);

  for (const [tx, ty] of tiles) {
    if (!inCutawayBounds(tx, ty)) {
      return { valid: false, reason: 'Outside 7×7 grid', anchorMatches: [], aligned: false };
    }
  }

  if ((p.tier === -1 || p.tier === -2) && getShaftOn(state, p.tier)) {
    return {
      valid: false,
      reason: `Tier ${cutawayTierLabel(p.tier)} has 1×1 Elevator`,
      anchorMatches: [],
      aligned: false,
    };
  }

  const maxCap = getMaxPlatforms(state, p.tier);
  const existingCount = getPlatformsOn(state, p.tier).filter((o) => o.id !== p.id).length;
  if (maxCap === 0) {
    return {
      valid: false,
      reason: `Needs platform, elevator, or corridor on ${cutawayTierLabel(getAnchorSourceTier(p.tier))}`,
      anchorMatches: [],
      aligned: false,
    };
  }
  if (existingCount + 1 > maxCap) {
    if (p.tier === 1 && getPlatformsOn(state, 0).length === 0) {
      return {
        valid: false,
        reason: 'Tier +1 max 1 without Surface (0) platform',
        anchorMatches: [],
        aligned: false,
      };
    }
    return {
      valid: false,
      reason: `Tier ${cutawayTierLabel(p.tier)} max ${maxCap} platform${maxCap > 1 ? 's' : ''}`,
      anchorMatches: [],
      aligned: false,
    };
  }

  const anchors = getValidAnchorTiles(state, p.tier);
  const srcTier = getAnchorSourceTier(p.tier);
  const anchorMatches: CutawayAnchorMatch[] = [];
  for (const [tx, ty] of tiles) {
    if (anchors.some((a) => a[0] === tx && a[1] === ty)) {
      anchorMatches.push({
        from: { tier: srcTier, x: tx, y: ty },
        to: { tier: p.tier, x: tx, y: ty },
      });
    }
  }
  if (anchorMatches.length === 0) {
    let msg = 'Must overlap (3,3)';
    if (
      p.tier === 1 &&
      (getPlatformsOn(state, 0).length > 0 || getValidCorridorTiles(state, 0).length > 0)
    ) {
      msg = 'Must overlap (3,3), Tier 0 platform, or corridor';
    } else if (p.tier < -1) {
      msg = `Must overlap Tier ${cutawayTierLabel(srcTier)} anchor`;
    }
    return { valid: false, reason: msg, anchorMatches: [], aligned: false };
  }

  const others = getPlatformsOn(state, p.tier).filter((o) => o.id !== p.id);
  const neighbors = (payload.neighborPlatforms || []).filter((n) => n.tier === p.tier);
  for (const other of [...others, ...neighbors]) {
    const oTiles = 'tiles' in other ? other.tiles : getPlatformTilesLocal(other);
    for (const [ax, ay] of tiles) {
      for (const [bx, by] of oTiles) {
        if (Math.abs(ax - bx) + Math.abs(ay - by) < 2) {
          return {
            valid: false,
            reason: 'Needs 1 clear tile between platforms',
            anchorMatches,
            aligned: false,
          };
        }
      }
    }
  }

  for (const [tx, ty] of tiles) {
    if (getPortalAt(payload, p.tier, tx, ty)) {
      return {
        valid: false,
        reason: 'Blocked by portal / ramp',
        anchorMatches,
        aligned: false,
      };
    }

    const water = getWaterInfo(payload, tx, ty);
    const road = getRoadAt(payload, tx, ty);
    const fac = getFacilityAt(payload, tx, ty);

    if (p.tier === 1) {
      if (road && road.lanes >= 2) {
        return {
          valid: false,
          reason: 'Elevated cannot cross 2+ lane roads',
          anchorMatches,
          aligned: false,
        };
      }
      if (fac && (fac.kind === 'airport' || fac.kind === 'clearway')) {
        return {
          valid: false,
          reason: 'Blocked by airport clearway',
          anchorMatches,
          aligned: false,
        };
      }
    } else if (p.tier === 0) {
      if (water) {
        return {
          valid: false,
          reason: 'Surface cannot overlap water',
          anchorMatches,
          aligned: false,
        };
      }
      if (road) {
        return {
          valid: false,
          reason: 'Surface cannot overlap roads',
          anchorMatches,
          aligned: false,
        };
      }
      if (fac) {
        return {
          valid: false,
          reason: `Blocked by ${fac.label || fac.kind}`,
          anchorMatches,
          aligned: false,
        };
      }
    } else if (p.tier === -1) {
      if (water) {
        return {
          valid: false,
          reason: 'Shallow (-1) cannot overlap water',
          anchorMatches,
          aligned: false,
        };
      }
    }
  }

  return {
    valid: true,
    reason: '',
    anchorMatches,
    aligned: isPlatformAlignedWithTrack(payload, p),
  };
}

export function canAddShaft(
  state: CutawayState,
  payload: CutawayPayload,
  tier: number
): { ok: boolean; reason: string } {
  if (tier !== -1 && tier !== -2) {
    return { ok: false, reason: 'Elevators only on -1 or -2' };
  }
  if (getPortalAt(payload, tier, CUTAWAY_CENTER.x, CUTAWAY_CENTER.y)) {
    return { ok: false, reason: 'Blocked by portal / ramp' };
  }
  if (getPlatformsOn(state, tier as PlatformTier).length > 0) {
    return { ok: false, reason: `Remove Tier ${cutawayTierLabel(tier)} platform first` };
  }
  if (tier === -2) {
    const aboveValid =
      getPlatformsOn(state, -1).some((p) =>
        getPlatformTilesLocal(p).some((t) => t[0] === CUTAWAY_CENTER.x && t[1] === CUTAWAY_CENTER.y)
      ) || Boolean(getShaftOn(state, -1));
    if (!aboveValid) {
      return { ok: false, reason: 'Needs platform or elevator on -1 at (3,3)' };
    }
  }
  return { ok: true, reason: '' };
}

/**
 * Returns true if (x, y) sits directly off either short (track-entry/exit) end of a
 * platform on the given tier, without also flanking the long side of another platform.
 */
export function isShortEndAdjacentToPlatform(
  state: CutawayState,
  tier: PlatformTier,
  x: number,
  y: number
): boolean {
  const plats = getPlatformsOn(state, tier);
  let hitsShortEnd = false;
  let hitsLongSide = false;
  for (const p of plats) {
    if (p.orientation === 'H') {
      if (y === p.y && (x === p.x - 1 || x === p.x + 3)) hitsShortEnd = true;
      if (x >= p.x && x <= p.x + 2 && (y === p.y - 1 || y === p.y + 1)) hitsLongSide = true;
    } else {
      if (x === p.x && (y === p.y - 1 || y === p.y + 3)) hitsShortEnd = true;
      if (y >= p.y && y <= p.y + 2 && (x === p.x - 1 || x === p.x + 1)) hitsLongSide = true;
    }
  }
  return hitsShortEnd && !hitsLongSide;
}

/**
 * Computes missing intervening elevator shaft tiers needed to support building a platform
 * on targetTier (-2 or -3). Returns null if an intervening tier is blocked by a portal/ramp.
 */
export function getMissingSupportShaftTiers(
  state: CutawayState,
  payload: CutawayPayload,
  targetTier: PlatformTier
): (-1 | -2)[] | null {
  if (targetTier !== -2 && targetTier !== -3) return null;
  const needed: (-1 | -2)[] = [];
  const checkTier = (t: -1 | -2): boolean => {
    const hasSupport =
      getPlatformsOn(state, t).length > 0 ||
      Boolean(getShaftOn(state, t)) ||
      getValidCorridorTiles(state, t).length > 0;
    if (hasSupport) return true;
    if (getPortalAt(payload, t, CUTAWAY_CENTER.x, CUTAWAY_CENTER.y)) return false;
    needed.push(t);
    return true;
  };
  if (targetTier === -2) {
    if (!checkTier(-1)) return null;
  } else {
    if (!checkTier(-1)) return null;
    if (!checkTier(-2)) return null;
  }
  return needed.length > 0 ? needed : null;
}

function clampPt(x: number, y: number): { x: number; y: number } {
  return inCutawayBounds(x, y) ? { x, y } : { x: CUTAWAY_CENTER.x, y: CUTAWAY_CENTER.y };
}

export function computeRetailBaySlots(
  state: CutawayState,
  payload: CutawayPayload
): CutawayRetailSlot[] {
  const slots: CutawayRetailSlot[] = [];
  const addSlot = (slot: Omit<CutawayRetailSlot, 'blocked' | 'blockReason'>) => {
    let blocked = false;
    let blockReason = '';
    if (!inCutawayBounds(slot.rawX, slot.rawY)) {
      blocked = true;
      blockReason = 'Outside 7×7 grid';
    } else if (slot.tier === -1 && getWaterInfo(payload, slot.x, slot.y)) {
      blocked = true;
      blockReason = 'Shallow water';
    } else if (getPortalAt(payload, slot.tier, slot.x, slot.y)) {
      blocked = true;
      blockReason = 'Portal / ramp';
    }
    slots.push({ ...slot, blocked, blockReason });
  };

  addSlot({
    slotKey: 'tier0_0',
    tier: 0,
    x: CUTAWAY_CENTER.x,
    y: CUTAWAY_CENTER.y,
    rawX: CUTAWAY_CENTER.x,
    rawY: CUTAWAY_CENTER.y,
    label: 'L0 Headhouse Bay',
    shortLabel: 'L0 Shop',
    isSameLevelTransfer: false,
  });

  const p1List = getPlatformsOn(state, -1);
  if (p1List.length > 0) {
    const p = p1List[0];
    const tiles = getPlatformTilesLocal(p);
    const c = { x: tiles[1][0], y: tiles[1][1] };
    const perpA = p.orientation === 'H' ? { dx: 0, dy: -1 } : { dx: -1, dy: 0 };
    const perpB = p.orientation === 'H' ? { dx: 0, dy: 1 } : { dx: 1, dy: 0 };
    const rawA = { x: c.x + perpA.dx, y: c.y + perpA.dy };
    const rawB = { x: c.x + perpB.dx, y: c.y + perpB.dy };
    const aPt = clampPt(rawA.x, rawA.y);
    const bPt = clampPt(rawB.x, rawB.y);
    addSlot({
      slotKey: 'tier-1_0',
      tier: -1,
      x: aPt.x,
      y: aPt.y,
      rawX: rawA.x,
      rawY: rawA.y,
      label: 'Shallow (-1) Side A',
      shortLabel: 'Side A',
      isSameLevelTransfer: false,
    });
    addSlot({
      slotKey: 'tier-1_1',
      tier: -1,
      x: bPt.x,
      y: bPt.y,
      rawX: rawB.x,
      rawY: rawB.y,
      label: 'Shallow (-1) Side B',
      shortLabel: 'Side B',
      isSameLevelTransfer: false,
    });
  }

  for (const t of [-2, -3] as PlatformTier[]) {
    const pList = getPlatformsOn(state, t);
    if (pList.length === 0) continue;
    const tName = t === -2 ? 'Medium (-2)' : 'Deep (-3)';

    if (pList.length >= 2) {
      const t0 = getPlatformTilesLocal(pList[0]);
      const t1 = getPlatformTilesLocal(pList[1]);
      const c0 = { x: t0[1][0], y: t0[1][1] };
      const c1 = { x: t1[1][0], y: t1[1][1] };
      const rawMid = { x: Math.round((c0.x + c1.x) / 2), y: Math.round((c0.y + c1.y) / 2) };
      const midPt = clampPt(rawMid.x, rawMid.y);

      const vx = c1.x - c0.x;
      const vy = c1.y - c0.y;
      const perp0 =
        Math.abs(vx) >= Math.abs(vy)
          ? { dx: -Math.sign(vx || 1), dy: 0 }
          : { dx: 0, dy: -Math.sign(vy || 1) };
      const perp1 = { dx: -perp0.dx, dy: -perp0.dy };
      const rawOuter0 = { x: c0.x + perp0.dx, y: c0.y + perp0.dy };
      const rawOuter1 = { x: c1.x + perp1.dx, y: c1.y + perp1.dy };
      const outer0 = clampPt(rawOuter0.x, rawOuter0.y);
      const outer1 = clampPt(rawOuter1.x, rawOuter1.y);

      addSlot({
        slotKey: `tier${t}_mid`,
        tier: t,
        x: midPt.x,
        y: midPt.y,
        rawX: rawMid.x,
        rawY: rawMid.y,
        label: `${tName} Centre Transfer Corridor`,
        shortLabel: 'Xfer Shop',
        isSameLevelTransfer: true,
      });
      addSlot({
        slotKey: `tier${t}_outer0`,
        tier: t,
        x: outer0.x,
        y: outer0.y,
        rawX: rawOuter0.x,
        rawY: rawOuter0.y,
        label: `${tName} Outer Edge A`,
        shortLabel: 'Outer A',
        isSameLevelTransfer: false,
      });
      addSlot({
        slotKey: `tier${t}_outer1`,
        tier: t,
        x: outer1.x,
        y: outer1.y,
        rawX: rawOuter1.x,
        rawY: rawOuter1.y,
        label: `${tName} Outer Edge B`,
        shortLabel: 'Outer B',
        isSameLevelTransfer: false,
      });
    } else {
      const p = pList[0];
      const tiles = getPlatformTilesLocal(p);
      const c = { x: tiles[1][0], y: tiles[1][1] };
      const perpA = p.orientation === 'H' ? { dx: 0, dy: -1 } : { dx: -1, dy: 0 };
      const perpB = p.orientation === 'H' ? { dx: 0, dy: 1 } : { dx: 1, dy: 0 };
      const rawA = { x: c.x + perpA.dx, y: c.y + perpA.dy };
      const rawB = { x: c.x + perpB.dx, y: c.y + perpB.dy };
      const ptA = clampPt(rawA.x, rawA.y);
      const ptB = clampPt(rawB.x, rawB.y);

      addSlot({
        slotKey: `tier${t}_0`,
        tier: t,
        x: ptA.x,
        y: ptA.y,
        rawX: rawA.x,
        rawY: rawA.y,
        label: `${tName} Side A`,
        shortLabel: 'Side A',
        isSameLevelTransfer: false,
      });
      addSlot({
        slotKey: `tier${t}_1`,
        tier: t,
        x: ptB.x,
        y: ptB.y,
        rawX: rawB.x,
        rawY: rawB.y,
        label: `${tName} Side B`,
        shortLabel: 'Side B',
        isSameLevelTransfer: false,
      });
    }
  }

  return slots.slice(0, MAX_RETAIL_BAYS);
}

export function computeWcSlots(state: CutawayState, payload?: CutawayPayload): CutawayWcSlot[] {
  const slots: CutawayWcSlot[] = [
    { tier: 0, x: CUTAWAY_CENTER.x, y: CUTAWAY_CENTER.y, label: 'L0 WC' },
  ];
  for (const t of [1, -1, -2, -3] as PlatformTier[]) {
    const pList = getPlatformsOn(state, t);
    if (pList.length === 0) continue;
    const p = pList[0];
    const tiles = getPlatformTilesLocal(p);
    // Keep WC off both Side tracks and Centre island boarding decks by tucking it into a long-side flanking bay
    const perpDirs =
      p.orientation === 'H'
        ? [
            { dx: 0, dy: -1 },
            { dx: 0, dy: 1 },
          ]
        : [
            { dx: -1, dy: 0 },
            { dx: 1, dy: 0 },
          ];
    const candidates: { x: number; y: number }[] = [];
    for (const anchor of [tiles[0], tiles[2], tiles[1]]) {
      for (const d of perpDirs) {
        const cx = anchor[0] + d.dx;
        const cy = anchor[1] + d.dy;
        if (!inCutawayBounds(cx, cy)) continue;
        if (pList.some((pl) => getPlatformTilesLocal(pl).some((pt) => pt[0] === cx && pt[1] === cy))) {
          continue;
        }
        if (isShortEndAdjacentToPlatform(state, t, cx, cy)) continue;
        if (payload && t === -1 && getWaterInfo(payload, cx, cy)) continue;
        if (payload && getPortalAt(payload, t, cx, cy)) continue;
        if (payload && t === 0 && getRoadAt(payload, cx, cy)) continue;
        candidates.push({ x: cx, y: cy });
      }
    }
    if (candidates.length > 0) {
      // Prefer a flanking tile not already taken by a placed retail bay on this tier
      const retailOnTier = state.retailSpaces.filter((r) => r.tier === t);
      const picked =
        candidates.find((c) => !retailOnTier.some((r) => r.x === c.x && r.y === c.y)) ||
        candidates[0];
      slots.push({
        tier: t,
        x: picked.x,
        y: picked.y,
        label: `${cutawayTierLabel(t)} WC`,
      });
    }
  }
  return slots;
}

export function syncBaysToPlatforms(
  state: CutawayState,
  payload: CutawayPayload
): { nextState: CutawayState; removedDrafts: number } {
  const retailSlots = computeRetailBaySlots(state, payload);
  const slotMap = new Map(retailSlots.map((s) => [s.slotKey, s]));
  const wcSlots = computeWcSlots(state, payload);
  const wcMap = new Map(wcSlots.map((s) => [s.tier, s]));
  let removedDrafts = 0;
  let selectedId = state.selectedId;
  let selectedType = state.selectedType;

  const retailSpaces = state.retailSpaces
    .map((r) => {
      const spec = slotMap.get(r.slotKey);
      if (!spec) {
        if (r.built) return r;
        removedDrafts++;
        if (selectedId === r.id) {
          selectedId = null;
          selectedType = null;
        }
        return null;
      }
      return {
        ...r,
        x: spec.x,
        y: spec.y,
        label: spec.label,
        shortLabel: spec.shortLabel,
        isSameLevelTransfer: spec.isSameLevelTransfer,
      };
    })
    .filter((r): r is NonNullable<typeof r> => r !== null);

  const washrooms = state.washrooms
    .map((w) => {
      const spec = wcMap.get(w.tier);
      if (!spec) {
        if (w.built) return w;
        removedDrafts++;
        if (selectedId === w.id) {
          selectedId = null;
          selectedType = null;
        }
        return null;
      }
      return { ...w, x: spec.x, y: spec.y };
    })
    .filter((w): w is NonNullable<typeof w> => w !== null);

  return {
    nextState: { ...state, retailSpaces, washrooms, selectedId, selectedType },
    removedDrafts,
  };
}

export function runDeletionCascade(
  initialState: CutawayState,
  payload: CutawayPayload
): { nextState: CutawayState; removedCount: number } {
  let state: CutawayState = {
    ...initialState,
    platforms: [...initialState.platforms],
    shafts: [...initialState.shafts],
    corridors: [...initialState.corridors],
    washrooms: [...initialState.washrooms],
    retailSpaces: [...initialState.retailSpaces],
  };
  let removedCount = 0;

  for (const t of [1, 0, -1, -2, -3] as PlatformTier[]) {
    let changed = true;
    while (changed) {
      changed = false;
      const distMap = computeCorridorDistances(state, t);
      const nextCorrs: CutawayCorridor[] = [];
      for (const c of getCorridorsOn(state, t)) {
        if (!c.built && !distMap.has(c.id)) {
          removedCount++;
          changed = true;
        } else {
          nextCorrs.push(c);
        }
      }
      state.corridors = state.corridors.filter((c) => c.tier !== t).concat(nextCorrs);
    }
  }

  const keptP1: CutawayPlatform[] = [];
  for (const p of getPlatformsOn(state, 1)) {
    const anchors = getValidAnchorTiles(state, 1);
    const overlaps = getPlatformTilesLocal(p).some((t) =>
      anchors.some((a) => a[0] === t[0] && a[1] === t[1])
    );
    if (p.built || (overlaps && keptP1.length < getMaxPlatforms(state, 1))) keptP1.push(p);
    else removedCount++;
  }
  state.platforms = state.platforms.filter((p) => p.tier !== 1).concat(keptP1);

  for (const t of [-2, -3] as PlatformTier[]) {
    if (t === -2) {
      const s2 = getShaftOn(state, -2);
      if (s2 && !s2.built) {
        const aboveOk =
          getPlatformsOn(state, -1).some((p) =>
            getPlatformTilesLocal(p).some(
              (pt) => pt[0] === CUTAWAY_CENTER.x && pt[1] === CUTAWAY_CENTER.y
            )
          ) || Boolean(getShaftOn(state, -1));
        if (!aboveOk) {
          state.shafts = state.shafts.filter((s) => s.id !== s2.id);
          removedCount++;
        }
      }
    }
    const cap = getMaxPlatforms(state, t);
    const anchors = getValidAnchorTiles(state, t);
    const kept: CutawayPlatform[] = [];
    for (const p of getPlatformsOn(state, t)) {
      const overlaps = getPlatformTilesLocal(p).some((pt) =>
        anchors.some((a) => a[0] === pt[0] && a[1] === pt[1])
      );
      if (p.built || (overlaps && kept.length < cap)) kept.push(p);
      else removedCount++;
    }
    state.platforms = state.platforms.filter((p) => p.tier !== t).concat(kept);

    let changed = true;
    while (changed) {
      changed = false;
      const distMap = computeCorridorDistances(state, t);
      const nextCorrs: CutawayCorridor[] = [];
      for (const c of getCorridorsOn(state, t)) {
        if (!c.built && !distMap.has(c.id)) {
          removedCount++;
          changed = true;
        } else {
          nextCorrs.push(c);
        }
      }
      state.corridors = state.corridors.filter((c) => c.tier !== t).concat(nextCorrs);
    }
  }

  const prevBayCount = state.washrooms.length + state.retailSpaces.length;
  const synced = syncBaysToPlatforms(state, payload);
  state = synced.nextState;
  removedCount += Math.max(0, prevBayCount - (state.washrooms.length + state.retailSpaces.length));

  if (state.selectedId) {
    const stillThere =
      state.platforms.some((p) => p.id === state.selectedId) ||
      state.shafts.some((s) => s.id === state.selectedId) ||
      state.corridors.some((c) => c.id === state.selectedId) ||
      state.washrooms.some((w) => w.id === state.selectedId) ||
      state.retailSpaces.some((r) => r.id === state.selectedId);
    if (!stillThere) {
      state.selectedId = null;
      state.selectedType = null;
    }
  }

  return { nextState: state, removedCount };
}

export function hasBuiltDependentOnTierRemoval(
  state: CutawayState,
  targetTier: PlatformTier,
  itemType: 'platform' | 'shaft',
  itemId: string
): string | null {
  if (itemType === 'platform') {
    const remainingOnTier = getPlatformsOn(state, targetTier).filter((p) => p.id !== itemId);
    if (targetTier !== 0 && remainingOnTier.length === 0) {
      if (state.washrooms.some((w) => w.built && w.tier === targetTier)) {
        return `Built WC on Tier ${cutawayTierLabel(targetTier)} requires a platform`;
      }
      if (state.retailSpaces.some((r) => r.built && r.tier === targetTier)) {
        return `Built Shop bay on Tier ${cutawayTierLabel(targetTier)} requires a platform`;
      }
    }
    if ((targetTier === -2 || targetTier === -3) && remainingOnTier.length === 1) {
      if (
        state.retailSpaces.some(
          (r) => r.built && r.tier === targetTier && r.slotKey === `tier${targetTier}_mid`
        )
      ) {
        return `Built Xfer Shop on Tier ${cutawayTierLabel(targetTier)} needs 2 platforms`;
      }
    }
  }

  const nextTier = targetTier === 0 ? 1 : targetTier < 0 ? targetTier - 1 : null;
  if (nextTier !== null && nextTier >= -3) {
    const nt = nextTier as PlatformTier;
    const builtPlatsBelow = getPlatformsOn(state, nt).filter((p) => p.built);
    const builtShaftBelow = nt === -2 && Boolean(getShaftOn(state, -2)?.built);
    if (builtPlatsBelow.length > 0 || builtShaftBelow) {
      if (
        itemType === 'platform' &&
        getPlatformsOn(state, targetTier).filter((p) => p.id !== itemId).length === 0 &&
        !getShaftOn(state, targetTier) &&
        getCorridorsOn(state, targetTier).length === 0
      ) {
        return `Built item on Tier ${cutawayTierLabel(nt)} depends on this`;
      }
      if (
        itemType === 'shaft' &&
        getPlatformsOn(state, targetTier).length === 0 &&
        getCorridorsOn(state, targetTier).length === 0
      ) {
        return `Built item on Tier ${cutawayTierLabel(nt)} depends on this elevator`;
      }
    }
  }
  return null;
}

export function findBestPlatformPlacement(
  state: CutawayState,
  payload: CutawayPayload,
  tier: PlatformTier,
  mode: CutawayMode,
  layout: CutawayLayout
): CutawayPlatform | null {
  const candidates: { cand: CutawayPlatform; score: number }[] = [];
  const tierTracks = (payload.tracks || []).filter((tr) => tr.tier === tier);
  for (const orientation of ['H', 'V'] as const) {
    for (let x = 0; x < CUTAWAY_GRID; x++) {
      for (let y = 0; y < CUTAWAY_GRID; y++) {
        const cand: CutawayPlatform = {
          id: '__cand',
          tier,
          mode,
          layout,
          x,
          y,
          orientation,
          built: false,
          confirmed: false,
        };
        const res = validatePlatform(state, payload, cand);
        if (!res.valid) continue;
        const tiles = getPlatformTilesLocal(cand);
        const onCenter = tiles.some((t) => t[0] === 3 && t[1] === 3) ? 0 : 1;

        let trackPenalty = 2;
        for (const tr of tierTracks) {
          const matches = tiles.filter((t) => tr.path.some((pt) => pt[0] === t[0] && pt[1] === t[1]));
          if (matches.length >= 2) {
            const modeMatch = !tr.mode || tr.mode === mode;
            const dx = Math.abs(matches[matches.length - 1][0] - matches[0][0]);
            const dy = Math.abs(matches[matches.length - 1][1] - matches[0][1]);
            const orientMatch =
              (orientation === 'H' && dx >= dy) || (orientation === 'V' && dy >= dx);
            const pScore = modeMatch && orientMatch ? 0 : orientMatch ? 1 : 1.5;
            trackPenalty = Math.min(trackPenalty, pScore);
          }
        }

        const dist =
          Math.abs(x + (orientation === 'H' ? 1 : 0) - 3) +
          Math.abs(y + (orientation === 'V' ? 1 : 0) - 3);
        candidates.push({ cand, score: trackPenalty * 12 + onCenter * 3 + dist });
      }
    }
  }
  candidates.sort((a, b) => a.score - b.score);
  return candidates[0]?.cand || null;
}

export function getDraftSummary(
  state: CutawayState,
  payload: CutawayPayload
): { newCount: number; unconfirmedCount: number; invalidCount: number } {
  let newCount = 0;
  let unconfirmedCount = 0;
  let invalidCount = 0;

  for (const p of state.platforms) {
    if (!p.built) {
      newCount++;
      if (!p.confirmed) unconfirmedCount++;
    }
    if (!validatePlatform(state, payload, p).valid) invalidCount++;
  }
  for (const c of state.corridors) {
    if (!c.built) {
      newCount++;
      if (!c.confirmed) unconfirmedCount++;
    }
    if (!validateCorridor(state, payload, c).valid) invalidCount++;
  }
  for (const s of state.shafts) if (!s.built) newCount++;
  for (const w of state.washrooms) if (!w.built) newCount++;
  for (const r of state.retailSpaces) if (!r.built) newCount++;

  return { newCount, unconfirmedCount, invalidCount };
}

export function computeCutawayDraftCost(state: CutawayState): number {
  let draftCost = 0;
  for (const p of state.platforms) {
    if (!p.built) draftCost += CUTAWAY_DRAFT_COSTS.platform[String(p.tier)] || 25000000;
  }
  for (const c of state.corridors) if (!c.built) draftCost += CUTAWAY_DRAFT_COSTS.corridor;
  for (const s of state.shafts) if (!s.built) draftCost += CUTAWAY_DRAFT_COSTS.shaft;
  for (const w of state.washrooms) if (!w.built) draftCost += CUTAWAY_DRAFT_COSTS.washroom;
  for (const r of state.retailSpaces) if (!r.built) draftCost += CUTAWAY_DRAFT_COSTS.retail;
  return draftCost;
}

export function formatDraftCostCompact(amount: number): string {
  if (amount <= 0) return '$0';
  if (amount >= 1000000) {
    const mVal = amount / 1000000;
    return `$${mVal % 1 === 0 ? mVal.toFixed(0) : mVal.toFixed(1)}M`;
  }
  return `$${Math.round(amount / 1000)}k`;
}
