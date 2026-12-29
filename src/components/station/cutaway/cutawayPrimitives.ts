import { PlatformTier } from '../../../types/game';
import {
  CUTAWAY_GRID,
  CUTAWAY_TIER_META,
  CutawayCamera,
  CutawayFacility,
  CutawayHitRegion,
  CutawayPayload,
  CutawayPlatform,
  CutawayPoint,
  CutawayPortal,
  CutawayRetailSlot,
  CutawayRoadTile,
  CutawayState,
  CutawayValidation,
  CutawayCorridorValidation,
  CutawayWcSlot,
} from './cutawayTypes';
import {
  getAnchorSourceTier,
  getFacilityAt,
  getRoadAt,
  getValidAnchorTiles,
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

export function drawTierTracks(
  ctx: CanvasRenderingContext2D,
  payload: CutawayPayload,
  tier: PlatformTier,
  m: CutawayMetrics,
  waterHeight: number
): void {
  const tracks = (payload.tracks || []).filter((t) => t.tier === tier);
  if (!tracks.length) return;
  const zBase = tierZ(tier, m);

  for (const track of tracks) {
    const color = payload.modeColors[track.mode] || '#22d3ee';
    const path = track.path;
    if (path.length < 2) continue;

    const segs = [];
    for (let i = 0; i < path.length; i++) {
      const [tx, ty] = path[i];
      const prev = path[i - 1];
      const next = path[i + 1];
      const dx = next ? next[0] - tx : tx - prev[0];
      const dy = next ? next[1] - ty : ty - prev[1];
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len;
      const uy = dy / len;
      const sx = i === 0 ? tx + 0.05 : tx + 0.5 - ux * 0.5;
      const sy = i === 0 ? ty + 0.05 : ty + 0.5 - uy * 0.5;
      const ex = i === path.length - 1 ? tx + 0.95 : tx + 0.5 + ux * 0.5;
      const ey = i === path.length - 1 ? ty + 0.95 : ty + 0.5 + uy * 0.5;

      const water = getWaterInfo(payload, tx, ty);
      let zTile = zBase + 0.02;
      if (tier === 0 && water) zTile = zBase + 0.03;
      else if (tier === -1 && water && water.type === 'river') {
        zTile = zBase + waterHeight + 0.09;
      }

      segs.push({ tx, ty, sx, sy, ex, ey, ux, uy, zTile });
    }

    segs.sort((a, b) => tileCenterRy(a.tx, a.ty, m) - tileCenterRy(b.tx, b.ty, m));

    for (const s of segs) {
      const px = -s.uy;
      const py = s.ux;
      for (const side of [-1, 1]) {
        const a = project(s.sx + px * 0.15 * side, s.sy + py * 0.15 * side, s.zTile, m);
        const b = project(s.ex + px * 0.15 * side, s.ey + py * 0.15 * side, s.zTile, m);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.15;
        ctx.stroke();
      }
      for (const side of [-1, 1]) {
        const a = project(s.sx + px * 0.075 * side, s.sy + py * 0.075 * side, s.zTile + 0.005, m);
        const b = project(s.ex + px * 0.075 * side, s.ey + py * 0.075 * side, s.zTile + 0.005, m);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.strokeStyle = 'rgba(226, 232, 240, 0.72)';
        ctx.lineWidth = 1.0;
        ctx.stroke();
      }
    }
  }
}

export function drawPortalsAndRamps(
  ctx: CanvasRenderingContext2D,
  payload: CutawayPayload,
  tier: PlatformTier,
  m: CutawayMetrics,
  waterHeight: number
): void {
  const portals: CutawayPortal[] = (payload.portals || []).filter(
    (p) => p.fromTier === tier || p.toTier === tier
  );
  if (!portals.length) return;

  for (const por of portals) {
    const isUpper = Math.max(por.fromTier, por.toTier) === tier;
    if (!isUpper) continue; // Draw sloping ramp deck once from its upper endpoint

    const modeCol =
      por.mode === 'subway'
        ? payload.modeColors.SUB
        : por.mode === 'streetcar'
          ? payload.modeColors.SC
          : payload.modeColors.LRT;
    const zHigh = tierZ(Math.max(por.fromTier, por.toTier), m) + 0.04;
    const zLow = tierZ(Math.min(por.fromTier, por.toTier), m) + 0.04;
    const hiX = por.fromTier >= por.toTier ? por.x1 : por.x2;
    const hiY = por.fromTier >= por.toTier ? por.y1 : por.y2;
    const loX = por.fromTier >= por.toTier ? por.x2 : por.x1;
    const loY = por.fromTier >= por.toTier ? por.y2 : por.y1;

    const waterHi = Math.max(por.fromTier, por.toTier) === -1 && getWaterInfo(payload, hiX, hiY);
    const zHiEff = waterHi ? zHigh + waterHeight + 0.05 : zHigh;

    const dx = loX - hiX;
    const dy = loY - hiY;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    const px = -uy * 0.36;
    const py = ux * 0.36;

    const p0 = project(hiX + 0.5 + px, hiY + 0.5 + py, zHiEff, m);
    const p1 = project(hiX + 0.5 - px, hiY + 0.5 - py, zHiEff, m);
    const p2 = project(loX + 0.5 - px, loY + 0.5 - py, zLow, m);
    const p3 = project(loX + 0.5 + px, loY + 0.5 + py, zLow, m);

    ctx.save();
    drawPoly(ctx, [p0, p1, p2, p3], 'rgba(30, 41, 59, 0.86)', modeCol, 1.5);

    // Side parapet stripes & dark tunnel mouth frame on the lower tile
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.65)';
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    ctx.lineTo(p3.x, p3.y);
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.stroke();

    const mouthH = 0.24 * m.explode;
    const m0 = project(loX + 0.5 + px, loY + 0.5 + py, zLow, m);
    const m1 = project(loX + 0.5 - px, loY + 0.5 - py, zLow, m);
    const m2 = project(loX + 0.5 - px, loY + 0.5 - py, zLow + mouthH, m);
    const m3 = project(loX + 0.5 + px, loY + 0.5 + py, zLow + mouthH, m);
    drawPoly(ctx, [m0, m1, m2, m3], 'rgba(5, 8, 15, 0.90)', '#94a3b8', 1.2);

    const lbl = project((hiX + loX) * 0.5 + 0.5, (hiY + loY) * 0.5 + 0.5, (zHiEff + zLow) * 0.5 + 0.12 * m.explode, m);
    const tag = por.kind === 'ramp' ? 'RAMP' : 'PORTAL';
    ctx.font = '800 7.5px Inter, sans-serif';
    const tw = ctx.measureText(tag).width + 8;
    ctx.fillStyle = 'rgba(9, 14, 24, 0.86)';
    ctx.strokeStyle = modeCol;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(lbl.x - tw / 2, lbl.y - 6.5, tw, 13, 3.5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#e2e8f0';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(tag, lbl.x, lbl.y + 0.5);
    ctx.restore();
  }
}

export function drawReachableTrackHighlights(
  ctx: CanvasRenderingContext2D,
  state: CutawayState,
  payload: CutawayPayload,
  tier: PlatformTier,
  m: CutawayMetrics,
  waterHeight: number
): void {
  const tracks = (payload.tracks || []).filter((t) => t.tier === tier);
  if (!tracks.length) return;
  const anchors = getValidAnchorTiles(state, tier);
  if (!anchors.length) return;

  const gz = tierZ(tier, m);
  const seen = new Set<string>();
  ctx.save();
  for (const tr of tracks) {
    for (const [tx, ty] of tr.path) {
      const k = ptKey(tx, ty);
      if (seen.has(k)) continue;
      const nearAnchor = anchors.some(([ax, ay]) => Math.abs(ax - tx) + Math.abs(ay - ty) <= 2);
      if (!nearAnchor) continue;
      seen.add(k);
      const z =
        tier === -1 && getWaterInfo(payload, tx, ty)?.type === 'river'
          ? gz + waterHeight + 0.07
          : gz + 0.015;
      const pts = [
        project(tx + 0.12, ty + 0.12, z, m),
        project(tx + 0.88, ty + 0.12, z, m),
        project(tx + 0.88, ty + 0.88, z, m),
        project(tx + 0.12, ty + 0.88, z, m),
      ];
      ctx.setLineDash([3, 3]);
      drawPoly(ctx, pts, 'rgba(52, 211, 153, 0.12)', 'rgba(52, 211, 153, 0.45)', 1.0);
    }
  }
  ctx.restore();
}

export function drawGhostCoreSlice(
  ctx: CanvasRenderingContext2D,
  tier: PlatformTier,
  m: CutawayMetrics,
  alpha: number
): void {
  const gz = tierZ(tier, m);
  const nextZ = tier < 1 ? tierZ(tier + 1, m) : gz + m.zStep * 0.45;
  const x0 = 3.12;
  const y0 = 3.12;
  const x1 = 3.88;
  const y1 = 3.88;

  ctx.save();
  ctx.globalAlpha = Math.max(0.28, alpha);
  const b = [
    project(x0, y0, gz, m),
    project(x1, y0, gz, m),
    project(x1, y1, gz, m),
    project(x0, y1, gz, m),
  ];
  const t = [
    project(x0, y0, nextZ, m),
    project(x1, y0, nextZ, m),
    project(x1, y1, nextZ, m),
    project(x0, y1, nextZ, m),
  ];

  drawPoly(ctx, b, 'rgba(226, 232, 240, 0.06)', 'rgba(226, 232, 240, 0.42)', 1.1);

  if (tier < 1) {
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.34)';
    ctx.lineWidth = 1.0;
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo(b[i].x, b[i].y);
      ctx.lineTo(t[i].x, t[i].y);
      ctx.stroke();
    }
  }
  ctx.restore();
}

export function drawGhostBaysOnTier(
  ctx: CanvasRenderingContext2D,
  state: CutawayState,
  tier: PlatformTier,
  m: CutawayMetrics,
  retailSlots: CutawayRetailSlot[],
  wcSlots: CutawayWcSlot[],
  hitRegions: CutawayHitRegion[]
): void {
  const gz = tierZ(tier, m);
  if (!(state.focusTier === 'all' || Number(state.focusTier) === tier)) return;

  for (const slot of retailSlots.filter((s) => s.tier === tier)) {
    if (state.retailSpaces.some((r) => r.slotKey === slot.slotKey)) continue;
    const isHeadhouse = slot.tier === 0;
    const zDraw = isHeadhouse ? gz + 0.015 : gz + 0.02;
    const x0 = isHeadhouse ? 3.04 : slot.x + 0.14;
    const y0 = isHeadhouse ? 3.04 : slot.y + 0.14;
    const x1 = isHeadhouse ? 3.44 : slot.x + 0.86;
    const y1 = isHeadhouse ? 3.44 : slot.y + 0.86;
    const pts = [
      project(x0, y0, zDraw, m),
      project(x1, y0, zDraw, m),
      project(x1, y1, zDraw, m),
      project(x0, y1, zDraw, m),
    ];

    ctx.save();
    ctx.setLineDash([3, 2.5]);
    drawPoly(
      ctx,
      pts,
      slot.blocked ? 'rgba(127, 29, 29, 0.18)' : 'rgba(217, 119, 6, 0.14)',
      slot.blocked ? 'rgba(239, 68, 68, 0.55)' : 'rgba(251, 191, 36, 0.65)',
      1.15
    );
    ctx.restore();

    const c = project((x0 + x1) * 0.5, (y0 + y1) * 0.5, zDraw, m);
    ctx.save();
    ctx.font = '700 7.5px Inter, sans-serif';
    ctx.fillStyle = slot.blocked ? '#fca5a5' : 'rgba(253, 230, 138, 0.88)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(slot.blocked ? '✕' : slot.isSameLevelTransfer ? 'XFER' : 'SHOP', c.x, c.y);
    ctx.restore();

    if (!slot.blocked) {
      hitRegions.push({ type: 'ghost-retail', slotKey: slot.slotKey, tier: slot.tier, poly: pts });
    }
  }

  const wcSlot = wcSlots.find((s) => s.tier === tier);
  if (wcSlot && !state.washrooms.some((w) => w.tier === tier)) {
    const isSurface = tier === 0;
    const wx0 = isSurface ? 3.56 : wcSlot.x + 0.24;
    const wy0 = isSurface ? 3.56 : wcSlot.y + 0.24;
    const wx1 = isSurface ? 3.96 : wcSlot.x + 0.76;
    const wy1 = isSurface ? 3.96 : wcSlot.y + 0.76;
    const zW = isSurface ? gz + 0.015 : gz + 0.02;
    const pts = [
      project(wx0, wy0, zW, m),
      project(wx1, wy0, zW, m),
      project(wx1, wy1, zW, m),
      project(wx0, wy1, zW, m),
    ];
    ctx.save();
    ctx.setLineDash([2.5, 2.5]);
    drawPoly(ctx, pts, 'rgba(34, 211, 238, 0.14)', 'rgba(103, 232, 249, 0.62)', 1.1);
    ctx.restore();

    const c = project((wx0 + wx1) * 0.5, (wy0 + wy1) * 0.5, zW, m);
    ctx.save();
    ctx.font = '700 7.5px Inter, sans-serif';
    ctx.fillStyle = 'rgba(165, 243, 252, 0.88)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('WC', c.x, c.y);
    ctx.restore();

    hitRegions.push({ type: 'ghost-wc', tier: wcSlot.tier, poly: pts });
  }
}

export function drawTierBadge(
  ctx: CanvasRenderingContext2D,
  state: CutawayState,
  vw: number,
  tier: PlatformTier,
  m: CutawayMetrics,
  alpha: number,
  hitRegions: CutawayHitRegion[]
): void {
  const gz = tierZ(tier, m);
  const corners = [
    project(0, 0, gz, m),
    project(CUTAWAY_GRID, 0, gz, m),
    project(CUTAWAY_GRID, CUTAWAY_GRID, gz, m),
    project(0, CUTAWAY_GRID, gz, m),
  ];
  corners.sort((a, b) => a.x - b.x);
  const anchor = corners[0];
  const bx = Math.max(18, Math.min(vw - 18, anchor.x - 22));
  const by = anchor.y;

  const meta = CUTAWAY_TIER_META[String(tier)];
  const active = isLayerActive(state, tier);

  ctx.save();
  ctx.globalAlpha = Math.max(0.35, alpha);
  const w = 28;
  const h = 18;
  ctx.beginPath();
  ctx.roundRect(bx - w / 2, by - h / 2, w, h, 5);
  ctx.fillStyle = active ? meta.activeBezel : meta.badgeBg;
  ctx.fill();
  ctx.strokeStyle = active ? '#f8fafc' : meta.bezel;
  ctx.lineWidth = active ? 1.4 : 1.1;
  ctx.stroke();

  ctx.font = '700 10px Inter, sans-serif';
  ctx.fillStyle = active ? (tier === -2 || tier === -3 ? '#f8fafc' : '#0b0e14') : meta.badgeFg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(meta.badge, bx, by + 0.5);
  ctx.restore();

  hitRegions.push({
    type: 'badge',
    tier,
    poly: [
      { x: bx - 16, y: by - 11 },
      { x: bx + 16, y: by - 11 },
      { x: bx + 16, y: by + 11 },
      { x: bx - 16, y: by + 11 },
    ],
  });
}

export function drawAnchorHighlights(
  ctx: CanvasRenderingContext2D,
  state: CutawayState,
  m: CutawayMetrics,
  platValidations: Map<string, CutawayValidation>
): void {
  if (!state.selectedId || state.selectedType !== 'platform') return;
  const sel = state.platforms.find((p) => p.id === state.selectedId);
  if (!sel) return;

  const anchors = getValidAnchorTiles(state, sel.tier);
  const srcTier = getAnchorSourceTier(sel.tier);
  const srcZ = tierZ(srcTier, m);
  const dstZ = tierZ(sel.tier, m);

  ctx.save();
  for (const [ax, ay] of anchors) {
    const pts = [
      project(ax + 0.14, ay + 0.14, srcZ + 0.02, m),
      project(ax + 0.86, ay + 0.14, srcZ + 0.02, m),
      project(ax + 0.86, ay + 0.86, srcZ + 0.02, m),
      project(ax + 0.14, ay + 0.86, srcZ + 0.02, m),
    ];
    drawPoly(ctx, pts, 'rgba(52, 211, 153, 0.14)', 'rgba(52, 211, 153, 0.58)', 1.2);
  }

  const val = platValidations.get(sel.id);
  if (val && val.anchorMatches.length > 0) {
    ctx.setLineDash([4, 3]);
    ctx.strokeStyle = val.valid ? 'rgba(52, 211, 153, 0.85)' : 'rgba(250, 204, 21, 0.75)';
    ctx.lineWidth = 1.6;
    for (const match of val.anchorMatches) {
      const p0 = project(match.from.x + 0.5, match.from.y + 0.5, srcZ + 0.04, m);
      const p1 = project(match.to.x + 0.5, match.to.y + 0.5, dstZ + 0.04, m);
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(p0.x, p0.y, 3, 0, Math.PI * 2);
      ctx.arc(p1.x, p1.y, 3, 0, Math.PI * 2);
      ctx.fillStyle = val.valid ? '#34d399' : '#facc15';
      ctx.fill();
    }
  }
  ctx.restore();
}

export function drawNorthArrow(
  ctx: CanvasRenderingContext2D,
  vw: number,
  vh: number,
  m: CutawayMetrics
): void {
  const gz = tierZ(0, m);
  const base = project(3.5, -0.35, gz, m);
  const tip = project(3.5, -0.92, gz, m);
  const left = project(3.32, -0.52, gz, m);
  const right = project(3.68, -0.52, gz, m);
  const lbl = project(3.5, -1.16, gz, m);

  ctx.save();
  ctx.beginPath();
  ctx.ellipse(base.x, base.y, 11, 11 * m.sinP, 0, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();

  drawPoly(ctx, [tip, right, base, left], 'rgba(34, 211, 238, 0.88)', '#e0f2fe', 0.9);

  const lx = Math.max(12, Math.min(vw - 12, lbl.x));
  const ly = Math.max(96, Math.min(vh - 96, lbl.y));
  ctx.font = '800 10.5px Inter, sans-serif';
  ctx.fillStyle = '#e0f2fe';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('N', lx, ly);
  ctx.restore();
}

export function drawInvalidTooltips(
  ctx: CanvasRenderingContext2D,
  state: CutawayState,
  vw: number,
  m: CutawayMetrics,
  platValidations: Map<string, CutawayValidation>,
  corrValidations: Map<string, CutawayCorridorValidation>
): void {
  const drawBadge = (anchor: CutawayPoint, text: string) => {
    ctx.save();
    ctx.font = '600 10.5px Inter, sans-serif';
    const tw = ctx.measureText(text).width;
    const bw = tw + 16;
    const bh = 22;
    const bx = Math.max(10, Math.min(vw - bw - 10, anchor.x - bw / 2));
    const by = Math.max(84, anchor.y - bh - 6);
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, bh, 6);
    ctx.fillStyle = 'rgba(69, 10, 10, 0.94)';
    ctx.fill();
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = '#fecaca';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, bx + bw / 2, by + bh / 2 + 0.5);
    ctx.restore();
  };

  for (const p of state.platforms) {
    const val = platValidations.get(p.id);
    if (!val || val.valid || !val.reason) continue;
    const gz = tierZ(p.tier, m);
    const cx = p.x + (p.orientation === 'H' ? 1.5 : 0.5);
    const cy = p.y + (p.orientation === 'V' ? 1.5 : 0.5);
    drawBadge(project(cx, cy, gz + 0.36 * m.explode, m), val.reason);
  }
  for (const c of state.corridors) {
    const val = corrValidations.get(c.id);
    if (!val || val.valid || !val.reason) continue;
    const gz = tierZ(c.tier, m);
    drawBadge(project(c.x + 0.5, c.y + 0.5, gz + 0.22 * m.explode, m), val.reason);
  }
}
