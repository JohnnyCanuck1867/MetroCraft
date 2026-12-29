'use strict';

function drawTierObjects(tier, m, platValidations, corrValidations) {
  const gz = tierZ(tier, m);
  const items = [];

  if (tier === 0) {
    items.push({ kind: 'headhouse', ry: tileCenterRy(3, 3, m) + 0.02 });
    const terms = (ctxPayload && ctxPayload.surface && ctxPayload.surface.adjoiningTerminals) || [];
    for (const term of terms) {
      const cx = term.tiles.reduce((acc, t) => acc + t[0], 0) / term.tiles.length;
      const cy = term.tiles.reduce((acc, t) => acc + t[1], 0) / term.tiles.length;
      items.push({ kind: 'terminal', data: term, ry: tileCenterRy(cx, cy, m) + 0.018 });
    }
  }
  for (const s of state.shafts) {
    if (s.tier === tier) items.push({ kind: 'shaft', data: s, ry: tileCenterRy(s.x, s.y, m) + 0.01 });
  }
  for (const c of state.corridors) {
    if (c.tier === tier) items.push({ kind: 'corridor', data: c, ry: tileCenterRy(c.x, c.y, m) + 0.005 });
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
    if (item.kind === 'headhouse') drawHeadhouse(gz, m);
    else if (item.kind === 'terminal') drawAdjoiningTerminal(item.data, gz, m);
    else if (item.kind === 'shaft') drawShaftBlock(item.data, gz, m);
    else if (item.kind === 'corridor') drawCorridorBlock(item.data, gz, m, corrValidations.get(item.data.id));
    else if (item.kind === 'platform') drawPlatformBlock(item.data, gz, m, platValidations.get(item.data.id));
    else if (item.kind === 'retail') drawRetailBayPod(item.data, gz, m);
    else if (item.kind === 'washroom') drawWashroomPod(item.data, gz, m);
  }
}

function drawHeadhouse(gz, m) {
  const s = m.explode;
  const hasPlatformUnder = getPlatformsOn(0).some(p => getPlatformTiles(p).some(t => t[0] === 3 && t[1] === 3));
  const zBase = hasPlatformUnder ? gz + 0.20 * s : gz;
  const zPlinth = zBase + 0.05 * s;
  const zCubeTop = zBase + 0.43 * s;
  const zRoofTop = zBase + 0.50 * s;
  const zDoorTop = zPlinth + 0.24 * s;

  if (hasPlatformUnder) {
    for (const [px, py] of [[3.06, 3.06], [3.86, 3.06], [3.86, 3.86], [3.06, 3.86]]) {
      drawPrismBox(px, py, px + 0.08, py + 0.08, gz, zBase, m, {
        top: '#475569', sideA: '#334155', sideB: '#1e293b', edge: '#94a3b8', edgeWidth: 0.8
      });
    }
  } else {
    drawPrismBox(3.01, 3.01, 3.99, 3.99, gz, zPlinth, m, {
      top: '#64748b', sideA: '#334155', sideB: '#1e293b', edge: '#94a3b8', topEdge: '#cbd5e1', edgeWidth: 0.9
    });
    drawPrismBox(3.22, 3.99, 3.78, 4.09, gz, gz + 0.025 * s, m, {
      top: '#94a3b8', sideA: '#475569', sideB: '#334155', edge: '#cbd5e1', edgeWidth: 0.8
    });
    drawPrismBox(2.91, 3.22, 3.01, 3.78, gz, gz + 0.025 * s, m, {
      top: '#94a3b8', sideA: '#475569', sideB: '#334155', edge: '#cbd5e1', edgeWidth: 0.8
    });
  }

  const bx0 = 3.10, by0 = 3.10, bx1 = 3.90, by1 = 3.90;
  drawPrismBox(bx0, by0, bx1, by1, zPlinth, zCubeTop, m, {
    top: '#64748b', sideA: '#475569', sideB: '#334155',
    edge: '#cbd5e1', topEdge: '#e2e8f0', edgeWidth: 1.2, topEdgeWidth: 1.2
  });

  const drawSubwayPortal = (side) => {
    const isSouth = side === 'S';
    const p0 = isSouth ? [3.23, by1] : [bx0, 3.23];
    const p1 = isSouth ? [3.77, by1] : [bx0, 3.77];

    drawPoly([
      project(p0[0], p0[1], zPlinth, m),
      project(p1[0], p1[1], zPlinth, m),
      project(p1[0], p1[1], zDoorTop, m),
      project(p0[0], p0[1], zDoorTop, m)
    ], '#05080f', '#94a3b8', 1.2);

    const l0 = project(p0[0] + (isSouth ? 0.03 : 0), p0[1] + (isSouth ? 0 : 0.03), zDoorTop - 0.025 * s, m);
    const l1 = project(p1[0] - (isSouth ? 0.03 : 0), p1[1] - (isSouth ? 0 : 0.03), zDoorTop - 0.025 * s, m);
    ctx.beginPath(); ctx.moveTo(l0.x, l0.y); ctx.lineTo(l1.x, l1.y);
    ctx.strokeStyle = '#fde047'; ctx.lineWidth = 2.0; ctx.stroke();

    for (let i = 0; i < 4; i++) {
      const frac = i / 4;
      const szTop = zPlinth + (0.08 - i * 0.02) * s;
      const szBot = szTop - 0.02 * s;
      const inset = 0.04 + frac * 0.06;
      const sa = isSouth ? [3.25 + inset * 0.4, by1] : [bx0, 3.25 + inset * 0.4];
      const sb = isSouth ? [3.75 - inset * 0.4, by1] : [bx0, 3.75 - inset * 0.4];
      drawPoly([
        project(sa[0], sa[1], szBot, m),
        project(sb[0], sb[1], szBot, m),
        project(sb[0], sb[1], szTop, m),
        project(sa[0], sa[1], szTop, m)
      ], i % 2 === 0 ? '#64748b' : '#475569', '#94a3b8', 0.6);
    }

    const hBot = project(3.5, isSouth ? by1 : bx0, zPlinth, m);
    const hTop = project(3.5, isSouth ? by1 : bx0, zPlinth + 0.11 * s, m);
    ctx.beginPath(); ctx.moveTo(hBot.x, hBot.y); ctx.lineTo(hTop.x, hTop.y);
    ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 1.4; ctx.stroke();

    if (isSouth) {
      drawPrismBox(3.18, by1, 3.82, by1 + 0.12, zDoorTop, zDoorTop + 0.065 * s, m, {
        top: '#64748b', sideA: '#334155', sideB: '#0f172a', edge: '#facc15', topEdge: '#e2e8f0', edgeWidth: 1.2
      });
      const sA = project(3.22, by1 + 0.121, zDoorTop + 0.032 * s, m);
      const sB = project(3.78, by1 + 0.121, zDoorTop + 0.032 * s, m);
      ctx.beginPath(); ctx.moveTo(sA.x, sA.y); ctx.lineTo(sB.x, sB.y);
      ctx.strokeStyle = '#facc15'; ctx.lineWidth = 2.6; ctx.stroke();
    } else {
      drawPrismBox(bx0 - 0.12, 3.18, bx0, 3.82, zDoorTop, zDoorTop + 0.065 * s, m, {
        top: '#64748b', sideA: '#0f172a', sideB: '#334155', edge: '#facc15', topEdge: '#e2e8f0', edgeWidth: 1.2
      });
      const sA = project(bx0 - 0.121, 3.22, zDoorTop + 0.032 * s, m);
      const sB = project(bx0 - 0.121, 3.78, zDoorTop + 0.032 * s, m);
      ctx.beginPath(); ctx.moveTo(sA.x, sA.y); ctx.lineTo(sB.x, sB.y);
      ctx.strokeStyle = '#facc15'; ctx.lineWidth = 2.6; ctx.stroke();
    }
  };

  const drawSideWindows = (side) => {
    const isEast = side === 'E';
    const wZ0 = zPlinth + 0.10 * s;
    const wZ1 = zCubeTop - 0.09 * s;
    for (const [a, b] of [[3.18, 3.46], [3.54, 3.82]]) {
      const p0 = isEast ? [bx1, a] : [a, by0];
      const p1 = isEast ? [bx1, b] : [b, by0];
      drawPoly([
        project(p0[0], p0[1], wZ0, m),
        project(p1[0], p1[1], wZ0, m),
        project(p1[0], p1[1], wZ1, m),
        project(p0[0], p0[1], wZ1, m)
      ], 'rgba(56, 189, 248, 0.34)', '#94a3b8', 1.0);
    }
  };

  const southVis = (0 * m.sinY + 1 * m.cosY) >= -0.001;
  const westVis  = (-1 * m.sinY + 0 * m.cosY) >= -0.001;
  const eastVis  = (1 * m.sinY + 0 * m.cosY) >= -0.001;
  const northVis = (0 * m.sinY - 1 * m.cosY) >= -0.001;

  if (eastVis)  drawSideWindows('E');
  if (northVis) drawSideWindows('N');
  if (southVis) drawSubwayPortal('S');
  if (westVis)  drawSubwayPortal('W');

  drawPrismBox(3.01, 3.01, 3.99, 3.99, zCubeTop, zRoofTop, m, {
    top: '#94a3b8', sideA: '#475569', sideB: '#334155',
    edge: '#e2e8f0', topEdge: '#f8fafc', edgeWidth: 1.2, topEdgeWidth: 1.4
  });

  const zPentTop = zRoofTop + 0.08 * s;
  drawPrismBox(3.28, 3.28, 3.72, 3.72, zRoofTop, zPentTop, m, {
    top: '#0f172a', sideA: '#1e293b', sideB: '#0f172a',
    edge: '#22d3ee', topEdge: '#38bdf8', edgeWidth: 1.2, topEdgeWidth: 1.3
  });

  const roofLbl = project(3.5, 3.5, zPentTop + 0.015 * s, m);
  ctx.save();
  ctx.font = '900 10px Inter, sans-serif';
  ctx.fillStyle = '#facc15';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('M', roofLbl.x, roofLbl.y);
  ctx.restore();

  drawPrismBox(2.96, 3.95, 3.06, 4.05, gz, gz + 0.34 * s, m, {
    top: '#facc15', sideA: '#0f172a', sideB: '#1e293b', edge: '#facc15', edgeWidth: 1.0
  });
}

function drawAdjoiningTerminal(term, gz, m) {
  if (!term || !term.tiles || !term.tiles.length) return;
  const s = m.explode;
  const isSC = term.mode === 'streetcar';
  const accent = isSC ? '#22d3ee' : '#38bdf8';

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [tx, ty] of term.tiles) {
    if (tx < minX) minX = tx; if (tx > maxX) maxX = tx;
    if (ty < minY) minY = ty; if (ty > maxY) maxY = ty;
  }

  const termKeySet = new Set(term.tiles.map(t => key(t[0], t[1])));
  const touchesHeadhouse = term.tiles.some(([tx, ty]) => Math.abs(tx - 3) + Math.abs(ty - 3) === 1);
  const touchesStationInfra =
    state.platforms.some(p => (p.tier === 0 || p.tier === -1) && getPlatformTiles(p).some(([px, py]) => termKeySet.has(key(px, py)))) ||
    state.corridors.some(c => (c.tier === 0 || c.tier === -1) && termKeySet.has(key(c.x, c.y)));
  const isLinked = touchesHeadhouse || touchesStationInfra;

  // Match headhouse elevations so adjoining terminal reads as one continuous complex
  const zPlinth = gz + 0.05 * s;
  const zCubeTop = gz + 0.43 * s;
  const zRoofTop = gz + 0.50 * s;
  const zDoorTop = zPlinth + 0.30 * s;

  const bx0 = minX + 0.05, by0 = minY + 0.05, bx1 = maxX + 0.95, by1 = maxY + 0.95;

  // Shared plinth & continuous canopy bridge onto headhouse [3,3]
  drawPrismBox(minX + 0.01, minY + 0.01, maxX + 0.99, maxY + 0.99, gz, zPlinth, m, {
    top: '#64748b', sideA: '#334155', sideB: '#1e293b', edge: isLinked ? accent : '#94a3b8', topEdge: '#cbd5e1', edgeWidth: 0.9
  });
  if (touchesHeadhouse) {
    const seamY = maxY + 1 === 3 ? 3 : (minY === 4 ? 4 : null);
    const seamX = maxX + 1 === 3 ? 3 : (minX === 4 ? 4 : null);
    if (seamY !== null) {
      const lx0 = Math.max(minX, 3) + 0.06, lx1 = Math.min(maxX + 1, 4) - 0.06;
      drawPrismBox(lx0, seamY - 0.16, lx1, seamY + 0.16, zPlinth, zCubeTop, m, {
        top: '#64748b', sideA: '#475569', sideB: '#334155', edge: '#cbd5e1', edgeWidth: 1.0
      });
      drawPrismBox(lx0 - 0.02, seamY - 0.16, lx1 + 0.02, seamY + 0.16, zCubeTop, zRoofTop, m, {
        top: '#94a3b8', sideA: '#475569', sideB: '#334155', edge: '#e2e8f0', topEdge: '#34d399', edgeWidth: 1.1, topEdgeWidth: 1.8
      });
    } else if (seamX !== null) {
      const ly0 = Math.max(minY, 3) + 0.06, ly1 = Math.min(maxY + 1, 4) - 0.06;
      drawPrismBox(seamX - 0.16, ly0, seamX + 0.16, ly1, zPlinth, zCubeTop, m, {
        top: '#64748b', sideA: '#475569', sideB: '#334155', edge: '#cbd5e1', edgeWidth: 1.0
      });
      drawPrismBox(seamX - 0.16, ly0 - 0.02, seamX + 0.16, ly1 + 0.02, zCubeTop, zRoofTop, m, {
        top: '#94a3b8', sideA: '#475569', sideB: '#334155', edge: '#e2e8f0', topEdge: '#34d399', edgeWidth: 1.1, topEdgeWidth: 1.8
      });
    }
  }

  // Main terminal mass
  drawPrismBox(bx0, by0, bx1, by1, zPlinth, zCubeTop, m, {
    top: '#64748b', sideA: '#475569', sideB: '#334155',
    edge: '#cbd5e1', topEdge: '#e2e8f0', edgeWidth: 1.1, topEdgeWidth: 1.2
  });

  // Tall dark entrance/exit portal bays + 3D translucent ghost vehicles + roof arrows
  const drawPortalBay = (port, isEntrance) => {
    if (!port) return;
    const dir = port.dir || 'N';
    const vis =
      dir === 'S' ? (1 * m.cosY) >= -0.001 :
      dir === 'N' ? (-1 * m.cosY) >= -0.001 :
      dir === 'E' ? (1 * m.sinY) >= -0.001 :
                    (-1 * m.sinY) >= -0.001;
    const col = isEntrance ? '#4ade80' : '#38bdf8';
    const px = port.x, py = port.y;
    const half = 0.34;
    const cx = px + 0.5, cy = py + 0.5;

    if (vis) {
      let a, b;
      if (dir === 'N') { a = [cx - half, by0]; b = [cx + half, by0]; }
      else if (dir === 'S') { a = [cx - half, by1]; b = [cx + half, by1]; }
      else if (dir === 'W') { a = [bx0, cy - half]; b = [bx0, cy + half]; }
      else { a = [bx1, cy - half]; b = [bx1, cy + half]; }

      drawPoly([
        project(a[0], a[1], zPlinth, m),
        project(b[0], b[1], zPlinth, m),
        project(b[0], b[1], zDoorTop, m),
        project(a[0], a[1], zDoorTop, m)
      ], '#05080f', '#94a3b8', 1.2);

      // Glowing header bar at top of bay
      const ha = project(a[0], a[1], zDoorTop + 0.015 * s, m);
      const hb = project(b[0], b[1], zDoorTop + 0.015 * s, m);
      ctx.beginPath(); ctx.moveTo(ha.x, ha.y); ctx.lineTo(hb.x, hb.y);
      ctx.strokeStyle = col; ctx.lineWidth = 2.1; ctx.stroke();

      // Translucent 3D boxy ghost bus / streetcar aligned along entrance -> exit axis
      let gx0, gy0, gx1, gy1;
      if (dir === 'N') { gx0 = cx - 0.16; gx1 = cx + 0.16; gy0 = by0 - 0.28; gy1 = by0 + 0.24; }
      else if (dir === 'S') { gx0 = cx - 0.16; gx1 = cx + 0.16; gy0 = by1 - 0.24; gy1 = by1 + 0.28; }
      else if (dir === 'W') { gx0 = bx0 - 0.28; gx1 = bx0 + 0.24; gy0 = cy - 0.16; gy1 = cy + 0.16; }
      else { gx0 = bx1 - 0.24; gx1 = bx1 + 0.28; gy0 = cy - 0.16; gy1 = cy + 0.16; }

      ctx.save();
      ctx.globalAlpha *= 0.44;
      const bodyCol = isSC ? '#22d3ee' : '#e2e8f0';
      const sideCol = isSC ? '#0e7490' : '#94a3b8';
      drawPrismBox(gx0, gy0, gx1, gy1, zPlinth + 0.025 * s, zPlinth + 0.175 * s, m, {
        top: bodyCol, sideA: sideCol, sideB: '#475569', edge: bodyCol, topEdge: '#f8fafc', edgeWidth: 0.9
      });
      // Subtle dark windshield cap on nose
      drawPrismBox(gx0 + 0.03, gy0 + 0.03, gx1 - 0.03, gy1 - 0.03, zPlinth + 0.11 * s, zPlinth + 0.155 * s, m, {
        top: 'rgba(15, 23, 42, 0.55)', sideA: 'rgba(15, 23, 42, 0.85)', sideB: 'rgba(15, 23, 42, 0.92)', edge: '#0f172a', edgeWidth: 0.6
      });
      if (isSC) {
        const pA = project((gx0 + gx1) * 0.5, (gy0 + gy1) * 0.5, zPlinth + 0.175 * s, m);
        const pB = project((gx0 + gx1) * 0.5, (gy0 + gy1) * 0.5, zPlinth + 0.245 * s, m);
        ctx.beginPath(); ctx.moveTo(pA.x, pA.y); ctx.lineTo(pB.x, pB.y);
        ctx.strokeStyle = '#67e8f9'; ctx.lineWidth = 1.4; ctx.stroke();
      }
      ctx.restore();
    }

    // Small directional roof arrow hovering near the roofline edge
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

  // Matching flat concrete parapet roof slab
  drawPrismBox(bx0 - 0.03, by0 - 0.03, bx1 + 0.03, by1 + 0.03, zCubeTop, zRoofTop, m, {
    top: '#94a3b8', sideA: '#475569', sideB: '#334155',
    edge: '#e2e8f0', topEdge: isLinked ? '#34d399' : '#f8fafc', edgeWidth: 1.1, topEdgeWidth: isLinked ? 1.6 : 1.3
  });

  // Roof badge: Linked · Bus/SC Term.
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

function drawShaftBlock(s, gz, m) {
  const isSel = state.selectedId === s.id;
  const h = 0.24 * m.explode;
  const topPoly = drawPrismBox(s.x + 0.14, s.y + 0.14, s.x + 0.86, s.y + 0.86, gz, gz + h, m, {
    top: isSel ? '#1e3a5f' : '#172554',
    sideA: '#1e293b',
    sideB: '#0f172a',
    edge: isSel ? '#38bdf8' : (s.built ? '#e2e8f0' : '#f97316'),
    topEdge: isSel ? '#ffffff' : (s.built ? '#e2e8f0' : '#93c5fd'),
    topEdgeWidth: isSel ? 2.2 : 1.3
  });

  const c0 = topPoly[0], c1 = topPoly[1], c2 = topPoly[2], c3 = topPoly[3];
  ctx.beginPath();
  ctx.moveTo(c0.x, c0.y); ctx.lineTo(c2.x, c2.y);
  ctx.moveTo(c1.x, c1.y); ctx.lineTo(c3.x, c3.y);
  ctx.strokeStyle = 'rgba(147, 197, 253, 0.55)';
  ctx.lineWidth = 1.0;
  ctx.stroke();

  const lbl = project(s.x + 0.5, s.y + 0.5, gz + h + 0.02, m);
  ctx.save();
  ctx.font = '700 8px Inter, sans-serif';
  ctx.fillStyle = '#e0f2fe';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('ELEV', lbl.x, lbl.y - 10);
  ctx.restore();

  hitRegions.push({ type: 'shaft', id: s.id, tier: s.tier, poly: topPoly });
}

function drawCorridorBlock(c, gz, m, validation) {
  const isSel = state.selectedId === c.id;
  const isInvalid = !validation || !validation.valid;
  const h = 0.08 * m.explode;
  const outerCol = isInvalid ? '#ef4444' : (c.built ? 'rgba(226, 232, 240, 0.85)' : '#f97316');

  const baseRect = [
    project(c.x + 0.08, c.y + 0.08, gz, m),
    project(c.x + 0.92, c.y + 0.08, gz, m),
    project(c.x + 0.92, c.y + 0.92, gz, m),
    project(c.x + 0.08, c.y + 0.92, gz, m)
  ];

  ctx.save();
  ctx.lineJoin = 'round';
  drawPoly(baseRect, null, outerCol, c.built ? 4.4 : 5.2);
  drawPoly(baseRect, null, '#090d14', 2.8);
  drawPoly(baseRect, null, isInvalid ? '#ef4444' : '#34d399', 1.4);
  ctx.restore();

  const topPoly = drawPrismBox(c.x + 0.14, c.y + 0.14, c.x + 0.86, c.y + 0.86, gz, gz + h, m, {
    top: isInvalid ? 'rgba(185, 28, 28, 0.65)' : (isSel ? 'rgba(16, 185, 129, 0.56)' : 'rgba(6, 95, 70, 0.56)'),
    sideA: isInvalid ? '#7f1d1d' : '#065f46',
    sideB: isInvalid ? '#450a0a' : '#022c22',
    edge: isInvalid ? '#ef4444' : '#34d399',
    topEdge: isSel ? '#ffffff' : (isInvalid ? '#fca5a5' : '#6ee7b7'),
    topEdgeWidth: isSel ? 2.0 : 1.1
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

function drawRetailBayPod(r, gz, m) {
  const isSel = state.selectedId === r.id;
  const isSurface = r.tier === 0;
  const hasPlatformUnder = isSurface && getPlatformsOn(0).some(p => getPlatformTiles(p).some(t => t[0] === 3 && t[1] === 3));
  const zBase = isSurface ? (hasPlatformUnder ? gz + 0.78 * m.explode : gz + 0.51 * m.explode) : gz;
  const h = 0.20 * m.explode;
  const x0 = isSurface ? 3.08 : r.x + 0.16;
  const y0 = isSurface ? 3.08 : r.y + 0.16;
  const x1 = isSurface ? 3.44 : r.x + 0.84;
  const y1 = isSurface ? 3.44 : r.y + 0.84;

  const topPoly = drawPrismBox(x0, y0, x1, y1, zBase, zBase + h, m, {
    top: r.built ? '#92400e' : '#b45309',
    sideA: '#78350f',
    sideB: '#451a03',
    edge: r.built ? '#e2e8f0' : '#f97316',
    topEdge: isSel ? '#ffffff' : '#fde68a',
    topEdgeWidth: isSel ? 2.2 : 1.3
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

function drawWashroomPod(w, gz, m) {
  const isSel = state.selectedId === w.id;
  const isSurface = w.tier === 0;
  const hasPlatformUnder = isSurface && getPlatformsOn(0).some(p => getPlatformTiles(p).some(t => t[0] === 3 && t[1] === 3));
  // Surface WC sits neatly atop headhouse roof opposite L0 Shop; platform-tier WC floats cleanly on platform centre mezzanine
  const zBase = isSurface ? (hasPlatformUnder ? gz + 0.78 * m.explode : gz + 0.51 * m.explode) : gz + 0.18 * m.explode;
  const h = 0.18 * m.explode;
  const x0 = isSurface ? 3.56 : w.x + 0.24;
  const y0 = isSurface ? 3.56 : w.y + 0.24;
  const x1 = isSurface ? 3.92 : w.x + 0.76;
  const y1 = isSurface ? 3.92 : w.y + 0.76;

  const topPoly = drawPrismBox(x0, y0, x1, y1, zBase, zBase + h, m, {
    top: '#0e7490',
    sideA: '#155e75',
    sideB: '#164e63',
    edge: w.built ? '#e2e8f0' : '#f97316',
    topEdge: isSel ? '#ffffff' : '#67e8f9',
    topEdgeWidth: isSel ? 2.2 : 1.3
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

function drawPlatformBlock(p, gz, m, validation) {
  const isSel = state.selectedId === p.id;
  const isInvalid = !validation.valid;
  const isLRT = p.mode === 'LRT';
  const layout = p.layout || 'side';

  const modeCol = isInvalid ? '#ef4444' : (isLRT ? '#22d3ee' : '#facc15');
  const pad = 0.04;
  const x0 = p.x + pad;
  const y0 = p.y + pad;
  const x1 = p.x + (p.orientation === 'H' ? 3 : 1) - pad;
  const y1 = p.y + (p.orientation === 'V' ? 3 : 1) - pad;

  const baseRect = [
    project(x0, y0, gz, m),
    project(x1, y0, gz, m),
    project(x1, y1, gz, m),
    project(x0, y1, gz, m)
  ];
  const baseFill = isInvalid ? 'rgba(127, 29, 29, 0.34)' : 'rgba(10, 15, 24, 0.58)';

  // Base fill first
  drawPoly(baseRect, baseFill, null);

  // Layered outer halo + 1px dark gap + inner mode border
  ctx.save();
  ctx.lineJoin = 'round';
  if (isSel) {
    ctx.shadowColor = isInvalid ? '#ef4444' : (p.built ? '#e2e8f0' : '#f97316');
    ctx.shadowBlur = 10;
  }
  if (isInvalid) {
    drawPoly(baseRect, null, '#ef4444', 3.0);
  } else {
    const outerStroke = p.built ? 'rgba(226, 232, 240, 0.90)' : '#f97316';
    if (!p.built && !p.confirmed) ctx.setLineDash([6, 3]);
    drawPoly(baseRect, null, outerStroke, p.built ? 6.6 : 7.6);
    ctx.setLineDash([]);
    ctx.shadowBlur = 0;
    // 1px+ dark separator gap so construction orange cleanly separates from Subway yellow
    drawPoly(baseRect, null, '#090d14', 4.6);
    // Inner mode colour stroke
    drawPoly(baseRect, null, modeCol, isSel ? 2.5 : 2.1);
  }
  ctx.restore();

  const zBed = gz + 0.006;
  const drawRailBedStrip = (vStart, vEnd, tokenVs) => {
    const [bx0, by0] = localToGrid(p, 0.07, vStart);
    const [bx1, by1] = localToGrid(p, 2.93, vStart);
    const [bx2, by2] = localToGrid(p, 2.93, vEnd);
    const [bx3, by3] = localToGrid(p, 0.07, vEnd);
    drawPoly(
      [
        project(bx0, by0, zBed, m),
        project(bx1, by1, zBed, m),
        project(bx2, by2, zBed, m),
        project(bx3, by3, zBed, m)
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
  const hWall = (isLRT ? 0.21 : 0.30) * m.explode;

  const platColors = isInvalid
    ? { top: 'rgba(185, 28, 28, 0.72)', sideA: '#7f1d1d', sideB: '#450a0a', edge: '#ef4444', topEdge: '#fca5a5', edgeWidth: 1.0, topEdgeWidth: 1.3 }
    : (isLRT
        ? { top: '#64748b', sideA: '#334155', sideB: '#1e293b', edge: 'rgba(34, 211, 238, 0.55)', topEdge: '#22d3ee', edgeWidth: 0.9, topEdgeWidth: 1.2 }
        : { top: '#525e70', sideA: '#1e293b', sideB: '#0f172a', edge: 'rgba(250, 204, 21, 0.65)', topEdge: '#facc15', edgeWidth: 1.1, topEdgeWidth: 1.4 });

  const wallColors = isInvalid
    ? { top: '#991b1b', sideA: '#7f1d1d', sideB: '#450a0a', edge: '#ef4444', topEdge: '#fca5a5', edgeWidth: 0.9, topEdgeWidth: 1.1 }
    : { top: '#475569', sideA: '#334155', sideB: '#1e293b', edge: 'rgba(148, 163, 184, 0.45)', topEdge: modeCol, edgeWidth: 0.8, topEdgeWidth: 1.3 };

  const parts = [];

  if (drawFarSideWall) {
    const wv0 = farIsLow ? 0.04 : 0.91;
    const wv1 = farIsLow ? 0.09 : 0.96;
    const [wx, wy] = localToGrid(p, 1.5, (wv0 + wv1) * 0.5);
    parts.push({ kind: 'wall', v0: wv0, v1: wv1, ry: pointRy(wx, wy, m) - 0.01 });
  }

  if (layout === 'side') {
    for (const [pv0, pv1] of [[0.09, 0.30], [0.70, 0.91]]) {
      const [px, py] = localToGrid(p, 1.5, (pv0 + pv1) * 0.5);
      parts.push({ kind: 'deck', v0: pv0, v1: pv1, ry: pointRy(px, py, m) });
    }
  } else {
    const [px, py] = localToGrid(p, 1.5, 0.50);
    parts.push({ kind: 'deck', v0: 0.32, v1: 0.68, ry: pointRy(px, py, m) });
  }

  parts.sort((a, b) => a.ry - b.ry);

  for (const part of parts) {
    if (part.kind === 'wall') {
      drawLocalBox(p, 0.06, part.v0, 2.94, part.v1, gz, gz + hWall, m, wallColors);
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

      for (const bu of [1.0, 2.0]) {
        const [bx, by] = localToGrid(p, bu, vInner);
        const bp0 = project(bx, by, gz + 0.02, m);
        const bp1 = project(bx, by, gz + hWall - 0.01, m);
        ctx.beginPath();
        ctx.moveTo(bp0.x, bp0.y);
        ctx.lineTo(bp1.x, bp1.y);
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.36)';
        ctx.lineWidth = 0.9;
        ctx.stroke();
      }
    } else {
      drawLocalBox(p, 0.09, part.v0, 2.91, part.v1, gz + 0.01, gz + hPlat, m, platColors);
    }
  }

  if (drawFarSideWall) {
    const vNear = farIsLow ? 0.95 : 0.05;
    const [nx0, ny0] = localToGrid(p, 0.06, vNear);
    const [nx1, ny1] = localToGrid(p, 2.94, vNear);
    const np0 = project(nx0, ny0, gz + hWall, m);
    const np1 = project(nx1, ny1, gz + hWall, m);
    const nb0 = project(nx0, ny0, gz, m);
    const nb1 = project(nx1, ny1, gz, m);
    ctx.save();
    ctx.setLineDash([2, 3]);
    ctx.strokeStyle = isInvalid ? 'rgba(239, 68, 68, 0.45)' : 'rgba(148, 163, 184, 0.28)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(nb0.x, nb0.y); ctx.lineTo(np0.x, np0.y);
    ctx.moveTo(nb1.x, nb1.y); ctx.lineTo(np1.x, np1.y);
    ctx.moveTo(np0.x, np0.y); ctx.lineTo(np1.x, np1.y);
    ctx.stroke();
    ctx.restore();
  }

  if (validation.aligned) {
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

function drawTierBadge(tier, m, alpha) {
  const gz = tierZ(tier, m);
  const corners = [
    project(0, 0, gz, m),
    project(GRID, 0, gz, m),
    project(GRID, GRID, gz, m),
    project(0, GRID, gz, m)
  ];
  corners.sort((a, b) => a.x - b.x);
  const anchor = corners[0];
  const bx = Math.max(18, Math.min(vw - 18, anchor.x - 22));
  const by = anchor.y;

  const meta = TIER_META[String(tier)];
  const active = isLayerActive(tier);

  ctx.save();
  ctx.globalAlpha = Math.max(0.35, alpha);
  const w = 28, h = 18;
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
      { x: bx - 16, y: by + 11 }
    ]
  });
}

function drawAnchorHighlights(m, platValidations) {
  const sel = getSelectedItem();
  if (!sel || state.selectedType !== 'platform') return;

  const anchors = getValidAnchorTiles(sel.tier);
  const srcTier = getAnchorSourceTier(sel.tier);
  const srcZ = tierZ(srcTier, m);
  const dstZ = tierZ(sel.tier, m);

  ctx.save();
  for (const [ax, ay] of anchors) {
    const pts = [
      project(ax + 0.14, ay + 0.14, srcZ + 0.02, m),
      project(ax + 0.86, ay + 0.14, srcZ + 0.02, m),
      project(ax + 0.86, ay + 0.86, srcZ + 0.02, m),
      project(ax + 0.14, ay + 0.86, srcZ + 0.02, m)
    ];
    drawPoly(pts, 'rgba(52, 211, 153, 0.14)', 'rgba(52, 211, 153, 0.58)', 1.2);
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

function drawNorthArrow(m) {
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

  drawPoly([tip, right, base, left], 'rgba(34, 211, 238, 0.88)', '#e0f2fe', 0.9);

  const lx = Math.max(12, Math.min(vw - 12, lbl.x));
  const ly = Math.max(96, Math.min(vh - 96, lbl.y));
  ctx.font = '800 10.5px Inter, sans-serif';
  ctx.fillStyle = '#e0f2fe';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('N', lx, ly);
  ctx.restore();
}

function drawTooltipBadge(anchor, text) {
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
}

function drawInvalidTooltips(m, platValidations, corrValidations) {
  for (const p of state.platforms) {
    const val = platValidations.get(p.id);
    if (!val || val.valid) continue;
    const gz = tierZ(p.tier, m);
    const cx = p.x + (p.orientation === 'H' ? 1.5 : 0.5);
    const cy = p.y + (p.orientation === 'V' ? 1.5 : 0.5);
    const anchor = project(cx, cy, gz + 0.36 * m.explode, m);
    drawTooltipBadge(anchor, val.reason);
  }
  for (const c of state.corridors) {
    const val = corrValidations.get(c.id);
    if (!val || val.valid) continue;
    const gz = tierZ(c.tier, m);
    const anchor = project(c.x + 0.5, c.y + 0.5, gz + 0.22 * m.explode, m);
    drawTooltipBadge(anchor, val.reason);
  }
}

