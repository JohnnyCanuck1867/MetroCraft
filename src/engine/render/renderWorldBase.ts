import {
  GRID_H,
  GRID_W,
  GameState,
  TILE_SIZE,
  ZONE_PALETTE,
} from '../../types/game';
import { idxOf, inBounds } from '../cityGenerator';
import {
  CameraState,
  RenderBounds,
  RenderOptions,
  hexToRgba,
  traceSmoothPolyline,
} from './renderUtils';
import { renderHighwaysAndRamps } from './renderHighwaysAndRamps';
import { renderRegionalRailUnderRoads } from './renderRegionalRail';
import { renderRoadLabels } from './renderRoadLabels';
import { renderSurfaceRoads } from './renderSurfaceRoads';
import { renderWorldComplexes } from './renderWorldComplexes';

function tileHash(x: number, y: number, salt: number): number {
  let h = (x * 374761393 + y * 668265263 + salt * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function isLandTile(gameState: GameState, x: number, y: number): boolean {
  if (!inBounds(x, y)) return false;
  const i = idxOf(x, y);
  return gameState.zoneArr[i] !== 0 || gameState.roadTierArr[i] > 0;
}

function drawRoofFootprint(
  ctx: CanvasRenderingContext2D,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
  shadowOff: number,
  shadowAlpha: number,
  roofFill: string,
  edgeStroke: string
): void {
  if (shadowOff > 0) {
    ctx.fillStyle = `rgba(15, 23, 42, ${shadowAlpha})`;
    ctx.fillRect(rx + shadowOff, ry + shadowOff, rw, rh);
  }
  ctx.fillStyle = roofFill;
  ctx.fillRect(rx, ry, rw, rh);
  ctx.strokeStyle = edgeStroke;
  ctx.lineWidth = 0.55;
  ctx.strokeRect(rx + 0.15, ry + 0.15, Math.max(0.5, rw - 0.3), Math.max(0.5, rh - 0.3));
}

function drawParkCanopies(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  px: number,
  py: number
): void {
  const count = 2 + Math.floor(tileHash(x, y, 11) * 3);
  for (let k = 0; k < count; k++) {
    const cx = px + 3 + tileHash(x, y, 20 + k * 3) * (TILE_SIZE - 6);
    const cy = py + 3 + tileHash(x, y, 21 + k * 3) * (TILE_SIZE - 6);
    const r = 1.9 + tileHash(x, y, 22 + k * 3) * 1.9;
    ctx.fillStyle = 'rgba(2, 44, 34, 0.28)';
    ctx.beginPath();
    ctx.arc(cx + 0.8, cy + 0.85, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = k % 3 === 0 ? 'rgba(20, 83, 45, 0.72)' : k % 3 === 1 ? 'rgba(21, 128, 61, 0.7)' : 'rgba(34, 197, 94, 0.48)';
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(134, 239, 172, 0.24)';
    ctx.beginPath();
    ctx.arc(cx - r * 0.28, cy - r * 0.28, r * 0.42, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawZoneBlockDetail(
  ctx: CanvasRenderingContext2D,
  z: number,
  dens: number,
  x: number,
  y: number,
  px: number,
  py: number
): void {
  if (dens < 1) return;
  const flip = tileHash(x, y, 3) > 0.5;
  const jitter = (tileHash(x, y, 7) - 0.5) * 1.4;

  if (z === 2) {
    // Residential: cottages at d1, mid-rise row/apartments at d2, taller towers at d3
    if (dens === 1) {
      const houses = tileHash(x, y, 13) > 0.4 ? 3 : 2;
      const slots: [number, number, number, number][] = flip
        ? [
            [2.1, 2.2, 5.4, 4.8],
            [9.6, 3.0, 5.0, 4.6],
            [4.8, 9.6, 6.2, 4.6],
          ]
        : [
            [2.4, 2.4, 4.8, 5.2],
            [9.2, 8.8, 5.2, 5.0],
            [9.4, 2.2, 4.8, 4.5],
          ];
      for (let k = 0; k < houses; k++) {
        const [ox, oy, rw, rh] = slots[k];
        drawRoofFootprint(
          ctx,
          px + ox,
          py + oy,
          rw,
          rh,
          0.9,
          0.22,
          k === 1 ? 'rgba(254, 202, 202, 0.34)' : 'rgba(248, 250, 252, 0.28)',
          'rgba(127, 29, 29, 0.32)'
        );
      }
    } else if (dens === 2) {
      if (flip) {
        drawRoofFootprint(ctx, px + 2, py + 2 + jitter * 0.4, 12.2, 5.2, 1.35, 0.28, 'rgba(254, 202, 202, 0.36)', 'rgba(127, 29, 29, 0.42)');
        drawRoofFootprint(ctx, px + 2.6, py + 9.4, 10.6, 4.8, 1.35, 0.28, 'rgba(241, 245, 249, 0.3)', 'rgba(127, 29, 29, 0.4)');
      } else {
        drawRoofFootprint(ctx, px + 2.2, py + 2.2, 5.2, 12.0, 1.35, 0.28, 'rgba(254, 202, 202, 0.34)', 'rgba(127, 29, 29, 0.42)');
        drawRoofFootprint(ctx, px + 9.4, py + 2.8, 4.8, 10.8, 1.35, 0.28, 'rgba(241, 245, 249, 0.3)', 'rgba(127, 29, 29, 0.4)');
      }
    } else {
      drawRoofFootprint(ctx, px + 2.2, py + 2.0, 11.4, 11.6, 2.1, 0.36, 'rgba(254, 226, 226, 0.36)', 'rgba(127, 29, 29, 0.52)');
      drawRoofFootprint(ctx, px + 4.8, py + 4.6, 5.8, 5.6, 1.0, 0.22, 'rgba(248, 250, 252, 0.28)', 'rgba(153, 27, 27, 0.4)');
    }
  } else if (z === 3) {
    // Commercial: storefronts at d1, retail blocks at d2, stepped glass towers at d3
    if (dens === 1) {
      drawRoofFootprint(ctx, px + 2.2, py + 2.2, 11.8, 5.6, 1.0, 0.24, 'rgba(219, 234, 254, 0.3)', 'rgba(30, 58, 138, 0.4)');
      drawRoofFootprint(ctx, px + 3.2, py + 9.6, 8.8, 4.6, 1.0, 0.24, 'rgba(191, 219, 254, 0.26)', 'rgba(30, 58, 138, 0.36)');
    } else if (dens === 2) {
      drawRoofFootprint(ctx, px + 2.0, py + 2.0, 12.2, 12.0, 1.55, 0.32, 'rgba(219, 234, 254, 0.32)', 'rgba(30, 58, 138, 0.46)');
      ctx.fillStyle = 'rgba(147, 197, 253, 0.28)';
      ctx.fillRect(px + 4.0, py + 4.0, 4.2, 3.6);
    } else {
      drawRoofFootprint(ctx, px + 1.8, py + 1.8, 11.8, 12.0, 2.2, 0.4, 'rgba(224, 242, 254, 0.36)', 'rgba(30, 58, 138, 0.56)');
      drawRoofFootprint(ctx, px + 4.0, py + 4.0, 7.0, 6.8, 1.2, 0.28, 'rgba(186, 230, 253, 0.36)', 'rgba(23, 37, 84, 0.48)');
      ctx.fillStyle = 'rgba(248, 250, 252, 0.36)';
      ctx.fillRect(px + 5.6, py + 5.6, 2.8, 2.6);
    }
  } else if (z === 4) {
    // Industrial: corrugated sheds and factory halls
    if (dens === 1) {
      drawRoofFootprint(ctx, px + 2.2, py + 3.0, 12.0, 6.2, 1.0, 0.22, 'rgba(254, 249, 195, 0.32)', 'rgba(113, 63, 18, 0.38)');
    } else {
      const w = dens === 3 ? 12.8 : 11.8;
      const h = dens === 3 ? 11.4 : 9.4;
      const rx = px + 1.8;
      const ry = py + (flip ? 2.0 : 3.2);
      drawRoofFootprint(ctx, rx, ry, w, h, dens === 3 ? 1.8 : 1.3, 0.3, 'rgba(254, 249, 195, 0.3)', 'rgba(113, 63, 18, 0.44)');
      // Subtle sawtooth / bay seam
      ctx.strokeStyle = 'rgba(113, 63, 18, 0.28)';
      ctx.lineWidth = 0.6;
      ctx.beginPath();
      ctx.moveTo(rx + 0.8, ry + h * 0.5);
      ctx.lineTo(rx + w - 0.8, ry + h * 0.5);
      ctx.stroke();
      if (dens === 3) {
        ctx.fillStyle = 'rgba(241, 245, 249, 0.4)';
        ctx.beginPath();
        ctx.arc(rx + w - 2.6, ry + 2.4, 1.35, 0, Math.PI * 2);
        ctx.arc(rx + w - 2.6, ry + 5.8, 1.1, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

export function renderWorldBase(
  ctx: CanvasRenderingContext2D,
  gameState: GameState,
  cam: CameraState,
  opts: RenderOptions,
  bounds: RenderBounds
): void {
  const { minX, maxX, minY, maxY, isUndergroundView, isElevatedView } = bounds;
  const scRowSet = new Set<string>();
  for (const tr of gameState.tracks) {
    if (tr.tier === 0 && tr.id === 'track_sc_row') {
      scRowSet.add(`${tr.x},${tr.y}`);
    }
  }
  const beachSet = new Set<number>();
  for (const bt of gameState.beachTiles || []) {
    if (inBounds(bt.x, bt.y)) beachSet.add(idxOf(bt.x, bt.y));
  }
  const isOverlay = opts.overlayMode !== 'none';
  const showDetail = !isOverlay && !isElevatedView && cam.zoom >= 0.72;
  const showParkTrees = !isOverlay && !isElevatedView && cam.zoom >= 0.52;

  // 1A. Render Water, Zones & Overlays (Non-Road Terrain Pass)
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const i = idxOf(x, y);
      const z = gameState.zoneArr[i];
      const rTier = gameState.roadTierArr[i];
      const px = x * TILE_SIZE;
      const py = y * TILE_SIZE;

      if (z === 0 && rTier === 0) {
        ctx.fillStyle = isUndergroundView ? '#082f49' : ZONE_PALETTE.water;
        ctx.fillRect(px, py, TILE_SIZE + 0.5, TILE_SIZE + 0.5);

        if (!isUndergroundView && !isOverlay && !isElevatedView) {
          const landN = isLandTile(gameState, x, y - 1);
          const landS = isLandTile(gameState, x, y + 1);
          const landW = isLandTile(gameState, x - 1, y);
          const landE = isLandTile(gameState, x + 1, y);
          const near1 = landN || landS || landW || landE;
          if (near1) {
            ctx.fillStyle = 'rgba(165, 243, 252, 0.34)';
            ctx.fillRect(px, py, TILE_SIZE + 0.5, TILE_SIZE + 0.5);
            const foamAlpha = 0.46 + 0.16 * Math.sin(gameState.hour * 1.4 + x * 0.7 + y * 0.9);
            const foam = `rgba(240, 249, 255, ${foamAlpha.toFixed(2)})`;
            const softRipple = 'rgba(224, 242, 254, 0.24)';
            if (landN) {
              ctx.fillStyle = foam;
              ctx.fillRect(px, py, TILE_SIZE + 0.5, 1.7);
              ctx.fillStyle = softRipple;
              ctx.fillRect(px, py + 2.8, TILE_SIZE + 0.5, 1.1);
            }
            if (landS) {
              ctx.fillStyle = foam;
              ctx.fillRect(px, py + TILE_SIZE - 1.7, TILE_SIZE + 0.5, 1.7);
              ctx.fillStyle = softRipple;
              ctx.fillRect(px, py + TILE_SIZE - 3.9, TILE_SIZE + 0.5, 1.1);
            }
            if (landW) {
              ctx.fillStyle = foam;
              ctx.fillRect(px, py, 1.7, TILE_SIZE + 0.5);
              ctx.fillStyle = softRipple;
              ctx.fillRect(px + 2.8, py, 1.1, TILE_SIZE + 0.5);
            }
            if (landE) {
              ctx.fillStyle = foam;
              ctx.fillRect(px + TILE_SIZE - 1.7, py, 1.7, TILE_SIZE + 0.5);
              ctx.fillStyle = softRipple;
              ctx.fillRect(px + TILE_SIZE - 3.9, py, 1.1, TILE_SIZE + 0.5);
            }
          } else {
            const near2 =
              isLandTile(gameState, x - 1, y - 1) ||
              isLandTile(gameState, x + 1, y - 1) ||
              isLandTile(gameState, x - 1, y + 1) ||
              isLandTile(gameState, x + 1, y + 1) ||
              isLandTile(gameState, x - 2, y) ||
              isLandTile(gameState, x + 2, y) ||
              isLandTile(gameState, x, y - 2) ||
              isLandTile(gameState, x, y + 2);
            ctx.fillStyle = near2 ? 'rgba(103, 232, 249, 0.2)' : 'rgba(3, 105, 161, 0.22)';
            ctx.fillRect(px, py, TILE_SIZE + 0.5, TILE_SIZE + 0.5);
          }
        }
        continue;
      }

      if (rTier > 0) {
        if (isUndergroundView) {
          ctx.fillStyle = '#0b1324';
          ctx.fillRect(px, py, TILE_SIZE + 0.5, TILE_SIZE + 0.5);
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.16)';
          ctx.lineWidth = 0.8;
          ctx.strokeRect(px + 0.5, py + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);
        }
        continue;
      }

      if (isUndergroundView) {
        ctx.fillStyle = '#080f1d';
        ctx.fillRect(px, py, TILE_SIZE + 0.5, TILE_SIZE + 0.5);
        continue;
      }

      const dens = gameState.densityArr[i];
      const alpha = isElevatedView
        ? 0.2
        : isOverlay
        ? 0.22
        : dens === 3
        ? 0.74
        : dens === 2
        ? 0.46
        : 0.25;

      if (z === 1 || (gameState.regionalRowArr && gameState.regionalRowArr[i] === 1 && z !== 6)) {
        const isRailRow = Boolean(gameState.regionalRowArr && gameState.regionalRowArr[i] === 1);
        ctx.fillStyle = isElevatedView
          ? hexToRgba(ZONE_PALETTE.undeveloped, 0.35)
          : isOverlay
          ? '#1e293b'
          : ZONE_PALETTE.undeveloped;
        ctx.fillRect(px, py, TILE_SIZE + 0.5, TILE_SIZE + 0.5);
        if (cam.zoom >= 0.75 && !isOverlay && !isRailRow) {
          ctx.strokeStyle = 'rgba(15, 23, 42, 0.14)';
          ctx.lineWidth = 0.6;
          ctx.strokeRect(px + 0.5, py + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);
        }
      } else {
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(px, py, TILE_SIZE + 0.5, TILE_SIZE + 0.5);

        if (z === 5 && beachSet.has(i)) {
          ctx.fillStyle = isElevatedView ? 'rgba(241, 213, 137, 0.35)' : isOverlay ? '#a89f74' : '#f1d589';
          ctx.fillRect(px + 0.5, py + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);
          if (!isOverlay && !isElevatedView) {
            ctx.fillStyle = 'rgba(224, 242, 254, 0.85)';
            if (y + 1 < GRID_H && gameState.zoneArr[idxOf(x, y + 1)] === 0) {
              ctx.fillRect(px, py + TILE_SIZE - 2.6, TILE_SIZE + 0.5, 2.6);
            }
            if (y > 0 && gameState.zoneArr[idxOf(x, y - 1)] === 0) {
              ctx.fillRect(px, py, TILE_SIZE + 0.5, 2.6);
            }
            if (x > 0 && gameState.zoneArr[idxOf(x - 1, y)] === 0) {
              ctx.fillRect(px, py, 2.6, TILE_SIZE + 0.5);
            }
            if (x + 1 < GRID_W && gameState.zoneArr[idxOf(x + 1, y)] === 0) {
              ctx.fillRect(px + TILE_SIZE - 2.6, py, 2.6, TILE_SIZE + 0.5);
            }
          }
        } else if (z === 5) {
          ctx.fillStyle = hexToRgba(ZONE_PALETTE.parkland, isElevatedView ? 0.3 : isOverlay ? 0.35 : 0.82);
          ctx.fillRect(px + 0.5, py + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);
          if (showParkTrees) {
            drawParkCanopies(ctx, x, y, px, py);
          }
        } else if (z === 6) {
          ctx.fillStyle = hexToRgba(ZONE_PALETTE.civic, isOverlay ? 0.28 : Math.max(0.5, alpha));
          ctx.fillRect(px + 0.5, py + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);
          if (showDetail) {
            ctx.strokeStyle = 'rgba(243, 232, 255, 0.24)';
            ctx.lineWidth = 0.65;
            ctx.strokeRect(px + 1.8, py + 1.8, TILE_SIZE - 3.6, TILE_SIZE - 3.6);
          }
        } else if (z === 3) {
          ctx.fillStyle = hexToRgba(ZONE_PALETTE.commercial, alpha);
          ctx.fillRect(px + 0.5, py + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);
          if (showDetail) drawZoneBlockDetail(ctx, z, dens, x, y, px, py);
        } else if (z === 4) {
          ctx.fillStyle = hexToRgba(ZONE_PALETTE.industrial, alpha);
          ctx.fillRect(px + 0.5, py + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);
          if (showDetail) drawZoneBlockDetail(ctx, z, dens, x, y, px, py);
        } else {
          ctx.fillStyle = hexToRgba(ZONE_PALETTE.residential, alpha);
          ctx.fillRect(px + 0.5, py + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);
          if (showDetail) drawZoneBlockDetail(ctx, z, dens, x, y, px, py);
        }
      }

      if (opts.overlayMode === 'demand') {
        const dem = gameState.demandArr[i] || 0;
        let fill: string | null = null;
        if (dem <= 8) {
          fill = 'rgba(30, 58, 138, 0.24)';
        } else if (dem <= 28) {
          fill = 'rgba(6, 182, 212, 0.44)';
        } else if (dem <= 48) {
          fill = 'rgba(250, 204, 21, 0.6)';
        } else if (dem <= 72) {
          fill = 'rgba(249, 115, 22, 0.78)';
        } else {
          fill = 'rgba(244, 63, 94, 0.9)';
        }
        ctx.fillStyle = fill;
        ctx.fillRect(px + 0.3, py + 0.3, TILE_SIZE - 0.6, TILE_SIZE - 0.6);
      } else if (opts.overlayMode === 'congestion') {
        ctx.fillStyle = `rgba(245, 158, 11, ${Math.min(0.9, gameState.congArr[i] * 0.95)})`;
        ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
      } else if (opts.overlayMode === 'tod') {
        ctx.fillStyle = `rgba(16, 185, 129, ${Math.min(0.85, (gameState.accArr[i] / 75) * 0.8)})`;
        ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
      }
    }
  }

  // 1A-ii. Render Car-Free Crushed-Stone Island Footpaths
  if (
    !isUndergroundView &&
    cam.zoom >= 0.42 &&
    (opts.activeElevationView === 'all' || opts.activeElevationView === '0') &&
    gameState.footpathPolylines?.length
  ) {
    ctx.save();
    if (isElevatedView) ctx.globalAlpha = 0.35;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const trail of gameState.footpathPolylines) {
      if (trail.length < 2) continue;
      const worldPts = trail.map((pt) => ({
        x: (pt.x + 0.5) * TILE_SIZE,
        y: (pt.y + 0.5) * TILE_SIZE,
      }));
      traceSmoothPolyline(ctx, worldPts, TILE_SIZE * 0.44);
      ctx.strokeStyle = 'rgba(120, 113, 108, 0.55)';
      ctx.lineWidth = 4.2;
      ctx.stroke();
      ctx.strokeStyle = '#e7e5e4';
      ctx.lineWidth = 2.4;
      ctx.stroke();
    }
    ctx.restore();
  }

  const hasHwyPolylines = Boolean(
    gameState.highwayPolylines && gameState.highwayPolylines.length > 0
  );

  renderRegionalRailUnderRoads(ctx, gameState, opts, bounds);
  renderSurfaceRoads(ctx, gameState, cam, opts, bounds, scRowSet, hasHwyPolylines);
  renderHighwaysAndRamps(ctx, gameState, cam, bounds, hasHwyPolylines);
  renderRoadLabels(ctx, gameState, cam, opts, bounds);
  renderWorldComplexes(ctx, gameState, cam, opts, bounds);
}
