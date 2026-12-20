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
      const isOverlay = opts.overlayMode !== 'none';
      const alpha = isElevatedView
        ? 0.2
        : isOverlay
        ? 0.22
        : dens === 3
        ? 0.74
        : dens === 2
        ? 0.46
        : 0.25;

      if (gameState.regionalRowArr && gameState.regionalRowArr[i] === 1 && z !== 6) {
        ctx.fillStyle = isElevatedView ? 'rgba(41, 37, 36, 0.4)' : '#292524';
        ctx.fillRect(px, py, TILE_SIZE + 0.5, TILE_SIZE + 0.5);
      } else if (z === 1) {
        ctx.fillStyle = isElevatedView
          ? hexToRgba(ZONE_PALETTE.undeveloped, 0.35)
          : isOverlay
          ? '#1e293b'
          : ZONE_PALETTE.undeveloped;
        ctx.fillRect(px, py, TILE_SIZE + 0.5, TILE_SIZE + 0.5);
        if (cam.zoom >= 0.75 && !isOverlay) {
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
        } else if (z === 6) {
          ctx.fillStyle = hexToRgba(ZONE_PALETTE.civic, isOverlay ? 0.28 : Math.max(0.5, alpha));
          ctx.fillRect(px + 0.5, py + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);
        } else if (z === 3) {
          ctx.fillStyle = hexToRgba(ZONE_PALETTE.commercial, alpha);
          ctx.fillRect(px + 0.5, py + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);
        } else if (z === 4) {
          ctx.fillStyle = hexToRgba(ZONE_PALETTE.industrial, alpha);
          ctx.fillRect(px + 0.5, py + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);
        } else {
          ctx.fillStyle = hexToRgba(ZONE_PALETTE.residential, alpha);
          ctx.fillRect(px + 0.5, py + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);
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
