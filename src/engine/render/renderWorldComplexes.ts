// Extracted verbatim from renderWorldBase.ts lines 883–1384
import { GRID_H, GRID_W, GameState, TILE_SIZE } from '../../types/game';
import { idxOf, inBounds } from '../cityGenerator';
import { CameraState, RenderBounds, RenderOptions } from './renderUtils';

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

      // 1) Draw plain runways (H or V)
      for (const rwRect of runways) {
        const rx = rwRect.x * TILE_SIZE;
        const ry = rwRect.y * TILE_SIZE;
        const rw = rwRect.w * TILE_SIZE;
        const rh = rwRect.h * TILE_SIZE;
        const isHoriz = rwRect.w >= rwRect.h;

        ctx.fillStyle = '#1e293b';
        ctx.fillRect(rx + 2, ry + 2, rw - 4, rh - 4);
        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = 1.6;
        ctx.strokeRect(rx + 2, ry + 2, rw - 4, rh - 4);

        // Threshold piano keys
        ctx.fillStyle = 'rgba(248, 250, 252, 0.8)';
        if (isHoriz) {
          for (let k = 0; k < 4; k++) {
            const ky = ry + 9 + k * ((rh - 22) / 4);
            ctx.fillRect(rx + 8, ky, 14, 4);
            ctx.fillRect(rx + rw - 22, ky, 14, 4);
          }
        } else {
          for (let k = 0; k < 4; k++) {
            const kx = rx + 9 + k * ((rw - 22) / 4);
            ctx.fillRect(kx, ry + 8, 4, 14);
            ctx.fillRect(kx, ry + rh - 22, 4, 14);
          }
        }

        // Centerline dashes
        ctx.strokeStyle = 'rgba(248, 250, 252, 0.85)';
        ctx.lineWidth = 2.2;
        ctx.setLineDash([12, 9]);
        ctx.beginPath();
        if (isHoriz) {
          ctx.moveTo(rx + 28, ry + rh / 2);
          ctx.lineTo(rx + rw - 28, ry + rh / 2);
        } else {
          ctx.moveTo(rx + rw / 2, ry + 28);
          ctx.lineTo(rx + rw / 2, ry + rh - 28);
        }
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // 2) Draw contiguous terminal facility tiles (respecting any bisecting surface roads)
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

  // 1e. Render Multi-Tile Civic Complexes (SportsBall Place 4x4, City Hall, Convention Centre, Library, Hospitals, Zoo)
  if (!isUndergroundView && gameState.pois?.length) {
    for (const poi of gameState.pois) {
      if (!poi.rect) continue;
      const r = poi.rect;
      if (r.x + r.w < minX || r.x > maxX || r.y + r.h < minY || r.y > maxY) continue;
      const sx = r.x * TILE_SIZE;
      const sy = r.y * TILE_SIZE;
      const pw = r.w * TILE_SIZE;
      const ph = r.h * TILE_SIZE;

      ctx.save();
      if (poi.type === 'arena') {
        const isConcertBowl = r.w <= 3 || r.h <= 3;
        ctx.fillStyle = isConcertBowl ? '#1e1b4b' : '#334155';
        ctx.fillRect(sx, sy, pw, ph);
        ctx.strokeStyle = isConcertBowl ? '#c4b5fd' : '#94a3b8';
        ctx.lineWidth = 1.4;
        ctx.strokeRect(sx + 1, sy + 1, pw - 2, ph - 2);

        const cx = sx + pw / 2;
        const cy = sy + ph / 2;
        ctx.fillStyle = isConcertBowl ? '#4338ca' : '#475569';
        ctx.strokeStyle = isConcertBowl ? '#e0e7ff' : '#e2e8f0';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.ellipse(cx, cy, pw * 0.42, ph * 0.36, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = isConcertBowl ? '#b45309' : '#0f766e';
        ctx.strokeStyle = isConcertBowl ? '#fde68a' : '#5eead4';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.ellipse(cx, cy, pw * 0.25, ph * 0.2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (poi.type === 'city_hall') {
        // 3x2 / 2x3 / 2x2 City Hall & Civic Square: granite plaza, neoclassical wings & golden rotunda dome
        ctx.fillStyle = '#334155';
        ctx.fillRect(sx, sy, pw, ph);
        ctx.fillStyle = '#57534e';
        ctx.fillRect(sx + 2, sy + 2, pw - 4, ph - 4);
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 1.3;
        ctx.strokeRect(sx + 1.5, sy + 1.5, pw - 3, ph - 3);

        // Stepped limestone municipal wing block
        const padX = Math.max(4, pw * 0.12);
        const padY = Math.max(4, ph * 0.14);
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(sx + padX, sy + padY, pw - padX * 2, ph - padY * 2);
        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = 1.0;
        ctx.strokeRect(sx + padX, sy + padY, pw - padX * 2, ph - padY * 2);

        // Central gilded rotunda cupola
        const cx = sx + pw * 0.5;
        const cy = sy + ph * 0.5;
        const domeR = Math.min(pw, ph) * 0.24;
        ctx.fillStyle = '#d97706';
        ctx.beginPath();
        ctx.arc(cx, cy, domeR, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 1.0;
        ctx.stroke();

        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.arc(cx, cy, domeR * 0.58, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fef9c3';
        ctx.beginPath();
        ctx.arc(cx, cy, domeR * 0.24, 0, Math.PI * 2);
        ctx.fill();
      } else if (poi.type === 'convention') {
        // Metro Convention Centre Concourse & Exhibition Hall
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(sx, sy, pw, ph);
        ctx.fillStyle = '#3b82f6';
        ctx.fillRect(sx + 3, sy + 3, pw - 6, ph - 6);
        ctx.fillStyle = '#60a5fa';
        ctx.fillRect(sx + 6, sy + 6, pw - 12, ph * 0.42);
        ctx.strokeStyle = '#dbeafe';
        ctx.lineWidth = 1.3;
        ctx.strokeRect(sx + 3, sy + 3, pw - 6, ph - 6);
      } else if (poi.type === 'library') {
        // Central Reference Library: dark slate roof + crisp open-book skylight courtyard
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(sx, sy, pw, ph);
        ctx.fillStyle = '#334155';
        ctx.fillRect(sx + 2.5, sy + 2.5, pw - 5, ph - 5);
        ctx.strokeStyle = '#94a3b8';
        ctx.lineWidth = 1.3;
        ctx.strokeRect(sx + 2, sy + 2, pw - 4, ph - 4);

        const bw = Math.min(pw * 0.62, ph * 0.85);
        const bh = bw * 0.68;
        const bx = sx + pw * 0.5;
        const by = sy + ph * 0.5;
        ctx.fillStyle = '#475569';
        ctx.fillRect(bx - bw * 0.56, by - bh * 0.56, bw * 1.12, bh * 1.12);
        // Open book ivory pages
        ctx.fillStyle = '#f8fafc';
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 1.0;
        ctx.fillRect(bx - bw * 0.48, by - bh * 0.44, bw * 0.46, bh * 0.88);
        ctx.strokeRect(bx - bw * 0.48, by - bh * 0.44, bw * 0.46, bh * 0.88);
        ctx.fillRect(bx + bw * 0.02, by - bh * 0.44, bw * 0.46, bh * 0.88);
        ctx.strokeRect(bx + bw * 0.02, by - bh * 0.44, bw * 0.46, bh * 0.88);
        ctx.strokeStyle = '#94a3b8';
        ctx.lineWidth = 0.7;
        for (const rOff of [-0.2, 0.0, 0.2]) {
          ctx.beginPath();
          ctx.moveTo(bx - bw * 0.4, by + bh * rOff);
          ctx.lineTo(bx - bw * 0.1, by + bh * rOff);
          ctx.moveTo(bx + bw * 0.1, by + bh * rOff);
          ctx.lineTo(bx + bw * 0.4, by + bh * rOff);
          ctx.stroke();
        }
      } else if (poi.type === 'union_hub') {
        // 3x2 (or 2x3) Union Station Plain Roof
        ctx.fillStyle = '#312e81';
        ctx.fillRect(sx, sy, pw, ph);
        ctx.fillStyle = '#3b378f';
        ctx.fillRect(sx + 3, sy + 3, pw - 6, ph - 6);
        ctx.strokeStyle = '#c4b5fd';
        ctx.lineWidth = 1.4;
        ctx.strokeRect(sx + 1, sy + 1, pw - 2, ph - 2);
      } else if (poi.type === 'exhibition') {
        // 6x5 / 6x6 / 7x6 Exhibition Fairgrounds Midway & Pavilions
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(sx, sy, pw, ph);
        ctx.fillStyle = '#166534';
        ctx.fillRect(sx + 3, sy + 3, pw - 6, ph - 6);
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(sx + 2, sy + 2, pw - 4, ph - 4);
        // Main Exhibition Pavilion Roof
        ctx.fillStyle = '#b45309';
        ctx.fillRect(sx + 8, sy + 7, pw * 0.52, ph * 0.38);
        ctx.strokeStyle = '#fde68a';
        ctx.lineWidth = 1.1;
        ctx.strokeRect(sx + 8, sy + 7, pw * 0.52, ph * 0.38);
        // Midway Grandstand Strip
        ctx.fillStyle = '#7c2d12';
        ctx.fillRect(sx + 8, sy + ph * 0.58, pw - 16, ph * 0.26);
        // Ferris wheel ring accent
        ctx.strokeStyle = '#facc15';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(sx + pw * 0.78, sy + ph * 0.32, Math.min(pw, ph) * 0.16, 0, Math.PI * 2);
        ctx.stroke();
      } else if (poi.type === 'amusement_park') {
        // 6x7 / 7x7 Amusement Park & Midway: lush grounds, festoon border, roller coaster loop, spoked Ferris wheel & big-top tents
        ctx.fillStyle = '#052e16';
        ctx.fillRect(sx, sy, pw, ph);
        ctx.fillStyle = '#14532d';
        ctx.fillRect(sx + 2, sy + 2, pw - 4, ph - 4);
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 2.0;
        ctx.strokeRect(sx + 2, sy + 2, pw - 4, ph - 4);
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 1.0;
        ctx.setLineDash([4, 3]);
        ctx.strokeRect(sx + 4.5, sy + 4.5, pw - 9, ph - 9);
        ctx.setLineDash([]);

        // Steel Roller Coaster Circuit (north-west / north span)
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 3.0;
        ctx.beginPath();
        ctx.roundRect(sx + 10, sy + 10, pw * 0.56, ph * 0.36, 12);
        ctx.stroke();
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 1.1;
        ctx.stroke();

        // Coaster station roof
        ctx.fillStyle = '#991b1b';
        ctx.fillRect(sx + 14, sy + ph * 0.36, pw * 0.24, ph * 0.11);

        // Giant Spoked Ferris Wheel centerpiece (north-east)
        const fwX = sx + pw * 0.78;
        const fwY = sy + ph * 0.34;
        const fwR = Math.min(pw, ph) * 0.18;
        ctx.strokeStyle = '#94a3b8';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(fwX - fwR * 0.6, fwY + fwR * 1.12);
        ctx.lineTo(fwX, fwY);
        ctx.lineTo(fwX + fwR * 0.6, fwY + fwR * 1.12);
        ctx.stroke();
        ctx.strokeStyle = '#facc15';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(fwX, fwY, fwR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.lineWidth = 0.9;
        for (let k = 0; k < 8; k++) {
          const ang = (Math.PI * 2 * k) / 8;
          ctx.beginPath();
          ctx.moveTo(fwX, fwY);
          ctx.lineTo(fwX + Math.cos(ang) * fwR, fwY + Math.sin(ang) * fwR);
          ctx.stroke();
          ctx.fillStyle = k % 2 === 0 ? '#ef4444' : '#38bdf8';
          ctx.beginPath();
          ctx.arc(fwX + Math.cos(ang) * fwR, fwY + Math.sin(ang) * fwR, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }

        // Midway promenade spine & carnival big-top tents
        ctx.fillStyle = '#d6d3d1';
        ctx.fillRect(sx + 10, sy + ph * 0.56, pw - 20, ph * 0.13);
        ctx.fillStyle = '#dc2626';
        ctx.beginPath();
        ctx.arc(sx + pw * 0.25, sy + ph * 0.78, Math.min(pw, ph) * 0.11, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.arc(sx + pw * 0.25, sy + ph * 0.78, Math.min(pw, ph) * 0.05, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#2563eb';
        ctx.fillRect(sx + pw * 0.55, sy + ph * 0.71, pw * 0.28, ph * 0.15);
        ctx.strokeStyle = '#93c5fd';
        ctx.lineWidth = 1.0;
        ctx.strokeRect(sx + pw * 0.55, sy + ph * 0.71, pw * 0.28, ph * 0.15);

        // Entrance gate apron (south edge)
        ctx.fillStyle = '#b45309';
        ctx.fillRect(sx + pw * 0.4, sy + ph - 7, pw * 0.2, 6);
        ctx.fillStyle = '#fde047';
        ctx.fillRect(sx + pw * 0.44, sy + ph - 5, pw * 0.12, 2.5);
      } else if (poi.type === 'park_zoo') {
        // 7x8 / 8x7 Highland Park & Metro Zoo: woodland enclosures, savanna paddock, aquatic pond & visitor loop
        ctx.fillStyle = '#052e16';
        ctx.fillRect(sx, sy, pw, ph);
        ctx.fillStyle = '#14532d';
        ctx.fillRect(sx + 2, sy + 2, pw - 4, ph - 4);
        ctx.strokeStyle = '#eab308';
        ctx.lineWidth = 1.8;
        ctx.strokeRect(sx + 2, sy + 2, pw - 4, ph - 4);
        ctx.strokeStyle = '#713f12';
        ctx.lineWidth = 1.0;
        ctx.strokeRect(sx + 4.5, sy + 4.5, pw - 9, ph - 9);

        // North-west lush woodland habitat
        ctx.fillStyle = '#166534';
        ctx.beginPath();
        ctx.roundRect(sx + 8, sy + 8, pw * 0.42, ph * 0.36, 6);
        ctx.fill();
        ctx.strokeStyle = '#4ade80';
        ctx.lineWidth = 0.9;
        ctx.stroke();

        // North-east golden savanna paddock
        ctx.fillStyle = '#a16207';
        ctx.beginPath();
        ctx.roundRect(sx + pw * 0.56, sy + 8, pw * 0.36, ph * 0.38, 6);
        ctx.fill();
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 1.0;
        ctx.stroke();

        // South-west aquatic pond & rocky shore
        ctx.fillStyle = '#0369a1';
        ctx.beginPath();
        ctx.ellipse(sx + pw * 0.31, sy + ph * 0.72, pw * 0.21, ph * 0.16, -0.18, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#7dd3fc';
        ctx.lineWidth = 1.1;
        ctx.stroke();

        // South-east safari conservatory & timber stables
        ctx.fillStyle = '#9a3412';
        ctx.fillRect(sx + pw * 0.62, sy + ph * 0.63, pw * 0.26, ph * 0.2);
        ctx.strokeStyle = '#fed7aa';
        ctx.lineWidth = 1.0;
        ctx.strokeRect(sx + pw * 0.62, sy + ph * 0.63, pw * 0.26, ph * 0.2);

        // Meandering stone visitor loop & central plaza
        ctx.strokeStyle = '#d6d3d1';
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.ellipse(sx + pw * 0.5, sy + ph * 0.51, pw * 0.32, ph * 0.29, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#a8a29e';
        ctx.beginPath();
        ctx.arc(sx + pw * 0.5, sy + ph * 0.51, Math.min(pw, ph) * 0.08, 0, Math.PI * 2);
        ctx.fill();

        // Entrance gate apron (south edge)
        ctx.fillStyle = '#78350f';
        ctx.fillRect(sx + pw * 0.42, sy + ph - 7, pw * 0.16, 6);
        ctx.fillStyle = '#facc15';
        ctx.fillRect(sx + pw * 0.45, sy + ph - 5, pw * 0.1, 2.5);
      } else if (poi.type === 'hospital') {
        // Multi-tile Hospital Campus Wing & Apron
        ctx.fillStyle = '#1e3a8a';
        ctx.fillRect(sx, sy, pw, ph);
        ctx.fillStyle = '#2563eb';
        ctx.fillRect(sx + 3, sy + 3, pw - 6, ph - 6);
        ctx.strokeStyle = '#bfdbfe';
        ctx.lineWidth = 1.3;
        ctx.strokeRect(sx + 3, sy + 3, pw - 6, ph - 6);
      } else if (poi.type === 'ferry_terminal') {
        // 2x2 Waterfront Ferry Terminal Quay, Concourse Shed & Water-Facing Pilings
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(sx, sy, pw, ph);
        ctx.fillStyle = '#0369a1';
        ctx.fillRect(sx + 3, sy + 3, pw - 6, ph - 6);
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(sx + 2, sy + 2, pw - 4, ph - 4);

        // Timber/steel boarding apron bollards along water-adjacent edges
        ctx.fillStyle = '#bae6fd';
        for (let dy = 0; dy < r.h; dy++) {
          for (let dx = 0; dx < r.w; dx++) {
            const gx = r.x + dx;
            const gy = r.y + dy;
            const txPx = gx * TILE_SIZE;
            const tyPx = gy * TILE_SIZE;
            if (inBounds(gx, gy + 1) && gameState.zoneArr[idxOf(gx, gy + 1)] === 0) {
              ctx.fillRect(txPx + 4, tyPx + TILE_SIZE - 4, 4, 3);
              ctx.fillRect(txPx + TILE_SIZE - 8, tyPx + TILE_SIZE - 4, 4, 3);
            }
            if (inBounds(gx, gy - 1) && gameState.zoneArr[idxOf(gx, gy - 1)] === 0) {
              ctx.fillRect(txPx + 4, tyPx + 1, 4, 3);
              ctx.fillRect(txPx + TILE_SIZE - 8, tyPx + 1, 4, 3);
            }
          }
        }
      } else if (poi.type === 'mall') {
        // Contiguous Regional Shopping Centre: deep purple roof fill + bright blue outer perimeter stroke
        const mallTiles =
          poi.tiles && poi.tiles.length > 0
            ? poi.tiles
            : Array.from({ length: r.w * r.h }, (_, idx) => ({
                x: r.x + (idx % r.w),
                y: r.y + Math.floor(idx / r.w),
              }));
        const mallSet = new Set<number>(mallTiles.map((t) => idxOf(t.x, t.y)));

        ctx.fillStyle = '#581c87';
        for (const t of mallTiles) {
          ctx.fillRect(
            t.x * TILE_SIZE,
            t.y * TILE_SIZE,
            TILE_SIZE + 0.5,
            TILE_SIZE + 0.5
          );
        }

        // Subtle interior skylight atrium strips on core tiles
        ctx.fillStyle = '#6d28d9';
        for (const t of mallTiles) {
          const innerH =
            mallSet.has(idxOf(t.x - 1, t.y)) && mallSet.has(idxOf(t.x + 1, t.y));
          const innerV =
            mallSet.has(idxOf(t.x, t.y - 1)) && mallSet.has(idxOf(t.x, t.y + 1));
          if (innerH && innerV) {
            ctx.fillRect(
              t.x * TILE_SIZE + 5,
              t.y * TILE_SIZE + 5,
              TILE_SIZE - 10,
              TILE_SIZE - 10
            );
          }
        }

        // Crisp seamless blue outer perimeter stroke around the contiguous mall shape
        ctx.lineCap = 'square';
        ctx.beginPath();
        for (const t of mallTiles) {
          const px = t.x * TILE_SIZE;
          const py = t.y * TILE_SIZE;
          if (!inBounds(t.x, t.y - 1) || !mallSet.has(idxOf(t.x, t.y - 1))) {
            ctx.moveTo(px, py);
            ctx.lineTo(px + TILE_SIZE, py);
          }
          if (!inBounds(t.x, t.y + 1) || !mallSet.has(idxOf(t.x, t.y + 1))) {
            ctx.moveTo(px, py + TILE_SIZE);
            ctx.lineTo(px + TILE_SIZE, py + TILE_SIZE);
          }
          if (!inBounds(t.x - 1, t.y) || !mallSet.has(idxOf(t.x - 1, t.y))) {
            ctx.moveTo(px, py);
            ctx.lineTo(px, py + TILE_SIZE);
          }
          if (!inBounds(t.x + 1, t.y) || !mallSet.has(idxOf(t.x + 1, t.y))) {
            ctx.moveTo(px + TILE_SIZE, py);
            ctx.lineTo(px + TILE_SIZE, py + TILE_SIZE);
          }
        }
        ctx.strokeStyle = '#1d4ed8';
        ctx.lineWidth = 3.6;
        ctx.stroke();
        ctx.strokeStyle = '#60a5fa';
        ctx.lineWidth = 1.6;
        ctx.stroke();
      } else if (poi.type === 'marina') {
        // 4x4 / 4x5 Land+Water Marina & Yacht Club: shoreline clubhouse + timber finger piers & moored yachts
        const landRows = poi.waterRect ? Math.max(1, poi.waterRect.y - r.y) : Math.min(2, r.h);
        const landH = landRows * TILE_SIZE;
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(sx, sy, pw, landH);
        ctx.fillStyle = '#1e3a8a';
        ctx.fillRect(sx + 3, sy + 3, pw - 6, landH - 6);
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(sx + 2, sy + 2, pw - 4, landH - 4);

        // Yacht Club clubhouse roof wings & harbourside terrace deck
        ctx.fillStyle = '#334155';
        ctx.fillRect(sx + 8, sy + 6, pw - 16, landH * 0.48);
        ctx.strokeStyle = '#93c5fd';
        ctx.lineWidth = 1;
        ctx.strokeRect(sx + 8, sy + 6, pw - 16, landH * 0.48);
        ctx.fillStyle = '#92400e';
        ctx.fillRect(sx + 6, sy + landH * 0.62, pw - 12, landH * 0.28);

        // Main timber boardwalk quay edge + extending finger piers across water rows
        const quayY = sy + landH;
        const slipH = Math.max(TILE_SIZE, ph - landH - 4);
        ctx.fillStyle = '#92400e';
        ctx.fillRect(sx + 2, quayY - 3, pw - 4, 6);
        for (const pxFrac of [0.14, 0.5, 0.86]) {
          const pierX = sx + pw * pxFrac - 2;
          ctx.fillStyle = '#b45309';
          ctx.fillRect(pierX, quayY + 2, 4, slipH);
          ctx.fillStyle = '#d97706';
          ctx.fillRect(pierX + 0.8, quayY + 2, 2.4, slipH - 1);
        }

        // Moored yachts and sailboats inside water slips alongside the finger piers
        const slipOffsets = [
          { xFrac: 0.26, deck: '#e0f2fe', trim: '#0284c7', isSail: true },
          { xFrac: 0.39, deck: '#fef3c7', trim: '#b45309', isSail: false },
          { xFrac: 0.62, deck: '#f8fafc', trim: '#1d4ed8', isSail: true },
          { xFrac: 0.75, deck: '#e2e8f0', trim: '#0f766e', isSail: false },
        ];
        const slipRows = Math.max(1, r.h - landRows);
        for (let row = 0; row < slipRows; row++) {
          const boatY = quayY + 12 + row * TILE_SIZE * 0.84;
          if (boatY + 8 > sy + ph) break;
          for (let si = 0; si < slipOffsets.length; si++) {
            const spec = slipOffsets[si];
            if ((row + si) % 5 === 4) continue; // leave occasional open slip
            const bx = sx + pw * spec.xFrac;
            // Pointed yacht hull facing north into the quay
            ctx.fillStyle = '#f8fafc';
            ctx.strokeStyle = '#1e293b';
            ctx.lineWidth = 0.8;
            ctx.beginPath();
            ctx.moveTo(bx, boatY - 6.5);
            ctx.quadraticCurveTo(bx + 3.2, boatY - 1.5, bx + 2.6, boatY + 5.8);
            ctx.lineTo(bx - 2.6, boatY + 5.8);
            ctx.quadraticCurveTo(bx - 3.2, boatY - 1.5, bx, boatY - 6.5);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();

            // Cabin / cockpit & trim stripe
            ctx.fillStyle = spec.deck;
            ctx.fillRect(bx - 1.5, boatY - 2.2, 3, 5.2);
            ctx.fillStyle = spec.trim;
            ctx.fillRect(bx - 1.1, boatY + 0.6, 2.2, 2.4);

            // Sailboat mast & folded boom
            if (spec.isSail) {
              ctx.strokeStyle = '#94a3b8';
              ctx.lineWidth = 0.9;
              ctx.beginPath();
              ctx.moveTo(bx, boatY - 1.4);
              ctx.lineTo(bx + 0.4, boatY + 3.8);
              ctx.stroke();
              ctx.fillStyle = '#ffffff';
              ctx.beginPath();
              ctx.arc(bx, boatY - 1.4, 1.0, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }
      } else if (poi.type === 'beach_pavilion') {
        // Timber Boardwalk & Coastal Pavilion backing onto a beach strip
        ctx.fillStyle = '#92400e';
        ctx.fillRect(sx, sy + ph - 6, pw, 6);
        ctx.fillStyle = '#0369a1';
        ctx.fillRect(sx + 3, sy + 2, pw - 6, ph - 8);
        ctx.strokeStyle = '#f8fafc';
        ctx.lineWidth = 1.4;
        ctx.strokeRect(sx + 3, sy + 2, pw - 6, ph - 8);
      } else if (poi.type === 'lighthouse') {
        // Island Lighthouse stone apron, red-and-white tower ring, and beacon halo
        const cx = sx + pw * 0.5;
        const cy = sy + ph * 0.5;
        ctx.fillStyle = 'rgba(253, 224, 71, 0.24)';
        ctx.beginPath();
        ctx.arc(cx, cy, TILE_SIZE * 0.72, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#334155';
        ctx.beginPath();
        ctx.arc(cx, cy, TILE_SIZE * 0.38, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#dc2626';
        ctx.beginPath();
        ctx.arc(cx, cy, TILE_SIZE * 0.28, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.arc(cx, cy, TILE_SIZE * 0.14, 0, Math.PI * 2);
        ctx.fill();
      } else if (poi.type === 'island_attraction' || poi.type === 'petting_zoo') {
        // Petting Zoo & Farm Paddock
        ctx.fillStyle = '#14532d';
        ctx.fillRect(sx, sy, pw, ph);
        ctx.strokeStyle = '#a16207';
        ctx.lineWidth = 2.0;
        ctx.strokeRect(sx + 2, sy + 2, pw - 4, ph - 4);
        ctx.fillStyle = '#991b1b';
        ctx.fillRect(sx + 6, sy + 6, pw * 0.44, ph * 0.44);
        ctx.strokeStyle = '#fde68a';
        ctx.lineWidth = 1.0;
        ctx.strokeRect(sx + 6, sy + 6, pw * 0.44, ph * 0.44);
        if (poi.type === 'petting_zoo') {
          ctx.fillStyle = '#a16207';
          ctx.beginPath();
          ctx.roundRect(sx + pw * 0.56, sy + ph * 0.52, pw * 0.34, ph * 0.34, 4);
          ctx.fill();
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 0.8;
          ctx.stroke();
        }
      }
      ctx.restore();
    }
  }

  // 1f. Render Port & Harbour Industrial District (Navy blue outer perimeter over buildable Industrial Yellow tiles)
  if (!isUndergroundView && gameState.portComplex?.tiles?.length) {
    const port = gameState.portComplex;
    const portSet = new Set<number>(port.tiles.map((t) => idxOf(t.x, t.y)));
    let pMinX = GRID_W;
    let pMaxX = 0;
    let pMinY = GRID_H;
    let pMaxY = 0;
    for (const t of port.tiles) {
      if (t.x < pMinX) pMinX = t.x;
      if (t.x > pMaxX) pMaxX = t.x;
      if (t.y < pMinY) pMinY = t.y;
      if (t.y > pMaxY) pMaxY = t.y;
    }

    if (pMaxX >= minX - 2 && pMinX <= maxX + 2 && pMaxY >= minY - 2 && pMinY <= maxY + 2) {
      ctx.save();
      if (isElevatedView) ctx.globalAlpha = 0.38;

      // Subtle warm industrial-yellow tint reinforcement on non-road port tiles when no diagnostic heatmap is active
      if (opts.overlayMode === 'none') {
        for (const t of port.tiles) {
          if (t.x < minX - 1 || t.x > maxX + 1 || t.y < minY - 1 || t.y > maxY + 1) continue;
          const ti = idxOf(t.x, t.y);
          if (gameState.roadTierArr[ti] === 0 && gameState.zoneArr[ti] === 4) {
            ctx.fillStyle = 'rgba(234, 179, 8, 0.16)';
            ctx.fillRect(t.x * TILE_SIZE + 0.5, t.y * TILE_SIZE + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);
          }
        }
      }

      // Draw crisp navy blue perimeter outline strictly along the outer boundary of the Port zone
      ctx.lineCap = 'square';
      ctx.strokeStyle = '#172554';
      ctx.lineWidth = 4.4;
      ctx.beginPath();
      for (const t of port.tiles) {
        if (t.x < minX - 1 || t.x > maxX + 1 || t.y < minY - 1 || t.y > maxY + 1) continue;
        const px = t.x * TILE_SIZE;
        const py = t.y * TILE_SIZE;
        if (!inBounds(t.x, t.y - 1) || !portSet.has(idxOf(t.x, t.y - 1))) {
          ctx.moveTo(px, py);
          ctx.lineTo(px + TILE_SIZE, py);
        }
        if (!inBounds(t.x, t.y + 1) || !portSet.has(idxOf(t.x, t.y + 1))) {
          ctx.moveTo(px, py + TILE_SIZE);
          ctx.lineTo(px + TILE_SIZE, py + TILE_SIZE);
        }
        if (!inBounds(t.x - 1, t.y) || !portSet.has(idxOf(t.x - 1, t.y))) {
          ctx.moveTo(px, py);
          ctx.lineTo(px, py + TILE_SIZE);
        }
        if (!inBounds(t.x + 1, t.y) || !portSet.has(idxOf(t.x + 1, t.y))) {
          ctx.moveTo(px + TILE_SIZE, py);
          ctx.lineTo(px + TILE_SIZE, py + TILE_SIZE);
        }
      }
      ctx.stroke();

      // Inner bright navy-royal highlight along the outer perimeter for contrast against dark roads & water
      ctx.strokeStyle = '#1e40af';
      ctx.lineWidth = 2.0;
      ctx.stroke();

      // Waterfront cargo piers extending into verified open water + docked freighters
      {
        const edgeTiles = port.tiles
          .filter((t) => {
            if (port.berthEdgeDir === 'S') {
              return (
                inBounds(t.x, t.y + 1) &&
                gameState.zoneArr[idxOf(t.x, t.y + 1)] === 0 &&
                !portSet.has(idxOf(t.x, t.y + 1))
              );
            }
            return (
              inBounds(t.x + 1, t.y) &&
              gameState.zoneArr[idxOf(t.x + 1, t.y)] === 0 &&
              !portSet.has(idxOf(t.x + 1, t.y))
            );
          })
          .sort((a, b) => (port.berthEdgeDir === 'S' ? a.x - b.x : a.y - b.y));

        if (edgeTiles.length >= 4) {
          const pierIndices =
            edgeTiles.length >= 14
              ? [
                  Math.floor(edgeTiles.length * 0.16),
                  Math.floor(edgeTiles.length * 0.5),
                  Math.floor(edgeTiles.length * 0.84),
                ]
              : [Math.floor(edgeTiles.length * 0.25), Math.floor(edgeTiles.length * 0.75)];

          for (let pi = 0; pi < pierIndices.length; pi++) {
            const anchorT = edgeTiles[pierIndices[pi]];
            if (
              anchorT.x < minX - 3 ||
              anchorT.x > maxX + 3 ||
              anchorT.y < minY - 3 ||
              anchorT.y > maxY + 3
            ) {
              continue;
            }
            const px = anchorT.x * TILE_SIZE;
            const py = anchorT.y * TILE_SIZE;

            if (port.berthEdgeDir === 'S') {
              const hasDeepWater =
                inBounds(anchorT.x, anchorT.y + 2) &&
                gameState.zoneArr[idxOf(anchorT.x, anchorT.y + 2)] === 0 &&
                inBounds(anchorT.x, anchorT.y + 3) &&
                gameState.zoneArr[idxOf(anchorT.x, anchorT.y + 3)] === 0;
              const pierLen = hasDeepWater ? TILE_SIZE * 2.1 : TILE_SIZE * 1.1;
              const pierW = 9;
              const pierX = px + (TILE_SIZE - pierW) * 0.5;
              const pierY = py + TILE_SIZE;

              // Concrete pier deck & timber fendering
              ctx.fillStyle = '#334155';
              ctx.fillRect(pierX - 1.5, pierY - 1, pierW + 3, pierLen + 1);
              ctx.fillStyle = '#64748b';
              ctx.fillRect(pierX, pierY - 1, pierW, pierLen);
              ctx.strokeStyle = '#93c5fd';
              ctx.lineWidth = 0.9;
              ctx.strokeRect(pierX, pierY, pierW, pierLen);

              // Gantry crane bridge + cargo containers on pier apron
              ctx.fillStyle = '#ea580c';
              ctx.fillRect(pierX - 2, pierY + pierLen * 0.42, pierW + 4, 3.2);
              ctx.fillStyle = '#2563eb';
              ctx.fillRect(pierX + 1.5, pierY + 4, 3, 5.5);
              ctx.fillStyle = '#eab308';
              ctx.fillRect(pierX + 5, pierY + 5.5, 2.5, 4.5);

              // Docked cargo vessel beside pier if neighboring water column is also open
              if (
                hasDeepWater &&
                inBounds(anchorT.x + 1, anchorT.y + 1) &&
                gameState.zoneArr[idxOf(anchorT.x + 1, anchorT.y + 1)] === 0 &&
                gameState.zoneArr[idxOf(anchorT.x + 1, anchorT.y + 2)] === 0
              ) {
                const shipX = pierX + pierW + 3.5;
                const shipY = pierY + 3;
                const shipH = pierLen - 2;
                ctx.fillStyle = '#1e293b';
                ctx.strokeStyle = '#cbd5e1';
                ctx.lineWidth = 0.8;
                ctx.beginPath();
                ctx.moveTo(shipX + 3.5, shipY);
                ctx.lineTo(shipX + 7, shipY + 5);
                ctx.lineTo(shipX + 7, shipY + shipH - 5);
                ctx.lineTo(shipX + 3.5, shipY + shipH);
                ctx.lineTo(shipX, shipY + shipH - 5);
                ctx.lineTo(shipX, shipY + 5);
                ctx.closePath();
                ctx.fill();
                ctx.stroke();

                // Cargo ship wheelhouse & container stacks
                ctx.fillStyle = '#f8fafc';
                ctx.fillRect(shipX + 1.2, shipY + 4.5, 4.6, 4.2);
                ctx.fillStyle = '#dc2626';
                ctx.fillRect(shipX + 1.3, shipY + 11, 2.1, 7);
                ctx.fillStyle = '#2563eb';
                ctx.fillRect(shipX + 3.7, shipY + 12, 2.0, 6.5);
                ctx.fillStyle = '#16a34a';
                ctx.fillRect(shipX + 1.5, shipY + 20, 4.0, 5.5);
              }
            } else {
              const hasWideChannel =
                inBounds(anchorT.x + 2, anchorT.y) &&
                gameState.zoneArr[idxOf(anchorT.x + 2, anchorT.y)] === 0;
              const pierLen = hasWideChannel ? TILE_SIZE * 1.45 : TILE_SIZE * 0.85;
              const pierH = 8;
              const pierX = px + TILE_SIZE;
              const pierY = py + (TILE_SIZE - pierH) * 0.5;

              ctx.fillStyle = '#334155';
              ctx.fillRect(pierX - 1, pierY - 1.5, pierLen + 1, pierH + 3);
              ctx.fillStyle = '#64748b';
              ctx.fillRect(pierX - 1, pierY, pierLen, pierH);
              ctx.strokeStyle = '#93c5fd';
              ctx.lineWidth = 0.9;
              ctx.strokeRect(pierX, pierY, pierLen, pierH);

              ctx.fillStyle = '#ea580c';
              ctx.fillRect(pierX + pierLen * 0.48, pierY - 1.5, 3, pierH + 3);

              if (
                hasWideChannel &&
                inBounds(anchorT.x + 1, anchorT.y + 1) &&
                gameState.zoneArr[idxOf(anchorT.x + 1, anchorT.y + 1)] === 0
              ) {
                const shipX = pierX + 2;
                const shipY = pierY + pierH + 3;
                const shipW = pierLen - 2;
                ctx.fillStyle = '#1e293b';
                ctx.strokeStyle = '#cbd5e1';
                ctx.lineWidth = 0.8;
                ctx.beginPath();
                ctx.moveTo(shipX, shipY + 3);
                ctx.lineTo(shipX + 4, shipY);
                ctx.lineTo(shipX + shipW - 4, shipY);
                ctx.lineTo(shipX + shipW, shipY + 3);
                ctx.lineTo(shipX + shipW - 4, shipY + 6);
                ctx.lineTo(shipX + 4, shipY + 6);
                ctx.closePath();
                ctx.fill();
                ctx.stroke();

                ctx.fillStyle = '#f8fafc';
                ctx.fillRect(shipX + 3.5, shipY + 1.2, 3.8, 3.6);
                ctx.fillStyle = '#dc2626';
                ctx.fillRect(shipX + 9, shipY + 1.2, 5.5, 3.6);
                ctx.fillStyle = '#eab308';
                ctx.fillRect(shipX + 16, shipY + 1.2, 5.5, 3.6);
              }
            }
          }
        }
      }

      // District banner text centered along the Port (zoom-gated)
      if (cam.zoom >= 0.48) {
        const lx = (port.anchor.x + 0.5) * TILE_SIZE;
        const ly = (pMinY + (pMaxY - pMinY) * 0.5) * TILE_SIZE;
        const targetScreenPx = 11;
        const worldFontPx = Math.max(7.5, Math.min(13.5, targetScreenPx / cam.zoom));
        ctx.font = `800 ${worldFontPx.toFixed(2)}px Inter, ui-sans-serif, system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineJoin = 'round';
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.92)';
        ctx.lineWidth = Math.max(2.2, worldFontPx * 0.35);
        ctx.strokeText(`⚓ ${port.name}`, lx, ly);
        ctx.fillStyle = '#fef08a';
        ctx.fillText(`⚓ ${port.name}`, lx, ly);
      }

      ctx.restore();
    }
  }
}
