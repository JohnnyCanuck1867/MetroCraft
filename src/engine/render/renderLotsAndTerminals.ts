import { CardinalEdge, GameState, TILE_SIZE } from '../../types/game';
import { computeBusTerminalStats, EDGE_DELTAS, tileKey } from '../terminals';
import { drawOrangeHatchRect, getItemConstructionState } from './constructionOverlay';
import { CameraState, RenderBounds, RenderOptions, tileToWorldCenter } from './renderUtils';

function drawDirectionalChevron(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angleRad: number,
  fill: string,
  stroke: string,
  size = 5.5
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angleRad);
  ctx.fillStyle = fill;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(size, 0);
  ctx.lineTo(-size * 0.65, -size * 0.72);
  ctx.lineTo(-size * 0.25, 0);
  ctx.lineTo(-size * 0.65, size * 0.72);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

export function renderLotsAndTerminals(
  ctx: CanvasRenderingContext2D,
  gameState: GameState,
  cam: CameraState,
  opts: RenderOptions,
  bounds: RenderBounds
): void {
  if (opts.activeElevationView !== 'all' && opts.activeElevationView !== '0') {
    return;
  }

  const { minX, maxX, minY, maxY } = bounds;

  // 4a. Render Park-and-Ride & Kiss-and-Ride Lots
  for (const pr of gameState.parkRides || []) {
    if (pr.x < minX || pr.x > maxX || pr.y < minY || pr.y > maxY) continue;
    const px = pr.x * TILE_SIZE;
    const py = pr.y * TILE_SIZE;
    const cState = getItemConstructionState(pr);
    ctx.save();
    if (cState === 'draft') ctx.globalAlpha = 0.56;
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = cState === 'under_construction' ? '#f97316' : '#38bdf8';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(px + 2, py + 2, TILE_SIZE - 4, TILE_SIZE - 4, 3);
    ctx.fill();
    ctx.stroke();
    if (cState === 'under_construction') {
      drawOrangeHatchRect(ctx, px + 2, py + 2, TILE_SIZE - 4, TILE_SIZE - 4, 3);
    }
    if (cam.zoom >= 0.65) {
      ctx.fillStyle = '#bae6fd';
      ctx.font = '900 7.5px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('P+R', px + TILE_SIZE / 2, py + TILE_SIZE / 2);
    }
    ctx.restore();
  }

  for (const kr of gameState.kissRides || []) {
    if (kr.x < minX || kr.x > maxX || kr.y < minY || kr.y > maxY) continue;
    const px = kr.x * TILE_SIZE;
    const py = kr.y * TILE_SIZE;
    const cState = getItemConstructionState(kr);
    ctx.save();
    if (cState === 'draft') ctx.globalAlpha = 0.56;
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = cState === 'under_construction' ? '#f97316' : '#2dd4bf';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.roundRect(px + 2.5, py + 2.5, TILE_SIZE - 5, TILE_SIZE - 5, 5);
    ctx.fill();
    ctx.stroke();
    if (cState === 'under_construction') {
      drawOrangeHatchRect(ctx, px + 2.5, py + 2.5, TILE_SIZE - 5, TILE_SIZE - 5, 5);
    }
    if (cam.zoom >= 0.65) {
      ctx.fillStyle = '#99f6e4';
      ctx.font = '900 7.5px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('K&R', px + TILE_SIZE / 2, py + TILE_SIZE / 2);
    }
    ctx.restore();
  }

  // 4b. Render Freeform Surface Bus Terminals (asphalt yard, driveway cutouts, 8-way pill canopy with 7-step capacity gradient, zoom-gated In/Out chevrons)
  for (const term of gameState.busTerminals || []) {
    if (!term.tiles.length) continue;
    const xs = term.tiles.map((t) => t.x);
    const ys = term.tiles.map((t) => t.y);
    if (
      Math.max(...xs) < minX - 2 ||
      Math.min(...xs) > maxX + 2 ||
      Math.max(...ys) < minY - 2 ||
      Math.min(...ys) > maxY + 2
    ) {
      continue;
    }

    const stats = computeBusTerminalStats(gameState, term);
    const stnSet = new Set((term.stationTiles || []).map((t) => tileKey(t.x, t.y)));
    const krSet = new Set((term.kissAndRideTiles || []).map((t) => tileKey(t.x, t.y)));
    const tileSet = new Set(term.tiles.map((t) => tileKey(t.x, t.y)));
    const termState = getItemConstructionState(term);

    ctx.save();
    if (termState === 'draft') ctx.globalAlpha = 0.56;

    // 1) Base grey asphalt yard apron across all terminal tiles
    ctx.fillStyle = '#334155';
    for (const t of term.tiles) {
      ctx.fillRect(t.x * TILE_SIZE + 0.5, t.y * TILE_SIZE + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);
    }

    // 2) Grey/asphalt driveway cutouts extending toward street edge on Entrance & Exit
    const drawDrivewayCutout = (th: { x: number; y: number; edgeDir: CardinalEdge }) => {
      const d = EDGE_DELTAS[th.edgeDir];
      const px = th.x * TILE_SIZE;
      const py = th.y * TILE_SIZE;
      ctx.fillStyle = '#1e293b';
      if (d.dx === 1) ctx.fillRect(px + TILE_SIZE * 0.45, py + 4, TILE_SIZE * 0.72, TILE_SIZE - 8);
      else if (d.dx === -1) ctx.fillRect(px - TILE_SIZE * 0.17, py + 4, TILE_SIZE * 0.72, TILE_SIZE - 8);
      else if (d.dy === 1) ctx.fillRect(px + 4, py + TILE_SIZE * 0.45, TILE_SIZE - 8, TILE_SIZE * 0.72);
      else if (d.dy === -1) ctx.fillRect(px + 4, py - TILE_SIZE * 0.17, TILE_SIZE - 8, TILE_SIZE * 0.72);
    };
    if (term.entrance) drawDrivewayCutout(term.entrance);
    if (term.exit) drawDrivewayCutout(term.exit);

    // Incomplete warning border
    if (term.incomplete) {
      ctx.save();
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 3]);
      for (const t of term.tiles) {
        ctx.strokeRect(t.x * TILE_SIZE + 1.5, t.y * TILE_SIZE + 1.5, TILE_SIZE - 3, TILE_SIZE - 3);
      }
      ctx.restore();
    }

    // 3) Contiguous Pill Canopy Roof spanning orthogonal + diagonal terminal links
    const canopyTiles = term.tiles.filter((t) => !krSet.has(tileKey(t.x, t.y)));
    const canopySet = new Set(canopyTiles.map((t) => tileKey(t.x, t.y)));

    const drawCanopyLayer = (color: string, width: number) => {
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = width;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const t of canopyTiles) {
        const c1 = tileToWorldCenter(t.x, t.y);
        let hasNbr = false;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const nx = t.x + dx;
            const ny = t.y + dy;
            if (!canopySet.has(tileKey(nx, ny))) continue;
            // Skip interior diagonal chords when an orthogonal corner tile bridges the turn cleanly (prevents X pattern in 2x2 boxes)
            if (
              dx !== 0 &&
              dy !== 0 &&
              (canopySet.has(tileKey(t.x + dx, t.y)) || canopySet.has(tileKey(t.x, t.y + dy)))
            ) {
              continue;
            }
            hasNbr = true;
            if (ny > t.y || (ny === t.y && nx > t.x)) {
              const c2 = tileToWorldCenter(nx, ny);
              ctx.beginPath();
              ctx.moveTo(c1.x, c1.y);
              ctx.lineTo(c2.x, c2.y);
              ctx.stroke();
            }
          }
        }
        if (!hasNbr) {
          ctx.beginPath();
          ctx.arc(c1.x, c1.y, width * 0.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    };

    drawCanopyLayer(term.incomplete ? '#f59e0b' : '#0f172a', TILE_SIZE * 0.64);
    drawCanopyLayer(
      term.mode === 'streetcar' ? '#3f3f46' : '#475569',
      TILE_SIZE * 0.52
    );
    drawCanopyLayer(stats.canopyColor, TILE_SIZE * 0.19);

    // Streetcar Terminal steel trackway guideway strips across bays + entrance/exit
    if (term.mode === 'streetcar') {
      ctx.save();
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.25;
      for (const bt of term.tiles) {
        const k = tileKey(bt.x, bt.y);
        if (krSet.has(k) || stnSet.has(k)) continue;
        const cx = bt.x * TILE_SIZE + TILE_SIZE / 2;
        const cy = bt.y * TILE_SIZE + TILE_SIZE / 2;
        ctx.beginPath();
        ctx.moveTo(cx - TILE_SIZE * 0.38, cy - 2.4);
        ctx.lineTo(cx + TILE_SIZE * 0.38, cy - 2.4);
        ctx.moveTo(cx - TILE_SIZE * 0.38, cy + 2.4);
        ctx.lineTo(cx + TILE_SIZE * 0.38, cy + 2.4);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 4) Terminal K&R square curb cutouts
    for (const kt of term.kissAndRideTiles || []) {
      if (!tileSet.has(tileKey(kt.x, kt.y))) continue;
      const px = kt.x * TILE_SIZE;
      const py = kt.y * TILE_SIZE;
      ctx.fillStyle = '#0f172a';
      ctx.strokeStyle = '#2dd4bf';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(px + 3, py + 3, TILE_SIZE - 6, TILE_SIZE - 6, 4);
      ctx.fill();
      ctx.stroke();
      if (cam.zoom >= 0.65) {
        ctx.fillStyle = '#99f6e4';
        ctx.font = '900 7px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('K&R', px + TILE_SIZE / 2, py + TILE_SIZE / 2);
      }
    }

    // 5) Subtle concourse highlight beneath attached station tile(s)
    for (const stTile of term.stationTiles || []) {
      if (stnSet.has(tileKey(stTile.x, stTile.y))) {
        const sc = tileToWorldCenter(stTile.x, stTile.y);
        ctx.strokeStyle = '#e0f2fe';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(sc.x, sc.y, 10.5, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // 5b) Terminal WC & Retail on-tile badges (active gold vs vacant dark)
    if (cam.zoom >= 0.62 && (term.hasWashroom || term.retailSpace)) {
      const badgeBase = tileToWorldCenter(term.tiles[0].x, term.tiles[0].y);
      if (term.hasWashroom) {
        ctx.fillStyle = '#0284c7';
        ctx.strokeStyle = '#e0f2fe';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(badgeBase.x - 12.5, badgeBase.y - 12, 13, 8.5, 2.5);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.font = '900 6px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('WC', badgeBase.x - 6, badgeBase.y - 7.5);
      }
      if (term.retailSpace) {
        const isActiveRet = term.retailSpace.status === 'active';
        ctx.fillStyle = isActiveRet ? '#fbbf24' : '#334155';
        ctx.strokeStyle = isActiveRet ? '#fef08a' : '#94a3b8';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(badgeBase.x + 2, badgeBase.y - 12, 10, 8.5, 2.5);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = isActiveRet ? '#0f172a' : '#cbd5e1';
        ctx.font = '900 6.5px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('R', badgeBase.x + 7, badgeBase.y - 7.5);
      }
    }

    // 6) Zoom-gated Entry (IN) & Exit (OUT) driveway chevron arrows (left-IN / right-OUT when shared)
    if (cam.zoom >= 0.62) {
      const sharesEdge = Boolean(
        term.entrance &&
          term.exit &&
          term.entrance.x === term.exit.x &&
          term.entrance.y === term.exit.y &&
          term.entrance.edgeDir === term.exit.edgeDir
      );
      if (sharesEdge && term.entrance) {
        const d = EDGE_DELTAS[term.entrance.edgeDir];
        const c = tileToWorldCenter(term.entrance.x, term.entrance.y);
        const bx = c.x + d.dx * (TILE_SIZE * 0.44);
        const by = c.y + d.dy * (TILE_SIZE * 0.44);
        // Subtle divider line across the shared driveway throat
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(c.x + d.dx * (TILE_SIZE * 0.25), c.y + d.dy * (TILE_SIZE * 0.25));
        ctx.lineTo(c.x + d.dx * (TILE_SIZE * 0.56), c.y + d.dy * (TILE_SIZE * 0.56));
        ctx.stroke();
        ctx.restore();
        // Looking inward (-d.dx, -d.dy): left side is (-d.dy, +d.dx), right side is (+d.dy, -d.dx)
        const laneShift = TILE_SIZE * 0.21;
        drawDirectionalChevron(
          ctx,
          bx + -d.dy * laneShift,
          by + d.dx * laneShift,
          Math.atan2(-d.dy, -d.dx),
          '#34d399',
          '#064e3b',
          4.5
        );
        drawDirectionalChevron(
          ctx,
          bx + d.dy * laneShift,
          by + -d.dx * laneShift,
          Math.atan2(d.dy, d.dx),
          '#fbbf24',
          '#78350f',
          4.5
        );
      } else {
        if (term.entrance) {
          const d = EDGE_DELTAS[term.entrance.edgeDir];
          const c = tileToWorldCenter(term.entrance.x, term.entrance.y);
          const ax = c.x + d.dx * (TILE_SIZE * 0.44);
          const ay = c.y + d.dy * (TILE_SIZE * 0.44);
          // Point inward (-d.dx, -d.dy)
          drawDirectionalChevron(
            ctx,
            ax,
            ay,
            Math.atan2(-d.dy, -d.dx),
            '#34d399',
            '#064e3b',
            5.2
          );
        }
        if (term.exit) {
          const d = EDGE_DELTAS[term.exit.edgeDir];
          const c = tileToWorldCenter(term.exit.x, term.exit.y);
          const ax = c.x + d.dx * (TILE_SIZE * 0.44);
          const ay = c.y + d.dy * (TILE_SIZE * 0.44);
          // Point outward (+d.dx, +d.dy)
          drawDirectionalChevron(
            ctx,
            ax,
            ay,
            Math.atan2(d.dy, d.dx),
            '#fbbf24',
            '#78350f',
            5.2
          );
        }
      }
    }

    if (termState === 'under_construction') {
      for (const t of term.tiles) {
        drawOrangeHatchRect(
          ctx,
          t.x * TILE_SIZE + 1,
          t.y * TILE_SIZE + 1,
          TILE_SIZE - 2,
          TILE_SIZE - 2
        );
      }
    } else if (termState === 'draft') {
      ctx.save();
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([4, 3]);
      for (const t of term.tiles) {
        ctx.strokeRect(
          t.x * TILE_SIZE + 1.5,
          t.y * TILE_SIZE + 1.5,
          TILE_SIZE - 3,
          TILE_SIZE - 3
        );
      }
      ctx.restore();
    }

    ctx.restore();
  }

  // 4b-ii. Intermodal concourse canopy bridges linking abutting Bus & Streetcar Terminals
  const termsList = gameState.busTerminals || [];
  for (let i = 0; i < termsList.length; i++) {
    const a = termsList[i];
    if (!a.tiles.length || a.incomplete) continue;
    for (let j = i + 1; j < termsList.length; j++) {
      const b = termsList[j];
      if (!b.tiles.length || b.incomplete) continue;
      const aKr = new Set((a.kissAndRideTiles || []).map((t) => tileKey(t.x, t.y)));
      const bKr = new Set((b.kissAndRideTiles || []).map((t) => tileKey(t.x, t.y)));
      const aTiles = a.tiles.filter((t) => !aKr.has(tileKey(t.x, t.y)));
      const bTiles = b.tiles.filter((t) => !bKr.has(tileKey(t.x, t.y)));
      let bridgePair: [{ x: number; y: number }, { x: number; y: number }] | null = null;
      for (const ta of aTiles) {
        for (const tb of bTiles) {
          const dx = Math.abs(ta.x - tb.x);
          const dy = Math.abs(ta.y - tb.y);
          if (dx + dy === 1) {
            bridgePair = [ta, tb];
            break;
          }
          if (!bridgePair && dx <= 1 && dy <= 1) {
            bridgePair = [ta, tb];
          }
        }
        if (
          bridgePair &&
          Math.abs(bridgePair[0].x - bridgePair[1].x) +
            Math.abs(bridgePair[0].y - bridgePair[1].y) ===
            1
        ) {
          break;
        }
      }
      if (!bridgePair) continue;
      const [ta, tb] = bridgePair;
      const c1 = tileToWorldCenter(ta.x, ta.y);
      const c2 = tileToWorldCenter(tb.x, tb.y);
      const mx = (c1.x + c2.x) * 0.5;
      const my = (c1.y + c2.y) * 0.5;
      const aDraft = getItemConstructionState(a) === 'draft';
      const bDraft = getItemConstructionState(b) === 'draft';
      ctx.save();
      if (aDraft || bDraft) ctx.globalAlpha = 0.56;
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = TILE_SIZE * 0.58;
      ctx.beginPath();
      ctx.moveTo(c1.x, c1.y);
      ctx.lineTo(c2.x, c2.y);
      ctx.stroke();

      ctx.strokeStyle = '#475569';
      ctx.lineWidth = TILE_SIZE * 0.44;
      ctx.beginPath();
      ctx.moveTo(c1.x, c1.y);
      ctx.lineTo(c2.x, c2.y);
      ctx.stroke();

      ctx.fillStyle = '#38bdf8';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(mx, my, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }
}
