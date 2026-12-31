import { PlatformTier } from '../../../types/game';
import {
  CUTAWAY_GRID,
  CUTAWAY_TIER_META,
  CutawayCorridorValidation,
  CutawayHitRegion,
  CutawayPayload,
  CutawayPoint,
  CutawayPortal,
  CutawayRetailSlot,
  CutawayState,
  CutawayValidation,
  CutawayWcSlot,
} from './cutawayTypes';
import {
  getAnchorSourceTier,
  getValidAnchorTiles,
  getWaterInfo,
  ptKey,
} from './cutawayRules';
import {
  CutawayMetrics,
  drawPoly,
  isLayerActive,
  project,
  tierZ,
  tileCenterRy,
} from './cutawayPrimitives';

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
