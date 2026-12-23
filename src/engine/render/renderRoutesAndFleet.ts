import { GameState, TILE_SIZE } from '../../types/game';
import { collectCurbStopClusters } from '../stopPlacement';
import {
  CameraState,
  RenderBounds,
  RenderOptions,
  drawRouteShield,
  prepareBusRenderPoints,
  tileToWorldCenter,
  traceSmoothPolyline,
} from './renderUtils';
import {
  applyRhtPolylineOffset,
  buildRailRenderPoints,
  getRhtVectorForStep,
  projectTileToCorridorWorld,
} from './routeRenderGeometry';
import { renderBuildPreviews } from './renderBuildPreviews';

export function renderRoutesAndFleet(
  ctx: CanvasRenderingContext2D,
  gameState: GameState,
  cam: CameraState,
  opts: RenderOptions,
  bounds: RenderBounds
): void {
  const { minX, maxX, minY, maxY } = bounds;

  // 8. Render Transit Routes
  const shieldEnabled = opts.showRouteShields ?? gameState.settings?.showRouteShields ?? true;
  const placedShields: { x: number; y: number }[] = [];
  const minShieldSepWorld = 34 / Math.max(0.45, cam.zoom);

  const viewTierFilter =
    opts.activeElevationView === 'all' ? null : Number(opts.activeElevationView);

  gameState.routes.forEach((route, rIdx) => {
    if (!route.path || route.path.length < 2) return;
    const isSelected = route.id === opts.selectedRouteId;
    const offset = gameState.routes.length > 1 ? ((rIdx % 5) - 2) * 1.6 : 0;
    const pinnedStops = new Set((route.stops || []).map((s) => `${s.x},${s.y}`));

    // Split route into contiguous visible segments matching the active elevation view
    const visibleSegments: typeof route.path[] = [];
    if (viewTierFilter === null) {
      visibleSegments.push(route.path);
    } else {
      let currentSeg: typeof route.path = [];
      for (let i = 0; i < route.path.length; i++) {
        const pt = route.path[i];
        const ptTier = pt.tier ?? 0;
        if (ptTier === viewTierFilter) {
          if (currentSeg.length === 0 && i > 0) {
            currentSeg.push(route.path[i - 1]); // portal/ramp bridge entry
          }
          currentSeg.push(pt);
        } else if (currentSeg.length > 0) {
          currentSeg.push(pt); // portal/ramp bridge exit
          if (currentSeg.length >= 2) visibleSegments.push(currentSeg);
          currentSeg = [];
        }
      }
      if (currentSeg.length >= 2) visibleSegments.push(currentSeg);
    }

    for (const segPath of visibleSegments) {
      const segTier = segPath[0]?.tier ?? 0;
      let worldPts: { x: number; y: number }[];
      let radii: number | number[];

      if (route.mode === 'bus') {
        const prepped = prepareBusRenderPoints(gameState, segPath, pinnedStops);
        const baseWorld = prepped.pts.map((pt) => tileToWorldCenter(pt.x, pt.y));
        worldPts = applyRhtPolylineOffset(gameState, baseWorld, prepped.pts, route.mode, segTier, offset);
        radii = prepped.radii;
      } else {
        const railBuilt = buildRailRenderPoints(
          gameState,
          segPath,
          segTier,
          pinnedStops,
          route.mode,
          offset
        );
        worldPts = railBuilt.worldPts;
        radii = railBuilt.radii;
      }

      ctx.save();
      ctx.strokeStyle = route.color;
      ctx.lineWidth = isSelected ? 5 : route.mode === 'subway' ? 3.8 : 2.8;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      traceSmoothPolyline(ctx, worldPts, radii);
      ctx.stroke();
      ctx.restore();

      if (shieldEnabled && cam.zoom >= 0.58 && worldPts.length >= 2) {
        const shieldLabel = `${route.num}${route.branchLetter || ''}`;
        let totalWorldLen = 0;
        const cumLens = [0];
        for (let i = 1; i < worldPts.length; i++) {
          totalWorldLen += Math.hypot(
            worldPts[i].x - worldPts[i - 1].x,
            worldPts[i].y - worldPts[i - 1].y
          );
          cumLens.push(totalWorldLen);
        }

        if (totalWorldLen > 20) {
          const spacing = Math.max(220, 260 / Math.min(1.25, cam.zoom));
          const targets: number[] = [];
          if (totalWorldLen < spacing * 0.9) {
            targets.push(totalWorldLen * 0.5);
          } else {
            for (let d = spacing * 0.45; d < totalWorldLen - 35; d += spacing) {
              targets.push(d);
            }
            if (targets.length === 0) targets.push(totalWorldLen * 0.5);
          }

          const shieldScale = 1 / Math.max(0.7, Math.min(1.25, cam.zoom));
          let segIdx = 0;
          for (const targetD of targets) {
            while (segIdx + 1 < cumLens.length && cumLens[segIdx + 1] < targetD) {
              segIdx++;
            }
            if (segIdx + 1 >= worldPts.length) break;
            const segStart = cumLens[segIdx];
            const segEnd = cumLens[segIdx + 1];
            const t = segEnd > segStart ? (targetD - segStart) / (segEnd - segStart) : 0;
            const sx = worldPts[segIdx].x + (worldPts[segIdx + 1].x - worldPts[segIdx].x) * t;
            const sy = worldPts[segIdx].y + (worldPts[segIdx + 1].y - worldPts[segIdx].y) * t;

            const tileX = sx / TILE_SIZE;
            const tileY = sy / TILE_SIZE;
            if (tileX < minX - 1 || tileX > maxX + 1 || tileY < minY - 1 || tileY > maxY + 1) {
              continue;
            }
            const collides = placedShields.some(
              (p) => Math.hypot(p.x - sx, p.y - sy) < minShieldSepWorld
            );
            if (collides) continue;

            placedShields.push({ x: sx, y: sy });
            drawRouteShield(ctx, sx, sy, shieldLabel, route.color, shieldScale);
          }
        }
      }
    }
  });

  // Curb-Edge Transit Stops
  const visibleStopRouteIds = new Set<string>();
  if (opts.showAllStops) {
    for (const r of gameState.routes) visibleStopRouteIds.add(r.id);
  } else {
    if (opts.highlightRouteStopsId) visibleStopRouteIds.add(opts.highlightRouteStopsId);
    if (opts.selectedRouteId) visibleStopRouteIds.add(opts.selectedRouteId);
    if (opts.activeTool?.kind === 'place_stops') {
      visibleStopRouteIds.add(opts.activeTool.routeId);
    }
  }

  if (visibleStopRouteIds.size > 0) {
    const routesForStops =
      viewTierFilter === null
        ? gameState.routes
        : gameState.routes.map((r) => ({
            ...r,
            stops: (r.stops || []).filter((s) => {
              const sTier =
                s.tier ??
                (s.pathIdx !== undefined ? r.path[s.pathIdx]?.tier : undefined) ??
                0;
              return sTier === viewTierFilter;
            }),
          }));
    const clusters = collectCurbStopClusters(routesForStops, visibleStopRouteIds, gameState);
    for (const cluster of clusters) {
      if (
        cluster.x < minX - 1 ||
        cluster.x > maxX + 1 ||
        cluster.y < minY - 1 ||
        cluster.y > maxY + 1
      ) {
        continue;
      }

      const drawServiceShape = (
        wx: number,
        wy: number,
        category: 'Local' | 'Express' | 'Night',
        color: string,
        isManual: boolean,
        size: number,
        isTerminus = false
      ) => {
        ctx.save();
        ctx.translate(wx, wy);
        ctx.fillStyle = color;
        ctx.strokeStyle = isTerminus ? '#e879f9' : isManual ? '#fde047' : '#ffffff';
        ctx.lineWidth = isTerminus ? 2.2 : 1.25;

        if (category === 'Express') {
          ctx.rotate(Math.PI / 4);
          const s = size * 0.92;
          ctx.fillRect(-s, -s, s * 2, s * 2);
          ctx.strokeRect(-s, -s, s * 2, s * 2);
        } else if (category === 'Night') {
          const r = size * 1.18;
          ctx.beginPath();
          ctx.moveTo(0, -r);
          ctx.lineTo(r * 0.92, r * 0.78);
          ctx.lineTo(-r * 0.92, r * 0.78);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.arc(0, 0, size, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      };

      const isClusterHovered = opts.hoveredStopClusterId === cluster.id;

      if (cluster.overflowCount) {
        const primaryEntry =
          cluster.entries.find((e) => e.route.id === opts.selectedRouteId) ||
          cluster.entries[0];
        const isSelected = cluster.entries.some(
          (e) =>
            opts.selectedStopRef?.routeId === e.route.id &&
            opts.selectedStopRef?.stopId === e.stop.id
        );
        const stopColor = primaryEntry.route.color || '#dc2626';
        const anyManual = cluster.entries.some((e) => e.stop.manual);
        const anyTerminus = cluster.entries.some((e) => Boolean(e.stop.isTerminus));

        if (isSelected || isClusterHovered) {
          ctx.save();
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(cluster.anchorWx, cluster.anchorWy, 7.2, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        drawServiceShape(
          cluster.anchorWx,
          cluster.anchorWy,
          cluster.category,
          stopColor,
          anyManual,
          3.8,
          anyTerminus
        );

        const badgeX = cluster.anchorWx - cluster.curbDx * 5.2;
        const badgeY = cluster.anchorWy - cluster.curbDy * 5.2;
        const badgeText = `x${cluster.overflowCount}`;
        ctx.save();
        ctx.font = '900 7px sans-serif';
        const tw = ctx.measureText(badgeText).width;
        const bw = Math.max(12, tw + 4);
        ctx.fillStyle = '#0f172a';
        ctx.strokeStyle = '#facc15';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(badgeX - bw / 2, badgeY - 4.5, bw, 9, 2.5);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#fef08a';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(badgeText, badgeX, badgeY + 0.5);
        ctx.restore();
      } else {
        const iconSize = cluster.icons.length >= 2 ? 2.65 : 3.6;
        for (const ic of cluster.icons) {
          const isSelectedStop =
            opts.selectedStopRef?.routeId === ic.entry.route.id &&
            opts.selectedStopRef?.stopId === ic.entry.stop.id;
          const stopColor = ic.entry.route.color || '#dc2626';

          if (isSelectedStop || isClusterHovered) {
            ctx.save();
            ctx.strokeStyle = '#38bdf8';
            ctx.lineWidth = 1.9;
            ctx.beginPath();
            ctx.arc(ic.wx, ic.wy, iconSize + 2.4, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
          }

          drawServiceShape(
            ic.wx,
            ic.wy,
            cluster.category,
            stopColor,
            Boolean(ic.entry.stop.manual),
            iconSize,
            Boolean(ic.entry.stop.isTerminus)
          );
        }
      }
    }
  }

  // Active Route-in-Progress Preview + Auto-Finish Closing Leg + Numbered Waypoint Pins
  if (
    opts.activeTool &&
    (opts.activeTool.kind === 'draw_route' || opts.activeTool.kind === 'branch_draw')
  ) {
    const wpPinned = new Set(opts.activeTool.waypoints.map((w) => `${w.x},${w.y}`));

    if (opts.activeTool.previewPath.length > 0) {
      const prevTier = opts.activeTool.previewPath[0]?.tier ?? 0;
      let prevWorld: { x: number; y: number }[];
      let prevRadii: number | number[];
      if (opts.activeTool.mode === 'bus') {
        const prepped = prepareBusRenderPoints(gameState, opts.activeTool.previewPath, wpPinned);
        const baseWorld = prepped.pts.map((pt) => tileToWorldCenter(pt.x, pt.y));
        prevWorld = applyRhtPolylineOffset(
          gameState,
          baseWorld,
          prepped.pts,
          opts.activeTool.mode,
          prevTier,
          0
        );
        prevRadii = prepped.radii;
      } else {
        const railBuilt = buildRailRenderPoints(
          gameState,
          opts.activeTool.previewPath,
          prevTier,
          wpPinned,
          opts.activeTool.mode,
          0
        );
        prevWorld = railBuilt.worldPts;
        prevRadii = railBuilt.radii;
      }

      ctx.save();
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 4.5;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.setLineDash([7, 5]);
      traceSmoothPolyline(ctx, prevWorld, prevRadii);
      ctx.stroke();
      ctx.restore();
    }

    if (opts.activeTool.closingPreviewLeg && opts.activeTool.closingPreviewLeg.length >= 2) {
      const closeTier = opts.activeTool.closingPreviewLeg[0]?.tier ?? 0;
      let closeWorld: { x: number; y: number }[];
      let closeRadii: number | number[];
      if (opts.activeTool.mode === 'bus') {
        const prepped = prepareBusRenderPoints(
          gameState,
          opts.activeTool.closingPreviewLeg,
          wpPinned
        );
        const baseWorld = prepped.pts.map((pt) => tileToWorldCenter(pt.x, pt.y));
        closeWorld = applyRhtPolylineOffset(
          gameState,
          baseWorld,
          prepped.pts,
          opts.activeTool.mode,
          closeTier,
          0
        );
        closeRadii = prepped.radii;
      } else {
        const railBuilt = buildRailRenderPoints(
          gameState,
          opts.activeTool.closingPreviewLeg,
          closeTier,
          wpPinned,
          opts.activeTool.mode,
          0
        );
        closeWorld = railBuilt.worldPts;
        closeRadii = railBuilt.radii;
      }
      ctx.save();
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 4.5;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.setLineDash([6, 4]);
      traceSmoothPolyline(ctx, closeWorld, closeRadii);
      ctx.stroke();
      ctx.restore();
    }

    opts.activeTool.waypoints.forEach((wp, idx) => {
      const p = tileToWorldCenter(wp.x, wp.y);
      const isStart = idx === 0;
      ctx.save();
      ctx.fillStyle = isStart ? '#0ea5e9' : '#16a34a';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, isStart ? 9.5 : 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 9.5px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(idx + 1), p.x, p.y + 0.5);
      ctx.restore();
    });
  }

  // 12. Render Live Directional Vehicles
  for (const veh of gameState.activeVehicles) {
    const route = gameState.routes.find((r) => r.id === veh.routeId);
    if (!route || route.path.length < 2) continue;
    const idx = Math.floor(veh.progress);
    const pt = route.path[idx];
    if (viewTierFilter !== null && (pt.tier ?? 0) !== viewTierFilter) continue;
    if (pt.x < minX - 2 || pt.x > maxX + 2 || pt.y < minY - 2 || pt.y > maxY + 2) continue;

    const frac = veh.progress - idx;
    const p1 =
      route.mode === 'bus'
        ? tileToWorldCenter(pt.x, pt.y)
        : projectTileToCorridorWorld(gameState, pt.x, pt.y, pt.tier ?? 0);
    const nextIdx = Math.min(route.path.length - 1, idx + 1);
    const nextPt = route.path[nextIdx];
    const p2 =
      route.mode === 'bus'
        ? tileToWorldCenter(nextPt.x, nextPt.y)
        : projectTileToCorridorWorld(gameState, nextPt.x, nextPt.y, nextPt.tier ?? 0);

    let dx = (p2.x - p1.x) * veh.dir;
    let dy = (p2.y - p1.y) * veh.dir;
    if (dx === 0 && dy === 0 && idx > 0) {
      const prevPt = route.path[idx - 1];
      const pPrev =
        route.mode === 'bus'
          ? tileToWorldCenter(prevPt.x, prevPt.y)
          : projectTileToCorridorWorld(gameState, prevPt.x, prevPt.y, prevPt.tier ?? 0);
      dx = (p1.x - pPrev.x) * veh.dir;
      dy = (p1.y - pPrev.y) * veh.dir;
    }
    const segLen = Math.hypot(dx, dy) || 1;
    const ux = dx / segLen;
    const uy = dy / segLen;
    const gx = pt.x + (route.path[nextIdx].x - pt.x) * frac;
    const gy = pt.y + (route.path[nextIdx].y - pt.y) * frac;
    const laneOff = getRhtVectorForStep(gameState, gx, gy, pt.tier ?? 0, route.mode, ux, uy, 0);

    const vx = p1.x + (p2.x - p1.x) * frac + laneOff.ox;
    const vy = p1.y + (p2.y - p1.y) * frac + laneOff.oy;
    const angle = Math.atan2(dy, dx);

    const specId = veh.specId || route.vehSpecId;
    let len = route.mode === 'subway' ? 10.5 : 7.6;
    let wid = route.mode === 'subway' ? 5.4 : 4.0;
    if (specId === 'vicinity30') {
      len = 6.2;
      wid = 3.6;
    } else if (specId === 'lfs_artic') {
      len = 10.4;
      wid = 4.1;
    } else if (specId === 'pcc' || specId === 'clrv') {
      len = 7.8;
      wid = 4.0;
    } else if (specId === 'alrv' || specId === 'flexity_outlook') {
      len = 10.2;
      wid = 4.2;
    } else if (specId === 'flexity_freedom' || specId === 'icts_mk1') {
      len = 9.8;
      wid = 4.5;
    } else if (specId === 'citadis_spirit' || specId === 'icts_mk3') {
      len = 12.0;
      wid = 4.7;
    } else if (specId === 'gloucester_g') {
      len = 9.2;
      wid = 5.2;
    } else if (specId === 'tr_6car') {
      len = 13.0;
      wid = 5.6;
    }

    ctx.save();
    ctx.translate(vx, vy);
    ctx.rotate(angle);
    ctx.fillStyle = veh.color;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(-len / 2, -wid / 2, len, wid, 2);
    ctx.fill();
    ctx.stroke();
    if (len >= 10) {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.58)';
      ctx.fillRect(-0.65, -wid / 2 + 0.6, 1.3, wid - 1.2);
    }
    ctx.restore();
  }

  renderBuildPreviews(ctx, gameState, cam, opts, bounds);
}
