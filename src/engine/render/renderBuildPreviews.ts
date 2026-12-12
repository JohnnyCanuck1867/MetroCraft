// Extracted verbatim from renderRoutesAndFleet.ts lines 782–1391
import { DIRS_4, GameState, TILE_SIZE } from '../../types/game';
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
import {
  findTrackWideningSpan,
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
