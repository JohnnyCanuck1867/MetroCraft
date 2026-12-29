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
  CutawayTerminalThreshold,
  CutawayValidation,
  CutawayWashroom,
} from './cutawayTypes';
import {
  computeRetailBaySlots,
  computeWcSlots,
  getPlatformTilesLocal,
  getPlatformsOn,
  ptKey,
  validateCorridor,
  validatePlatform,
} from './cutawayRules';
import {
  CutawayMetrics,
  drawAnchorHighlights,
  drawBackdropGuides,
  drawGhostBaysOnTier,
  drawGhostCoreSlice,
  drawInvalidTooltips,
  drawLocalBox,
  drawNorthArrow,
  drawPoly,
  drawPortalsAndRamps,
  drawPrismBox,
  drawReachableTrackHighlights,
  drawTierBadge,
  drawTierPlane,
  drawTierTracks,
  drawWaterVolume,
  getCutawayMetrics,
  localToGrid,
  pointRy,
  project,
  tierZ,
  tileCenterRy,
} from './cutawayPrimitives';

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

function drawHeadhouse(
  ctx: CanvasRenderingContext2D,
  state: CutawayState,
  gz: number,
  m: CutawayMetrics
): void {
  const s = m.explode;
  const hasPlatformUnder = getPlatformsOn(state, 0).some((p) =>
    getPlatformTilesLocal(p).some((t) => t[0] === 3 && t[1] === 3)
  );
  const zBase = hasPlatformUnder ? gz + 0.2 * s : gz;
  const zPlinth = zBase + 0.05 * s;
  const zCubeTop = zBase + 0.43 * s;
  const zRoofTop = zBase + 0.5 * s;
  const zDoorTop = zPlinth + 0.24 * s;

  if (hasPlatformUnder) {
    for (const [px, py] of [
      [3.06, 3.06],
      [3.86, 3.06],
      [3.86, 3.86],
      [3.06, 3.86],
    ]) {
      drawPrismBox(ctx, px, py, px + 0.08, py + 0.08, gz, zBase, m, {
        top: '#475569',
        sideA: '#334155',
        sideB: '#1e293b',
        edge: '#94a3b8',
        edgeWidth: 0.8,
      });
    }
  } else {
    // Subtle ambient contact shadow under the surface plaza apron
    drawPoly(
      ctx,
      [
        project(2.94, 2.94, gz + 0.002, m),
        project(4.12, 2.94, gz + 0.002, m),
        project(4.12, 4.14, gz + 0.002, m),
        project(2.94, 4.14, gz + 0.002, m),
      ],
      'rgba(2, 6, 23, 0.42)',
      null
    );
    drawPrismBox(ctx, 3.01, 3.01, 3.99, 3.99, gz, zPlinth, m, {
      top: '#64748b',
      sideA: '#334155',
      sideB: '#1e293b',
      edge: '#94a3b8',
      topEdge: '#cbd5e1',
      edgeWidth: 0.9,
    });
    drawPrismBox(ctx, 3.2, 3.99, 3.8, 4.1, gz, gz + 0.025 * s, m, {
      top: '#94a3b8',
      sideA: '#475569',
      sideB: '#334155',
      edge: '#cbd5e1',
      edgeWidth: 0.8,
    });
    drawPrismBox(ctx, 2.9, 3.2, 3.01, 3.8, gz, gz + 0.025 * s, m, {
      top: '#94a3b8',
      sideA: '#475569',
      sideB: '#334155',
      edge: '#cbd5e1',
      edgeWidth: 0.8,
    });
  }

  const bx0 = 3.1;
  const by0 = 3.1;
  const bx1 = 3.9;
  const by1 = 3.9;
  drawPrismBox(ctx, bx0, by0, bx1, by1, zPlinth, zCubeTop, m, {
    top: '#64748b',
    sideA: '#475569',
    sideB: '#334155',
    edge: '#cbd5e1',
    topEdge: '#e2e8f0',
    edgeWidth: 1.15,
    topEdgeWidth: 1.2,
  });

  const drawStationEntrance = (side: 'S' | 'W') => {
    const isSouth = side === 'S';
    const p0 = isSouth ? [3.2, by1] : [bx0, 3.2];
    const p1 = isSouth ? [3.8, by1] : [bx0, 3.8];

    // Recessed glazed lobby opening
    drawPoly(
      ctx,
      [
        project(p0[0], p0[1], zPlinth, m),
        project(p1[0], p1[1], zPlinth, m),
        project(p1[0], p1[1], zDoorTop, m),
        project(p0[0], p0[1], zDoorTop, m),
      ],
      'rgba(10, 22, 36, 0.92)',
      '#94a3b8',
      1.15
    );
    // Double glass entry doors with slender centre mullion
    const mid = isSouth ? 3.5 : 3.5;
    const mA = project(isSouth ? mid : bx0, isSouth ? by1 : mid, zPlinth, m);
    const mB = project(isSouth ? mid : bx0, isSouth ? by1 : mid, zDoorTop, m);
    ctx.beginPath();
    ctx.moveTo(mA.x, mA.y);
    ctx.lineTo(mB.x, mB.y);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.65)';
    ctx.lineWidth = 1.0;
    ctx.stroke();

    // Subtle warm interior vestibule glow strip at transom
    const l0 = project(
      p0[0] + (isSouth ? 0.03 : 0),
      p0[1] + (isSouth ? 0 : 0.03),
      zDoorTop - 0.025 * s,
      m
    );
    const l1 = project(
      p1[0] - (isSouth ? 0.03 : 0),
      p1[1] - (isSouth ? 0 : 0.03),
      zDoorTop - 0.025 * s,
      m
    );
    ctx.beginPath();
    ctx.moveTo(l0.x, l0.y);
    ctx.lineTo(l1.x, l1.y);
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.85)';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    for (let i = 0; i < 3; i++) {
      const szTop = zPlinth + (0.06 - i * 0.02) * s;
      const szBot = szTop - 0.02 * s;
      const sa = isSouth ? [3.23, by1] : [bx0, 3.23];
      const sb = isSouth ? [3.77, by1] : [bx0, 3.77];
      drawPoly(
        ctx,
        [
          project(sa[0], sa[1], szBot, m),
          project(sb[0], sb[1], szBot, m),
          project(sb[0], sb[1], szTop, m),
          project(sa[0], sa[1], szTop, m),
        ],
        i % 2 === 0 ? '#64748b' : '#475569',
        '#94a3b8',
        0.55
      );
    }

    // Sleek cantilevered glass-edged canopy overhang
    if (isSouth) {
      drawPrismBox(ctx, 3.14, by1, 3.86, by1 + 0.16, zDoorTop, zDoorTop + 0.045 * s, m, {
        top: '#475569',
        sideA: '#334155',
        sideB: '#0f172a',
        edge: '#7dd3fc',
        topEdge: '#e2e8f0',
        edgeWidth: 1.0,
      });
    } else {
      drawPrismBox(ctx, bx0 - 0.16, 3.14, bx0, 3.86, zDoorTop, zDoorTop + 0.045 * s, m, {
        top: '#475569',
        sideA: '#0f172a',
        sideB: '#334155',
        edge: '#7dd3fc',
        topEdge: '#e2e8f0',
        edgeWidth: 1.0,
      });
    }
  };

  const drawSideWindows = (side: 'E' | 'N') => {
    const isEast = side === 'E';
    const wZ0 = zPlinth + 0.08 * s;
    const wZ1 = zCubeTop - 0.07 * s;
    for (const [a, b] of [
      [3.16, 3.47],
      [3.53, 3.84],
    ]) {
      const p0 = isEast ? [bx1, a] : [a, by0];
      const p1 = isEast ? [bx1, b] : [b, by0];
      drawPoly(
        ctx,
        [
          project(p0[0], p0[1], wZ0, m),
          project(p1[0], p1[1], wZ0, m),
          project(p1[0], p1[1], wZ1, m),
          project(p0[0], p0[1], wZ1, m),
        ],
        'rgba(56, 189, 248, 0.36)',
        '#94a3b8',
        0.95
      );
      // Horizontal glazing transom bar
      const zMid = (wZ0 + wZ1) * 0.52;
      const t0 = project(p0[0], p0[1], zMid, m);
      const t1 = project(p1[0], p1[1], zMid, m);
      ctx.beginPath();
      ctx.moveTo(t0.x, t0.y);
      ctx.lineTo(t1.x, t1.y);
      ctx.strokeStyle = 'rgba(203, 213, 225, 0.45)';
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }
  };

  if (1 * m.sinY >= -0.001) drawSideWindows('E');
  if (-1 * m.cosY >= -0.001) drawSideWindows('N');
  if (1 * m.cosY >= -0.001) drawStationEntrance('S');
  if (-1 * m.sinY >= -0.001) drawStationEntrance('W');

  // Crisp overhanging roof parapet slab
  drawPrismBox(ctx, 2.98, 2.98, 4.02, 4.02, zCubeTop, zRoofTop, m, {
    top: '#475569',
    sideA: '#334155',
    sideB: '#1e293b',
    edge: '#cbd5e1',
    topEdge: '#e2e8f0',
    edgeWidth: 1.15,
    topEdgeWidth: 1.3,
  });

  // Recessed dark roof terrace border
  drawPoly(
    ctx,
    [
      project(3.08, 3.08, zRoofTop + 0.003, m),
      project(3.92, 3.08, zRoofTop + 0.003, m),
      project(3.92, 3.92, zRoofTop + 0.003, m),
      project(3.08, 3.92, zRoofTop + 0.003, m),
    ],
    'rgba(15, 23, 42, 0.65)',
    'rgba(148, 163, 184, 0.35)',
    0.85
  );

  // Architectural glass skylight lantern (replaces generic M roof cube)
  const zLanternTop = zRoofTop + 0.095 * s;
  const skylightTop = drawPrismBox(ctx, 3.22, 3.22, 3.78, 3.78, zRoofTop, zLanternTop, m, {
    top: 'rgba(125, 211, 252, 0.42)',
    sideA: 'rgba(30, 58, 95, 0.62)',
    sideB: 'rgba(15, 23, 42, 0.72)',
    edge: '#93c5fd',
    topEdge: '#e0f2fe',
    edgeWidth: 1.0,
    topEdgeWidth: 1.15,
  });
  ctx.save();
  ctx.strokeStyle = 'rgba(224, 242, 254, 0.55)';
  ctx.lineWidth = 0.85;
  const slMidA = project(3.5, 3.22, zLanternTop, m);
  const slMidB = project(3.5, 3.78, zLanternTop, m);
  const slMidC = project(3.22, 3.5, zLanternTop, m);
  const slMidD = project(3.78, 3.5, zLanternTop, m);
  ctx.beginPath();
  ctx.moveTo(slMidA.x, slMidA.y);
  ctx.lineTo(slMidB.x, slMidB.y);
  ctx.moveTo(slMidC.x, slMidC.y);
  ctx.lineTo(slMidD.x, slMidD.y);
  ctx.stroke();
  void skylightTop;
  ctx.restore();

  // Slim minimalist entrance pylon totem (no M mark)
  drawPrismBox(ctx, 2.95, 3.96, 3.04, 4.05, gz, gz + 0.34 * s, m, {
    top: '#38bdf8',
    sideA: '#0f172a',
    sideB: '#1e293b',
    edge: '#94a3b8',
    edgeWidth: 0.9,
  });
}

function drawAdjoiningTerminal(
  ctx: CanvasRenderingContext2D,
  state: CutawayState,
  term: CutawayTerminal,
  gz: number,
  m: CutawayMetrics
): void {
  if (!term.tiles.length) return;
  const s = m.explode;
  const isSC = term.mode === 'streetcar';
  const accent = isSC ? '#22d3ee' : '#38bdf8';

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [tx, ty] of term.tiles) {
    if (tx < minX) minX = tx;
    if (tx > maxX) maxX = tx;
    if (ty < minY) minY = ty;
    if (ty > maxY) maxY = ty;
  }

  const termKeySet = new Set(term.tiles.map((t) => ptKey(t[0], t[1])));
  const touchesHeadhouse = term.tiles.some(([tx, ty]) => Math.abs(tx - 3) + Math.abs(ty - 3) === 1);
  const touchesStationInfra =
    state.platforms.some(
      (p) =>
        (p.tier === 0 || p.tier === -1) &&
        getPlatformTilesLocal(p).some(([px, py]) => termKeySet.has(ptKey(px, py)))
    ) ||
    state.corridors.some(
      (c) => (c.tier === 0 || c.tier === -1) && termKeySet.has(ptKey(c.x, c.y))
    );
  const isLinked = touchesHeadhouse || touchesStationInfra;

  const zPlinth = gz + 0.05 * s;
  const zCubeTop = gz + 0.43 * s;
  const zRoofTop = gz + 0.5 * s;
  const zDoorTop = zPlinth + 0.3 * s;
  const bx0 = minX + 0.05;
  const by0 = minY + 0.05;
  const bx1 = maxX + 0.95;
  const by1 = maxY + 0.95;

  drawPrismBox(ctx, minX + 0.01, minY + 0.01, maxX + 0.99, maxY + 0.99, gz, zPlinth, m, {
    top: '#64748b',
    sideA: '#334155',
    sideB: '#1e293b',
    edge: isLinked ? accent : '#94a3b8',
    topEdge: '#cbd5e1',
    edgeWidth: 0.9,
  });

  if (touchesHeadhouse) {
    const seamY = maxY + 1 === 3 ? 3 : minY === 4 ? 4 : null;
    const seamX = maxX + 1 === 3 ? 3 : minX === 4 ? 4 : null;
    if (seamY !== null) {
      const lx0 = Math.max(minX, 3) + 0.06;
      const lx1 = Math.min(maxX + 1, 4) - 0.06;
      drawPrismBox(ctx, lx0, seamY - 0.16, lx1, seamY + 0.16, zPlinth, zCubeTop, m, {
        top: '#64748b',
        sideA: '#475569',
        sideB: '#334155',
        edge: '#cbd5e1',
        edgeWidth: 1.0,
      });
      drawPrismBox(ctx, lx0 - 0.02, seamY - 0.16, lx1 + 0.02, seamY + 0.16, zCubeTop, zRoofTop, m, {
        top: '#94a3b8',
        sideA: '#475569',
        sideB: '#334155',
        edge: '#e2e8f0',
        topEdge: '#34d399',
        edgeWidth: 1.1,
        topEdgeWidth: 1.8,
      });
    } else if (seamX !== null) {
      const ly0 = Math.max(minY, 3) + 0.06;
      const ly1 = Math.min(maxY + 1, 4) - 0.06;
      drawPrismBox(ctx, seamX - 0.16, ly0, seamX + 0.16, ly1, zPlinth, zCubeTop, m, {
        top: '#64748b',
        sideA: '#475569',
        sideB: '#334155',
        edge: '#cbd5e1',
        edgeWidth: 1.0,
      });
      drawPrismBox(ctx, seamX - 0.16, ly0 - 0.02, seamX + 0.16, ly1 + 0.02, zCubeTop, zRoofTop, m, {
        top: '#94a3b8',
        sideA: '#475569',
        sideB: '#334155',
        edge: '#e2e8f0',
        topEdge: '#34d399',
        edgeWidth: 1.1,
        topEdgeWidth: 1.8,
      });
    }
  }

  drawPrismBox(ctx, bx0, by0, bx1, by1, zPlinth, zCubeTop, m, {
    top: '#64748b',
    sideA: '#475569',
    sideB: '#334155',
    edge: '#cbd5e1',
    topEdge: '#e2e8f0',
    edgeWidth: 1.1,
    topEdgeWidth: 1.2,
  });

  const drawPortalBay = (port: CutawayTerminalThreshold | undefined, isEntrance: boolean) => {
    if (!port) return;
    const dir = port.dir || 'N';
    const vis =
      dir === 'S'
        ? 1 * m.cosY >= -0.001
        : dir === 'N'
          ? -1 * m.cosY >= -0.001
          : dir === 'E'
            ? 1 * m.sinY >= -0.001
            : -1 * m.sinY >= -0.001;
    const col = isEntrance ? '#4ade80' : '#38bdf8';
    const half = 0.34;
    const cx = port.x + 0.5;
    const cy = port.y + 0.5;

    if (vis) {
      const [a, b]: [[number, number], [number, number]] =
        dir === 'N'
          ? [
              [cx - half, by0],
              [cx + half, by0],
            ]
          : dir === 'S'
            ? [
                [cx - half, by1],
                [cx + half, by1],
              ]
            : dir === 'W'
              ? [
                  [bx0, cy - half],
                  [bx0, cy + half],
                ]
              : [
                  [bx1, cy - half],
                  [bx1, cy + half],
                ];

      drawPoly(
        ctx,
        [
          project(a[0], a[1], zPlinth, m),
          project(b[0], b[1], zPlinth, m),
          project(b[0], b[1], zDoorTop, m),
          project(a[0], a[1], zDoorTop, m),
        ],
        '#05080f',
        '#94a3b8',
        1.2
      );

      const ha = project(a[0], a[1], zDoorTop + 0.015 * s, m);
      const hb = project(b[0], b[1], zDoorTop + 0.015 * s, m);
      ctx.beginPath();
      ctx.moveTo(ha.x, ha.y);
      ctx.lineTo(hb.x, hb.y);
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.1;
      ctx.stroke();

      let gx0: number;
      let gy0: number;
      let gx1: number;
      let gy1: number;
      if (dir === 'N') {
        gx0 = cx - 0.16;
        gx1 = cx + 0.16;
        gy0 = by0 - 0.28;
        gy1 = by0 + 0.24;
      } else if (dir === 'S') {
        gx0 = cx - 0.16;
        gx1 = cx + 0.16;
        gy0 = by1 - 0.24;
        gy1 = by1 + 0.28;
      } else if (dir === 'W') {
        gx0 = bx0 - 0.28;
        gx1 = bx0 + 0.24;
        gy0 = cy - 0.16;
        gy1 = cy + 0.16;
      } else {
        gx0 = bx1 - 0.24;
        gx1 = bx1 + 0.28;
        gy0 = cy - 0.16;
        gy1 = cy + 0.16;
      }

      ctx.save();
      ctx.globalAlpha *= 0.44;
      const bodyCol = isSC ? '#22d3ee' : '#e2e8f0';
      const sideCol = isSC ? '#0e7490' : '#94a3b8';
      drawPrismBox(ctx, gx0, gy0, gx1, gy1, zPlinth + 0.025 * s, zPlinth + 0.175 * s, m, {
        top: bodyCol,
        sideA: sideCol,
        sideB: '#475569',
        edge: bodyCol,
        topEdge: '#f8fafc',
        edgeWidth: 0.9,
      });
      drawPrismBox(ctx, gx0 + 0.03, gy0 + 0.03, gx1 - 0.03, gy1 - 0.03, zPlinth + 0.11 * s, zPlinth + 0.155 * s, m, {
        top: 'rgba(15, 23, 42, 0.55)',
        sideA: 'rgba(15, 23, 42, 0.85)',
        sideB: 'rgba(15, 23, 42, 0.92)',
        edge: '#0f172a',
        edgeWidth: 0.6,
      });
      if (isSC) {
        const pA = project((gx0 + gx1) * 0.5, (gy0 + gy1) * 0.5, zPlinth + 0.175 * s, m);
        const pB = project((gx0 + gx1) * 0.5, (gy0 + gy1) * 0.5, zPlinth + 0.245 * s, m);
        ctx.beginPath();
        ctx.moveTo(pA.x, pA.y);
        ctx.lineTo(pB.x, pB.y);
        ctx.strokeStyle = '#67e8f9';
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }
      ctx.restore();
    }

    const arrowPos = project(
      cx + (dir === 'W' ? -0.34 : dir === 'E' ? 0.34 : 0),
      cy + (dir === 'N' ? -0.34 : dir === 'S' ? 0.34 : 0),
      zRoofTop + 0.055 * s,
      m
    );
    ctx.save();
    ctx.font = '800 9px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = col;
    ctx.fillText(isEntrance ? '▼ IN' : '▲ OUT', arrowPos.x, arrowPos.y);
    ctx.restore();
  };

  drawPortalBay(term.entrance, true);
  drawPortalBay(term.exit, false);

  drawPrismBox(ctx, bx0 - 0.03, by0 - 0.03, bx1 + 0.03, by1 + 0.03, zCubeTop, zRoofTop, m, {
    top: '#94a3b8',
    sideA: '#475569',
    sideB: '#334155',
    edge: '#e2e8f0',
    topEdge: isLinked ? '#34d399' : '#f8fafc',
    edgeWidth: 1.1,
    topEdgeWidth: isLinked ? 1.6 : 1.3,
  });

  const mid = project((bx0 + bx1) * 0.5, (by0 + by1) * 0.5, zRoofTop + 0.09 * s, m);
  const badgeText = `${isLinked ? 'Linked · ' : ''}${term.label || (isSC ? 'SC Term.' : 'Bus Term.')}`;
  ctx.save();
  ctx.font = '700 8.5px Inter, sans-serif';
  const tw = ctx.measureText(badgeText).width + 10;
  ctx.fillStyle = 'rgba(9, 14, 24, 0.84)';
  ctx.strokeStyle = isLinked ? '#34d399' : 'rgba(148, 163, 184, 0.55)';
  ctx.lineWidth = 1.0;
  ctx.beginPath();
  ctx.roundRect(mid.x - tw * 0.5, mid.y - 8, tw, 16, 4);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = isLinked ? '#6ee7b7' : '#e2e8f0';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(badgeText, mid.x, mid.y + 0.5);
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
