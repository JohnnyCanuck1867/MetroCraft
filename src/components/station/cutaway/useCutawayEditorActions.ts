import { Dispatch, MutableRefObject, SetStateAction, useCallback } from 'react';
import { PlatformTier, Station } from '../../../types/game';
import { formatStationLcdName, formatStationListName } from '../../../engine/naming/facilityNaming';
import { convertCutawayDraftsToWorld } from './cutawayAdapter';
import {
  canAddShaft,
  cutawayTierLabel,
  getAnchorSourceTier,
  getMaxPlatforms,
  getMissingSupportShaftTiers,
  getPlatformsOn,
  getShaftOn,
  getValidAnchorTiles,
  inCutawayBounds,
  validateCorridor,
  validatePlatform,
} from './cutawayRules';
import {
  computeCutawayDraftCost,
  computeRetailBaySlots,
  computeWcSlots,
  findBestPlatformPlacement,
  formatDraftCostCompact,
  getDraftSummary,
  hasBuiltDependentOnTierRemoval,
  runDeletionCascade,
  syncBaysToPlatforms,
} from './cutawayAmenities';
import {
  CUTAWAY_CENTER,
  CUTAWAY_GRID,
  CutawayLayout,
  CutawayMode,
  CutawayPayload,
  CutawayState,
  MAX_CORRIDOR_CHAIN,
  MAX_RETAIL_BAYS,
} from './cutawayTypes';
import {
  CutawayCommitPayload,
  createInitialCutawayState,
  getSelectedItem,
} from './cutawayUiHelpers';
import {
  CutawayAutoElevPrompt,
  CutawayPopoverId,
  CutawayStationIssue,
} from './cutawayEditorHeader';

export function computeCutawayStationIssues(
  state: CutawayState,
  payload: CutawayPayload,
  unconfirmedCount: number
): CutawayStationIssue[] {
  const list: CutawayStationIssue[] = [];
  if (unconfirmedCount > 0) {
    list.push({
      key: 'unconfirmed',
      level: 'block',
      text: `${unconfirmedCount} draft${unconfirmedCount === 1 ? '' : 's'} waiting for ✓ Place or Del`,
    });
  }
  for (const p of state.platforms) {
    const v = validatePlatform(state, payload, p);
    if (!v.valid) {
      list.push({
        key: `plat-${p.id}`,
        level: 'block',
        text: `${cutawayTierLabel(p.tier)} ${p.mode} platform: ${v.reason || 'invalid placement'}`,
      });
    }
  }
  for (const c of state.corridors) {
    const v = validateCorridor(state, payload, c);
    if (!v.valid) {
      list.push({
        key: `corr-${c.id}`,
        level: 'block',
        text: `${cutawayTierLabel(c.tier)} corridor: ${v.reason || 'invalid placement'}`,
      });
    }
  }
  for (const t of [-2, -3] as const) {
    const hasPlat = state.platforms.some((p) => p.tier === t);
    if (!hasPlat) continue;
    const missing = getMissingSupportShaftTiers(state, payload, t);
    if (missing && missing.length > 0) {
      list.push({
        key: `shaft-${t}`,
        level: 'block',
        text: `${cutawayTierLabel(t)} needs an Elevator on ${missing.map((mt) => cutawayTierLabel(mt)).join(' & ')}`,
      });
    }
  }
  return list;
}

interface UseCutawayEditorActionsArgs {
  stateRef: MutableRefObject<CutawayState>;
  payloadRef: MutableRefObject<CutawayPayload>;
  setState: Dispatch<SetStateAction<CutawayState>>;
  setStationName: Dispatch<SetStateAction<string>>;
  setIsProtoName: Dispatch<SetStateAction<boolean>>;
  setAutoElevPrompt: Dispatch<SetStateAction<CutawayAutoElevPrompt | null>>;
  setOpenPopover: Dispatch<SetStateAction<CutawayPopoverId>>;
  autoElevPrompt: CutawayAutoElevPrompt | null;
  activeEditTier: PlatformTier;
  isSelectedUnconfirmed: boolean;
  draftSummaryNewCount: number;
  draftSummaryUnconfirmedCount: number;
  existingStation: Station | null;
  stationName: string;
  isProtoName: boolean;
  payloadStationName: string;
  sx: number;
  sy: number;
  showToast: (msg: string, durationMs?: number) => void;
  onCommit: (payload: CutawayCommitPayload) => void;
  onSwitchProjectStation?: (stationId: string) => void;
  onCancel: () => void;
}

export function useCutawayEditorActions({
  stateRef,
  payloadRef,
  setState,
  setStationName,
  setIsProtoName,
  setAutoElevPrompt,
  setOpenPopover,
  autoElevPrompt,
  activeEditTier,
  isSelectedUnconfirmed,
  draftSummaryNewCount,
  draftSummaryUnconfirmedCount,
  existingStation,
  stationName,
  isProtoName,
  payloadStationName,
  sx,
  sy,
  showToast,
  onCommit,
  onSwitchProjectStation,
  onCancel,
}: UseCutawayEditorActionsArgs) {
  const handleConfirmSelectedDraft = useCallback(() => {
    const cur = stateRef.current;
    const sel = getSelectedItem(cur);
    if (!sel || sel.built) return;
    if (cur.selectedType === 'platform') {
      const p = cur.platforms.find((x) => x.id === sel.id);
      if (!p || p.confirmed) return;
      const val = validatePlatform(cur, payloadRef.current, p);
      if (!val.valid) {
        showToast(`Cannot set: ${val.reason}`);
        return;
      }
      setState((prev) => {
        const nextPlats = prev.platforms.map((x) =>
          x.id === p.id ? { ...x, confirmed: true } : x
        );
        return syncBaysToPlatforms({ ...prev, platforms: nextPlats }, payloadRef.current).nextState;
      });
      showToast(
        val.aligned
          ? 'Platform set – aligned with track · double-tap to move'
          : 'Platform set – double-tap to move'
      );
    } else if (cur.selectedType === 'corridor') {
      const c = cur.corridors.find((x) => x.id === sel.id);
      if (!c || c.confirmed) return;
      const val = validateCorridor(cur, payloadRef.current, c);
      if (!val.valid) {
        showToast(`Cannot set: ${val.reason}`);
        return;
      }
      setState((prev) => ({
        ...prev,
        corridors: prev.corridors.map((x) => (x.id === c.id ? { ...x, confirmed: true } : x)),
      }));
      showToast('Corridor set – double-tap to move');
    }
  }, [payloadRef, setState, showToast, stateRef]);

  const handleAddPlatform = useCallback(
    (modeOverride?: CutawayMode) => {
      const cur = stateRef.current;
      const targetMode = modeOverride ?? cur.activeMode;
      const tier: PlatformTier = cur.focusTier !== 'all' ? cur.focusTier : activeEditTier;
      const maxCap = getMaxPlatforms(cur, tier);
      const count = getPlatformsOn(cur, tier).length;
      if ((tier === -1 || tier === -2) && getShaftOn(cur, tier)) {
        showToast(`Remove Tier ${cutawayTierLabel(tier)} Elevator first`);
        return;
      }
      if (count >= maxCap) {
        if (maxCap === 0) {
          const missing = getMissingSupportShaftTiers(cur, payloadRef.current, tier);
          const msg = `Tier ${cutawayTierLabel(tier)} needs platform, elevator, or corridor on ${cutawayTierLabel(getAnchorSourceTier(tier))}`;
          if (missing) {
            setAutoElevPrompt({ targetTier: tier, missingTiers: missing });
            showToast(msg, 6000);
          } else {
            setAutoElevPrompt(null);
            showToast(msg);
          }
        } else {
          setAutoElevPrompt(null);
          showToast(`Tier ${cutawayTierLabel(tier)} is at capacity (${count}/${maxCap})`);
        }
        return;
      }
      setAutoElevPrompt(null);

      const best = findBestPlatformPlacement(
        cur,
        payloadRef.current,
        tier,
        targetMode,
        cur.activeLayout
      );
      const id = `draft-plat-${Date.now()}-${cur.nextId}`;
      const plat = best
        ? { ...best, id, built: false, confirmed: false }
        : {
            id,
            tier,
            mode: targetMode,
            layout: cur.activeLayout,
            x: Math.max(
              0,
              Math.min(CUTAWAY_GRID - 3, (getValidAnchorTiles(cur, tier)[0]?.[0] ?? 3) - 1)
            ),
            y: getValidAnchorTiles(cur, tier)[0]?.[1] ?? 3,
            orientation: 'H' as const,
            built: false,
            confirmed: false,
          };
      setState((prev) =>
        syncBaysToPlatforms(
          {
            ...prev,
            activeMode: targetMode,
            focusTier: tier,
            platforms: [...prev.platforms, plat],
            selectedId: id,
            selectedType: 'platform',
            nextId: prev.nextId + 1,
          },
          payloadRef.current
        ).nextState
      );
      const val = validatePlatform({ ...cur, platforms: [...cur.platforms, plat] }, payloadRef.current, plat);
      showToast(
        best
          ? val.aligned
            ? `Added ${plat.mode} – aligned with track · tap ✓ Place`
            : `Added ${plat.mode} (${plat.layout}) on ${cutawayTierLabel(tier)} · tap ✓ Place`
          : val.reason || 'Adjust placement with D-pad'
      );
    },
    [activeEditTier, payloadRef, setAutoElevPrompt, setState, showToast, stateRef]
  );

  const handlePrimaryAddOrSet = useCallback(() => {
    if (isSelectedUnconfirmed) handleConfirmSelectedDraft();
    else handleAddPlatform();
  }, [handleAddPlatform, handleConfirmSelectedDraft, isSelectedUnconfirmed]);

  const handleAddCorridor = useCallback(() => {
    const cur = stateRef.current;
    const tier: PlatformTier = cur.focusTier !== 'all' ? cur.focusTier : activeEditTier;
    let best: { x: number; y: number; score: number } | null = null;
    for (let x = 0; x < CUTAWAY_GRID; x++) {
      for (let y = 0; y < CUTAWAY_GRID; y++) {
        const res = validateCorridor(cur, payloadRef.current, {
          id: '__corr',
          tier,
          x,
          y,
          built: false,
          confirmed: false,
        });
        if (res.valid && res.dist !== null) {
          const score =
            res.dist * 10 + Math.abs(x - CUTAWAY_CENTER.x) + Math.abs(y - CUTAWAY_CENTER.y);
          if (!best || score < best.score) best = { x, y, score };
        }
      }
    }
    if (!best) {
      showToast(
        `No open corridor tile on Tier ${cutawayTierLabel(tier)} (max ${MAX_CORRIDOR_CHAIN}-tile chain)`
      );
      return;
    }
    const id = `draft-corr-${Date.now()}-${cur.nextId}`;
    setState((prev) => ({
      ...prev,
      focusTier: tier,
      corridors: [
        ...prev.corridors,
        { id, tier, x: best!.x, y: best!.y, built: false, confirmed: false },
      ],
      selectedId: id,
      selectedType: 'corridor',
      nextId: prev.nextId + 1,
    }));
    showToast(`Corridor placed on ${cutawayTierLabel(tier)} – move or tap ✓ Place`);
  }, [activeEditTier, payloadRef, setState, showToast, stateRef]);

  const handleToggleShaft = useCallback(() => {
    const cur = stateRef.current;
    const tier = cur.focusTier !== 'all' ? cur.focusTier : activeEditTier;
    if (tier !== -1 && tier !== -2) {
      showToast('Elevators allowed only on Tier -1 or -2');
      return;
    }
    const existing = getShaftOn(cur, tier);
    if (existing) {
      if (existing.built) {
        showToast('Built elevator is locked');
        return;
      }
      const depErr = hasBuiltDependentOnTierRemoval(cur, tier, 'shaft', existing.id);
      if (depErr) {
        showToast(depErr);
        return;
      }
      setState((prev) => {
        const res = runDeletionCascade(
          {
            ...prev,
            shafts: prev.shafts.filter((s) => s.id !== existing.id),
            selectedId: prev.selectedId === existing.id ? null : prev.selectedId,
            selectedType: prev.selectedId === existing.id ? null : prev.selectedType,
          },
          payloadRef.current
        );
        if (res.removedCount > 0) showToast(`Elevator removed (cascaded ${res.removedCount})`);
        else showToast(`Tier ${cutawayTierLabel(tier)} elevator removed`);
        return res.nextState;
      });
      return;
    }
    const check = canAddShaft(cur, payloadRef.current, tier);
    if (!check.ok) {
      showToast(check.reason);
      return;
    }
    const id = `draft-shaft-${Date.now()}-${cur.nextId}`;
    setState((prev) => ({
      ...prev,
      focusTier: tier,
      shafts: [
        ...prev.shafts,
        { id, tier, x: CUTAWAY_CENTER.x, y: CUTAWAY_CENTER.y, built: false, confirmed: true },
      ],
      selectedId: id,
      selectedType: 'shaft',
      nextId: prev.nextId + 1,
    }));
    showToast(`1×1 Elevator placed on ${cutawayTierLabel(tier)}`);
  }, [activeEditTier, payloadRef, setState, showToast, stateRef]);

  const handleAutoPlaceElevators = useCallback(() => {
    if (!autoElevPrompt) return;
    const { targetTier, missingTiers } = autoElevPrompt;
    setAutoElevPrompt(null);
    const cur = stateRef.current;
    let nextId = cur.nextId;
    const now = Date.now();
    const addedShafts = missingTiers
      .filter((t) => !getShaftOn(cur, t))
      .map((t) => ({
        id: `draft-shaft-${now}-${nextId++}`,
        tier: t,
        x: CUTAWAY_CENTER.x,
        y: CUTAWAY_CENTER.y,
        built: false,
        confirmed: true,
      }));
    const withShafts: CutawayState = {
      ...cur,
      shafts: [...cur.shafts, ...addedShafts],
      nextId,
    };
    const best = findBestPlatformPlacement(
      withShafts,
      payloadRef.current,
      targetTier,
      cur.activeMode,
      cur.activeLayout
    );
    const platId = `draft-plat-${now}-${nextId++}`;
    const anchors = getValidAnchorTiles(withShafts, targetTier);
    const plat = best
      ? { ...best, id: platId, built: false, confirmed: false }
      : {
          id: platId,
          tier: targetTier,
          mode: cur.activeMode,
          layout: cur.activeLayout,
          x: Math.max(0, Math.min(CUTAWAY_GRID - 3, (anchors[0]?.[0] ?? 3) - 1)),
          y: anchors[0]?.[1] ?? 3,
          orientation: 'H' as const,
          built: false,
          confirmed: false,
        };
    const synced = syncBaysToPlatforms(
      {
        ...withShafts,
        focusTier: targetTier,
        platforms: [...withShafts.platforms, plat],
        selectedId: platId,
        selectedType: 'platform',
        nextId,
      },
      payloadRef.current
    ).nextState;
    setState(synced);
    const labels = missingTiers.map((t) => cutawayTierLabel(t)).join(' & ');
    showToast(
      `Added Elevator on ${labels} + ${plat.mode} platform on ${cutawayTierLabel(targetTier)} · tap ✓ Place`
    );
  }, [autoElevPrompt, payloadRef, setAutoElevPrompt, setState, showToast, stateRef]);

  const handleToggleWc = useCallback(
    (tier: PlatformTier) => {
      const cur = stateRef.current;
      const spec = computeWcSlots(cur, payloadRef.current).find((s) => s.tier === tier);
      const existing = cur.washrooms.find((w) => w.tier === tier);
      if (existing) {
        if (existing.built) {
          showToast(`Built WC on Tier ${cutawayTierLabel(tier)} is locked`);
          return;
        }
        setState((prev) => ({
          ...prev,
          washrooms: prev.washrooms.filter((w) => w.id !== existing.id),
          selectedId: prev.selectedId === existing.id ? null : prev.selectedId,
          selectedType: prev.selectedId === existing.id ? null : prev.selectedType,
        }));
        showToast(`Draft WC removed from Tier ${cutawayTierLabel(tier)}`);
        return;
      }
      if (!spec) {
        showToast(`Tier ${cutawayTierLabel(tier)} needs a platform before adding WC`);
        return;
      }
      const id = `draft-wc-${Date.now()}-${cur.nextId}`;
      setState((prev) => ({
        ...prev,
        washrooms: [...prev.washrooms, { id, tier, x: spec.x, y: spec.y, built: false }],
        selectedId: id,
        selectedType: 'washroom',
        nextId: prev.nextId + 1,
      }));
      showToast(`WC added on Tier ${cutawayTierLabel(tier)}`);
    },
    [payloadRef, setState, showToast, stateRef]
  );

  const handleToggleRetail = useCallback(
    (slotKey: string) => {
      const cur = stateRef.current;
      const spec = computeRetailBaySlots(cur, payloadRef.current).find((s) => s.slotKey === slotKey);
      const existing = cur.retailSpaces.find((r) => r.slotKey === slotKey);
      if (existing) {
        if (existing.built) {
          showToast('Built Shop bay is locked');
          return;
        }
        setState((prev) => ({
          ...prev,
          retailSpaces: prev.retailSpaces.filter((r) => r.id !== existing.id),
          selectedId: prev.selectedId === existing.id ? null : prev.selectedId,
          selectedType: prev.selectedId === existing.id ? null : prev.selectedType,
        }));
        showToast(`Removed ${spec?.shortLabel || 'Shop'} bay`);
        return;
      }
      if (!spec) return;
      if (spec.blocked) {
        showToast(`Bay blocked: ${spec.blockReason}`);
        return;
      }
      if (cur.retailSpaces.length >= MAX_RETAIL_BAYS) {
        showToast(`Max ${MAX_RETAIL_BAYS} retail bays per station`);
        return;
      }
      const id = `draft-shop-${Date.now()}-${cur.nextId}`;
      setState((prev) => ({
        ...prev,
        retailSpaces: [
          ...prev.retailSpaces,
          {
            id,
            slotKey: spec.slotKey,
            tier: spec.tier,
            x: spec.x,
            y: spec.y,
            label: spec.label,
            shortLabel: spec.shortLabel,
            isSameLevelTransfer: spec.isSameLevelTransfer,
            built: false,
          },
        ],
        selectedId: id,
        selectedType: 'retail',
        nextId: prev.nextId + 1,
      }));
      showToast(`${spec.shortLabel} placed (${cur.retailSpaces.length + 1}/${MAX_RETAIL_BAYS})`);
    },
    [payloadRef, setState, showToast, stateRef]
  );

  const handleDeleteSelected = useCallback(() => {
    const cur = stateRef.current;
    const sel = getSelectedItem(cur);
    if (!sel) {
      showToast('Select a draft item first');
      return;
    }
    if (sel.built) {
      showToast('Built item is locked – cannot delete');
      return;
    }
    if (cur.selectedType === 'platform' || cur.selectedType === 'shaft') {
      const depErr = hasBuiltDependentOnTierRemoval(cur, sel.tier, cur.selectedType, sel.id);
      if (depErr) {
        showToast(depErr);
        return;
      }
    }
    setState((prev) => {
      const next: CutawayState = {
        ...prev,
        platforms:
          prev.selectedType === 'platform'
            ? prev.platforms.filter((x) => x.id !== sel.id)
            : prev.platforms,
        shafts:
          prev.selectedType === 'shaft'
            ? prev.shafts.filter((x) => x.id !== sel.id)
            : prev.shafts,
        corridors:
          prev.selectedType === 'corridor'
            ? prev.corridors.filter((x) => x.id !== sel.id)
            : prev.corridors,
        washrooms:
          prev.selectedType === 'washroom'
            ? prev.washrooms.filter((x) => x.id !== sel.id)
            : prev.washrooms,
        retailSpaces:
          prev.selectedType === 'retail'
            ? prev.retailSpaces.filter((x) => x.id !== sel.id)
            : prev.retailSpaces,
        selectedId: null,
        selectedType: null,
      };
      const res = runDeletionCascade(next, payloadRef.current);
      showToast(
        res.removedCount > 0
          ? `Removed + cascaded ${res.removedCount} dependent item(s)`
          : 'Draft removed'
      );
      return res.nextState;
    });
  }, [payloadRef, setState, showToast, stateRef]);

  const handleShiftWorldDir = useCallback(
    (dx: number, dy: number) => {
      const cur = stateRef.current;
      const sel = getSelectedItem(cur);
      if (!sel) {
        showToast('Tap a platform or corridor to move');
        return;
      }
      if (sel.built) {
        showToast('Built item is locked');
        return;
      }
      if (cur.selectedType === 'shaft') {
        showToast('Elevator is anchored at (3,3)');
        return;
      }
      if (cur.selectedType === 'washroom' || cur.selectedType === 'retail') {
        showToast('WC & Shop bays use predetermined slots');
        return;
      }
      if ('confirmed' in sel && sel.confirmed) {
        showToast('Double-tap to unlock before moving');
        return;
      }
      if (cur.selectedType === 'platform') {
        setState((prev) => {
          const p = prev.platforms.find((x) => x.id === sel.id);
          if (!p) return prev;
          const maxX = p.orientation === 'H' ? CUTAWAY_GRID - 3 : CUTAWAY_GRID - 1;
          const maxY = p.orientation === 'V' ? CUTAWAY_GRID - 3 : CUTAWAY_GRID - 1;
          const nx = p.x + dx;
          const ny = p.y + dy;
          if (nx < 0 || nx > maxX || ny < 0 || ny > maxY) {
            showToast('Grid boundary reached');
            return prev;
          }
          const nextPlats = prev.platforms.map((x) =>
            x.id === p.id ? { ...x, x: nx, y: ny } : x
          );
          return syncBaysToPlatforms({ ...prev, platforms: nextPlats }, payloadRef.current)
            .nextState;
        });
      } else if (cur.selectedType === 'corridor') {
        setState((prev) => {
          const c = prev.corridors.find((x) => x.id === sel.id);
          if (!c) return prev;
          const nx = c.x + dx;
          const ny = c.y + dy;
          if (!inCutawayBounds(nx, ny)) {
            showToast('Grid boundary reached');
            return prev;
          }
          return {
            ...prev,
            corridors: prev.corridors.map((x) => (x.id === c.id ? { ...x, x: nx, y: ny } : x)),
          };
        });
      }
    },
    [payloadRef, setState, showToast, stateRef]
  );

  const handleRotateSelectedPlatform = useCallback(() => {
    const cur = stateRef.current;
    const sel = getSelectedItem(cur);
    if (!sel || cur.selectedType !== 'platform') {
      showToast('Select a platform to rotate 90°');
      return;
    }
    if (sel.built) {
      showToast('Built platform is locked');
      return;
    }
    if ('confirmed' in sel && sel.confirmed) {
      showToast('Double-tap to unlock before rotating');
      return;
    }
    setState((prev) => {
      const nextPlats = prev.platforms.map((p) => {
        if (p.id !== sel.id) return p;
        if (p.orientation === 'H') {
          const cx = p.x + 1;
          const cy = p.y;
          return {
            ...p,
            orientation: 'V' as const,
            x: Math.max(0, Math.min(CUTAWAY_GRID - 1, cx)),
            y: Math.max(0, Math.min(CUTAWAY_GRID - 3, cy - 1)),
          };
        }
        const cx = p.x;
        const cy = p.y + 1;
        return {
          ...p,
          orientation: 'H' as const,
          x: Math.max(0, Math.min(CUTAWAY_GRID - 3, cx - 1)),
          y: Math.max(0, Math.min(CUTAWAY_GRID - 1, cy)),
        };
      });
      return syncBaysToPlatforms({ ...prev, platforms: nextPlats }, payloadRef.current).nextState;
    });
  }, [payloadRef, setState, showToast, stateRef]);

  const handleSaveBuild = useCallback(
    (closeAfterSave: boolean, nextSwitchStationId?: string) => {
      const cur = stateRef.current;
      const summary = getDraftSummary(cur, payloadRef.current);
      if (summary.invalidCount > 0) {
        showToast(`Fix ${summary.invalidCount} invalid item(s) before saving`);
        return;
      }
      if (summary.unconfirmedCount > 0) {
        showToast(`Confirm (✓ Place) or remove ${summary.unconfirmedCount} draft(s) first`);
        return;
      }
      if (closeAfterSave && summary.newCount === 0 && !existingStation) {
        if (cur.platforms.length === 0) {
          showToast('Add at least one platform before saving');
          return;
        }
      }
      const world = convertCutawayDraftsToWorld(
        sx,
        sy,
        cur.platforms,
        cur.shafts,
        cur.corridors,
        cur.washrooms,
        cur.retailSpaces,
        existingStation
      );
      const trimmedName = stationName.trim() || payloadStationName;
      const savedListName =
        isProtoName || trimmedName === formatStationLcdName(payloadStationName)
          ? formatStationListName(trimmedName)
          : trimmedName;
      onCommit({
        ...world,
        stationName: savedListName,
        nameIsAuto: isProtoName,
        newCount: summary.newCount,
        costLabel: formatDraftCostCompact(computeCutawayDraftCost(cur)),
        closeAfterSave,
      });
      if (nextSwitchStationId && onSwitchProjectStation) {
        onSwitchProjectStation(nextSwitchStationId);
      }
    },
    [
      existingStation,
      isProtoName,
      onCommit,
      onSwitchProjectStation,
      payloadRef,
      payloadStationName,
      showToast,
      stateRef,
      stationName,
      sx,
      sy,
    ]
  );

  const handleResetConfirm = useCallback(() => {
    setState(createInitialCutawayState(payloadRef.current));
    setStationName(payloadRef.current.stationName);
    setIsProtoName(payloadRef.current.isProtoName);
    setOpenPopover(null);
    showToast('Draft reset to saved layout');
  }, [payloadRef, setIsProtoName, setOpenPopover, setState, setStationName, showToast]);

  const handleAttemptExit = useCallback(() => {
    if (draftSummaryUnconfirmedCount > 0 || draftSummaryNewCount > 0) {
      setOpenPopover('exit');
      return;
    }
    onCancel();
  }, [draftSummaryNewCount, draftSummaryUnconfirmedCount, onCancel, setOpenPopover]);

  const setMode = useCallback(
    (mode: CutawayMode) => {
      setState((prev) => ({
        ...prev,
        activeMode: mode,
        platforms:
          prev.selectedType === 'platform' && prev.selectedId
            ? prev.platforms.map((p) =>
                p.id === prev.selectedId && !p.built && !p.confirmed ? { ...p, mode } : p
              )
            : prev.platforms,
      }));
    },
    [setState]
  );

  const setLayout = useCallback(
    (layout: CutawayLayout) => {
      setState((prev) => ({
        ...prev,
        activeLayout: layout,
        platforms:
          prev.selectedType === 'platform' && prev.selectedId
            ? prev.platforms.map((p) =>
                p.id === prev.selectedId && !p.built && !p.confirmed ? { ...p, layout } : p
              )
            : prev.platforms,
      }));
    },
    [setState]
  );

  return {
    handleConfirmSelectedDraft,
    handleAddPlatform,
    handlePrimaryAddOrSet,
    handleAddCorridor,
    handleToggleShaft,
    handleAutoPlaceElevators,
    handleToggleWc,
    handleToggleRetail,
    handleDeleteSelected,
    handleShiftWorldDir,
    handleRotateSelectedPlatform,
    handleSaveBuild,
    handleResetConfirm,
    handleAttemptExit,
    setMode,
    setLayout,
  };
}
