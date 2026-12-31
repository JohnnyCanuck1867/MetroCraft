import { CutawayState, CutawayTerminal, CutawayTerminalThreshold } from './cutawayTypes';
import { getPlatformTilesLocal, getPlatformsOn, ptKey } from './cutawayRules';
import { CutawayMetrics, drawPoly, drawPrismBox, project } from './cutawayPrimitives';

export function drawHeadhouse(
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

export function drawAdjoiningTerminal(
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
