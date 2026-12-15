import {
  DEPOT_SPECS,
  GameState,
  ProjectConstructionState,
  TILE_SIZE,
  isInfraOperational,
} from '../../types/game';
import { drawOrangeHatchRect, getItemConstructionState } from './constructionOverlay';
import {
  CameraState,
  RenderBounds,
  RenderOptions,
  getPortalOverlayGhostTier,
  hexToRgba,
  tileToWorldCenter,
} from './renderUtils';

export function renderStationsAndDepots(
  ctx: CanvasRenderingContext2D,
  gameState: GameState,
  cam: CameraState,
  opts: RenderOptions,
  bounds: RenderBounds
): void {
  const { minX, maxX, minY, maxY } = bounds;

  // 9. Render Multi-Tile Depots / Carhouses / Rail Yards
  for (const dep of gameState.depots) {
    const dw = dep.w || 2;
    const dh = dep.h || 2;
    if (dep.x + dw < minX || dep.x > maxX || dep.y + dh < minY || dep.y > maxY) continue;
    const px = dep.x * TILE_SIZE;
    const py = dep.y * TILE_SIZE;
    const pw = dw * TILE_SIZE;
    const ph = dh * TILE_SIZE;
    const depState = getItemConstructionState(dep);

    ctx.save();
    if (depState === 'draft') ctx.globalAlpha = 0.56;
    ctx.fillStyle = dep.specId.startsWith('bus')
      ? '#059669'
      : dep.specId.startsWith('sc')
      ? '#d97706'
      : dep.specId.startsWith('lrt')
      ? '#ea580c'
      : '#dc2626';
    ctx.strokeStyle =
      depState === 'under_construction'
        ? '#fb923c'
        : opts.focusedDivisionId === dep.id
        ? '#facc15'
        : '#ffffff';
    ctx.lineWidth = 2;
    ctx.fillRect(px + 2, py + 2, pw - 4, ph - 4);
    ctx.strokeRect(px + 2, py + 2, pw - 4, ph - 4);
    if (depState === 'under_construction') {
      drawOrangeHatchRect(ctx, px + 2, py + 2, pw - 4, ph - 4);
    }

    const cat = DEPOT_SPECS[dep.specId]?.category;
    const isRailDepot = cat !== 'bus' && !dep.specId.startsWith('bus');

    // Render yard ladder rails inside rail depots + bright lead-in track rails entering depot parcel
    if (isRailDepot) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
      ctx.lineWidth = 1.4;
      for (let row = 0; row < 3; row++) {
        const ly = py + 8 + ((ph - 16) * (row + 0.5)) / 3;
        ctx.beginPath();
        ctx.moveTo(px + 6, ly);
        ctx.lineTo(px + pw - 6, ly);
        ctx.stroke();
      }

      // Draw explicit connecting track segments entering this rail depot parcel
      const insideTracks = gameState.tracks.filter(
        (t) =>
          t.x >= dep.x &&
          t.x < dep.x + dw &&
          t.y >= dep.y &&
          t.y < dep.y + dh &&
          (opts.activeElevationView === 'all' || String(t.tier) === opts.activeElevationView)
      );
      for (const itr of insideTracks) {
        const cx = itr.x * TILE_SIZE + TILE_SIZE / 2;
        const cy = itr.y * TILE_SIZE + TILE_SIZE / 2;
        const hasN = gameState.tracks.some((o) => o.x === itr.x && o.y === itr.y - 1 && o.tier === itr.tier);
        const hasS = gameState.tracks.some((o) => o.x === itr.x && o.y === itr.y + 1 && o.tier === itr.tier);
        const hasW = gameState.tracks.some((o) => o.x === itr.x - 1 && o.y === itr.y && o.tier === itr.tier);
        const hasE = gameState.tracks.some((o) => o.x === itr.x + 1 && o.y === itr.y && o.tier === itr.tier);
        ctx.strokeStyle = '#1e293b';
        ctx.lineWidth = 5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        if (hasN) { ctx.moveTo(cx, cy); ctx.lineTo(cx, itr.y * TILE_SIZE); }
        if (hasS) { ctx.moveTo(cx, cy); ctx.lineTo(cx, (itr.y + 1) * TILE_SIZE); }
        if (hasW) { ctx.moveTo(cx, cy); ctx.lineTo(itr.x * TILE_SIZE, cy); }
        if (hasE) { ctx.moveTo(cx, cy); ctx.lineTo((itr.x + 1) * TILE_SIZE, cy); }
        if (!hasN && !hasS && !hasW && !hasE) {
          ctx.moveTo(cx - 6, cy);
          ctx.lineTo(cx + 6, cy);
        }
        ctx.stroke();

        ctx.strokeStyle = '#f8fafc';
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
      ctx.restore();
    }

    const depotLabel =
      cat === 'bus' || dep.specId.startsWith('bus')
        ? 'Bus Div.'
        : cat === 'streetcar' || dep.specId.startsWith('sc')
        ? 'Carhouse'
        : cat === 'lrt' || dep.specId.startsWith('lrt')
        ? 'LRT Yard'
        : 'Sub Yard';

    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.beginPath();
    ctx.roundRect(px + pw / 2 - 22, py + ph / 2 - 6.5, 44, 13, 3);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 8.5px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(depotLabel, px + pw / 2, py + ph / 2);
    ctx.restore();
  }

  // 10. Render 3x1 Station Platforms (+1 to -3), 1x1 Express Shafts & Surface Markers
  const tierColor = (tier: number) =>
    tier === 1
      ? '#38bdf8'
      : tier === 0
      ? '#10b981'
      : tier === -1
      ? '#ef4444'
      : tier === -2
      ? '#ec4899'
      : '#8b5cf6';

  const portalGhostTier = getPortalOverlayGhostTier(opts);

  for (const st of gameState.stations) {
    if (st.x < minX - 4 || st.x > maxX + 4 || st.y < minY - 4 || st.y > maxY + 4) continue;
    const stState = getItemConstructionState(st);

    for (const plat of st.platforms || []) {
      const isPortalGhostPlat =
        portalGhostTier !== null &&
        plat.tier === portalGhostTier &&
        String(plat.tier) !== opts.activeElevationView;
      if (
        opts.activeElevationView !== 'all' &&
        String(plat.tier) !== opts.activeElevationView &&
        !isPortalGhostPlat
      ) {
        continue;
      }
      const xs = plat.tiles.map((t) => t.x);
      const ys = plat.tiles.map((t) => t.y);
      const minPx = Math.min(...xs) * TILE_SIZE;
      const minPy = Math.min(...ys) * TILE_SIZE;
      const boxW = (Math.max(...xs) - Math.min(...xs) + 1) * TILE_SIZE;
      const boxH = (Math.max(...ys) - Math.min(...ys) + 1) * TILE_SIZE;
      const stackShift = opts.activeElevationView === 'all' ? (plat.tier + 1) * -1.4 : 0;
      const platState: ProjectConstructionState =
        plat.constructionState || (plat.isBlueprint ? 'draft' : stState);

      ctx.save();
      if (platState === 'draft') ctx.globalAlpha = 0.56;
      if (isPortalGhostPlat) {
        ctx.globalAlpha *= 0.44;
        ctx.setLineDash([4, 3]);
      }
      const col = tierColor(plat.tier);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
      ctx.strokeStyle = platState === 'under_construction' ? '#f97316' : col;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.roundRect(minPx + 2.5 + stackShift, minPy + 2.5 + stackShift, boxW - 5, boxH - 5, 5);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);

      if (platState === 'under_construction') {
        drawOrangeHatchRect(
          ctx,
          minPx + 2.5 + stackShift,
          minPy + 2.5 + stackShift,
          boxW - 5,
          boxH - 5,
          5
        );
      }

      // Visual island vs side platform cue on +1/0 platforms
      if (plat.tier >= 0) {
        ctx.fillStyle = hexToRgba(col, plat.layout === 'side' ? 0.25 : 0.16);
        if (plat.layout === 'side') {
          if (plat.orientation === 'H') {
            ctx.fillRect(minPx + 6 + stackShift, minPy + 4 + stackShift, boxW - 12, 2.5);
            ctx.fillRect(minPx + 6 + stackShift, minPy + boxH - 6.5 + stackShift, boxW - 12, 2.5);
          } else {
            ctx.fillRect(minPx + 4 + stackShift, minPy + 6 + stackShift, 2.5, boxH - 12);
            ctx.fillRect(minPx + boxW - 6.5 + stackShift, minPy + 6 + stackShift, 2.5, boxH - 12);
          }
        } else {
          if (plat.orientation === 'H') {
            ctx.fillRect(minPx + 8 + stackShift, minPy + boxH / 2 - 2 + stackShift, boxW - 16, 4);
          } else {
            ctx.fillRect(minPx + boxW / 2 - 2 + stackShift, minPy + 8 + stackShift, 4, boxH - 16);
          }
        }
      }

      ctx.fillStyle = col;
      if (plat.orientation === 'H') {
        ctx.fillRect(minPx + 2 + stackShift, minPy + boxH / 2 - 3 + stackShift, 3, 6);
        ctx.fillRect(minPx + boxW - 5 + stackShift, minPy + boxH / 2 - 3 + stackShift, 3, 6);
      } else {
        ctx.fillRect(minPx + boxW / 2 - 3 + stackShift, minPy + 2 + stackShift, 6, 3);
        ctx.fillRect(minPx + boxW / 2 - 3 + stackShift, minPy + boxH - 5 + stackShift, 6, 3);
      }

      if (cam.zoom >= 0.72) {
        ctx.fillStyle = '#f8fafc';
        ctx.font = 'bold 8px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(
          `${plat.tier > 0 ? `+${plat.tier}` : plat.tier}`,
          minPx + boxW / 2 + stackShift,
          minPy + boxH / 2 + stackShift
        );
      }
      ctx.restore();
    }

    const activeViewNum = opts.activeElevationView === 'all' ? null : Number(opts.activeElevationView);
    const visibleAtView =
      activeViewNum === null ||
      activeViewNum === 0 ||
      st.tiers.includes(activeViewNum) ||
      Boolean(st.platforms?.some((p) => p.tier === activeViewNum)) ||
      Boolean(st.aboveGroundPlatforms?.some((ag) => ag.tier === activeViewNum)) ||
      Boolean(st.shaftTiers?.includes(activeViewNum as -1 | -2));

    if (!visibleAtView) continue;

    // 1x1 Adjacent Bike Locker Hub Parcel (rendered at ground/all views)
    if (st.bikeHubTile && (activeViewNum === null || activeViewNum === 0)) {
      const bpx = st.bikeHubTile.x * TILE_SIZE;
      const bpy = st.bikeHubTile.y * TILE_SIZE;
      ctx.save();
      ctx.strokeStyle = 'rgba(52, 211, 153, 0.55)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([3, 2]);
      ctx.beginPath();
      ctx.moveTo((st.x + 0.5) * TILE_SIZE, (st.y + 0.5) * TILE_SIZE);
      ctx.lineTo(bpx + TILE_SIZE / 2, bpy + TILE_SIZE / 2);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = '#064e3b';
      ctx.strokeStyle = '#34d399';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(bpx + 3, bpy + 3, TILE_SIZE - 6, TILE_SIZE - 6, 4);
      ctx.fill();
      ctx.stroke();
      if (cam.zoom >= 0.65) {
        ctx.fillStyle = '#a7f3d0';
        ctx.font = '900 7.5px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('BK+', bpx + TILE_SIZE / 2, bpy + TILE_SIZE / 2 + 0.5);
      }
      ctx.restore();
    }

    const p = tileToWorldCenter(st.x, st.y);
    ctx.save();
    if (stState === 'draft') ctx.globalAlpha = 0.56;
    if (stState === 'under_construction') {
      drawOrangeHatchRect(
        ctx,
        st.x * TILE_SIZE + 2,
        st.y * TILE_SIZE + 2,
        TILE_SIZE - 4,
        TILE_SIZE - 4,
        4
      );
    }
    if (!st.isUnion) {
      const hasShaftAtView =
        activeViewNum !== null
          ? Boolean(st.shaftTiers?.includes(activeViewNum as -1 | -2))
          : Boolean(st.shaftTiers?.length);
      const totalPlatLevels =
        st.tiers.length + (st.aboveGroundPlatforms?.length ? 0 : 0);
      const isShellOnly =
        st.tiers.length === 0 &&
        (st.platforms?.length || 0) === 0 &&
        (st.aboveGroundPlatforms?.length || 0) === 0;
      const isStacked =
        totalPlatLevels > 1 ||
        (st.platforms?.length || 0) > 1 ||
        (st.aboveGroundPlatforms?.length || 0) > 1 ||
        hasShaftAtView;

      ctx.fillStyle = isShellOnly ? '#1e293b' : '#0f172a';
      ctx.strokeStyle =
        stState === 'under_construction'
          ? '#fb923c'
          : hasShaftAtView
          ? '#38bdf8'
          : isShellOnly
          ? '#94a3b8'
          : '#ffffff';
      ctx.lineWidth = isStacked ? 2.4 : 1.8;
      if (isShellOnly) ctx.setLineDash([2.5, 2]);
      ctx.beginPath();
      ctx.arc(p.x, p.y, isStacked ? 7.5 : 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);

      if (isStacked) {
        ctx.strokeStyle = stState === 'under_construction' ? '#f97316' : '#facc15';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 10, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (hasShaftAtView) {
        ctx.fillStyle = '#38bdf8';
        ctx.font = 'bold 7.5px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('E', p.x, p.y + 0.5);
      }
    }

    // Same-level transfer corridor bars between parallel -2 / -3 platforms
    for (const r of st.retailSpaces || []) {
      if (!r.isSameLevelTransfer) continue;
      if (activeViewNum !== null && r.tier !== activeViewNum) continue;
      const tierPlats = (st.platforms || []).filter((pl) => pl.tier === r.tier);
      if (tierPlats.length >= 2) {
        const c0 = tierPlats[0].tiles[1] || { x: tierPlats[0].anchorX, y: tierPlats[0].anchorY };
        const c1 = tierPlats[1].tiles[1] || { x: tierPlats[1].anchorX, y: tierPlats[1].anchorY };
        const w0 = tileToWorldCenter(c0.x, c0.y);
        const w1 = tileToWorldCenter(c1.x, c1.y);
        ctx.save();
        ctx.strokeStyle = r.status === 'active' ? '#fbbf24' : '#94a3b8';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(w0.x, w0.y);
        ctx.lineTo(w1.x, w1.y);
        ctx.stroke();
        ctx.restore();
      }
    }

    // Station WC & Commercial Retail icon badges (bright gold active vs dark vacant)
    if (cam.zoom >= 0.62) {
      const visibleWcs = (st.washrooms || []).filter(
        (w) => activeViewNum === null || w.tier === activeViewNum
      );
      if (visibleWcs.length > 0 && isInfraOperational(visibleWcs[0])) {
        ctx.fillStyle = '#0284c7';
        ctx.strokeStyle = '#e0f2fe';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(p.x - 14, p.y - 13, 13, 8, 2.5);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.font = '900 5.8px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('WC', p.x - 7.5, p.y - 8.8);
      }

      const visibleRetail = (st.retailSpaces || []).filter(
        (r) => activeViewNum === null || r.tier === activeViewNum
      );
      visibleRetail.forEach((ret, idx) => {
        const rp = tileToWorldCenter(ret.x, ret.y);
        const offsetX = ret.x === st.x && ret.y === st.y ? 9 : ((idx % 3) - 1) * 7;
        const offsetY = ret.x === st.x && ret.y === st.y ? -9 : ret.tier < 0 ? 9 : -9;
        const isActiveRet = ret.status === 'active';
        ctx.fillStyle = isActiveRet ? '#fbbf24' : '#334155';
        ctx.strokeStyle = isActiveRet ? '#fef08a' : '#94a3b8';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(rp.x + offsetX - 4.5, rp.y + offsetY - 4, 9, 8, 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = isActiveRet ? '#0f172a' : '#cbd5e1';
        ctx.font = '900 6px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('R', rp.x + offsetX, rp.y + offsetY + 0.2);
      });

      if (st.hasBikeRacks && !st.bikeHubTile) {
        ctx.fillStyle = '#0f766e';
        ctx.strokeStyle = '#5eead4';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(p.x - 13, p.y + 6, 11, 7.5, 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.font = '900 5.5px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('BK', p.x - 7.5, p.y + 9.8);
      }

      if (st.buskerEnabled) {
        ctx.fillStyle = '#854d0e';
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(p.x + 4.5, p.y + 6, 9, 7.5, 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#fef08a';
        ctx.font = '900 6px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('♪', p.x + 9, p.y + 9.8);
      }
    }
    ctx.restore();
  }

  // 10b. Render Regional Rail Station Anchors (eligible for Bus Terminal links!)
  if (opts.activeElevationView === 'all' || opts.activeElevationView === '0') {
    for (const rs of gameState.regionalStations || []) {
      if (rs.x < minX - 2 || rs.x > maxX + 2 || rs.y < minY - 2 || rs.y > maxY + 2) continue;
      // Union hubs already have a player station anchor rendered above if colocated
      const hasPlayerHere = gameState.stations.some((s) => s.x === rs.x && s.y === rs.y);
      if (hasPlayerHere) continue;
      const p = tileToWorldCenter(rs.x, rs.y);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.fillStyle = '#581c87';
      ctx.strokeStyle = '#e9d5ff';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(-6.5, -6.5, 13, 13, 3);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 7.5px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(rs.isUnion ? 'U' : 'R', 0, 0.5);
      ctx.restore();
    }
  }
}
