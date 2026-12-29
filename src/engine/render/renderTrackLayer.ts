import {
  DEFAULT_ROUTE_COLORS,
  GameState,
  ProjectConstructionState,
  TILE_SIZE,
  TrackSegment,
  isDividedTwoTileRoadTier,
} from '../../types/game';
import { idxOf, inBounds } from '../cityGenerator';
import {
  getArterialTwinTile,
  getEffectiveSurfaceRoadTierAt,
} from '../routing/roadLanesAndStreetcar';
import {
  CameraState,
  RenderBounds,
  RenderOptions,
  getPortalOverlayGhostTier,
  tileToWorldCenter,
} from './renderUtils';
import {
  getConstructionHatchPattern,
  getItemConstructionState,
} from './constructionOverlay';
import {
  renderCurvedTrackCorridors,
  renderPortalsAndRamps,
} from './renderTrackCorridors';
import {
  QuadKey,
  dirToQuad,
  renderStreetcarArterialJunctions,
} from './renderTrackJunctions';
import {
  collectLoopTransitions,
  renderTurnaroundLoops,
} from './renderTrackLoops';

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

export function renderRailTrackAndLoopLayers(
  ctx: CanvasRenderingContext2D,
  gameState: GameState,
  cam: CameraState,
  opts: RenderOptions,
  bounds: RenderBounds
): void {
  const { minX, maxX, minY, maxY } = bounds;
  const routeCols = gameState.settings?.defaultRouteColors || DEFAULT_ROUTE_COLORS;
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

  const portalGhostTier = getPortalOverlayGhostTier(opts);

  // 4c. Render Smooth Curved TrackCorridors (Earth Casing, Charcoal Tunnel, 2/3/4 Parallel Rails, Trapezoid Bellmouths)
  const renderedCorridorTiles = renderCurvedTrackCorridors(
    ctx,
    gameState,
    opts,
    bounds,
    portalGhostTier
  );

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
    const rTier = getEffectiveSurfaceRoadTierAt(gameState, tx, ty);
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
      (hasNTr &&
        !getArterialTwinTile(gameState, tx, ty - 1) &&
        inBounds(tx, ty - 2) &&
        hasRailTrackAnyModeAt(tx, ty - 2, tier)) ||
      (hasSTr &&
        !getArterialTwinTile(gameState, tx, ty + 1) &&
        inBounds(tx, ty + 2) &&
        hasRailTrackAnyModeAt(tx, ty + 2, tier));
    const exitsHorizOutsideBox =
      (hasWTr &&
        !getArterialTwinTile(gameState, tx - 1, ty) &&
        inBounds(tx - 2, ty) &&
        hasRailTrackAnyModeAt(tx - 2, ty, tier)) ||
      (hasETr &&
        !getArterialTwinTile(gameState, tx + 1, ty) &&
        inBounds(tx + 2, ty) &&
        hasRailTrackAnyModeAt(tx + 2, ty, tier));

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
    const rTier = getEffectiveSurfaceRoadTierAt(gameState, tx, ty);
    if (!isDividedTwoTileRoadTier(rTier)) return { ox: 0, oy: 0 };
    const twin = getEffectiveTwin(tx, ty, mode, tier);
    if (!twin) return { ox: 0, oy: 0 };
    const shift = T * (rTier === 4 || rTier === 7 || rTier === 8 ? 0.34 : 0.25);
    if (twin.axis === 'H') {
      return { ox: 0, oy: twin.isPositiveSide ? -shift : shift };
    }
    return { ox: twin.isPositiveSide ? -shift : shift, oy: 0 };
  };

  // Detect connected loop <-> street track transitions and unified 4/6-lane arterial junction pairs
  const { loopTransitions, skipTrackKeysForLoop, skipDirOnTrack } = collectLoopTransitions({
    gameState,
    renderOpts: opts,
    trackByKey,
    hasTrackAt,
    routeEdgeLinks,
  });

  // Unified 4/6-lane arterial junction pairs & 2x2 arterial-meets-arterial boxes for streetcar tracks
  const arterialJunctionHandled = renderStreetcarArterialJunctions({
    ctx,
    gameState,
    visibleTracks,
    trackByKey,
    hasTrackAt,
    routeTurnQuadsByTile,
    scHalfGap: SC_HALF_GAP,
  });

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
    let color = routeCols.lrt;
    if (isStreetcar) {
      color = isMixedSc ? '#334155' : '#475569';
    } else if (tr.mode === 'lrt') color = routeCols.lrt;
    else if (tr.mode === 'subway') color = routeCols.subway;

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
        // Multi-layer stroke banding (1.0px mode-colour outer trim, grey backing, black core, silver cap)
        if (trState === 'draft') ctx.setLineDash([4, 3]);
        else if (tr.tier < 0 && opts.activeElevationView === 'all') ctx.setLineDash([5, 4]);
        ctx.strokeStyle = color;
        ctx.lineWidth = corridorWidth + 3.6;
        traceSegment();

        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = corridorWidth + 1.6;
        traceSegment();

        ctx.strokeStyle = '#18181b';
        ctx.lineWidth = Math.max(1.0, corridorWidth - 0.4);
        traceSegment();

        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 0.8;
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
  renderPortalsAndRamps(ctx, gameState, cam, opts, bounds);

  // 7. Render Turnaround Loops (1x1 or 1x2) + Smooth Curved Switch Transitions to Road Tracks
  renderTurnaroundLoops({
    ctx,
    gameState,
    cam,
    renderOpts: opts,
    bounds,
    loopTransitions,
    getEffectiveTwin,
    getMedianTrackOffset,
    scHalfGap: SC_HALF_GAP,
  });
}
