import {
  GameState,
  TILE_SIZE,
  TrackSegment,
  isDividedTwoTileRoadTier,
} from '../../types/game';
import { idxOf, inBounds } from '../cityGenerator';
import { getArterialTwinTile } from '../routing/roadLanesAndStreetcar';
import { getItemConstructionState } from './constructionOverlay';

export type QuadKey = 'NE' | 'NW' | 'SE' | 'SW';

export function dirToQuad(aDx: number, aDy: number, bDx: number, bDy: number): QuadKey | null {
  const sx = aDx + bDx;
  const sy = aDy + bDy;
  if (sx === 1 && sy === -1) return 'NE';
  if (sx === -1 && sy === -1) return 'NW';
  if (sx === 1 && sy === 1) return 'SE';
  if (sx === -1 && sy === 1) return 'SW';
  return null;
}

type PathCmd =
  | { kind: 'line'; x0: number; y0: number; x1: number; y1: number }
  | { kind: 'quad'; x0: number; y0: number; cx: number; cy: number; x1: number; y1: number }
  | {
      kind: 'cubic';
      x0: number;
      y0: number;
      c1x: number;
      c1y: number;
      c2x: number;
      c2y: number;
      x1: number;
      y1: number;
    };

export function renderStreetcarArterialJunctions(opts: {
  ctx: CanvasRenderingContext2D;
  gameState: GameState;
  visibleTracks: TrackSegment[];
  trackByKey: Map<string, TrackSegment>;
  hasTrackAt: (tx: number, ty: number, mode: string, tier: number) => boolean;
  routeTurnQuadsByTile: Map<string, Set<QuadKey>>;
  scHalfGap: number;
}): Set<string> {
  const { ctx, gameState, visibleTracks, trackByKey, hasTrackAt, routeTurnQuadsByTile, scHalfGap } =
    opts;
  const T = TILE_SIZE;
  const half = T * 0.5;

  const arterialJunctionHandled = new Set<string>();
  const arterial2x2Visited = new Set<string>();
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

    const hasW =
      hasTrackAt(ix - 1, iy, 'streetcar', 0) || hasTrackAt(ix - 1, iy + 1, 'streetcar', 0);
    const hasE =
      hasTrackAt(ix + 2, iy, 'streetcar', 0) || hasTrackAt(ix + 2, iy + 1, 'streetcar', 0);
    const hasN =
      hasTrackAt(ix, iy - 1, 'streetcar', 0) || hasTrackAt(ix + 1, iy - 1, 'streetcar', 0);
    const hasS =
      hasTrackAt(ix, iy + 2, 'streetcar', 0) || hasTrackAt(ix + 1, iy + 2, 'streetcar', 0);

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
      inBounds(ix - 1, iy) && isDividedTwoTileRoadTier(gameState.roadTierArr[idxOf(ix - 1, iy)])
        ? gameState.roadTierArr[idxOf(ix - 1, iy)]
        : inBounds(ix + 2, iy) && isDividedTwoTileRoadTier(gameState.roadTierArr[idxOf(ix + 2, iy)])
        ? gameState.roadTierArr[idxOf(ix + 2, iy)]
        : rTier;
    const rTierV =
      inBounds(ix, iy - 1) && isDividedTwoTileRoadTier(gameState.roadTierArr[idxOf(ix, iy - 1)])
        ? gameState.roadTierArr[idxOf(ix, iy - 1)]
        : inBounds(ix, iy + 2) && isDividedTwoTileRoadTier(gameState.roadTierArr[idxOf(ix, iy + 2)])
        ? gameState.roadTierArr[idxOf(ix, iy + 2)]
        : rTier;

    const shiftH = T * (rTierH === 4 || rTierH === 7 || rTierH === 8 ? 0.34 : 0.25);
    const shiftV = T * (rTierV === 4 || rTierV === 7 || rTierV === 8 ? 0.34 : 0.25);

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
      const nIsArt =
        inBounds(tr.x, topY - 1) &&
        isDividedTwoTileRoadTier(gameState.roadTierArr[idxOf(tr.x, topY - 1)]);
      const sIsArt =
        inBounds(tr.x, botY + 1) &&
        isDividedTwoTileRoadTier(gameState.roadTierArr[idxOf(tr.x, botY + 1)]);
      if (nIsArt || sIsArt) continue;

      const hasN = hasTrackAt(tr.x, topY - 1, 'streetcar', 0);
      const hasS = hasTrackAt(tr.x, botY + 1, 'streetcar', 0);
      const hasW =
        hasTrackAt(tr.x - 1, topY, 'streetcar', 0) || hasTrackAt(tr.x - 1, botY, 'streetcar', 0);
      const hasE =
        hasTrackAt(tr.x + 1, topY, 'streetcar', 0) || hasTrackAt(tr.x + 1, botY, 'streetcar', 0);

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

      const wIsArt =
        inBounds(leftX - 1, tr.y) &&
        isDividedTwoTileRoadTier(gameState.roadTierArr[idxOf(leftX - 1, tr.y)]);
      const eIsArt =
        inBounds(rightX + 1, tr.y) &&
        isDividedTwoTileRoadTier(gameState.roadTierArr[idxOf(rightX + 1, tr.y)]);
      if (wIsArt || eIsArt) continue;

      const hasW = hasTrackAt(leftX - 1, tr.y, 'streetcar', 0);
      const hasE = hasTrackAt(rightX + 1, tr.y, 'streetcar', 0);
      const hasN =
        hasTrackAt(leftX, tr.y - 1, 'streetcar', 0) || hasTrackAt(rightX, tr.y - 1, 'streetcar', 0);
      const hasS =
        hasTrackAt(leftX, tr.y + 1, 'streetcar', 0) || hasTrackAt(rightX, tr.y + 1, 'streetcar', 0);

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
    const shift = T * (junc.rTier === 4 || junc.rTier === 7 || junc.rTier === 8 ? 0.34 : 0.25);

    const routeQuads = new Set<QuadKey>();
    for (const q of routeTurnQuadsByTile.get(`${junc.x},${junc.y}:0`) || []) routeQuads.add(q);
    for (const q of routeTurnQuadsByTile.get(`${junc.twinX},${junc.twinY}:0`) || []) {
      routeQuads.add(q);
    }
    const armCount =
      (junc.hasN ? 1 : 0) + (junc.hasS ? 1 : 0) + (junc.hasW ? 1 : 0) + (junc.hasE ? 1 : 0);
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
      const xSIn = cx - scHalfGap; // Southbound left rail
      const xNOut = cx + scHalfGap; // Northbound right rail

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
      const yWOut = cy - scHalfGap; // Westbound upper rail
      const yEOut = cy + scHalfGap; // Eastbound lower rail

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

  return arterialJunctionHandled;
}
