import { DEFAULT_ROUTE_COLORS, GameState, TILE_SIZE } from '../../types/game';
import { sampleSubLegPolyline } from '../trackCurves';
import {
  CameraState,
  RenderBounds,
  RenderOptions,
  tileToWorldCenter,
} from './renderUtils';
import {
  drawOrangeHatchRect,
  getItemConstructionState,
} from './constructionOverlay';

export function renderCurvedTrackCorridors(
  ctx: CanvasRenderingContext2D,
  gameState: GameState,
  opts: RenderOptions,
  bounds: RenderBounds,
  portalGhostTier: number | null
): Set<string> {
  const { minX, maxX, minY, maxY } = bounds;
  const T = TILE_SIZE;
  const routeCols = gameState.settings?.defaultRouteColors || DEFAULT_ROUTE_COLORS;
  const renderedCorridorTiles = new Set<string>();
  const tileUpgradeMap = new Map<string, number>();
  for (const tr of gameState.tracks) {
    const eff = Math.max(tr.trackCount ?? 2, tr.upgradedTrackCountBlueprint ?? 2);
    if (eff > 2) {
      tileUpgradeMap.set(`${tr.x},${tr.y}:${tr.tier}`, eff);
    }
  }

  type CorrDraw = {
    corr: NonNullable<GameState['trackCorridors']>[number];
    corrState: ReturnType<typeof getItemConstructionState>;
    isPortalGhostCorr: boolean;
    railCount: number;
    isWideScCorr: boolean;
    bandWidth: number;
    isBridgeSpan: boolean;
    modeOutline: string;
    worldPts: { x: number; y: number }[];
  };

  const draws: CorrDraw[] = [];
  for (const corr of gameState.trackCorridors || []) {
    const isPortalGhostCorr =
      portalGhostTier !== null &&
      corr.tier === portalGhostTier &&
      String(corr.tier) !== opts.activeElevationView;
    if (
      opts.activeElevationView !== 'all' &&
      String(corr.tier) !== opts.activeElevationView &&
      !isPortalGhostCorr
    ) {
      continue;
    }
    const corrState = getItemConstructionState(corr);
    const inViewport = corr.tiles.some(
      (t) => t.x >= minX - 2 && t.x <= maxX + 2 && t.y >= minY - 2 && t.y <= maxY + 2
    );
    if (!inViewport) continue;

    let corrTrackCount = corr.trackCount;
    for (const t of corr.tiles) {
      const u = tileUpgradeMap.get(`${t.x},${t.y}:${corr.tier}`);
      if (u && u > corrTrackCount) corrTrackCount = u as 2 | 3 | 4;
      renderedCorridorTiles.add(`${t.x},${t.y}:${corr.mode}:${corr.tier}`);
    }

    const railCount = corrTrackCount;
    const rawPts = corr.subLegs.flatMap((leg, li) => {
      const pts = sampleSubLegPolyline(leg, 0.22);
      return li === 0 ? pts : pts.slice(1);
    });
    if (rawPts.length < 2) continue;
    const worldPts = rawPts.map((pt) => ({ x: pt.x * T, y: pt.y * T }));
    const isWideScCorr = corr.mode === 'streetcar' && railCount === 2;
    const bandWidth =
      railCount === 4 ? 13.5 : railCount === 3 ? 10.6 : isWideScCorr ? 9.2 : 7.8;
    const isBridgeSpan =
      corr.tier === 1 ||
      ((corr.costBreakdown?.bridgeTiles?.length ?? 0) > 0 &&
        corr.subLegs.every((l) => l.isViaductBridge));
    const modeOutline =
      corr.mode === 'subway'
        ? routeCols.subway
        : corr.mode === 'lrt'
        ? routeCols.lrt
        : routeCols.streetcar;

    draws.push({
      corr,
      corrState,
      isPortalGhostCorr,
      railCount,
      isWideScCorr,
      bandWidth,
      isBridgeSpan,
      modeOutline,
      worldPts,
    });
  }

  const tracePts = (pts: { x: number; y: number }[]) => {
    ctx.beginPath();
    for (let i = 0; i < pts.length; i++) {
      if (i === 0) ctx.moveTo(pts[i].x, pts[i].y);
      else ctx.lineTo(pts[i].x, pts[i].y);
    }
  };

  // PASS 1: Outer mode outline & earth/concrete casing for ALL corridors so junctions merge cleanly
  for (const d of draws) {
    const { corr, corrState, isPortalGhostCorr, bandWidth, isBridgeSpan, modeOutline, worldPts } = d;
    ctx.save();
    if (corrState === 'draft') ctx.globalAlpha = 0.56;
    if (isPortalGhostCorr) ctx.globalAlpha *= 0.42;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (corr.tier < 0 && !isBridgeSpan) {
      ctx.strokeStyle = modeOutline;
      ctx.lineWidth = bandWidth + 8.0;
      tracePts(worldPts);
      ctx.stroke();

      ctx.strokeStyle = '#5c4033';
      ctx.lineWidth = bandWidth + 6.0;
      tracePts(worldPts);
      ctx.stroke();
    } else if (corr.tier === 1 || isBridgeSpan) {
      ctx.strokeStyle = modeOutline;
      ctx.lineWidth = bandWidth + 7.0;
      tracePts(worldPts);
      ctx.stroke();

      ctx.strokeStyle = '#475569';
      ctx.lineWidth = bandWidth + 5.0;
      tracePts(worldPts);
      ctx.stroke();
    } else {
      const surfaceCasingPad = corr.mode === 'streetcar' ? 2.4 : 4.0;
      ctx.strokeStyle = modeOutline;
      ctx.lineWidth = bandWidth + surfaceCasingPad + 2.0;
      tracePts(worldPts);
      ctx.stroke();

      ctx.strokeStyle = corr.mode === 'streetcar' ? '#64748b' : '#57534e';
      ctx.lineWidth = bandWidth + surfaceCasingPad;
      tracePts(worldPts);
      ctx.stroke();
    }
    ctx.restore();
  }

  // PASS 2: Inner deck fill, overpass pads, viaduct decks, bellmouths, and steel rails
  for (const d of draws) {
    const {
      corr,
      corrState,
      isPortalGhostCorr,
      railCount,
      isWideScCorr,
      bandWidth,
      isBridgeSpan,
      modeOutline,
      worldPts,
    } = d;
    const traceMainPath = () => tracePts(worldPts);
    const traceOffsetRail = (offsetPx: number) => {
      ctx.beginPath();
      for (let i = 0; i < worldPts.length; i++) {
        const pPrev = i > 0 ? worldPts[i - 1] : worldPts[0];
        const pNext = i + 1 < worldPts.length ? worldPts[i + 1] : worldPts[worldPts.length - 1];
        const dx = pNext.x - pPrev.x;
        const dy = pNext.y - pPrev.y;
        const len = Math.hypot(dx, dy) || 1;
        const nx = -dy / len;
        const ny = dx / len;
        const ox = worldPts[i].x + nx * offsetPx;
        const oy = worldPts[i].y + ny * offsetPx;
        if (i === 0) ctx.moveTo(ox, oy);
        else ctx.lineTo(ox, oy);
      }
    };

    ctx.save();
    if (corrState === 'draft') ctx.globalAlpha = 0.56;
    if (isPortalGhostCorr) ctx.globalAlpha *= 0.42;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (corr.tier < 0 && !isBridgeSpan) {
      ctx.strokeStyle = '#3f3f46';
      ctx.lineWidth = bandWidth;
      traceMainPath();
      ctx.stroke();
    } else if (corr.tier === 1 || isBridgeSpan) {
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = bandWidth + 1.5;
      traceMainPath();
      ctx.stroke();
    } else {
      ctx.strokeStyle = corr.mode === 'streetcar' ? '#475569' : '#292524';
      ctx.lineWidth = bandWidth;
      traceMainPath();
      ctx.stroke();

      if (corr.rrCrossingMode === 'overpass' && corr.rrCrossingTiles?.length) {
        for (const ot of corr.rrCrossingTiles) {
          if (ot.x < minX - 1 || ot.x > maxX + 1 || ot.y < minY - 1 || ot.y > maxY + 1) continue;
          const opx = ot.x * T;
          const opy = ot.y * T;
          ctx.fillStyle = '#334155';
          ctx.fillRect(opx + 2, opy + 2, T - 4, T - 4);
          ctx.strokeStyle = '#cbd5e1';
          ctx.lineWidth = 1.8;
          ctx.strokeRect(opx + 2, opy + 2, T - 4, T - 4);
        }
      }
    }

    if (corr.tier < 0 && corr.subLegs.some((l) => l.isViaductBridge)) {
      for (const leg of corr.subLegs) {
        if (!leg.isViaductBridge) continue;
        const bPts = sampleSubLegPolyline(leg, 0.25).map((pt) => ({
          x: pt.x * T,
          y: pt.y * T,
        }));
        if (bPts.length >= 2) {
          ctx.save();
          ctx.strokeStyle = modeOutline;
          ctx.lineWidth = bandWidth + 6.5;
          tracePts(bPts);
          ctx.stroke();
          ctx.strokeStyle = '#94a3b8';
          ctx.lineWidth = bandWidth + 4.5;
          tracePts(bPts);
          ctx.stroke();
          ctx.strokeStyle = '#334155';
          ctx.lineWidth = bandWidth;
          tracePts(bPts);
          ctx.stroke();
          ctx.restore();
        }
      }
    }

    const drawTrapezoidBellmouth = (pt: { x: number; y: number }, ref: { x: number; y: number }) => {
      const ang = Math.atan2(ref.y - pt.y, ref.x - pt.x);
      ctx.save();
      ctx.translate(pt.x, pt.y);
      ctx.rotate(ang);
      const wideHalf = bandWidth * 0.92;
      const narrowHalf = bandWidth * 0.52;
      ctx.fillStyle = '#3f3f46';
      ctx.strokeStyle = '#5c4033';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-4, -wideHalf);
      ctx.lineTo(13, -narrowHalf);
      ctx.lineTo(13, narrowHalf);
      ctx.lineTo(-4, wideHalf);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    };
    if (corr.tier < 0 && worldPts.length >= 2) {
      if (corr.hasStationStartBell) {
        drawTrapezoidBellmouth(worldPts[0], worldPts[Math.min(3, worldPts.length - 1)]);
      }
      if (corr.hasStationEndBell) {
        drawTrapezoidBellmouth(
          worldPts[worldPts.length - 1],
          worldPts[Math.max(0, worldPts.length - 4)]
        );
      }
    }

    const offsets =
      railCount === 4
        ? [-4.2, -1.4, 1.4, 4.2]
        : railCount === 3
        ? [-3.0, 0, 3.0]
        : isWideScCorr
        ? [-2.5, 2.5]
        : [-1.8, 1.8];
    if (corrState === 'draft') ctx.setLineDash([4, 3]);
    for (const off of offsets) {
      // 1. Grey backing (outer stripe ~3px)
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 2.8;
      traceOffsetRail(off);
      ctx.stroke();

      // 2. Black core (inner stripe ~2px)
      ctx.strokeStyle = '#18181b';
      ctx.lineWidth = 1.6;
      traceOffsetRail(off);
      ctx.stroke();

      // 3. Silver/grey cap (~1px highlight)
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 0.8;
      traceOffsetRail(off);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    if (corrState === 'under_construction') {
      ctx.strokeStyle = 'rgba(249, 115, 22, 0.72)';
      ctx.lineWidth = bandWidth + 3;
      ctx.setLineDash([6, 5]);
      traceMainPath();
      ctx.stroke();
    }

    if (opts.activeElevationView === 'all' && corr.tier < 0) {
      ctx.strokeStyle =
        corr.tier === -1
          ? 'rgba(239,68,68,0.45)'
          : corr.tier === -2
          ? 'rgba(236,72,153,0.45)'
          : 'rgba(139,92,246,0.45)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([5, 5]);
      traceMainPath();
      ctx.stroke();
    }

    ctx.restore();
  }

  return renderedCorridorTiles;
}

export function renderPortalsAndRamps(
  ctx: CanvasRenderingContext2D,
  gameState: GameState,
  cam: CameraState,
  opts: RenderOptions,
  bounds: RenderBounds
): void {
  const { minX, maxX, minY, maxY } = bounds;
  const T = TILE_SIZE;
  const routeCols = gameState.settings?.defaultRouteColors || DEFAULT_ROUTE_COLORS;

  for (const por of gameState.portals) {
    if (
      Math.max(por.x, por.x2) < minX - 2 ||
      Math.min(por.x, por.x2) > maxX + 2 ||
      Math.max(por.y, por.y2) < minY - 2 ||
      Math.min(por.y, por.y2) > maxY + 2
    ) {
      continue;
    }
    if (
      opts.activeElevationView !== 'all' &&
      String(por.fromTier) !== opts.activeElevationView &&
      String(por.toTier) !== opts.activeElevationView
    ) {
      continue;
    }
    const p1 = tileToWorldCenter(por.x, por.y);
    const p2 = tileToWorldCenter(por.x2, por.y2);
    const porState = getItemConstructionState(por);
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    const nx = -uy;
    const ny = ux;
    const isRamp = por.kind === 'ramp';
    const linkedTrack = gameState.tracks.find(
      (tr) =>
        (tr.x === por.x && tr.y === por.y && (tr.tier === por.fromTier || tr.tier === por.toTier)) ||
        (tr.x === por.x2 && tr.y === por.y2 && (tr.tier === por.toTier || tr.tier === por.fromTier))
    );
    const porMode = linkedTrack?.mode ?? (isRamp ? 'lrt' : 'subway');
    const modeAccent =
      porMode === 'subway'
        ? routeCols.subway
        : porMode === 'lrt'
        ? routeCols.lrt
        : routeCols.streetcar;
    const accent = porState === 'under_construction' ? '#f97316' : modeAccent;

    ctx.save();
    if (porState === 'draft') ctx.globalAlpha = 0.56;

    // Concrete ramp/portal deck sleeve
    ctx.lineCap = 'butt';
    ctx.strokeStyle = accent;
    ctx.lineWidth = 10.5;
    ctx.beginPath();
    ctx.moveTo(p1.x - ux * 6, p1.y - uy * 6);
    ctx.lineTo(p2.x + ux * 6, p2.y + uy * 6);
    ctx.stroke();

    ctx.strokeStyle = isRamp ? '#334155' : '#18181b';
    ctx.lineWidth = 7.6;
    ctx.beginPath();
    ctx.moveTo(p1.x - ux * 5, p1.y - uy * 5);
    ctx.lineTo(p2.x + ux * 5, p2.y + uy * 5);
    ctx.stroke();

    // Cross sleepers / grade bars along transition
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.52)';
    ctx.lineWidth = 1.1;
    for (let s = 0.12; s <= 0.88; s += 0.19) {
      const sx = p1.x + dx * s;
      const sy = p1.y + dy * s;
      ctx.beginPath();
      ctx.moveTo(sx - nx * 3.1, sy - ny * 3.1);
      ctx.lineTo(sx + nx * 3.1, sy + ny * 3.1);
      ctx.stroke();
    }

    // Twin steel running rails
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1.3;
    for (const off of [-2.0, 2.0]) {
      ctx.beginPath();
      ctx.moveTo(p1.x - ux * 5 + nx * off, p1.y - uy * 5 + ny * off);
      ctx.lineTo(p2.x + ux * 5 + nx * off, p2.y + uy * 5 + ny * off);
      ctx.stroke();
    }

    // Portal mouth frame on p1 (fromTier side) + small directional chevron toward p2 (toTier)
    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = porState === 'under_construction' ? '#fb923c' : accent;
    ctx.lineWidth = 1.6;
    ctx.save();
    ctx.translate(p1.x, p1.y);
    ctx.rotate(Math.atan2(dy, dx));
    ctx.fillRect(-5, -5.5, 9, 11);
    ctx.strokeRect(-5, -5.5, 9, 11);
    ctx.restore();

    const midX = (p1.x + p2.x) * 0.5;
    const midY = (p1.y + p2.y) * 0.5;
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(midX - ux * 2.2 - nx * 2.6, midY - uy * 2.2 - ny * 2.6);
    ctx.lineTo(midX + ux * 2.4, midY + uy * 2.4);
    ctx.lineTo(midX - ux * 2.2 + nx * 2.6, midY - uy * 2.2 + ny * 2.6);
    ctx.stroke();

    if (porState === 'under_construction') {
      drawOrangeHatchRect(
        ctx,
        Math.min(por.x, por.x2) * T + 2,
        Math.min(por.y, por.y2) * T + 2,
        (Math.abs(por.x - por.x2) + 1) * T - 4,
        (Math.abs(por.y - por.y2) + 1) * T - 4,
        3
      );
    }

    if (cam.zoom >= 0.7) {
      const fromLbl = por.fromTier > 0 ? `+${por.fromTier}` : `${por.fromTier}`;
      const toLbl = por.toTier > 0 ? `+${por.toTier}` : `${por.toTier}`;
      ctx.font = '800 8px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 2.6;
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.92)';
      ctx.strokeText(`${fromLbl}→${toLbl}`, midX, midY - 9);
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(`${fromLbl}→${toLbl}`, midX, midY - 9);
    }
    ctx.restore();
  }
}
