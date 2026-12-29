// Extracted verbatim from renderRoutesAndFleet.ts lines 782–1391
import { DEFAULT_ROUTE_COLORS, DIRS_4, GameState, INFRA_SPECS, TILE_SIZE } from '../../types/game';
import { idxOf, inBounds } from '../cityGenerator';
import { computeStreetcarStretchPath } from '../routing/roadLanesAndStreetcar';
import { canPlaceDepotAt } from '../simulation';
import { EDGE_DELTAS, getTerminalAbuttingEdges, tileKey } from '../terminals';
import {
  getMaxPlatformsForTier,
  getValidAnchorsForTier,
  validatePlatformPlacement,
} from '../stations';
import {
  CameraState,
  RenderBounds,
  RenderOptions,
  hexToRgba,
  tileToWorldCenter,
} from './renderUtils';
import { isRailSystemCompatibleWithMode, isTrackCompatibleWithMode } from '../railConnectivity';
import {
  findTrackWideningSpan,
  getAnchorConstraint,
  isFreeformCurvedSpec,
  planCurvedCorridor,
  sampleSubLegPolyline,
} from '../trackCurves';

export function renderBuildPreviews(
  ctx: CanvasRenderingContext2D,
  gameState: GameState,
  cam: CameraState,
  opts: RenderOptions,
  bounds: RenderBounds
): void {
  const { minX, maxX, minY, maxY } = bounds;

  // 12b. Curved Track Corridor Anchor/Branch Target Rings & Waypoint Preview
  if (
    opts.activeTool?.kind === 'build_track' &&
    isFreeformCurvedSpec(opts.activeTool.specId)
  ) {
    const spec = INFRA_SPECS[opts.activeTool.specId];
    const wps = opts.activeTool.waypoints || [];

    // Highlight snappable station ends, portal ends, open track stubs, and trunk branch nodes
    if (spec && spec.tier !== undefined && spec.mode) {
      const targetTier = spec.tier;
      const targetMode = spec.mode;
      const trackKeySet = new Set<string>();
      const compatTracks: typeof gameState.tracks = [];
      for (const tr of gameState.tracks) {
        if (tr.tier === targetTier && isTrackCompatibleWithMode(tr, targetMode)) {
          trackKeySet.add(`${tr.x},${tr.y}`);
          compatTracks.push(tr);
        }
      }

      ctx.save();
      const drawnRingKeys = new Set<string>();
      const drawTargetRing = (
        tx: number,
        ty: number,
        stroke: string,
        radius = 5.4,
        alpha = 0.85,
        dashed = false
      ) => {
        if (tx < minX - 1 || tx > maxX + 1 || ty < minY - 1 || ty > maxY + 1) return;
        const k = `${tx},${ty}`;
        if (drawnRingKeys.has(k)) return;
        drawnRingKeys.add(k);
        const c = tileToWorldCenter(tx, ty);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 1.8;
        if (dashed) ctx.setLineDash([3, 2]);
        ctx.beginPath();
        ctx.arc(c.x, c.y, radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      };

      // 3x1 Station matching-tier platform highlight, short ends & open abutting tiles
      for (const stn of gameState.stations) {
        const hasMultipleTiers = new Set((stn.platforms || []).map((p) => p.tier)).size > 1;
        for (const plat of stn.platforms || []) {
          if (plat.tier !== targetTier || plat.tiles.length < 2) continue;
          if (!isRailSystemCompatibleWithMode(plat.railSystem, targetMode, stn.mode, stn.isUnion)) {
            continue;
          }
          // Soft translucent glow over matching-tier platform tiles
          let minPx = Infinity, minPy = Infinity, maxPx = -Infinity, maxPy = -Infinity;
          for (const pt of plat.tiles) {
            minPx = Math.min(minPx, pt.x);
            minPy = Math.min(minPy, pt.y);
            maxPx = Math.max(maxPx, pt.x);
            maxPy = Math.max(maxPy, pt.y);
          }
          const glowCol = targetMode === 'subway' ? '#facc15' : '#38bdf8';
          if (maxPx >= minX - 1 && minPx <= maxX + 1 && maxPy >= minY - 1 && minPy <= maxY + 1) {
            ctx.save();
            ctx.fillStyle = targetMode === 'subway' ? 'rgba(250, 204, 21, 0.16)' : 'rgba(56, 189, 248, 0.18)';
            ctx.strokeStyle = glowCol;
            ctx.globalAlpha = 0.72;
            ctx.lineWidth = 1.6;
            const rx = minPx * TILE_SIZE + 1;
            const ry = minPy * TILE_SIZE + 1;
            const rw = (maxPx - minPx + 1) * TILE_SIZE - 2;
            const rh = (maxPy - minPy + 1) * TILE_SIZE - 2;
            ctx.beginPath();
            ctx.roundRect(rx, ry, rw, rh, 3);
            ctx.fill();
            ctx.stroke();
            if (hasMultipleTiers && cam.zoom >= 0.45) {
              ctx.globalAlpha = 0.95;
              const tag = targetTier > 0 ? `T+${targetTier}` : targetTier === 0 ? 'T0' : `T${targetTier}`;
              ctx.font = 'bold 8px ui-monospace, monospace';
              const tw = ctx.measureText(tag).width + 6;
              ctx.fillStyle = '#0f172a';
              ctx.beginPath();
              ctx.roundRect(rx + rw / 2 - tw / 2, ry - 11, tw, 10, 3);
              ctx.fill();
              ctx.fillStyle = glowCol;
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText(tag, rx + rw / 2, ry - 6);
            }
            ctx.restore();
          }

          const mid = plat.tiles[Math.floor(plat.tiles.length / 2)];
          for (const endIdx of [0, plat.tiles.length - 1]) {
            const endTile = plat.tiles[endIdx];
            const outDx = Math.sign(endTile.x - mid.x);
            const outDy = Math.sign(endTile.y - mid.y);
            const abutX = endTile.x + outDx;
            const abutY = endTile.y + outDy;
            if (inBounds(abutX, abutY) && !trackKeySet.has(`${abutX},${abutY}`)) {
              drawTargetRing(abutX, abutY, glowCol, 6.2, 0.92, true);
            }
            drawTargetRing(endTile.x, endTile.y, glowCol, 5.6, 0.88);
          }
        }
      }

      // Portal & ramp endpoints matching targetTier
      for (const por of gameState.portals) {
        if (por.fromTier === targetTier) {
          drawTargetRing(por.x, por.y, '#fbbf24', 5.8, 0.9);
        }
        if (por.toTier === targetTier) {
          drawTargetRing(por.x2, por.y2, '#fbbf24', 5.8, 0.9);
        }
      }

      // Open track stubs / tail tracks (bright emerald) + mid-corridor branch nodes (soft mint)
      for (const tr of compatTracks) {
        if (tr.x < minX - 1 || tr.x > maxX + 1 || tr.y < minY - 1 || tr.y > maxY + 1) continue;
        let nbrCount = 0;
        if (trackKeySet.has(`${tr.x - 1},${tr.y}`)) nbrCount++;
        if (trackKeySet.has(`${tr.x + 1},${tr.y}`)) nbrCount++;
        if (trackKeySet.has(`${tr.x},${tr.y - 1}`)) nbrCount++;
        if (trackKeySet.has(`${tr.x},${tr.y + 1}`)) nbrCount++;
        if (nbrCount <= 1 || tr.isTailTrack) {
          drawTargetRing(tr.x, tr.y, '#34d399', 5.8, 0.9);
        } else if (cam.zoom >= 0.58) {
          const k = `${tr.x},${tr.y}`;
          if (!drawnRingKeys.has(k)) {
            drawnRingKeys.add(k);
            const c = tileToWorldCenter(tr.x, tr.y);
            ctx.fillStyle = 'rgba(110, 231, 183, 0.48)';
            ctx.beginPath();
            ctx.arc(c.x, c.y, 2.7, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
      ctx.restore();
    }
  }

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
      }
    }

    // Dashed Point-1 exit heading ray when starting from a locked station end or branch stub
    const spec = INFRA_SPECS[opts.activeTool.specId];
    if (
      wps.length === 1 &&
      spec &&
      spec.tier !== undefined &&
      spec.mode
    ) {
      const startAnchor = getAnchorConstraint(gameState, wps[0].x, wps[0].y, spec.tier, spec.mode);
      if (startAnchor?.tangent && !startAnchor.isPlatformSideBlocked) {
        const origin = startAnchor.affixEdgePt || { x: wps[0].x + 0.5, y: wps[0].y + 0.5 };
        const ox = origin.x * TILE_SIZE;
        const oy = origin.y * TILE_SIZE;
        const dir = startAnchor.tangent;
        const rayLenPx = 2.4 * TILE_SIZE;
        const drawHeadingRay = (dx: number, dy: number) => {
          ctx.save();
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 2.2;
          ctx.setLineDash([5, 4]);
          ctx.beginPath();
          ctx.moveTo(ox, oy);
          ctx.lineTo(ox + dx * rayLenPx, oy + dy * rayLenPx);
          ctx.stroke();
          ctx.setLineDash([]);

          if (startAnchor.throatPt) {
            const txPx = startAnchor.throatPt.x * TILE_SIZE;
            const tyPx = startAnchor.throatPt.y * TILE_SIZE;
            ctx.strokeStyle = '#fbbf24';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(txPx - dy * 7, tyPx + dx * 7);
            ctx.lineTo(txPx + dy * 7, tyPx - dx * 7);
            ctx.stroke();
          }
          ctx.restore();
        };
        drawHeadingRay(dir.dx, dir.dy);
        if (startAnchor.bidirectional) {
          drawHeadingRay(-dir.dx, -dir.dy);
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

    const defaultCols = gameState.settings?.defaultRouteColors || DEFAULT_ROUTE_COLORS;
    for (const dp of draftPlatforms) {
      const xs = dp.tiles.map((t) => t.x);
      const ys = dp.tiles.map((t) => t.y);
      const px = Math.min(...xs) * TILE_SIZE;
      const py = Math.min(...ys) * TILE_SIZE;
      const pw = (Math.max(...xs) - Math.min(...xs) + 1) * TILE_SIZE;
      const ph = (Math.max(...ys) - Math.min(...ys) + 1) * TILE_SIZE;
      const isActiveSelected = dp.id === selectedPlatId;
      const isLrtDraft = dp.railSystem === 'light_rail';
      const modeCol = isLrtDraft ? defaultCols.lrt : defaultCols.subway;
      const cornerR = isLrtDraft ? 8 : 3;
      ctx.fillStyle = isLrtDraft ? 'rgba(71, 85, 105, 0.72)' : 'rgba(11, 15, 25, 0.80)';
      ctx.strokeStyle = modeCol;
      ctx.lineWidth = 3.0;
      ctx.beginPath();
      ctx.roundRect(px + 2.5, py + 2.5, pw - 5, ph - 5, cornerR);
      ctx.fill();
      ctx.stroke();

      if (isActiveSelected) {
        ctx.save();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.8;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.roundRect(px - 0.5, py - 0.5, pw + 1, ph + 1, cornerR + 2);
        ctx.stroke();
        ctx.restore();

        const tierTxt = dp.tier > 0 ? `+${dp.tier}` : `${dp.tier}`;
        const sysTxt = isLrtDraft ? 'LRT' : 'SUB';
        ctx.fillStyle = '#ffffff';
        ctx.font = '900 7.5px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${sysTxt} ${tierTxt}`, px + pw / 2, py + ph / 2);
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
      const tierTag = activeTier > 0 ? `+${activeTier}` : `${activeTier}`;
      const conflictTag = check.reason?.toLowerCase().includes('road')
        ? 'ROAD BLOCK'
        : check.reason?.toLowerCase().includes('water')
        ? 'WATER BLOCK'
        : 'BUFFER CONFLICT';
      ctx.fillText(
        check.valid ? `3×1 (${tierTag})` : conflictTag,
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

  // 13f. Interactive 2-Tile Portal / Ramp Directional Ghost Preview
  if (
    opts.activeTool &&
    (opts.activeTool.kind === 'build_portal' || opts.activeTool.kind === 'build_ramp')
  ) {
    const spec = INFRA_SPECS[opts.activeTool.specId];
    const gx = opts.activeTool.ghostX ?? cam.hoverTile?.x;
    const gy = opts.activeTool.ghostY ?? cam.hoverTile?.y;
    if (
      gx !== undefined &&
      gy !== undefined &&
      spec &&
      spec.fromTier !== undefined &&
      spec.toTier !== undefined
    ) {
      const dir = DIRS_4[opts.rampDirIdx];
      const tx2 = gx + dir.dx;
      const ty2 = gy + dir.dy;
      const twoBounds = inBounds(gx, gy) && inBounds(tx2, ty2);
      const isRamp = opts.activeTool.kind === 'build_ramp';
      const accent = isRamp ? '#fb923c' : '#38bdf8';
      const fromLbl = spec.fromTier > 0 ? `+${spec.fromTier}` : `${spec.fromTier}`;
      const toLbl = spec.toTier > 0 ? `+${spec.toTier}` : `${spec.toTier}`;
      const p1 = tileToWorldCenter(gx, gy);
      const p2 = tileToWorldCenter(tx2, ty2);
      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len;
      const uy = dy / len;
      const nx = -uy;
      const ny = ux;

      ctx.save();
      // Tile 1 (fromTier entry)
      ctx.fillStyle = twoBounds ? hexToRgba(accent, 0.28) : 'rgba(239, 68, 68, 0.34)';
      ctx.strokeStyle = twoBounds ? accent : '#ef4444';
      ctx.lineWidth = 2.4;
      ctx.fillRect(gx * TILE_SIZE + 1, gy * TILE_SIZE + 1, TILE_SIZE - 2, TILE_SIZE - 2);
      ctx.strokeRect(gx * TILE_SIZE + 1, gy * TILE_SIZE + 1, TILE_SIZE - 2, TILE_SIZE - 2);

      // Tile 2 (toTier exit)
      if (inBounds(tx2, ty2)) {
        ctx.fillStyle = 'rgba(250, 204, 21, 0.22)';
        ctx.strokeStyle = '#facc15';
        ctx.lineWidth = 2.2;
        ctx.setLineDash([4, 3]);
        ctx.fillRect(tx2 * TILE_SIZE + 1, ty2 * TILE_SIZE + 1, TILE_SIZE - 2, TILE_SIZE - 2);
        ctx.strokeRect(tx2 * TILE_SIZE + 1, ty2 * TILE_SIZE + 1, TILE_SIZE - 2, TILE_SIZE - 2);
        ctx.setLineDash([]);
      }

      // Twin rail ghost + bright directional arrow fromTile -> toTile
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.85)';
      ctx.lineWidth = 1.4;
      for (const off of [-2.4, 2.4]) {
        ctx.beginPath();
        ctx.moveTo(p1.x + nx * off, p1.y + ny * off);
        ctx.lineTo(p2.x + nx * off, p2.y + ny * off);
        ctx.stroke();
      }

      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(p1.x + ux * 3, p1.y + uy * 3);
      ctx.lineTo(p2.x - ux * 3, p2.y - uy * 3);
      ctx.stroke();

      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.moveTo(p2.x - ux * 1, p2.y - uy * 1);
      ctx.lineTo(p2.x - ux * 7.5 - nx * 4.2, p2.y - uy * 7.5 - ny * 4.2);
      ctx.lineTo(p2.x - ux * 7.5 + nx * 4.2, p2.y - uy * 7.5 + ny * 4.2);
      ctx.closePath();
      ctx.fill();

      // Clear tier pills at p1 and p2
      const drawEndBadge = (cx: number, cy: number, text: string, bg: string, fg: string) => {
        ctx.fillStyle = bg;
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.roundRect(cx - 8, cy - 6, 16, 12, 3);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = fg;
        ctx.font = '900 7.5px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, cx, cy + 0.5);
      };
      drawEndBadge(p1.x - nx * 7.5, p1.y - ny * 7.5, fromLbl, accent, '#0f172a');
      if (inBounds(tx2, ty2)) {
        drawEndBadge(p2.x - nx * 7.5, p2.y - ny * 7.5, toLbl, '#facc15', '#0f172a');
      }
      ctx.restore();
    }
  }

  // 14. Hover Cursor Preview
  if (
    cam.hoverTile &&
    opts.activeTool?.kind !== 'build_depot' &&
    opts.activeTool?.kind !== 'build_portal' &&
    opts.activeTool?.kind !== 'build_ramp'
  ) {
    const hx = cam.hoverTile.x * TILE_SIZE;
    const hy = cam.hoverTile.y * TILE_SIZE;
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2;
    ctx.strokeRect(hx + 0.5, hy + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);

    if (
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
