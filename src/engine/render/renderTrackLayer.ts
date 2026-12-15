import {
  GameState,
  ProjectConstructionState,
  TILE_SIZE,
  TrackSegment,
  isDividedTwoTileRoadTier,
} from '../../types/game';
import { idxOf, inBounds } from '../cityGenerator';
import { getArterialTwinTile } from '../routing/roadLanesAndStreetcar';
import { sampleSubLegPolyline } from '../trackCurves';
import {
  CameraState,
  RenderBounds,
  RenderOptions,
  getPortalOverlayGhostTier,
  tileToWorldCenter,
} from './renderUtils';
import {
  drawOrangeHatchRect,
  getConstructionHatchPattern,
  getItemConstructionState,
} from './constructionOverlay';

function intersectRays(
  o1: { x: number; y: number },
  u1: { x: number; y: number },
  o2: { x: number; y: number },
  u2: { x: number; y: number },
  fallback: { x: number; y: number }
): { x: number; y: number } {
  const det = u1.x * u2.y - u1.y * u2.x;
  if (Math.abs(det) < 0.05) return fallback;
  const dx = o2.x - o1.x;
  const dy = o2.y - o1.y;
  const t = (dx * u2.y - dy * u2.x) / det;
  const cx = o1.x + u1.x * t;
  const cy = o1.y + u1.y * t;
  if (Math.hypot(cx - fallback.x, cy - fallback.y) > TILE_SIZE * 0.78) {
    return fallback;
  }
  return { x: cx, y: cy };
}

function normDir(ax: number, ay: number, bx: number, by: number): { x: number; y: number } {
  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.hypot(dx, dy) || 1;
  return { x: dx / len, y: dy / len };
}

function offsetPoint(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  px0: number,
  py0: number,
  offsetPx: number
): { x: number; y: number } {
  if (offsetPx === 0) return { x: px0, y: py0 };
  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.hypot(dx, dy) || 1;
  return { x: px0 + (-dy / len) * offsetPx, y: py0 + (dx / len) * offsetPx };
}

type QuadKey = 'NE' | 'NW' | 'SE' | 'SW';

function dirToQuad(aDx: number, aDy: number, bDx: number, bDy: number): QuadKey | null {
  const sx = aDx + bDx;
  const sy = aDy + bDy;
  if (sx === 1 && sy === -1) return 'NE';
  if (sx === -1 && sy === -1) return 'NW';
  if (sx === 1 && sy === 1) return 'SE';
  if (sx === -1 && sy === 1) return 'SW';
  return null;
}

export function renderRailTrackAndLoopLayers(
  ctx: CanvasRenderingContext2D,
  gameState: GameState,
  cam: CameraState,
  opts: RenderOptions,
  bounds: RenderBounds
): void {
  const { minX, maxX, minY, maxY } = bounds;
  const T = TILE_SIZE;
  const half = T * 0.5;
  const SC_HALF_GAP = 2.6; // Wide bidirectional spacing on single-tile roads (5.2px center-to-center)

  // Build route turn quadrants per tile so 4-way/T intersections only show diverging curves where routes turn
  const routeTurnQuadsByTile = new Map<string, Set<QuadKey>>();
  const routeEdgeLinks = new Set<string>();
  const addRouteTurn = (x: number, y: number, tier: number, q: QuadKey) => {
    const k = `${x},${y}:${tier}`;
    let set = routeTurnQuadsByTile.get(k);
    if (!set) {
      set = new Set<QuadKey>();
      routeTurnQuadsByTile.set(k, set);
    }
    set.add(q);
  };
  for (const r of gameState.routes) {
    if (r.mode === 'bus' || r.path.length < 2) continue;
    const isClosed =
      r.path.length >= 3 &&
      Math.abs(r.path[0].x - r.path[r.path.length - 1].x) +
        Math.abs(r.path[0].y - r.path[r.path.length - 1].y) ===
        1;
    for (let i = 0; i < r.path.length; i++) {
      const curr = r.path[i];
      const prev = i > 0 ? r.path[i - 1] : isClosed ? r.path[r.path.length - 1] : null;
      const next = i + 1 < r.path.length ? r.path[i + 1] : isClosed ? r.path[0] : null;
      if (prev) {
        routeEdgeLinks.add(`${curr.x},${curr.y}->${prev.x},${prev.y}:${curr.tier ?? 0}`);
        routeEdgeLinks.add(`${prev.x},${prev.y}->${curr.x},${curr.y}:${prev.tier ?? 0}`);
      }
      if (prev && next) {
        const dx1 = Math.sign(prev.x - curr.x);
        const dy1 = Math.sign(prev.y - curr.y);
        const dx2 = Math.sign(next.x - curr.x);
        const dy2 = Math.sign(next.y - curr.y);
        if (Math.abs(dx1) + Math.abs(dy1) === 1 && Math.abs(dx2) + Math.abs(dy2) === 1) {
          const q = dirToQuad(dx1, dy1, dx2, dy2);
          if (q) addRouteTurn(curr.x, curr.y, curr.tier ?? 0, q);
        }
      }
    }
  }

  // 4c. Render Smooth Curved TrackCorridors (Earth Casing, Charcoal Tunnel, 2/3/4 Parallel Rails, Trapezoid Bellmouths)
  const renderedCorridorTiles = new Set<string>();
  const tileUpgradeMap = new Map<string, number>();
  for (const tr of gameState.tracks) {
    const eff = Math.max(tr.trackCount ?? 2, tr.upgradedTrackCountBlueprint ?? 2);
    if (eff > 2) {
      tileUpgradeMap.set(`${tr.x},${tr.y}:${tr.tier}`, eff);
    }
  }

  const portalGhostTier = getPortalOverlayGhostTier(opts);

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

    const traceMainPath = () => {
      ctx.beginPath();
      worldPts.forEach((wp, i) => {
        if (i === 0) ctx.moveTo(wp.x, wp.y);
        else ctx.lineTo(wp.x, wp.y);
      });
    };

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

    const isWideScCorr = corr.mode === 'streetcar' && railCount === 2;
    const bandWidth =
      railCount === 4 ? 13.5 : railCount === 3 ? 10.6 : isWideScCorr ? 9.2 : 7.8;
    const isBridgeSpan =
      corr.tier === 1 ||
      ((corr.costBreakdown?.bridgeTiles?.length ?? 0) > 0 &&
        corr.subLegs.every((l) => l.isViaductBridge));

    ctx.save();
    if (corrState === 'draft') ctx.globalAlpha = 0.56;
    if (isPortalGhostCorr) ctx.globalAlpha *= 0.42;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (corr.tier < 0 && !isBridgeSpan) {
      ctx.strokeStyle = '#5c4033';
      ctx.lineWidth = bandWidth + 6.0;
      traceMainPath();
      ctx.stroke();

      ctx.strokeStyle = '#3f3f46';
      ctx.lineWidth = bandWidth;
      traceMainPath();
      ctx.stroke();
    } else if (corr.tier === 1 || isBridgeSpan) {
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = bandWidth + 5.0;
      traceMainPath();
      ctx.stroke();

      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = bandWidth + 1.5;
      traceMainPath();
      ctx.stroke();
    } else {
      ctx.strokeStyle = corr.mode === 'streetcar' ? '#64748b' : '#57534e';
      ctx.lineWidth = bandWidth + (corr.mode === 'streetcar' ? 2.4 : 4.0);
      traceMainPath();
      ctx.stroke();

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
          ctx.strokeStyle = '#94a3b8';
          ctx.lineWidth = bandWidth + 4.5;
          ctx.beginPath();
          bPts.forEach((bp, i) => (i === 0 ? ctx.moveTo(bp.x, bp.y) : ctx.lineTo(bp.x, bp.y)));
          ctx.stroke();
          ctx.strokeStyle = '#334155';
          ctx.lineWidth = bandWidth;
          ctx.beginPath();
          bPts.forEach((bp, i) => (i === 0 ? ctx.moveTo(bp.x, bp.y) : ctx.lineTo(bp.x, bp.y)));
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
    ctx.strokeStyle = corr.mode === 'streetcar' || corr.mode === 'lrt' ? '#e2e8f0' : '#d4d4d8';
    ctx.lineWidth = 1.15;
    if (corrState === 'draft') ctx.setLineDash([4, 3]);
    for (const off of offsets) {
      traceOffsetRail(off);
      ctx.stroke();
    }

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

  // 5. Render User-Built Tracks Filtered by Elevation Layer Switcher (+ Portal Target-Tier Ghost)
  const visibleTracks = gameState.tracks.filter((tr) => {
    if (tr.x < minX - 2 || tr.x > maxX + 2 || tr.y < minY - 2 || tr.y > maxY + 2) return false;
    if (opts.activeElevationView === 'all') return true;
    return String(tr.tier) === opts.activeElevationView || tr.tier === portalGhostTier;
  });

  const trackByKey = new Map<string, TrackSegment>();
  for (const t of visibleTracks) {
    trackByKey.set(`${t.x},${t.y}:${t.mode}:${t.tier}`, t);
  }
  const hasTrackAt = (tx: number, ty: number, mode: string, tier: number) =>
    trackByKey.has(`${tx},${ty}:${mode}:${tier}`);
  const hasRailTrackAnyModeAt = (tx: number, ty: number, tier: number) =>
    trackByKey.has(`${tx},${ty}:streetcar:${tier}`) || trackByKey.has(`${tx},${ty}:lrt:${tier}`);

  // Pre-index turnaround loops by tile & tier for smooth loop-to-road transitions
  const loopByTileKey = new Map<string, (typeof gameState.loops)[number]>();
  for (const lp of gameState.loops) {
    const lpTier = lp.tier ?? 0;
    const lpTiles = lp.tiles && lp.tiles.length > 0 ? lp.tiles : [{ x: lp.x, y: lp.y }];
    for (const pt of lpTiles) {
      loopByTileKey.set(`${pt.x},${pt.y}:${lpTier}`, lp);
    }
  }

  // Inherit arterial carriageway identity even inside 2x2 arterial-meets-arterial boxes
  const getEffectiveTwin = (
    tx: number,
    ty: number,
    mode: string,
    tier: number
  ): ReturnType<typeof getArterialTwinTile> => {
    if (tier !== 0 || (mode !== 'streetcar' && mode !== 'lrt')) return null;
    const direct = getArterialTwinTile(gameState, tx, ty);
    if (direct) return direct;

    if (!inBounds(tx, ty)) return null;
    const rTier = gameState.roadTierArr[idxOf(tx, ty)];
    if (!isDividedTwoTileRoadTier(rTier)) return null;

    // Inside 2x2 intersection box: infer axis if tracks stay aligned along one arterial axis
    const hasWTr = hasRailTrackAnyModeAt(tx - 1, ty, tier);
    const hasETr = hasRailTrackAnyModeAt(tx + 1, ty, tier);
    const hasNTr = hasRailTrackAnyModeAt(tx, ty - 1, tier);
    const hasSTr = hasRailTrackAnyModeAt(tx, ty + 1, tier);

    const wTwin = getArterialTwinTile(gameState, tx - 1, ty);
    const eTwin = getArterialTwinTile(gameState, tx + 1, ty);
    const nTwin = getArterialTwinTile(gameState, tx, ty - 1);
    const sTwin = getArterialTwinTile(gameState, tx, ty + 1);

    const exitsVertOutsideBox =
      (hasNTr && !getArterialTwinTile(gameState, tx, ty - 1) && inBounds(tx, ty - 2) && hasRailTrackAnyModeAt(tx, ty - 2, tier)) ||
      (hasSTr && !getArterialTwinTile(gameState, tx, ty + 1) && inBounds(tx, ty + 2) && hasRailTrackAnyModeAt(tx, ty + 2, tier));
    const exitsHorizOutsideBox =
      (hasWTr && !getArterialTwinTile(gameState, tx - 1, ty) && inBounds(tx - 2, ty) && hasRailTrackAnyModeAt(tx - 2, ty, tier)) ||
      (hasETr && !getArterialTwinTile(gameState, tx + 1, ty) && inBounds(tx + 2, ty) && hasRailTrackAnyModeAt(tx + 2, ty, tier));

    if ((hasWTr || hasETr) && !exitsVertOutsideBox) {
      const hRef = (wTwin?.axis === 'H' ? wTwin : null) || (eTwin?.axis === 'H' ? eTwin : null);
      if (hRef) {
        const twinY = hRef.isPositiveSide ? ty - 1 : ty + 1;
        if (inBounds(tx, twinY)) {
          return { x: tx, y: twinY, axis: 'H', isPositiveSide: hRef.isPositiveSide };
        }
      }
    }
    if ((hasNTr || hasSTr) && !exitsHorizOutsideBox) {
      const vRef = (nTwin?.axis === 'V' ? nTwin : null) || (sTwin?.axis === 'V' ? sTwin : null);
      if (vRef) {
        const twinX = vRef.isPositiveSide ? tx - 1 : tx + 1;
        if (inBounds(twinX, ty)) {
          return { x: twinX, y: ty, axis: 'V', isPositiveSide: vRef.isPositiveSide };
        }
      }
    }
    return null;
  };

  const getMedianTrackOffset = (tx: number, ty: number, mode: string, tier: number) => {
    if (tier !== 0 || (mode !== 'streetcar' && mode !== 'lrt')) return { ox: 0, oy: 0 };
    const rTier = gameState.roadTierArr[idxOf(tx, ty)];
    if (!isDividedTwoTileRoadTier(rTier)) return { ox: 0, oy: 0 };
    const twin = getEffectiveTwin(tx, ty, mode, tier);
    if (!twin) return { ox: 0, oy: 0 };
    const shift = T * (rTier === 4 || rTier === 8 ? 0.34 : 0.25);
    if (twin.axis === 'H') {
      return { ox: 0, oy: twin.isPositiveSide ? -shift : shift };
    }
    return { ox: twin.isPositiveSide ? -shift : shift, oy: 0 };
  };

  // Detect connected loop <-> street track transitions and unified 4/6-lane arterial junction pairs
  interface LoopTransitionInfo {
    lp: (typeof gameState.loops)[number];
    lt: { x: number; y: number };
    tr: TrackSegment;
    dx: number;
    dy: number;
    hasN: boolean;
    hasS: boolean;
    hasW: boolean;
    hasE: boolean;
    terminatesIntoLoop: boolean;
  }
  const loopTransitions: LoopTransitionInfo[] = [];
  const skipTrackKeysForLoop = new Set<string>();
  const skipDirOnTrack = new Map<string, string>(); // trackKey -> 'dx,dy' facing loop

  for (const lp of gameState.loops) {
    const lpTier = lp.tier ?? 0;
    if (lpTier !== 0) continue;
    if (opts.activeElevationView !== 'all' && opts.activeElevationView !== '0') continue;
    const lpTiles = lp.tiles && lp.tiles.length > 0 ? lp.tiles : [{ x: lp.x, y: lp.y }];
    const lpTileSet = new Set(lpTiles.map((pt) => `${pt.x},${pt.y}`));

    for (const lt of lpTiles) {
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const tx = lt.x + dx;
        const ty = lt.y + dy;
        if (lpTileSet.has(`${tx},${ty}`)) continue;
        const tr =
          trackByKey.get(`${tx},${ty}:streetcar:0`) || trackByKey.get(`${tx},${ty}:lrt:0`);
        if (!tr) continue;

        const hasTrackInsideLoop = Boolean(
          trackByKey.get(`${lt.x},${lt.y}:${tr.mode}:0`)
        );
        const nonLoopNbrCount = [
          [0, -1],
          [0, 1],
          [-1, 0],
          [1, 0],
        ].filter(([nx, ny]) => {
          const cx = tx + nx;
          const cy = ty + ny;
          if (lpTileSet.has(`${cx},${cy}`)) return false;
          return hasTrackAt(cx, cy, tr.mode, 0);
        }).length;

        const routeConnects =
          routeEdgeLinks.has(`${lt.x},${lt.y}->${tx},${ty}:0`);

        if (!hasTrackInsideLoop && nonLoopNbrCount > 1 && !routeConnects) {
          continue;
        }

        const hasN = !lpTileSet.has(`${tx},${ty - 1}`) && hasTrackAt(tx, ty - 1, tr.mode, 0);
        const hasS = !lpTileSet.has(`${tx},${ty + 1}`) && hasTrackAt(tx, ty + 1, tr.mode, 0);
        const hasW = !lpTileSet.has(`${tx - 1},${ty}`) && hasTrackAt(tx - 1, ty, tr.mode, 0);
        const hasE = !lpTileSet.has(`${tx + 1},${ty}`) && hasTrackAt(tx + 1, ty, tr.mode, 0);
        const terminatesIntoLoop = nonLoopNbrCount <= 1;

        loopTransitions.push({
          lp,
          lt,
          tr,
          dx,
          dy,
          hasN,
          hasS,
          hasW,
          hasE,
          terminatesIntoLoop,
        });

        skipDirOnTrack.set(`${tx},${ty}:${tr.mode}:0`, `${-dx},${-dy}`);
        if (hasTrackInsideLoop) {
          skipTrackKeysForLoop.add(`${lt.x},${lt.y}:${tr.mode}:0`);
        }
        if (terminatesIntoLoop) {
          skipTrackKeysForLoop.add(`${tx},${ty}:${tr.mode}:0`);
        }
      }
    }
  }

  // Unified 4/6-lane arterial junction pairs & 2x2 arterial-meets-arterial boxes for streetcar tracks
  const arterialJunctionHandled = new Set<string>();
  const arterial2x2Visited = new Set<string>();
  type PathCmd =
    | { kind: 'line'; x0: number; y0: number; x1: number; y1: number }
    | { kind: 'quad'; x0: number; y0: number; cx: number; cy: number; x1: number; y1: number }
    | { kind: 'cubic'; x0: number; y0: number; c1x: number; c1y: number; c2x: number; c2y: number; x1: number; y1: number };
  const arterial2x2RenderList: {
    boxTracks: TrackSegment[];
    cmds: PathCmd[];
  }[] = [];

  for (const tr of visibleTracks) {
    if (tr.mode !== 'streetcar' || tr.tier !== 0 || tr.corridorId) continue;
    const ti = idxOf(tr.x, tr.y);
    const rTier = gameState.roadTierArr[ti];
    if (!isDividedTwoTileRoadTier(rTier) || gameState.roadAxisArr[ti] !== 'X') continue;

    const isBoxTile = (qx: number, qy: number) => {
      if (!inBounds(qx, qy)) return false;
      const qti = idxOf(qx, qy);
      const qt = gameState.roadTierArr[qti];
      return isDividedTwoTileRoadTier(qt) && gameState.roadAxisArr[qti] === 'X';
    };
    let ix = -1;
    let iy = -1;
    for (const ox of [tr.x - 1, tr.x]) {
      for (const oy of [tr.y - 1, tr.y]) {
        if (
          isBoxTile(ox, oy) &&
          isBoxTile(ox + 1, oy) &&
          isBoxTile(ox, oy + 1) &&
          isBoxTile(ox + 1, oy + 1)
        ) {
          ix = ox;
          iy = oy;
          break;
        }
      }
      if (ix >= 0) break;
    }
    if (ix < 0) continue;

    const boxKey = `${ix},${iy}`;
    if (arterial2x2Visited.has(boxKey)) continue;
    arterial2x2Visited.add(boxKey);

    const trNW = trackByKey.get(`${ix},${iy}:streetcar:0`);
    const trNE = trackByKey.get(`${ix + 1},${iy}:streetcar:0`);
    const trSW = trackByKey.get(`${ix},${iy + 1}:streetcar:0`);
    const trSE = trackByKey.get(`${ix + 1},${iy + 1}:streetcar:0`);
    const boxTracks = [trNW, trNE, trSW, trSE].filter((t): t is TrackSegment => Boolean(t));
    if (boxTracks.length < 2) continue;

    const hasW = hasTrackAt(ix - 1, iy, 'streetcar', 0) || hasTrackAt(ix - 1, iy + 1, 'streetcar', 0);
    const hasE = hasTrackAt(ix + 2, iy, 'streetcar', 0) || hasTrackAt(ix + 2, iy + 1, 'streetcar', 0);
    const hasN = hasTrackAt(ix, iy - 1, 'streetcar', 0) || hasTrackAt(ix + 1, iy - 1, 'streetcar', 0);
    const hasS = hasTrackAt(ix, iy + 2, 'streetcar', 0) || hasTrackAt(ix + 1, iy + 2, 'streetcar', 0);

    const isTurningOrCross = (hasW || hasE) && (hasN || hasS);
    const isStraightEW = hasW && hasE && !hasN && !hasS && Boolean(trNW && trNE && trSW && trSE);
    const isStraightNS = hasN && hasS && !hasW && !hasE && Boolean(trNW && trNE && trSW && trSE);
    if (!(isTurningOrCross && boxTracks.length === 4) && !isStraightEW && !isStraightNS) {
      continue;
    }

    for (const bt of boxTracks) {
      arterialJunctionHandled.add(`${bt.x},${bt.y}:streetcar:0`);
    }

    const rTierH =
      (inBounds(ix - 1, iy) && isDividedTwoTileRoadTier(gameState.roadTierArr[idxOf(ix - 1, iy)])
        ? gameState.roadTierArr[idxOf(ix - 1, iy)]
        : inBounds(ix + 2, iy) && isDividedTwoTileRoadTier(gameState.roadTierArr[idxOf(ix + 2, iy)])
        ? gameState.roadTierArr[idxOf(ix + 2, iy)]
        : rTier);
    const rTierV =
      (inBounds(ix, iy - 1) && isDividedTwoTileRoadTier(gameState.roadTierArr[idxOf(ix, iy - 1)])
        ? gameState.roadTierArr[idxOf(ix, iy - 1)]
        : inBounds(ix, iy + 2) && isDividedTwoTileRoadTier(gameState.roadTierArr[idxOf(ix, iy + 2)])
        ? gameState.roadTierArr[idxOf(ix, iy + 2)]
        : rTier);

    const shiftH = T * (rTierH === 4 || rTierH === 8 ? 0.34 : 0.25);
    const shiftV = T * (rTierV === 4 || rTierV === 8 ? 0.34 : 0.25);

    const xW = ix * T;
    const xE = (ix + 2) * T;
    const yN = iy * T;
    const yS = (iy + 2) * T;
    const yWB = iy * T + half + shiftH;
    const yEB = (iy + 1) * T + half - shiftH;
    const xSB = ix * T + half + shiftV;
    const xNB = (ix + 1) * T + half - shiftV;

    const routeQuads = new Set<QuadKey>();
    for (const bt of boxTracks) {
      for (const q of routeTurnQuadsByTile.get(`${bt.x},${bt.y}:0`) || []) routeQuads.add(q);
    }
    const armCount = (hasN ? 1 : 0) + (hasS ? 1 : 0) + (hasW ? 1 : 0) + (hasE ? 1 : 0);
    const wantQuad = (q: QuadKey) => {
      if (armCount <= 2) return true;
      if (routeQuads.size > 0) return routeQuads.has(q);
      return armCount === 3;
    };

    const cmds: PathCmd[] = [];
    if (hasW && hasE) {
      cmds.push({ kind: 'line', x0: xE, y0: yWB, x1: xW, y1: yWB });
      cmds.push({ kind: 'line', x0: xW, y0: yEB, x1: xE, y1: yEB });
    }
    if (hasN && hasS) {
      cmds.push({ kind: 'line', x0: xSB, y0: yN, x1: xSB, y1: yS });
      cmds.push({ kind: 'line', x0: xNB, y0: yS, x1: xNB, y1: yN });
    }
    if (hasS && hasW && wantQuad('SW')) {
      cmds.push({ kind: 'quad', x0: xW, y0: yEB, cx: xSB, cy: yEB, x1: xSB, y1: yS });
      cmds.push({ kind: 'quad', x0: xNB, y0: yS, cx: xNB, cy: yWB, x1: xW, y1: yWB });
    }
    if (hasN && hasW && wantQuad('NW')) {
      cmds.push({ kind: 'quad', x0: xSB, y0: yN, cx: xSB, cy: yWB, x1: xW, y1: yWB });
      cmds.push({ kind: 'quad', x0: xW, y0: yEB, cx: xNB, cy: yEB, x1: xNB, y1: yN });
    }
    if (hasN && hasE && wantQuad('NE')) {
      cmds.push({ kind: 'quad', x0: xE, y0: yWB, cx: xNB, cy: yWB, x1: xNB, y1: yN });
      cmds.push({ kind: 'quad', x0: xSB, y0: yN, cx: xSB, cy: yEB, x1: xE, y1: yEB });
    }
    if (hasS && hasE && wantQuad('SE')) {
      cmds.push({ kind: 'quad', x0: xNB, y0: yS, cx: xNB, cy: yEB, x1: xE, y1: yEB });
      cmds.push({ kind: 'quad', x0: xE, y0: yWB, cx: xSB, cy: yWB, x1: xSB, y1: yS });
    }

    if (cmds.length > 0) {
      arterial2x2RenderList.push({ boxTracks, cmds });
    }
  }

  for (const boxSpec of arterial2x2RenderList) {
    const states = boxSpec.boxTracks.map((t) => getItemConstructionState(t));
    const isDraft = states.every((s) => s === 'draft');
    const isUnderConst = states.some((s) => s === 'under_construction');
    const isMixed = boxSpec.boxTracks.every((t) => t.id === 'track_sc_mixed');

    const trace2x2Cmds = () => {
      ctx.beginPath();
      for (const c of boxSpec.cmds) {
        ctx.moveTo(c.x0, c.y0);
        if (c.kind === 'line') ctx.lineTo(c.x1, c.y1);
        else if (c.kind === 'quad') ctx.quadraticCurveTo(c.cx, c.cy, c.x1, c.y1);
        else ctx.bezierCurveTo(c.c1x, c.c1y, c.c2x, c.c2y, c.x1, c.y1);
      }
    };

    ctx.save();
    if (isDraft) ctx.globalAlpha = 0.54;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (isUnderConst) {
      ctx.strokeStyle = 'rgba(249, 115, 22, 0.72)';
      ctx.lineWidth = 6.5;
      trace2x2Cmds();
      ctx.stroke();
    }
    if (!isMixed) {
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 5.4;
      trace2x2Cmds();
      ctx.stroke();
    }
    ctx.strokeStyle = isMixed ? '#334155' : '#475569';
    ctx.lineWidth = isMixed ? 2.8 : 3.8;
    if (isDraft) ctx.setLineDash([4, 3]);
    trace2x2Cmds();
    ctx.stroke();

    ctx.strokeStyle = isMixed ? '#cbd5e1' : '#e2e8f0';
    ctx.lineWidth = 1.05;
    trace2x2Cmds();
    ctx.stroke();
    ctx.restore();
  }

  const arterialJunctionSpecs: {
    axis: 'H' | 'V';
    x: number;
    y: number;
    twinX: number;
    twinY: number;
    rTier: number;
    trA: TrackSegment;
    trB: TrackSegment;
    hasN: boolean;
    hasS: boolean;
    hasW: boolean;
    hasE: boolean;
  }[] = [];

  for (const tr of visibleTracks) {
    if (tr.mode !== 'streetcar' || tr.tier !== 0 || tr.corridorId) continue;
    const tk = `${tr.x},${tr.y}:${tr.mode}:${tr.tier}`;
    if (arterialJunctionHandled.has(tk)) continue;

    const rTier = gameState.roadTierArr[idxOf(tr.x, tr.y)];
    if (!isDividedTwoTileRoadTier(rTier)) continue;
    const twin = getArterialTwinTile(gameState, tr.x, tr.y);
    if (!twin) continue;

    const nbr = trackByKey.get(`${twin.x},${twin.y}:${tr.mode}:${tr.tier}`);
    if (!nbr) continue;

    if (twin.axis === 'H') {
      // Canonical top tile (smaller y)
      const topY = Math.min(tr.y, twin.y);
      const botY = Math.max(tr.y, twin.y);
      const topTr = tr.y === topY ? tr : nbr;
      const botTr = tr.y === botY ? tr : nbr;

      // Only invoke unified arterial junction if perpendicular cross-street is single-tile (not 2x2 arterial)
      const nIsArt = inBounds(tr.x, topY - 1) && isDividedTwoTileRoadTier(gameState.roadTierArr[idxOf(tr.x, topY - 1)]);
      const sIsArt = inBounds(tr.x, botY + 1) && isDividedTwoTileRoadTier(gameState.roadTierArr[idxOf(tr.x, botY + 1)]);
      if (nIsArt || sIsArt) continue;

      const hasN = hasTrackAt(tr.x, topY - 1, 'streetcar', 0);
      const hasS = hasTrackAt(tr.x, botY + 1, 'streetcar', 0);
      const hasW = hasTrackAt(tr.x - 1, topY, 'streetcar', 0) || hasTrackAt(tr.x - 1, botY, 'streetcar', 0);
      const hasE = hasTrackAt(tr.x + 1, topY, 'streetcar', 0) || hasTrackAt(tr.x + 1, botY, 'streetcar', 0);

      if ((hasN || hasS) && (hasW || hasE)) {
        arterialJunctionHandled.add(`${tr.x},${topY}:streetcar:0`);
        arterialJunctionHandled.add(`${tr.x},${botY}:streetcar:0`);
        arterialJunctionSpecs.push({
          axis: 'H',
          x: tr.x,
          y: topY,
          twinX: tr.x,
          twinY: botY,
          rTier,
          trA: topTr,
          trB: botTr,
          hasN,
          hasS,
          hasW,
          hasE,
        });
      }
    } else {
      // Canonical left tile (smaller x)
      const leftX = Math.min(tr.x, twin.x);
      const rightX = Math.max(tr.x, twin.x);
      const leftTr = tr.x === leftX ? tr : nbr;
      const rightTr = tr.x === rightX ? tr : nbr;

      const wIsArt = inBounds(leftX - 1, tr.y) && isDividedTwoTileRoadTier(gameState.roadTierArr[idxOf(leftX - 1, tr.y)]);
      const eIsArt = inBounds(rightX + 1, tr.y) && isDividedTwoTileRoadTier(gameState.roadTierArr[idxOf(rightX + 1, tr.y)]);
      if (wIsArt || eIsArt) continue;

      const hasW = hasTrackAt(leftX - 1, tr.y, 'streetcar', 0);
      const hasE = hasTrackAt(rightX + 1, tr.y, 'streetcar', 0);
      const hasN = hasTrackAt(leftX, tr.y - 1, 'streetcar', 0) || hasTrackAt(rightX, tr.y - 1, 'streetcar', 0);
      const hasS = hasTrackAt(leftX, tr.y + 1, 'streetcar', 0) || hasTrackAt(rightX, tr.y + 1, 'streetcar', 0);

      if ((hasW || hasE) && (hasN || hasS)) {
        arterialJunctionHandled.add(`${leftX},${tr.y}:streetcar:0`);
        arterialJunctionHandled.add(`${rightX},${tr.y}:streetcar:0`);
        arterialJunctionSpecs.push({
          axis: 'V',
          x: leftX,
          y: tr.y,
          twinX: rightX,
          twinY: tr.y,
          rTier,
          trA: leftTr,
          trB: rightTr,
          hasN,
          hasS,
          hasW,
          hasE,
        });
      }
    }
  }

  // Helper to stroke unified arterial streetcar junction rails (single line per direction + flowing turn curves)
  for (const junc of arterialJunctionSpecs) {
    const stA = getItemConstructionState(junc.trA);
    const stB = getItemConstructionState(junc.trB);
    const isDraft = stA === 'draft' && stB === 'draft';
    const isUnderConst = stA === 'under_construction' || stB === 'under_construction';
    const isMixed = junc.trA.id === 'track_sc_mixed' && junc.trB.id === 'track_sc_mixed';
    const shift = T * (junc.rTier === 4 || junc.rTier === 8 ? 0.34 : 0.25);

    const routeQuads = new Set<QuadKey>();
    for (const q of routeTurnQuadsByTile.get(`${junc.x},${junc.y}:0`) || []) routeQuads.add(q);
    for (const q of routeTurnQuadsByTile.get(`${junc.twinX},${junc.twinY}:0`) || []) routeQuads.add(q);
    // Also check 1 tile out on perpendicular entrance if route turns across the twin box
    const armCount = (junc.hasN ? 1 : 0) + (junc.hasS ? 1 : 0) + (junc.hasW ? 1 : 0) + (junc.hasE ? 1 : 0);
    const wantQuad = (q: QuadKey) => {
      if (armCount <= 2) return true;
      if (routeQuads.size > 0) return routeQuads.has(q);
      return armCount === 3;
    };

    const cmds: PathCmd[] = [];

    if (junc.axis === 'H') {
      const cx = junc.x * T + half;
      const xW = junc.x * T;
      const xE = (junc.x + 1) * T;
      const yTopEdge = junc.y * T;
      const yBotEdge = (junc.twinY + 1) * T;
      const yW = junc.y * T + half + shift; // Westbound lane
      const yE = junc.twinY * T + half - shift; // Eastbound lane
      const xSIn = cx - SC_HALF_GAP; // Southbound left rail
      const xNOut = cx + SC_HALF_GAP; // Northbound right rail

      if (junc.hasW && junc.hasE) {
        cmds.push({ kind: 'line', x0: xW, y0: yW, x1: xE, y1: yW });
        cmds.push({ kind: 'line', x0: xW, y0: yE, x1: xE, y1: yE });
      }
      if (junc.hasN && junc.hasS) {
        cmds.push({ kind: 'line', x0: xSIn, y0: yTopEdge, x1: xSIn, y1: yBotEdge });
        cmds.push({ kind: 'line', x0: xNOut, y0: yBotEdge, x1: xNOut, y1: yTopEdge });
      }
      if (junc.hasN && junc.hasE && wantQuad('NE')) {
        cmds.push({ kind: 'quad', x0: xE, y0: yW, cx: xNOut, cy: yW, x1: xNOut, y1: yTopEdge });
        cmds.push({
          kind: 'cubic',
          x0: xSIn,
          y0: yTopEdge,
          c1x: xSIn,
          c1y: yTopEdge + (yE - yTopEdge) * 0.72,
          c2x: xSIn + (xE - xSIn) * 0.36,
          c2y: yE,
          x1: xE,
          y1: yE,
        });
      }
      if (junc.hasN && junc.hasW && wantQuad('NW')) {
        cmds.push({ kind: 'quad', x0: xSIn, y0: yTopEdge, cx: xSIn, cy: yW, x1: xW, y1: yW });
        cmds.push({
          kind: 'cubic',
          x0: xW,
          y0: yE,
          c1x: xW + (xNOut - xW) * 0.45,
          c1y: yE,
          c2x: xNOut,
          c2y: yTopEdge + (yE - yTopEdge) * 0.65,
          x1: xNOut,
          y1: yTopEdge,
        });
      }
      if (junc.hasS && junc.hasE && wantQuad('SE')) {
        cmds.push({ kind: 'quad', x0: xNOut, y0: yBotEdge, cx: xNOut, cy: yE, x1: xE, y1: yE });
        cmds.push({
          kind: 'cubic',
          x0: xE,
          y0: yW,
          c1x: xE - (xE - xSIn) * 0.45,
          c1y: yW,
          c2x: xSIn,
          c2y: yBotEdge - (yBotEdge - yW) * 0.65,
          x1: xSIn,
          y1: yBotEdge,
        });
      }
      if (junc.hasS && junc.hasW && wantQuad('SW')) {
        cmds.push({ kind: 'quad', x0: xW, y0: yE, cx: xSIn, cy: yE, x1: xSIn, y1: yBotEdge });
        cmds.push({
          kind: 'cubic',
          x0: xNOut,
          y0: yBotEdge,
          c1x: xNOut,
          c1y: yBotEdge - (yBotEdge - yW) * 0.72,
          c2x: xNOut - (xNOut - xW) * 0.36,
          c2y: yW,
          x1: xW,
          y1: yW,
        });
      }
    } else {
      const cy = junc.y * T + half;
      const yNEdge = junc.y * T;
      const ySEdge = (junc.y + 1) * T;
      const xWEdge = junc.x * T;
      const xEEdge = (junc.twinX + 1) * T;
      const xS = junc.x * T + half + shift; // Southbound left col
      const xN = junc.twinX * T + half - shift; // Northbound right col
      const yWOut = cy - SC_HALF_GAP; // Westbound upper rail
      const yEOut = cy + SC_HALF_GAP; // Eastbound lower rail

      if (junc.hasN && junc.hasS) {
        cmds.push({ kind: 'line', x0: xS, y0: yNEdge, x1: xS, y1: ySEdge });
        cmds.push({ kind: 'line', x0: xN, y0: ySEdge, x1: xN, y1: yNEdge });
      }
      if (junc.hasW && junc.hasE) {
        cmds.push({ kind: 'line', x0: xEEdge, y0: yWOut, x1: xWEdge, y1: yWOut });
        cmds.push({ kind: 'line', x0: xWEdge, y0: yEOut, x1: xEEdge, y1: yEOut });
      }
      if (junc.hasN && junc.hasW && wantQuad('NW')) {
        cmds.push({ kind: 'quad', x0: xS, y0: yNEdge, cx: xS, cy: yWOut, x1: xWEdge, y1: yWOut });
        cmds.push({
          kind: 'cubic',
          x0: xWEdge,
          y0: yEOut,
          c1x: xWEdge + (xN - xWEdge) * 0.72,
          c1y: yEOut,
          c2x: xN,
          c2y: yEOut - (yEOut - yNEdge) * 0.36,
          x1: xN,
          y1: yNEdge,
        });
      }
      if (junc.hasN && junc.hasE && wantQuad('NE')) {
        cmds.push({ kind: 'quad', x0: xEEdge, y0: yWOut, cx: xN, cy: yWOut, x1: xN, y1: yNEdge });
        cmds.push({
          kind: 'cubic',
          x0: xS,
          y0: yNEdge,
          c1x: xS,
          c1y: yNEdge + (yEOut - yNEdge) * 0.45,
          c2x: xS + (xEEdge - xS) * 0.65,
          c2y: yEOut,
          x1: xEEdge,
          y1: yEOut,
        });
      }
      if (junc.hasS && junc.hasW && wantQuad('SW')) {
        cmds.push({ kind: 'quad', x0: xWEdge, y0: yEOut, cx: xS, cy: yEOut, x1: xS, y1: ySEdge });
        cmds.push({
          kind: 'cubic',
          x0: xN,
          y0: ySEdge,
          c1x: xN,
          c1y: ySEdge - (ySEdge - yWOut) * 0.45,
          c2x: xN - (xN - xWEdge) * 0.65,
          c2y: yWOut,
          x1: xWEdge,
          y1: yWOut,
        });
      }
      if (junc.hasS && junc.hasE && wantQuad('SE')) {
        cmds.push({ kind: 'quad', x0: xN, y0: ySEdge, cx: xN, cy: yEOut, x1: xEEdge, y1: yEOut });
        cmds.push({
          kind: 'cubic',
          x0: xEEdge,
          y0: yWOut,
          c1x: xEEdge - (xEEdge - xS) * 0.72,
          c1y: yWOut,
          c2x: xS,
          c2y: yWOut + (ySEdge - yWOut) * 0.36,
          x1: xS,
          y1: ySEdge,
        });
      }
    }

    const traceJunctionCmds = () => {
      ctx.beginPath();
      for (const c of cmds) {
        ctx.moveTo(c.x0, c.y0);
        if (c.kind === 'line') ctx.lineTo(c.x1, c.y1);
        else if (c.kind === 'quad') ctx.quadraticCurveTo(c.cx, c.cy, c.x1, c.y1);
        else ctx.bezierCurveTo(c.c1x, c.c1y, c.c2x, c.c2y, c.x1, c.y1);
      }
    };

    ctx.save();
    if (isDraft) ctx.globalAlpha = 0.54;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (isUnderConst) {
      ctx.strokeStyle = 'rgba(249, 115, 22, 0.72)';
      ctx.lineWidth = 6.5;
      traceJunctionCmds();
      ctx.stroke();
    }
    if (!isMixed) {
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 5.4;
      traceJunctionCmds();
      ctx.stroke();
    }
    ctx.strokeStyle = isMixed ? '#334155' : '#475569';
    ctx.lineWidth = isMixed ? 2.8 : 3.8;
    if (isDraft) ctx.setLineDash([4, 3]);
    traceJunctionCmds();
    ctx.stroke();

    ctx.strokeStyle = isMixed ? '#cbd5e1' : '#e2e8f0';
    ctx.lineWidth = 1.05;
    traceJunctionCmds();
    ctx.stroke();
    ctx.restore();
  }

  for (const tr of visibleTracks) {
    const tk = `${tr.x},${tr.y}:${tr.mode}:${tr.tier}`;
    const rawCenter = tileToWorldCenter(tr.x, tr.y);
    const medOff = getMedianTrackOffset(tr.x, tr.y, tr.mode, tr.tier);
    const p = { x: rawCenter.x + medOff.ox, y: rawCenter.y + medOff.oy };
    const trState = getItemConstructionState(tr);
    const upgState: ProjectConstructionState | null = tr.upgradeConstructionState
      ? tr.upgradeConstructionState
      : tr.upgradedTrackCountBlueprint || tr.crossoverBlueprint || tr.tailBlueprint
      ? 'draft'
      : null;
    const coveredByCurvedCorridor =
      Boolean(tr.corridorId) && renderedCorridorTiles.has(tk);
    const coveredByLoop = skipTrackKeysForLoop.has(tk);
    const coveredByArterialJunc = arterialJunctionHandled.has(tk);

    const isPortalGhostTrack =
      portalGhostTier !== null &&
      tr.tier === portalGhostTier &&
      opts.activeElevationView !== 'all' &&
      String(tr.tier) !== opts.activeElevationView;
    ctx.save();
    if (trState === 'draft') ctx.globalAlpha = 0.54;
    if (isPortalGhostTrack) ctx.globalAlpha *= 0.42;

    const effectiveTrackCount = Math.max(
      tr.trackCount ?? 2,
      tr.upgradedTrackCountBlueprint ?? 2
    );

    const isStreetcar = tr.mode === 'streetcar';
    const isMixedSc = tr.id === 'track_sc_mixed';
    let color = '#38bdf8';
    if (isStreetcar) {
      color = isMixedSc ? '#334155' : '#475569';
    } else if (tr.mode === 'lrt') color = tr.tier >= 0 ? '#fb923c' : '#38bdf8';
    else if (tr.mode === 'subway') {
      color =
        tr.tier === -1
          ? '#ef4444'
          : tr.tier === -2
          ? '#ec4899'
          : tr.tier === -3
          ? '#8b5cf6'
          : '#f43f5e';
    }

    const currTwin = getEffectiveTwin(tr.x, tr.y, tr.mode, tr.tier);
    const blockedLoopDir = skipDirOnTrack.get(tk);

    const shouldConnectNeighbor = (dx: number, dy: number): boolean => {
      if (blockedLoopDir === `${dx},${dy}`) return false;
      const nx = tr.x + dx;
      const ny = tr.y + dy;
      const nbr = trackByKey.get(`${nx},${ny}:${tr.mode}:${tr.tier}`);
      if (!nbr) return false;
      // Never draw median crossing bars on divided 4/6-lane arterials unless crossover or outward perpendicular track exists
      if (currTwin && currTwin.x === nx && currTwin.y === ny) {
        const hasCross =
          tr.hasCrossover ||
          tr.crossoverBlueprint ||
          nbr.hasCrossover ||
          nbr.crossoverBlueprint;
        const continuesOutward =
          hasTrackAt(tr.x - dx, tr.y - dy, tr.mode, tr.tier) ||
          hasTrackAt(nx + dx, ny + dy, tr.mode, tr.tier);
        if (!hasCross && !continuesOutward) {
          return false;
        }
      }
      return true;
    };

    const hasN = shouldConnectNeighbor(0, -1);
    const hasS = shouldConnectNeighbor(0, 1);
    const hasW = shouldConnectNeighbor(-1, 0);
    const hasE = shouldConnectNeighbor(1, 0);
    const count = (hasN ? 1 : 0) + (hasS ? 1 : 0) + (hasW ? 1 : 0) + (hasE ? 1 : 0);

    // One-way carriageway on 4/6-lane road -> single rail line per direction
    // Perpendicular crossing across 4/6-lane road (!hasW && !hasE on H arterial) stays bidirectional (2 rails)
    const isSingleDirArterial =
      isStreetcar &&
      currTwin !== null &&
      ((currTwin.axis === 'H' && (hasW || hasE || (!hasN && !hasS))) ||
        (currTwin.axis === 'V' && (hasN || hasS || (!hasW && !hasE))));

    const baseWidth = isStreetcar
      ? isSingleDirArterial
        ? isMixedSc
          ? 2.8
          : 4.0
        : isMixedSc
        ? 2.4
        : 8.2
      : tr.tier < 0
      ? 3.2
      : 4.0;
    const corridorWidth =
      effectiveTrackCount === 4
        ? baseWidth + 2.6
        : effectiveTrackCount === 3
        ? baseWidth + 1.3
        : baseWidth;

    const edgeMid = (dx: number, dy: number) => {
      const nx = tr.x + dx;
      const ny = tr.y + dy;
      const nbrKey = `${nx},${ny}:${tr.mode}:${tr.tier}`;
      if (
        arterialJunctionHandled.has(nbrKey) &&
        inBounds(nx, ny) &&
        gameState.roadAxisArr[idxOf(nx, ny)] === 'X'
      ) {
        return {
          x: rawCenter.x + dx * half + (dx === 0 ? medOff.ox : 0),
          y: rawCenter.y + dy * half + (dy === 0 ? medOff.oy : 0),
        };
      }
      const nbrOff = getMedianTrackOffset(nx, ny, tr.mode, tr.tier);
      return {
        x: rawCenter.x + dx * half + (dx === 0 ? (medOff.ox + nbrOff.ox) * 0.5 : 0),
        y: rawCenter.y + dy * half + (dy === 0 ? (medOff.oy + nbrOff.oy) * 0.5 : 0),
      };
    };

    const drawCornerOffsetCurve = (
      m1: { x: number; y: number },
      m2: { x: number; y: number },
      offsetPx: number
    ) => {
      const u1 = normDir(m1.x, m1.y, p.x, p.y);
      const u2 = normDir(p.x, p.y, m2.x, m2.y);
      const o1 = offsetPoint(m1.x, m1.y, p.x, p.y, m1.x, m1.y, offsetPx);
      const o2 = offsetPoint(p.x, p.y, m2.x, m2.y, m2.x, m2.y, offsetPx);
      const oMid = offsetPoint(m1.x, m1.y, m2.x, m2.y, p.x, p.y, offsetPx);
      const ctrl = intersectRays(o1, u1, o2, u2, oMid);
      ctx.beginPath();
      ctx.moveTo(o1.x, o1.y);
      ctx.quadraticCurveTo(ctrl.x, ctrl.y, o2.x, o2.y);
      ctx.stroke();
    };

    const drawStraightOffsetSpan = (
      m1: { x: number; y: number },
      m2: { x: number; y: number },
      offsetPx: number
    ) => {
      const o1 = offsetPoint(m1.x, m1.y, m2.x, m2.y, m1.x, m1.y, offsetPx);
      const o2 = offsetPoint(m1.x, m1.y, m2.x, m2.y, m2.x, m2.y, offsetPx);
      const latShift = Math.min(Math.abs(o2.x - o1.x), Math.abs(o2.y - o1.y));
      ctx.beginPath();
      ctx.moveTo(o1.x, o1.y);
      if (latShift > 0.6) {
        if (Math.abs(m2.y - m1.y) >= Math.abs(m2.x - m1.x)) {
          ctx.bezierCurveTo(o1.x, p.y, o2.x, p.y, o2.x, o2.y);
        } else {
          ctx.bezierCurveTo(p.x, o1.y, p.x, o2.y, o2.x, o2.y);
        }
      } else {
        ctx.lineTo(o2.x, o2.y);
      }
      ctx.stroke();
    };

    const drawEndStub = (dx: number, dy: number, offsetPx: number) => {
      const m = edgeMid(dx, dy);
      const sp = offsetPoint(p.x, p.y, m.x, m.y, p.x, p.y, offsetPx);
      const ep = offsetPoint(p.x, p.y, m.x, m.y, m.x, m.y, offsetPx);
      ctx.beginPath();
      ctx.moveTo(sp.x, sp.y);
      ctx.lineTo(ep.x, ep.y);
      ctx.stroke();
    };

    const tileRouteQuads = routeTurnQuadsByTile.get(`${tr.x},${tr.y}:${tr.tier}`);

    const traceSegment = (offsetPx = 0) => {
      if (count === 0) {
        const defaultH = !currTwin || currTwin.axis === 'H';
        ctx.beginPath();
        if (defaultH) {
          ctx.moveTo(p.x - 6, p.y + offsetPx);
          ctx.lineTo(p.x + 6, p.y + offsetPx);
        } else {
          ctx.moveTo(p.x + offsetPx, p.y - 6);
          ctx.lineTo(p.x + offsetPx, p.y + 6);
        }
        ctx.stroke();
      } else if (count === 1) {
        if (hasN) drawEndStub(0, -1, offsetPx);
        if (hasS) drawEndStub(0, 1, offsetPx);
        if (hasW) drawEndStub(-1, 0, offsetPx);
        if (hasE) drawEndStub(1, 0, offsetPx);
      } else if (count === 2 && hasN && hasS) {
        drawStraightOffsetSpan(edgeMid(0, -1), edgeMid(0, 1), offsetPx);
      } else if (count === 2 && hasW && hasE) {
        drawStraightOffsetSpan(edgeMid(-1, 0), edgeMid(1, 0), offsetPx);
      } else if (count === 2) {
        // Every 90-degree turn curves smoothly!
        const dx = hasE ? 1 : -1;
        const dy = hasS ? 1 : -1;
        drawCornerOffsetCurve(edgeMid(0, dy), edgeMid(dx, 0), offsetPx);
      } else {
        // T-junction (count === 3) or 4-way crossing (count === 4)
        if (hasN && hasS) {
          drawStraightOffsetSpan(edgeMid(0, -1), edgeMid(0, 1), offsetPx);
        }
        if (hasW && hasE) {
          drawStraightOffsetSpan(edgeMid(-1, 0), edgeMid(1, 0), offsetPx);
        }
        const mN = hasN ? edgeMid(0, -1) : null;
        const mS = hasS ? edgeMid(0, 1) : null;
        const mW = hasW ? edgeMid(-1, 0) : null;
        const mE = hasE ? edgeMid(1, 0) : null;

        // Only draw curved turnouts where route diverges OR at physical T-branches with no overriding route cross-only traffic
        const showQuad = (q: QuadKey): boolean => {
          if (tileRouteQuads && tileRouteQuads.size > 0) {
            return tileRouteQuads.has(q);
          }
          // On a 4-way without turning routes recorded yet, stay a clean diamond crossing
          return count === 3;
        };

        if (mN && mE && showQuad('NE')) drawCornerOffsetCurve(mN, mE, offsetPx);
        if (mN && mW && showQuad('NW')) drawCornerOffsetCurve(mN, mW, offsetPx);
        if (mS && mE && showQuad('SE')) drawCornerOffsetCurve(mS, mE, offsetPx);
        if (mS && mW && showQuad('SW')) drawCornerOffsetCurve(mS, mW, offsetPx);
      }
    };

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const skipBaseStroke = coveredByCurvedCorridor || coveredByLoop || coveredByArterialJunc;

    if (!skipBaseStroke) {
      if (trState === 'under_construction' || upgState === 'under_construction') {
        const hatch = getConstructionHatchPattern(ctx);
        ctx.save();
        if (hatch) {
          ctx.fillStyle = hatch;
          ctx.fillRect(tr.x * T + 1, tr.y * T + 1, T - 2, T - 2);
        }
        ctx.strokeStyle = 'rgba(249, 115, 22, 0.72)';
        ctx.lineWidth = corridorWidth + 6;
        traceSegment();
        ctx.restore();
      }

      if (effectiveTrackCount >= 3) {
        ctx.save();
        ctx.strokeStyle =
          effectiveTrackCount === 4 ? 'rgba(56, 189, 248, 0.35)' : 'rgba(250, 204, 21, 0.32)';
        ctx.lineWidth = corridorWidth + 4.5;
        if (tr.upgradedTrackCountBlueprint) ctx.setLineDash([4, 3]);
        traceSegment();
        ctx.restore();
      }
    }

    if (tr.isTailTrack || tr.tailBlueprint) {
      ctx.save();
      ctx.fillStyle =
        upgState === 'under_construction'
          ? 'rgba(249, 115, 22, 0.28)'
          : tr.tailBlueprint
          ? 'rgba(56, 189, 248, 0.22)'
          : 'rgba(250, 204, 21, 0.16)';
      ctx.strokeStyle =
        upgState === 'under_construction'
          ? '#fb923c'
          : tr.tailBlueprint
          ? '#38bdf8'
          : '#facc15';
      ctx.lineWidth = 1.2;
      if (tr.tailBlueprint) ctx.setLineDash([3, 2]);
      ctx.beginPath();
      ctx.roundRect(p.x - 9, p.y - 9, 18, 18, 3);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    if (!skipBaseStroke) {
      if (isStreetcar) {
        const railOffsets = isSingleDirArterial ? [0] : [-SC_HALF_GAP, SC_HALF_GAP];
        if (!isMixedSc) {
          ctx.strokeStyle = '#64748b';
          ctx.lineWidth = corridorWidth + 1.8;
          if (trState === 'draft') ctx.setLineDash([4, 3]);
          traceSegment();
          ctx.strokeStyle = color;
          ctx.lineWidth = corridorWidth;
          traceSegment();
        } else {
          // Mixed streetcar: slim separate dark groove per directional rail so yellow centerline & road surface remain clear
          ctx.strokeStyle = color;
          ctx.lineWidth = corridorWidth;
          if (trState === 'draft') ctx.setLineDash([4, 3]);
          for (const ro of railOffsets) traceSegment(ro);
        }

        ctx.strokeStyle = isMixedSc ? '#cbd5e1' : '#e2e8f0';
        ctx.lineWidth = 1.05;
        for (const ro of railOffsets) traceSegment(ro);
      } else {
        ctx.strokeStyle = color;
        ctx.lineWidth = corridorWidth;
        if (trState === 'draft') ctx.setLineDash([4, 3]);
        else if (tr.tier < 0 && opts.activeElevationView === 'all') ctx.setLineDash([5, 4]);
        traceSegment();
      }

      if (trState === 'under_construction') {
        ctx.save();
        ctx.strokeStyle = '#fdba74';
        ctx.lineWidth = Math.max(1.5, corridorWidth * 0.45);
        ctx.setLineDash([3, 3]);
        traceSegment();
        ctx.restore();
      }
    }

    if (tr.hasCrossover || tr.crossoverBlueprint) {
      ctx.save();
      ctx.setLineDash(tr.crossoverBlueprint && upgState === 'draft' ? [2, 2] : []);
      ctx.fillStyle = '#0f172a';
      ctx.strokeStyle =
        upgState === 'under_construction'
          ? '#fb923c'
          : tr.crossoverBlueprint
          ? '#38bdf8'
          : '#fde047';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - 6);
      ctx.lineTo(p.x + 6, p.y);
      ctx.lineTo(p.x, p.y + 6);
      ctx.lineTo(p.x - 6, p.y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle =
        upgState === 'under_construction'
          ? '#fdba74'
          : tr.crossoverBlueprint
          ? '#7dd3fc'
          : '#fef08a';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(p.x - 3, p.y - 3);
      ctx.lineTo(p.x + 3, p.y + 3);
      ctx.moveTo(p.x + 3, p.y - 3);
      ctx.lineTo(p.x - 3, p.y + 3);
      ctx.stroke();
      ctx.restore();
    }

    if (effectiveTrackCount >= 3 && cam.zoom >= 0.92) {
      ctx.save();
      ctx.fillStyle = effectiveTrackCount === 4 ? '#7dd3fc' : '#fde047';
      ctx.font = 'bold 7.5px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${effectiveTrackCount}T`, p.x + 8.5, p.y - 8);
      ctx.restore();
    }

    ctx.restore();
  }

  // 6. Render Tunnel Portals & Elevated Ramps with Twin Steel Rails + Directional Mouth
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
    const accent =
      porState === 'under_construction'
        ? '#f97316'
        : isRamp
        ? '#fb923c'
        : '#38bdf8';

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

  // 7. Render Turnaround Loops (1x1 or 1x2) + Smooth Curved Switch Transitions to Road Tracks
  for (const lp of gameState.loops) {
    const lpTiles = lp.tiles && lp.tiles.length > 0 ? lp.tiles : [{ x: lp.x, y: lp.y }];
    const inViewport = lpTiles.some(
      (t) => t.x >= minX - 2 && t.x <= maxX + 2 && t.y >= minY - 2 && t.y <= maxY + 2
    );
    if (!inViewport) continue;
    const lpTier = lp.tier ?? 0;
    if (opts.activeElevationView !== 'all' && String(lpTier) !== opts.activeElevationView) {
      continue;
    }
    const lpState = getItemConstructionState(lp);
    ctx.save();
    if (lpState === 'draft') ctx.globalAlpha = 0.56;

    const is1x2 = lpTiles.length >= 2 || lp.shape === '1x2';
    const xs = lpTiles.map((t) => t.x);
    const ys = lpTiles.map((t) => t.y);
    const bx = Math.min(...xs) * T;
    const by = Math.min(...ys) * T;
    const bw = (Math.max(...xs) - Math.min(...xs) + 1) * T;
    const bh = (Math.max(...ys) - Math.min(...ys) + 1) * T;

    // 7a. Loop pad background (drawn before lead-in rail curves so rails flow smoothly atop the apron!)
    if (is1x2) {
      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = lpState === 'under_construction' ? '#f97316' : '#64748b';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(bx + 2, by + 2, bw - 4, bh - 4, 6);
      ctx.fill();
      ctx.stroke();
      if (lpState === 'under_construction') {
        drawOrangeHatchRect(ctx, bx + 2, by + 2, bw - 4, bh - 4, 6);
      }
    } else if (lpState === 'under_construction') {
      drawOrangeHatchRect(ctx, lp.x * T + 2, lp.y * T + 2, T - 4, T - 4, 4);
    }

    // 7b. Smooth tangential curved track lead-in/out from adjacent road tracks into loop perimeter
    const myTransitions = loopTransitions.filter((t) => t.lp === lp);
    const ox = bx + 6;
    const oy = by + 6;
    const ow = bw - 12;
    const oh = bh - 12;
    const rad = is1x2 ? Math.min(bw, bh) * 0.28 : 7.2;
    const loopCenterX = bx + bw * 0.5;
    const loopCenterY = by + bh * 0.5;
    const isVert1x2 = is1x2 && bh > bw;
    const isHoriz1x2 = is1x2 && bw > bh;

    for (const trInfo of myTransitions) {
      const { tr, dx, dy, hasN, hasS, hasW, hasE } = trInfo;
      const medOff = getMedianTrackOffset(tr.x, tr.y, tr.mode, tr.tier);
      const sx = tr.x * T + half + medOff.ox;
      const sy = tr.y * T + half + medOff.oy;
      const trTwin = getEffectiveTwin(tr.x, tr.y, tr.mode, tr.tier);
      const isSingleDirH = tr.mode === 'streetcar' && trTwin?.axis === 'H';
      const isSingleDirV = tr.mode === 'streetcar' && trTwin?.axis === 'V';
      const isMixed = tr.id === 'track_sc_mixed';
      const curves: {
        x0: number;
        y0: number;
        c1x: number;
        c1y: number;
        c2x: number;
        c2y: number;
        x1: number;
        y1: number;
      }[] = [];

      const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

      if (dx !== 0) {
        // Loop sits West (dx = +1) or East (dx = -1) of street tile (tr.x, tr.y)
        if (isVert1x2) {
          const xOval = dx > 0 ? ox + ow : ox;
          const yMin = oy + rad;
          const yMax = oy + oh - rad;
          if (hasS) {
            const yEdge = tr.y * T + T;
            const yLow = clamp(sy, yMin, yMax);
            const yHigh = clamp(yLow - 11, yMin, yMax);
            if (isSingleDirV) {
              curves.push({
                x0: sx,
                y0: yEdge,
                c1x: sx,
                c1y: sy + 5,
                c2x: xOval,
                c2y: yLow + 7,
                x1: xOval,
                y1: yLow,
              });
            } else {
              curves.push({
                x0: sx - dx * SC_HALF_GAP,
                y0: yEdge,
                c1x: sx - dx * SC_HALF_GAP,
                c1y: sy + 7,
                c2x: xOval,
                c2y: yLow + 7,
                x1: xOval,
                y1: yLow,
              });
              curves.push({
                x0: sx + dx * SC_HALF_GAP,
                y0: yEdge,
                c1x: sx + dx * SC_HALF_GAP,
                c1y: sy + 4,
                c2x: xOval,
                c2y: yHigh + 8,
                x1: xOval,
                y1: yHigh,
              });
            }
          }
          if (hasN) {
            const yEdge = tr.y * T;
            const yHigh = clamp(sy, yMin, yMax);
            const yLow = clamp(yHigh + 11, yMin, yMax);
            if (isSingleDirV) {
              curves.push({
                x0: sx,
                y0: yEdge,
                c1x: sx,
                c1y: sy - 5,
                c2x: xOval,
                c2y: yHigh - 7,
                x1: xOval,
                y1: yHigh,
              });
            } else {
              curves.push({
                x0: sx - dx * SC_HALF_GAP,
                y0: yEdge,
                c1x: sx - dx * SC_HALF_GAP,
                c1y: sy - 7,
                c2x: xOval,
                c2y: yHigh - 7,
                x1: xOval,
                y1: yHigh,
              });
              curves.push({
                x0: sx + dx * SC_HALF_GAP,
                y0: yEdge,
                c1x: sx + dx * SC_HALF_GAP,
                c1y: sy - 4,
                c2x: xOval,
                c2y: yLow - 8,
                x1: xOval,
                y1: yLow,
              });
            }
          }
          if (!hasN && !hasS) {
            const xEdge = dx > 0 ? tr.x * T + T : tr.x * T;
            const yTop = clamp(sy - 8, yMin, yMax);
            const yBot = clamp(sy + 8, yMin, yMax);
            curves.push({
              x0: xEdge,
              y0: sy - SC_HALF_GAP,
              c1x: sx - dx * 2,
              c1y: sy - SC_HALF_GAP,
              c2x: xOval,
              c2y: yTop + 6,
              x1: xOval,
              y1: yTop,
            });
            curves.push({
              x0: xEdge,
              y0: sy + SC_HALF_GAP,
              c1x: sx - dx * 2,
              c1y: sy + SC_HALF_GAP,
              c2x: xOval,
              c2y: yBot - 6,
              x1: xOval,
              y1: yBot,
            });
          }
        } else {
          // 1x1 circle or horizontal 1x2 endcap facing East/West
          const r = isHoriz1x2 ? rad : 7.2;
          const endCx = isHoriz1x2 ? (dx > 0 ? ox + ow - r : ox + r) : loopCenterX;
          if (hasS) {
            const yEdge = tr.y * T + T;
            if (isSingleDirV) {
              curves.push({
                x0: sx,
                y0: yEdge,
                c1x: sx,
                c1y: sy + 4,
                c2x: endCx + dx * r,
                c2y: loopCenterY + r,
                x1: endCx + dx * r,
                y1: loopCenterY,
              });
            } else {
              curves.push({
                x0: sx - dx * SC_HALF_GAP,
                y0: yEdge,
                c1x: sx - dx * SC_HALF_GAP,
                c1y: sy + 5,
                c2x: endCx + dx * (r * 1.15),
                c2y: loopCenterY + r,
                x1: endCx,
                y1: loopCenterY + r,
              });
              curves.push({
                x0: sx + dx * SC_HALF_GAP,
                y0: yEdge,
                c1x: sx + dx * SC_HALF_GAP,
                c1y: sy + 4,
                c2x: endCx + dx * r,
                c2y: loopCenterY + r,
                x1: endCx + dx * r,
                y1: loopCenterY,
              });
            }
          }
          if (hasN) {
            const yEdge = tr.y * T;
            if (isSingleDirV) {
              curves.push({
                x0: sx,
                y0: yEdge,
                c1x: sx,
                c1y: sy - 4,
                c2x: endCx + dx * r,
                c2y: loopCenterY - r,
                x1: endCx + dx * r,
                y1: loopCenterY,
              });
            } else {
              curves.push({
                x0: sx - dx * SC_HALF_GAP,
                y0: yEdge,
                c1x: sx - dx * SC_HALF_GAP,
                c1y: sy - 5,
                c2x: endCx + dx * (r * 1.15),
                c2y: loopCenterY - r,
                x1: endCx,
                y1: loopCenterY - r,
              });
              curves.push({
                x0: sx + dx * SC_HALF_GAP,
                y0: yEdge,
                c1x: sx + dx * SC_HALF_GAP,
                c1y: sy - 4,
                c2x: endCx + dx * r,
                c2y: loopCenterY - r,
                x1: endCx + dx * r,
                y1: loopCenterY,
              });
            }
          }
          if (!hasN && !hasS) {
            const xEdge = dx > 0 ? tr.x * T + T : tr.x * T;
            curves.push({
              x0: xEdge,
              y0: sy - SC_HALF_GAP,
              c1x: sx - dx * 2,
              c1y: sy - SC_HALF_GAP,
              c2x: endCx + dx * (r * 1.1),
              c2y: loopCenterY - r,
              x1: endCx,
              y1: loopCenterY - r,
            });
            curves.push({
              x0: xEdge,
              y0: sy + SC_HALF_GAP,
              c1x: sx - dx * 2,
              c1y: sy + SC_HALF_GAP,
              c2x: endCx + dx * (r * 1.1),
              c2y: loopCenterY + r,
              x1: endCx,
              y1: loopCenterY + r,
            });
          }
        }
      } else if (dy !== 0) {
        // Loop sits North (dy = +1) or South (dy = -1) of street tile (tr.x, tr.y)
        if (isHoriz1x2) {
          const yOval = dy > 0 ? oy + oh : oy;
          const xMin = ox + rad;
          const xMax = ox + ow - rad;
          if (hasE) {
            const xEdge = tr.x * T + T;
            const xLow = clamp(sx, xMin, xMax);
            const xHigh = clamp(xLow - 11, xMin, xMax);
            if (isSingleDirH) {
              curves.push({
                x0: xEdge,
                y0: sy,
                c1x: sx + 5,
                c1y: sy,
                c2x: xLow + 7,
                c2y: yOval,
                x1: xLow,
                y1: yOval,
              });
            } else {
              curves.push({
                x0: xEdge,
                y0: sy - dy * SC_HALF_GAP,
                c1x: sx + 7,
                c1y: sy - dy * SC_HALF_GAP,
                c2x: xLow + 7,
                c2y: yOval,
                x1: xLow,
                y1: yOval,
              });
              curves.push({
                x0: xEdge,
                y0: sy + dy * SC_HALF_GAP,
                c1x: sx + 4,
                c1y: sy + dy * SC_HALF_GAP,
                c2x: xHigh + 8,
                c2y: yOval,
                x1: xHigh,
                y1: yOval,
              });
            }
          }
          if (hasW) {
            const xEdge = tr.x * T;
            const xHigh = clamp(sx, xMin, xMax);
            const xLow = clamp(xHigh + 11, xMin, xMax);
            if (isSingleDirH) {
              curves.push({
                x0: xEdge,
                y0: sy,
                c1x: sx - 5,
                c1y: sy,
                c2x: xHigh - 7,
                c2y: yOval,
                x1: xHigh,
                y1: yOval,
              });
            } else {
              curves.push({
                x0: xEdge,
                y0: sy - dy * SC_HALF_GAP,
                c1x: sx - 7,
                c1y: sy - dy * SC_HALF_GAP,
                c2x: xHigh - 7,
                c2y: yOval,
                x1: xHigh,
                y1: yOval,
              });
              curves.push({
                x0: xEdge,
                y0: sy + dy * SC_HALF_GAP,
                c1x: sx - 4,
                c1y: sy + dy * SC_HALF_GAP,
                c2x: xLow - 8,
                c2y: yOval,
                x1: xLow,
                y1: yOval,
              });
            }
          }
          if (!hasW && !hasE) {
            const yEdge = dy > 0 ? tr.y * T + T : tr.y * T;
            const xLeft = clamp(sx - 8, xMin, xMax);
            const xRight = clamp(sx + 8, xMin, xMax);
            curves.push({
              x0: sx - SC_HALF_GAP,
              y0: yEdge,
              c1x: sx - SC_HALF_GAP,
              c1y: sy - dy * 2,
              c2x: xLeft + 6,
              c2y: yOval,
              x1: xLeft,
              y1: yOval,
            });
            curves.push({
              x0: sx + SC_HALF_GAP,
              y0: yEdge,
              c1x: sx + SC_HALF_GAP,
              c1y: sy - dy * 2,
              c2x: xRight - 6,
              c2y: yOval,
              x1: xRight,
              y1: yOval,
            });
          }
        } else {
          // 1x1 circle or vertical 1x2 endcap facing North/South
          const r = isVert1x2 ? rad : 7.2;
          const endCy = isVert1x2 ? (dy > 0 ? oy + oh - r : oy + r) : loopCenterY;
          if (hasE) {
            const xEdge = tr.x * T + T;
            if (isSingleDirH) {
              curves.push({
                x0: xEdge,
                y0: sy,
                c1x: sx + 4,
                c1y: sy,
                c2x: loopCenterX + r,
                c2y: endCy + dy * (r * 1.15),
                x1: loopCenterX + r,
                y1: endCy,
              });
            } else {
              curves.push({
                x0: xEdge,
                y0: sy - dy * SC_HALF_GAP,
                c1x: sx + 5,
                c1y: sy - dy * SC_HALF_GAP,
                c2x: loopCenterX + r,
                c2y: endCy + dy * (r * 1.15),
                x1: loopCenterX + r,
                y1: endCy,
              });
              curves.push({
                x0: xEdge,
                y0: sy + dy * SC_HALF_GAP,
                c1x: sx + 4,
                c1y: sy + dy * SC_HALF_GAP,
                c2x: loopCenterX + r,
                c2y: endCy + dy * r,
                x1: loopCenterX,
                y1: endCy + dy * r,
              });
            }
          }
          if (hasW) {
            const xEdge = tr.x * T;
            if (isSingleDirH) {
              curves.push({
                x0: xEdge,
                y0: sy,
                c1x: sx - 4,
                c1y: sy,
                c2x: loopCenterX - r,
                c2y: endCy + dy * (r * 1.15),
                x1: loopCenterX - r,
                y1: endCy,
              });
            } else {
              curves.push({
                x0: xEdge,
                y0: sy - dy * SC_HALF_GAP,
                c1x: sx - 5,
                c1y: sy - dy * SC_HALF_GAP,
                c2x: loopCenterX - r,
                c2y: endCy + dy * (r * 1.15),
                x1: loopCenterX - r,
                y1: endCy,
              });
              curves.push({
                x0: xEdge,
                y0: sy + dy * SC_HALF_GAP,
                c1x: sx - 4,
                c1y: sy + dy * SC_HALF_GAP,
                c2x: loopCenterX - r,
                c2y: endCy + dy * r,
                x1: loopCenterX,
                y1: endCy + dy * r,
              });
            }
          }
          if ((isSingleDirH && ((dy < 0 && hasS) || (dy > 0 && hasN))) || (!hasW && !hasE)) {
            const yEdge = dy > 0 ? tr.y * T + T : tr.y * T;
            const oppYEdge = dy < 0 ? tr.y * T + T : tr.y * T;
            if (isSingleDirH && (hasW || hasE)) {
              const sideSign = hasW ? 1 : -1;
              curves.push({
                x0: sx,
                y0: oppYEdge,
                c1x: sx,
                c1y: sy,
                c2x: loopCenterX + sideSign * r,
                c2y: endCy + dy * (r * 1.1),
                x1: loopCenterX + sideSign * r,
                y1: endCy,
              });
            } else {
              curves.push({
                x0: sx - SC_HALF_GAP,
                y0: yEdge,
                c1x: sx - SC_HALF_GAP,
                c1y: sy - dy * 2,
                c2x: loopCenterX - r,
                c2y: endCy + dy * (r * 1.1),
                x1: loopCenterX - r,
                y1: endCy,
              });
              curves.push({
                x0: sx + SC_HALF_GAP,
                y0: yEdge,
                c1x: sx + SC_HALF_GAP,
                c1y: sy - dy * 2,
                c2x: loopCenterX + r,
                c2y: endCy + dy * (r * 1.1),
                x1: loopCenterX + r,
                y1: endCy,
              });
            }
          }
        }
      }

      if (curves.length > 0) {
        const traceLoopCurves = () => {
          ctx.beginPath();
          for (const c of curves) {
            ctx.moveTo(c.x0, c.y0);
            ctx.bezierCurveTo(c.c1x, c.c1y, c.c2x, c.c2y, c.x1, c.y1);
          }
        };
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        if (!isMixed) {
          ctx.strokeStyle = '#64748b';
          ctx.lineWidth = 4.6;
          traceLoopCurves();
          ctx.stroke();
        }
        ctx.strokeStyle = isMixed ? '#334155' : '#475569';
        ctx.lineWidth = isMixed ? 2.6 : 3.4;
        traceLoopCurves();
        ctx.stroke();

        ctx.strokeStyle = isMixed ? '#cbd5e1' : '#e2e8f0';
        ctx.lineWidth = 1.15;
        traceLoopCurves();
        ctx.stroke();
        ctx.restore();
      }
    }

    // 7c. Stadium or Circular Loop Rail Ring
    if (is1x2) {
      const rad = Math.min(bw, bh) * 0.28;
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.roundRect(ox, oy, ow, oh, rad);
      ctx.stroke();
    } else {
      const p = tileToWorldCenter(lp.x, lp.y);
      ctx.strokeStyle =
        lpState === 'under_construction'
          ? '#f97316'
          : lpTier === 1
          ? '#fb923c'
          : '#cbd5e1';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 7.2, 0, Math.PI * 2);
      ctx.stroke();
      if (lpTier === 1 && cam.zoom >= 0.7) {
        ctx.fillStyle = '#fed7aa';
        ctx.font = 'bold 7.5px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('+1', p.x, p.y - 9.5);
      }
    }

    ctx.restore();
  }
}
