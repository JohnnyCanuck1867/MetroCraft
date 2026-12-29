'use strict';

// =========================================================================
// 8. ISOMETRIC PROJECTION & GEOMETRY ENGINE
// =========================================================================
const canvas = document.getElementById('viewport');
const ctx = canvas.getContext('2d');
let vw = 0, vh = 0, dpr = 1;

if (ENABLE_FREEHAND_CAMERA_DRAG) {
  canvas.classList.add('freehand-enabled');
}

function resizeCanvas() {
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  vw = window.innerWidth;
  vh = window.innerHeight;
  canvas.width = Math.round(vw * dpr);
  canvas.height = Math.round(vh * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function getMetrics() {
  const isNarrow = vw < 520;
  const explodeShrink = 1 / (1 + Math.max(0, cam.explode - 1.0) * 0.36);
  const rawScale = isNarrow
    ? Math.min(vw * 0.072, vh * 0.068)
    : Math.min(vw * 0.078, vh * 0.080);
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
    cosP: Math.cos(cam.pitch)
  };
}

function tierZ(tier, m) {
  return (tier + 1) * m.zStep;
}

function project(gx, gy, gz, m) {
  const cx = gx - 3.5;
  const cy = gy - 3.5;
  const rx = cx * m.cosY - cy * m.sinY;
  const ry = cx * m.sinY + cy * m.cosY;
  return {
    x: m.centerX + rx * m.tileScale,
    y: m.centerY + ry * m.tileScale * m.sinP - gz * m.tileScale * m.cosP,
    rx,
    ry
  };
}

function screenToTile(sx, sy, tier, m) {
  const gz = tierZ(tier, m);
  const rx = (sx - m.centerX) / m.tileScale;
  const ry = (sy - m.centerY + gz * m.tileScale * m.cosP) / (m.tileScale * m.sinP);
  const cx = rx * m.cosY + ry * m.sinY;
  const cy = -rx * m.sinY + ry * m.cosY;
  const tx = Math.floor(cx + 3.5);
  const ty = Math.floor(cy + 3.5);
  if (inBounds(tx, ty)) return { x: tx, y: ty };
  return null;
}

function tileCenterRy(tx, ty, m) {
  const cx = (tx + 0.5) - 3.5;
  const cy = (ty + 0.5) - 3.5;
  return cx * m.sinY + cy * m.cosY;
}

function pointRy(gx, gy, m) {
  return (gx - 3.5) * m.sinY + (gy - 3.5) * m.cosY;
}

function drawPoly(pts, fill, stroke, lineWidth = 1) {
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

function drawPrismBox(x0, y0, x1, y1, z0, z1, m, colors) {
  const b = [
    project(x0, y0, z0, m),
    project(x1, y0, z0, m),
    project(x1, y1, z0, m),
    project(x0, y1, z0, m)
  ];
  const t = [
    project(x0, y0, z1, m),
    project(x1, y0, z1, m),
    project(x1, y1, z1, m),
    project(x0, y1, z1, m)
  ];

  const edges = [
    { i0: 0, i1: 1, nx: 0, ny: -1 },
    { i0: 1, i1: 2, nx: 1, ny: 0 },
    { i0: 2, i1: 3, nx: 0, ny: 1 },
    { i0: 3, i1: 0, nx: -1, ny: 0 }
  ];

  for (const e of edges) {
    const nyView = e.nx * m.sinY + e.ny * m.cosY;
    if (nyView >= -0.001) {
      const shade = e.nx !== 0 ? colors.sideA : colors.sideB;
      drawPoly([b[e.i0], b[e.i1], t[e.i1], t[e.i0]], shade, colors.edge, colors.edgeWidth || 1);
    }
  }
  drawPoly(t, colors.top, colors.topEdge || colors.edge, colors.topEdgeWidth || 1.2);
  return t;
}

function drawLocalBox(p, u0, v0, u1, v1, z0, z1, m, colors) {
  const x0 = p.orientation === 'H' ? p.x + u0 : p.x + v0;
  const y0 = p.orientation === 'H' ? p.y + v0 : p.y + u0;
  const x1 = p.orientation === 'H' ? p.x + u1 : p.x + v1;
  const y1 = p.orientation === 'H' ? p.y + v1 : p.y + u1;
  return drawPrismBox(x0, y0, x1, y1, z0, z1, m, colors);
}

function localToGrid(p, u, v) {
  return p.orientation === 'H' ? [p.x + u, p.y + v] : [p.x + v, p.y + u];
}

// =========================================================================
// 9. SCENE RENDERING PIPELINE (ON-DEMAND)
// =========================================================================
function getLayerAlpha(tier) {
  if (state.focusTier === 'all') return 1.0;
  return Number(state.focusTier) === tier ? 1.0 : 0.24;
}

function render() {
  const diff = cam.targetYaw - cam.yaw;
  if (Math.abs(diff) > 0.0005) {
    cam.yaw += diff * 0.20;
  } else {
    cam.yaw = cam.targetYaw;
  }

  syncDpadRotation();

  ctx.clearRect(0, 0, vw, vh);
  hitRegions = [];

  const m = getMetrics();
  const waterHeight = m.zStep / 3;

  drawBackdropGuides(m);

  const platValidations = new Map();
  for (const p of state.platforms) {
    platValidations.set(p.id, validatePlatform(p));
  }
  const corrValidations = new Map();
  for (const c of state.corridors) {
    corrValidations.set(c.id, validateCorridor(c));
  }

  const retailSlots = computeRetailBaySlots();
  const wcSlots = computeWcSlots();

  for (const tier of RENDER_TIERS) {
    const alpha = getLayerAlpha(tier);
    ctx.save();
    ctx.globalAlpha = alpha;

    drawTierPlane(tier, m);

    if (tier === -1) {
      drawWaterVolume(m, waterHeight);
    }

    drawTierTracks(tier, m, waterHeight);
    drawReachableTrackHighlights(tier, m, waterHeight);
    drawGhostCoreSlice(tier, m, alpha);
    drawGhostBaysOnTier(tier, m, retailSlots, wcSlots);
    drawTierObjects(tier, m, platValidations, corrValidations);
    drawTierBadge(tier, m, alpha);

    ctx.restore();
  }

  drawAnchorHighlights(m, platValidations);
  drawNorthArrow(m);
  drawInvalidTooltips(m, platValidations, corrValidations);

  if (Math.abs(cam.targetYaw - cam.yaw) > 0.0005) {
    requestAnimationFrame(render);
  }
}

let rafPending = false;
function requestRender() {
  if (!rafPending) {
    rafPending = true;
    requestAnimationFrame(() => {
      rafPending = false;
      render();
    });
  }
}

function drawBackdropGuides(m) {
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

function drawTierPlane(tier, m) {
  const gz = tierZ(tier, m);
  const meta = TIER_META[String(tier)];
  const active = isLayerActive(tier);

  const tiles = [];
  for (let x = 0; x < GRID; x++) {
    for (let y = 0; y < GRID; y++) {
      tiles.push({ x, y, ry: tileCenterRy(x, y, m) });
    }
  }
  tiles.sort((a, b) => a.ry - b.ry);

  for (const { x, y } of tiles) {
    const water = getWaterInfo(x, y);
    if (tier === 0 && water) {
      const cPts = [
        project(x, y, gz, m),
        project(x + 1, y, gz, m),
        project(x + 1, y + 1, gz, m),
        project(x, y + 1, gz, m)
      ];
      ctx.save();
      ctx.setLineDash([3, 3]);
      drawPoly(cPts, null, 'rgba(56, 189, 248, 0.16)', 0.8);
      ctx.restore();
      continue;
    }

    const pts = [
      project(x, y, gz, m),
      project(x + 1, y, gz, m),
      project(x + 1, y + 1, gz, m),
      project(x, y + 1, gz, m)
    ];

    let tileFill = meta.fill;
    let tileGrid = meta.grid;
    if (tier === -1 && water) {
      tileFill = 'rgba(11, 34, 72, 0.42)';
      tileGrid = 'rgba(59, 130, 246, 0.08)';
    }

    drawPoly(pts, tileFill, tileGrid, 0.85);

    if (tier === 0) {
      const road = getRoadAt(x, y);
      const fac = getFacilityAt(x, y);
      if (road) drawSurfaceRoadTile(x, y, gz, road, m);
      if (fac) drawSurfaceFacilityTile(x, y, gz, fac, m);
    }
  }

  if (tier === 0) {
    for (const road of ctxPayload.surface.roads) {
      for (const [rx, ry] of road.tiles) {
        if (getWaterInfo(rx, ry)) drawSurfaceRoadBridgeTile(rx, ry, gz, road, m);
      }
    }
  }

  const bezelPts = [
    project(0, 0, gz, m),
    project(GRID, 0, gz, m),
    project(GRID, GRID, gz, m),
    project(0, GRID, gz, m)
  ];
  ctx.save();
  if (active) {
    ctx.shadowColor = meta.activeBezel;
    ctx.shadowBlur = 9;
  }
  drawPoly(
    bezelPts,
    null,
    active ? meta.activeBezel : meta.bezel,
    active ? 2.4 : 1.25
  );
  ctx.restore();
}

function drawSurfaceRoadTile(x, y, gz, road, m) {
  const pad = 0.06;
  const pts = [
    project(x + pad, y + pad, gz, m),
    project(x + 1 - pad, y + pad, gz, m),
    project(x + 1 - pad, y + 1 - pad, gz, m),
    project(x + pad, y + 1 - pad, gz, m)
  ];
  drawPoly(pts, 'rgba(15, 23, 42, 0.56)', 'rgba(148, 163, 184, 0.14)', 0.7);

  ctx.save();
  ctx.strokeStyle = road.lanes >= 2 ? 'rgba(250, 204, 21, 0.35)' : 'rgba(226, 232, 240, 0.28)';
  ctx.lineWidth = road.lanes >= 2 ? 1.4 : 1.0;
  ctx.setLineDash([4, 4]);
  let p0, p1;
  if (road.dir === 'EW') {
    p0 = project(x + 0.1, y + 0.5, gz, m);
    p1 = project(x + 0.9, y + 0.5, gz, m);
  } else {
    p0 = project(x + 0.5, y + 0.1, gz, m);
    p1 = project(x + 0.5, y + 0.9, gz, m);
  }
  ctx.beginPath();
  ctx.moveTo(p0.x, p0.y);
  ctx.lineTo(p1.x, p1.y);
  ctx.stroke();
  ctx.restore();
}

function drawSurfaceRoadBridgeTile(x, y, gz, road, m) {
  drawPrismBox(x + 0.04, y + 0.04, x + 0.96, y + 0.96, gz - 0.06, gz + 0.02, m, {
    top: 'rgba(30, 41, 59, 0.78)',
    sideA: 'rgba(51, 65, 85, 0.72)',
    sideB: 'rgba(30, 41, 59, 0.72)',
    edge: 'rgba(148, 163, 184, 0.35)',
    edgeWidth: 0.8
  });
  drawSurfaceRoadTile(x, y, gz + 0.025, road, m);
}

function drawSurfaceFacilityTile(x, y, gz, fac, m) {
  const pad = 0.07;
  const isCivic = fac.kind === 'civic';
  const pts = [
    project(x + pad, y + pad, gz, m),
    project(x + 1 - pad, y + pad, gz, m),
    project(x + 1 - pad, y + 1 - pad, gz, m),
    project(x + pad, y + 1 - pad, gz, m)
  ];

  const fill = isCivic ? 'rgba(147, 51, 234, 0.16)' : 'rgba(180, 83, 9, 0.18)';
  const outline = isCivic ? 'rgba(168, 85, 247, 0.86)' : 'rgba(245, 158, 11, 0.38)';
  const hatch = isCivic ? 'rgba(192, 132, 252, 0.28)' : 'rgba(245, 158, 11, 0.22)';
  const textCol = isCivic ? 'rgba(233, 213, 255, 0.88)' : 'rgba(253, 230, 138, 0.72)';

  drawPoly(pts, fill, outline, isCivic ? 1.5 : 1.0);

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

function drawWaterVolume(m, waterHeight) {
  const waterList = ctxPayload.surface.water;
  if (!waterList.length) return;

  const zBase = tierZ(-1, m);
  const zTop = zBase + waterHeight;
  const fTier = state.focusTier === 'all' ? null : Number(state.focusTier);
  const inspectDeepDim = (fTier === -2 || fTier === -3) ? 0.38 : 1.0;

  ctx.save();
  if (fTier === -2 || fTier === -3) ctx.globalAlpha = 1.0;

  const topAlpha = 0.24 * inspectDeepDim;
  const sideTopAlpha = 0.16 * inspectDeepDim;
  const sideBotAlpha = 0.22 * inspectDeepDim;
  const shoreAlpha = 0.26 * inspectDeepDim;

  const waterSet = new Set(waterList.map(w => key(w.x, w.y)));
  const exposedWalls = [];

  for (const w of waterList) {
    const edges = [
      { x0: w.x,     y0: w.y,     x1: w.x + 1, y1: w.y,     nx: 0,  ny: -1, adj: key(w.x, w.y - 1) },
      { x0: w.x + 1, y0: w.y,     x1: w.x + 1, y1: w.y + 1, nx: 1,  ny: 0,  adj: key(w.x + 1, w.y) },
      { x0: w.x + 1, y0: w.y + 1, x1: w.x,     y1: w.y + 1, nx: 0,  ny: 1,  adj: key(w.x, w.y + 1) },
      { x0: w.x,     y0: w.y + 1, x1: w.x,     y1: w.y,     nx: -1, ny: 0,  adj: key(w.x - 1, w.y) }
    ];
    for (const e of edges) {
      if (!waterSet.has(e.adj)) {
        const midCx = (e.x0 + e.x1) * 0.5 - 3.5;
        const midCy = (e.y0 + e.y1) * 0.5 - 3.5;
        const ry = midCx * m.sinY + midCy * m.cosY;
        const nyView = e.nx * m.sinY + e.ny * m.cosY;
        exposedWalls.push({ ...e, ry, nyView });
      }
    }
  }

  const backWalls = exposedWalls.filter(w => w.nyView < 0).sort((a, b) => a.ry - b.ry);
  const frontWalls = exposedWalls.filter(w => w.nyView >= 0).sort((a, b) => a.ry - b.ry);
  const sortedWaterTiles = [...waterList].sort((a, b) => tileCenterRy(a.x, a.y, m) - tileCenterRy(b.x, b.y, m));

  const drawWall = (w) => {
    const p0 = project(w.x0, w.y0, zBase, m);
    const p1 = project(w.x1, w.y1, zBase, m);
    const p2 = project(w.x1, w.y1, zTop, m);
    const p3 = project(w.x0, w.y0, zTop, m);

    const grad = ctx.createLinearGradient(p3.x, p3.y, p0.x, p0.y);
    grad.addColorStop(0, `rgba(56, 178, 248, ${sideTopAlpha})`);
    grad.addColorStop(1, `rgba(12, 62, 138, ${sideBotAlpha})`);
    drawPoly([p0, p1, p2, p3], grad, null);
  };

  backWalls.forEach(drawWall);

  for (const w of sortedWaterTiles) {
    const pts = [
      project(w.x, w.y, zTop, m),
      project(w.x + 1, w.y, zTop, m),
      project(w.x + 1, w.y + 1, zTop, m),
      project(w.x, w.y + 1, zTop, m)
    ];
    drawPoly(pts, `rgba(34, 146, 232, ${topAlpha})`, null);

    const bankEdges = [
      [w.x, w.y, w.x + 1, w.y, key(w.x, w.y - 1), w.y > 0],
      [w.x + 1, w.y, w.x + 1, w.y + 1, key(w.x + 1, w.y), w.x < GRID - 1],
      [w.x + 1, w.y + 1, w.x, w.y + 1, key(w.x, w.y + 1), w.y < GRID - 1],
      [w.x, w.y + 1, w.x, w.y, key(w.x - 1, w.y), w.x > 0]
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

  const minX = Math.min(...waterList.map(w => w.x));
  const maxX = Math.max(...waterList.map(w => w.x)) + 1;
  const minY = Math.min(...waterList.map(w => w.y));
  const maxY = Math.max(...waterList.map(w => w.y)) + 1;

  if (maxX - minX >= 1 && maxY - minY >= 1) {
    ctx.lineCap = 'round';
    const rippleStrips = [
      { xBase: minX + 0.34, y0: 0.35, y1: 1.85, phase: 0.2 },
      { xBase: minX + 0.85, y0: 1.25, y1: 2.80, phase: 1.4 },
      { xBase: minX + 1.38, y0: 0.60, y1: 2.15, phase: 2.6 },
      { xBase: minX + 0.55, y0: 3.15, y1: 4.85, phase: 0.9 },
      { xBase: minX + 1.52, y0: 3.55, y1: 5.20, phase: 3.2 },
      { xBase: minX + 0.95, y0: 5.10, y1: 6.55, phase: 2.1 },
      { xBase: minX + 1.65, y0: 5.30, y1: 6.65, phase: 4.0 }
    ];
    ctx.strokeStyle = `rgba(186, 230, 253, ${0.24 * inspectDeepDim})`;
    ctx.lineWidth = 1.15;
    for (const rs of rippleStrips) {
      if (rs.xBase >= maxX - 0.1 || rs.y1 > maxY - 0.05) continue;
      ctx.beginPath();
      const steps = 8;
      for (let s = 0; s <= steps; s++) {
        const yy = rs.y0 + ((rs.y1 - rs.y0) * s) / steps;
        const xx = rs.xBase + Math.sin(yy * 2.2 + rs.phase) * 0.05;
        const pt = project(xx, yy, zTop + 0.008, m);
        if (s === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      }
      ctx.stroke();
    }

    ctx.strokeStyle = `rgba(224, 242, 254, ${0.22 * inspectDeepDim})`;
    ctx.lineWidth = 1.0;
    for (const ryPos of [0.7, 2.3, 4.1, 5.8]) {
      const pA = project(minX + 0.06, ryPos, zTop + 0.006, m);
      const pB = project(minX + 0.06, ryPos + 0.35, zTop + 0.006, m);
      ctx.beginPath();
      ctx.moveTo(pA.x, pA.y);
      ctx.lineTo(pB.x, pB.y);
      ctx.stroke();
    }
  }

  frontWalls.forEach(drawWall);
  ctx.restore();
}

function drawTierTracks(tier, m, waterHeight) {
  const tracks = (ctxPayload.tracks || []).filter(t => t.tier === tier);
  if (!tracks.length) return;
  const zBase = tierZ(tier, m);

  for (const track of tracks) {
    const color = MODE_COLORS[track.mode] || '#22d3ee';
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
      const ux = dx / len, uy = dy / len;
      const sx = i === 0 ? tx + 0.05 : tx + 0.5 - ux * 0.5;
      const sy = i === 0 ? ty + 0.05 : ty + 0.5 - uy * 0.5;
      const ex = i === path.length - 1 ? tx + 0.95 : tx + 0.5 + ux * 0.5;
      const ey = i === path.length - 1 ? ty + 0.95 : ty + 0.5 + uy * 0.5;

      const water = getWaterInfo(tx, ty);
      let zTile = zBase + 0.02;
      if (tier === 0 && water) zTile = zBase + 0.03;
      else if (tier === -1 && water && water.type === 'river') zTile = zBase + waterHeight + 0.09;

      segs.push({ tx, ty, sx, sy, ex, ey, ux, uy, zTile });
    }

    segs.sort((a, b) => tileCenterRy(a.tx, a.ty, m) - tileCenterRy(b.tx, b.ty, m));

    for (const s of segs) {
      const px = -s.uy;
      const py = s.ux;
      const trimOff = 0.15;
      for (const side of [-1, 1]) {
        const a = project(s.sx + px * trimOff * side, s.sy + py * trimOff * side, s.zTile, m);
        const b = project(s.ex + px * trimOff * side, s.ey + py * trimOff * side, s.zTile, m);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.15;
        ctx.stroke();
      }
      const railOff = 0.075;
      for (const side of [-1, 1]) {
        const a = project(s.sx + px * railOff * side, s.sy + py * railOff * side, s.zTile + 0.005, m);
        const b = project(s.ex + px * railOff * side, s.ey + py * railOff * side, s.zTile + 0.005, m);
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

function drawReachableTrackHighlights(tier, m, waterHeight) {
  const tracks = (ctxPayload.tracks || []).filter(t => t.tier === tier);
  if (!tracks.length) return;
  const anchors = getValidAnchorTiles(tier);
  if (!anchors.length) return;

  const gz = tierZ(tier, m);
  const seen = new Set();
  ctx.save();
  for (const tr of tracks) {
    for (const [tx, ty] of tr.path) {
      const k = key(tx, ty);
      if (seen.has(k)) continue;
      // Highlight track tiles within 2 tiles of a valid vertical anchor on this tier
      const nearAnchor = anchors.some(([ax, ay]) => Math.abs(ax - tx) + Math.abs(ay - ty) <= 2);
      if (!nearAnchor) continue;
      seen.add(k);
      const z = (tier === -1 && getWaterInfo(tx, ty)?.type === 'river') ? gz + waterHeight + 0.07 : gz + 0.015;
      const pts = [
        project(tx + 0.12, ty + 0.12, z, m),
        project(tx + 0.88, ty + 0.12, z, m),
        project(tx + 0.88, ty + 0.88, z, m),
        project(tx + 0.12, ty + 0.88, z, m)
      ];
      ctx.setLineDash([3, 3]);
      drawPoly(pts, 'rgba(52, 211, 153, 0.12)', 'rgba(52, 211, 153, 0.45)', 1.0);
    }
  }
  ctx.restore();
}

function drawGhostCoreSlice(tier, m, alpha) {
  const gz = tierZ(tier, m);
  const nextZ = tier < 1 ? tierZ(tier + 1, m) : gz + m.zStep * 0.45;
  const x0 = 3.12, y0 = 3.12, x1 = 3.88, y1 = 3.88;

  ctx.save();
  ctx.globalAlpha = Math.max(0.28, alpha);
  const b = [
    project(x0, y0, gz, m),
    project(x1, y0, gz, m),
    project(x1, y1, gz, m),
    project(x0, y1, gz, m)
  ];
  const t = [
    project(x0, y0, nextZ, m),
    project(x1, y0, nextZ, m),
    project(x1, y1, nextZ, m),
    project(x0, y1, nextZ, m)
  ];

  drawPoly(b, 'rgba(226, 232, 240, 0.06)', 'rgba(226, 232, 240, 0.42)', 1.1);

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
    ctx.setLineDash([]);
  }
  ctx.restore();
}

function drawGhostBaysOnTier(tier, m, retailSlots, wcSlots) {
  const gz = tierZ(tier, m);
  const showDetailed = state.focusTier === 'all' || Number(state.focusTier) === tier;
  if (!showDetailed) return;

  // Unoccupied Retail Ghost Bays
  const tierRetail = retailSlots.filter(s => s.tier === tier);
  for (const slot of tierRetail) {
    const occupied = state.retailSpaces.some(r => r.slotKey === slot.slotKey);
    if (occupied) continue;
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
      project(x0, y1, zDraw, m)
    ];

    ctx.save();
    ctx.setLineDash([3, 2.5]);
    drawPoly(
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
    ctx.fillText(slot.blocked ? '✕' : (slot.isSameLevelTransfer ? 'XFER' : 'SHOP'), c.x, c.y);
    ctx.restore();

    if (!slot.blocked) {
      hitRegions.push({ type: 'ghost-retail', slotKey: slot.slotKey, tier: slot.tier, poly: pts });
    }
  }

  // Unoccupied WC Ghost Badge on platform tiers (Surface 0 ghost sits neatly beside headhouse)
  const wcSlot = wcSlots.find(s => s.tier === tier);
  if (wcSlot && !state.washrooms.some(w => w.tier === tier)) {
    const isSurface = tier === 0;
    const wx0 = isSurface ? 3.56 : wcSlot.x + 0.24;
    const wy0 = isSurface ? 3.56 : wcSlot.y + 0.24;
    const wx1 = isSurface ? 3.96 : wcSlot.x + 0.76;
    const wy1 = isSurface ? 3.96 : wcSlot.y + 0.76;
    const zW = isSurface ? gz + 0.015 : gz + 0.22 * m.explode;
    const pts = [
      project(wx0, wy0, zW, m),
      project(wx1, wy0, zW, m),
      project(wx1, wy1, zW, m),
      project(wx0, wy1, zW, m)
    ];
    ctx.save();
    ctx.setLineDash([2.5, 2.5]);
    drawPoly(pts, 'rgba(34, 211, 238, 0.14)', 'rgba(103, 232, 249, 0.62)', 1.1);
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

