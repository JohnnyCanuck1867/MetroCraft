import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActiveTool,
  DIRS_4,
  GameState,
  GRID_H,
  GRID_W,
  INFRA_SPECS,
  TILE_SIZE,
  TileCoord,
} from '../types/game';
import { inBounds } from '../engine/cityGenerator';
import {
  collectCurbStopClusters,
  CurbStopCluster,
  CurbStopEntry,
  getCurbDirectionLabel,
} from '../engine/pathfinding';
import { CameraState } from '../engine/renderer';
import { StopClusterOverlayData } from '../components/CurbStopOverlays';
import { TerminalOverlayData } from '../components/TerminalOverlays';
import {
  computeBusTerminalStats,
  getBusTerminalAtTile,
  getStationAnchorAt,
} from '../engine/terminals';
import { isFreeformCurvedSpec, snapCurvedWaypointTile } from '../engine/trackCurves';
import {
  eventMatchesBinding,
  isTextEditingTarget,
  markKeyboardDetected,
  parseBinding,
  useKeybindings,
} from '../utils/keybindings';

interface UseCanvasInteractionDeps {
  gameState: GameState | null;
  gameStateRef: React.MutableRefObject<GameState | null>;
  activeToolRef: React.MutableRefObject<ActiveTool>;
  rampDirIdx: number;
  dragBuildEnabled: boolean;
  selectedRouteId: string | null;
  highlightRouteStopsId: string | null;
  showAllStops: boolean;
  setActiveTool: React.Dispatch<React.SetStateAction<ActiveTool>>;
  modalOpen?: boolean;
  onRotateActiveTool?: (ccw: boolean) => boolean;
  onConfirmActivePlacement?: () => void;
}

export function useCanvasInteraction({
  gameState,
  gameStateRef,
  activeToolRef,
  rampDirIdx,
  dragBuildEnabled,
  selectedRouteId,
  highlightRouteStopsId,
  showAllStops,
  setActiveTool,
  modalOpen = false,
  onRotateActiveTool,
  onConfirmActivePlacement,
}: UseCanvasInteractionDeps) {
  const { bindings } = useKeybindings();
  const bindingsRef = useRef(bindings);
  bindingsRef.current = bindings;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const camRef = useRef<CameraState>({
    x: (GRID_W * TILE_SIZE) / 2,
    y: (GRID_H * TILE_SIZE) * 0.58,
    zoom: 0.72,
    hoverTile: null,
  });

  const [hoveredStopCluster, setHoveredStopCluster] = useState<StopClusterOverlayData | null>(null);
  const hoveredStopClusterIdRef = useRef<string | null>(null);
  const [stopPopover, setStopPopover] = useState<StopClusterOverlayData | null>(null);

  const [hoveredTerminal, setHoveredTerminal] = useState<TerminalOverlayData | null>(null);
  const [terminalPopover, setTerminalPopover] = useState<TerminalOverlayData | null>(null);
  const [canvasCursor, setCanvasCursor] = useState<string>('default');
  const canvasDprRef = useRef<number>(1);

  const activePointersRef = useRef<Map<number, { clientX: number; clientY: number }>>(new Map());
  const pinchStateRef = useRef<{ dist: number; midX: number; midY: number } | null>(null);
  const holdSlideTimerRef = useRef<number | null>(null);

  const clearHoldSlideTimer = useCallback(() => {
    if (holdSlideTimerRef.current !== null) {
      window.clearTimeout(holdSlideTimerRef.current);
      holdSlideTimerRef.current = null;
    }
  }, []);

  useEffect(() => clearHoldSlideTimer, [clearHoldSlideTimer]);

  const pointerStateRef = useRef<{
    isDown: boolean;
    mode: 'none' | 'pan' | 'pinch' | 'drag_depot' | 'drag_portal' | 'drag_waypoint' | 'sweep_build';
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    moved: boolean;
    pointerType: string;
    depotOffsetX: number;
    depotOffsetY: number;
    waypointIdx: number;
    lastPaintedKey: string | null;
  }>({
    isDown: false,
    mode: 'none',
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    moved: false,
    pointerType: 'mouse',
    depotOffsetX: 0,
    depotOffsetY: 0,
    waypointIdx: -1,
    lastPaintedKey: null,
  });

  const applyTileActionRef = useRef<
    (tx: number, ty: number, wx?: number, wy?: number, isSweep?: boolean) => void
  >(() => {});

  useEffect(() => {
    hoveredStopClusterIdRef.current =
      stopPopover?.cluster.id || hoveredStopCluster?.cluster.id || null;
  }, [hoveredStopCluster, stopPopover]);

  // Mobile rotation + viewport resize handler preserving world center (cam.x, cam.y) and crisp HiDPI scaling
  useEffect(() => {
    const syncCanvasSize = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
      canvasDprRef.current = dpr;
      canvas.dataset.dpr = String(dpr);
      canvas.width = Math.round(window.innerWidth * dpr);
      canvas.height = Math.round(window.innerHeight * dpr);
    };

    syncCanvasSize();
    window.addEventListener('resize', syncCanvasSize);
    const orientationObj = window.screen?.orientation;
    orientationObj?.addEventListener?.('change', syncCanvasSize);

    return () => {
      window.removeEventListener('resize', syncCanvasSize);
      orientationObj?.removeEventListener?.('change', syncCanvasSize);
    };
  }, [gameState !== null]);

  const handleLocateTile = useCallback((tx: number, ty: number) => {
    camRef.current.x = (tx + 0.5) * TILE_SIZE;
    camRef.current.y = (ty + 0.5) * TILE_SIZE;
    if (camRef.current.zoom < 0.8) camRef.current.zoom = 0.95;
  }, []);

  const screenToWorld = useCallback(
    (clientX: number, clientY: number): { wx: number; wy: number } | null => {
      const canvas = canvasRef.current;
      if (!canvas) return null;
      const rect = canvas.getBoundingClientRect();
      const sx = clientX - rect.left;
      const sy = clientY - rect.top;
      const cam = camRef.current;
      return {
        wx: (sx - rect.width / 2) / cam.zoom + cam.x,
        wy: (sy - rect.height / 2) / cam.zoom + cam.y,
      };
    },
    []
  );

  const screenToTile = useCallback(
    (clientX: number, clientY: number): TileCoord | null => {
      const world = screenToWorld(clientX, clientY);
      if (!world) return null;
      const tx = Math.floor(world.wx / TILE_SIZE);
      const ty = Math.floor(world.wy / TILE_SIZE);
      if (!inBounds(tx, ty)) return null;
      return { x: tx, y: ty };
    },
    [screenToWorld]
  );

  const worldToScreen = useCallback((wx: number, wy: number): { clientX: number; clientY: number } => {
    const canvas = canvasRef.current;
    if (!canvas) return { clientX: 200, clientY: 200 };
    const rect = canvas.getBoundingClientRect();
    const cam = camRef.current;
    return {
      clientX: rect.left + rect.width / 2 + (wx - cam.x) * cam.zoom,
      clientY: rect.top + rect.height / 2 + (wy - cam.y) * cam.zoom,
    };
  }, []);

  const findCurbClusterAtWorld = useCallback(
    (
      st: GameState,
      wx: number,
      wy: number
    ): { cluster: CurbStopCluster; bestEntry: CurbStopEntry } | null => {
      const visibleRouteIds = new Set<string>();
      if (showAllStops) {
        for (const r of st.routes) visibleRouteIds.add(r.id);
      } else {
        if (highlightRouteStopsId) visibleRouteIds.add(highlightRouteStopsId);
        if (selectedRouteId) visibleRouteIds.add(selectedRouteId);
        if (activeToolRef.current?.kind === 'place_stops') {
          visibleRouteIds.add(activeToolRef.current.routeId);
        }
      }
      if (visibleRouteIds.size === 0) return null;

      const clusters = collectCurbStopClusters(st.routes, visibleRouteIds, st);
      const hitRadius = Math.max(8.5, 13 / camRef.current.zoom);
      let best: { cluster: CurbStopCluster; bestEntry: CurbStopEntry } | null = null;
      let bestDist = hitRadius;

      for (const cluster of clusters) {
        if (cluster.overflowCount) {
          const d = Math.hypot(cluster.anchorWx - wx, cluster.anchorWy - wy);
          if (d <= bestDist) {
            bestDist = d;
            const pref =
              cluster.entries.find((e) => e.route.id === selectedRouteId) || cluster.entries[0];
            best = { cluster, bestEntry: pref };
          }
        } else {
          for (const ic of cluster.icons) {
            const d = Math.hypot(ic.wx - wx, ic.wy - wy);
            if (d <= bestDist) {
              bestDist = d;
              best = { cluster, bestEntry: ic.entry };
            }
          }
        }
      }
      return best;
    },
    [activeToolRef, highlightRouteStopsId, selectedRouteId, showAllStops]
  );

  const snapWaypointNearAnchor = useCallback(
    (rawX: number, rawY: number, specId: string): { x: number; y: number } => {
      const st = gameStateRef.current;
      const spec = INFRA_SPECS[specId];
      if (!st || !spec || spec.tier === undefined || !spec.mode) {
        return { x: rawX, y: rawY };
      }
      return snapCurvedWaypointTile(st, rawX, rawY, spec.tier, spec.mode);
    },
    [gameStateRef]
  );

  const handleCanvasPointerDown = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (e.pointerType === 'mouse' && e.button === 2) return;
      const canvas = canvasRef.current;
      if (!canvas) return;
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture failure on synthetic pointer events
      }

      activePointersRef.current.set(e.pointerId, { clientX: e.clientX, clientY: e.clientY });

      const tile = screenToTile(e.clientX, e.clientY);
      const tool = activeToolRef.current;
      const ps = pointerStateRef.current;

      clearHoldSlideTimer();

      // Two-finger pinch gesture supersedes single-pointer pan/drag immediately
      if (activePointersRef.current.size >= 2) {
        const pts = Array.from(activePointersRef.current.values());
        const dist = Math.hypot(pts[1].clientX - pts[0].clientX, pts[1].clientY - pts[0].clientY);
        pinchStateRef.current = {
          dist: Math.max(8, dist),
          midX: (pts[0].clientX + pts[1].clientX) * 0.5,
          midY: (pts[0].clientY + pts[1].clientY) * 0.5,
        };
        ps.isDown = true;
        ps.mode = 'pinch';
        ps.moved = true;
        ps.waypointIdx = -1;
        camRef.current.hoverTile = null;
        return;
      }

      ps.isDown = true;
      ps.startX = e.clientX;
      ps.startY = e.clientY;
      ps.lastX = e.clientX;
      ps.lastY = e.clientY;
      ps.moved = false;
      ps.pointerType = e.pointerType || 'mouse';
      ps.waypointIdx = -1;
      ps.lastPaintedKey = null;

      // Drag existing curved corridor waypoint pin when grabbing near an anchor node
      if (
        tool?.kind === 'build_track' &&
        isFreeformCurvedSpec(tool.specId) &&
        tool.waypoints &&
        tool.waypoints.length > 0
      ) {
        const world = screenToWorld(e.clientX, e.clientY);
        if (world) {
          const hitRadius = Math.max(
            TILE_SIZE * 0.65,
            (e.pointerType === 'touch' ? 28 : 18) / camRef.current.zoom
          );
          let bestIdx = -1;
          let bestDist = hitRadius;
          tool.waypoints.forEach((wp, idx) => {
            const d = Math.hypot(
              (wp.x + 0.5) * TILE_SIZE - world.wx,
              (wp.y + 0.5) * TILE_SIZE - world.wy
            );
            if (d <= bestDist) {
              bestDist = d;
              bestIdx = idx;
            }
          });
          if (bestIdx >= 0) {
            ps.mode = 'drag_waypoint';
            ps.waypointIdx = bestIdx;
            return;
          }
        }
      }

      // Direct Drag-to-Position Depot Placement: hitting inside footprint drags ghost; outside pans!
      if (tool?.kind === 'build_depot' && tile) {
        const margin = e.pointerType === 'touch' ? 1 : 0;
        const inFootprint =
          tile.x >= tool.ghostX - margin &&
          tile.x < tool.ghostX + tool.w + margin &&
          tile.y >= tool.ghostY - margin &&
          tile.y < tool.ghostY + tool.h + margin;
        if (inFootprint) {
          ps.mode = 'drag_depot';
          ps.depotOffsetX = tile.x - tool.ghostX;
          ps.depotOffsetY = tile.y - tool.ghostY;
          return;
        }
      }

      // Direct Drag-to-Position Portal / Ramp Ghost
      if (
        (tool?.kind === 'build_portal' || tool?.kind === 'build_ramp') &&
        tool.ghostX !== undefined &&
        tool.ghostY !== undefined &&
        tile
      ) {
        const dir = DIRS_4[rampDirIdx];
        const minGx = Math.min(tool.ghostX, tool.ghostX + dir.dx);
        const maxGx = Math.max(tool.ghostX, tool.ghostX + dir.dx);
        const minGy = Math.min(tool.ghostY, tool.ghostY + dir.dy);
        const maxGy = Math.max(tool.ghostY, tool.ghostY + dir.dy);
        const margin = e.pointerType === 'touch' ? 1 : 0;
        if (
          tile.x >= minGx - margin &&
          tile.x <= maxGx + margin &&
          tile.y >= minGy - margin &&
          tile.y <= maxGy + margin
        ) {
          ps.mode = 'drag_portal';
          ps.depotOffsetX = tile.x - tool.ghostX;
          ps.depotOffsetY = tile.y - tool.ghostY;
          return;
        }
      }

      const isStreetcarSweepTrack =
        tool?.kind === 'build_track' &&
        !tool.stretchMode &&
        (!isFreeformCurvedSpec(tool.specId) || tool.specId === 'track_sc_row') &&
        !(tool.waypoints && tool.waypoints.length > 0);
      if (
        dragBuildEnabled &&
        (isStreetcarSweepTrack || tool?.kind === 'place_stops')
      ) {
        ps.mode = 'sweep_build';
        if (tile) {
          const world = screenToWorld(e.clientX, e.clientY);
          ps.lastPaintedKey = `${tile.x},${tile.y}`;
          applyTileActionRef.current(tile.x, tile.y, world?.wx, world?.wy, true);
        }
        return;
      }

      ps.mode = 'pan';

      // Hold ~200ms then slide to create & live-adjust a new waypoint (especially Pin #2 on mobile)
      if (
        tool?.kind === 'build_track' &&
        isFreeformCurvedSpec(tool.specId) &&
        tile
      ) {
        const holdTile = tile;
        const touchClearanceY = ps.pointerType === 'touch' ? 2 : 0;
        holdSlideTimerRef.current = window.setTimeout(() => {
          holdSlideTimerRef.current = null;
          const curPs = pointerStateRef.current;
          const curTool = activeToolRef.current;
          if (
            !curPs.isDown ||
            curPs.mode !== 'pan' ||
            curPs.moved ||
            activePointersRef.current.size !== 1 ||
            !curTool ||
            curTool.kind !== 'build_track' ||
            !isFreeformCurvedSpec(curTool.specId)
          ) {
            return;
          }
          const rawX = Math.max(0, Math.min(GRID_W - 1, holdTile.x));
          const rawY = Math.max(0, Math.min(GRID_H - 1, holdTile.y - touchClearanceY));
          const snapped = snapWaypointNearAnchor(rawX, rawY, curTool.specId);
          const prevWps = curTool.waypoints || [];
          const lastWp = prevWps[prevWps.length - 1];
          let nextWps: TileCoord[];
          let targetIdx: number;
          if (lastWp && lastWp.x === snapped.x && lastWp.y === snapped.y) {
            nextWps = prevWps.slice();
            targetIdx = prevWps.length - 1;
          } else {
            nextWps = [...prevWps, snapped];
            targetIdx = nextWps.length - 1;
          }
          const nextTool = { ...curTool, waypoints: nextWps };
          activeToolRef.current = nextTool;
          setActiveTool(nextTool);
          curPs.mode = 'drag_waypoint';
          curPs.waypointIdx = targetIdx;
          curPs.moved = true;
        }, 200);
      }
    },
    [
      activeToolRef,
      clearHoldSlideTimer,
      dragBuildEnabled,
      rampDirIdx,
      screenToTile,
      screenToWorld,
      setActiveTool,
      snapWaypointNearAnchor,
    ]
  );

  const handleCanvasPointerMove = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const ps = pointerStateRef.current;
      if (activePointersRef.current.has(e.pointerId)) {
        activePointersRef.current.set(e.pointerId, { clientX: e.clientX, clientY: e.clientY });
      }

      // Two-finger centered pinch-to-zoom + midpoint pan
      if (activePointersRef.current.size >= 2 && ps.mode === 'pinch') {
        const canvas = canvasRef.current;
        const pts = Array.from(activePointersRef.current.values());
        const dist = Math.max(
          8,
          Math.hypot(pts[1].clientX - pts[0].clientX, pts[1].clientY - pts[0].clientY)
        );
        const midX = (pts[0].clientX + pts[1].clientX) * 0.5;
        const midY = (pts[0].clientY + pts[1].clientY) * 0.5;
        const prev = pinchStateRef.current;
        if (canvas && prev) {
          const rect = canvas.getBoundingClientRect();
          const halfW = rect.width / 2;
          const halfH = rect.height / 2;
          const cam = camRef.current;
          const anchorWx = (prev.midX - rect.left - halfW) / cam.zoom + cam.x;
          const anchorWy = (prev.midY - rect.top - halfH) / cam.zoom + cam.y;
          const nextZoom = Math.max(0.1, Math.min(2.6, cam.zoom * (dist / prev.dist)));
          cam.zoom = nextZoom;
          cam.x = Math.max(
            0,
            Math.min(GRID_W * TILE_SIZE, anchorWx - (midX - rect.left - halfW) / nextZoom)
          );
          cam.y = Math.max(
            0,
            Math.min(GRID_H * TILE_SIZE, anchorWy - (midY - rect.top - halfH) / nextZoom)
          );
        }
        pinchStateRef.current = { dist, midX, midY };
        camRef.current.hoverTile = null;
        return;
      }

      const tile = screenToTile(e.clientX, e.clientY);

      if (!ps.isDown) {
        camRef.current.hoverTile = e.pointerType === 'touch' ? null : tile;
        const st = gameStateRef.current;
        if (st && !activeToolRef.current && e.pointerType !== 'touch') {
          const world = screenToWorld(e.clientX, e.clientY);
          const hit = world ? findCurbClusterAtWorld(st, world.wx, world.wy) : null;
          if (hit) {
            const { cluster, bestEntry } = hit;
            setHoveredStopCluster({
              cluster,
              stopName: bestEntry.stop.name,
              dirLabel: getCurbDirectionLabel(bestEntry.dx, bestEntry.dy),
              clientX: e.clientX,
              clientY: e.clientY,
            });
            setHoveredTerminal((prev) => (prev ? null : prev));
            setCanvasCursor('pointer');
          } else {
            setHoveredStopCluster((prev) => (prev ? null : prev));
            const termHit = tile ? getBusTerminalAtTile(st, tile.x, tile.y) : null;
            if (termHit) {
              const stats = computeBusTerminalStats(st, termHit);
              const directNames = (termHit.stationTiles || [])
                .map((s) => getStationAnchorAt(st, s.x, s.y)?.name)
                .filter((n): n is string => Boolean(n));
              const linkedNames = Array.from(new Set([...directNames, ...stats.hubStationNames]));
              setHoveredTerminal({
                terminal: termHit,
                stats,
                linkedStationNames: linkedNames,
                clientX: e.clientX,
                clientY: e.clientY,
              });
              setCanvasCursor('pointer');
            } else {
              setHoveredTerminal((prev) => (prev ? null : prev));
              setCanvasCursor('default');
            }
          }
        } else {
          setHoveredStopCluster((prev) => (prev ? null : prev));
          setHoveredTerminal((prev) => (prev ? null : prev));
          if (e.pointerType !== 'touch') {
            setCanvasCursor(activeToolRef.current ? 'crosshair' : 'default');
          }
        }
        return;
      }

      const dxTotal = e.clientX - ps.startX;
      const dyTotal = e.clientY - ps.startY;
      if (Math.hypot(dxTotal, dyTotal) > 6) {
        ps.moved = true;
        clearHoldSlideTimer();
      }

      if (ps.mode === 'pan' || ps.mode === 'pinch') {
        camRef.current.hoverTile = null;
        if (ps.moved) setCanvasCursor('grabbing');
      } else {
        camRef.current.hoverTile = tile;
        setCanvasCursor('grabbing');
      }

      if (ps.mode === 'drag_waypoint' && tile && ps.moved) {
        const touchClearanceY = ps.pointerType === 'touch' ? 2 : 0;
        const rawX = Math.max(0, Math.min(GRID_W - 1, tile.x));
        const rawY = Math.max(0, Math.min(GRID_H - 1, tile.y - touchClearanceY));
        setActiveTool((prev) => {
          if (!prev || prev.kind !== 'build_track' || !prev.waypoints) return prev;
          const idx = ps.waypointIdx;
          if (idx < 0 || idx >= prev.waypoints.length) return prev;
          const isTerminalAnchor = idx === 0 || idx === prev.waypoints.length - 1;
          const snapped = isTerminalAnchor
            ? snapWaypointNearAnchor(rawX, rawY, prev.specId)
            : { x: rawX, y: rawY };
          const cur = prev.waypoints[idx];
          if (cur.x === snapped.x && cur.y === snapped.y) return prev;
          const prevWp = idx > 0 ? prev.waypoints[idx - 1] : null;
          const nextWp = idx + 1 < prev.waypoints.length ? prev.waypoints[idx + 1] : null;
          if (
            (prevWp && prevWp.x === snapped.x && prevWp.y === snapped.y) ||
            (nextWp && nextWp.x === snapped.x && nextWp.y === snapped.y)
          ) {
            return prev;
          }
          const nextWps = prev.waypoints.slice();
          nextWps[idx] = snapped;
          return { ...prev, waypoints: nextWps };
        });
      } else if (ps.mode === 'drag_depot' && tile) {
        // Mobile touch finger-clearance offset (-2 tiles vertically) so footprint stays visible above thumb
        const touchClearanceY = ps.pointerType === 'touch' ? 2 : 0;
        setActiveTool((prev) => {
          if (!prev || prev.kind !== 'build_depot') return prev;
          const nx = Math.max(0, Math.min(GRID_W - prev.w, tile.x - ps.depotOffsetX));
          const ny = Math.max(
            0,
            Math.min(GRID_H - prev.h, tile.y - ps.depotOffsetY - touchClearanceY)
          );
          if (nx === prev.ghostX && ny === prev.ghostY) return prev;
          return { ...prev, ghostX: nx, ghostY: ny };
        });
      } else if (ps.mode === 'drag_portal' && tile) {
        const touchClearanceY = ps.pointerType === 'touch' ? 2 : 0;
        setActiveTool((prev) => {
          if (!prev || (prev.kind !== 'build_portal' && prev.kind !== 'build_ramp')) return prev;
          const nx = Math.max(0, Math.min(GRID_W - 1, tile.x - ps.depotOffsetX));
          const ny = Math.max(0, Math.min(GRID_H - 1, tile.y - ps.depotOffsetY - touchClearanceY));
          if (nx === prev.ghostX && ny === prev.ghostY) return prev;
          return { ...prev, ghostX: nx, ghostY: ny };
        });
      } else if (ps.mode === 'sweep_build' && tile) {
        const world = screenToWorld(e.clientX, e.clientY);
        const toolKind = activeToolRef.current?.kind;
        const key =
          toolKind === 'place_stops' && world
            ? `${tile.x},${tile.y},${Math.floor((world.wx / TILE_SIZE - tile.x) * 2)},${Math.floor((world.wy / TILE_SIZE - tile.y) * 2)}`
            : `${tile.x},${tile.y}`;
        if (ps.lastPaintedKey !== key) {
          ps.lastPaintedKey = key;
          applyTileActionRef.current(tile.x, tile.y, world?.wx, world?.wy, true);
        }
      } else if (ps.mode === 'pan') {
        const dx = e.clientX - ps.lastX;
        const dy = e.clientY - ps.lastY;
        camRef.current.x = Math.max(
          0,
          Math.min(GRID_W * TILE_SIZE, camRef.current.x - dx / camRef.current.zoom)
        );
        camRef.current.y = Math.max(
          0,
          Math.min(GRID_H * TILE_SIZE, camRef.current.y - dy / camRef.current.zoom)
        );
      }

      ps.lastX = e.clientX;
      ps.lastY = e.clientY;
    },
    [
      activeToolRef,
      clearHoldSlideTimer,
      findCurbClusterAtWorld,
      gameStateRef,
      screenToTile,
      screenToWorld,
      setActiveTool,
      snapWaypointNearAnchor,
    ]
  );

  const handleCanvasPointerUp = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      clearHoldSlideTimer();
      activePointersRef.current.delete(e.pointerId);
      if (activePointersRef.current.size < 2) {
        pinchStateRef.current = null;
      }

      const ps = pointerStateRef.current;
      const wasMoved = ps.moved;
      const mode = ps.mode;

      // Wait for all multi-touch fingers to lift before resetting pinch lock
      if (activePointersRef.current.size > 0) {
        ps.moved = true;
        return;
      }

      ps.isDown = false;
      ps.mode = 'none';
      ps.waypointIdx = -1;
      if (e.pointerType === 'touch') {
        camRef.current.hoverTile = null;
      } else {
        setCanvasCursor(activeToolRef.current ? 'crosshair' : 'default');
      }

      if (e.type !== 'pointercancel' && !wasMoved && mode === 'pan') {
        const tile = screenToTile(e.clientX, e.clientY);
        const world = screenToWorld(e.clientX, e.clientY);
        if (tile) {
          // If dragging ghost wasn't hit directly, tapping a parcel snaps depot/portal ghost cleanly there
          if (activeToolRef.current?.kind === 'build_depot') {
            setActiveTool((prev) => {
              if (!prev || prev.kind !== 'build_depot') return prev;
              return {
                ...prev,
                ghostX: Math.max(0, Math.min(GRID_W - prev.w, tile.x)),
                ghostY: Math.max(0, Math.min(GRID_H - prev.h, tile.y)),
              };
            });
          } else if (
            activeToolRef.current?.kind === 'build_portal' ||
            activeToolRef.current?.kind === 'build_ramp'
          ) {
            setActiveTool((prev) => {
              if (!prev || (prev.kind !== 'build_portal' && prev.kind !== 'build_ramp')) return prev;
              return { ...prev, ghostX: tile.x, ghostY: tile.y };
            });
          } else {
            applyTileActionRef.current(tile.x, tile.y, world?.wx, world?.wy, false);
          }
        }
      }
    },
    [activeToolRef, clearHoldSlideTimer, screenToTile, screenToWorld, setActiveTool]
  );

  const handleWheelZoom = useCallback((e: React.WheelEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const cam = camRef.current;
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    const nextZoom = Math.max(0.1, Math.min(2.6, cam.zoom * factor));
    if (canvas && nextZoom !== cam.zoom) {
      const rect = canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left - rect.width / 2;
      const sy = e.clientY - rect.top - rect.height / 2;
      const wx = sx / cam.zoom + cam.x;
      const wy = sy / cam.zoom + cam.y;
      cam.zoom = nextZoom;
      cam.x = Math.max(0, Math.min(GRID_W * TILE_SIZE, wx - sx / nextZoom));
      cam.y = Math.max(0, Math.min(GRID_H * TILE_SIZE, wy - sy / nextZoom));
    } else {
      cam.zoom = nextZoom;
    }
  }, []);

  const handleCanvasDoubleClick = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      if (e.button !== 0 || pointerStateRef.current.moved) return;
      onConfirmActivePlacement?.();
    },
    [onConfirmActivePlacement]
  );

  const handleCanvasContextMenu = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      e.preventDefault();
      onRotateActiveTool?.(e.shiftKey);
    },
    [onRotateActiveTool]
  );

  // Smooth rAF keyboard panning (WASD + Arrows + Numpad 2/4/6/8 + Shift fast pan) & zoom (Q/Z/+/-/0)
  useEffect(() => {
    if (!gameState || modalOpen) return;

    const heldCodes = new Set<string>();
    let shiftHeld = false;
    let rafId = 0;
    let lastTs = performance.now();

    const isBuiltinDirCode = (code: string) =>
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'Numpad8' ||
      code === 'Numpad2' ||
      code === 'Numpad4' ||
      code === 'Numpad6';

    const matchesOtherAction = (e: KeyboardEvent, ...ignored: string[]) => {
      const b = bindingsRef.current;
      for (const [k, combo] of Object.entries(b)) {
        if (ignored.includes(k)) continue;
        if (eventMatchesBinding(e, combo)) return true;
      }
      return false;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      markKeyboardDetected();
      if (document.body.dataset.rebindCapture === '1') return;
      if (document.body.dataset.cutawayEditorOpen === '1') return;
      if (isTextEditingTarget(e.target)) return;
      shiftHeld = e.shiftKey;

      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const b = bindingsRef.current;
      if (eventMatchesBinding(e, b.zoomReset) || e.code === 'Numpad0') {
        camRef.current.zoom = 0.78;
        e.preventDefault();
        return;
      }

      if (
        (eventMatchesBinding(e, b.panUp, { allowShift: true }) ||
          eventMatchesBinding(e, b.panDown, { allowShift: true }) ||
          eventMatchesBinding(e, b.panLeft, { allowShift: true }) ||
          eventMatchesBinding(e, b.panRight, { allowShift: true }) ||
          eventMatchesBinding(e, b.zoomIn) ||
          eventMatchesBinding(e, b.zoomOut) ||
          isBuiltinDirCode(e.code) ||
          e.code === 'Equal' ||
          e.code === 'Minus' ||
          e.code === 'NumpadAdd' ||
          e.code === 'NumpadSubtract') &&
        !matchesOtherAction(
          e,
          'panUp',
          'panDown',
          'panLeft',
          'panRight',
          'zoomIn',
          'zoomOut'
        )
      ) {
        heldCodes.add(e.code);
        if (isBuiltinDirCode(e.code) || e.code === 'Space') {
          e.preventDefault();
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      shiftHeld = e.shiftKey;
      heldCodes.delete(e.code);
    };

    const clearHeld = () => {
      heldCodes.clear();
      shiftHeld = false;
    };

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      if (
        heldCodes.size > 0 &&
        document.body.dataset.rebindCapture !== '1' &&
        document.body.dataset.cutawayEditorOpen !== '1'
      ) {
        const b = bindingsRef.current;
        const upCode = parseBinding(b.panUp).code;
        const downCode = parseBinding(b.panDown).code;
        const leftCode = parseBinding(b.panLeft).code;
        const rightCode = parseBinding(b.panRight).code;
        const zoomInCode = parseBinding(b.zoomIn).code;
        const zoomOutCode = parseBinding(b.zoomOut).code;

        let dx = 0;
        let dy = 0;
        if (heldCodes.has(upCode) || heldCodes.has('ArrowUp') || heldCodes.has('Numpad8')) dy -= 1;
        if (heldCodes.has(downCode) || heldCodes.has('ArrowDown') || heldCodes.has('Numpad2')) dy += 1;
        if (heldCodes.has(leftCode) || heldCodes.has('ArrowLeft') || heldCodes.has('Numpad4')) dx -= 1;
        if (heldCodes.has(rightCode) || heldCodes.has('ArrowRight') || heldCodes.has('Numpad6')) dx += 1;

        if (dx !== 0 || dy !== 0) {
          const len = Math.hypot(dx, dy) || 1;
          const speedPx = ((shiftHeld ? 1150 : 540) / Math.max(0.1, camRef.current.zoom)) * dt;
          camRef.current.x = Math.max(
            0,
            Math.min(GRID_W * TILE_SIZE, camRef.current.x + (dx / len) * speedPx)
          );
          camRef.current.y = Math.max(
            0,
            Math.min(GRID_H * TILE_SIZE, camRef.current.y + (dy / len) * speedPx)
          );
          camRef.current.hoverTile = null;
        }

        const wantZoomIn =
          heldCodes.has(zoomInCode) || heldCodes.has('Equal') || heldCodes.has('NumpadAdd');
        const wantZoomOut =
          heldCodes.has(zoomOutCode) || heldCodes.has('Minus') || heldCodes.has('NumpadSubtract');
        if (wantZoomIn && !wantZoomOut) {
          camRef.current.zoom = Math.max(0.1, Math.min(2.6, camRef.current.zoom * Math.pow(2.3, dt)));
        } else if (wantZoomOut && !wantZoomIn) {
          camRef.current.zoom = Math.max(0.1, Math.min(2.6, camRef.current.zoom * Math.pow(1 / 2.3, dt)));
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearHeld);
    document.addEventListener('visibilitychange', clearHeld);
    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearHeld);
      document.removeEventListener('visibilitychange', clearHeld);
    };
  }, [gameState !== null, modalOpen]);

  return {
    canvasRef,
    camRef,
    canvasCursor,
    hoveredStopCluster,
    setHoveredStopCluster,
    hoveredStopClusterIdRef,
    stopPopover,
    setStopPopover,
    hoveredTerminal,
    setHoveredTerminal,
    terminalPopover,
    setTerminalPopover,
    applyTileActionRef,
    handleLocateTile,
    screenToWorld,
    screenToTile,
    worldToScreen,
    findCurbClusterAtWorld,
    handleCanvasPointerDown,
    handleCanvasPointerMove,
    handleCanvasPointerUp,
    handleWheelZoom,
    handleCanvasDoubleClick,
    handleCanvasContextMenu,
  };
}
