import { PlatformTier } from '../../../types/game';
import {
  CUTAWAY_CENTER,
  CUTAWAY_GRID,
  CutawayAnchorMatch,
  CutawayCorridor,
  CutawayCorridorValidation,
  CutawayFacility,
  CutawayPayload,
  CutawayPlatform,
  CutawayPortal,
  CutawayRoadTile,
  CutawayShaft,
  CutawayState,
  CutawayValidation,
  CutawayWaterCell,
  MAX_CORRIDOR_CHAIN,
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
