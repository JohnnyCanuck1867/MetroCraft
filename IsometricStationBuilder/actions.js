'use strict';

// =========================================================================
// 7. USER ACTIONS & NORTH-UP X-PAD MAPPING
// =========================================================================
function getActiveEditTier() {
  if (state.focusTier !== 'all') return Number(state.focusTier);
  const sel = getSelectedItem();
  if (sel) return sel.tier;
  return 0;
}

function getSelectedItem() {
  if (!state.selectedId) return null;
  if (state.selectedType === 'platform') return state.platforms.find(p => p.id === state.selectedId) || null;
  if (state.selectedType === 'shaft') return state.shafts.find(s => s.id === state.selectedId) || null;
  if (state.selectedType === 'corridor') return state.corridors.find(c => c.id === state.selectedId) || null;
  if (state.selectedType === 'washroom') return state.washrooms.find(w => w.id === state.selectedId) || null;
  if (state.selectedType === 'retail') return state.retailSpaces.find(r => r.id === state.selectedId) || null;
  return null;
}

function isLayerActive(tier) {
  if (state.focusTier !== 'all') return Number(state.focusTier) === tier;
  const sel = getSelectedItem();
  return !!sel && sel.tier === tier;
}

function findBestPlatformPlacement(tier, mode, layout) {
  const candidates = [];
  const tierTracks = (ctxPayload.tracks || []).filter(tr => tr.tier === tier);
  for (const orientation of ['H', 'V']) {
    for (let x = 0; x < GRID; x++) {
      for (let y = 0; y < GRID; y++) {
        const cand = { id: '__cand', tier, mode, layout, x, y, orientation, built: false, confirmed: false };
        const res = validatePlatform(cand);
        if (!res.valid) continue;
        const tiles = getPlatformTiles(cand);
        const onCenter = tiles.some(t => t[0] === 3 && t[1] === 3) ? 0 : 1;

        // Strongly prioritize snapping onto existing tracks matching tier, mode, & orientation
        let trackPenalty = 2;
        for (const tr of tierTracks) {
          const matches = tiles.filter(t => tr.path.some(pt => pt[0] === t[0] && pt[1] === t[1]));
          if (matches.length >= 2) {
            const modeMatch = (!tr.mode || tr.mode === mode);
            const dx = Math.abs(matches[matches.length - 1][0] - matches[0][0]);
            const dy = Math.abs(matches[matches.length - 1][1] - matches[0][1]);
            const orientMatch = (orientation === 'H' && dx >= dy) || (orientation === 'V' && dy >= dx);
            const pScore = (modeMatch && orientMatch) ? 0 : (orientMatch ? 1 : 1.5);
            trackPenalty = Math.min(trackPenalty, pScore);
          }
        }

        const dist = Math.abs(x + (orientation === 'H' ? 1 : 0) - 3) + Math.abs(y + (orientation === 'V' ? 1 : 0) - 3);
        candidates.push({ cand, score: trackPenalty * 12 + onCenter * 3 + dist });
      }
    }
  }
  candidates.sort((a, b) => a.score - b.score);
  return candidates[0]?.cand || null;
}

function handlePrimaryAddOrSet() {
  const sel = getSelectedItem();
  // Dynamic toggle: act as "✓ Set" while an unlocked draft platform or corridor is selected
  if (sel && (state.selectedType === 'platform' || state.selectedType === 'corridor') && !sel.built && !sel.confirmed) {
    confirmSelectedDraft();
    return;
  }
  addPlatform();
}

function confirmSelectedDraft() {
  const sel = getSelectedItem();
  if (!sel || sel.built || sel.confirmed) return;
  if (state.selectedType === 'platform') {
    const val = validatePlatform(sel);
    if (!val.valid) {
      showToast(`Cannot set: ${val.reason}`);
      return;
    }
    sel.confirmed = true;
    syncBaysToPlatforms(true);
    syncUI();
    showToast(val.aligned
      ? 'Platform set — aligned with track · double-tap to move'
      : 'Platform set — double-tap to move');
  } else if (state.selectedType === 'corridor') {
    const val = validateCorridor(sel);
    if (!val.valid) {
      showToast(`Cannot set: ${val.reason}`);
      return;
    }
    sel.confirmed = true;
    syncUI();
    showToast('Corridor set — double-tap to move');
  }
}

function addPlatform() {
  const tier = getActiveEditTier();
  if (state.focusTier === 'all') setFocusTier(tier);
  const maxCap = getMaxPlatforms(tier);
  const cur = getPlatformsOn(tier).length;
  if ((tier === -1 || tier === -2) && getShaftOn(tier)) {
    showToast(`Remove Tier ${tierLabel(tier)} Elevator first`);
    return;
  }
  if (cur >= maxCap) {
    showToast(maxCap === 0
      ? `Tier ${tierLabel(tier)} needs platform, elevator, or corridor on ${tierLabel(getAnchorSourceTier(tier))}`
      : `Tier ${tierLabel(tier)} is at capacity (${cur}/${maxCap})`);
    return;
  }

  const best = findBestPlatformPlacement(tier, state.activeMode, state.activeLayout);
  if (best) {
    const id = `draft-plat-${state.nextId++}`;
    const plat = { ...best, id, built: false, confirmed: false };
    state.platforms.push(plat);
    state.selectedId = id;
    state.selectedType = 'platform';
    syncBaysToPlatforms(true);
    syncUI();
    const val = validatePlatform(plat);
    showToast(val.aligned
      ? `Added ${plat.mode} — aligned with track · tap ✓ Set`
      : `Added ${plat.mode} (${plat.layout}) on ${tierLabel(tier)} · tap ✓ Set`);
  } else {
    const anchors = getValidAnchorTiles(tier);
    const ax = anchors[0]?.[0] ?? 3;
    const ay = anchors[0]?.[1] ?? 3;
    const id = `draft-plat-${state.nextId++}`;
    const plat = {
      id, tier, mode: state.activeMode, layout: state.activeLayout,
      x: Math.max(0, Math.min(GRID - 3, ax - 1)),
      y: ay, orientation: 'H', built: false, confirmed: false
    };
    state.platforms.push(plat);
    state.selectedId = id;
    state.selectedType = 'platform';
    syncBaysToPlatforms(true);
    syncUI();
    showToast(validatePlatform(plat).reason || 'Adjust placement with D-pad');
  }
}

function addCorridor() {
  const tier = getActiveEditTier();
  if (state.focusTier === 'all') setFocusTier(tier);

  let best = null;
  for (let x = 0; x < GRID; x++) {
    for (let y = 0; y < GRID; y++) {
      const cand = { id: '__corr', tier, x, y, built: false, confirmed: false };
      const res = validateCorridor(cand);
      if (res.valid) {
        const dist = Math.abs(x - CENTER.x) + Math.abs(y - CENTER.y);
        const score = res.dist * 10 + dist;
        if (!best || score < best.score) best = { x, y, score };
      }
    }
  }

  if (!best) {
    showToast(`No open corridor tile on Tier ${tierLabel(tier)} (max ${MAX_CORRIDOR_CHAIN}-tile chain)`);
    return;
  }

  const id = `draft-corr-${state.nextId++}`;
  const corr = { id, tier, x: best.x, y: best.y, built: false, confirmed: false };
  state.corridors.push(corr);
  state.selectedId = id;
  state.selectedType = 'corridor';
  syncUI();
  showToast(`Corridor placed on ${tierLabel(tier)} — move or tap ✓ Set`);
}

function toggleShaft() {
  const tier = getActiveEditTier();
  if (tier !== -1 && tier !== -2) { showToast('Elevators allowed only on Tier -1 or -2'); return; }
  const existing = getShaftOn(tier);
  if (existing) {
    if (existing.built) { showToast('Built elevator is locked'); return; }
    const depErr = hasBuiltDependentOnTierRemoval(tier, 'shaft', existing.id);
    if (depErr) { showToast(depErr); return; }
    state.shafts = state.shafts.filter(s => s.id !== existing.id);
    if (state.selectedId === existing.id) { state.selectedId = null; state.selectedType = null; }
    const cascaded = runDeletionCascade();
    syncUI();
    showToast(cascaded > 0 ? `Elevator removed (cascaded ${cascaded})` : `Tier ${tierLabel(tier)} elevator removed`);
    return;
  }
  const check = canAddShaft(tier);
  if (!check.ok) { showToast(check.reason); return; }
  const id = `draft-shaft-${state.nextId++}`;
  state.shafts.push({ id, tier, x: CENTER.x, y: CENTER.y, built: false, confirmed: true });
  state.selectedId = id;
  state.selectedType = 'shaft';
  if (state.focusTier === 'all') setFocusTier(tier);
  syncUI();
  showToast(`1×1 Elevator placed on ${tierLabel(tier)}`);
}

function toggleWashroomOnTier(tier) {
  const wcSlots = computeWcSlots();
  const spec = wcSlots.find(s => s.tier === tier);
  const existing = state.washrooms.find(w => w.tier === tier);

  if (existing) {
    if (existing.built) { showToast(`Built WC on Tier ${tierLabel(tier)} is locked`); return; }
    state.washrooms = state.washrooms.filter(w => w.id !== existing.id);
    if (state.selectedId === existing.id) { state.selectedId = null; state.selectedType = null; }
    syncUI();
    showToast(`Draft WC removed from Tier ${tierLabel(tier)}`);
    return;
  }

  if (!spec) {
    showToast(`Tier ${tierLabel(tier)} needs a platform before adding WC`);
    return;
  }

  const id = `draft-wc-${state.nextId++}`;
  state.washrooms.push({ id, tier, x: spec.x, y: spec.y, built: false });
  state.selectedId = id;
  state.selectedType = 'washroom';
  syncUI();
  showToast(`WC added on Tier ${tierLabel(tier)} (${spec.label})`);
}

function toggleRetailSlot(slotKey) {
  const slots = computeRetailBaySlots();
  const spec = slots.find(s => s.slotKey === slotKey);
  const existing = state.retailSpaces.find(r => r.slotKey === slotKey);

  if (existing) {
    if (existing.built) { showToast(`Built Shop bay is locked`); return; }
    state.retailSpaces = state.retailSpaces.filter(r => r.id !== existing.id);
    if (state.selectedId === existing.id) { state.selectedId = null; state.selectedType = null; }
    syncUI();
    showToast(`Removed ${spec?.shortLabel || 'Shop'} bay`);
    return;
  }

  if (!spec) { showToast('Retail slot unavailable'); return; }
  if (spec.blocked) { showToast(`Bay blocked: ${spec.blockReason}`); return; }
  if (state.retailSpaces.length >= MAX_RETAIL_BAYS) {
    showToast(`Max ${MAX_RETAIL_BAYS} retail bays per station`);
    return;
  }

  const id = `draft-shop-${state.nextId++}`;
  state.retailSpaces.push({
    id,
    slotKey: spec.slotKey,
    tier: spec.tier,
    x: spec.x,
    y: spec.y,
    label: spec.label,
    shortLabel: spec.shortLabel,
    isSameLevelTransfer: spec.isSameLevelTransfer,
    built: false
  });
  state.selectedId = id;
  state.selectedType = 'retail';
  syncUI();
  showToast(`${spec.shortLabel} placed (${state.retailSpaces.length}/${MAX_RETAIL_BAYS})`);
}

function deleteSelected() {
  const sel = getSelectedItem();
  if (!sel) { showToast('Select a draft item first'); return; }
  if (sel.built) { showToast('Built item is locked — cannot delete'); return; }

  if (state.selectedType === 'platform') {
    const depErr = hasBuiltDependentOnTierRemoval(sel.tier, 'platform', sel.id);
    if (depErr) { showToast(depErr); return; }
    state.platforms = state.platforms.filter(p => p.id !== sel.id);
  } else if (state.selectedType === 'shaft') {
    const depErr = hasBuiltDependentOnTierRemoval(sel.tier, 'shaft', sel.id);
    if (depErr) { showToast(depErr); return; }
    state.shafts = state.shafts.filter(s => s.id !== sel.id);
  } else if (state.selectedType === 'corridor') {
    state.corridors = state.corridors.filter(c => c.id !== sel.id);
  } else if (state.selectedType === 'washroom') {
    state.washrooms = state.washrooms.filter(w => w.id !== sel.id);
  } else if (state.selectedType === 'retail') {
    state.retailSpaces = state.retailSpaces.filter(r => r.id !== sel.id);
  }

  state.selectedId = null;
  state.selectedType = null;
  const cascaded = runDeletionCascade();
  syncUI();
  showToast(cascaded > 0 ? `Removed + cascaded ${cascaded} dependent item(s)` : 'Draft removed');
}

function shiftSelected(dx, dy) {
  const sel = getSelectedItem();
  if (!sel) { showToast('Tap a platform or corridor to move'); return; }
  if (sel.built) { showToast('Built item is locked'); return; }
  if (state.selectedType === 'shaft') { showToast('Elevator is anchored at (3,3)'); return; }
  if (state.selectedType === 'washroom' || state.selectedType === 'retail') {
    showToast('WC & Shop bays use predetermined slots');
    return;
  }
  if (sel.confirmed) { showToast('Double-tap to unlock before moving'); return; }

  if (state.selectedType === 'platform') {
    const nx = sel.x + dx;
    const ny = sel.y + dy;
    const maxX = sel.orientation === 'H' ? GRID - 3 : GRID - 1;
    const maxY = sel.orientation === 'V' ? GRID - 3 : GRID - 1;
    if (nx < 0 || nx > maxX || ny < 0 || ny > maxY) { showToast('Grid boundary reached'); return; }
    sel.x = nx;
    sel.y = ny;
    syncBaysToPlatforms(false);
    syncUI();
    return;
  }
  if (state.selectedType === 'corridor') {
    const nx = sel.x + dx;
    const ny = sel.y + dy;
    if (!inBounds(nx, ny)) { showToast('Grid boundary reached'); return; }
    sel.x = nx;
    sel.y = ny;
    syncUI();
  }
}

function rotateSelectedPlatform() {
  const sel = getSelectedItem();
  if (!sel || state.selectedType !== 'platform') { showToast('Select a platform to rotate 90°'); return; }
  if (sel.built) { showToast('Built platform is locked'); return; }
  if (sel.confirmed) { showToast('Double-tap to unlock before rotating'); return; }
  if (sel.orientation === 'H') {
    const cx = sel.x + 1, cy = sel.y;
    sel.orientation = 'V';
    sel.x = Math.max(0, Math.min(GRID - 1, cx));
    sel.y = Math.max(0, Math.min(GRID - 3, cy - 1));
  } else {
    const cx = sel.x, cy = sel.y + 1;
    sel.orientation = 'H';
    sel.x = Math.max(0, Math.min(GRID - 3, cx - 1));
    sel.y = Math.max(0, Math.min(GRID - 1, cy));
  }
  syncBaysToPlatforms(false);
  syncUI();
}

function getDraftSummary() {
  const unconfirmed = [];
  const invalid = [];
  let newCount = 0;

  for (const p of state.platforms) {
    if (!p.built) {
      newCount++;
      if (!p.confirmed) unconfirmed.push(p);
    }
    if (!validatePlatform(p).valid) invalid.push(p);
  }
  for (const c of state.corridors) {
    if (!c.built) {
      newCount++;
      if (!c.confirmed) unconfirmed.push(c);
    }
    if (!validateCorridor(c).valid) invalid.push(c);
  }
  for (const s of state.shafts) if (!s.built) newCount++;
  for (const w of state.washrooms) if (!w.built) newCount++;
  for (const r of state.retailSpaces) if (!r.built) newCount++;

  return { newCount, unconfirmedCount: unconfirmed.length, invalidCount: invalid.length };
}

function computeDraftCost() {
  let draftCost = 0;
  for (const p of state.platforms) {
    if (!p.built) draftCost += (DRAFT_COSTS.platform[String(p.tier)] || 25000000);
  }
  for (const c of state.corridors) if (!c.built) draftCost += DRAFT_COSTS.corridor;
  for (const s of state.shafts) if (!s.built) draftCost += DRAFT_COSTS.shaft;
  for (const w of state.washrooms) if (!w.built) draftCost += DRAFT_COSTS.washroom;
  for (const r of state.retailSpaces) if (!r.built) draftCost += DRAFT_COSTS.retail;
  return draftCost;
}

function formatDraftCostCompact(amount) {
  if (amount <= 0) return '$0';
  if (amount >= 1000000) {
    const mVal = amount / 1000000;
    return `$${mVal % 1 === 0 ? mVal.toFixed(0) : mVal.toFixed(1)}M`;
  }
  return `$${Math.round(amount / 1000)}k`;
}

function saveBuild() {
  const summary = getDraftSummary();
  if (summary.newCount === 0) {
    showToast('No new drafts to save');
    return;
  }
  if (summary.invalidCount > 0) {
    showToast(`Fix ${summary.invalidCount} invalid item(s) before saving`);
    return;
  }
  if (summary.unconfirmedCount > 0) {
    showToast(`Confirm (✓ Set) or remove ${summary.unconfirmedCount} draft(s) first`);
    return;
  }

  const totalCostLabel = formatDraftCostCompact(computeDraftCost());
  const stationLabel = (ctxPayload.stationName || 'Station').trim() || 'Station';

  for (const p of state.platforms) { p.built = true; p.confirmed = true; }
  for (const c of state.corridors) { c.built = true; c.confirmed = true; }
  for (const s of state.shafts) { s.built = true; s.confirmed = true; }
  for (const w of state.washrooms) { w.built = true; }
  for (const r of state.retailSpaces) { r.built = true; }

  ctxPayload.built = {
    platforms: deepClone(state.platforms),
    shafts: deepClone(state.shafts),
    corridors: deepClone(state.corridors),
    washrooms: deepClone(state.washrooms),
    retailSpaces: deepClone(state.retailSpaces)
  };

  state.selectedId = null;
  state.selectedType = null;
  syncUI();
  showToast(`${stationLabel} Station Expansion queued (${totalCostLabel} · ${summary.newCount} item${summary.newCount === 1 ? '' : 's'})`);
}

function setFocusTier(val) {
  state.focusTier = val === 'all' ? 'all' : Number(val);
  const sel = getSelectedItem();
  if (sel && state.focusTier !== 'all' && sel.tier !== state.focusTier) {
    state.selectedId = null;
    state.selectedType = null;
  }
  syncUI();
}

function getScreenArrowVector(dir) {
  // Pick the cardinal (dx, dy) whose projected screen direction best matches ArrowUp/Down/Left/Right
  const target = dir === 'up' ? [0, -1] : dir === 'down' ? [0, 1] : dir === 'left' ? [-1, 0] : [1, 0];
  const cosY = Math.cos(cam.yaw), sinY = Math.sin(cam.yaw);
  const cardinals = [
    { dx: 0, dy: -1 },
    { dx: 1, dy: 0 },
    { dx: 0, dy: 1 },
    { dx: -1, dy: 0 }
  ];
  let best = cardinals[0], bestDot = -Infinity;
  for (const c of cardinals) {
    const sx = c.dx * cosY - c.dy * sinY;
    const sy = c.dx * sinY + c.dy * cosY;
    const dot = sx * target[0] + sy * target[1];
    if (dot > bestDot) { bestDot = dot; best = c; }
  }
  return best;
}

function syncDpadRotation() {
  const deg = (cam.yaw * 180) / Math.PI;
  const grid = document.getElementById('dpadGrid');
  grid.style.transform = `perspective(460px) rotateX(52deg) rotateZ(${deg.toFixed(2)}deg)`;
  grid.querySelectorAll('.upright').forEach(el => {
    el.style.transform = `rotateZ(${(-deg).toFixed(2)}deg)`;
  });
}

