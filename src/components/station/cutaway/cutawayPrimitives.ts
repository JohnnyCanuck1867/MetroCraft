import { PlatformTier } from '../../../types/game';
import {
  CUTAWAY_GRID,
  CUTAWAY_TIER_META,
  CutawayCamera,
  CutawayFacility,
  CutawayPayload,
  CutawayPlatform,
  CutawayPoint,
  CutawayRoadTile,
  CutawayState,
} from './cutawayTypes';
import {
  getFacilityAt,
  getRoadAt,
  getWaterInfo,
  inCutawayBounds,
  ptKey,
} from './cutawayRules';

export interface CutawayMetrics {
  tileScale: number;
  zStep: number;
  explode: number;
  centerX: number;
  centerY: number;
  cosY: number;
  sinY: number;
  sinP: number;
  cosP: number;
}

export interface BoxColors {
  top: string;
  sideA: string;
  sideB: string;
  edge: string;
  topEdge?: string;
  edgeWidth?: number;
  topEdgeWidth?: number;
}

export function getCutawayMetrics(vw: number, vh: number, cam: CutawayCamera): CutawayMetrics {
  const isNarrow = vw < 520;
  const explodeShrink = 1 / (1 + Math.max(0, cam.explode - 1.0) * 0.36);
  const rawScale = isNarrow
    ? Math.min(vw * 0.072, vh * 0.068)
    : Math.min(vw * 0.078, vh * 0.08);
  const baseScale = rawScale * explodeShrink;
  const tileScale = Math.max(20, baseScale * cam.zoom);
  const zStep = 1.08 * cam.explode;
  return {
    tileScale,
    zStep,
    explode: cam.explode,
    centerX: vw * 0.5,
    centerY: isNarrow ? vh * 0.47 : vh * 0.505,
    cosY: Math.cos(cam.yaw),
    sinY: Math.sin(cam.yaw),
    sinP: Math.sin(cam.pitch),
    cosP: Math.cos(cam.pitch),
  };
}

export function tierZ(tier: number, m: CutawayMetrics): number {
  return (tier + 1) * m.zStep;
}

export function project(gx: number, gy: number, gz: number, m: CutawayMetrics) {
  const cx = gx - 3.5;
  const cy = gy - 3.5;
  const rx = cx * m.cosY - cy * m.sinY;
  const ry = cx * m.sinY + cy * m.cosY;
  return {
    x: m.centerX + rx * m.tileScale,
    y: m.centerY + ry * m.tileScale * m.sinP - gz * m.tileScale * m.cosP,
    rx,
    ry,
  };
}

export function screenToTile(
  sx: number,
  sy: number,
  tier: number,
  m: CutawayMetrics
): { x: number; y: number } | null {
  const gz = tierZ(tier, m);
  const rx = (sx - m.centerX) / m.tileScale;
  const ry = (sy - m.centerY + gz * m.tileScale * m.cosP) / (m.tileScale * m.sinP);
  const cx = rx * m.cosY + ry * m.sinY;
  const cy = -rx * m.sinY + ry * m.cosY;
  const tx = Math.floor(cx + 3.5);
  const ty = Math.floor(cy + 3.5);
  if (inCutawayBounds(tx, ty)) return { x: tx, y: ty };
  return null;
}

export function tileCenterRy(tx: number, ty: number, m: CutawayMetrics): number {
  const cx = tx + 0.5 - 3.5;
  const cy = ty + 0.5 - 3.5;
  return cx * m.sinY + cy * m.cosY;
}

export function pointRy(gx: number, gy: number, m: CutawayMetrics): number {
  return (gx - 3.5) * m.sinY + (gy - 3.5) * m.cosY;
}

export function drawPoly(
  ctx: CanvasRenderingContext2D,
  pts: CutawayPoint[],
  fill: string | CanvasGradient | null,
  stroke: string | null,
  lineWidth = 1
): void {
  if (pts.length < 3) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

export function drawPrismBox(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  z0: number,
  z1: number,
  m: CutawayMetrics,
  colors: BoxColors
): CutawayPoint[] {
  const b = [
    project(x0, y0, z0, m),
    project(x1, y0, z0, m),
    project(x1, y1, z0, m),
    project(x0, y1, z0, m),
  ];
  const t = [
    project(x0, y0, z1, m),
    project(x1, y0, z1, m),
    project(x1, y1, z1, m),
    project(x0, y1, z1, m),
  ];

  const edges = [
    { i0: 0, i1: 1, nx: 0, ny: -1 },
    { i0: 1, i1: 2, nx: 1, ny: 0 },
    { i0: 2, i1: 3, nx: 0, ny: 1 },
    { i0: 3, i1: 0, nx: -1, ny: 0 },
  ];

  for (const e of edges) {
    const nyView = e.nx * m.sinY + e.ny * m.cosY;
    if (nyView >= -0.001) {
      const shade = e.nx !== 0 ? colors.sideA : colors.sideB;
      drawPoly(ctx, [b[e.i0], b[e.i1], t[e.i1], t[e.i0]], shade, colors.edge, colors.edgeWidth || 1);
    }
  }
  drawPoly(
    ctx,
    t,
    colors.top,
    colors.topEdge || colors.edge,
    colors.topEdgeWidth || 1.2
  );
  return t;
}

export function localToGrid(p: CutawayPlatform, u: number, v: number): [number, number] {
  return p.orientation === 'H' ? [p.x + u, p.y + v] : [p.x + v, p.y + u];
}

export function drawLocalBox(
  ctx: CanvasRenderingContext2D,
  p: CutawayPlatform,
  u0: number,
  v0: number,
  u1: number,
  v1: number,
  z0: number,
  z1: number,
  m: CutawayMetrics,
  colors: BoxColors
): CutawayPoint[] {
  const x0 = p.orientation === 'H' ? p.x + u0 : p.x + v0;
  const y0 = p.orientation === 'H' ? p.y + v0 : p.y + u0;
  const x1 = p.orientation === 'H' ? p.x + u1 : p.x + v1;
  const y1 = p.orientation === 'H' ? p.y + v1 : p.y + u1;
  return drawPrismBox(ctx, x0, y0, x1, y1, z0, z1, m, colors);
}

export function isLayerActive(state: CutawayState, tier: PlatformTier): boolean {
  if (state.focusTier !== 'all') return Number(state.focusTier) === tier;
  if (!state.selectedId) return false;
  if (state.selectedType === 'platform') {
    return state.platforms.some((p) => p.id === state.selectedId && p.tier === tier);
  }
  if (state.selectedType === 'shaft') {
    return state.shafts.some((s) => s.id === state.selectedId && s.tier === tier);
  }
  if (state.selectedType === 'corridor') {
    return state.corridors.some((c) => c.id === state.selectedId && c.tier === tier);
  }
  if (state.selectedType === 'washroom') {
    return state.washrooms.some((w) => w.id === state.selectedId && w.tier === tier);
  }
  if (state.selectedType === 'retail') {
    return state.retailSpaces.some((r) => r.id === state.selectedId && r.tier === tier);
  }
  return false;
}

export function drawBackdropGuides(ctx: CanvasRenderingContext2D, m: CutawayMetrics): void {
  ctx.save();
  const p = project(3.5, 3.5, tierZ(-3, m) - 0.35, m);
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.05)';
  ctx.lineWidth = 1;
  for (const rMul of [4.6, 6.2]) {
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, m.tileScale * rMul, m.tileScale * rMul * m.sinP, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawSurfaceRoadTile(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  gz: number,
  road: CutawayRoadTile,
  payload: CutawayPayload,
  m: CutawayMetrics
): void {
  const hasN = Boolean(getRoadAt(payload, x, y - 1));
  const hasS = Boolean(getRoadAt(payload, x, y + 1));
  const hasW = Boolean(getRoadAt(payload, x - 1, y));
  const hasE = Boolean(getRoadAt(payload, x + 1, y));

  const x0 = hasW ? x : x + 0.06;
  const x1 = hasE ? x + 1 : x + 0.94;
  const y0 = hasN ? y : y + 0.06;
  const y1 = hasS ? y + 1 : y + 0.94;

  const pts = [
    project(x0, y0, gz, m),
    project(x1, y0, gz, m),
    project(x1, y1, gz, m),
    project(x0, y1, gz, m),
  ];
  drawPoly(ctx, pts, 'rgba(20, 29, 46, 0.78)', null, 0);

  // Subtle curb edges only where road borders non-road land
  ctx.save();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.24)';
  ctx.lineWidth = 0.85;
  const edge = (a: { x: number; y: number }, b: { x: number; y: number }) => {
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  };
  if (!hasN) edge(pts[0], pts[1]);
  if (!hasE) edge(pts[1], pts[2]);
  if (!hasS) edge(pts[2], pts[3]);
  if (!hasW) edge(pts[3], pts[0]);
  ctx.restore();

  const isIntersection = (hasE || hasW) && (hasN || hasS);
  const isArterial = road.roadTier >= 3 || road.lanes >= 2;
  const isMajorArterial = road.roadTier >= 3;

  const drawLine = (
    ax: number,
    ay: number,
    bx: number,
    by: number,
    stroke: string,
    width: number,
    dash: number[] = []
  ) => {
    const p0 = project(ax, ay, gz, m);
    const p1 = project(bx, by, gz, m);
    ctx.save();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.setLineDash(dash);
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    ctx.lineTo(p1.x, p1.y);
    ctx.stroke();
    ctx.restore();
  };

  if (isIntersection) {
    // Clean white crosswalk edge ticks mirroring the main map
    const tickCol = 'rgba(226, 232, 240, 0.22)';
    if (hasE) drawLine(x + 0.94, y + 0.16, x + 0.94, y + 0.84, tickCol, 1.0, [2, 2.5]);
    if (hasW) drawLine(x + 0.06, y + 0.16, x + 0.06, y + 0.84, tickCol, 1.0, [2, 2.5]);
    if (hasN) drawLine(x + 0.16, y + 0.06, x + 0.84, y + 0.06, tickCol, 1.0, [2, 2.5]);
    if (hasS) drawLine(x + 0.16, y + 0.94, x + 0.84, y + 0.94, tickCol, 1.0, [2, 2.5]);
    return;
  }

  const centreCol = isArterial ? 'rgba(250, 204, 21, 0.62)' : 'rgba(226, 232, 240, 0.34)';
  const centreW = isArterial ? 1.35 : 0.95;
  const centreDash = isArterial ? [] : [4, 4];

  if (road.dir === 'EW') {
    const startX = hasW ? x : x + 0.08;
    const endX = hasE ? x + 1 : x + 0.92;
    drawLine(startX, y + 0.5, endX, y + 0.5, centreCol, centreW, centreDash);
    if (isMajorArterial) {
      drawLine(startX, y + 0.27, endX, y + 0.27, 'rgba(226, 232, 240, 0.26)', 0.8, [3.5, 4]);
      drawLine(startX, y + 0.73, endX, y + 0.73, 'rgba(226, 232, 240, 0.26)', 0.8, [3.5, 4]);
    }
  } else {
    const startY = hasN ? y : y + 0.08;
    const endY = hasS ? y + 1 : y + 0.92;
    drawLine(x + 0.5, startY, x + 0.5, endY, centreCol, centreW, centreDash);
    if (isMajorArterial) {
      drawLine(x + 0.27, startY, x + 0.27, endY, 'rgba(226, 232, 240, 0.26)', 0.8, [3.5, 4]);
      drawLine(x + 0.73, startY, x + 0.73, endY, 'rgba(226, 232, 240, 0.26)', 0.8, [3.5, 4]);
    }
  }
}

function drawSurfaceRoadBridgeTile(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  gz: number,
  road: CutawayRoadTile,
  payload: CutawayPayload,
  m: CutawayMetrics
): void {
  drawPrismBox(ctx, x + 0.04, y + 0.04, x + 0.96, y + 0.96, gz - 0.06, gz + 0.02, m, {
    top: 'rgba(30, 41, 59, 0.78)',
    sideA: 'rgba(51, 65, 85, 0.72)',
    sideB: 'rgba(30, 41, 59, 0.72)',
    edge: 'rgba(148, 163, 184, 0.35)',
    edgeWidth: 0.8,
  });
  drawSurfaceRoadTile(ctx, x, y, gz + 0.025, road, payload, m);
}

function drawSurfaceFacilityTile(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  gz: number,
  fac: CutawayFacility,
  m: CutawayMetrics
): void {
  const pad = 0.07;
  const isCivic = fac.kind === 'civic';
  const pts = [
    project(x + pad, y + pad, gz, m),
    project(x + 1 - pad, y + pad, gz, m),
    project(x + 1 - pad, y + 1 - pad, gz, m),
    project(x + pad, y + 1 - pad, gz, m),
  ];
  const fill = isCivic ? 'rgba(147, 51, 234, 0.16)' : 'rgba(180, 83, 9, 0.18)';
  const outline = isCivic ? 'rgba(168, 85, 247, 0.86)' : 'rgba(245, 158, 11, 0.38)';
  const hatch = isCivic ? 'rgba(192, 132, 252, 0.28)' : 'rgba(245, 158, 11, 0.22)';
  const textCol = isCivic ? 'rgba(233, 213, 255, 0.88)' : 'rgba(253, 230, 138, 0.72)';

  drawPoly(ctx, pts, fill, outline, isCivic ? 1.5 : 1.0);
  const h0 = project(x + 0.15, y + 0.85, gz, m);
  const h1 = project(x + 0.85, y + 0.15, gz, m);
  ctx.beginPath();
  ctx.moveTo(h0.x, h0.y);
  ctx.lineTo(h1.x, h1.y);
  ctx.strokeStyle = hatch;
  ctx.lineWidth = 1;
  ctx.stroke();

  if (fac.tiles[0][0] === x && fac.tiles[0][1] === y) {
    const c = project(x + 0.85, y + 0.85, gz, m);
    ctx.save();
    ctx.font = '700 9px Inter, sans-serif';
    ctx.fillStyle = textCol;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(fac.label || fac.kind.toUpperCase(), c.x, c.y);
    ctx.restore();
  }
}

export function drawTierPlane(
  ctx: CanvasRenderingContext2D,
  state: CutawayState,
  payload: CutawayPayload,
  tier: PlatformTier,
  m: CutawayMetrics
): void {
  const gz = tierZ(tier, m);
  const meta = CUTAWAY_TIER_META[String(tier)];
  const active = isLayerActive(state, tier);

  const tiles: { x: number; y: number; ry: number }[] = [];
  for (let x = 0; x < CUTAWAY_GRID; x++) {
    for (let y = 0; y < CUTAWAY_GRID; y++) {
      tiles.push({ x, y, ry: tileCenterRy(x, y, m) });
    }
  }
  tiles.sort((a, b) => a.ry - b.ry);

  for (const { x, y } of tiles) {
    const water = getWaterInfo(payload, x, y);
    if (tier === 0 && water) {
      const cPts = [
        project(x, y, gz, m),
        project(x + 1, y, gz, m),
        project(x + 1, y + 1, gz, m),
        project(x, y + 1, gz, m),
      ];
      ctx.save();
      ctx.setLineDash([3, 3]);
      drawPoly(ctx, cPts, null, 'rgba(56, 189, 248, 0.16)', 0.8);
      ctx.restore();
      continue;
    }

    const pts = [
      project(x, y, gz, m),
      project(x + 1, y, gz, m),
      project(x + 1, y + 1, gz, m),
      project(x, y + 1, gz, m),
    ];

    let tileFill = meta.fill;
    let tileGrid = meta.grid;
    if (tier === -1 && water) {
      tileFill = 'rgba(11, 34, 72, 0.42)';
      tileGrid = 'rgba(59, 130, 246, 0.08)';
    }

    drawPoly(ctx, pts, tileFill, tileGrid, 0.85);

    if (tier === 0) {
      const road = getRoadAt(payload, x, y);
      const fac = getFacilityAt(payload, x, y);
      if (road) drawSurfaceRoadTile(ctx, x, y, gz, road, payload, m);
      if (fac) drawSurfaceFacilityTile(ctx, x, y, gz, fac, m);
    }
  }

  if (tier === 0) {
    for (const road of payload.surface.roads) {
      if (road.isBridge) drawSurfaceRoadBridgeTile(ctx, road.x, road.y, gz, road, payload, m);
    }
  }

  const bezelPts = [
    project(0, 0, gz, m),
    project(CUTAWAY_GRID, 0, gz, m),
    project(CUTAWAY_GRID, CUTAWAY_GRID, gz, m),
    project(0, CUTAWAY_GRID, gz, m),
  ];
  ctx.save();
  if (active) {
    ctx.shadowColor = meta.activeBezel;
    ctx.shadowBlur = 9;
  }
  drawPoly(ctx, bezelPts, null, active ? meta.activeBezel : meta.bezel, active ? 2.4 : 1.25);
  ctx.restore();
}

export function drawWaterVolume(
  ctx: CanvasRenderingContext2D,
  state: CutawayState,
  payload: CutawayPayload,
  m: CutawayMetrics,
  waterHeight: number
): void {
  const waterList = payload.surface.water;
  if (!waterList.length) return;

  const zBase = tierZ(-1, m);
  const zTop = zBase + waterHeight;
  const fTier = state.focusTier === 'all' ? null : Number(state.focusTier);
  const inspectDeepDim = fTier === -2 || fTier === -3 ? 0.38 : 1.0;

  ctx.save();
  if (fTier === -2 || fTier === -3) ctx.globalAlpha = 1.0;

  const topAlpha = 0.24 * inspectDeepDim;
  const sideTopAlpha = 0.16 * inspectDeepDim;
  const sideBotAlpha = 0.22 * inspectDeepDim;
  const shoreAlpha = 0.26 * inspectDeepDim;

  const waterSet = new Set(waterList.map((w) => ptKey(w.x, w.y)));
  const exposedWalls: {
    x0: number;
    y0: number;
    x1: number;
    y1: number;
    ry: number;
    nyView: number;
  }[] = [];

  for (const w of waterList) {
    const edges = [
      { x0: w.x, y0: w.y, x1: w.x + 1, y1: w.y, nx: 0, ny: -1, adj: ptKey(w.x, w.y - 1) },
      { x0: w.x + 1, y0: w.y, x1: w.x + 1, y1: w.y + 1, nx: 1, ny: 0, adj: ptKey(w.x + 1, w.y) },
      { x0: w.x + 1, y0: w.y + 1, x1: w.x, y1: w.y + 1, nx: 0, ny: 1, adj: ptKey(w.x, w.y + 1) },
      { x0: w.x, y0: w.y + 1, x1: w.x, y1: w.y, nx: -1, ny: 0, adj: ptKey(w.x - 1, w.y) },
    ];
    for (const e of edges) {
      if (!waterSet.has(e.adj)) {
        const midCx = (e.x0 + e.x1) * 0.5 - 3.5;
        const midCy = (e.y0 + e.y1) * 0.5 - 3.5;
        exposedWalls.push({
          ...e,
          ry: midCx * m.sinY + midCy * m.cosY,
          nyView: e.nx * m.sinY + e.ny * m.cosY,
        });
      }
    }
  }

  const backWalls = exposedWalls.filter((w) => w.nyView < 0).sort((a, b) => a.ry - b.ry);
  const frontWalls = exposedWalls.filter((w) => w.nyView >= 0).sort((a, b) => a.ry - b.ry);
  const sortedWaterTiles = [...waterList].sort(
    (a, b) => tileCenterRy(a.x, a.y, m) - tileCenterRy(b.x, b.y, m)
  );

  const drawWall = (w: (typeof exposedWalls)[number]) => {
    const p0 = project(w.x0, w.y0, zBase, m);
    const p1 = project(w.x1, w.y1, zBase, m);
    const p2 = project(w.x1, w.y1, zTop, m);
    const p3 = project(w.x0, w.y0, zTop, m);
    const grad = ctx.createLinearGradient(p3.x, p3.y, p0.x, p0.y);
    grad.addColorStop(0, `rgba(56, 178, 248, ${sideTopAlpha})`);
    grad.addColorStop(1, `rgba(12, 62, 138, ${sideBotAlpha})`);
    drawPoly(ctx, [p0, p1, p2, p3], grad, null);
  };

  backWalls.forEach(drawWall);

  for (const w of sortedWaterTiles) {
    const pts = [
      project(w.x, w.y, zTop, m),
      project(w.x + 1, w.y, zTop, m),
      project(w.x + 1, w.y + 1, zTop, m),
      project(w.x, w.y + 1, zTop, m),
    ];
    drawPoly(ctx, pts, `rgba(34, 146, 232, ${topAlpha})`, null);

    const bankEdges: [number, number, number, number, string, boolean][] = [
      [w.x, w.y, w.x + 1, w.y, ptKey(w.x, w.y - 1), w.y > 0],
      [w.x + 1, w.y, w.x + 1, w.y + 1, ptKey(w.x + 1, w.y), w.x < CUTAWAY_GRID - 1],
      [w.x + 1, w.y + 1, w.x, w.y + 1, ptKey(w.x, w.y + 1), w.y < CUTAWAY_GRID - 1],
      [w.x, w.y + 1, w.x, w.y, ptKey(w.x - 1, w.y), w.x > 0],
    ];
    ctx.strokeStyle = `rgba(186, 230, 253, ${shoreAlpha})`;
    ctx.lineWidth = 1.0;
    for (const [x0, y0, x1, y1, adj, isInnerBank] of bankEdges) {
      if (isInnerBank && !waterSet.has(adj)) {
        const a = project(x0, y0, zTop, m);
        const b = project(x1, y1, zTop, m);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
    }
  }

  frontWalls.forEach(drawWall);
  ctx.restore();
}
