// Extracted verbatim from renderRoutesAndFleet.ts lines 31–290
import { GameState, TILE_SIZE, isDividedTwoTileRoadTier } from '../../types/game';
import { idxOf, inBounds } from '../cityGenerator';
import {
  getArterialTwinTile,
  getOverpassCrossingRoadTier,
  isOverpassSurfaceTraversal,
} from '../routing/roadLanesAndStreetcar';
import { getStationsCoveringTile } from '../stations';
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
