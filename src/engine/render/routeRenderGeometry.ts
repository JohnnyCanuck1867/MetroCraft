// Extracted verbatim from renderRoutesAndFleet.ts lines 31–290
import { GameState, TILE_SIZE, isDividedTwoTileRoadTier } from '../../types/game';
import { idxOf, inBounds } from '../cityGenerator';
import {
  getArterialTwinTile,
  getOverpassCrossingRoadTier,
  isOverpassSurfaceTraversal,
} from '../routing/roadLanesAndStreetcar';
import { getStationsCoveringTile } from '../stations';
import { sampleSubLegPolyline } from '../trackCurves';
import { simplifyStaircasePath, tileToWorldCenter } from './renderUtils';

export function projectTileToCorridorWorld(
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

export function isTransitHubTile(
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

export function getRhtVectorForStep(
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

  const ti = idxOf(tx, ty);
  let rTier = gameState.roadTierArr[ti];
  const grade = gameState.roadGradeArr[ti];
  const domDx = Math.abs(ux) >= Math.abs(uy) ? Math.sign(ux) : 0;
  const domDy = Math.abs(uy) > Math.abs(ux) ? Math.sign(uy) : 0;
  const onOverpassDeck =
    rTier === 5 &&
    (grade === 1 || grade === 2) &&
    (mode !== 'bus' || isOverpassSurfaceTraversal(grade, domDx, domDy));
  if (onOverpassDeck) {
    rTier = getOverpassCrossingRoadTier(gameState, tx, ty) || 2;
  }
  if (rTier === 5 || rTier === 6) {
    return { ox: rx * staggerPx * 0.4, oy: ry * staggerPx * 0.4 };
  }

  if (mode === 'bus') {
    const laneShift =
      rTier === 4
        ? TILE_SIZE * 0.32
        : rTier === 8
        ? TILE_SIZE * 0.0625
        : rTier === 3
        ? TILE_SIZE * 0.25
        : rTier === 7
        ? -TILE_SIZE * 0.125
        : TILE_SIZE * 0.21;
    const total = laneShift + staggerPx * 0.35;
    return { ox: rx * total, oy: ry * total };
  }

  if ((mode === 'streetcar' || mode === 'lrt') && tier === 0 && isDividedTwoTileRoadTier(rTier)) {
    const domDx = Math.abs(ux) >= Math.abs(uy) ? Math.sign(ux) : 0;
    const domDy = Math.abs(uy) > Math.abs(ux) ? Math.sign(uy) : 0;
    const twin =
      getArterialTwinTile(gameState, tx, ty, domDx, domDy) ||
      getArterialTwinTile(gameState, tx, ty);
    if (twin) {
      const medShift = TILE_SIZE * (rTier === 4 || rTier === 7 || rTier === 8 ? 0.34 : 0.25);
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

export function buildRailRenderPoints(
  gameState: GameState,
  segPath: { x: number; y: number; tier?: number }[],
  fallbackTier: number,
  pinnedCoords: Set<string>,
  mode: 'streetcar' | 'lrt' | 'subway',
  staggerPx: number
): { worldPts: { x: number; y: number }[]; radii: number[] } {
  const trackMap = new Map<string, { corridorId?: string; subLegId?: string }>();
  for (const tr of gameState.tracks) {
    if (tr.corridorId) {
      trackMap.set(`${tr.x},${tr.y}:${tr.tier}`, {
        corridorId: tr.corridorId,
        subLegId: tr.subLegId,
      });
    }
  }
  const corrById = new Map(
    (gameState.trackCorridors || []).map((c) => [c.id, c])
  );
  const getCorrMeta = (pt: { x: number; y: number; tier?: number }) => {
    const t = pt.tier ?? fallbackTier;
    return trackMap.get(`${pt.x},${pt.y}:${t}`) || null;
  };

  // Sample exact smooth corridor subLeg polyline when traversing a TrackCorridor,
  // avoiding staircase re-smoothing + flipping RHT offsets + huge corner radii.
  const worldPts: { x: number; y: number }[] = [];
  const radii: number[] = [];
  const pushPt = (wx: number, wy: number, r: number) => {
    const last = worldPts[worldPts.length - 1];
    if (last && Math.hypot(wx - last.x, wy - last.y) < 0.5) return;
    worldPts.push({ x: wx, y: wy });
    radii.push(r);
  };

  const applySteadyOffset = (
    pts: { x: number; y: number }[],
    offsetPx: number
  ): { x: number; y: number }[] => {
    if (Math.abs(offsetPx) < 0.05 || pts.length < 2) return pts;
    return pts.map((wp, idx) => {
      const pPrev = idx > 0 ? pts[idx - 1] : pts[0];
      const pNext = idx + 1 < pts.length ? pts[idx + 1] : pts[pts.length - 1];
      const dx = pNext.x - pPrev.x;
      const dy = pNext.y - pPrev.y;
      const len = Math.hypot(dx, dy) || 1;
      return { x: wp.x + (-dy / len) * offsetPx, y: wp.y + (dx / len) * offsetPx };
    });
  };

  let i = 0;
  while (i < segPath.length) {
    const meta = getCorrMeta(segPath[i]);
    const corr = meta?.corridorId ? corrById.get(meta.corridorId) : null;

    if (corr && corr.subLegs && corr.subLegs.length > 0) {
      // Collect contiguous points belonging to this corridor
      let j = i;
      while (j + 1 < segPath.length) {
        const nextMeta = getCorrMeta(segPath[j + 1]);
        if (nextMeta?.corridorId !== corr.id) break;
        j++;
      }

      const startPt = segPath[i];
      const endPt = segPath[j];
      const startW = { x: (startPt.x + 0.5) * TILE_SIZE, y: (startPt.y + 0.5) * TILE_SIZE };
      const endW = { x: (endPt.x + 0.5) * TILE_SIZE, y: (endPt.y + 0.5) * TILE_SIZE };
      const rawPoly = corr.subLegs.flatMap((leg, li) => {
        const pts = sampleSubLegPolyline(leg, 0.22);
        return li === 0 ? pts : pts.slice(1);
      });
      if (rawPoly.length < 2) {
        i = j + 1;
        continue;
      }
      const polyW = rawPoly.map((p) => ({ x: p.x * TILE_SIZE, y: p.y * TILE_SIZE }));

      const closestPolyIdx = (target: { x: number; y: number }) => {
        let bestIdx = 0;
        let bestD = Infinity;
        for (let k = 0; k < polyW.length; k++) {
          const d = Math.hypot(polyW[k].x - target.x, polyW[k].y - target.y);
          if (d < bestD) {
            bestD = d;
            bestIdx = k;
          }
        }
        return bestIdx;
      };

      const i0 = closestPolyIdx(startW);
      const i1 = closestPolyIdx(endW);
      const slice: { x: number; y: number }[] = [];
      if (i0 <= i1) {
        for (let k = i0; k <= i1; k++) slice.push(polyW[k]);
      } else {
        for (let k = i0; k >= i1; k--) slice.push(polyW[k]);
      }
      if (slice.length === 1) {
        slice.push(endW);
      }

      // Steady small perpendicular stagger only for shared corridors (no flipping RHT!)
      const offSlice = applySteadyOffset(
        slice,
        mode === 'subway' ? staggerPx * 0.35 : staggerPx * 0.32
      );
      for (const wp of offSlice) {
        pushPt(wp.x, wp.y, 0);
      }
      i = j + 1;
    } else {
      // Non-corridor street / grid track span
      let j = i;
      while (j + 1 < segPath.length && !getCorrMeta(segPath[j + 1])) {
        j++;
      }
      const span = segPath.slice(i, j + 1);
      const tierByCoord = new Map<string, number>();
      for (const sp of span) {
        tierByCoord.set(`${sp.x},${sp.y}`, sp.tier ?? fallbackTier);
      }
      const simp: { x: number; y: number; tier?: number }[] =
        mode === 'subway'
          ? span
          : simplifyStaircasePath(span, pinnedCoords, 0.35).map((pt) => ({
              x: pt.x,
              y: pt.y,
              tier: tierByCoord.get(`${pt.x},${pt.y}`) ?? fallbackTier,
            }));
      const baseWorld = simp.map((pt) =>
        projectTileToCorridorWorld(gameState, pt.x, pt.y, pt.tier ?? fallbackTier)
      );
      const offWorld =
        mode === 'subway'
          ? applySteadyOffset(baseWorld, staggerPx * 0.35)
          : applyRhtPolylineOffset(gameState, baseWorld, simp, mode, fallbackTier, staggerPx);
      for (let k = 0; k < offWorld.length; k++) {
        const pt = simp[k];
        const r = isTransitHubTile(gameState, pt.x, pt.y, pt.tier ?? fallbackTier)
          ? TILE_SIZE * 0.2
          : TILE_SIZE * 0.34;
        pushPt(offWorld[k].x, offWorld[k].y, r);
      }
      i = j + 1;
    }
  }

  return { worldPts, radii };
}

export function applyRhtPolylineOffset(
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
