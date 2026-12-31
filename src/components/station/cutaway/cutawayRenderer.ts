import { PlatformTier } from '../../../types/game';
import {
  CUTAWAY_RENDER_TIERS,
  CutawayCamera,
  CutawayCorridor,
  CutawayCorridorValidation,
  CutawayHitRegion,
  CutawayPayload,
  CutawayPlatform,
  CutawayRetail,
  CutawayShaft,
  CutawayState,
  CutawayTerminal,
  CutawayValidation,
  CutawayWashroom,
} from './cutawayTypes';
import {
  getPlatformTilesLocal,
  getPlatformsOn,
  getRoadAt,
  getWaterInfo,
  validateCorridor,
  validatePlatform,
} from './cutawayRules';
import { computeRetailBaySlots, computeWcSlots } from './cutawayAmenities';
import {
  CutawayMetrics,
  drawBackdropGuides,
  drawLocalBox,
  drawPoly,
  drawPrismBox,
  drawTierPlane,
  drawWaterVolume,
  getCutawayMetrics,
  localToGrid,
  pointRy,
  project,
  tierZ,
  tileCenterRy,
} from './cutawayPrimitives';
import {
  drawAnchorHighlights,
  drawGhostBaysOnTier,
  drawGhostCoreSlice,
  drawInvalidTooltips,
  drawNorthArrow,
  drawPortalsAndRamps,
  drawReachableTrackHighlights,
  drawTierBadge,
  drawTierTracks,
} from './cutawayTierOverlays';
import { drawAdjoiningTerminal, drawHeadhouse } from './cutawaySurfaceObjects';

export function renderCutawayScene(
  ctx: CanvasRenderingContext2D,
  vw: number,
  vh: number,
  state: CutawayState,
  payload: CutawayPayload,
  cam: CutawayCamera
): CutawayHitRegion[] {
  ctx.clearRect(0, 0, vw, vh);
  const hitRegions: CutawayHitRegion[] = [];
  const m = getCutawayMetrics(vw, vh, cam);
  const waterHeight = m.zStep / 3;

  drawBackdropGuides(ctx, m);

  const platValidations = new Map<string, CutawayValidation>();
  for (const p of state.platforms) {
    platValidations.set(p.id, validatePlatform(state, payload, p));
  }
  const corrValidations = new Map<string, CutawayCorridorValidation>();
  for (const c of state.corridors) {
    corrValidations.set(c.id, validateCorridor(state, payload, c));
  }

  const retailSlots = computeRetailBaySlots(state, payload);
  const wcSlots = computeWcSlots(state, payload);

  for (const tier of CUTAWAY_RENDER_TIERS) {
    const alpha =
      state.focusTier === 'all' ? 1.0 : Number(state.focusTier) === tier ? 1.0 : 0.24;
    ctx.save();
    ctx.globalAlpha = alpha;

    drawTierPlane(ctx, state, payload, tier, m);
    if (tier === -1) {
      drawWaterVolume(ctx, state, payload, m, waterHeight);
    }

    drawTierTracks(ctx, payload, tier, m, waterHeight);
    drawPortalsAndRamps(ctx, payload, tier, m, waterHeight);
    drawReachableTrackHighlights(ctx, state, payload, tier, m, waterHeight);
    drawGhostCoreSlice(ctx, tier, m, alpha);
    drawGhostBaysOnTier(ctx, state, tier, m, retailSlots, wcSlots, hitRegions);
    drawTierObjects(
      ctx,
      state,
      payload,
      tier,
      m,
      platValidations,
      corrValidations,
      hitRegions
    );
    drawTierBadge(ctx, state, vw, tier, m, alpha, hitRegions);

    ctx.restore();
  }

  drawAnchorHighlights(ctx, state, m, platValidations);
  drawNorthArrow(ctx, vw, vh, m);
  drawInvalidTooltips(ctx, state, vw, m, platValidations, corrValidations);

  return hitRegions;
}

function drawTierObjects(
  ctx: CanvasRenderingContext2D,
  state: CutawayState,
  payload: CutawayPayload,
  tier: PlatformTier,
  m: CutawayMetrics,
  platValidations: Map<string, CutawayValidation>,
  corrValidations: Map<string, CutawayCorridorValidation>,
  hitRegions: CutawayHitRegion[]
): void {
  const gz = tierZ(tier, m);
  const items: Array<
    | { kind: 'headhouse'; ry: number }
    | { kind: 'terminal'; data: CutawayTerminal; ry: number }
    | { kind: 'shaft'; data: CutawayShaft; ry: number }
    | { kind: 'corridor'; data: CutawayCorridor; ry: number }
    | { kind: 'platform'; data: CutawayPlatform; ry: number }
    | { kind: 'pier'; data: ElevatedSupportPier; ry: number }
    | { kind: 'retail'; data: CutawayRetail; ry: number }
    | { kind: 'washroom'; data: CutawayWashroom; ry: number }
  > = [];

  if (tier === 0) {
    items.push({ kind: 'headhouse', ry: tileCenterRy(3, 3, m) + 0.02 });
    for (const term of payload.surface.adjoiningTerminals || []) {
      const cx = term.tiles.reduce((acc, t) => acc + t[0], 0) / term.tiles.length;
      const cy = term.tiles.reduce((acc, t) => acc + t[1], 0) / term.tiles.length;
      items.push({ kind: 'terminal', data: term, ry: tileCenterRy(cx, cy, m) + 0.018 });
    }
    for (const pier of computeElevatedSupportPiers(state, payload, platValidations)) {
      items.push({ kind: 'pier', data: pier, ry: pointRy(pier.cx, pier.cy, m) + 0.008 });
    }
  }
  for (const s of state.shafts) {
    if (s.tier === tier) items.push({ kind: 'shaft', data: s, ry: tileCenterRy(s.x, s.y, m) + 0.01 });
  }
  for (const c of state.corridors) {
    if (c.tier === tier) {
      items.push({ kind: 'corridor', data: c, ry: tileCenterRy(c.x, c.y, m) + 0.005 });
    }
  }
  for (const p of state.platforms) {
    if (p.tier === tier) {
      const cx = p.orientation === 'H' ? p.x + 1 : p.x;
      const cy = p.orientation === 'V' ? p.y + 1 : p.y;
      items.push({ kind: 'platform', data: p, ry: tileCenterRy(cx, cy, m) });
    }
  }
  for (const r of state.retailSpaces) {
    if (r.tier === tier) items.push({ kind: 'retail', data: r, ry: tileCenterRy(r.x, r.y, m) + 0.05 });
  }
  for (const w of state.washrooms) {
    if (w.tier === tier) items.push({ kind: 'washroom', data: w, ry: tileCenterRy(w.x, w.y, m) + 0.06 });
  }

  items.sort((a, b) => a.ry - b.ry);

  for (const item of items) {
    if (item.kind === 'headhouse') drawHeadhouse(ctx, state, gz, m);
    else if (item.kind === 'terminal') drawAdjoiningTerminal(ctx, state, item.data, gz, m);
    else if (item.kind === 'pier') drawElevatedSupportPier(ctx, item.data, gz, m);
    else if (item.kind === 'shaft') drawShaftBlock(ctx, state, item.data, gz, m, hitRegions);
    else if (item.kind === 'corridor') {
      drawCorridorBlock(ctx, state, item.data, gz, m, corrValidations.get(item.data.id), hitRegions);
    } else if (item.kind === 'platform') {
      drawPlatformBlock(
        ctx,
        state,
        payload,
        item.data,
        gz,
        m,
        platValidations.get(item.data.id),
        hitRegions
      );
    } else if (item.kind === 'retail') drawRetailBayPod(ctx, state, item.data, gz, m, hitRegions);
    else if (item.kind === 'washroom') drawWashroomPod(ctx, state, item.data, gz, m, hitRegions);
  }
}

interface ElevatedSupportPier {
  kind: 'single' | 'straddle';
  cx: number;
  cy: number;
  legs: [number, number][];
  beam?: { x0: number; y0: number; x1: number; y1: number };
  built: boolean;
  selected: boolean;
  invalid: boolean;
}

function isSurfaceTileBlockedForPier(
  state: CutawayState,
  payload: CutawayPayload,
  tx: number,
  ty: number
): boolean {
  if (tx === 3 && ty === 3) return true;
  if (getWaterInfo(payload, tx, ty)) return true;
  if (state.shafts.some((s) => s.tier === -1 && s.x === tx && s.y === ty)) return true;
  if (state.retailSpaces.some((r) => r.tier === 0 && r.x === tx && r.y === ty)) return true;
  if (state.washrooms.some((w) => w.tier === 0 && w.x === tx && w.y === ty)) return true;
  if (
    getPlatformsOn(state, 0).some((p0) =>
      getPlatformTilesLocal(p0).some((t) => t[0] === tx && t[1] === ty)
    )
  ) {
    return true;
  }
  if (
    (payload.surface.adjoiningTerminals || []).some((term) =>
      term.tiles.some((t) => t[0] === tx && t[1] === ty)
    )
  ) {
    return true;
  }
  return false;
}

function computeElevatedSupportPiers(
  state: CutawayState,
  payload: CutawayPayload,
  platValidations: Map<string, CutawayValidation>
): ElevatedSupportPier[] {
  const piers: ElevatedSupportPier[] = [];
  const stationOffsets = [0.35, 1.5, 2.65];

  for (const p of state.platforms) {
    if (p.tier !== 1) continue;
    const val = platValidations.get(p.id);
    const built = p.built;
    const selected = state.selectedId === p.id;
    const invalid = !val || !val.valid;
    const tiles = getPlatformTilesLocal(p);

    for (let idx = 0; idx < tiles.length; idx++) {
      const [tx, ty] = tiles[idx];
      if (isSurfaceTileBlockedForPier(state, payload, tx, ty)) continue;

      const uStation = stationOffsets[idx];
      const road = getRoadAt(payload, tx, ty);

      if (!road) {
        const [gx, gy] = localToGrid(p, uStation, 0.5);
        piers.push({
          kind: 'single',
          cx: gx,
          cy: gy,
          legs: [[gx, gy]],
          built,
          selected,
          invalid,
        });
        continue;
      }

      const hasE = !!getRoadAt(payload, tx + 1, ty);
      const hasW = !!getRoadAt(payload, tx - 1, ty);
      const hasN = !!getRoadAt(payload, tx, ty - 1);
      const hasS = !!getRoadAt(payload, tx, ty + 1);
      const isIntersection = (hasE || hasW) && (hasN || hasS);
      if (isIntersection) continue;

      const uInTile = uStation - idx;
      if (road.dir === 'EW') {
        const gx = p.orientation === 'H' ? tx + uInTile : tx + 0.5;
        piers.push({
          kind: 'straddle',
          cx: gx,
          cy: ty + 0.5,
          legs: [
            [gx, ty + 0.07],
            [gx, ty + 0.93],
          ],
          beam: { x0: gx - 0.085, y0: ty + 0.025, x1: gx + 0.085, y1: ty + 0.975 },
          built,
          selected,
          invalid,
        });
      } else {
        const gy = p.orientation === 'V' ? ty + uInTile : ty + 0.5;
        piers.push({
          kind: 'straddle',
          cx: tx + 0.5,
          cy: gy,
          legs: [
            [tx + 0.07, gy],
            [tx + 0.93, gy],
          ],
          beam: { x0: tx + 0.025, y0: gy - 0.085, x1: tx + 0.975, y1: gy + 0.085 },
          built,
          selected,
          invalid,
        });
      }
    }
  }

  return piers;
}

function drawElevatedSupportPier(
  ctx: CanvasRenderingContext2D,
  pier: ElevatedSupportPier,
  gz: number,
  m: CutawayMetrics
): void {
  const zTop = Math.max(gz + 0.12, tierZ(1, m) - 0.008);
  const footH = Math.min(0.065 * m.explode, (zTop - gz) * 0.2);
  const beamH = Math.min(0.095 * m.explode, (zTop - gz) * 0.28);
  const colHalf = pier.kind === 'straddle' ? 0.048 : 0.085;
  const footHalf = pier.kind === 'straddle' ? 0.068 : 0.125;

  const colColors = pier.invalid
    ? {
        top: 'rgba(185, 28, 28, 0.72)',
        sideA: 'rgba(153, 27, 27, 0.72)',
        sideB: 'rgba(127, 29, 29, 0.78)',
        edge: '#ef4444',
        edgeWidth: 0.9,
      }
    : pier.built
      ? {
          top: '#94a3b8',
          sideA: '#64748b',
          sideB: '#334155',
          edge: pier.selected ? '#38bdf8' : 'rgba(203, 213, 225, 0.55)',
          edgeWidth: pier.selected ? 1.25 : 0.85,
        }
      : {
          top: 'rgba(148, 163, 184, 0.45)',
          sideA: 'rgba(100, 116, 139, 0.42)',
          sideB: 'rgba(51, 65, 85, 0.48)',
          edge: pier.selected ? '#38bdf8' : 'rgba(249, 115, 22, 0.78)',
          edgeWidth: pier.selected ? 1.25 : 0.95,
        };

  const footColors = {
    top: pier.built ? '#64748b' : 'rgba(71, 85, 105, 0.42)',
    sideA: pier.built ? '#475569' : 'rgba(51, 65, 85, 0.42)',
    sideB: pier.built ? '#1e293b' : 'rgba(30, 41, 59, 0.46)',
    edge: pier.invalid ? 'rgba(239, 68, 68, 0.65)' : pier.built ? 'rgba(148, 163, 184, 0.5)' : 'rgba(249, 115, 22, 0.55)',
    edgeWidth: 0.7,
  };

  const sortedLegs = [...pier.legs].sort(
    (a, b) => pointRy(a[0], a[1], m) - pointRy(b[0], b[1], m)
  );
  const colTop = pier.beam ? Math.max(gz + footH, zTop - beamH) : zTop;

  ctx.save();
  for (const [lx, ly] of sortedLegs) {
    // Ground contact shadow right under footing
    const sh = [
      project(lx - footHalf * 1.15, ly - footHalf * 1.15, gz + 0.002, m),
      project(lx + footHalf * 1.15, ly - footHalf * 1.15, gz + 0.002, m),
      project(lx + footHalf * 1.15, ly + footHalf * 1.15, gz + 0.002, m),
      project(lx - footHalf * 1.15, ly + footHalf * 1.15, gz + 0.002, m),
    ];
    drawPoly(ctx, sh, 'rgba(2, 6, 23, 0.34)', null);

    drawPrismBox(
      ctx,
      lx - footHalf,
      ly - footHalf,
      lx + footHalf,
      ly + footHalf,
      gz,
      gz + footH,
      m,
      footColors
    );
    drawPrismBox(
      ctx,
      lx - colHalf,
      ly - colHalf,
      lx + colHalf,
      ly + colHalf,
      gz + footH,
      colTop,
      m,
      colColors
    );
  }

  if (pier.beam) {
    drawPrismBox(
      ctx,
      pier.beam.x0,
      pier.beam.y0,
      pier.beam.x1,
      pier.beam.y1,
      Math.max(gz + footH, zTop - beamH),
      zTop,
      m,
      colColors
    );
  } else {
    // Flared capital collar right beneath the elevated deck slab
    const capHalf = 0.145;
    drawPrismBox(
      ctx,
      pier.cx - capHalf,
      pier.cy - capHalf,
      pier.cx + capHalf,
      pier.cy + capHalf,
      Math.max(gz + footH, zTop - beamH * 0.72),
      zTop,
      m,
      colColors
    );
  }
  ctx.restore();
}

function drawShaftBlock(
  ctx: CanvasRenderingContext2D,
  state: CutawayState,
  s: CutawayShaft,
  gz: number,
  m: CutawayMetrics,
  hitRegions: CutawayHitRegion[]
): void {
  const isSel = state.selectedId === s.id;
  const x0 = s.x + 0.16;
  const y0 = s.y + 0.16;
  const x1 = s.x + 0.84;
  const y1 = s.y + 0.84;
  const zTop = tierZ(s.tier + 1, m);
  const shaftEdge = isSel ? '#38bdf8' : s.built ? 'rgba(226, 232, 240, 0.78)' : 'rgba(147, 197, 253, 0.82)';

  const basePts = [
    project(x0, y0, gz, m),
    project(x1, y0, gz, m),
    project(x1, y1, gz, m),
    project(x0, y1, gz, m),
  ];
  const topPts = [
    project(x0, y0, zTop, m),
    project(x1, y0, zTop, m),
    project(x1, y1, zTop, m),
    project(x0, y1, zTop, m),
  ];

  // Floor landing slab inside the shaft base
  drawPrismBox(ctx, x0, y0, x1, y1, gz, gz + 0.06 * m.explode, m, {
    top: isSel ? 'rgba(30, 58, 95, 0.72)' : 'rgba(23, 37, 84, 0.62)',
    sideA: 'rgba(30, 41, 59, 0.65)',
    sideB: 'rgba(15, 23, 42, 0.72)',
    edge: isSel ? '#38bdf8' : s.built ? '#e2e8f0' : '#f97316',
    topEdge: isSel ? '#ffffff' : '#93c5fd',
    topEdgeWidth: isSel ? 1.8 : 1.1,
  });

  // Compact translucent cab resting inside the lower third of the vertical shaft
  const cabZ0 = gz + 0.14 * m.explode;
  const cabZ1 = gz + 0.42 * m.explode;
  drawPrismBox(ctx, s.x + 0.25, s.y + 0.25, s.x + 0.75, s.y + 0.75, cabZ0, cabZ1, m, {
    top: 'rgba(186, 230, 253, 0.26)',
    sideA: 'rgba(56, 189, 248, 0.18)',
    sideB: 'rgba(14, 116, 144, 0.22)',
    edge: 'rgba(224, 242, 254, 0.55)',
    topEdge: 'rgba(224, 242, 254, 0.7)',
    edgeWidth: 0.9,
  });

  // Semi-transparent vertical glass shaft walls connecting directly to the tier above
  ctx.save();
  const faces: Array<{ i0: number; i1: number; nx: number; ny: number }> = [
    { i0: 0, i1: 1, nx: 0, ny: -1 },
    { i0: 1, i1: 2, nx: 1, ny: 0 },
    { i0: 2, i1: 3, nx: 0, ny: 1 },
    { i0: 3, i1: 0, nx: -1, ny: 0 },
  ];
  for (const f of faces) {
    const nyView = f.nx * m.sinY + f.ny * m.cosY;
    const alphaFill = nyView >= 0 ? 0.1 : 0.06;
    drawPoly(
      ctx,
      [basePts[f.i0], basePts[f.i1], topPts[f.i1], topPts[f.i0]],
      `rgba(125, 211, 252, ${alphaFill})`,
      null
    );
  }
  // Crisp steel corner guide mullions
  ctx.strokeStyle = shaftEdge;
  ctx.lineWidth = isSel ? 1.6 : 1.05;
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.moveTo(basePts[i].x, basePts[i].y);
    ctx.lineTo(topPts[i].x, topPts[i].y);
    ctx.stroke();
  }
  // Upper landing collar frame
  drawPoly(ctx, topPts, 'rgba(186, 230, 253, 0.12)', shaftEdge, isSel ? 1.6 : 1.05);
  ctx.restore();

  const lbl = project(s.x + 0.5, s.y + 0.5, (gz + zTop) * 0.5 + 0.04, m);
  ctx.save();
  ctx.font = '700 7.5px Inter, sans-serif';
  ctx.fillStyle = '#e0f2fe';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('ELEV', lbl.x, lbl.y);
  ctx.restore();

  hitRegions.push({ type: 'shaft', id: s.id, tier: s.tier, poly: [...basePts] });
}

function drawCorridorBlock(
  ctx: CanvasRenderingContext2D,
  state: CutawayState,
  c: CutawayCorridor,
  gz: number,
  m: CutawayMetrics,
  validation: CutawayCorridorValidation | undefined,
  hitRegions: CutawayHitRegion[]
): void {
  const isSel = state.selectedId === c.id;
  const isInvalid = !validation || !validation.valid;
  const h = 0.08 * m.explode;
  const outerCol = isInvalid ? '#ef4444' : c.built ? 'rgba(226, 232, 240, 0.85)' : '#f97316';

  const baseRect = [
    project(c.x + 0.08, c.y + 0.08, gz, m),
    project(c.x + 0.92, c.y + 0.08, gz, m),
    project(c.x + 0.92, c.y + 0.92, gz, m),
    project(c.x + 0.08, c.y + 0.92, gz, m),
  ];

  ctx.save();
  ctx.lineJoin = 'round';
  drawPoly(ctx, baseRect, null, outerCol, c.built ? 4.4 : 5.2);
  drawPoly(ctx, baseRect, null, '#090d14', 2.8);
  drawPoly(ctx, baseRect, null, isInvalid ? '#ef4444' : '#34d399', 1.4);
  ctx.restore();

  const topPoly = drawPrismBox(ctx, c.x + 0.14, c.y + 0.14, c.x + 0.86, c.y + 0.86, gz, gz + h, m, {
    top: isInvalid
      ? 'rgba(185, 28, 28, 0.65)'
      : isSel
        ? 'rgba(16, 185, 129, 0.56)'
        : 'rgba(6, 95, 70, 0.56)',
    sideA: isInvalid ? '#7f1d1d' : '#065f46',
    sideB: isInvalid ? '#450a0a' : '#022c22',
    edge: isInvalid ? '#ef4444' : '#34d399',
    topEdge: isSel ? '#ffffff' : isInvalid ? '#fca5a5' : '#6ee7b7',
    topEdgeWidth: isSel ? 2.0 : 1.1,
  });

  const lbl = project(c.x + 0.5, c.y + 0.5, gz + h + 0.015, m);
  ctx.save();
  ctx.font = '800 7.5px Inter, sans-serif';
  ctx.fillStyle = isInvalid ? '#fecaca' : '#d1fae5';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('CORR', lbl.x, lbl.y);
  ctx.restore();

  hitRegions.push({ type: 'corridor', id: c.id, tier: c.tier, poly: topPoly });
}

function drawRetailBayPod(
  ctx: CanvasRenderingContext2D,
  state: CutawayState,
  r: CutawayRetail,
  gz: number,
  m: CutawayMetrics,
  hitRegions: CutawayHitRegion[]
): void {
  const isSel = state.selectedId === r.id;
  const isSurface = r.tier === 0;
  const hasPlatformUnder =
    isSurface &&
    getPlatformsOn(state, 0).some((p) =>
      getPlatformTilesLocal(p).some((t) => t[0] === 3 && t[1] === 3)
    );
  const zBase = isSurface ? (hasPlatformUnder ? gz + 0.78 * m.explode : gz + 0.51 * m.explode) : gz;
  const h = 0.2 * m.explode;
  const x0 = isSurface ? 3.08 : r.x + 0.16;
  const y0 = isSurface ? 3.08 : r.y + 0.16;
  const x1 = isSurface ? 3.44 : r.x + 0.84;
  const y1 = isSurface ? 3.44 : r.y + 0.84;

  const topPoly = drawPrismBox(ctx, x0, y0, x1, y1, zBase, zBase + h, m, {
    top: r.built ? '#92400e' : '#b45309',
    sideA: '#78350f',
    sideB: '#451a03',
    edge: r.built ? '#e2e8f0' : '#f97316',
    topEdge: isSel ? '#ffffff' : '#fde68a',
    topEdgeWidth: isSel ? 2.2 : 1.3,
  });

  const c = project((x0 + x1) * 0.5, (y0 + y1) * 0.5, zBase + h + 0.015, m);
  ctx.save();
  ctx.font = '800 7.5px Inter, sans-serif';
  ctx.fillStyle = '#fef3c7';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(r.isSameLevelTransfer ? 'XFER' : 'SHOP', c.x, c.y);
  ctx.restore();

  hitRegions.push({ type: 'retail', id: r.id, tier: r.tier, poly: topPoly });
}

function drawWashroomPod(
  ctx: CanvasRenderingContext2D,
  state: CutawayState,
  w: CutawayWashroom,
  gz: number,
  m: CutawayMetrics,
  hitRegions: CutawayHitRegion[]
): void {
  const isSel = state.selectedId === w.id;
  const isSurface = w.tier === 0;
  const hasPlatformUnder =
    isSurface &&
    getPlatformsOn(state, 0).some((p) =>
      getPlatformTilesLocal(p).some((t) => t[0] === 3 && t[1] === 3)
    );
  const zBase = isSurface
    ? hasPlatformUnder
      ? gz + 0.78 * m.explode
      : gz + 0.51 * m.explode
    : gz;
  const h = 0.18 * m.explode;
  const x0 = isSurface ? 3.56 : w.x + 0.24;
  const y0 = isSurface ? 3.56 : w.y + 0.24;
  const x1 = isSurface ? 3.92 : w.x + 0.76;
  const y1 = isSurface ? 3.92 : w.y + 0.76;

  const topPoly = drawPrismBox(ctx, x0, y0, x1, y1, zBase, zBase + h, m, {
    top: '#0e7490',
    sideA: '#155e75',
    sideB: '#164e63',
    edge: w.built ? '#e2e8f0' : '#f97316',
    topEdge: isSel ? '#ffffff' : '#67e8f9',
    topEdgeWidth: isSel ? 2.2 : 1.3,
  });

  const c = project((x0 + x1) * 0.5, (y0 + y1) * 0.5, zBase + h + 0.015, m);
  ctx.save();
  ctx.font = '800 8px Inter, sans-serif';
  ctx.fillStyle = '#e0f2fe';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('WC', c.x, c.y);
  ctx.restore();

  hitRegions.push({ type: 'washroom', id: w.id, tier: w.tier, poly: topPoly });
}

function drawPlatformBlock(
  ctx: CanvasRenderingContext2D,
  state: CutawayState,
  payload: CutawayPayload,
  p: CutawayPlatform,
  gz: number,
  m: CutawayMetrics,
  validation: CutawayValidation | undefined,
  hitRegions: CutawayHitRegion[]
): void {
  const isSel = state.selectedId === p.id;
  const isInvalid = !validation || !validation.valid;
  const isLRT = p.mode === 'LRT';
  const layout = p.layout || 'side';
  const modeCol = isInvalid ? '#ef4444' : payload.modeColors[p.mode] || (isLRT ? '#22d3ee' : '#facc15');
  const pad = 0.04;
  const x0 = p.x + pad;
  const y0 = p.y + pad;
  const x1 = p.x + (p.orientation === 'H' ? 3 : 1) - pad;
  const y1 = p.y + (p.orientation === 'V' ? 3 : 1) - pad;

  const baseRect = [
    project(x0, y0, gz, m),
    project(x1, y0, gz, m),
    project(x1, y1, gz, m),
    project(x0, y1, gz, m),
  ];
  drawPoly(
    ctx,
    baseRect,
    isInvalid ? 'rgba(127, 29, 29, 0.34)' : 'rgba(10, 15, 24, 0.58)',
    null
  );

  ctx.save();
  ctx.lineJoin = 'round';
  if (isSel) {
    ctx.shadowColor = isInvalid ? '#ef4444' : p.built ? '#e2e8f0' : '#f97316';
    ctx.shadowBlur = 10;
  }
  if (isInvalid) {
    drawPoly(ctx, baseRect, null, '#ef4444', 3.0);
  } else {
    const outerStroke = p.built ? 'rgba(226, 232, 240, 0.90)' : '#f97316';
    if (!p.built && !p.confirmed) ctx.setLineDash([6, 3]);
    drawPoly(ctx, baseRect, null, outerStroke, p.built ? 6.6 : 7.6);
    ctx.setLineDash([]);
    ctx.shadowBlur = 0;
    drawPoly(ctx, baseRect, null, '#090d14', 4.6);
    drawPoly(ctx, baseRect, null, modeCol, isSel ? 2.5 : 2.1);
  }
  ctx.restore();

  const zBed = gz + 0.006;
  const drawRailBedStrip = (vStart: number, vEnd: number, tokenVs: number[]) => {
    const [bx0, by0] = localToGrid(p, 0.07, vStart);
    const [bx1, by1] = localToGrid(p, 2.93, vStart);
    const [bx2, by2] = localToGrid(p, 2.93, vEnd);
    const [bx3, by3] = localToGrid(p, 0.07, vEnd);
    drawPoly(
      ctx,
      [
        project(bx0, by0, zBed, m),
        project(bx1, by1, zBed, m),
        project(bx2, by2, zBed, m),
        project(bx3, by3, zBed, m),
      ],
      isInvalid ? 'rgba(69, 10, 10, 0.65)' : 'rgba(7, 10, 17, 0.88)',
      null
    );
    for (const tv of tokenVs) {
      const [tx0, ty0] = localToGrid(p, 0.07, tv);
      const [tx1, ty1] = localToGrid(p, 2.93, tv);
      const pa = project(tx0, ty0, zBed + 0.003, m);
      const pb = project(tx1, ty1, zBed + 0.003, m);
      ctx.beginPath();
      ctx.moveTo(pa.x, pa.y);
      ctx.lineTo(pb.x, pb.y);
      ctx.strokeStyle = isInvalid ? 'rgba(252, 165, 165, 0.65)' : 'rgba(203, 213, 225, 0.75)';
      ctx.lineWidth = 1.25;
      ctx.stroke();
    }
  };

  if (layout === 'side') {
    drawRailBedStrip(0.31, 0.69, [0.42, 0.58]);
  } else {
    drawRailBedStrip(0.08, 0.31, [0.19]);
    drawRailBedStrip(0.69, 0.92, [0.81]);
  }

  const [gLowX, gLowY] = localToGrid(p, 1.5, 0.06);
  const [gHighX, gHighY] = localToGrid(p, 1.5, 0.94);
  const ryLow = pointRy(gLowX, gLowY, m);
  const ryHigh = pointRy(gHighX, gHighY, m);
  const farIsLow = ryLow <= ryHigh;
  const drawFarSideWall = Math.abs(ryLow - ryHigh) > 0.04;

  const hPlat = (isLRT ? 0.065 : 0.165) * m.explode;
  const hWall = (isLRT ? 0.21 : 0.3) * m.explode;

  const platColors = isInvalid
    ? {
        top: 'rgba(185, 28, 28, 0.72)',
        sideA: '#7f1d1d',
        sideB: '#450a0a',
        edge: '#ef4444',
        topEdge: '#fca5a5',
        edgeWidth: 1.0,
        topEdgeWidth: 1.3,
      }
    : {
        top: isLRT ? '#64748b' : '#525e70',
        sideA: isLRT ? '#334155' : '#1e293b',
        sideB: isLRT ? '#1e293b' : '#0f172a',
        edge: modeCol,
        topEdge: modeCol,
        edgeWidth: isLRT ? 0.9 : 1.1,
        topEdgeWidth: isLRT ? 1.2 : 1.4,
      };

  const wallColors = isInvalid
    ? {
        top: '#991b1b',
        sideA: '#7f1d1d',
        sideB: '#450a0a',
        edge: '#ef4444',
        topEdge: '#fca5a5',
        edgeWidth: 0.9,
        topEdgeWidth: 1.1,
      }
    : {
        top: '#475569',
        sideA: '#334155',
        sideB: '#1e293b',
        edge: 'rgba(148, 163, 184, 0.45)',
        topEdge: modeCol,
        edgeWidth: 0.8,
        topEdgeWidth: 1.3,
      };

  const parts: { kind: 'wall' | 'deck'; v0: number; v1: number; ry: number }[] = [];
  if (drawFarSideWall) {
    const wv0 = farIsLow ? 0.04 : 0.91;
    const wv1 = farIsLow ? 0.09 : 0.96;
    const [wx, wy] = localToGrid(p, 1.5, (wv0 + wv1) * 0.5);
    parts.push({ kind: 'wall', v0: wv0, v1: wv1, ry: pointRy(wx, wy, m) - 0.01 });
  }
  if (layout === 'side') {
    for (const [pv0, pv1] of [
      [0.09, 0.3],
      [0.7, 0.91],
    ]) {
      const [px, py] = localToGrid(p, 1.5, (pv0 + pv1) * 0.5);
      parts.push({ kind: 'deck', v0: pv0, v1: pv1, ry: pointRy(px, py, m) });
    }
  } else {
    const [px, py] = localToGrid(p, 1.5, 0.5);
    parts.push({ kind: 'deck', v0: 0.32, v1: 0.68, ry: pointRy(px, py, m) });
  }
  parts.sort((a, b) => a.ry - b.ry);

  for (const part of parts) {
    if (part.kind === 'wall') {
      drawLocalBox(ctx, p, 0.06, part.v0, 2.94, part.v1, gz, gz + hWall, m, wallColors);
      const vInner = farIsLow ? part.v1 : part.v0;
      const zStripe = gz + hWall * 0.72;
      const [sx0, sy0] = localToGrid(p, 0.08, vInner);
      const [sx1, sy1] = localToGrid(p, 2.92, vInner);
      const sp0 = project(sx0, sy0, zStripe, m);
      const sp1 = project(sx1, sy1, zStripe, m);
      ctx.beginPath();
      ctx.moveTo(sp0.x, sp0.y);
      ctx.lineTo(sp1.x, sp1.y);
      ctx.strokeStyle = modeCol;
      ctx.lineWidth = 1.3;
      ctx.stroke();
    } else {
      drawLocalBox(ctx, p, 0.09, part.v0, 2.91, part.v1, gz + 0.01, gz + hPlat, m, platColors);
    }
  }

  if (validation?.aligned) {
    const [cx, cy] = localToGrid(p, 1.5, 0.5);
    const badgePt = project(cx, cy, gz + hWall + 0.06, m);
    ctx.save();
    ctx.font = '700 8px Inter, sans-serif';
    const lbl = 'TRACK ✓';
    const tw = ctx.measureText(lbl).width + 8;
    ctx.beginPath();
    ctx.roundRect(badgePt.x - tw / 2, badgePt.y - 7, tw, 14, 4);
    ctx.fillStyle = 'rgba(6, 78, 59, 0.9)';
    ctx.fill();
    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#d1fae5';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(lbl, badgePt.x, badgePt.y + 0.5);
    ctx.restore();
  }

  hitRegions.push({ type: 'platform', id: p.id, tier: p.tier, poly: baseRect });
}
