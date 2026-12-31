import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActiveTool, GameState, PlatformTier } from '../../../types/game';
import { buildCutawayPayloadFromGameState } from './cutawayAdapter';
import { getCutawayMetrics, screenToTile } from './cutawayPrimitives';
import { renderCutawayScene } from './cutawayRenderer';
import { getShaftOn } from './cutawayRules';
import {
  computeCutawayDraftCost,
  computeRetailBaySlots,
  computeWcSlots,
  formatDraftCostCompact,
  getDraftSummary,
  syncBaysToPlatforms,
} from './cutawayAmenities';
import {
  CUTAWAY_GRID,
  CutawayCamera,
  CutawayFocusTier,
  CutawayHitRegion,
  CutawayLayout,
  CutawayState,
  DOUBLE_TAP_MS,
} from './cutawayTypes';
import {
  CutawayCommitPayload,
  createInitialCutawayState,
  getProjectDraftStations,
  getSelectedItem,
  hitTestRegions,
  pickResetLine,
} from './cutawayUiHelpers';
import {
  CutawayAutoElevPrompt,
  CutawayHeaderBar,
  CutawayPopoverId,
  CutawayToast,
} from './cutawayEditorHeader';
import {
  CutawayBottomDrawer,
  CutawayCompassDpad,
  CutawayExplodeRail,
} from './cutawayEditorControls';
import { CutawayPopovers } from './cutawayEditorPopovers';
import {
  computeCutawayStationIssues,
  useCutawayEditorActions,
} from './useCutawayEditorActions';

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
  const [autoElevPrompt, setAutoElevPrompt] = useState<CutawayAutoElevPrompt | null>(null);
  const [openPopover, setOpenPopover] = useState<CutawayPopoverId>(null);
  const [resetPromptText, setResetPromptText] = useState<string>(pickResetLine);
  const [camYawRad, setCamYawRad] = useState<number>(-Math.PI / 4);
  const [canvasCursor, setCanvasCursor] = useState<string>('default');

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
  const orbitDragRef = useRef<{ pointerId: number; lastX: number } | null>(null);

  stateRef.current = state;
  payloadRef.current = payload;

  // Signal global map shortcuts/WASD pan to stand down while the cutaway editor is open
  useEffect(() => {
    document.body.dataset.cutawayEditorOpen = '1';
    return () => {
      delete document.body.dataset.cutawayEditorOpen;
    };
  }, []);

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
  const stationIssues = useMemo(
    () => computeCutawayStationIssues(state, payload, draftSummary.unconfirmedCount),
    [draftSummary.unconfirmedCount, payload, state]
  );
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

  const {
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
  } = useCutawayEditorActions({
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
    draftSummaryNewCount: draftSummary.newCount,
    draftSummaryUnconfirmedCount: draftSummary.unconfirmedCount,
    existingStation,
    stationName,
    isProtoName,
    payloadStationName: payload.stationName,
    sx: tool.sx,
    sy: tool.sy,
    showToast,
    onCommit,
    onSwitchProjectStation,
    onCancel,
  });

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
    // Right-drag or middle-drag smoothly orbits the cutaway view on PC
    if (e.pointerType === 'mouse' && (e.button === 2 || e.button === 1)) {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      orbitDragRef.current = { pointerId: e.pointerId, lastX: e.clientX };
      setCanvasCursor('grabbing');
      return;
    }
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
    if (orbitDragRef.current && orbitDragRef.current.pointerId === e.pointerId) {
      const dx = e.clientX - orbitDragRef.current.lastX;
      orbitDragRef.current.lastX = e.clientX;
      camRef.current.targetYaw -= dx * 0.009;
      scheduleRender();
      return;
    }
    if (!activePointersRef.current.has(e.pointerId)) {
      if (e.pointerType !== 'touch') {
        const rect = e.currentTarget.getBoundingClientRect();
        const hit = hitTestRegions(hitRegionsRef.current, e.clientX - rect.left, e.clientY - rect.top);
        const cur = stateRef.current;
        const sel = getSelectedItem(cur);
        const canPlaceOnEmpty = Boolean(
          sel &&
            !sel.built &&
            'confirmed' in sel &&
            !sel.confirmed &&
            (cur.selectedType === 'platform' || cur.selectedType === 'corridor')
        );
        setCanvasCursor(hit ? 'pointer' : canPlaceOnEmpty ? 'crosshair' : 'default');
      }
      return;
    }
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
    if (orbitDragRef.current && orbitDragRef.current.pointerId === e.pointerId) {
      orbitDragRef.current = null;
      setCanvasCursor('default');
      return;
    }
    const down = pointerDownRef.current;
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size < 2) pinchRef.current = null;
    if (down && !down.moved && activePointersRef.current.size === 0) {
      handleTapAt(e.clientX, e.clientY);
    }
    if (activePointersRef.current.size === 0) pointerDownRef.current = null;
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    if (e.shiftKey) {
      const delta = e.deltaY < 0 ? 0.08 : -0.08;
      setExplode((prev) => Math.max(0.45, Math.min(1.65, +(prev + delta).toFixed(2))));
      return;
    }
    const factor = e.deltaY > 0 ? 0.92 : 1.08;
    camRef.current.zoom = Math.max(0.65, Math.min(2.1, camRef.current.zoom * factor));
    scheduleRender();
  };

  const rotateView45By = useCallback(
    (dir: 1 | -1) => {
      camRef.current.targetYaw += dir * (Math.PI / 4);
      scheduleRender();
    },
    [scheduleRender]
  );

  // PC keyboard shortcuts inside CutawayStationEditor (Esc layered close, WASD/Arrows nudge, R rotate, Q/E orbit, Del, Enter, 0/1-5 tier focus)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.key === 'Escape') {
        e.preventDefault();
        if (openPopover) {
          setOpenPopover(null);
        } else if (stateRef.current.selectedId) {
          setState((prev) => ({ ...prev, selectedId: null, selectedType: null }));
        } else {
          handleAttemptExit();
        }
        return;
      }

      if (e.key === 'q' || e.key === 'Q') {
        e.preventDefault();
        rotateView45By(-1);
        return;
      }
      if (e.key === 'e' || e.key === 'E') {
        e.preventDefault();
        rotateView45By(1);
        return;
      }
      if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        handleRotateSelectedPlatform();
        return;
      }
      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
        e.preventDefault();
        handleShiftWorldDir(0, -1);
        return;
      }
      if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
        e.preventDefault();
        handleShiftWorldDir(0, 1);
        return;
      }
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        e.preventDefault();
        handleShiftWorldDir(-1, 0);
        return;
      }
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        e.preventDefault();
        handleShiftWorldDir(1, 0);
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        handleDeleteSelected();
        return;
      }
      if (e.key === 'Enter' && isSelectedUnconfirmed) {
        e.preventDefault();
        handlePrimaryAddOrSet();
        return;
      }
      if (e.key === '0') {
        e.preventDefault();
        setFocusTier('all');
        return;
      }
      const tierMap: Record<string, PlatformTier> = { '1': 1, '2': 0, '3': -1, '4': -2, '5': -3 };
      if (e.key in tierMap) {
        e.preventDefault();
        setFocusTier(tierMap[e.key]);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    handleAttemptExit,
    handleDeleteSelected,
    handlePrimaryAddOrSet,
    handleRotateSelectedPlatform,
    handleShiftWorldDir,
    isSelectedUnconfirmed,
    openPopover,
    rotateView45By,
    setFocusTier,
  ]);

  const handleStepProject = (delta: -1 | 1) => {
    if (projectStations.length < 2 || currentProjectIdx < 0) return;
    const nextIdx = (currentProjectIdx + delta + projectStations.length) % projectStations.length;
    const target = projectStations[nextIdx];
    if (!target) return;
    handleSaveBuild(false, target.id);
  };

  const rotateView45 = () => rotateView45By(1);

  const togglePopover = (id: Exclude<CutawayPopoverId, null>) => {
    setOpenPopover((v) => (v === id ? null : id));
  };

  const activeLayout: CutawayLayout =
    selectedItem && state.selectedType === 'platform' && 'layout' in selectedItem
      ? (selectedItem.layout as CutawayLayout)
      : state.activeLayout;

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
        style={{ cursor: canvasCursor }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onContextMenu={(e) => e.preventDefault()}
        onWheel={handleWheel}
      />

      <CutawayHeaderBar
        projectStationCount={projectStations.length}
        currentProjectIdx={currentProjectIdx}
        stationName={stationName}
        placeholderName={payload.stationName}
        isProtoName={isProtoName}
        focusTier={state.focusTier}
        costLabel={costLabel}
        activeLayout={activeLayout}
        stationIssues={stationIssues}
        openPopover={openPopover}
        onResetClick={() => {
          setResetPromptText(pickResetLine());
          togglePopover('reset');
        }}
        onStepProject={handleStepProject}
        onNameChange={(val) => {
          setStationName(val);
          setIsProtoName(false);
        }}
        onViewAllLayers={() => setFocusTier('all')}
        onSetLayout={setLayout}
        onRotateView45={rotateView45}
        onTogglePopover={togglePopover}
        onAttemptExit={handleAttemptExit}
        onSave={() => handleSaveBuild(true)}
      />

      <CutawayToast
        toastMsg={toastMsg}
        autoElevPrompt={autoElevPrompt}
        onAutoPlaceElevators={handleAutoPlaceElevators}
      />

      <CutawayExplodeRail explode={explode} onChangeExplode={setExplode} />

      <CutawayCompassDpad
        camYawRad={camYawRad}
        onShiftWorldDir={handleShiftWorldDir}
        onRotateSelectedPlatform={handleRotateSelectedPlatform}
      />

      <CutawayBottomDrawer
        activeMode={state.activeMode}
        lrtColor={payload.modeColors.LRT || '#22d3ee'}
        subColor={payload.modeColors.SUB || '#facc15'}
        isSelectedUnconfirmed={isSelectedUnconfirmed}
        activeTierHasShaft={activeTierHasShaft}
        activeTierHasWc={activeTierHasWc}
        activeTierCanWc={activeTierCanWc}
        activeEditTier={activeEditTier}
        retailCount={state.retailSpaces.length}
        openPopover={openPopover}
        onSetMode={setMode}
        onAddPlatform={handleAddPlatform}
        onPrimaryAddOrSet={handlePrimaryAddOrSet}
        onDeleteSelected={handleDeleteSelected}
        onToggleShaft={handleToggleShaft}
        onAddCorridor={handleAddCorridor}
        onToggleWc={handleToggleWc}
        onTogglePopover={togglePopover}
      />

      <CutawayPopovers
        openPopover={openPopover}
        resetPromptText={resetPromptText}
        newDraftCount={draftSummary.newCount}
        stationIssues={stationIssues}
        retailSpaces={state.retailSpaces}
        retailSlots={retailSlots}
        onClose={() => setOpenPopover(null)}
        onResetConfirm={handleResetConfirm}
        onCancelExit={onCancel}
        onToggleRetail={handleToggleRetail}
      />
    </div>
  );
};
