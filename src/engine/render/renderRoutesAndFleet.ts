import { DIRS_4, GameState, TILE_SIZE } from '../../types/game';
import { idxOf, inBounds } from '../cityGenerator';
import { computeStreetcarStretchPath, getArterialTwinTile } from '../routing/roadLanesAndStreetcar';
import { collectCurbStopClusters } from '../stopPlacement';
import { canPlaceDepotAt } from '../simulation';
import { EDGE_DELTAS, getTerminalAbuttingEdges, tileKey } from '../terminals';
import {
  getMaxPlatformsForTier,
  getStationsCoveringTile,
  getValidAnchorsForTier,
  validatePlatformPlacement,
} from '../stations';
import {
  CameraState,
  RenderBounds,
  RenderOptions,
  drawRouteShield,
  hexToRgba,
  prepareBusRenderPoints,
  simplifyStaircasePath,
  tileToWorldCenter,
  traceSmoothPolyline,
} from './renderUtils';
import {
  findTrackWideningSpan,
  isFreeformCurvedSpec,
  planCurvedCorridor,
  sampleSubLegPolyline,
} from '../trackCurves';

function projectTileToCorridorWorld(
  gameState: GameState,
  tx: number,
  ty: number,
  tier: number
): { x: number; y: number } {
  const tr = gameState.tracks.find((t) => t.x === tx && t.y === ty && t.tier === tier);
  if (tr?.corridorId && tr?.subLegId) {
    const corr = (gameState.trackCorridors || []).find((c) => c.id === tr.corridorId);
    const leg = corr?.subLegs.find((l) => l.id === tr.subLegId);
    if (leg) {
      const targetX = tx + 0.5;
      const targetY = ty + 0.5;
      if (leg.kind === 'tangent') {
        const dx = leg.p1.x - leg.p0.x;
        const dy = leg.p1.y - leg.p0.y;
        const l2 = dx * dx + dy * dy;
        if (l2 > 1e-6) {
          const t = Math.max(
            0,
            Math.min(1, ((targetX - leg.p0.x) * dx + (targetY - leg.p0.y) * dy) / l2)
          );
          return {
            x: (leg.p0.x + dx * t) * TILE_SIZE,
            y: (leg.p0.y + dy * t) * TILE_SIZE,
          };
        }
      } else if (
        leg.cx !== undefined &&
        leg.cy !== undefined &&
        leg.radiusTiles !== undefined
      ) {
        const ang = Math.atan2(targetY - leg.cy, targetX - leg.cx);
        return {
          x: (leg.cx + leg.radiusTiles * Math.cos(ang)) * TILE_SIZE,
          y: (leg.cy + leg.radiusTiles * Math.sin(ang)) * TILE_SIZE,
        };
      }
    }
  }
  return tileToWorldCenter(tx, ty);
}

function isTransitHubTile(
  gameState: GameState,
  tx: number,
  ty: number,
  tier: number
): boolean {
  if (getStationsCoveringTile(gameState, tx, ty, tier).length > 0) return true;
  if (gameState.stations.some((s) => s.x === tx && s.y === ty)) return true;
  if (gameState.loops.some((l) => (l.tier ?? 0) === tier && l.x === tx && l.y === ty)) {
    return true;
  }
  if (
    tier === 0 &&
    (gameState.busTerminals || []).some((bt) =>
      bt.tiles.some((t) => t.x === tx && t.y === ty)
    )
  ) {
    return true;
  }
  return false;
}

function getRhtVectorForStep(
  gameState: GameState,
  gx: number,
  gy: number,
  tier: number,
  mode: 'bus' | 'streetcar' | 'lrt' | 'subway',
  ux: number,
  uy: number,
  staggerPx = 0
): { ox: number; oy: number } {
  const tx = Math.round(gx);
  const ty = Math.round(gy);
  const rx = -uy;
  const ry = ux;

  if (!inBounds(tx, ty)) {
    return { ox: rx * staggerPx * 0.4, oy: ry * staggerPx * 0.4 };
  }
  if (isTransitHubTile(gameState, tx, ty, tier)) {
    return { ox: 0, oy: 0 };
  }

  const rTier = gameState.roadTierArr[idxOf(tx, ty)];
  if (rTier === 5 || rTier === 6) {
    return { ox: rx * staggerPx * 0.4, oy: ry * staggerPx * 0.4 };
  }

  if (mode === 'bus') {
    const laneShift =
      rTier === 4
        ? TILE_SIZE * 0.32
        : rTier === 3
        ? TILE_SIZE * 0.25
        : TILE_SIZE * 0.21;
    const total = laneShift + staggerPx * 0.35;
    return { ox: rx * total, oy: ry * total };
  }

  if ((mode === 'streetcar' || mode === 'lrt') && tier === 0 && (rTier === 3 || rTier === 4)) {
    const domDx = Math.abs(ux) >= Math.abs(uy) ? Math.sign(ux) : 0;
    const domDy = Math.abs(uy) > Math.abs(ux) ? Math.sign(uy) : 0;
    const twin =
      getArterialTwinTile(gameState, tx, ty, domDx, domDy) ||
      getArterialTwinTile(gameState, tx, ty);
    if (twin) {
      const medShift = TILE_SIZE * (rTier === 4 ? 0.34 : 0.25);
      if (twin.axis === 'H') {
        return {
          ox: rx * staggerPx * 0.35,
          oy: (twin.isPositiveSide ? -medShift : medShift) + ry * staggerPx * 0.35,
        };
      }
      return {
        ox: (twin.isPositiveSide ? -medShift : medShift) + rx * staggerPx * 0.35,
        oy: ry * staggerPx * 0.35,
      };
    }
  }

  const baseRailShift = mode === 'streetcar' ? TILE_SIZE * 0.13 : TILE_SIZE * 0.15;
  const railShift = baseRailShift + staggerPx * 0.35;
  return { ox: rx * railShift, oy: ry * railShift };
}

function buildRailRenderPoints(
  gameState: GameState,
  segPath: { x: number; y: number; tier?: number }[],
  fallbackTier: number,
  pinnedCoords: Set<string>,
  mode: 'streetcar' | 'lrt' | 'subway',
  staggerPx: number
): { worldPts: { x: number; y: number }[]; radii: number[] } {
  const corrCache = new Map<string, boolean>();
  const isCorridorTile = (pt: { x: number; y: number; tier?: number }) => {
    const t = pt.tier ?? fallbackTier;
    const k = `${pt.x},${pt.y}:${t}`;
    const cached = corrCache.get(k);
    if (cached !== undefined) return cached;
    const hit = gameState.tracks.some(
      (tr) => tr.x === pt.x && tr.y === pt.y && tr.tier === t && Boolean(tr.corridorId)
    );
    corrCache.set(k, hit);
    return hit;
  };

  // Preserve all orthogonal street/track corners; only simplify inside smooth curved TrackCorridor spans
  const displayGrid: { x: number; y: number; tier?: number }[] = [];
  let i = 0;
  while (i < segPath.length) {
    if (isCorridorTile(segPath[i])) {
      let j = i;
      while (j + 1 < segPath.length && isCorridorTile(segPath[j + 1])) {
        j++;
      }
      const span = segPath.slice(i, j + 1);
      const simp = simplifyStaircasePath(span, pinnedCoords, 0.42);
      for (const sp of simp) {
        const last = displayGrid[displayGrid.length - 1];
        if (!last || last.x !== sp.x || last.y !== sp.y) {
          displayGrid.push({ ...sp, tier: span[0]?.tier ?? fallbackTier });
        }
      }
      i = j + 1;
    } else {
      displayGrid.push(segPath[i]);
      i++;
    }
  }

  const baseWorld = displayGrid.map((pt) =>
    projectTileToCorridorWorld(gameState, pt.x, pt.y, pt.tier ?? fallbackTier)
  );
  const worldPts = applyRhtPolylineOffset(
    gameState,
    baseWorld,
    displayGrid,
    mode,
    fallbackTier,
    staggerPx
  );
  const radii = displayGrid.map((pt) => {
    if (isTransitHubTile(gameState, pt.x, pt.y, pt.tier ?? fallbackTier)) {
      return TILE_SIZE * 0.24;
    }
    return isCorridorTile(pt) ? TILE_SIZE * 0.85 : TILE_SIZE * 0.44;
  });
  return { worldPts, radii };
}

function applyRhtPolylineOffset(
  gameState: GameState,
  worldPts: { x: number; y: number }[],
  gridPts: { x: number; y: number; tier?: number }[],
  mode: 'bus' | 'streetcar' | 'lrt' | 'subway',
  fallbackTier: number,
  staggerPx = 0
): { x: number; y: number }[] {
  if (worldPts.length < 2) return worldPts;
  return worldPts.map((wp, i) => {
    const gp = gridPts[i] || { x: wp.x / TILE_SIZE - 0.5, y: wp.y / TILE_SIZE - 0.5 };
    const tier = gp.tier ?? fallbackTier;

    const pPrev = i > 0 ? worldPts[i - 1] : worldPts[0];
    const pCurr = worldPts[i];
    const pNext = i + 1 < worldPts.length ? worldPts[i + 1] : worldPts[worldPts.length - 1];

    const dxIn = pCurr.x - pPrev.x;
    const dyIn = pCurr.y - pPrev.y;
    const lenIn = Math.hypot(dxIn, dyIn);
    const dxOut = pNext.x - pCurr.x;
    const dyOut = pNext.y - pCurr.y;
    const lenOut = Math.hypot(dxOut, dyOut);

    const uIn = lenIn > 0.01 ? { x: dxIn / lenIn, y: dyIn / lenIn } : null;
    const uOut = lenOut > 0.01 ? { x: dxOut / lenOut, y: dyOut / lenOut } : null;

    if (!uIn && !uOut) return wp;
    if (!uIn && uOut) {
      const off = getRhtVectorForStep(gameState, gp.x, gp.y, tier, mode, uOut.x, uOut.y, staggerPx);
      return { x: wp.x + off.ox, y: wp.y + off.oy };
    }
    if (uIn && !uOut) {
      const off = getRhtVectorForStep(gameState, gp.x, gp.y, tier, mode, uIn.x, uIn.y, staggerPx);
      return { x: wp.x + off.ox, y: wp.y + off.oy };
    }

    const dirDot = uIn!.x * uOut!.x + uIn!.y * uOut!.y;
    if (dirDot < -0.55) {
      // Hairpin reversal tile: stay centered at vertex to cleanly transition sides
      return wp;
    }

    const o1 = getRhtVectorForStep(gameState, gp.x, gp.y, tier, mode, uIn!.x, uIn!.y, staggerPx);
    const o2 = getRhtVectorForStep(gameState, gp.x, gp.y, tier, mode, uOut!.x, uOut!.y, staggerPx);
    const m1 = Math.hypot(o1.ox, o1.oy);
    const m2 = Math.hypot(o2.ox, o2.oy);
    if (m1 < 0.01 && m2 < 0.01) return wp;
    if (m1 < 0.01) return { x: wp.x + o2.ox, y: wp.y + o2.oy };
    if (m2 < 0.01) return { x: wp.x + o1.ox, y: wp.y + o1.oy };

    const n1x = o1.ox / m1;
    const n1y = o1.oy / m1;
    const n2x = o2.ox / m2;
    const n2y = o2.oy / m2;
    const dotN = n1x * n2x + n1y * n2y;
    if (dotN > 0.96) {
      return { x: wp.x + (o1.ox + o2.ox) * 0.5, y: wp.y + (o1.oy + o2.oy) * 0.5 };
    }
    const denom = Math.max(0.75, 1 + dotN);
    return {
      x: wp.x + (o1.ox + o2.ox) / denom,
      y: wp.y + (o1.oy + o2.oy) / denom,
    };
  });
}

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
        size: number
      ) => {
        ctx.save();
        ctx.translate(wx, wy);
        ctx.fillStyle = color;
        ctx.strokeStyle = isManual ? '#fde047' : '#ffffff';
        ctx.lineWidth = 1.25;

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
          3.8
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
            iconSize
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

  // 12b. Live Curved Track Corridor Waypoint & Geometry Preview
  if (
    opts.activeTool?.kind === 'build_track' &&
    isFreeformCurvedSpec(opts.activeTool.specId) &&
    opts.activeTool.waypoints &&
    opts.activeTool.waypoints.length > 0
  ) {
    const wps = opts.activeTool.waypoints;
    const previewWps =
      cam.hoverTile &&
      (wps[wps.length - 1].x !== cam.hoverTile.x || wps[wps.length - 1].y !== cam.hoverTile.y)
        ? [...wps, { x: cam.hoverTile.x, y: cam.hoverTile.y }]
        : wps;

    ctx.save();
    if (previewWps.length >= 2) {
      const plan = planCurvedCorridor(
        gameState,
        opts.activeTool.specId,
        previewWps,
        opts.activeTool.rrCrossingMode ?? 'overpass'
      );
      const pts = plan.subLegs.flatMap((leg, li) => {
        const sPts = sampleSubLegPolyline(leg, 0.22);
        return li === 0 ? sPts : sPts.slice(1);
      });
      if (pts.length >= 2) {
        // Highlight demolished parcels at grade in amber
        for (const dt of plan.costBreakdown.demolishedTiles) {
          ctx.fillStyle = 'rgba(245, 158, 11, 0.34)';
          ctx.strokeStyle = '#fbbf24';
          ctx.lineWidth = 1.6;
          ctx.fillRect(dt.x * TILE_SIZE + 1, dt.y * TILE_SIZE + 1, TILE_SIZE - 2, TILE_SIZE - 2);
          ctx.strokeRect(dt.x * TILE_SIZE + 1, dt.y * TILE_SIZE + 1, TILE_SIZE - 2, TILE_SIZE - 2);
        }
        // Highlight viaduct / RR overpass bridge tiles in sky cyan
        for (const bt of plan.costBreakdown.bridgeTiles) {
          ctx.fillStyle = 'rgba(56, 189, 248, 0.32)';
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 1.6;
          ctx.fillRect(bt.x * TILE_SIZE + 1, bt.y * TILE_SIZE + 1, TILE_SIZE - 2, TILE_SIZE - 2);
          ctx.strokeRect(bt.x * TILE_SIZE + 1, bt.y * TILE_SIZE + 1, TILE_SIZE - 2, TILE_SIZE - 2);
        }
        // Highlight RR underpass crossing tiles in violet
        for (const ut of plan.rrUnderpassTiles || []) {
          ctx.fillStyle = 'rgba(168, 85, 247, 0.36)';
          ctx.strokeStyle = '#c084fc';
          ctx.lineWidth = 1.6;
          ctx.fillRect(ut.x * TILE_SIZE + 1, ut.y * TILE_SIZE + 1, TILE_SIZE - 2, TILE_SIZE - 2);
          ctx.strokeRect(ut.x * TILE_SIZE + 1, ut.y * TILE_SIZE + 1, TILE_SIZE - 2, TILE_SIZE - 2);
        }

        const worldPts = pts.map((p) => ({ x: p.x * TILE_SIZE, y: p.y * TILE_SIZE }));
        ctx.strokeStyle = plan.valid ? 'rgba(16, 185, 129, 0.32)' : 'rgba(239, 68, 68, 0.36)';
        ctx.lineWidth = 13;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        worldPts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
        ctx.stroke();

        ctx.strokeStyle = plan.valid ? '#10b981' : '#ef4444';
        ctx.lineWidth = 4.2;
        ctx.setLineDash([7, 4]);
        ctx.beginPath();
        worldPts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
        ctx.stroke();
        ctx.setLineDash([]);

        // Arc radius badge
        for (const leg of plan.subLegs) {
          if (leg.kind === 'arc' && leg.radiusM) {
            const mx = ((leg.p0.x + leg.p1.x) * 0.5) * TILE_SIZE;
            const my = ((leg.p0.y + leg.p1.y) * 0.5) * TILE_SIZE;
            const tag = `R ${Math.round(leg.radiusM)}m · ${leg.civilMaxSpeed}km/h`;
            ctx.font = '800 8px sans-serif';
            const tw = ctx.measureText(tag).width + 10;
            ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
            ctx.strokeStyle = plan.valid ? '#34d399' : '#f87171';
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.roundRect(mx - tw / 2, my - 8, tw, 16, 4);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#f8fafc';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(tag, mx, my + 0.5);
          }
        }
      }
    }

    wps.forEach((wp, idx) => {
      const p = tileToWorldCenter(wp.x, wp.y);
      ctx.fillStyle = idx === 0 ? '#0ea5e9' : '#10b981';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 8.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 9px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(idx + 1), p.x, p.y + 0.5);
    });
    ctx.restore();
  }

  // 12c. Live Start/End Track Widening Span Highlight Preview
  if (
    opts.activeTool?.kind === 'upgrade_track' &&
    (opts.activeTool.specId === 'upgrade_3track' || opts.activeTool.specId === 'upgrade_4track') &&
    opts.activeTool.spanStart
  ) {
    const upgTool = opts.activeTool;
    const spanStart = upgTool.spanStart!;
    const targetCount: 3 | 4 = upgTool.specId === 'upgrade_3track' ? 3 : 4;
    const tierFilter =
      opts.activeElevationView === 'all' ? -1 : Number(opts.activeElevationView);
    const activeStartTr =
      gameState.tracks.find(
        (t) =>
          t.x === spanStart.x &&
          t.y === spanStart.y &&
          (opts.activeElevationView === 'all' || t.tier === tierFilter)
      ) ||
      gameState.tracks.find((t) => t.x === spanStart.x && t.y === spanStart.y);
    const tier = activeStartTr?.tier ?? tierFilter;
    const endPt = upgTool.spanEnd || cam.hoverTile;

    ctx.save();
    if (endPt) {
      const span = findTrackWideningSpan(
        gameState,
        opts.activeTool.spanStart,
        endPt,
        targetCount,
        tier
      );
      for (const t of span.tiles) {
        const upg = span.upgradeableTiles.some((u) => u.x === t.x && u.y === t.y);
        ctx.fillStyle = span.valid
          ? upg
            ? 'rgba(56, 189, 248, 0.36)'
            : 'rgba(148, 163, 184, 0.2)'
          : 'rgba(239, 68, 68, 0.32)';
        ctx.strokeStyle = span.valid ? (upg ? '#38bdf8' : '#94a3b8') : '#ef4444';
        ctx.lineWidth = 2;
        ctx.fillRect(t.x * TILE_SIZE + 1.5, t.y * TILE_SIZE + 1.5, TILE_SIZE - 3, TILE_SIZE - 3);
        ctx.strokeRect(t.x * TILE_SIZE + 1.5, t.y * TILE_SIZE + 1.5, TILE_SIZE - 3, TILE_SIZE - 3);
      }
    }

    const drawPin = (pt: { x: number; y: number }, label: string, bg: string) => {
      const c = tileToWorldCenter(pt.x, pt.y);
      ctx.fillStyle = bg;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(c.x, c.y, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 9px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, c.x, c.y + 0.5);
    };
    drawPin(opts.activeTool.spanStart, 'S', '#0ea5e9');
    if (opts.activeTool.spanEnd) drawPin(opts.activeTool.spanEnd, 'E', '#f59e0b');
    ctx.restore();
  }

  // 13. Direct Drag-to-Position Depot Placement Footprint Ghost
  if (opts.activeTool?.kind === 'build_depot') {
    const { ghostX, ghostY, w: gw, h: gh } = opts.activeTool;
    const check = canPlaceDepotAt(gameState, ghostX, ghostY, gw, gh);
    const px = ghostX * TILE_SIZE;
    const py = ghostY * TILE_SIZE;
    const pw = gw * TILE_SIZE;
    const ph = gh * TILE_SIZE;

    ctx.save();
    ctx.fillStyle = check.valid ? 'rgba(16, 185, 129, 0.36)' : 'rgba(239, 68, 68, 0.38)';
    ctx.strokeStyle = check.valid ? '#10b981' : '#ef4444';
    ctx.lineWidth = 2.5;
    ctx.fillRect(px, py, pw, ph);
    ctx.strokeRect(px, py, pw, ph);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 9px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(check.valid ? 'DRAG' : 'BLOCKED', px + pw / 2, py + ph / 2);
    ctx.restore();
  }

  // 13b. Live 3D Jenga Station Box Editor Ghost Overlay
  if (opts.activeTool?.kind === 'edit_station_box') {
    const {
      stationId,
      selectedPlatId,
      sx,
      sy,
      activeTier,
      anchorX,
      anchorY,
      orientation,
      slide,
      draftPlatforms,
      draftShafts,
    } = opts.activeTool;

    ctx.save();
    const sp = tileToWorldCenter(sx, sy);
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, 12, 0, Math.PI * 2);
    ctx.stroke();

    for (const dp of draftPlatforms) {
      const xs = dp.tiles.map((t) => t.x);
      const ys = dp.tiles.map((t) => t.y);
      const px = Math.min(...xs) * TILE_SIZE;
      const py = Math.min(...ys) * TILE_SIZE;
      const pw = (Math.max(...xs) - Math.min(...xs) + 1) * TILE_SIZE;
      const ph = (Math.max(...ys) - Math.min(...ys) + 1) * TILE_SIZE;
      const isActiveSelected = dp.id === selectedPlatId;
      const col = dp.tier === -1 ? '#ef4444' : dp.tier === -2 ? '#ec4899' : '#8b5cf6';
      ctx.fillStyle = hexToRgba(col, isActiveSelected ? 0.42 : 0.25);
      ctx.strokeStyle = isActiveSelected ? '#facc15' : col;
      ctx.lineWidth = isActiveSelected ? 3 : 2;
      ctx.fillRect(px + 2, py + 2, pw - 4, ph - 4);
      ctx.strokeRect(px + 2, py + 2, pw - 4, ph - 4);
      if (isActiveSelected) {
        ctx.fillStyle = '#ffffff';
        ctx.font = '900 8px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`3×1 (${dp.tier})`, px + pw / 2, py + ph / 2);
      }
    }

    const anchors = getValidAnchorsForTier(sx, sy, draftPlatforms, draftShafts, activeTier);
    for (const a of anchors) {
      const ax = a.x * TILE_SIZE;
      const ay = a.y * TILE_SIZE;
      const isCurrAnchor = a.x === anchorX && a.y === anchorY;
      ctx.strokeStyle = isCurrAnchor ? '#facc15' : 'rgba(250, 204, 21, 0.65)';
      ctx.lineWidth = isCurrAnchor ? 2.4 : 1.4;
      ctx.setLineDash([4, 3]);
      ctx.strokeRect(ax + 3, ay + 3, TILE_SIZE - 6, TILE_SIZE - 6);
      ctx.setLineDash([]);
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(ax + TILE_SIZE / 2, ay + TILE_SIZE / 2, isCurrAnchor ? 3.5 : 2.3, 0, Math.PI * 2);
      ctx.fill();
    }

    const maxAtTier = getMaxPlatformsForTier(draftPlatforms, draftShafts, activeTier);
    const currAtTier = draftPlatforms.filter((p) => p.tier === activeTier).length;
    const isEditingSelectedOnTier = Boolean(
      selectedPlatId && draftPlatforms.some((p) => p.id === selectedPlatId && p.tier === activeTier)
    );
    if (!isEditingSelectedOnTier && currAtTier < maxAtTier && anchors.length > 0) {
      const check = validatePlatformPlacement(
        gameState,
        stationId,
        sx,
        sy,
        draftPlatforms,
        draftShafts,
        activeTier,
        anchorX,
        anchorY,
        orientation,
        slide
      );
      const xs = check.tiles.map((t) => t.x);
      const ys = check.tiles.map((t) => t.y);
      const px = Math.min(...xs) * TILE_SIZE;
      const py = Math.min(...ys) * TILE_SIZE;
      const pw = (Math.max(...xs) - Math.min(...xs) + 1) * TILE_SIZE;
      const ph = (Math.max(...ys) - Math.min(...ys) + 1) * TILE_SIZE;

      ctx.fillStyle = check.valid ? 'rgba(16, 185, 129, 0.34)' : 'rgba(239, 68, 68, 0.36)';
      ctx.strokeStyle = check.valid ? '#10b981' : '#ef4444';
      ctx.lineWidth = 2.6;
      ctx.fillRect(px + 1.5, py + 1.5, pw - 3, ph - 3);
      ctx.strokeRect(px + 1.5, py + 1.5, pw - 3, ph - 3);

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 8.5px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        check.valid ? `3×1 (${activeTier})` : 'BUFFER CONFLICT',
        px + pw / 2,
        py + ph / 2
      );
    }

    ctx.restore();
  }

  // 13c. Live Surface Bus / Streetcar Terminal Builder Ghost Preview
  if (opts.activeTool?.kind === 'build_bus_terminal') {
    const {
      terminalMode,
      step,
      draftTiles,
      draftStationTiles,
      draftKissRideTiles,
      draftEntrance,
      draftExit,
    } = opts.activeTool;

    const termMode = terminalMode || 'bus';
    const stSet = new Set(draftStationTiles.map((t) => tileKey(t.x, t.y)));
    const krSet = new Set(draftKissRideTiles.map((t) => tileKey(t.x, t.y)));

    ctx.save();
    for (const t of draftTiles) {
      const k = tileKey(t.x, t.y);
      const px = t.x * TILE_SIZE;
      const py = t.y * TILE_SIZE;
      const isSt = stSet.has(k);
      const isKr = krSet.has(k);
      ctx.fillStyle = isSt
        ? 'rgba(56, 189, 248, 0.34)'
        : isKr
        ? 'rgba(45, 212, 191, 0.34)'
        : termMode === 'streetcar'
        ? 'rgba(217, 119, 6, 0.32)'
        : 'rgba(16, 185, 129, 0.32)';
      ctx.strokeStyle = isSt
        ? '#38bdf8'
        : isKr
        ? '#2dd4bf'
        : termMode === 'streetcar'
        ? '#f59e0b'
        : '#10b981';
      ctx.lineWidth = 2;
      ctx.fillRect(px + 1.5, py + 1.5, TILE_SIZE - 3, TILE_SIZE - 3);
      ctx.strokeRect(px + 1.5, py + 1.5, TILE_SIZE - 3, TILE_SIZE - 3);

      ctx.fillStyle = '#f8fafc';
      ctx.font = '900 7.5px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        isSt ? 'STN' : isKr ? 'K&R' : termMode === 'streetcar' ? '+2 SC' : '+4',
        px + TILE_SIZE / 2,
        py + TILE_SIZE / 2
      );
    }

    // Highlight valid road/track-abutting edges during pick_entrance or pick_exit
    if (step === 'pick_entrance' || step === 'pick_exit') {
      const col = step === 'pick_entrance' ? '#34d399' : '#fbbf24';
      for (const t of draftTiles) {
        const edges = getTerminalAbuttingEdges(gameState, t.x, t.y, termMode);
        if (edges.length === 0) continue;
        const c = tileToWorldCenter(t.x, t.y);
        for (const edge of edges) {
          const d = EDGE_DELTAS[edge];
          const ex = c.x + d.dx * (TILE_SIZE * 0.45);
          const ey = c.y + d.dy * (TILE_SIZE * 0.45);
          ctx.fillStyle = col;
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(ex, ey, 4.8, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }
    }

    const sharesEdge = Boolean(
      draftEntrance &&
        draftExit &&
        draftEntrance.x === draftExit.x &&
        draftEntrance.y === draftExit.y &&
        draftEntrance.edgeDir === draftExit.edgeDir
    );
    const drawGhostTag = (
      th: { x: number; y: number; edgeDir: 'N' | 'S' | 'E' | 'W' },
      label: string,
      bg: string,
      laneSideSign: -1 | 0 | 1 = 0
    ) => {
      const d = EDGE_DELTAS[th.edgeDir];
      const c = tileToWorldCenter(th.x, th.y);
      // laneSideSign: +1 = left entry (-d.dy, d.dx), -1 = right exit (d.dy, -d.dx)
      const shift = laneSideSign === 0 ? 0 : TILE_SIZE * 0.28 * laneSideSign;
      const ax = c.x + d.dx * (TILE_SIZE * 0.5) + -d.dy * shift;
      const ay = c.y + d.dy * (TILE_SIZE * 0.5) + d.dx * shift;
      const pillW = laneSideSign === 0 ? 22 : 18;
      const pillH = laneSideSign === 0 ? 13 : 11.5;
      ctx.fillStyle = bg;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(ax - pillW / 2, ay - pillH / 2, pillW, pillH, 3);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#0f172a';
      ctx.font = laneSideSign === 0 ? '900 7.5px sans-serif' : '900 6.8px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, ax, ay + 0.5);
    };
    if (draftEntrance) drawGhostTag(draftEntrance, 'IN', '#34d399', sharesEdge ? 1 : 0);
    if (draftExit) drawGhostTag(draftExit, 'OUT', '#fbbf24', sharesEdge ? -1 : 0);
    ctx.restore();
  }

  // 13d. Streetcar / Rail Stretch Mode Live Path Preview
  if (
    opts.activeTool?.kind === 'build_track' &&
    opts.activeTool.stretchMode &&
    opts.activeTool.stretchStart
  ) {
    const startPt = opts.activeTool.stretchStart;
    const scStartCenter = tileToWorldCenter(startPt.x, startPt.y);
    ctx.save();
    if (cam.hoverTile) {
      const stretchTiles = computeStreetcarStretchPath(
        gameState,
        startPt,
        cam.hoverTile,
        opts.activeTool.specId
      );
      if (stretchTiles.length > 0) {
        for (const stTile of stretchTiles) {
          ctx.fillStyle = 'rgba(16, 185, 129, 0.32)';
          ctx.strokeStyle = '#10b981';
          ctx.lineWidth = 1.8;
          ctx.fillRect(
            stTile.x * TILE_SIZE + 2,
            stTile.y * TILE_SIZE + 2,
            TILE_SIZE - 4,
            TILE_SIZE - 4
          );
          ctx.strokeRect(
            stTile.x * TILE_SIZE + 2,
            stTile.y * TILE_SIZE + 2,
            TILE_SIZE - 4,
            TILE_SIZE - 4
          );
        }
      } else {
        ctx.fillStyle = 'rgba(239, 68, 68, 0.34)';
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 1.8;
        ctx.fillRect(
          cam.hoverTile.x * TILE_SIZE + 2,
          cam.hoverTile.y * TILE_SIZE + 2,
          TILE_SIZE - 4,
          TILE_SIZE - 4
        );
        ctx.strokeRect(
          cam.hoverTile.x * TILE_SIZE + 2,
          cam.hoverTile.y * TILE_SIZE + 2,
          TILE_SIZE - 4,
          TILE_SIZE - 4
        );
      }
    }
    ctx.fillStyle = '#0ea5e9';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(scStartCenter.x, scStartCenter.y, 8.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 8.5px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('S', scStartCenter.x, scStartCenter.y + 0.5);
    ctx.restore();
  }

  // 13e. Interactive ROW Stop Recommender & 1×1 Bike Hub Adjacent Highlights
  if (opts.activeTool?.kind === 'suggest_row_stops') {
    for (const c of opts.activeTool.candidates) {
      if (c.x < minX - 1 || c.x > maxX + 1 || c.y < minY - 1 || c.y > maxY + 1) continue;
      const cc = tileToWorldCenter(c.x, c.y);
      const isSelected = opts.activeTool.selectedCandidateId === c.id;
      const isIsland = c.layout === 'island';
      ctx.save();
      ctx.fillStyle = isIsland ? 'rgba(234, 88, 12, 0.28)' : 'rgba(14, 165, 233, 0.28)';
      ctx.strokeStyle = isSelected ? '#fde047' : isIsland ? '#fb923c' : '#38bdf8';
      ctx.lineWidth = isSelected ? 2.6 : 1.8;
      ctx.beginPath();
      ctx.roundRect(c.x * TILE_SIZE + 2, c.y * TILE_SIZE + 2, TILE_SIZE - 4, TILE_SIZE - 4, 4);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = isIsland ? '#ea580c' : '#0284c7';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(cc.x, cc.y, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.font = '900 8px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(isIsland ? 'I' : 'S', cc.x, cc.y + 0.5);
      ctx.restore();
    }
  } else if (opts.activeTool?.kind === 'build_bike_hub') {
    const bikeTool = opts.activeTool;
    const stn = gameState.stations.find((s) => s.id === bikeTool.stationId);
    if (stn) {
      ctx.save();
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const ax = stn.x + dx;
        const ay = stn.y + dy;
        if (!inBounds(ax, ay)) continue;
        const ati = idxOf(ax, ay);
        const validLand = gameState.zoneArr[ati] !== 0 && gameState.roadTierArr[ati] === 0;
        ctx.fillStyle = validLand ? 'rgba(16, 185, 129, 0.34)' : 'rgba(239, 68, 68, 0.22)';
        ctx.strokeStyle = validLand ? '#34d399' : '#ef4444';
        ctx.lineWidth = 2;
        ctx.setLineDash([3, 2]);
        ctx.fillRect(ax * TILE_SIZE + 2, ay * TILE_SIZE + 2, TILE_SIZE - 4, TILE_SIZE - 4);
        ctx.strokeRect(ax * TILE_SIZE + 2, ay * TILE_SIZE + 2, TILE_SIZE - 4, TILE_SIZE - 4);
      }
      ctx.restore();
    }
  }

  // 14. Hover Cursor & 2-Tile Portal/Ramp Footprint Preview
  if (cam.hoverTile && opts.activeTool?.kind !== 'build_depot') {
    const hx = cam.hoverTile.x * TILE_SIZE;
    const hy = cam.hoverTile.y * TILE_SIZE;
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2;
    ctx.strokeRect(hx + 0.5, hy + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);

    if (
      opts.activeTool &&
      (opts.activeTool.kind === 'build_portal' || opts.activeTool.kind === 'build_ramp')
    ) {
      const dir = DIRS_4[opts.rampDirIdx];
      const tx2 = cam.hoverTile.x + dir.dx;
      const ty2 = cam.hoverTile.y + dir.dy;
      if (inBounds(tx2, ty2)) {
        ctx.strokeStyle = '#facc15';
        ctx.setLineDash([4, 3]);
        ctx.strokeRect(tx2 * TILE_SIZE + 0.5, ty2 * TILE_SIZE + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);
        ctx.setLineDash([]);
      }
    } else if (
      opts.activeTool?.kind === 'build_loop' &&
      (opts.activeTool.shape || '1x1') === '1x2'
    ) {
      const ori = opts.activeTool.orientation || 'H';
      const tx2 = cam.hoverTile.x + (ori === 'H' ? 1 : 0);
      const ty2 = cam.hoverTile.y + (ori === 'V' ? 1 : 0);
      if (inBounds(tx2, ty2)) {
        const bw = (ori === 'H' ? 2 : 1) * TILE_SIZE;
        const bh = (ori === 'V' ? 2 : 1) * TILE_SIZE;
        ctx.strokeStyle = '#facc15';
        ctx.setLineDash([4, 3]);
        ctx.strokeRect(hx + 0.5, hy + 0.5, bw - 1, bh - 1);
        ctx.setLineDash([]);
      }
    } else if (!opts.activeTool) {
      const hiddenPoi = gameState.pois.find(
        (p) => p.hiddenIcon && p.x === cam.hoverTile!.x && p.y === cam.hoverTile!.y
      );
      if (hiddenPoi) {
        ctx.save();
        ctx.font = '700 8.5px sans-serif';
        const tw = ctx.measureText(hiddenPoi.name).width;
        const bw = tw + 10;
        const bh = 15;
        const bx = hx + TILE_SIZE / 2 - bw / 2;
        const by = hy - bh - 4;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(bx, by, bw, bh, 4);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#fef3c7';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(hiddenPoi.name, hx + TILE_SIZE / 2, by + bh / 2 + 0.5);
        ctx.restore();
      }
    }
  }
}
