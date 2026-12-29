import {
  GameState,
  INFRA_SPECS,
  PlatformTier,
  ROAD_TIERS,
  RetailSpace,
  STATION_TIER_COSTS,
  Station,
  StationPlatform,
  StationWashroom,
  TileCoord,
  UndergroundTier,
  isInfraOperational,
} from '../types/game';
import { idxOf, inBounds } from './cityGenerator';
import { checkAirportClearway } from './city/airportGen';

/**
 * Build the exact 3x1 tile coordinates for a platform anchored at (ax, ay)
 * with orientation ('H' | 'V') and slide (-1, 0, +1).
 * Note: (ax, ay) is ALWAYS included inside the returned 3 tiles.
 */
export function buildPlatformTiles(
  ax: number,
  ay: number,
  orientation: 'H' | 'V',
  slide: -1 | 0 | 1
): TileCoord[] {
  if (orientation === 'H') {
    return [
      { x: ax + slide - 1, y: ay },
      { x: ax + slide, y: ay },
      { x: ax + slide + 1, y: ay },
    ];
  }
  return [
    { x: ax, y: ay + slide - 1 },
    { x: ax, y: ay + slide },
    { x: ax, y: ay + slide + 1 },
  ];
}

/**
 * Valid overlap anchor tiles at tier `tier` based on the tier immediately above:
 * - Tier -1: only the 1x1 surface entrance (sx, sy)
 * - Tier -2: either (sx, sy) if tier -1 is a 1x1 express shaft, or any tile of tier -1's 3x1 platform
 * - Tier -3: either (sx, sy) if tier -2 is a 1x1 express shaft, or any tile of tier -2's 3x1 platform(s)
 */
export function getValidAnchorsForTier(
  sx: number,
  sy: number,
  platforms: StationPlatform[],
  shaftTiers: (-1 | -2)[],
  tier: PlatformTier
): TileCoord[] {
  if (tier === 0 || tier === -1) {
    return [{ x: sx, y: sy }];
  }

  if (tier === 1) {
    const surfacePlats = platforms.filter((p) => p.tier === 0);
    if (surfacePlats.length > 0) {
      const seen = new Set<string>([`${sx},${sy}`]);
      const out: TileCoord[] = [{ x: sx, y: sy }];
      for (const p of surfacePlats) {
        for (const t of p.tiles) {
          const k = `${t.x},${t.y}`;
          if (!seen.has(k)) {
            seen.add(k);
            out.push({ x: t.x, y: t.y });
          }
        }
      }
      return out;
    }
    return [{ x: sx, y: sy }];
  }

  const aboveTier: -1 | -2 = tier === -2 ? -1 : -2;
  const abovePlatforms = platforms.filter((p) => p.tier === aboveTier);
  if (abovePlatforms.length > 0) {
    const seen = new Set<string>();
    const out: TileCoord[] = [];
    for (const p of abovePlatforms) {
      for (const t of p.tiles) {
        const k = `${t.x},${t.y}`;
        if (!seen.has(k)) {
          seen.add(k);
          out.push({ x: t.x, y: t.y });
        }
      }
    }
    return out;
  }

  if (shaftTiers.includes(aboveTier)) {
    return [{ x: sx, y: sy }];
  }

  return [];
}

/**
 * Maximum platforms permitted at `tier`:
 * - Tier 0 / -1: max 1 (must overlap the 1x1 station shell)
 * - Tier +1: max 2 if Surface (0) has a 3x1 platform; max 1 if built directly atop (sx, sy)
 * - Tier -2 / -3: max 2 if the tier above has a full 3x1 platform; max 1 if the tier above is only a 1x1 express shaft
 */
export function getMaxPlatformsForTier(
  platforms: StationPlatform[],
  shaftTiers: (-1 | -2)[],
  tier: PlatformTier
): number {
  if (tier === 0 || tier === -1) return 1;
  if (tier === 1) {
    return platforms.some((p) => p.tier === 0) ? 2 : 1;
  }
  const aboveTier: -1 | -2 = tier === -2 ? -1 : -2;
  const abovePlatforms = platforms.filter((p) => p.tier === aboveTier);
  if (abovePlatforms.length > 0) return 2;
  if (shaftTiers.includes(aboveTier)) return 1;
  return 0;
}

function validateAboveGroundTiles(
  gameState: GameState,
  tier: 0 | 1,
  tiles: TileCoord[]
): string | null {
  for (const t of tiles) {
    const ti = idxOf(t.x, t.y);
    const rt = gameState.roadTierArr[ti];
    const cwCheck = checkAirportClearway(gameState, t.x, t.y, { tier, kind: 'station' });
    if (cwCheck.blocked) {
      return cwCheck.reason || 'Blocked by Airport Runway Clearway';
    }
    if (tier === 0) {
      if (gameState.zoneArr[ti] === 0) {
        return 'Surface (0) platform cannot be placed on water';
      }
      if (rt > 0) {
        return 'Surface (0) platform cannot overlap a road';
      }
      const hitsFacility =
        gameState.depots.some((d) => t.x >= d.x && t.x < d.x + d.w && t.y >= d.y && t.y < d.y + d.h) ||
        (gameState.busTerminals || []).some((bt) => bt.tiles.some((p) => p.x === t.x && p.y === t.y)) ||
        Boolean(gameState.airportComplex?.tiles.some((p) => p.x === t.x && p.y === t.y)) ||
        Boolean(gameState.universityComplex?.tiles.some((p) => p.x === t.x && p.y === t.y)) ||
        Boolean(
          gameState.schools?.some(
            (sc) => t.x >= sc.rect.x && t.x < sc.rect.x + sc.rect.w && t.y >= sc.rect.y && t.y < sc.rect.y + sc.rect.h
          )
        );
      if (hitsFacility) {
        return 'Surface (0) platform blocked by depot, terminal, or civic campus';
      }
    } else if (tier === 1) {
      if (rt > 0 && (ROAD_TIERS[rt]?.widthTiles ?? 1) >= 2) {
        return 'Elevated (+1) platform may cross 1-tile streets, not 2 or 3-tile roads';
      }
      if (gameState.airportComplex?.tiles.some((p) => p.x === t.x && p.y === t.y)) {
        return 'Elevated (+1) platform cannot overlap airport complex';
      }
    }
  }
  return null;
}

function validateShallowWaterTiles(
  gameState: GameState,
  tiles: TileCoord[]
): string | null {
  for (const t of tiles) {
    if (gameState.zoneArr[idxOf(t.x, t.y)] === 0) {
      return 'Shallow (-1) platform cannot be built in water or riverbed — use Mid (-2) or Deep (-3)';
    }
  }
  return null;
}

/**
 * Check bounds, overlap with tier above/below, surface/elevated road rules, shallow water rules, and the 1-tile same-depth buffer
 * against all same-depth platforms (both in this station and neighboring stations).
 */
export function validatePlatformPlacement(
  gameState: GameState,
  currentStationId: string | null,
  sx: number,
  sy: number,
  draftPlatforms: StationPlatform[],
  draftShafts: (-1 | -2)[],
  tier: PlatformTier,
  anchorX: number,
  anchorY: number,
  orientation: 'H' | 'V',
  slide: -1 | 0 | 1
): { valid: boolean; tiles: TileCoord[]; reason?: string } {
  const tiles = buildPlatformTiles(anchorX, anchorY, orientation, slide);

  // 1. Map bounds check
  for (const t of tiles) {
    if (!inBounds(t.x, t.y)) {
      return { valid: false, tiles, reason: 'Platform extends outside map boundary' };
    }
  }

  // 1b. Surface (0) and Elevated (+1) parcel & road rules; Shallow (-1) riverbed/water rule
  if (tier === 0 || tier === 1) {
    const agErr = validateAboveGroundTiles(gameState, tier, tiles);
    if (agErr) return { valid: false, tiles, reason: agErr };
  } else if (tier === -1) {
    const wErr = validateShallowWaterTiles(gameState, tiles);
    if (wErr) return { valid: false, tiles, reason: wErr };
  }

  // 2. Check tier capacity & overlap with anchor tier
  const maxAllowed = getMaxPlatformsForTier(draftPlatforms, draftShafts, tier);
  const existingOnTier = draftPlatforms.filter((p) => p.tier === tier);
  if (maxAllowed === 0) {
    return {
      valid: false,
      tiles,
      reason: `Place a platform or Express Shaft at tier ${tier + 1} first`,
    };
  }
  if (existingOnTier.length >= maxAllowed) {
    return {
      valid: false,
      tiles,
      reason:
        maxAllowed === 1 && tier < -1
          ? `Tier ${tier + 1} is only a 1×1 Express Shaft (max 1 platform below)`
          : `Max ${maxAllowed} platform(s) already built at tier ${tier > 0 ? `+${tier}` : tier}`,
    };
  }

  const validAnchors = getValidAnchorsForTier(sx, sy, draftPlatforms, draftShafts, tier);
  const touchesValidAnchor = tiles.some((t) =>
    validAnchors.some((a) => a.x === t.x && a.y === t.y)
  );
  if (!touchesValidAnchor) {
    return {
      valid: false,
      tiles,
      reason:
        tier === 1
          ? 'Must overlap station shell or Surface (0) platform'
          : tier === 0
          ? 'Must overlap the 1×1 station shell'
          : `Must overlap at least 1 tile of tier ${tier === -1 ? '0' : tier + 1} above`,
    };
  }

  // 3. Structural Integrity: >= 1 tile clearance between platforms at the same depth
  const otherStationsPlatforms: StationPlatform[] = [];
  for (const st of gameState.stations) {
    if (st.id === currentStationId) continue;
    for (const p of st.platforms || []) {
      if (p.tier === tier) otherStationsPlatforms.push(p);
    }
  }
  const sameTierPlatforms = [...existingOnTier, ...otherStationsPlatforms];

  for (const other of sameTierPlatforms) {
    for (const ct of tiles) {
      for (const ot of other.tiles) {
        const manhattan = Math.abs(ct.x - ot.x) + Math.abs(ct.y - ot.y);
        if (manhattan <= 1) {
          return {
            valid: false,
            tiles,
            reason: 'Requires ≥1 tile clearance from same-level platforms',
          };
        }
      }
    }
  }

  return { valid: true, tiles };
}

/**
 * Find a first valid (orientation, slide, anchor) suggestion for a tier if one exists.
 */
export function findSuggestedPlatformPlacement(
  gameState: GameState,
  currentStationId: string | null,
  sx: number,
  sy: number,
  draftPlatforms: StationPlatform[],
  draftShafts: (-1 | -2)[],
  tier: PlatformTier
): { anchorX: number; anchorY: number; orientation: 'H' | 'V'; slide: -1 | 0 | 1 } | null {
  const anchors = getValidAnchorsForTier(sx, sy, draftPlatforms, draftShafts, tier);
  const orientations: ('H' | 'V')[] = ['H', 'V'];
  const slides: (-1 | 0 | 1)[] = [0, 1, -1];
  for (const a of anchors) {
    for (const ori of orientations) {
      for (const sl of slides) {
        const res = validatePlatformPlacement(
          gameState,
          currentStationId,
          sx,
          sy,
          draftPlatforms,
          draftShafts,
          tier,
          a.x,
          a.y,
          ori,
          sl
        );
        if (res.valid) {
          return { anchorX: a.x, anchorY: a.y, orientation: ori, slide: sl };
        }
      }
    }
  }
  return null;
}

export interface StationRetailSlotSpec {
  slotKey: string;
  tier: 0 | -1 | -2 | -3;
  x: number;
  y: number;
  label: string;
  isSameLevelTransfer: boolean;
}

/**
 * Compute up to 9 retail bay slot locations per station:
 * - Surface (0): max 1 at surface headhouse (sx, sy)
 * - Shallow (-1): max 2 flanking either side of -1 platform
 * - Medium (-2): max 3 ([Retail] [Plat] [Retail (Same-Level Transfer)] [Plat] [Retail] when 2 parallel plats)
 * - Deep (-3): max 3 (same 3-slot concourse geometry)
 */
export function computeStationRetailSlotSpecs(
  sx: number,
  sy: number,
  tiers: number[],
  platforms: StationPlatform[]
): StationRetailSlotSpec[] {
  const slots: StationRetailSlotSpec[] = [];
  const clampPt = (x: number, y: number): TileCoord =>
    inBounds(x, y) ? { x, y } : { x: sx, y: sy };

  // 1 at surface (0) on every station entrance shell / hub
  slots.push({
    slotKey: 'tier0_0',
    tier: 0,
    x: sx,
    y: sy,
    label: 'Surface (L0) Headhouse Bay',
    isSameLevelTransfer: false,
  });

  // Up to 2 at Shallow (-1) flanking the -1 platform
  const p1List = platforms.filter((p) => p.tier === -1);
  if (p1List.length > 0) {
    const p = p1List[0];
    const c = p.tiles[1] || { x: p.anchorX, y: p.anchorY };
    const perpA = p.orientation === 'H' ? { dx: 0, dy: -1 } : { dx: -1, dy: 0 };
    const perpB = p.orientation === 'H' ? { dx: 0, dy: 1 } : { dx: 1, dy: 0 };
    const aPt = clampPt(c.x + perpA.dx, c.y + perpA.dy);
    const bPt = clampPt(c.x + perpB.dx, c.y + perpB.dy);
    slots.push(
      {
        slotKey: 'tier-1_0',
        tier: -1,
        x: aPt.x,
        y: aPt.y,
        label: 'Shallow (-1) Side A',
        isSameLevelTransfer: false,
      },
      {
        slotKey: 'tier-1_1',
        tier: -1,
        x: bPt.x,
        y: bPt.y,
        label: 'Shallow (-1) Side B',
        isSameLevelTransfer: false,
      }
    );
  }

  // Up to 3 each at Medium (-2) and Deep (-3)
  for (const t of [-2, -3] as const) {
    const pList = platforms.filter((p) => p.tier === t);
    if (pList.length === 0) continue;

    if (pList.length >= 2) {
      const p0 = pList[0];
      const p1 = pList[1];
      const c0 = p0.tiles[1] || { x: p0.anchorX, y: p0.anchorY };
      const c1 = p1.tiles[1] || { x: p1.anchorX, y: p1.anchorY };

      const midPt = clampPt(Math.round((c0.x + c1.x) / 2), Math.round((c0.y + c1.y) / 2));
      const vx = c1.x - c0.x;
      const vy = c1.y - c0.y;
      const perp0 =
        Math.abs(vx) >= Math.abs(vy)
          ? { dx: -Math.sign(vx || 1), dy: 0 }
          : { dx: 0, dy: -Math.sign(vy || 1) };
      const perp1 = { dx: -perp0.dx, dy: -perp0.dy };
      const outer0 = clampPt(c0.x + perp0.dx, c0.y + perp0.dy);
      const outer1 = clampPt(c1.x + perp1.dx, c1.y + perp1.dy);

      slots.push(
        {
          slotKey: `tier${t}_mid`,
          tier: t,
          x: midPt.x,
          y: midPt.y,
          label: `${t === -2 ? 'Medium (-2)' : 'Deep (-3)'} Centre Transfer Corridor`,
          isSameLevelTransfer: true,
        },
        {
          slotKey: `tier${t}_outer0`,
          tier: t,
          x: outer0.x,
          y: outer0.y,
          label: `${t === -2 ? 'Medium (-2)' : 'Deep (-3)'} Outer Edge A`,
          isSameLevelTransfer: false,
        },
        {
          slotKey: `tier${t}_outer1`,
          tier: t,
          x: outer1.x,
          y: outer1.y,
          label: `${t === -2 ? 'Medium (-2)' : 'Deep (-3)'} Outer Edge B`,
          isSameLevelTransfer: false,
        }
      );
    } else {
      const p = pList[0];
      const c = p.tiles[1] || { x: p.anchorX, y: p.anchorY };
      const perpA = p.orientation === 'H' ? { dx: 0, dy: -1 } : { dx: -1, dy: 0 };
      const perpB = p.orientation === 'H' ? { dx: 0, dy: 1 } : { dx: 1, dy: 0 };
      const along = p.orientation === 'H' ? { dx: 2, dy: 0 } : { dx: 0, dy: 2 };
      const ptA = clampPt(c.x + perpA.dx, c.y + perpA.dy);
      const ptB = clampPt(c.x + perpB.dx, c.y + perpB.dy);
      const ptEnd = clampPt(c.x + along.dx, c.y + along.dy);

      slots.push(
        {
          slotKey: `tier${t}_0`,
          tier: t,
          x: ptA.x,
          y: ptA.y,
          label: `${t === -2 ? 'Medium (-2)' : 'Deep (-3)'} Side A`,
          isSameLevelTransfer: false,
        },
        {
          slotKey: `tier${t}_1`,
          tier: t,
          x: ptB.x,
          y: ptB.y,
          label: `${t === -2 ? 'Medium (-2)' : 'Deep (-3)'} Side B`,
          isSameLevelTransfer: false,
        },
        {
          slotKey: `tier${t}_2`,
          tier: t,
          x: ptEnd.x,
          y: ptEnd.y,
          label: `${t === -2 ? 'Medium (-2)' : 'Deep (-3)'} End Concourse`,
          isSameLevelTransfer: false,
        }
      );
    }
  }

  return slots.slice(0, 9);
}

export function computeStationAmenityDeltaCost(
  existingStation: Station | null,
  draftRetail: RetailSpace[] = [],
  draftWashrooms: StationWashroom[] = []
): number {
  const prevRetailIds = new Set((existingStation?.retailSpaces || []).map((r) => r.id));
  const prevWcIds = new Set((existingStation?.washrooms || []).map((w) => w.id));
  const retailCost = INFRA_SPECS.retail_bay.cost ?? 1.25;
  const wcCost = INFRA_SPECS.public_washroom.cost ?? 0.45;
  let total = 0;
  for (const r of draftRetail) {
    if (!prevRetailIds.has(r.id)) total += retailCost;
  }
  for (const w of draftWashrooms) {
    if (!prevWcIds.has(w.id)) total += wcCost;
  }
  return +total.toFixed(2);
}

/**
 * Calculate incremental cost of upgrading a station box from its previous state
 * (including 60% upgrade price when converting an existing 1x1 Express Shaft into a 3x1 platform).
 */
export function computeStationBoxDeltaCost(
  existingStation: Station | null,
  draftPlatforms: StationPlatform[],
  draftShafts: (-1 | -2)[],
  draftRetail?: RetailSpace[],
  draftWashrooms?: StationWashroom[]
): number {
  const prevPlatforms = existingStation?.platforms || [];
  const prevShafts = new Set(existingStation?.shaftTiers || []);
  const prevPlatIds = new Set(prevPlatforms.map((p) => p.id));

  const hasUndergroundAdditions =
    draftPlatforms.some((p) => p.tier < 0) || draftShafts.length > 0;
  let cost = existingStation ? 0 : hasUndergroundAdditions ? 1.5 : (INFRA_SPECS.station_hub.cost || 2.0);

  for (const tier of [1, 0, -1, -2, -3] as PlatformTier[]) {
    const spec = STATION_TIER_COSTS[tier];
    const prevCount = prevPlatforms.filter((p) => p.tier === tier).length;
    const newPlats = draftPlatforms.filter((p) => p.tier === tier && !prevPlatIds.has(p.id));

    newPlats.forEach((_, idx) => {
      const totalIndex = prevCount + idx;
      if (totalIndex === 0) {
        // First platform on this tier: 60% of 2nd-platform rate if upgrading an existing roughed-in shaft!
        if ((tier === -1 || tier === -2) && prevShafts.has(tier)) {
          cost += spec.upgradeShaftCost;
        } else {
          cost += spec.firstPlatformCost;
        }
      } else {
        cost += spec.secondPlatformCost;
      }
    });
  }

  for (const shTier of draftShafts) {
    if (!prevShafts.has(shTier)) {
      cost += STATION_TIER_COSTS[shTier].shaftCost;
    }
  }

  if (draftRetail || draftWashrooms) {
    cost += computeStationAmenityDeltaCost(
      existingStation,
      draftRetail || [],
      draftWashrooms || []
    );
  }

  return +cost.toFixed(2);
}

/**
 * Helper to look up whether (x, y) is served by any station (1x1 surface/elevated or 3x1 underground platform).
 */
export function getStationsCoveringTile(
  gameState: GameState,
  tx: number,
  ty: number,
  tier?: number,
  onlyOperational = false
): Station[] {
  const matches: Station[] = [];
  for (const st of gameState.stations) {
    if (onlyOperational && !isInfraOperational(st)) continue;
    const platHit = (st.platforms || []).some(
      (p) =>
        (!onlyOperational || isInfraOperational(p)) &&
        (tier === undefined || p.tier === tier) &&
        p.tiles.some((pt) => pt.x === tx && pt.y === ty)
    );
    if (platHit) {
      matches.push(st);
      continue;
    }
    if (tier === undefined || tier >= 0) {
      const agHit =
        st.x === tx &&
        st.y === ty &&
        (st.aboveGroundPlatforms || []).some(
          (ag) => (!onlyOperational || isInfraOperational(ag)) && (tier === undefined || ag.tier === tier)
        );
      if (
        agHit ||
        (st.x === tx &&
          st.y === ty &&
          (tier === undefined ||
            st.isUnion ||
            (st.tiers.includes(tier) &&
              !(st.platforms || []).some((p) => p.tier === tier))))
      ) {
        matches.push(st);
        continue;
      }
    }
  }
  return matches;
}

export function resolveAnchorSlideForTiles(
  validAnchors: TileCoord[],
  tiles: TileCoord[],
  orientation: 'H' | 'V'
): { anchorX: number; anchorY: number; slide: -1 | 0 | 1 } | null {
  if (tiles.length !== 3) return null;
  const center = tiles[1];
  for (const a of validAnchors) {
    const idx = tiles.findIndex((t) => t.x === a.x && t.y === a.y);
    if (idx < 0) continue;
    const sl = orientation === 'H' ? center.x - a.x : center.y - a.y;
    if (sl === -1 || sl === 0 || sl === 1) {
      return { anchorX: a.x, anchorY: a.y, slide: sl };
    }
  }
  return null;
}

export function validatePlatformTilesInPlace(
  gameState: GameState,
  currentStationId: string | null,
  sx: number,
  sy: number,
  draftPlatforms: StationPlatform[],
  draftShafts: (-1 | -2)[],
  tier: PlatformTier,
  tiles: TileCoord[],
  orientation: 'H' | 'V',
  movingPlatId: string | null
): {
  valid: boolean;
  anchorX?: number;
  anchorY?: number;
  slide?: -1 | 0 | 1;
  reason?: string;
} {
  for (const t of tiles) {
    if (!inBounds(t.x, t.y)) {
      return { valid: false, reason: 'Platform extends outside map boundary' };
    }
  }

  if (tier === 0 || tier === 1) {
    const agErr = validateAboveGroundTiles(gameState, tier, tiles);
    if (agErr) return { valid: false, reason: agErr };
  } else if (tier === -1) {
    const wErr = validateShallowWaterTiles(gameState, tiles);
    if (wErr) return { valid: false, reason: wErr };
  }

  const otherDrafts = movingPlatId
    ? draftPlatforms.filter((p) => p.id !== movingPlatId)
    : draftPlatforms;

  const validAnchors = getValidAnchorsForTier(sx, sy, otherDrafts, draftShafts, tier);
  const anchorMatch = resolveAnchorSlideForTiles(validAnchors, tiles, orientation);
  if (!anchorMatch) {
    return {
      valid: false,
      reason:
        tier === 1
          ? 'Must overlap station shell or Surface (0) platform'
          : tier === 0
          ? 'Must overlap the 1×1 station shell'
          : `Must overlap at least 1 tile of tier ${tier === -1 ? '0' : tier + 1} above`,
    };
  }

  const sameTierOtherDrafts = otherDrafts.filter((p) => p.tier === tier);
  const otherStationsSameTier: StationPlatform[] = [];
  for (const st of gameState.stations) {
    if (st.id === currentStationId) continue;
    for (const p of st.platforms || []) {
      if (p.tier === tier) otherStationsSameTier.push(p);
    }
  }

  for (const other of [...sameTierOtherDrafts, ...otherStationsSameTier]) {
    for (const ct of tiles) {
      for (const ot of other.tiles) {
        if (Math.abs(ct.x - ot.x) + Math.abs(ct.y - ot.y) <= 1) {
          return {
            valid: false,
            reason: 'Requires ≥1 tile clearance from same-level platforms',
          };
        }
      }
    }
  }

  if (movingPlatId && (tier === 0 || (tier < 0 && tier > -3))) {
    const childTier: PlatformTier = tier === 0 ? 1 : ((tier - 1) as UndergroundTier);
    const simulatedDrafts = draftPlatforms.map((p) =>
      p.id === movingPlatId
        ? {
            ...p,
            anchorX: anchorMatch.anchorX,
            anchorY: anchorMatch.anchorY,
            orientation,
            slide: anchorMatch.slide,
            tiles,
          }
        : p
    );
    const childAnchors = getValidAnchorsForTier(sx, sy, simulatedDrafts, draftShafts, childTier);
    const children = simulatedDrafts.filter((p) => p.tier === childTier);
    for (const child of children) {
      const stillConnected = child.tiles.some((ct) =>
        childAnchors.some((ca) => ca.x === ct.x && ca.y === ct.y)
      );
      if (!stillConnected) {
        return {
          valid: false,
          reason:
            childTier === 1
              ? 'Would disconnect Elevated (+1) platform above'
              : `Would disconnect deeper platform at tier ${childTier}`,
        };
      }
    }
  }

  return {
    valid: true,
    anchorX: anchorMatch.anchorX,
    anchorY: anchorMatch.anchorY,
    slide: anchorMatch.slide,
  };
}

export function tryNudgePlatform(
  gameState: GameState,
  currentStationId: string | null,
  sx: number,
  sy: number,
  draftPlatforms: StationPlatform[],
  draftShafts: (-1 | -2)[],
  tier: PlatformTier,
  currentTiles: TileCoord[],
  orientation: 'H' | 'V',
  dx: number,
  dy: number,
  movingPlatId: string | null
): {
  valid: boolean;
  tiles: TileCoord[];
  anchorX?: number;
  anchorY?: number;
  slide?: -1 | 0 | 1;
  reason?: string;
} {
  const nextTiles = currentTiles.map((t) => ({ x: t.x + dx, y: t.y + dy }));
  const check = validatePlatformTilesInPlace(
    gameState,
    currentStationId,
    sx,
    sy,
    draftPlatforms,
    draftShafts,
    tier,
    nextTiles,
    orientation,
    movingPlatId
  );
  return { ...check, tiles: nextTiles };
}

export function tryRotatePlatform(
  gameState: GameState,
  currentStationId: string | null,
  sx: number,
  sy: number,
  draftPlatforms: StationPlatform[],
  draftShafts: (-1 | -2)[],
  tier: PlatformTier,
  currentAnchorX: number,
  currentAnchorY: number,
  currentOrientation: 'H' | 'V',
  currentSlide: -1 | 0 | 1,
  currentTiles: TileCoord[],
  movingPlatId: string | null
): {
  valid: boolean;
  orientation: 'H' | 'V';
  tiles?: TileCoord[];
  anchorX?: number;
  anchorY?: number;
  slide?: -1 | 0 | 1;
  reason?: string;
} {
  const nextOri: 'H' | 'V' = currentOrientation === 'H' ? 'V' : 'H';
  const otherDrafts = movingPlatId
    ? draftPlatforms.filter((p) => p.id !== movingPlatId)
    : draftPlatforms;
  const validAnchors = getValidAnchorsForTier(sx, sy, otherDrafts, draftShafts, tier);

  const pivots: TileCoord[] = [];
  const pushPivot = (pt: TileCoord | undefined) => {
    if (!pt) return;
    if (!validAnchors.some((a) => a.x === pt.x && a.y === pt.y)) return;
    if (!pivots.some((p) => p.x === pt.x && p.y === pt.y)) pivots.push(pt);
  };
  pushPivot({ x: currentAnchorX, y: currentAnchorY });
  pushPivot(currentTiles[1]);
  for (const t of currentTiles) pushPivot(t);
  for (const a of validAnchors) pushPivot(a);

  const slideOrder: (-1 | 0 | 1)[] =
    currentSlide === 1 ? [1, 0, -1] : currentSlide === -1 ? [-1, 0, 1] : [0, 1, -1];

  let lastReason = 'No valid rotated placement available';
  for (const pivot of pivots) {
    for (const sl of slideOrder) {
      const candTiles = buildPlatformTiles(pivot.x, pivot.y, nextOri, sl);
      const check = validatePlatformTilesInPlace(
        gameState,
        currentStationId,
        sx,
        sy,
        draftPlatforms,
        draftShafts,
        tier,
        candTiles,
        nextOri,
        movingPlatId
      );
      if (check.valid) {
        return {
          valid: true,
          orientation: nextOri,
          tiles: candTiles,
          anchorX: check.anchorX ?? pivot.x,
          anchorY: check.anchorY ?? pivot.y,
          slide: check.slide ?? sl,
        };
      }
      if (check.reason) lastReason = check.reason;
    }
  }

  return { valid: false, orientation: nextOri, reason: lastReason };
}
