// Extracted verbatim from renderWorldBase.ts lines 883–1384
import { GRID_H, GRID_W, GameState, TILE_SIZE } from '../../types/game';
import { idxOf, inBounds } from '../cityGenerator';
import { CameraState, RenderBounds, RenderOptions } from './renderUtils';
import { renderCivicAndPortComplexes } from './renderCivicAndPortComplexes';

export function renderWorldComplexes(
  ctx: CanvasRenderingContext2D,
  gameState: GameState,
  cam: CameraState,
  opts: RenderOptions,
  bounds: RenderBounds
): void {
  const { minX, maxX, minY, maxY, isUndergroundView, isElevatedView } = bounds;

  // 1b. Render Contiguous Multi-Tile Airport Complex (Single/Dual H/V Runways + Multi-Wing Terminals)
  if (!isUndergroundView && gameState.airportComplex) {
    const ap = gameState.airportComplex;
    const runways = ap.runwayRects && ap.runwayRects.length > 0 ? ap.runwayRects : [ap.runwayRect];
    const terminals =
      ap.terminalRects && ap.terminalRects.length > 0 ? ap.terminalRects : [ap.terminalRect];

    let aMinX = GRID_W;
    let aMaxX = 0;
    let aMinY = GRID_H;
    let aMaxY = 0;
    for (const r of [...runways, ...terminals]) {
      if (r.x < aMinX) aMinX = r.x;
      if (r.x + r.w > aMaxX) aMaxX = r.x + r.w;
      if (r.y < aMinY) aMinY = r.y;
      if (r.y + r.h > aMaxY) aMaxY = r.y + r.h;
    }

    if (
      aMaxX * TILE_SIZE >= minX * TILE_SIZE &&
      aMinX * TILE_SIZE <= (maxX + 1) * TILE_SIZE &&
      aMaxY * TILE_SIZE >= minY * TILE_SIZE &&
      aMinY * TILE_SIZE <= (maxY + 1) * TILE_SIZE
    ) {
      ctx.save();
      if (isElevatedView) ctx.globalAlpha = 0.3;

      // Precompute runway & terminal tile sets so each 3-tile runway strip places its 1-tile apron/taxiway on the terminal-facing edge
      const runwayTileSet = new Set<number>();
      for (const r of runways) {
        for (let ry = r.y; ry < r.y + r.h; ry++) {
          for (let rx = r.x; rx < r.x + r.w; rx++) {
            if (inBounds(rx, ry)) runwayTileSet.add(idxOf(rx, ry));
          }
        }
      }
      const termTileSet = new Set<number>();
      for (const termRect of terminals) {
        for (let ty = termRect.y; ty < termRect.y + termRect.h; ty++) {
          for (let tx = termRect.x; tx < termRect.x + termRect.w; tx++) {
            if (!inBounds(tx, ty)) continue;
            const ti = idxOf(tx, ty);
            if (runwayTileSet.has(ti) || gameState.roadTierArr[ti] > 0) continue;
            termTileSet.add(ti);
          }
        }
      }

      // 1) Draw 2-tile (170m) Runways + 1-tile Terminal-Facing Apron/Taxiway (H or V)
      for (const rwRect of runways) {
        const isHoriz = rwRect.w >= rwRect.h;
        let minEdgeHits = 0;
        let maxEdgeHits = 0;
        if (isHoriz) {
          for (let x = rwRect.x; x < rwRect.x + rwRect.w; x++) {
            for (let d = 1; d <= 3; d++) {
              if (inBounds(x, rwRect.y - d) && termTileSet.has(idxOf(x, rwRect.y - d))) minEdgeHits++;
              if (
                inBounds(x, rwRect.y + rwRect.h - 1 + d) &&
                termTileSet.has(idxOf(x, rwRect.y + rwRect.h - 1 + d))
              ) {
                maxEdgeHits++;
              }
            }
          }
        } else {
          for (let y = rwRect.y; y < rwRect.y + rwRect.h; y++) {
            for (let d = 1; d <= 3; d++) {
              if (inBounds(rwRect.x - d, y) && termTileSet.has(idxOf(rwRect.x - d, y))) minEdgeHits++;
              if (
                inBounds(rwRect.x + rwRect.w - 1 + d, y) &&
                termTileSet.has(idxOf(rwRect.x + rwRect.w - 1 + d, y))
              ) {
                maxEdgeHits++;
              }
            }
          }
        }
        const terminalOnMinEdge = minEdgeHits >= maxEdgeHits;

        const T = TILE_SIZE;
        const fullX = rwRect.x * T;
        const fullY = rwRect.y * T;
        const fullW = rwRect.w * T;
        const fullH = rwRect.h * T;

        // Apron / Taxiway strip (1 tile wide facing terminal)
        const apX = isHoriz ? fullX + 1 : terminalOnMinEdge ? fullX + 1 : fullX + (rwRect.w - 1) * T;
        const apY = isHoriz ? (terminalOnMinEdge ? fullY + 1 : fullY + (rwRect.h - 1) * T) : fullY + 1;
        const apW = isHoriz ? fullW - 2 : T - 1;
        const apH = isHoriz ? T - 1 : fullH - 2;

        ctx.fillStyle = '#2b3648';
        ctx.fillRect(apX, apY, apW, apH);
        ctx.strokeStyle = '#475569';
        ctx.lineWidth = 1.2;
        ctx.strokeRect(apX, apY, apW, apH);

        // Actual 2-tile Runway (outer 2 tiles = ~170m)
        const rx = isHoriz ? fullX + 2 : (terminalOnMinEdge ? fullX + T : fullX + 2);
        const ry = isHoriz ? (terminalOnMinEdge ? fullY + T : fullY + 2) : fullY + 2;
        const rw = isHoriz ? fullW - 4 : Math.max(T, (rwRect.w - 1) * T - 2);
        const rh = isHoriz ? Math.max(T, (rwRect.h - 1) * T - 2) : fullH - 4;

        ctx.fillStyle = '#1e293b';
        ctx.fillRect(rx, ry, rw, rh);
        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = 1.6;
        ctx.strokeRect(rx, ry, rw, rh);

        // Taxiway yellow guideline + runway connector stubs along the 1-tile apron
        ctx.strokeStyle = 'rgba(250, 204, 21, 0.72)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        if (isHoriz) {
          const ty = apY + apH / 2;
          ctx.moveTo(apX + 14, ty);
          ctx.lineTo(apX + apW - 14, ty);
          // End & mid taxiway connectors into the 2-tile runway
          const connY = terminalOnMinEdge ? ry : ry + rh;
          for (const cx of [apX + 16, apX + apW / 2, apX + apW - 16]) {
            ctx.moveTo(cx, ty);
            ctx.lineTo(cx, connY);
          }
        } else {
          const tx = apX + apW / 2;
          ctx.moveTo(tx, apY + 14);
          ctx.lineTo(tx, apY + apH - 14);
          const connX = terminalOnMinEdge ? rx : rx + rw;
          for (const cy of [apY + 16, apY + apH / 2, apY + apH - 16]) {
            ctx.moveTo(tx, cy);
            ctx.lineTo(connX, cy);
          }
        }
        ctx.stroke();

        // Threshold piano keys (scaled cleanly inside 2-tile runway)
        ctx.fillStyle = 'rgba(248, 250, 252, 0.82)';
        if (isHoriz) {
          for (let k = 0; k < 4; k++) {
            const ky = ry + 6 + k * ((rh - 15) / 3.2);
            ctx.fillRect(rx + 6, ky, 12, 3.2);
            ctx.fillRect(rx + rw - 18, ky, 12, 3.2);
          }
        } else {
          for (let k = 0; k < 4; k++) {
            const kx = rx + 6 + k * ((rw - 15) / 3.2);
            ctx.fillRect(kx, ry + 6, 3.2, 12);
            ctx.fillRect(kx, ry + rh - 18, 3.2, 12);
          }
        }

        // Runway centerline dashes
        ctx.strokeStyle = 'rgba(248, 250, 252, 0.85)';
        ctx.lineWidth = 2;
        ctx.setLineDash([12, 9]);
        ctx.beginPath();
        if (isHoriz) {
          ctx.moveTo(rx + 24, ry + rh / 2);
          ctx.lineTo(rx + rw - 24, ry + rh / 2);
        } else {
          ctx.moveTo(rx + rw / 2, ry + 24);
          ctx.lineTo(rx + rw / 2, ry + rh - 24);
        }
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // 2) Draw contiguous terminal facility tiles (respecting any bisecting surface roads)

      ctx.fillStyle = '#581c87';
      for (const ti of termTileSet) {
        const tx = (ti % GRID_W) * TILE_SIZE;
        const ty = Math.floor(ti / GRID_W) * TILE_SIZE;
        ctx.fillRect(tx, ty, TILE_SIZE + 0.5, TILE_SIZE + 0.5);
      }

      ctx.strokeStyle = '#c084fc';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (const ti of termTileSet) {
        const x = ti % GRID_W;
        const y = Math.floor(ti / GRID_W);
        const px = x * TILE_SIZE;
        const py = y * TILE_SIZE;
        if (!inBounds(x, y - 1) || !termTileSet.has(idxOf(x, y - 1))) {
          ctx.moveTo(px, py);
          ctx.lineTo(px + TILE_SIZE, py);
        }
        if (!inBounds(x, y + 1) || !termTileSet.has(idxOf(x, y + 1))) {
          ctx.moveTo(px, py + TILE_SIZE);
          ctx.lineTo(px + TILE_SIZE, py + TILE_SIZE);
        }
        if (!inBounds(x - 1, y) || !termTileSet.has(idxOf(x - 1, y))) {
          ctx.moveTo(px, py);
          ctx.lineTo(px, py + TILE_SIZE);
        }
        if (!inBounds(x + 1, y) || !termTileSet.has(idxOf(x + 1, y))) {
          ctx.moveTo(px + TILE_SIZE, py);
          ctx.lineTo(px + TILE_SIZE, py + TILE_SIZE);
        }
      }
      ctx.stroke();

      ctx.restore();
    }
  }

  // 1b-ii. Render hard gray barrier fences between parallel airport service roads and main roads
  if (!isUndergroundView && gameState.airportFenceEdges && gameState.airportFenceEdges.length > 0) {
    ctx.save();
    if (isElevatedView) ctx.globalAlpha = 0.35;
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = Math.max(1.8, 2.2 / Math.max(0.7, cam.zoom * 0.85));
    ctx.lineCap = 'butt';
    ctx.beginPath();
    for (const fe of gameState.airportFenceEdges) {
      if (fe.x2 < minX - 1 || fe.x1 > maxX + 1 || fe.y2 < minY - 1 || fe.y1 > maxY + 1) continue;
      ctx.moveTo(fe.x1 * TILE_SIZE, fe.y1 * TILE_SIZE);
      ctx.lineTo(fe.x2 * TILE_SIZE, fe.y2 * TILE_SIZE);
    }
    ctx.stroke();
    ctx.restore();
  }

  // 1b-iii. Render subtle directional chevrons on one-way loop roads when zoomed in
  if (!isUndergroundView && gameState.oneWayRoadDirs && cam.zoom >= 0.7) {
    ctx.save();
    if (isElevatedView) ctx.globalAlpha = 0.35;
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.78)';
    ctx.lineWidth = 1.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const sz = Math.max(3.2, TILE_SIZE * 0.22);
    ctx.beginPath();
    for (const [key, dir] of Object.entries(gameState.oneWayRoadDirs)) {
      const [xs, ys] = key.split(',');
      const x = Number(xs);
      const y = Number(ys);
      if (x < minX || x > maxX || y < minY || y > maxY) continue;
      const cx = (x + 0.5) * TILE_SIZE;
      const cy = (y + 0.5) * TILE_SIZE;
      if (dir === 'E') {
        ctx.moveTo(cx - sz * 0.5, cy - sz * 0.75);
        ctx.lineTo(cx + sz * 0.6, cy);
        ctx.lineTo(cx - sz * 0.5, cy + sz * 0.75);
      } else if (dir === 'W') {
        ctx.moveTo(cx + sz * 0.5, cy - sz * 0.75);
        ctx.lineTo(cx - sz * 0.6, cy);
        ctx.lineTo(cx + sz * 0.5, cy + sz * 0.75);
      } else if (dir === 'S') {
        ctx.moveTo(cx - sz * 0.75, cy - sz * 0.5);
        ctx.lineTo(cx, cy + sz * 0.6);
        ctx.lineTo(cx + sz * 0.75, cy - sz * 0.5);
      } else if (dir === 'N') {
        ctx.moveTo(cx - sz * 0.75, cy + sz * 0.5);
        ctx.lineTo(cx, cy - sz * 0.6);
        ctx.lineTo(cx + sz * 0.75, cy + sz * 0.5);
      }
    }
    ctx.stroke();
    ctx.restore();
  }

  // 1c. Render Contiguous Multi-Tile University Campus
  if (!isUndergroundView && gameState.universityComplex) {
    const { bounds, quadRect, rects } = gameState.universityComplex;
    const bx = bounds.x * TILE_SIZE;
    const by = bounds.y * TILE_SIZE;
    const bw = bounds.w * TILE_SIZE;
    const bh = bounds.h * TILE_SIZE;

    if (
      bx + bw >= minX * TILE_SIZE &&
      bx <= (maxX + 1) * TILE_SIZE &&
      by + bh >= minY * TILE_SIZE &&
      by <= (maxY + 1) * TILE_SIZE
    ) {
      ctx.save();
      if (isElevatedView) ctx.globalAlpha = 0.3;

      const lib = rects.find((r) => r.role === 'library');
      const acad = rects.find((r) => r.role === 'academic');
      const ath = rects.find((r) => r.role === 'athletics');

      for (const wing of [lib, acad, ath]) {
        if (!wing) continue;
        ctx.fillStyle = '#3b0764';
        ctx.fillRect(
          wing.x * TILE_SIZE + 1,
          wing.y * TILE_SIZE + 1,
          wing.w * TILE_SIZE - 2,
          wing.h * TILE_SIZE - 2
        );
        ctx.strokeStyle = '#c084fc';
        ctx.lineWidth = 1.6;
        ctx.strokeRect(
          wing.x * TILE_SIZE + 1,
          wing.y * TILE_SIZE + 1,
          wing.w * TILE_SIZE - 2,
          wing.h * TILE_SIZE - 2
        );
      }

      if (acad) {
        const ax = acad.x * TILE_SIZE;
        const ay = acad.y * TILE_SIZE;
        const aw = acad.w * TILE_SIZE;
        const ah = acad.h * TILE_SIZE;
        ctx.fillStyle = '#581c87';
        ctx.fillRect(ax + 4, ay + 4, aw - 8, ah - 8);

        ctx.fillStyle = '#7e22ce';
        ctx.strokeStyle = '#e9d5ff';
        ctx.lineWidth = 1.2;
        const hallBoxes = [
          { x: ax + 6, y: ay + 6, w: TILE_SIZE * 1.65, h: ah - 12 },
          { x: ax + aw - TILE_SIZE * 1.65 - 6, y: ay + 6, w: TILE_SIZE * 1.65, h: ah - 12 },
          { x: ax + TILE_SIZE * 2, y: ay + ah - TILE_SIZE * 1.65, w: aw - TILE_SIZE * 4, h: TILE_SIZE * 1.35 },
        ];
        for (const hb of hallBoxes) {
          ctx.fillRect(hb.x, hb.y, hb.w, hb.h);
          ctx.strokeRect(hb.x, hb.y, hb.w, hb.h);
        }
      }

      if (lib) {
        const lx = lib.x * TILE_SIZE;
        const ly = lib.y * TILE_SIZE;
        const lw = lib.w * TILE_SIZE;
        const lh = lib.h * TILE_SIZE;
        ctx.fillStyle = '#6d28d9';
        ctx.strokeStyle = '#ddd6fe';
        ctx.lineWidth = 1.4;
        ctx.fillRect(lx + 8, ly + 6, lw - 16, lh - 14);
        ctx.strokeRect(lx + 8, ly + 6, lw - 16, lh - 14);
        ctx.fillStyle = '#a78bfa';
        ctx.beginPath();
        ctx.arc(lx + lw / 2, ly + lh * 0.46, Math.min(lw, lh) * 0.22, 0, Math.PI * 2);
        ctx.fill();
      }

      const qx = quadRect.x * TILE_SIZE;
      const qy = quadRect.y * TILE_SIZE;
      const qw = quadRect.w * TILE_SIZE;
      const qh = quadRect.h * TILE_SIZE;
      ctx.fillStyle = '#15803d';
      ctx.fillRect(qx + 2, qy + 2, qw - 4, qh - 4);
      ctx.strokeStyle = '#86efac';
      ctx.lineWidth = 1;
      ctx.strokeRect(qx + 2, qy + 2, qw - 4, qh - 4);

      ctx.strokeStyle = 'rgba(241, 245, 249, 0.55)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(qx + 4, qy + 4);
      ctx.lineTo(qx + qw - 4, qy + qh - 4);
      ctx.moveTo(qx + qw - 4, qy + 4);
      ctx.lineTo(qx + 4, qy + qh - 4);
      ctx.stroke();

      ctx.fillStyle = '#bae6fd';
      ctx.beginPath();
      ctx.arc(qx + qw / 2, qy + qh / 2, 5.5, 0, Math.PI * 2);
      ctx.fill();

      if (ath) {
        const fx = ath.x * TILE_SIZE;
        const fy = ath.y * TILE_SIZE;
        const fw = ath.w * TILE_SIZE;
        const fh = ath.h * TILE_SIZE;
        const fieldW = fw * 0.62 - 8;
        const fieldH = fh - 12;
        ctx.fillStyle = '#166534';
        ctx.strokeStyle = '#fb923c';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.roundRect(fx + 6, fy + 6, fieldW, fieldH, fieldH * 0.42);
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,0.65)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(fx + 6 + fieldW / 2, fy + 9);
        ctx.lineTo(fx + 6 + fieldW / 2, fy + 6 + fieldH - 3);
        ctx.stroke();

        ctx.fillStyle = '#7e22ce';
        ctx.strokeStyle = '#e9d5ff';
        ctx.lineWidth = 1.2;
        ctx.fillRect(fx + fw * 0.65, fy + 7, fw * 0.31, fh - 14);
        ctx.strokeRect(fx + fw * 0.65, fy + 7, fw * 0.31, fh - 14);
      }

      ctx.restore();
    }
  }

  // 1d. Render High Schools & Grade Schools
  if (!isUndergroundView && gameState.schools?.length) {
    for (const sch of gameState.schools) {
      const { x, y, w: sw, h: sh } = sch.rect;
      if (x + sw < minX || x > maxX || y + sh < minY || y > maxY) continue;
      const sx = x * TILE_SIZE;
      const sy = y * TILE_SIZE;
      const pw = sw * TILE_SIZE;
      const ph = sh * TILE_SIZE;

      ctx.save();
      if (isElevatedView) ctx.globalAlpha = 0.3;

      if (sch.kind === 'high_school') {
        ctx.fillStyle = '#312e81';
        ctx.fillRect(sx + 1, sy + 1, pw - 2, ph - 2);
        ctx.strokeStyle = '#a5b4fc';
        ctx.lineWidth = 1.4;
        ctx.strokeRect(sx + 1, sy + 1, pw - 2, ph - 2);

        const wide = pw >= ph;
        if (wide) {
          ctx.fillStyle = '#4f46e5';
          ctx.fillRect(sx + 5, sy + 5, pw - 10, ph * 0.42 - 4);
          ctx.strokeStyle = '#e0e7ff';
          ctx.lineWidth = 1;
          ctx.strokeRect(sx + 5, sy + 5, pw - 10, ph * 0.42 - 4);

          ctx.fillStyle = '#15803d';
          ctx.strokeStyle = '#f97316';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.roundRect(sx + 6, sy + ph * 0.48, pw - 12, ph * 0.46, 8);
          ctx.fill();
          ctx.stroke();
        } else {
          ctx.fillStyle = '#4f46e5';
          ctx.fillRect(sx + 5, sy + 5, pw * 0.42 - 4, ph - 10);
          ctx.strokeStyle = '#e0e7ff';
          ctx.lineWidth = 1;
          ctx.strokeRect(sx + 5, sy + 5, pw * 0.42 - 4, ph - 10);

          ctx.fillStyle = '#15803d';
          ctx.strokeStyle = '#f97316';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.roundRect(sx + pw * 0.48, sy + 6, pw * 0.46, ph - 12, 8);
          ctx.fill();
          ctx.stroke();
        }
      } else {
        ctx.fillStyle = '#4c1d95';
        ctx.fillRect(sx + 1, sy + 1, pw - 2, ph - 2);
        ctx.strokeStyle = '#c4b5fd';
        ctx.lineWidth = 1.2;
        ctx.strokeRect(sx + 1, sy + 1, pw - 2, ph - 2);

        const wide = pw >= ph;
        if (wide) {
          ctx.fillStyle = '#b45309';
          ctx.fillRect(sx + 5, sy + 5, pw * 0.52 - 4, ph - 10);
          ctx.strokeStyle = '#fde68a';
          ctx.lineWidth = 1;
          ctx.strokeRect(sx + 5, sy + 5, pw * 0.52 - 4, ph - 10);

          ctx.fillStyle = '#16a34a';
          ctx.fillRect(sx + pw * 0.54, sy + 6, pw * 0.4 - 2, ph - 12);
        } else {
          ctx.fillStyle = '#b45309';
          ctx.fillRect(sx + 5, sy + 5, pw - 10, ph * 0.52 - 4);
          ctx.strokeStyle = '#fde68a';
          ctx.lineWidth = 1;
          ctx.strokeRect(sx + 5, sy + 5, pw - 10, ph * 0.52 - 4);

          ctx.fillStyle = '#16a34a';
          ctx.fillRect(sx + 6, sy + ph * 0.54, pw - 12, ph * 0.4 - 2);
        }
      }

      ctx.restore();
    }
  }

  renderCivicAndPortComplexes(ctx, gameState, cam, opts, bounds);
}
