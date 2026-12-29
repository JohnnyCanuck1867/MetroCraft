'use strict';

// =========================================================================
// 10. POINTER / TOUCH / CAMERA CONTROLS
// =========================================================================
function pointInPoly(px, py, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x, yi = poly[i].y;
    const xj = poly[j].x, yj = poly[j].y;
    const intersect = ((yi > py) !== (yj > py)) && (px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-9) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

function handleCanvasTap(sx, sy) {
  const now = performance.now();

  for (let i = hitRegions.length - 1; i >= 0; i--) {
    const hr = hitRegions[i];
    if (!pointInPoly(sx, sy, hr.poly)) continue;

    if (hr.type === 'badge') {
      setFocusTier(state.focusTier === hr.tier ? 'all' : hr.tier);
      return;
    }
    if (hr.type === 'ghost-retail') {
      toggleRetailSlot(hr.slotKey);
      return;
    }
    if (hr.type === 'ghost-wc') {
      toggleWashroomOnTier(hr.tier);
      return;
    }

    const isDoubleTap =
      lastTapInfo.id === hr.id &&
      lastTapInfo.type === hr.type &&
      (now - lastTapInfo.time) <= DOUBLE_TAP_MS;
    lastTapInfo = { id: hr.id, type: hr.type, time: now };

    state.selectedId = hr.id;
    state.selectedType = hr.type;

    if (hr.type === 'platform') {
      const p = state.platforms.find(x => x.id === hr.id);
      if (p) {
        state.activeMode = p.mode;
        state.activeLayout = p.layout || 'side';
        if (isDoubleTap && !p.built && p.confirmed) {
          p.confirmed = false;
          showToast('Unlocked — move or rotate, then tap ✓ Set');
        }
      }
    } else if (hr.type === 'corridor') {
      const c = state.corridors.find(x => x.id === hr.id);
      if (c && isDoubleTap && !c.built && c.confirmed) {
        c.confirmed = false;
        showToast('Corridor unlocked — move, then tap ✓ Set');
      }
    }

    if (state.focusTier !== 'all') setFocusTier(hr.tier);
    syncUI();
    return;
  }

  // Empty-tile tap-to-teleport gated strictly to unlocked drafts
  const sel = getSelectedItem();
  const canTeleport =
    sel &&
    (state.selectedType === 'platform' || state.selectedType === 'corridor') &&
    !isItemLocked(sel, state.selectedType);

  const targetTier = state.focusTier !== 'all' ? Number(state.focusTier) : (sel ? sel.tier : null);
  if (canTeleport && targetTier !== null && sel.tier === targetTier) {
    const tile = screenToTile(sx, sy, targetTier, getMetrics());
    if (tile) {
      if (state.selectedType === 'platform') {
        if (sel.orientation === 'H') {
          sel.x = Math.max(0, Math.min(GRID - 3, tile.x - 1));
          sel.y = tile.y;
        } else {
          sel.x = tile.x;
          sel.y = Math.max(0, Math.min(GRID - 3, tile.y - 1));
        }
        syncBaysToPlatforms(false);
        syncUI();
        return;
      }
      if (state.selectedType === 'corridor') {
        sel.x = tile.x;
        sel.y = tile.y;
        syncUI();
        return;
      }
    }
  }

  lastTapInfo = { id: null, type: null, time: 0 };
  if (state.selectedId) {
    state.selectedId = null;
    state.selectedType = null;
    syncUI();
  }
}

const pointers = new Map();
let dragStart = null;
let movedDist = 0;
let pinchStartDist = null;
let pinchStartZoom = 1;

canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 1) {
    dragStart = { x: e.clientX, y: e.clientY, yaw: cam.targetYaw, pitch: cam.pitch };
    movedDist = 0;
  } else if (pointers.size === 2) {
    const pts = Array.from(pointers.values());
    pinchStartDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    pinchStartZoom = cam.zoom;
    dragStart = null;
  }
});

canvas.addEventListener('pointermove', (e) => {
  if (!pointers.has(e.pointerId)) return;
  const prev = pointers.get(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

  if (pointers.size === 2 && pinchStartDist) {
    const pts = Array.from(pointers.values());
    const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    cam.zoom = Math.max(0.65, Math.min(2.1, pinchStartZoom * (dist / pinchStartDist)));
    requestRender();
    return;
  }

  if (pointers.size === 1 && dragStart) {
    const dx = e.clientX - dragStart.x;
    const dy = e.clientY - dragStart.y;
    movedDist += Math.hypot(e.clientX - prev.x, e.clientY - prev.y);

    if (ENABLE_FREEHAND_CAMERA_DRAG && movedDist > 4) {
      cam.targetYaw = dragStart.yaw + dx * 0.0075;
      cam.yaw = cam.targetYaw;
      cam.pitch = Math.max(0.28, Math.min(1.08, dragStart.pitch + dy * 0.0045));
      requestRender();
    }
  }
});

function onPointerEnd(e) {
  if (pointers.size === 1 && dragStart && movedDist <= 6) {
    handleCanvasTap(e.clientX, e.clientY);
  }
  pointers.delete(e.pointerId);
  if (pointers.size < 2) pinchStartDist = null;
  if (pointers.size === 0) dragStart = null;
}

canvas.addEventListener('pointerup', onPointerEnd);
canvas.addEventListener('pointercancel', onPointerEnd);

canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  const factor = e.deltaY < 0 ? 1.08 : 0.92;
  cam.zoom = Math.max(0.65, Math.min(2.1, cam.zoom * factor));
  requestRender();
}, { passive: false });

// =========================================================================
// 11. UI SYNC & CONTROLS WIRING
// =========================================================================
function showToast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
}

function renderShopDrawer(activeTier) {
  const drawer = document.getElementById('shopDrawer');
  drawer.classList.toggle('open', state.shopDrawerOpen);
  if (!state.shopDrawerOpen) return;

  const meta = TIER_META[String(activeTier)];
  document.getElementById('shopDrawerTitle').textContent = `Retail Bays · ${meta.name} (${tierLabel(activeTier)})`;

  const row = document.getElementById('shopChipRow');
  row.innerHTML = '';

  const slots = computeRetailBaySlots().filter(s => s.tier === activeTier);
  if (slots.length === 0) {
    const note = document.createElement('span');
    note.style.cssText = 'font-size:10px;color:#94a3b8;';
    note.textContent = activeTier === 1
      ? 'No retail bays on Elevated (+1) tier.'
      : `Add a platform on Tier ${tierLabel(activeTier)} to unlock retail bays.`;
    row.appendChild(note);
    return;
  }

  for (const spec of slots) {
    const existing = state.retailSpaces.find(r => r.slotKey === spec.slotKey);
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'bay-chip';
    if (existing) {
      chip.classList.add(existing.built ? 'built' : 'occupied');
      chip.textContent = existing.built ? `■ ${spec.shortLabel} (Built)` : `✓ ${spec.shortLabel}`;
      chip.disabled = existing.built;
    } else if (spec.blocked) {
      chip.classList.add('blocked');
      chip.textContent = `✕ ${spec.shortLabel}`;
      chip.title = spec.blockReason;
      chip.disabled = true;
    } else {
      chip.textContent = `+ ${spec.shortLabel}`;
      chip.title = spec.label;
      chip.disabled = state.retailSpaces.length >= MAX_RETAIL_BAYS;
    }
    chip.addEventListener('click', () => toggleRetailSlot(spec.slotKey));
    row.appendChild(chip);
  }
}

function syncUI() {
  document.querySelectorAll('#layerSelector .seg-btn').forEach(btn => {
    btn.classList.toggle('active', String(state.focusTier) === btn.dataset.tier);
  });
  document.querySelectorAll('#modeSelector .seg-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.mode === state.activeMode);
  });
  document.querySelectorAll('#layoutSelector .seg-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.layout === state.activeLayout);
  });

  const activeTier = getActiveEditTier();
  const sel = getSelectedItem();
  const selLocked = isItemLocked(sel, state.selectedType);

  // Dynamic + Add / ✓ Set button
  const addBtn = document.getElementById('addPlatBtn');
  const showSet =
    sel &&
    (state.selectedType === 'platform' || state.selectedType === 'corridor') &&
    !sel.built &&
    !sel.confirmed;
  if (showSet) {
    addBtn.textContent = '✓ Set';
    addBtn.title = 'Confirm Placement';
    addBtn.classList.remove('add');
    addBtn.classList.add('confirm');
  } else {
    addBtn.textContent = '+ Add';
    addBtn.title = 'Add Platform on Active Tier';
    addBtn.classList.remove('confirm');
    addBtn.classList.add('add');
  }

  // Del button disabled when built or nothing selected
  document.getElementById('delItemBtn').disabled = !sel || !!sel.built;

  // Facilities buttons & count pills
  const shaftBtn = document.getElementById('shaftBtn');
  const hasShaft = (activeTier === -1 || activeTier === -2) && !!getShaftOn(activeTier);
  shaftBtn.classList.toggle('active', hasShaft);
  shaftBtn.disabled = (activeTier !== -1 && activeTier !== -2);
  document.getElementById('shaftPill').textContent = hasShaft ? (getShaftOn(activeTier).built ? 'Built' : 'On') : '-1/-2';

  const corrCount = getCorridorsOn(activeTier).length;
  const corrBtn = document.getElementById('corridorBtn');
  corrBtn.classList.toggle('corridor-active', corrCount > 0);
  document.getElementById('corridorPill').textContent = String(corrCount);

  const wcHere = state.washrooms.find(w => w.tier === activeTier);
  const wcAllowed = activeTier === 0 || getPlatformsOn(activeTier).length > 0;
  const wcBtn = document.getElementById('wcBtn');
  wcBtn.classList.toggle('active', Boolean(wcHere));
  wcBtn.disabled = (wcHere ? wcHere.built : !wcAllowed);
  document.getElementById('wcPill').textContent = wcHere ? (wcHere.built ? 'Built' : 'On') : (wcAllowed ? '0/1' : '—');

  const shopBtn = document.getElementById('shopBtn');
  shopBtn.classList.toggle('shop-active', state.shopDrawerOpen || state.retailSpaces.length > 0);
  document.getElementById('shopPill').textContent = `${state.retailSpaces.length}/${MAX_RETAIL_BAYS}`;

  renderShopDrawer(activeTier);

  // Save Build button & live cost badge state
  const saveBtn = document.getElementById('saveBuildBtn');
  const costBadge = document.getElementById('draftCostBadge');
  const summary = getDraftSummary();
  const draftCost = computeDraftCost();
  if (costBadge) {
    costBadge.textContent = formatDraftCostCompact(draftCost);
    costBadge.classList.toggle('has-cost', draftCost > 0);
  }
  if (summary.newCount === 0) {
    saveBtn.disabled = true;
    saveBtn.textContent = 'Save Build';
    saveBtn.classList.remove('pending-warn');
  } else if (summary.unconfirmedCount > 0 || summary.invalidCount > 0) {
    saveBtn.disabled = false;
    saveBtn.textContent = `Save (${summary.newCount})`;
    saveBtn.classList.add('pending-warn');
  } else {
    saveBtn.disabled = false;
    saveBtn.textContent = `Save Build (${summary.newCount})`;
    saveBtn.classList.remove('pending-warn');
  }

  // D-pad & Rotate gating
  const canMove =
    sel &&
    (state.selectedType === 'platform' || state.selectedType === 'corridor') &&
    !selLocked;
  ['padN', 'padE', 'padS', 'padW'].forEach(id => {
    document.getElementById(id).disabled = !canMove;
  });
  document.getElementById('padRot').disabled = !(sel && state.selectedType === 'platform' && !selLocked);

  // Status Pill
  const pill = document.getElementById('statusPill');
  const statusText = document.getElementById('statusText');

  let invalidMsg = null;
  for (const p of state.platforms) {
    const v = validatePlatform(p);
    if (!v.valid) { invalidMsg = `Tier ${tierLabel(p.tier)}: ${v.reason}`; break; }
  }
  if (!invalidMsg) {
    for (const c of state.corridors) {
      const v = validateCorridor(c);
      if (!v.valid) { invalidMsg = `Corridor (${tierLabel(c.tier)}): ${v.reason}`; break; }
    }
  }

  pill.classList.remove('invalid', 'aligned');
  if (invalidMsg) {
    pill.classList.add('invalid');
    statusText.innerHTML = `<strong>Invalid</strong> · ${invalidMsg}`;
  } else {
    const tierTxt = state.focusTier === 'all'
      ? 'All Tiers'
      : `Tier ${tierLabel(Number(state.focusTier))} (${TIER_META[String(state.focusTier)].name})`;

    if (sel) {
      const label =
        state.selectedType === 'platform' ? `${sel.mode} (${sel.layout === 'centre' ? 'Centre' : 'Side'})`
        : state.selectedType === 'shaft' ? '1×1 Elevator'
        : state.selectedType === 'corridor' ? '1×1 Corridor'
        : state.selectedType === 'washroom' ? 'WC Bay'
        : `${sel.shortLabel || 'Shop Bay'}`;

      if (sel.built) {
        statusText.innerHTML = `<strong>${tierTxt}</strong> · ${label} (Built · locked)`;
      } else if ((state.selectedType === 'platform' || state.selectedType === 'corridor') && sel.confirmed) {
        statusText.innerHTML = `<strong>${tierTxt}</strong> · ${label} · Double-tap to move`;
      } else if (state.selectedType === 'platform') {
        const val = validatePlatform(sel);
        if (val.aligned) {
          pill.classList.add('aligned');
          statusText.innerHTML = `<strong>${tierTxt}</strong> · ${label} · <span class="aligned-tag">Aligned with track</span>`;
        } else {
          statusText.innerHTML = `<strong>${tierTxt}</strong> · ${label} · Tap ✓ Set when ready`;
        }
      } else {
        statusText.innerHTML = `<strong>${tierTxt}</strong> · ${label} selected`;
      }
    } else {
      const cap = state.focusTier === 'all' ? '' : ` · Plats ${getPlatformsOn(activeTier).length}/${getMaxPlatforms(activeTier)}`;
      statusText.innerHTML = `<strong>${tierTxt}</strong>${cap} · Tap + Add to build`;
    }
  }

  requestRender();
}

// Event listeners
document.getElementById('stationNameInput').addEventListener('input', (e) => {
  if (ctxPayload) ctxPayload.stationName = e.target.value;
});

document.querySelectorAll('#layerSelector .seg-btn').forEach(btn => {
  btn.addEventListener('click', () => setFocusTier(btn.dataset.tier));
});

document.querySelectorAll('#modeSelector .seg-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    state.activeMode = btn.dataset.mode;
    const sel = getSelectedItem();
    if (sel && state.selectedType === 'platform' && !sel.built && !sel.confirmed) {
      sel.mode = state.activeMode;
    }
    syncUI();
  });
});

document.querySelectorAll('#layoutSelector .seg-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    state.activeLayout = btn.dataset.layout;
    const sel = getSelectedItem();
    if (sel && state.selectedType === 'platform' && !sel.built && !sel.confirmed) {
      sel.layout = state.activeLayout;
    }
    syncUI();
  });
});

document.getElementById('camSnapBtn').addEventListener('click', () => {
  cam.targetYaw += Math.PI / 4;
  syncUI();
});

document.getElementById('saveBuildBtn').addEventListener('click', saveBuild);

const RESET_BANTER_LINES = [
  'Scrap these unsigned blueprints? Are you just going to let the engineers enjoy their coffee in peace?',
  'Toss the whole draft in the shredder? Bold move – the tunnel boring machine was just stretching.',
  "Wipe all unsaved changes? The clipboard's feelings are about to be hurt.",
  'Cancel everything on the drawing board? Somewhere, a transit planner just sighed softly.'
];

const explodeSlider = document.getElementById('explodeSlider');
explodeSlider.addEventListener('input', () => {
  cam.explode = parseFloat(explodeSlider.value);
  document.getElementById('explodeVal').textContent = `${cam.explode.toFixed(1)}×`;
  requestRender();
});

document.getElementById('padN').addEventListener('click', () => shiftSelected(0, -1));
document.getElementById('padE').addEventListener('click', () => shiftSelected(1, 0));
document.getElementById('padS').addEventListener('click', () => shiftSelected(0, 1));
document.getElementById('padW').addEventListener('click', () => shiftSelected(-1, 0));
document.getElementById('padRot').addEventListener('click', rotateSelectedPlatform);

document.getElementById('addPlatBtn').addEventListener('click', handlePrimaryAddOrSet);
document.getElementById('delItemBtn').addEventListener('click', deleteSelected);

document.getElementById('shaftBtn').addEventListener('click', toggleShaft);
document.getElementById('corridorBtn').addEventListener('click', addCorridor);
document.getElementById('wcBtn').addEventListener('click', () => toggleWashroomOnTier(getActiveEditTier()));

const infoBtn = document.getElementById('facInfoBtn');
const infoPop = document.getElementById('facInfoPopover');
const ctrlInfoBtn = document.getElementById('ctrlInfoBtn');
const ctrlInfoPop = document.getElementById('ctrlInfoPopover');
const resetPop = document.getElementById('resetConfirmPopover');
const resetBanterText = document.getElementById('resetBanterText');

const closeAllPopovers = () => {
  state.infoOpen = false;
  infoPop.classList.remove('open');
  infoBtn.setAttribute('aria-expanded', 'false');
  ctrlInfoPop.classList.remove('open');
  ctrlInfoBtn.setAttribute('aria-expanded', 'false');
  resetPop.classList.remove('open');
};

const toggleInfo = (force) => {
  const next = typeof force === 'boolean' ? force : !state.infoOpen;
  closeAllPopovers();
  if (next) {
    state.infoOpen = true;
    infoPop.classList.add('open');
    infoBtn.setAttribute('aria-expanded', 'true');
    if (state.shopDrawerOpen) {
      state.shopDrawerOpen = false;
      document.getElementById('shopDrawer').classList.remove('open');
    }
  }
};

const toggleCtrlInfo = (force) => {
  const isOpen = ctrlInfoPop.classList.contains('open');
  const next = typeof force === 'boolean' ? force : !isOpen;
  closeAllPopovers();
  if (next) {
    ctrlInfoPop.classList.add('open');
    ctrlInfoBtn.setAttribute('aria-expanded', 'true');
    if (state.shopDrawerOpen) {
      state.shopDrawerOpen = false;
      document.getElementById('shopDrawer').classList.remove('open');
    }
  }
};

document.getElementById('resetBtn').addEventListener('click', () => {
  const summary = getDraftSummary();
  if (summary.newCount === 0) {
    showToast('Nothing unsaved to scrap – engineers remain caffeinated');
    return;
  }
  const alreadyOpen = resetPop.classList.contains('open');
  closeAllPopovers();
  if (!alreadyOpen) {
    resetBanterText.textContent = RESET_BANTER_LINES[Math.floor(Math.random() * RESET_BANTER_LINES.length)];
    resetPop.classList.add('open');
  }
});
document.getElementById('resetCancelBtn').addEventListener('click', () => resetPop.classList.remove('open'));
document.getElementById('resetCloseX').addEventListener('click', () => resetPop.classList.remove('open'));
document.getElementById('resetConfirmBtn').addEventListener('click', () => {
  resetPop.classList.remove('open');
  resetDraftState(false);
});

document.getElementById('shopBtn').addEventListener('click', () => {
  state.shopDrawerOpen = !state.shopDrawerOpen;
  if (state.shopDrawerOpen) closeAllPopovers();
  syncUI();
});
document.getElementById('shopDrawerClose').addEventListener('click', () => {
  state.shopDrawerOpen = false;
  syncUI();
});

infoBtn.addEventListener('click', () => toggleInfo());
document.getElementById('facInfoClose').addEventListener('click', () => toggleInfo(false));
ctrlInfoBtn.addEventListener('click', () => toggleCtrlInfo());
document.getElementById('ctrlInfoClose').addEventListener('click', () => toggleCtrlInfo(false));

window.addEventListener('keydown', (e) => {
  if (document.activeElement === document.getElementById('stationNameInput')) return;
  if (e.key === 'ArrowUp') { e.preventDefault(); const v = getScreenArrowVector('up'); shiftSelected(v.dx, v.dy); }
  if (e.key === 'ArrowDown') { e.preventDefault(); const v = getScreenArrowVector('down'); shiftSelected(v.dx, v.dy); }
  if (e.key === 'ArrowLeft') { e.preventDefault(); const v = getScreenArrowVector('left'); shiftSelected(v.dx, v.dy); }
  if (e.key === 'ArrowRight') { e.preventDefault(); const v = getScreenArrowVector('right'); shiftSelected(v.dx, v.dy); }
  if (e.key === 'r' || e.key === 'R') rotateSelectedPlatform();
  if (e.key === 'Enter') handlePrimaryAddOrSet();
  if (e.key === 'Escape') { closeAllPopovers(); state.shopDrawerOpen = false; syncUI(); }
  if (e.key === 'Delete' || e.key === 'Backspace') deleteSelected();
});

window.addEventListener('resize', () => {
  resizeCanvas();
  requestRender();
});

resizeCanvas();
loadStationPayload(MOCK_STATION_PAYLOAD);
