'use strict';

// =========================================================================
// 5. CORRIDOR CONNECTIVITY & STACKING RULES ENGINE
// =========================================================================
function getCorridorSeedTiles(tier, excludeId = null) {
  const seeds = new Map();
  if (tier === 0 || getShaftOn(tier)) {
    seeds.set(key(CENTER.x, CENTER.y), [CENTER.x, CENTER.y]);
  }
  for (const p of getPlatformsOn(tier)) {
    if (p.id === excludeId) continue;
    for (const t of getPlatformTiles(p)) {
      seeds.set(key(t[0], t[1]), t);
    }
  }
  return Array.from(seeds.values());
}

/**
 * BFS distance of each corridor on `tier` from the nearest core/shaft/platform tile.
 * Only corridors with distance 1..MAX_CORRIDOR_CHAIN are valid connected anchors.
 */
function computeCorridorDistances(tier, extraCorridor = null) {
  const list = getCorridorsOn(tier).slice();
  if (extraCorridor && extraCorridor.tier === tier) {
    const idx = list.findIndex(c => c.id === extraCorridor.id);
    if (idx >= 0) list[idx] = extraCorridor;
    else list.push(extraCorridor);
  }

  const byKey = new Map();
  for (const c of list) {
    byKey.set(key(c.x, c.y), c);
  }

  const distMap = new Map(); // corridor id -> distance
  const queue = [];
  const seeds = getCorridorSeedTiles(tier);

  for (const [sx, sy] of seeds) {
    for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const nx = sx + dx, ny = sy + dy;
      const c = byKey.get(key(nx, ny));
      if (c && !distMap.has(c.id)) {
        distMap.set(c.id, 1);
        queue.push(c);
      }
    }
  }

  while (queue.length > 0) {
    const cur = queue.shift();
    const d = distMap.get(cur.id);
    if (d >= MAX_CORRIDOR_CHAIN) continue;
    for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const nx = cur.x + dx, ny = cur.y + dy;
      const next = byKey.get(key(nx, ny));
      if (next && !distMap.has(next.id)) {
        distMap.set(next.id, d + 1);
        queue.push(next);
      }
    }
  }

  return distMap;
}

function validateCorridor(c) {
  if (!inBounds(c.x, c.y)) return { valid: false, reason: 'Outside 7×7 grid', dist: null };
  if (c.x === CENTER.x && c.y === CENTER.y) {
    return { valid: false, reason: 'Reserved for central core', dist: null };
  }

  for (const p of getPlatformsOn(c.tier)) {
    if (getPlatformTiles(p).some(t => t[0] === c.x && t[1] === c.y)) {
      return { valid: false, reason: 'Cannot overlap platform', dist: null };
    }
  }

  for (const o of getCorridorsOn(c.tier)) {
    if (o.id !== c.id && o.x === c.x && o.y === c.y) {
      return { valid: false, reason: 'Tile occupied by corridor', dist: null };
    }
  }

  const water = getWaterInfo(c.x, c.y);
  const road = getRoadAt(c.x, c.y);
  const fac = getFacilityAt(c.x, c.y);

  if (c.tier === 1) {
    if (road && road.lanes >= 2) return { valid: false, reason: 'Blocked by 2+ lane road', dist: null };
    if (fac && (fac.kind === 'airport' || fac.kind === 'clearway')) {
      return { valid: false, reason: 'Blocked by airport clearway', dist: null };
    }
  } else if (c.tier === 0) {
    if (water) return { valid: false, reason: 'Surface corridor cannot sit on water', dist: null };
    if (road) return { valid: false, reason: 'Surface corridor cannot sit on road', dist: null };
    if (fac) return { valid: false, reason: `Blocked by ${fac.label || fac.kind}`, dist: null };
  } else if (c.tier === -1) {
    if (water) return { valid: false, reason: 'Shallow (-1) corridor cannot sit on water', dist: null };
  }
  // Mid (-2) and Deep (-3) are permitted under water.

  const distMap = computeCorridorDistances(c.tier, c);
  const dist = distMap.get(c.id);
  if (dist === undefined) {
    return { valid: false, reason: `Must chain ≤${MAX_CORRIDOR_CHAIN} tiles from core/shaft/platform`, dist: null };
  }

  return { valid: true, reason: '', dist };
}

function getValidCorridorTiles(tier) {
  const distMap = computeCorridorDistances(tier);
  return getCorridorsOn(tier)
    .filter(c => distMap.has(c.id))
    .map(c => [c.x, c.y]);
}

function getMaxPlatforms(tier) {
  if (tier === 0) return 1;
  if (tier === -1) return getShaftOn(-1) ? 0 : 1;
  if (tier === 1) {
    return (getPlatformsOn(0).length > 0 || getValidCorridorTiles(0).length > 0) ? 2 : 1;
  }
  if (tier === -2) {
    if (getShaftOn(-2)) return 0;
    if (getPlatformsOn(-1).length > 0) return 2;
    if (getShaftOn(-1) || getValidCorridorTiles(-1).length > 0) return 1;
    return 0;
  }
  if (tier === -3) {
    if (getPlatformsOn(-2).length > 0) return 2;
    if (getShaftOn(-2) || getValidCorridorTiles(-2).length > 0) return 1;
    return 0;
  }
  return 0;
}

function getValidAnchorTiles(tier) {
  const set = new Map();
  const pushTile = (x, y) => set.set(key(x, y), [x, y]);

  if (tier === 0 || tier === -1) {
    pushTile(CENTER.x, CENTER.y);
    return Array.from(set.values());
  }
  if (tier === 1) {
    pushTile(CENTER.x, CENTER.y);
    getPlatformsOn(0).forEach(p => getPlatformTiles(p).forEach(t => pushTile(t[0], t[1])));
    getValidCorridorTiles(0).forEach(t => pushTile(t[0], t[1]));
    return Array.from(set.values());
  }
  if (tier === -2) {
    if (getShaftOn(-1)) pushTile(CENTER.x, CENTER.y);
    getPlatformsOn(-1).forEach(p => getPlatformTiles(p).forEach(t => pushTile(t[0], t[1])));
    getValidCorridorTiles(-1).forEach(t => pushTile(t[0], t[1]));
    return Array.from(set.values());
  }
  if (tier === -3) {
    if (getShaftOn(-2)) pushTile(CENTER.x, CENTER.y);
    getPlatformsOn(-2).forEach(p => getPlatformTiles(p).forEach(t => pushTile(t[0], t[1])));
    getValidCorridorTiles(-2).forEach(t => pushTile(t[0], t[1]));
    return Array.from(set.values());
  }
  return [];
}

function getAnchorSourceTier(tier) {
  if (tier === 1 || tier === 0 || tier === -1) return 0;
  if (tier === -2) return -1;
  if (tier === -3) return -2;
  return 0;
}

function isPlatformAlignedWithTrack(p) {
  if (!ctxPayload || !Array.isArray(ctxPayload.tracks)) return false;
  const tiles = getPlatformTiles(p);
  const tracks = ctxPayload.tracks.filter(tr => tr.tier === p.tier);
  for (const tr of tracks) {
    if (tr.mode && tr.mode !== p.mode) continue;
    let matchCount = 0;
    for (const [tx, ty] of tiles) {
      if (tr.path.some(pt => pt[0] === tx && pt[1] === ty)) matchCount++;
    }
    if (matchCount >= 2) return true;
  }
  return false;
}

function validatePlatform(p) {
  const tiles = getPlatformTiles(p);

  for (const [tx, ty] of tiles) {
    if (!inBounds(tx, ty)) {
      return { valid: false, reason: 'Outside 7×7 grid', anchorMatches: [], aligned: false };
    }
  }

  if ((p.tier === -1 || p.tier === -2) && getShaftOn(p.tier)) {
    return { valid: false, reason: `Tier ${tierLabel(p.tier)} has 1×1 Elevator`, anchorMatches: [], aligned: false };
  }

  const maxCap = getMaxPlatforms(p.tier);
  const existingCount = getPlatformsOn(p.tier).filter(o => o.id !== p.id).length;
  if (maxCap === 0) {
    return { valid: false, reason: `Needs platform, elevator, or corridor on ${tierLabel(getAnchorSourceTier(p.tier))}`, anchorMatches: [], aligned: false };
  }
  if (existingCount + 1 > maxCap) {
    if (p.tier === 1 && getPlatformsOn(0).length === 0) {
      return { valid: false, reason: 'Tier +1 max 1 without Surface (0) platform', anchorMatches: [], aligned: false };
    }
    return { valid: false, reason: `Tier ${tierLabel(p.tier)} max ${maxCap} platform${maxCap > 1 ? 's' : ''}`, anchorMatches: [], aligned: false };
  }

  const anchors = getValidAnchorTiles(p.tier);
  const srcTier = getAnchorSourceTier(p.tier);
  const anchorMatches = [];
  for (const [tx, ty] of tiles) {
    if (anchors.some(a => a[0] === tx && a[1] === ty)) {
      anchorMatches.push({ from: { tier: srcTier, x: tx, y: ty }, to: { tier: p.tier, x: tx, y: ty } });
    }
  }
  if (anchorMatches.length === 0) {
    let msg = 'Must overlap (3,3)';
    if (p.tier === 1 && (getPlatformsOn(0).length > 0 || getValidCorridorTiles(0).length > 0)) {
      msg = 'Must overlap (3,3), Tier 0 platform, or corridor';
    } else if (p.tier < -1) {
      msg = `Must overlap Tier ${tierLabel(srcTier)} anchor`;
    }
    return { valid: false, reason: msg, anchorMatches: [], aligned: false };
  }

  const others = getPlatformsOn(p.tier).filter(o => o.id !== p.id);
  const neighbors = (ctxPayload.neighborPlatforms || []).filter(n => n.tier === p.tier);
  for (const other of [...others, ...neighbors]) {
    const oTiles = other.tiles || getPlatformTiles(other);
    for (const [ax, ay] of tiles) {
      for (const [bx, by] of oTiles) {
        if (Math.abs(ax - bx) + Math.abs(ay - by) < 2) {
          return { valid: false, reason: 'Needs 1 clear tile between platforms', anchorMatches, aligned: false };
        }
      }
    }
  }

  for (const [tx, ty] of tiles) {
    const water = getWaterInfo(tx, ty);
    const road = getRoadAt(tx, ty);
    const fac = getFacilityAt(tx, ty);

    if (p.tier === 1) {
      if (road && road.lanes >= 2) return { valid: false, reason: 'Elevated cannot cross 2+ lane roads', anchorMatches, aligned: false };
      if (fac && (fac.kind === 'airport' || fac.kind === 'clearway')) return { valid: false, reason: 'Blocked by airport clearway', anchorMatches, aligned: false };
    } else if (p.tier === 0) {
      if (water) return { valid: false, reason: 'Surface cannot overlap water', anchorMatches, aligned: false };
      if (road) return { valid: false, reason: 'Surface cannot overlap roads', anchorMatches, aligned: false };
      if (fac) return { valid: false, reason: `Blocked by ${fac.label || fac.kind}`, anchorMatches, aligned: false };
    } else if (p.tier === -1) {
      if (water) return { valid: false, reason: 'Shallow (-1) cannot overlap water', anchorMatches, aligned: false };
    }
  }

  return { valid: true, reason: '', anchorMatches, aligned: isPlatformAlignedWithTrack(p) };
}

function canAddShaft(tier) {
  if (tier !== -1 && tier !== -2) return { ok: false, reason: 'Elevators only on -1 or -2' };
  if (getPlatformsOn(tier).length > 0) return { ok: false, reason: `Remove Tier ${tierLabel(tier)} platform first` };
  if (tier === -2) {
    const aboveValid =
      getPlatformsOn(-1).some(p => getPlatformTiles(p).some(t => t[0] === CENTER.x && t[1] === CENTER.y)) ||
      !!getShaftOn(-1);
    if (!aboveValid) return { ok: false, reason: 'Needs platform or elevator on -1 at (3,3)' };
  }
  return { ok: true, reason: '' };
}

// =========================================================================
// 6. PREDETERMINED WC & RETAIL BAY ENGINE (Matches MetroCraft stations.ts)
// =========================================================================
function clampPt(x, y) {
  return inBounds(x, y) ? { x, y } : { x: CENTER.x, y: CENTER.y };
}

function computeRetailBaySlots() {
  const slots = [];
  const addSlot = (slot) => {
    let blocked = false;
    let blockReason = '';
    if (!inBounds(slot.rawX, slot.rawY)) {
      blocked = true;
      blockReason = 'Outside 7×7 grid';
    } else if (slot.tier === -1 && getWaterInfo(slot.x, slot.y)) {
      blocked = true;
      blockReason = 'Shallow water';
    }
    slots.push({ ...slot, blocked, blockReason });
  };

  // Surface (0): max 1 bay at headhouse (3,3)
  addSlot({
    slotKey: 'tier0_0',
    tier: 0,
    x: CENTER.x,
    y: CENTER.y,
    rawX: CENTER.x,
    rawY: CENTER.y,
    label: 'L0 Headhouse Bay',
    shortLabel: 'L0 Shop',
    isSameLevelTransfer: false
  });

  // Shallow (-1): max 2 flanking bays off first -1 platform centre
  const p1List = getPlatformsOn(-1);
  if (p1List.length > 0) {
    const p = p1List[0];
    const tiles = getPlatformTiles(p);
    const c = { x: tiles[1][0], y: tiles[1][1] };
    const perpA = p.orientation === 'H' ? { dx: 0, dy: -1 } : { dx: -1, dy: 0 };
    const perpB = p.orientation === 'H' ? { dx: 0, dy: 1 } : { dx: 1, dy: 0 };
    const rawA = { x: c.x + perpA.dx, y: c.y + perpA.dy };
    const rawB = { x: c.x + perpB.dx, y: c.y + perpB.dy };
    const aPt = clampPt(rawA.x, rawA.y);
    const bPt = clampPt(rawB.x, rawB.y);
    addSlot({
      slotKey: 'tier-1_0', tier: -1, x: aPt.x, y: aPt.y, rawX: rawA.x, rawY: rawA.y,
      label: 'Shallow (-1) Side A', shortLabel: 'Side A', isSameLevelTransfer: false
    });
    addSlot({
      slotKey: 'tier-1_1', tier: -1, x: bPt.x, y: bPt.y, rawX: rawB.x, rawY: rawB.y,
      label: 'Shallow (-1) Side B', shortLabel: 'Side B', isSameLevelTransfer: false
    });
  }

  // Medium (-2) & Deep (-3): max 3 bays each
  for (const t of [-2, -3]) {
    const pList = getPlatformsOn(t);
    if (pList.length === 0) continue;

    if (pList.length >= 2) {
      const t0 = getPlatformTiles(pList[0]);
      const t1 = getPlatformTiles(pList[1]);
      const c0 = { x: t0[1][0], y: t0[1][1] };
      const c1 = { x: t1[1][0], y: t1[1][1] };
      const rawMid = { x: Math.round((c0.x + c1.x) / 2), y: Math.round((c0.y + c1.y) / 2) };
      const midPt = clampPt(rawMid.x, rawMid.y);

      const vx = c1.x - c0.x;
      const vy = c1.y - c0.y;
      const perp0 = Math.abs(vx) >= Math.abs(vy)
        ? { dx: -Math.sign(vx || 1), dy: 0 }
        : { dx: 0, dy: -Math.sign(vy || 1) };
      const perp1 = { dx: -perp0.dx, dy: -perp0.dy };
      const rawOuter0 = { x: c0.x + perp0.dx, y: c0.y + perp0.dy };
      const rawOuter1 = { x: c1.x + perp1.dx, y: c1.y + perp1.dy };
      const outer0 = clampPt(rawOuter0.x, rawOuter0.y);
      const outer1 = clampPt(rawOuter1.x, rawOuter1.y);

      const tName = t === -2 ? 'Medium (-2)' : 'Deep (-3)';
      addSlot({
        slotKey: `tier${t}_mid`, tier: t, x: midPt.x, y: midPt.y, rawX: rawMid.x, rawY: rawMid.y,
        label: `${tName} Centre Transfer Corridor`, shortLabel: 'Xfer Shop', isSameLevelTransfer: true
      });
      addSlot({
        slotKey: `tier${t}_outer0`, tier: t, x: outer0.x, y: outer0.y, rawX: rawOuter0.x, rawY: rawOuter0.y,
        label: `${tName} Outer Edge A`, shortLabel: 'Outer A', isSameLevelTransfer: false
      });
      addSlot({
        slotKey: `tier${t}_outer1`, tier: t, x: outer1.x, y: outer1.y, rawX: rawOuter1.x, rawY: rawOuter1.y,
        label: `${tName} Outer Edge B`, shortLabel: 'Outer B', isSameLevelTransfer: false
      });
    } else {
      const p = pList[0];
      const tiles = getPlatformTiles(p);
      const c = { x: tiles[1][0], y: tiles[1][1] };
      const perpA = p.orientation === 'H' ? { dx: 0, dy: -1 } : { dx: -1, dy: 0 };
      const perpB = p.orientation === 'H' ? { dx: 0, dy: 1 } : { dx: 1, dy: 0 };
      const along = p.orientation === 'H' ? { dx: 2, dy: 0 } : { dx: 0, dy: 2 };
      const rawA = { x: c.x + perpA.dx, y: c.y + perpA.dy };
      const rawB = { x: c.x + perpB.dx, y: c.y + perpB.dy };
      const rawEnd = { x: c.x + along.dx, y: c.y + along.dy };
      const ptA = clampPt(rawA.x, rawA.y);
      const ptB = clampPt(rawB.x, rawB.y);
      const ptEnd = clampPt(rawEnd.x, rawEnd.y);

      const tName = t === -2 ? 'Medium (-2)' : 'Deep (-3)';
      addSlot({
        slotKey: `tier${t}_0`, tier: t, x: ptA.x, y: ptA.y, rawX: rawA.x, rawY: rawA.y,
        label: `${tName} Side A`, shortLabel: 'Side A', isSameLevelTransfer: false
      });
      addSlot({
        slotKey: `tier${t}_1`, tier: t, x: ptB.x, y: ptB.y, rawX: rawB.x, rawY: rawB.y,
        label: `${tName} Side B`, shortLabel: 'Side B', isSameLevelTransfer: false
      });
      addSlot({
        slotKey: `tier${t}_2`, tier: t, x: ptEnd.x, y: ptEnd.y, rawX: rawEnd.x, rawY: rawEnd.y,
        label: `${tName} End Concourse`, shortLabel: 'End Shop', isSameLevelTransfer: false
      });
    }
  }

  return slots.slice(0, MAX_RETAIL_BAYS);
}

function computeWcSlots() {
  const slots = [{ tier: 0, x: CENTER.x, y: CENTER.y, label: 'L0 WC' }];
  for (const t of [1, -1, -2, -3]) {
    const pList = getPlatformsOn(t);
    if (pList.length > 0) {
      const tiles = getPlatformTiles(pList[0]);
      slots.push({ tier: t, x: tiles[1][0], y: tiles[1][1], label: `${tierLabel(t)} WC` });
    }
  }
  return slots;
}

function syncBaysToPlatforms(silent = false) {
  const retailSlots = computeRetailBaySlots();
  const slotMap = new Map(retailSlots.map(s => [s.slotKey, s]));
  const wcSlots = computeWcSlots();
  const wcMap = new Map(wcSlots.map(s => [s.tier, s]));
  let removedDrafts = 0;

  state.retailSpaces = state.retailSpaces.filter(r => {
    const spec = slotMap.get(r.slotKey);
    if (!spec) {
      if (r.built) return true;
      removedDrafts++;
      if (state.selectedId === r.id) { state.selectedId = null; state.selectedType = null; }
      return false;
    }
    r.x = spec.x;
    r.y = spec.y;
    r.label = spec.label;
    r.shortLabel = spec.shortLabel;
    r.isSameLevelTransfer = spec.isSameLevelTransfer;
    return true;
  });

  state.washrooms = state.washrooms.filter(w => {
    const spec = wcMap.get(w.tier);
    if (!spec) {
      if (w.built) return true;
      removedDrafts++;
      if (state.selectedId === w.id) { state.selectedId = null; state.selectedType = null; }
      return false;
    }
    w.x = spec.x;
    w.y = spec.y;
    return true;
  });

  if (!silent && removedDrafts > 0) {
    showToast(`Removed ${removedDrafts} unbuilt bay(s) whose slot shifted`);
  }
}

function runDeletionCascade() {
  let removedCount = 0;

  // 1. Prune unbuilt orphaned corridors tier by tier
  for (const t of [1, 0, -1, -2, -3]) {
    let changed = true;
    while (changed) {
      changed = false;
      const distMap = computeCorridorDistances(t);
      const nextCorrs = [];
      for (const c of getCorridorsOn(t)) {
        if (!c.built && !distMap.has(c.id)) {
          removedCount++;
          changed = true;
        } else {
          nextCorrs.push(c);
        }
      }
      state.corridors = state.corridors.filter(c => c.tier !== t).concat(nextCorrs);
    }
  }

  // 2. Elevated (+1) platforms
  const keptP1 = [];
  for (const p of getPlatformsOn(1)) {
    const anchors = getValidAnchorTiles(1);
    const overlaps = getPlatformTiles(p).some(t => anchors.some(a => a[0] === t[0] && a[1] === t[1]));
    if (p.built || (overlaps && keptP1.length < getMaxPlatforms(1))) keptP1.push(p);
    else removedCount++;
  }
  state.platforms = state.platforms.filter(p => p.tier !== 1).concat(keptP1);

  // 3. Deeper tiers (-2, -3)
  for (const t of [-2, -3]) {
    if (t === -2) {
      const s2 = getShaftOn(-2);
      if (s2 && !s2.built) {
        const aboveOk =
          getPlatformsOn(-1).some(p => getPlatformTiles(p).some(pt => pt[0] === CENTER.x && pt[1] === CENTER.y)) ||
          !!getShaftOn(-1);
        if (!aboveOk) {
          state.shafts = state.shafts.filter(s => s.id !== s2.id);
          removedCount++;
        }
      }
    }
    const cap = getMaxPlatforms(t);
    const anchors = getValidAnchorTiles(t);
    const kept = [];
    for (const p of getPlatformsOn(t)) {
      const overlaps = getPlatformTiles(p).some(pt => anchors.some(a => a[0] === pt[0] && a[1] === pt[1]));
      if (p.built || (overlaps && kept.length < cap)) kept.push(p);
      else removedCount++;
    }
    state.platforms = state.platforms.filter(p => p.tier !== t).concat(kept);

    // Re-prune corridors on tier t if anchor platform disappeared
    let changed = true;
    while (changed) {
      changed = false;
      const distMap = computeCorridorDistances(t);
      const nextCorrs = [];
      for (const c of getCorridorsOn(t)) {
        if (!c.built && !distMap.has(c.id)) {
          removedCount++;
          changed = true;
        } else {
          nextCorrs.push(c);
        }
      }
      state.corridors = state.corridors.filter(c => c.tier !== t).concat(nextCorrs);
    }
  }

  // 4. Sync bays (drops orphaned unbuilt WC/Shop bays)
  const prevBayCount = state.washrooms.length + state.retailSpaces.length;
  syncBaysToPlatforms(true);
  removedCount += Math.max(0, prevBayCount - (state.washrooms.length + state.retailSpaces.length));

  if (state.selectedId) {
    const stillThere =
      state.platforms.some(p => p.id === state.selectedId) ||
      state.shafts.some(s => s.id === state.selectedId) ||
      state.corridors.some(c => c.id === state.selectedId) ||
      state.washrooms.some(w => w.id === state.selectedId) ||
      state.retailSpaces.some(r => r.id === state.selectedId);
    if (!stillThere) {
      state.selectedId = null;
      state.selectedType = null;
    }
  }
  return removedCount;
}

function hasBuiltDependentOnTierRemoval(targetTier, itemType, itemId) {
  // Prevent removing a platform supporting a built WC or Retail bay on the same tier
  if (itemType === 'platform') {
    const remainingOnTier = getPlatformsOn(targetTier).filter(p => p.id !== itemId);
    if (targetTier !== 0 && remainingOnTier.length === 0) {
      if (state.washrooms.some(w => w.built && w.tier === targetTier)) {
        return `Built WC on Tier ${tierLabel(targetTier)} requires a platform`;
      }
      if (state.retailSpaces.some(r => r.built && r.tier === targetTier)) {
        return `Built Shop bay on Tier ${tierLabel(targetTier)} requires a platform`;
      }
    }
    if ((targetTier === -2 || targetTier === -3) && remainingOnTier.length === 1) {
      if (state.retailSpaces.some(r => r.built && r.tier === targetTier && r.slotKey === `tier${targetTier}_mid`)) {
        return `Built Xfer Shop on Tier ${tierLabel(targetTier)} needs 2 platforms`;
      }
    }
  }
  // Check if any built item on another tier depends on this item
  const nextTier = targetTier === 0 ? 1 : (targetTier < 0 ? targetTier - 1 : null);
  if (nextTier !== null && nextTier >= -3) {
    const builtPlatsBelow = getPlatformsOn(nextTier).filter(p => p.built);
    const builtShaftBelow = nextTier === -2 && getShaftOn(-2)?.built;
    if (builtPlatsBelow.length > 0 || builtShaftBelow) {
      if (itemType === 'platform' && getPlatformsOn(targetTier).filter(p => p.id !== itemId).length === 0 && !getShaftOn(targetTier) && getCorridorsOn(targetTier).length === 0) {
        return `Built item on Tier ${tierLabel(nextTier)} depends on this`;
      }
      if (itemType === 'shaft' && getPlatformsOn(targetTier).length === 0 && getCorridorsOn(targetTier).length === 0) {
        return `Built item on Tier ${tierLabel(nextTier)} depends on this elevator`;
      }
    }
  }
  return null;
}

