import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  ChevronLeft,
  ChevronRight,
  Map as MapIcon,
  RotateCcw,
  RotateCw,
  Trash2,
} from 'lucide-react';
import { ActiveTool, GameState, PlatformTier } from '../../../types/game';
import { ConsoleInfoKey } from '../../console/ConsolePrimitives';
import {
  buildCutawayPayloadFromGameState,
  convertCutawayDraftsToWorld,
} from './cutawayAdapter';
import { formatStationLcdName, formatStationListName } from '../../../engine/naming/facilityNaming';
import { getCutawayMetrics, screenToTile } from './cutawayPrimitives';
import { renderCutawayScene } from './cutawayRenderer';
import {
  canAddShaft,
  computeCutawayDraftCost,
  computeRetailBaySlots,
  computeWcSlots,
  cutawayTierLabel,
  findBestPlatformPlacement,
  formatDraftCostCompact,
  getAnchorSourceTier,
  getDraftSummary,
  getMaxPlatforms,
  getMissingSupportShaftTiers,
  getPlatformsOn,
  getShaftOn,
  getValidAnchorTiles,
  hasBuiltDependentOnTierRemoval,
  inCutawayBounds,
  runDeletionCascade,
  syncBaysToPlatforms,
  validateCorridor,
  validatePlatform,
} from './cutawayRules';
import {
  CUTAWAY_CENTER,
  CUTAWAY_GRID,
  CutawayCamera,
  CutawayFocusTier,
  CutawayHitRegion,
  CutawayLayout,
  CutawayMode,
  CutawayState,
  DOUBLE_TAP_MS,
  MAX_CORRIDOR_CHAIN,
  MAX_RETAIL_BAYS,
} from './cutawayTypes';
import {
  createInitialCutawayState,
  CutawayCommitPayload,
  getProjectDraftStations,
  getSelectedItem,
  hitTestRegions,
  pickResetLine,
} from './cutawayUiHelpers';

interface CutawayStationEditorProps {
  gameState: GameState;
  tool: Extract<ActiveTool, { kind: 'edit_station_box' }>;
  isDrafting: boolean;
  inlineToast?: string | null;
  onCommit: (payload: CutawayCommitPayload) => void;
  onSwitchProjectStation?: (stationId: string) => void;
  onCancel: () => void;
}

export const CutawayStationEditor: React.FC<CutawayStationEditorProps> = ({
  gameState,
  tool,
  isDrafting,
  inlineToast,
  onCommit,
  onSwitchProjectStation,
  onCancel,
}) => {
  const existingStation = useMemo(
    () => (tool.stationId ? gameState.stations.find((s) => s.id === tool.stationId) || null : null),
    [gameState.stations, tool.stationId]
  );

  const projectStations = useMemo(
    () => (isDrafting ? getProjectDraftStations(gameState) : []),
    [gameState, isDrafting]
  );
  const currentProjectIdx = useMemo(
    () => (tool.stationId ? projectStations.findIndex((s) => s.id === tool.stationId) : -1),
    [projectStations, tool.stationId]
  );

  const payload = useMemo(
    () =>
      buildCutawayPayloadFromGameState(
        gameState,
        existingStation,
        tool.sx,
        tool.sy,
        tool.draftPlatforms,
        tool.draftShafts,
        tool.draftCorridors || [],
        tool.draftRetail || [],
        tool.draftWashrooms || [],
        tool.stationName,
        tool.nameIsAuto
      ),
    [
      existingStation,
      gameState,
      tool.draftCorridors,
      tool.draftPlatforms,
      tool.draftRetail,
      tool.draftShafts,
      tool.draftWashrooms,
      tool.nameIsAuto,
      tool.stationName,
      tool.sx,
      tool.sy,
    ]
  );

  const [state, setState] = useState<CutawayState>(() => createInitialCutawayState(payload));
  const [stationName, setStationName] = useState<string>(payload.stationName);
  const [isProtoName, setIsProtoName] = useState<boolean>(payload.isProtoName);
  const [explode, setExplode] = useState<number>(1.0);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [autoElevPrompt, setAutoElevPrompt] = useState<{
    targetTier: PlatformTier;
    missingTiers: (-1 | -2)[];
  } | null>(null);
  const [openPopover, setOpenPopover] = useState<
    null | 'controls' | 'rules' | 'reset' | 'exit' | 'shops' | 'issues'
  >(null);
  const [resetPromptText, setResetPromptText] = useState<string>(pickResetLine);
  const [camYawRad, setCamYawRad] = useState<number>(-Math.PI / 4);
  const explodeTrackRef = useRef<HTMLDivElement | null>(null);
  const explodeDraggingRef = useRef<boolean>(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const sizeRef = useRef<{ vw: number; vh: number }>({ vw: 800, vh: 600 });
  const hitRegionsRef = useRef<CutawayHitRegion[]>([]);
  const camRef = useRef<CutawayCamera>({
    yaw: -Math.PI / 4,
    targetYaw: -Math.PI / 4,
    pitch: 0.56,
    zoom: 1.0,
    explode: 1.0,
  });
  const stateRef = useRef<CutawayState>(state);
  const payloadRef = useRef(payload);
  const rafRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const lastTapRef = useRef<{ time: number; id: string | null }>({ time: 0, id: null });
  const pinchRef = useRef<{ dist: number; zoom: number } | null>(null);
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pointerDownRef = useRef<{ x: number; y: number; moved: boolean } | null>(null);

  stateRef.current = state;
  payloadRef.current = payload;

  // Reset local editor draft whenever station target changes (e.g. via project stepper)
  const stationKey = `${tool.stationId ?? 'new'}:${tool.sx},${tool.sy}`;
  const prevStationKeyRef = useRef(stationKey);
  useEffect(() => {
    if (prevStationKeyRef.current !== stationKey) {
      prevStationKeyRef.current = stationKey;
      setState((prev) => ({
        ...createInitialCutawayState(payload),
        focusTier: prev.focusTier,
      }));
      setStationName(payload.stationName);
      setIsProtoName(payload.isProtoName);
      setAutoElevPrompt(null);
      setOpenPopover(null);
    }
  }, [payload, stationKey]);

  const showToast = useCallback((msg: string, durationMs = 2600) => {
    setToastMsg(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToastMsg(null);
      setAutoElevPrompt(null);
    }, durationMs);
  }, []);

  useEffect(() => {
    if (inlineToast) showToast(inlineToast);
  }, [inlineToast, showToast]);

  useEffect(
    () => () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    },
    []
  );

  const scheduleRender = useCallback(() => {
    if (rafRef.current !== null) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const cam = camRef.current;
      const diff = cam.targetYaw - cam.yaw;
      if (Math.abs(diff) > 0.0005) {
        cam.yaw += diff * 0.2;
      } else {
        cam.yaw = cam.targetYaw;
      }
      setCamYawRad(cam.yaw);

      hitRegionsRef.current = renderCutawayScene(
        ctx,
        sizeRef.current.vw,
        sizeRef.current.vh,
        stateRef.current,
        payloadRef.current,
        cam
      );

      if (Math.abs(cam.targetYaw - cam.yaw) > 0.0005) {
        scheduleRender();
      }
    });
  }, []);

  useEffect(() => {
    camRef.current.explode = explode;
    scheduleRender();
  }, [explode, scheduleRender]);

  useEffect(() => {
    scheduleRender();
  }, [state, payload, scheduleRender]);

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;
    const updateSize = () => {
      const rect = wrap.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const vw = Math.max(300, rect.width);
      const vh = Math.max(300, rect.height);
      sizeRef.current = { vw, vh };
      canvas.width = Math.round(vw * dpr);
      canvas.height = Math.round(vh * dpr);
      const ctx = canvas.getContext('2d');
      if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      scheduleRender();
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(wrap);
    return () => ro.disconnect();
  }, [scheduleRender]);

  const activeEditTier: PlatformTier = useMemo(() => {
    if (state.focusTier !== 'all') return state.focusTier;
    const sel = getSelectedItem(state);
    if (sel) return sel.tier;
    return 0;
  }, [state]);

  const selectedItem = useMemo(() => getSelectedItem(state), [state]);
  const isSelectedUnconfirmed = Boolean(
    selectedItem &&
      (state.selectedType === 'platform' || state.selectedType === 'corridor') &&
      !selectedItem.built &&
      !('confirmed' in selectedItem && selectedItem.confirmed)
  );
  const draftSummary = useMemo(() => getDraftSummary(state, payload), [state, payload]);
  const stationIssues = useMemo(() => {
    const list: { key: string; level: 'block' | 'warn'; text: string }[] = [];
    if (draftSummary.unconfirmedCount > 0) {
      list.push({
        key: 'unconfirmed',
        level: 'block',
        text: `${draftSummary.unconfirmedCount} draft${draftSummary.unconfirmedCount === 1 ? '' : 's'} waiting for ✓ Place or Del`,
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
  }, [draftSummary.unconfirmedCount, payload, state]);
  const draftCost = useMemo(() => computeCutawayDraftCost(state), [state]);
  const costLabel = formatDraftCostCompact(draftCost);
  const retailSlots = useMemo(() => computeRetailBaySlots(state, payload), [state, payload]);
  const wcSlots = useMemo(() => computeWcSlots(state, payload), [state, payload]);
  const activeTierHasWc = state.washrooms.some((w) => w.tier === activeEditTier);
  const activeTierCanWc = wcSlots.some((s) => s.tier === activeEditTier);
  const activeTierHasShaft = Boolean(getShaftOn(state, activeEditTier));

  const setFocusTier = useCallback((val: CutawayFocusTier) => {
    setState((prev) => {
      const sel = getSelectedItem(prev);
      const dropSel = sel && val !== 'all' && sel.tier !== val;
      return {
        ...prev,
        focusTier: val,
        selectedId: dropSel ? null : prev.selectedId,
        selectedType: dropSel ? null : prev.selectedType,
      };
    });
  }, []);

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
  }, [showToast]);

  const handleAddPlatform = useCallback((modeOverride?: CutawayMode) => {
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
  }, [activeEditTier, showToast]);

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
  }, [activeEditTier, showToast]);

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
  }, [activeEditTier, showToast]);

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
  }, [autoElevPrompt, showToast]);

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
    [showToast]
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
    [showToast]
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
  }, [showToast]);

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
    [showToast]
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
  }, [showToast]);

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
        tool.sx,
        tool.sy,
        cur.platforms,
        cur.shafts,
        cur.corridors,
        cur.washrooms,
        cur.retailSpaces,
        existingStation
      );
      const trimmedName = stationName.trim() || payload.stationName;
      const savedListName =
        isProtoName || trimmedName === formatStationLcdName(payload.stationName)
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
      payload.stationName,
      showToast,
      stationName,
      tool.sx,
      tool.sy,
    ]
  );

  const handleResetConfirm = useCallback(() => {
    setState(createInitialCutawayState(payloadRef.current));
    setStationName(payloadRef.current.stationName);
    setIsProtoName(payloadRef.current.isProtoName);
    setOpenPopover(null);
    showToast('Draft reset to saved layout');
  }, [showToast]);

  const handleAttemptExit = useCallback(() => {
    if (draftSummary.unconfirmedCount > 0 || draftSummary.newCount > 0) {
      setOpenPopover('exit');
      return;
    }
    onCancel();
  }, [draftSummary.newCount, draftSummary.unconfirmedCount, onCancel]);

  const handleTapAt = useCallback(
    (clientX: number, clientY: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const x = clientX - rect.left;
      const y = clientY - rect.top;
      const hit = hitTestRegions(hitRegionsRef.current, x, y);
      const now = performance.now();

      if (hit) {
        if (hit.type === 'badge') {
          setFocusTier(stateRef.current.focusTier === hit.tier ? 'all' : hit.tier);
          return;
        }
        if (hit.type === 'ghost-retail' && hit.slotKey) {
          handleToggleRetail(hit.slotKey);
          return;
        }
        if (hit.type === 'ghost-wc') {
          handleToggleWc(hit.tier);
          return;
        }
        if (hit.id) {
          const isDouble =
            lastTapRef.current.id === hit.id && now - lastTapRef.current.time <= DOUBLE_TAP_MS;
          lastTapRef.current = { time: now, id: hit.id };
          setState((prev) => {
            if (isDouble && (hit.type === 'platform' || hit.type === 'corridor')) {
              if (hit.type === 'platform') {
                const p = prev.platforms.find((o) => o.id === hit.id);
                if (p && !p.built && p.confirmed) {
                  showToast('Platform unlocked – tap tile or use D-pad to move');
                  return {
                    ...prev,
                    platforms: prev.platforms.map((o) =>
                      o.id === hit.id ? { ...o, confirmed: false } : o
                    ),
                    selectedId: hit.id!,
                    selectedType: 'platform',
                    focusTier: hit.tier,
                  };
                }
              } else {
                const c = prev.corridors.find((o) => o.id === hit.id);
                if (c && !c.built && c.confirmed) {
                  showToast('Corridor unlocked – tap tile or use D-pad to move');
                  return {
                    ...prev,
                    corridors: prev.corridors.map((o) =>
                      o.id === hit.id ? { ...o, confirmed: false } : o
                    ),
                    selectedId: hit.id!,
                    selectedType: 'corridor',
                    focusTier: hit.tier,
                  };
                }
              }
            }
            return {
              ...prev,
              selectedId: hit.id!,
              selectedType: hit.type as CutawayState['selectedType'],
              focusTier: hit.tier,
            };
          });
          return;
        }
      }

      // Empty tile tap moves an unlocked selected platform or corridor on the focused tier
      const cur = stateRef.current;
      const sel = getSelectedItem(cur);
      if (
        sel &&
        !sel.built &&
        'confirmed' in sel &&
        !sel.confirmed &&
        (cur.selectedType === 'platform' || cur.selectedType === 'corridor')
      ) {
        const m = getCutawayMetrics(sizeRef.current.vw, sizeRef.current.vh, camRef.current);
        const tile = screenToTile(x, y, sel.tier, m);
        if (tile) {
          if (cur.selectedType === 'platform') {
            setState((prev) => {
              const p = prev.platforms.find((o) => o.id === sel.id);
              if (!p) return prev;
              const nx = Math.max(
                0,
                Math.min(
                  p.orientation === 'H' ? CUTAWAY_GRID - 3 : CUTAWAY_GRID - 1,
                  p.orientation === 'H' ? tile.x - 1 : tile.x
                )
              );
              const ny = Math.max(
                0,
                Math.min(
                  p.orientation === 'V' ? CUTAWAY_GRID - 3 : CUTAWAY_GRID - 1,
                  p.orientation === 'V' ? tile.y - 1 : tile.y
                )
              );
              return syncBaysToPlatforms(
                {
                  ...prev,
                  platforms: prev.platforms.map((o) =>
                    o.id === p.id ? { ...o, x: nx, y: ny } : o
                  ),
                },
                payloadRef.current
              ).nextState;
            });
          } else {
            setState((prev) => ({
              ...prev,
              corridors: prev.corridors.map((o) =>
                o.id === sel.id ? { ...o, x: tile.x, y: tile.y } : o
              ),
            }));
          }
          return;
        }
      }

      setState((prev) => ({ ...prev, selectedId: null, selectedType: null }));
    },
    [handleToggleRetail, handleToggleWc, setFocusTier, showToast]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (activePointersRef.current.size === 2) {
      const pts = Array.from(activePointersRef.current.values());
      pinchRef.current = {
        dist: Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y),
        zoom: camRef.current.zoom,
      };
      pointerDownRef.current = null;
    } else if (activePointersRef.current.size === 1) {
      pointerDownRef.current = { x: e.clientX, y: e.clientY, moved: false };
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!activePointersRef.current.has(e.pointerId)) return;
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (activePointersRef.current.size === 2 && pinchRef.current) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const ratio = dist / Math.max(20, pinchRef.current.dist);
      camRef.current.zoom = Math.max(0.65, Math.min(2.1, pinchRef.current.zoom * ratio));
      scheduleRender();
      return;
    }
    if (pointerDownRef.current) {
      if (Math.hypot(e.clientX - pointerDownRef.current.x, e.clientY - pointerDownRef.current.y) > 8) {
        pointerDownRef.current.moved = true;
      }
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const down = pointerDownRef.current;
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size < 2) pinchRef.current = null;
    if (down && !down.moved && activePointersRef.current.size === 0) {
      handleTapAt(e.clientX, e.clientY);
    }
    if (activePointersRef.current.size === 0) pointerDownRef.current = null;
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    const factor = e.deltaY > 0 ? 0.92 : 1.08;
    camRef.current.zoom = Math.max(0.65, Math.min(2.1, camRef.current.zoom * factor));
    scheduleRender();
  };

  const setMode = (mode: CutawayMode) => {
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
  };

  const setLayout = (layout: CutawayLayout) => {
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
  };

  const handleStepProject = (delta: -1 | 1) => {
    if (projectStations.length < 2 || currentProjectIdx < 0) return;
    const nextIdx = (currentProjectIdx + delta + projectStations.length) % projectStations.length;
    const target = projectStations[nextIdx];
    if (!target) return;
    handleSaveBuild(false, target.id);
  };

  const rotateView45 = () => {
    camRef.current.targetYaw += Math.PI / 4;
    scheduleRender();
  };

  const lrtColor = payload.modeColors.LRT || '#22d3ee';
  const subColor = payload.modeColors.SUB || '#facc15';

  return (
    <div
      ref={wrapRef}
      className="fixed inset-0 z-50 overflow-hidden select-none text-slate-100"
      style={{
        background:
          'radial-gradient(circle at 50% 42%, #131c2b 0%, #090e17 60%, #05080f 100%)',
      }}
    >
      <canvas
        ref={canvasRef}
        className="w-full h-full block touch-none"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onWheel={handleWheel}
      />

      {/* Single-Row Compact Top Console Strip */}
      <div className="pointer-events-none fixed top-0 inset-x-0 z-20 p-1.5 sm:p-2">
        <div className="pointer-events-auto flex items-center gap-1 rounded-xl border border-zinc-950/90 bg-gradient-to-b from-[#2a313c]/95 to-[#181d25]/95 px-1.5 py-1 shadow-[0_6px_20px_rgba(0,0,0,0.58),inset_0_1px_0_rgba(255,255,255,0.1)] overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => {
              setResetPromptText(pickResetLine());
              setOpenPopover((v) => (v === 'reset' ? null : 'reset'));
            }}
            className="min-h-[30px] px-2 rounded-md border border-rose-500/45 bg-[#36161b] hover:bg-[#4a1c24] text-[10px] font-bold text-rose-200 cursor-pointer shrink-0"
          >
            Reset
          </button>

          {projectStations.length > 1 && currentProjectIdx >= 0 && (
            <div className="flex items-center rounded-md border border-zinc-900 bg-[#10151d] shrink-0">
              <button
                type="button"
                onClick={() => handleStepProject(-1)}
                aria-label="Previous project station"
                className="p-0.5 text-slate-300 hover:text-white cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <span className="font-lcd text-[9.5px] font-bold text-slate-300 tabular-nums">
                {currentProjectIdx + 1}/{projectStations.length}
              </span>
              <button
                type="button"
                onClick={() => handleStepProject(1)}
                aria-label="Next project station"
                className="p-0.5 text-slate-300 hover:text-white cursor-pointer"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <div className="min-w-[84px] flex-1 max-w-[260px] flex items-center rounded-md border border-zinc-950 bg-[#0b1410] px-1.5 shadow-[inset_0_2px_6px_rgba(0,0,0,0.9)]">
            <input
              type="text"
              value={stationName}
              onChange={(e) => {
                setStationName(e.target.value);
                setIsProtoName(false);
              }}
              aria-label="Station name"
              className={`w-full min-w-0 bg-transparent text-center font-lcd text-[11px] sm:text-[12px] font-bold py-0.5 outline-none ${
                isProtoName ? 'text-[#fb923c]' : 'text-[#7dff9b]'
              }`}
              style={{
                textShadow: isProtoName
                  ? '0 0 8px rgba(251,146,60,0.45)'
                  : '0 0 8px rgba(125,255,155,0.45)',
              }}
              placeholder={payload.stationName}
            />
          </div>

          <button
            type="button"
            onClick={() => setFocusTier('all')}
            className={`min-h-[30px] px-1.5 rounded-md text-[10px] font-extrabold border cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
              state.focusTier === 'all'
                ? 'bg-sky-400 text-slate-950 border-sky-200'
                : 'bg-[#1e2530] text-slate-200 border-slate-700 hover:text-white'
            }`}
            title="View All Layers"
          >
            <span className="sm:hidden">All</span>
            <span className="hidden sm:inline">View All Layers</span>
          </button>

          <span
            className="inline-flex items-center rounded-md border border-zinc-950 bg-[#0b1410] px-1.5 py-1 font-lcd text-[9.5px] font-bold text-amber-300 tabular-nums whitespace-nowrap shrink-0"
            title="Estimated upgrade cost"
          >
            {costLabel}
          </span>

          <div className="flex rounded-md overflow-hidden border border-slate-700 bg-[#10151d] shrink-0">
            {(['side', 'centre'] as CutawayLayout[]).map((lay) => {
              const active =
                selectedItem && state.selectedType === 'platform' && 'layout' in selectedItem
                  ? selectedItem.layout === lay
                  : state.activeLayout === lay;
              return (
                <button
                  key={lay}
                  type="button"
                  onClick={() => setLayout(lay)}
                  className={`px-1.5 py-1 text-[9.5px] font-bold capitalize cursor-pointer ${
                    active ? 'bg-slate-200 text-slate-950' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {lay === 'centre' ? 'Ctr' : 'Side'}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={rotateView45}
            className="min-h-[30px] px-1.5 rounded-md border border-slate-700 bg-[#1e2530] hover:bg-[#2a3342] text-[10px] font-bold text-slate-200 inline-flex items-center gap-0.5 cursor-pointer shrink-0"
            title="Rotate view 45°"
          >
            <RotateCw className="w-3 h-3" />
            <span className="hidden sm:inline">45°</span>
          </button>

          <button
            type="button"
            onClick={() => setOpenPopover((v) => (v === 'issues' ? null : 'issues'))}
            aria-label={
              stationIssues.length > 0
                ? `${stationIssues.length} station issue(s) to address`
                : 'All station checks clear'
            }
            title={
              stationIssues.length > 0
                ? `${stationIssues.length} issue(s) to address`
                : 'All station checks clear'
            }
            className={`min-h-[30px] px-1.5 rounded-md border text-[10px] font-extrabold inline-flex items-center gap-0.5 cursor-pointer shrink-0 transition-colors ${
              stationIssues.length > 0
                ? openPopover === 'issues'
                  ? 'bg-sky-500 text-slate-950 border-sky-200'
                  : 'bg-[#0f2438] text-sky-300 border-sky-400/70 hover:bg-[#173652]'
                : openPopover === 'issues'
                  ? 'bg-emerald-500 text-slate-950 border-emerald-200'
                  : 'bg-[#0f291e] text-emerald-300 border-emerald-400/65 hover:bg-[#163d2d]'
            }`}
          >
            {stationIssues.length > 0 ? (
              <>
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span className="tabular-nums">{stationIssues.length}</span>
              </>
            ) : (
              <Check className="w-3.5 h-3.5 shrink-0" />
            )}
          </button>

          <ConsoleInfoKey
            open={openPopover === 'controls'}
            onClick={() => setOpenPopover((v) => (v === 'controls' ? null : 'controls'))}
            ariaLabel="Cutaway controls help"
            className="min-w-[28px] min-h-[28px] shrink-0"
          />

          <button
            type="button"
            onClick={handleAttemptExit}
            className="min-h-[30px] px-1.5 rounded-md border border-slate-600 bg-[#1e2530] hover:bg-[#2a3342] text-[10px] font-bold text-slate-200 inline-flex items-center gap-1 cursor-pointer shrink-0"
            title="Return to map"
            aria-label="Return to map"
          >
            <MapIcon className="w-3 h-3" />
            <span className="hidden sm:inline">Map</span>
          </button>

          <button
            type="button"
            onClick={() => handleSaveBuild(true)}
            className="min-h-[30px] px-2 rounded-md border border-emerald-400/60 bg-gradient-to-b from-emerald-500 to-emerald-700 hover:from-emerald-400 hover:to-emerald-600 text-[10.5px] font-extrabold text-emerald-50 shadow-[0_2px_8px_rgba(16,185,129,0.35)] cursor-pointer shrink-0"
          >
            Save
          </button>
        </div>
      </div>

      {/* Transient Toast (+ optional one-tap Auto-Place Elevator + Platform action) */}
      {toastMsg && (
        <div className="fixed top-[58px] left-1/2 -translate-x-1/2 z-30 max-w-[92vw] px-3 py-1.5 rounded-lg border border-sky-400/50 bg-[#0d1624]/95 text-[11.5px] font-bold text-sky-100 shadow-lg text-center flex flex-col items-center gap-1.5 pointer-events-auto">
          <span>{toastMsg}</span>
          {autoElevPrompt && (
            <button
              type="button"
              onClick={handleAutoPlaceElevators}
              className="px-2.5 py-1 rounded-md border border-sky-300/80 bg-sky-500 hover:bg-sky-400 text-[10.5px] font-extrabold text-slate-950 cursor-pointer"
            >
              Add Elevator{autoElevPrompt.missingTiers.length > 1 ? 's' : ''} ({autoElevPrompt.missingTiers.map((t) => cutawayTierLabel(t)).join(' & ')}) + Platform ({cutawayTierLabel(autoElevPrompt.targetTier)})
            </button>
          )}
        </div>
      )}

      {/* Right Vertical Pointer-Capture Explode Rail */}
      <div className="fixed right-2 sm:right-3.5 top-1/2 -translate-y-1/2 z-20 flex flex-col items-center gap-1.5">
        <span className="text-[9px] font-extrabold uppercase tracking-wider text-slate-400">
          Explode
        </span>
        <div
          ref={explodeTrackRef}
          role="slider"
          aria-label="Tier explode spacing"
          aria-valuemin={0.45}
          aria-valuemax={1.65}
          aria-valuenow={Number(explode.toFixed(2))}
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
              setExplode((v) => Math.min(1.65, +(v + 0.05).toFixed(2)));
            } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
              setExplode((v) => Math.max(0.45, +(v - 0.05).toFixed(2)));
            }
          }}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            explodeDraggingRef.current = true;
            const rect = e.currentTarget.getBoundingClientRect();
            const frac = 1 - Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
            setExplode(+(0.45 + frac * (1.65 - 0.45)).toFixed(2));
          }}
          onPointerMove={(e) => {
            if (!explodeDraggingRef.current) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const frac = 1 - Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
            setExplode(+(0.45 + frac * (1.65 - 0.45)).toFixed(2));
          }}
          onPointerUp={(e) => {
            explodeDraggingRef.current = false;
            try {
              e.currentTarget.releasePointerCapture(e.pointerId);
            } catch {
              // ignore if already released
            }
          }}
          onPointerCancel={() => {
            explodeDraggingRef.current = false;
          }}
          className="relative h-[160px] w-10 flex items-center justify-center touch-none cursor-ns-resize select-none"
        >
          <div className="w-2 h-[144px] rounded-full bg-slate-800/90 border border-slate-600/60 overflow-hidden relative">
            <div
              className="absolute inset-x-0 bottom-0 bg-sky-400"
              style={{ height: `${((explode - 0.45) / (1.65 - 0.45)) * 100}%` }}
            />
          </div>
          <div
            className="absolute left-1/2 -translate-x-1/2 w-5 h-5 rounded-full bg-sky-300 border-2 border-slate-950 shadow-[0_2px_8px_rgba(56,189,248,0.55)] pointer-events-none"
            style={{
              bottom: `calc(${((explode - 0.45) / (1.65 - 0.45)) * 144}px - 2px)`,
            }}
          />
        </div>
      </div>

      {/* Lower-Left Upright World-Aligned Compass D-Pad (North arrow matches compass cyan) */}
      {(() => {
        const cosY = Math.cos(camYawRad);
        const sinY = Math.sin(camYawRad);
        const padSize = 114;
        const center = padSize / 2;
        const radiusX = 40;
        const radiusY = 34;
        const cardinals = [
          { key: 'N', dx: 0, dy: -1, isNorth: true },
          { key: 'E', dx: 1, dy: 0, isNorth: false },
          { key: 'S', dx: 0, dy: 1, isNorth: false },
          { key: 'W', dx: -1, dy: 0, isNorth: false },
        ] as const;
        return (
          <div
            className="fixed left-2.5 sm:left-4 bottom-[112px] sm:bottom-[92px] z-20"
            style={{ width: padSize, height: padSize }}
          >
            {/* Subtle compass ring backdrop */}
            <div className="pointer-events-none absolute inset-[10px] rounded-full border border-slate-500/30 bg-[#0b121e]/55" />

            {cardinals.map((c) => {
              const rx = c.dx * cosY - c.dy * sinY;
              const ry = c.dx * sinY + c.dy * cosY;
              const left = center + rx * radiusX;
              const top = center + ry * radiusY;
              const arrowDeg = (Math.atan2(ry * 0.72, rx) * 180) / Math.PI + 90;
              return (
                <button
                  key={c.key}
                  type="button"
                  onClick={() => handleShiftWorldDir(c.dx, c.dy)}
                  aria-label={`Shift ${c.key === 'N' ? 'North' : c.key === 'S' ? 'South' : c.key === 'E' ? 'East' : 'West'}`}
                  style={{
                    left: `${left}px`,
                    top: `${top}px`,
                    transform: 'translate(-50%, -50%)',
                  }}
                  className={`absolute w-[34px] h-[34px] rounded-full border flex items-center justify-center cursor-pointer transition-colors shadow-md ${
                    c.isNorth
                      ? 'border-cyan-300/90 bg-[#082c38]/95 hover:bg-[#0d4252] text-cyan-200 shadow-[0_0_10px_rgba(34,211,238,0.35)]'
                      : 'border-slate-500/75 bg-[#1a2230]/92 hover:bg-[#273347] text-slate-100'
                  }`}
                >
                  <svg
                    viewBox="0 0 16 16"
                    className="w-3.5 h-3.5"
                    style={{ transform: `rotate(${arrowDeg.toFixed(1)}deg)` }}
                    aria-hidden="true"
                  >
                    <polygon
                      points="8,2 13,12 8,9.5 3,12"
                      fill={c.isNorth ? '#22d3ee' : 'currentColor'}
                      stroke={c.isNorth ? '#e0f2fe' : 'none'}
                      strokeWidth={c.isNorth ? 0.9 : 0}
                    />
                  </svg>
                </button>
              );
            })}

            <button
              type="button"
              onClick={handleRotateSelectedPlatform}
              aria-label="Rotate platform 90 degrees"
              title="Rotate platform 90°"
              style={{
                left: `${center}px`,
                top: `${center}px`,
                transform: 'translate(-50%, -50%)',
              }}
              className="absolute w-[34px] h-[34px] rounded-full border border-sky-400/70 bg-[#0d2438]/95 hover:bg-[#133654] text-sky-200 cursor-pointer flex items-center justify-center shadow-md"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })()}

      {/* Compact Bottom Action & Facilities Console */}
      <div className="pointer-events-none fixed bottom-0 inset-x-0 z-20 p-1.5 sm:p-2 flex justify-center">
        <div className="pointer-events-auto flex items-stretch gap-1.5 rounded-xl border border-zinc-950/90 bg-gradient-to-b from-[#252c36]/95 to-[#141922]/95 p-1.5 shadow-[0_-6px_24px_rgba(0,0,0,0.58),inset_0_1px_0_rgba(255,255,255,0.08)] max-w-full">
          {/* Compact LRT / SUB Stack (tap to add when no unconfirmed draft is selected) */}
          <div className="flex flex-col gap-1 shrink-0">
            {(['LRT', 'SUB'] as CutawayMode[]).map((m) => {
              const active = state.activeMode === m;
              const col = m === 'LRT' ? lrtColor : subColor;
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    if (isSelectedUnconfirmed) setMode(m);
                    else handleAddPlatform(m);
                  }}
                  title={
                    isSelectedUnconfirmed
                      ? `Switch selected draft to ${m}`
                      : `Add ${m} platform on current tier`
                  }
                  className="min-w-[48px] min-h-[26px] flex-1 px-1.5 py-0.5 rounded-md text-[10px] font-extrabold border cursor-pointer whitespace-nowrap"
                  style={{
                    backgroundColor: active ? col : '#121822',
                    color: active ? '#071018' : col,
                    borderColor: active ? '#f8fafc' : col,
                  }}
                >
                  {isSelectedUnconfirmed ? m : `+${m}`}
                </button>
              );
            })}
          </div>

          {/* Primary +Add / ✓ Place & Del */}
          <div className="flex flex-col gap-1 shrink-0">
            <button
              type="button"
              onClick={handlePrimaryAddOrSet}
              className={`min-w-[70px] min-h-[26px] flex-1 px-2 py-0.5 rounded-md text-[10.5px] font-extrabold border cursor-pointer whitespace-nowrap ${
                isSelectedUnconfirmed
                  ? 'bg-emerald-500 text-slate-950 border-emerald-200 hover:bg-emerald-400'
                  : 'bg-sky-400 text-slate-950 border-sky-200 hover:bg-sky-300'
              }`}
            >
              {isSelectedUnconfirmed ? '✓ Place' : '+ Add'}
            </button>
            <button
              type="button"
              onClick={handleDeleteSelected}
              className="min-w-[70px] min-h-[26px] flex-1 px-2 py-0.5 rounded-md text-[10px] font-bold border border-rose-500/45 bg-[#32151a] hover:bg-[#471c24] text-rose-200 inline-flex items-center justify-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-2.5 h-2.5" />
              <span>Del</span>
            </button>
          </div>

          {/* Compact Facilities Strip + Inline Layout Rules (i) */}
          <div className="flex items-stretch gap-1 min-w-0">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 min-w-0">
              <button
                type="button"
                onClick={handleToggleShaft}
                className={`min-h-[26px] px-2 py-0.5 rounded-md text-[10px] font-bold border cursor-pointer whitespace-nowrap ${
                  activeTierHasShaft
                    ? 'bg-blue-500 text-white border-blue-200'
                    : 'bg-[#1a2230] text-slate-200 border-slate-700 hover:bg-[#253042]'
                }`}
              >
                Elevator
              </button>
              <button
                type="button"
                onClick={handleAddCorridor}
                className="min-h-[26px] px-2 py-0.5 rounded-md text-[10px] font-bold border border-emerald-500/45 bg-[#10261f] text-emerald-200 hover:bg-[#16382d] cursor-pointer whitespace-nowrap"
              >
                Corridor
              </button>
              <button
                type="button"
                onClick={() => handleToggleWc(activeEditTier)}
                className={`min-h-[26px] px-2 py-0.5 rounded-md text-[10px] font-bold border cursor-pointer whitespace-nowrap ${
                  activeTierHasWc
                    ? 'bg-cyan-600 text-white border-cyan-200'
                    : activeTierCanWc
                      ? 'bg-[#132630] text-cyan-200 border-cyan-600/50 hover:bg-[#1a3442]'
                      : 'bg-[#161c26] text-slate-500 border-slate-800'
                }`}
              >
                WC
              </button>
              <button
                type="button"
                onClick={() => setOpenPopover((v) => (v === 'shops' ? null : 'shops'))}
                className={`min-h-[26px] px-2 py-0.5 rounded-md text-[10px] font-bold border cursor-pointer whitespace-nowrap ${
                  openPopover === 'shops'
                    ? 'bg-amber-500 text-slate-950 border-amber-200'
                    : 'bg-[#2a1f10] text-amber-200 border-amber-500/45 hover:bg-[#3a2b14]'
                }`}
              >
                Shop ({state.retailSpaces.length}/{MAX_RETAIL_BAYS})
              </button>
            </div>
            <ConsoleInfoKey
              open={openPopover === 'rules'}
              onClick={() => setOpenPopover((v) => (v === 'rules' ? null : 'rules'))}
              ariaLabel="Layout rules help"
              className="self-center shrink-0 min-w-[26px] min-h-[26px]"
            />
          </div>
        </div>
      </div>

      {/* Inline Popovers (no window.confirm / window.alert) */}
      {openPopover === 'reset' && (
        <div className="fixed top-[62px] left-3 z-40 w-[290px] max-w-[92vw] rounded-xl border border-rose-400/55 bg-[#181318]/98 p-3 shadow-2xl space-y-2.5">
          <p className="text-[12px] leading-snug text-rose-100 font-medium">{resetPromptText}</p>
          <div className="flex items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setOpenPopover(null)}
              className="px-2.5 py-1 rounded-md border border-slate-600 bg-[#1e2530] text-[11px] font-bold text-slate-200 cursor-pointer"
            >
              Keep editing
            </button>
            <button
              type="button"
              onClick={handleResetConfirm}
              className="px-2.5 py-1 rounded-md border border-rose-400/70 bg-rose-600 hover:bg-rose-500 text-[11px] font-extrabold text-white cursor-pointer"
            >
              Reset draft
            </button>
          </div>
        </div>
      )}

      {openPopover === 'exit' && (
        <div className="fixed top-[98px] right-3 z-40 w-[280px] max-w-[92vw] rounded-xl border border-amber-400/55 bg-[#1a1812]/98 p-3 shadow-2xl space-y-2.5">
          <p className="text-[12px] leading-snug text-amber-100 font-medium">
            Leave without saving {draftSummary.newCount} draft change
            {draftSummary.newCount === 1 ? '' : 's'}?
          </p>
          <div className="flex items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setOpenPopover(null)}
              className="px-2.5 py-1 rounded-md border border-slate-600 bg-[#1e2530] text-[11px] font-bold text-slate-200 cursor-pointer"
            >
              Stay
            </button>
            <button
              type="button"
              onClick={onCancel}
              className="px-2.5 py-1 rounded-md border border-rose-400/70 bg-rose-600 hover:bg-rose-500 text-[11px] font-extrabold text-white cursor-pointer"
            >
              Discard &amp; Map
            </button>
          </div>
        </div>
      )}

      {openPopover === 'issues' && (
        <div className="fixed top-[54px] right-3 z-40 w-[300px] max-w-[92vw] rounded-xl border border-sky-400/50 bg-[#0d1824]/98 p-3 shadow-2xl space-y-2 text-[11px] text-slate-200">
          <div className="flex items-center justify-between font-extrabold">
            <span className={stationIssues.length > 0 ? 'text-sky-300' : 'text-emerald-300'}>
              {stationIssues.length > 0
                ? `Checklist (${stationIssues.length} to address)`
                : 'Station Checks Clear'}
            </span>
            <button
              type="button"
              onClick={() => setOpenPopover(null)}
              className="text-slate-400 hover:text-white cursor-pointer"
            >
              ✕
            </button>
          </div>
          {stationIssues.length === 0 ? (
            <div className="flex items-center gap-1.5 text-emerald-200">
              <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>All drafts placed, aligned, and shaft-supported. Ready to save!</span>
            </div>
          ) : (
            <ul className="space-y-1.5">
              {stationIssues.map((iss) => (
                <li
                  key={iss.key}
                  className="flex items-start gap-1.5 rounded-lg border border-sky-500/25 bg-slate-950/60 px-2 py-1.5 text-[10.5px] leading-snug"
                >
                  <AlertCircle className="w-3.5 h-3.5 text-amber-300 shrink-0 mt-0.5" />
                  <span>{iss.text}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {openPopover === 'controls' && (
        <div className="fixed top-[98px] right-3 z-40 w-[290px] max-w-[92vw] rounded-xl border border-teal-400/50 bg-[#0e1a1e]/98 p-3 shadow-2xl space-y-1.5 text-[11px] text-slate-200">
          <div className="flex items-center justify-between font-extrabold text-teal-300">
            <span>Controls</span>
            <button
              type="button"
              onClick={() => setOpenPopover(null)}
              className="text-slate-400 hover:text-white cursor-pointer"
            >
              ✕
            </button>
          </div>
          <p>Tap a left-edge tier badge to focus a level, or <strong>View All Layers</strong> to reset.</p>
          <p>Use the compass D-pad (cyan arrow = North) or tap an empty tile to shift an unlocked draft.</p>
          <p>Tap <strong>✓ Place</strong> to lock a draft; double-tap a placed draft to unlock it.</p>
          <p>Pinch or scroll to zoom; slide the right rail to adjust vertical tier spacing.</p>
        </div>
      )}

      {openPopover === 'rules' && (
        <div className="fixed bottom-[98px] left-1/2 -translate-x-1/2 z-40 w-[310px] max-w-[92vw] rounded-xl border border-teal-400/50 bg-[#0e1a1e]/98 p-3 shadow-2xl space-y-1.5 text-[11px] text-slate-200">
          <div className="flex items-center justify-between font-extrabold text-teal-300">
            <span>Layout Rules</span>
            <button
              type="button"
              onClick={() => setOpenPopover(null)}
              className="text-slate-400 hover:text-white cursor-pointer"
            >
              ✕
            </button>
          </div>
          <p>Each tier needs an anchor overlap from the core (3,3), a shaft, a platform, or a corridor.</p>
          <p>Corridors chain up to {MAX_CORRIDOR_CHAIN} orthogonal tiles per tier.</p>
          <p>Shallow (-1) platforms, corridors, and bays cannot sit under water; portals and ramps are locked.</p>
          <p>Built platforms stay locked in this version.</p>
        </div>
      )}

      {openPopover === 'shops' && (
        <div className="fixed bottom-[98px] left-1/2 -translate-x-1/2 z-40 w-[330px] max-w-[94vw] rounded-xl border border-amber-400/50 bg-[#1a1610]/98 p-3 shadow-2xl space-y-2">
          <div className="flex items-center justify-between text-[11px] font-extrabold text-amber-300">
            <span>
              Shop Bays ({state.retailSpaces.length}/{MAX_RETAIL_BAYS})
            </span>
            <button
              type="button"
              onClick={() => setOpenPopover(null)}
              className="text-slate-400 hover:text-white cursor-pointer"
            >
              ✕
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {retailSlots.map((slot) => {
              const placed = state.retailSpaces.find((r) => r.slotKey === slot.slotKey);
              return (
                <button
                  key={slot.slotKey}
                  type="button"
                  onClick={() => handleToggleRetail(slot.slotKey)}
                  className={`px-2 py-1 rounded-md text-[10.5px] font-bold border cursor-pointer ${
                    placed
                      ? placed.built
                        ? 'bg-amber-800/80 text-amber-100 border-slate-200/70'
                        : 'bg-amber-500 text-slate-950 border-amber-200'
                      : slot.blocked
                        ? 'bg-[#2a1515] text-rose-300 border-rose-500/45'
                        : 'bg-[#1c1a15] text-amber-200 border-amber-500/35 hover:bg-[#2a251b]'
                  }`}
                >
                  {slot.shortLabel} ({cutawayTierLabel(slot.tier)})
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
