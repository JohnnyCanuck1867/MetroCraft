import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActiveTool,
  GameState,
  GRID_H,
  GRID_W,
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
import { isFreeformCurvedSpec } from '../engine/trackCurves';

interface UseCanvasInteractionDeps {
  gameState: GameState | null;
  gameStateRef: React.MutableRefObject<GameState | null>;
  activeToolRef: React.MutableRefObject<ActiveTool>;
  dragBuildEnabled: boolean;
  selectedRouteId: string | null;
  highlightRouteStopsId: string | null;
  showAllStops: boolean;
  setActiveTool: React.Dispatch<React.SetStateAction<ActiveTool>>;
}

export function useCanvasInteraction({
  gameState,
  gameStateRef,
  activeToolRef,
  dragBuildEnabled,
  selectedRouteId,
  highlightRouteStopsId,
  showAllStops,
  setActiveTool,
}: UseCanvasInteractionDeps) {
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

  const pointerStateRef = useRef<{
    isDown: boolean;
    mode: 'none' | 'pan' | 'drag_depot' | 'sweep_build';
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    moved: boolean;
    pointerType: string;
    depotOffsetX: number;
    depotOffsetY: number;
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
    lastPaintedKey: null,
  });

  const applyTileActionRef = useRef<
    (tx: number, ty: number, wx?: number, wy?: number, isSweep?: boolean) => void
  >(() => {});

  useEffect(() => {
    hoveredStopClusterIdRef.current =
      stopPopover?.cluster.id || hoveredStopCluster?.cluster.id || null;
  }, [hoveredStopCluster, stopPopover]);

  // Mobile rotation + viewport resize handler preserving world center (cam.x, cam.y)
  useEffect(() => {
    const syncCanvasSize = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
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
        wx: (sx - canvas.width / 2) / cam.zoom + cam.x,
        wy: (sy - canvas.height / 2) / cam.zoom + cam.y,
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
      clientX: rect.left + canvas.width / 2 + (wx - cam.x) * cam.zoom,
      clientY: rect.top + canvas.height / 2 + (wy - cam.y) * cam.zoom,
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

  const handleCanvasPointerDown = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      canvas.setPointerCapture(e.pointerId);

      const tile = screenToTile(e.clientX, e.clientY);
      const tool = activeToolRef.current;
      const ps = pointerStateRef.current;

      ps.isDown = true;
      ps.startX = e.clientX;
      ps.startY = e.clientY;
      ps.lastX = e.clientX;
      ps.lastY = e.clientY;
      ps.moved = false;
      ps.pointerType = e.pointerType || 'mouse';
      ps.lastPaintedKey = null;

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
    },
    [activeToolRef, dragBuildEnabled, screenToTile, screenToWorld]
  );

  const handleCanvasPointerMove = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const ps = pointerStateRef.current;
      const tile = screenToTile(e.clientX, e.clientY);
      camRef.current.hoverTile = tile;

      if (!ps.isDown) {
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
            } else {
              setHoveredTerminal((prev) => (prev ? null : prev));
            }
          }
        } else {
          setHoveredStopCluster((prev) => (prev ? null : prev));
          setHoveredTerminal((prev) => (prev ? null : prev));
        }
        return;
      }

      const dxTotal = e.clientX - ps.startX;
      const dyTotal = e.clientY - ps.startY;
      if (Math.hypot(dxTotal, dyTotal) > 6) {
        ps.moved = true;
      }

      if (ps.mode === 'drag_depot' && tile) {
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
    [activeToolRef, findCurbClusterAtWorld, gameStateRef, screenToTile, screenToWorld, setActiveTool]
  );

  const handleCanvasPointerUp = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const ps = pointerStateRef.current;
      const wasMoved = ps.moved;
      const mode = ps.mode;
      ps.isDown = false;
      ps.mode = 'none';

      if (!wasMoved && mode === 'pan') {
        const tile = screenToTile(e.clientX, e.clientY);
        const world = screenToWorld(e.clientX, e.clientY);
        if (tile) {
          // If dragging ghost wasn't hit directly, tapping a parcel also snaps depot ghost cleanly there
          if (activeToolRef.current?.kind === 'build_depot') {
            setActiveTool((prev) => {
              if (!prev || prev.kind !== 'build_depot') return prev;
              return {
                ...prev,
                ghostX: Math.max(0, Math.min(GRID_W - prev.w, tile.x)),
                ghostY: Math.max(0, Math.min(GRID_H - prev.h, tile.y)),
              };
            });
          } else {
            applyTileActionRef.current(tile.x, tile.y, world?.wx, world?.wy, false);
          }
        }
      }
    },
    [activeToolRef, screenToTile, screenToWorld, setActiveTool]
  );

  const handleWheelZoom = useCallback((e: React.WheelEvent<HTMLCanvasElement>) => {
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    camRef.current.zoom = Math.max(0.28, Math.min(2.6, camRef.current.zoom * factor));
  }, []);

  return {
    canvasRef,
    camRef,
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
  };
}
