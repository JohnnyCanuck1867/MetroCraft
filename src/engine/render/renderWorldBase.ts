import {
  GRID_H,
  GRID_W,
  GameState,
  TILE_SIZE,
  ZONE_PALETTE,
  isConcessionRoadTier,
  isDividedTwoTileRoadTier,
  isSurfaceRoadTier,
} from '../../types/game';
import { idxOf, inBounds } from '../cityGenerator';
import { getRegionalCrossingTypeAt } from '../city/genHelpers';
import {
  getEffectiveSurfaceRoadTierAt,
  getOverpassCrossingRoadTier,
} from '../routing/roadLanesAndStreetcar';
import {
  CameraState,
  MAJOR_HIGHWAY_FOUR_LANE_POP,
  RenderBounds,
  RenderOptions,
  drawHighwayTileMarkings,
  hexToRgba,
  isSurfaceIntersectionBox,
  traceSmoothPolyline,
} from './renderUtils';
import { getRegionalWorldCenterline, traceQuadraticSmoothPolyline } from '../regionalCurve';
import { renderRoadLabels } from './renderRoadLabels';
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

  // 1B. Render Smooth Angled Regional Railbed & Stone Ballast Embankment in Global Width Passes (under roads)
  if (!isUndergroundView && (opts.activeElevationView === 'all' || opts.activeElevationView === '0')) {
    const regLines = gameState.regionalLines?.length
      ? gameState.regionalLines
      : [
          {
            id: 'main',
            name: 'Regional',
            topology: 'edge-to-edge' as const,
            path: gameState.regionalPath,
            stations: gameState.regionalStations,
          },
        ];
    const regWorldPaths = regLines
      .filter((line) => line.path && line.path.length >= 2)
      .map((line) => getRegionalWorldCenterline(line.path, line.stations));

    if (regWorldPaths.length > 0) {
      const regRailColor =
        gameState.settings?.defaultRouteColors?.regionalRail || '#a855f7';
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, GRID_W * TILE_SIZE, GRID_H * TILE_SIZE);
      ctx.clip();
      if (isElevatedView) ctx.globalAlpha = 0.35;
      ctx.lineCap = 'butt';
      ctx.lineJoin = 'round';

      const ballastPasses: ReadonlyArray<{ color: string; width: number }> = [
        { color: '#1c1917', width: TILE_SIZE * 1.46 },
        { color: '#292524', width: TILE_SIZE * 1.2 },
        { color: '#44403c', width: TILE_SIZE * 0.88 },
      ];
      for (const pass of ballastPasses) {
        ctx.strokeStyle = pass.color;
        ctx.lineWidth = pass.width;
        for (const worldPts of regWorldPaths) {
          traceQuadraticSmoothPolyline(ctx, worldPts, TILE_SIZE * 5.5);
          ctx.stroke();
        }
      }

      ctx.strokeStyle = '#57534e';
      ctx.lineWidth = 6.5;
      for (const worldPts of regWorldPaths) {
        traceQuadraticSmoothPolyline(ctx, worldPts, TILE_SIZE * 5.5);
        ctx.stroke();
      }

      ctx.strokeStyle = regRailColor;
      ctx.lineWidth = 3.2;
      ctx.setLineDash([7, 4]);
      for (const worldPts of regWorldPaths) {
        traceQuadraticSmoothPolyline(ctx, worldPts, TILE_SIZE * 5.5);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.restore();
    }
  }

  // 1C. Render Full-Tile Surface Roads, Highways & Crosswalks
  const hasHwyPolylines = Boolean(
    gameState.highwayPolylines && gameState.highwayPolylines.length > 0
  );
  if (!isUndergroundView) {
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const i = idxOf(x, y);
        const rTier = gameState.roadTierArr[i];
        if (rTier <= 0) continue;
        if (hasHwyPolylines && rTier === 5) continue;
        const px = x * TILE_SIZE;
        const py = y * TILE_SIZE;

        // Check if this surface road tile is a residual mid-block 2->1 diagonal taper tip
        const taperSpec = (() => {
          if (rTier !== 1 && rTier !== 2) return null;
          const isDiv = (tx: number, ty: number) =>
            inBounds(tx, ty) && isDividedTwoTileRoadTier(gameState.roadTierArr[idxOf(tx, ty)]);
          const isRoad = (tx: number, ty: number) =>
            inBounds(tx, ty) && isSurfaceRoadTier(gameState.roadTierArr[idxOf(tx, ty)]);
          for (const dir of [-1, 1] as const) {
            if (isDiv(x - dir, y) && !isRoad(x + dir, y)) {
              for (const yTwin of [y - 1, y + 1]) {
                if (
                  isDiv(x - dir, yTwin) &&
                  isRoad(x, yTwin) &&
                  isRoad(x + dir, yTwin) &&
                  !isRoad(x, y + (y - yTwin))
                ) {
                  return { kind: 'H' as const, dir, twinSouth: yTwin > y };
                }
              }
            }
            if (isDiv(x, y - dir) && !isRoad(x, y + dir)) {
              for (const xTwin of [x - 1, x + 1]) {
                if (
                  isDiv(xTwin, y - dir) &&
                  isRoad(xTwin, y) &&
                  isRoad(xTwin, y + dir) &&
                  !isRoad(x + (x - xTwin), y)
                ) {
                  return { kind: 'V' as const, dir, twinEast: xTwin > x };
                }
              }
            }
          }
          return null;
        })();

        const roadBgColor =
          rTier === 5
            ? '#0f172a'
            : rTier === 6
            ? '#243a2e'
            : isConcessionRoadTier(rTier)
            ? '#182232'
            : '#1e293b';

        if (taperSpec) {
          let parkOrRes = false;
          for (const [ox, oy] of [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ]) {
            if (!inBounds(x + ox, y + oy)) continue;
            const oi = idxOf(x + ox, y + oy);
            if (gameState.roadTierArr[oi] === 0 && (gameState.zoneArr[oi] === 5 || gameState.zoneArr[oi] === 2)) {
              parkOrRes = true;
              break;
            }
          }
          ctx.fillStyle = isElevatedView
            ? hexToRgba(parkOrRes ? ZONE_PALETTE.parkland : ZONE_PALETTE.undeveloped, 0.35)
            : parkOrRes
            ? hexToRgba(ZONE_PALETTE.parkland, 0.85)
            : ZONE_PALETTE.undeveloped;
          ctx.fillRect(px, py, TILE_SIZE + 0.5, TILE_SIZE + 0.5);

          const T = TILE_SIZE;
          let pts: [number, number, number, number, number, number];
          let diag: [number, number, number, number];
          if (taperSpec.kind === 'H') {
            if (taperSpec.dir === 1 && taperSpec.twinSouth) {
              pts = [px, py, px + T, py + T, px, py + T];
              diag = [px, py, px + T, py + T];
            } else if (taperSpec.dir === 1 && !taperSpec.twinSouth) {
              pts = [px, py, px + T, py, px, py + T];
              diag = [px + T, py, px, py + T];
            } else if (taperSpec.dir === -1 && taperSpec.twinSouth) {
              pts = [px + T, py, px + T, py + T, px, py + T];
              diag = [px + T, py, px, py + T];
            } else {
              pts = [px, py, px + T, py, px + T, py + T];
              diag = [px, py, px + T, py + T];
            }
          } else {
            if (taperSpec.dir === 1 && taperSpec.twinEast) {
              pts = [px, py, px + T, py, px + T, py + T];
              diag = [px, py, px + T, py + T];
            } else if (taperSpec.dir === 1 && !taperSpec.twinEast) {
              pts = [px, py, px + T, py, px, py + T];
              diag = [px + T, py, px, py + T];
            } else if (taperSpec.dir === -1 && taperSpec.twinEast) {
              pts = [px + T, py, px + T, py + T, px, py + T];
              diag = [px + T, py, px, py + T];
            } else {
              pts = [px, py, px + T, py + T, px, py + T];
              diag = [px, py, px + T, py + T];
            }
          }
          ctx.fillStyle = roadBgColor;
          ctx.beginPath();
          ctx.moveTo(pts[0], pts[1]);
          ctx.lineTo(pts[2], pts[3]);
          ctx.lineTo(pts[4], pts[5]);
          ctx.closePath();
          ctx.fill();

          ctx.strokeStyle = '#090d16';
          ctx.lineWidth = 1.3;
          ctx.beginPath();
          ctx.moveTo(diag[0], diag[1]);
          ctx.lineTo(diag[2], diag[3]);
          ctx.stroke();
          continue;
        }

        ctx.fillStyle = roadBgColor;
        ctx.fillRect(px, py, TILE_SIZE + 0.5, TILE_SIZE + 0.5);

        if (rTier === 5 && gameState.roadGradeArr[i] === 0) {
          const hwyAxis = gameState.roadAxisArr[i];
          const nTier = y > 0 ? gameState.roadTierArr[idxOf(x, y - 1)] : 0;
          const sTier = y + 1 < GRID_H ? gameState.roadTierArr[idxOf(x, y + 1)] : 0;
          const wTier = x > 0 ? gameState.roadTierArr[idxOf(x - 1, y)] : 0;
          const eTier = x + 1 < GRID_W ? gameState.roadTierArr[idxOf(x + 1, y)] : 0;
          const nIs5 = nTier === 5;
          const sIs5 = sTier === 5;
          const wIs5 = wTier === 5;
          const eIs5 = eTier === 5;

          // Pure diagonal corner/edge triangle for 45° highway sweeps (NW = '\', NE = '/')
          let diagCorner: 'BL' | 'TR' | 'BR' | 'TL' | null = null;
          if (hwyAxis === 'NW') {
            if (!nIs5 && !eIs5 && sIs5 && wIs5) diagCorner = 'BL';
            else if (!sIs5 && !wIs5 && nIs5 && eIs5) diagCorner = 'TR';
          } else if (hwyAxis === 'NE') {
            if (!nIs5 && !wIs5 && sIs5 && eIs5) diagCorner = 'BR';
            else if (!sIs5 && !eIs5 && nIs5 && wIs5) diagCorner = 'TL';
          } else if (hwyAxis === 'H' || hwyAxis === 'V') {
            const hasAdjDiag = (tx: number, ty: number, dAx: 'NW' | 'NE') =>
              inBounds(tx, ty) &&
              gameState.roadTierArr[idxOf(tx, ty)] === 5 &&
              gameState.roadAxisArr[idxOf(tx, ty)] === dAx;
            if (!nIs5 && !eIs5 && sIs5 && wIs5 && hasAdjDiag(x + 1, y + 1, 'NW')) diagCorner = 'BL';
            else if (!sIs5 && !wIs5 && nIs5 && eIs5 && hasAdjDiag(x - 1, y - 1, 'NW')) diagCorner = 'TR';
            else if (!nIs5 && !wIs5 && sIs5 && eIs5 && hasAdjDiag(x - 1, y + 1, 'NE')) diagCorner = 'BR';
            else if (!sIs5 && !eIs5 && nIs5 && wIs5 && hasAdjDiag(x + 1, y - 1, 'NE')) diagCorner = 'TL';
          }

          if (diagCorner) {
            let parkOrRes = false;
            for (const [ox, oy] of [
              [1, 0],
              [-1, 0],
              [0, 1],
              [0, -1],
            ]) {
              if (!inBounds(x + ox, y + oy)) continue;
              const oi = idxOf(x + ox, y + oy);
              if (
                gameState.roadTierArr[oi] === 0 &&
                (gameState.zoneArr[oi] === 5 || gameState.zoneArr[oi] === 2)
              ) {
                parkOrRes = true;
                break;
              }
            }
            ctx.fillStyle = isElevatedView
              ? hexToRgba(parkOrRes ? ZONE_PALETTE.parkland : ZONE_PALETTE.undeveloped, 0.35)
              : parkOrRes
              ? hexToRgba(ZONE_PALETTE.parkland, 0.85)
              : ZONE_PALETTE.undeveloped;
            ctx.fillRect(px, py, TILE_SIZE + 0.5, TILE_SIZE + 0.5);

            const T = TILE_SIZE;
            const pts: [number, number, number, number, number, number] =
              diagCorner === 'BL'
                ? [px, py, px + T, py + T, px, py + T]
                : diagCorner === 'TR'
                ? [px, py, px + T, py, px + T, py + T]
                : diagCorner === 'BR'
                ? [px + T, py, px + T, py + T, px, py + T]
                : [px, py, px + T, py, px, py + T];
            const shoulder: [number, number, number, number] =
              diagCorner === 'BL' || diagCorner === 'TR'
                ? [px, py, px + T, py + T]
                : [px + T, py, px, py + T];

            ctx.fillStyle = roadBgColor;
            ctx.beginPath();
            ctx.moveTo(pts[0], pts[1]);
            ctx.lineTo(pts[2], pts[3]);
            ctx.lineTo(pts[4], pts[5]);
            ctx.closePath();
            ctx.fill();

            ctx.strokeStyle = '#15803d';
            ctx.lineWidth = 2.6;
            ctx.beginPath();
            ctx.moveTo(shoulder[0], shoulder[1]);
            ctx.lineTo(shoulder[2], shoulder[3]);
            ctx.stroke();
            continue;
          }

          ctx.fillStyle = '#15803d';
          if (nTier === 0) ctx.fillRect(px, py, TILE_SIZE + 0.5, 2.5);
          if (sTier === 0) ctx.fillRect(px, py + TILE_SIZE - 2.5, TILE_SIZE + 0.5, 2.5);
          if (wTier === 0) ctx.fillRect(px, py, 2.5, TILE_SIZE + 0.5);
          if (eTier === 0) ctx.fillRect(px + TILE_SIZE - 2.5, py, 2.5, TILE_SIZE + 0.5);
        } else if (rTier !== 5 && rTier !== 6) {
          ctx.strokeStyle = '#090d16';
          ctx.lineWidth = 1.2;
          if (y > 0 && gameState.roadTierArr[idxOf(x, y - 1)] === 0) {
            ctx.beginPath();
            ctx.moveTo(px, py + 0.8);
            ctx.lineTo(px + TILE_SIZE, py + 0.8);
            ctx.stroke();
          }
          if (y + 1 < GRID_H && gameState.roadTierArr[idxOf(x, y + 1)] === 0) {
            ctx.beginPath();
            ctx.moveTo(px, py + TILE_SIZE - 0.8);
            ctx.lineTo(px + TILE_SIZE, py + TILE_SIZE - 0.8);
            ctx.stroke();
          }
          if (x > 0 && gameState.roadTierArr[idxOf(x - 1, y)] === 0) {
            ctx.beginPath();
            ctx.moveTo(px + 0.8, py);
            ctx.lineTo(px + 0.8, py + TILE_SIZE);
            ctx.stroke();
          }
          if (x + 1 < GRID_W && gameState.roadTierArr[idxOf(x + 1, y)] === 0) {
            ctx.beginPath();
            ctx.moveTo(px + TILE_SIZE - 0.8, py);
            ctx.lineTo(px + TILE_SIZE - 0.8, py + TILE_SIZE);
            ctx.stroke();
          }
        }

        if (cam.zoom >= 0.45) {
          const axis = gameState.roadAxisArr[i];
          const inIntersection = isSurfaceIntersectionBox(gameState, x, y);

          if (rTier === 5) {
            const grade = gameState.roadGradeArr[i];
            if (grade === 3) {
              const nIsHwy3 = y > 0 && gameState.roadGradeArr[idxOf(x, y - 1)] === 3;
              const sIsHwy3 = y + 1 < GRID_H && gameState.roadGradeArr[idxOf(x, y + 1)] === 3;
              ctx.fillStyle = '#1e293b';
              ctx.fillRect(px, py, TILE_SIZE + 0.5, TILE_SIZE + 0.5);
              ctx.fillStyle = '#94a3b8';
              if (!nIsHwy3) ctx.fillRect(px, py, TILE_SIZE + 0.5, 2.5);
              if (!sIsHwy3) ctx.fillRect(px, py + TILE_SIZE - 2.5, TILE_SIZE + 0.5, 2.5);
              drawHighwayTileMarkings(
                ctx,
                gameState,
                x,
                y,
                px,
                py,
                'H',
                cam.zoom,
                (nx, ny) =>
                  inBounds(nx, ny) &&
                  gameState.roadTierArr[idxOf(nx, ny)] === 5 &&
                  gameState.roadGradeArr[idxOf(nx, ny)] === 3
              );
            } else {
              drawHighwayTileMarkings(ctx, gameState, x, y, px, py, axis, cam.zoom);

              if (grade === 1 || grade === 2) {
                const surfAboveH = grade === 1;
                const crossTier = getOverpassCrossingRoadTier(gameState, x, y);
                const isDivCross = isDividedTwoTileRoadTier(crossTier);
                const southIsCrossDiv =
                  isDivCross &&
                  y + 1 < GRID_H &&
                  isDividedTwoTileRoadTier(getEffectiveSurfaceRoadTierAt(gameState, x, y + 1));
                const northIsCrossDiv =
                  isDivCross &&
                  y > 0 &&
                  isDividedTwoTileRoadTier(getEffectiveSurfaceRoadTierAt(gameState, x, y - 1));
                const eastIsCrossDiv =
                  isDivCross &&
                  x + 1 < GRID_W &&
                  isDividedTwoTileRoadTier(getEffectiveSurfaceRoadTierAt(gameState, x + 1, y));
                const westIsCrossDiv =
                  isDivCross &&
                  x > 0 &&
                  isDividedTwoTileRoadTier(getEffectiveSurfaceRoadTierAt(gameState, x - 1, y));

                const isWbDeck = surfAboveH && southIsCrossDiv && !northIsCrossDiv;
                const isEbDeck = surfAboveH && northIsCrossDiv && !southIsCrossDiv;
                const isSbDeck = !surfAboveH && eastIsCrossDiv && !westIsCrossDiv;
                const isNbDeck = !surfAboveH && westIsCrossDiv && !eastIsCrossDiv;

                ctx.fillStyle = '#334155';
                ctx.strokeStyle = '#cbd5e1';
                ctx.lineWidth = 1.6;
                if (surfAboveH) {
                  const deckTop = isEbDeck ? py : py + 4;
                  const deckBot = isWbDeck ? py + TILE_SIZE + 0.5 : py + TILE_SIZE - 4;
                  ctx.fillRect(px, deckTop, TILE_SIZE + 0.5, deckBot - deckTop);
                  ctx.beginPath();
                  if (!isEbDeck) {
                    ctx.moveTo(px, py + 4);
                    ctx.lineTo(px + TILE_SIZE, py + 4);
                  }
                  if (!isWbDeck) {
                    ctx.moveTo(px, py + TILE_SIZE - 4);
                    ctx.lineTo(px + TILE_SIZE, py + TILE_SIZE - 4);
                  }
                  ctx.stroke();
                } else {
                  const deckLeft = isNbDeck ? px : px + 4;
                  const deckRight = isSbDeck ? px + TILE_SIZE + 0.5 : px + TILE_SIZE - 4;
                  ctx.fillRect(deckLeft, py, deckRight - deckLeft, TILE_SIZE + 0.5);
                  ctx.beginPath();
                  if (!isNbDeck) {
                    ctx.moveTo(px + 4, py);
                    ctx.lineTo(px + 4, py + TILE_SIZE);
                  }
                  if (!isSbDeck) {
                    ctx.moveTo(px + TILE_SIZE - 4, py);
                    ctx.lineTo(px + TILE_SIZE - 4, py + TILE_SIZE);
                  }
                  ctx.stroke();
                }

                // Carry crossing road lane/median/ROW markings continuously across the bridge deck
                if (isDivCross) {
                  const hasDedicatedRow = scRowSet.has(`${x},${y}`);
                  const isWideDiv = crossTier === 4;
                  if (hasDedicatedRow) {
                    const rowW =
                      isWideDiv
                        ? TILE_SIZE * 0.32
                        : isConcessionRoadTier(crossTier)
                        ? TILE_SIZE * 0.34
                        : TILE_SIZE * 0.5;
                    ctx.fillStyle = 'rgba(71, 85, 105, 0.92)';
                    ctx.strokeStyle = 'rgba(226, 232, 240, 0.85)';
                    ctx.lineWidth = 1.1;
                    if (isWbDeck) {
                      ctx.fillRect(px, py + TILE_SIZE - rowW, TILE_SIZE + 0.5, rowW);
                      ctx.beginPath();
                      ctx.moveTo(px, py + TILE_SIZE - rowW);
                      ctx.lineTo(px + TILE_SIZE, py + TILE_SIZE - rowW);
                      ctx.stroke();
                    } else if (isEbDeck) {
                      ctx.fillRect(px, py, TILE_SIZE + 0.5, rowW);
                      ctx.beginPath();
                      ctx.moveTo(px, py + rowW);
                      ctx.lineTo(px + TILE_SIZE, py + rowW);
                      ctx.stroke();
                    } else if (isSbDeck) {
                      ctx.fillRect(px + TILE_SIZE - rowW, py, rowW, TILE_SIZE + 0.5);
                      ctx.beginPath();
                      ctx.moveTo(px + TILE_SIZE - rowW, py);
                      ctx.lineTo(px + TILE_SIZE - rowW, py + TILE_SIZE);
                      ctx.stroke();
                    } else if (isNbDeck) {
                      ctx.fillRect(px, py, rowW, TILE_SIZE + 0.5);
                      ctx.beginPath();
                      ctx.moveTo(px + rowW, py);
                      ctx.lineTo(px + rowW, py + TILE_SIZE);
                      ctx.stroke();
                    }
                  }

                  ctx.strokeStyle = isConcessionRoadTier(crossTier) ? '#f59e0b' : '#eab308';
                  ctx.lineWidth = crossTier === 8 ? 1.8 : 1.5;
                  if (isWbDeck) {
                    ctx.beginPath();
                    ctx.moveTo(px, py + TILE_SIZE);
                    ctx.lineTo(px + TILE_SIZE, py + TILE_SIZE);
                    ctx.stroke();
                  } else if (isSbDeck) {
                    ctx.beginPath();
                    ctx.moveTo(px + TILE_SIZE, py);
                    ctx.lineTo(px + TILE_SIZE, py + TILE_SIZE);
                    ctx.stroke();
                  }

                  if (cam.zoom >= 0.72) {
                    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
                    ctx.lineWidth = 1;
                    ctx.setLineDash([4, 5]);
                    const offsets =
                      crossTier === 7
                        ? []
                        : crossTier === 8
                        ? hasDedicatedRow
                          ? []
                          : [isWbDeck || isSbDeck ? TILE_SIZE * 0.625 : TILE_SIZE * 0.375]
                        : hasDedicatedRow
                        ? isWideDiv
                          ? isWbDeck || isSbDeck
                            ? [TILE_SIZE * 0.34]
                            : [TILE_SIZE * 0.68]
                          : []
                        : isWideDiv
                        ? [TILE_SIZE * 0.34, TILE_SIZE * 0.68]
                        : [TILE_SIZE * 0.5];
                    for (const off of offsets) {
                      ctx.beginPath();
                      if (surfAboveH) {
                        ctx.moveTo(px, py + off);
                        ctx.lineTo(px + TILE_SIZE, py + off);
                      } else {
                        ctx.moveTo(px + off, py);
                        ctx.lineTo(px + off, py + TILE_SIZE);
                      }
                      ctx.stroke();
                    }
                    ctx.setLineDash([]);
                  }
                } else if (crossTier === 2 && cam.zoom >= 0.8) {
                  ctx.strokeStyle = 'rgba(234, 179, 8, 0.65)';
                  ctx.lineWidth = 1;
                  ctx.beginPath();
                  if (surfAboveH) {
                    ctx.moveTo(px, py + TILE_SIZE / 2);
                    ctx.lineTo(px + TILE_SIZE, py + TILE_SIZE / 2);
                  } else {
                    ctx.moveTo(px + TILE_SIZE / 2, py);
                    ctx.lineTo(px + TILE_SIZE / 2, py + TILE_SIZE);
                  }
                  ctx.stroke();
                }
              }
            }
          } else if (isDividedTwoTileRoadTier(rTier)) {
            if (!inIntersection) {
              const southIsArterial =
                y + 1 < GRID_H &&
                isDividedTwoTileRoadTier(gameState.roadTierArr[idxOf(x, y + 1)]) &&
                !isSurfaceIntersectionBox(gameState, x, y + 1);
              const northIsArterial =
                y > 0 && isDividedTwoTileRoadTier(gameState.roadTierArr[idxOf(x, y - 1)]);
              const eastIsArterial =
                x + 1 < GRID_W &&
                isDividedTwoTileRoadTier(gameState.roadTierArr[idxOf(x + 1, y)]) &&
                !isSurfaceIntersectionBox(gameState, x + 1, y);
              const westIsArterial =
                x > 0 && isDividedTwoTileRoadTier(gameState.roadTierArr[idxOf(x - 1, y)]);

              const isNorthboundLane = westIsArterial && !eastIsArterial;
              const isSouthboundLane = eastIsArterial && !westIsArterial;
              const isWestboundLane = southIsArterial && !northIsArterial;
              const isEastboundLane = northIsArterial && !southIsArterial;
              const hasDedicatedRow = scRowSet.has(`${x},${y}`);
              const isWideDiv = rTier === 4;

              if (hasDedicatedRow) {
                const rowW =
                  isWideDiv
                    ? TILE_SIZE * 0.32
                    : isConcessionRoadTier(rTier)
                    ? TILE_SIZE * 0.34
                    : TILE_SIZE * 0.5;
                ctx.fillStyle = 'rgba(71, 85, 105, 0.92)';
                ctx.strokeStyle = 'rgba(226, 232, 240, 0.85)';
                ctx.lineWidth = 1.1;
                if (axis === 'H' && isWestboundLane) {
                  ctx.fillRect(px, py + TILE_SIZE - rowW, TILE_SIZE + 0.5, rowW);
                  ctx.beginPath();
                  ctx.moveTo(px, py + TILE_SIZE - rowW);
                  ctx.lineTo(px + TILE_SIZE, py + TILE_SIZE - rowW);
                  ctx.stroke();
                } else if (axis === 'H' && isEastboundLane) {
                  ctx.fillRect(px, py, TILE_SIZE + 0.5, rowW);
                  ctx.beginPath();
                  ctx.moveTo(px, py + rowW);
                  ctx.lineTo(px + TILE_SIZE, py + rowW);
                  ctx.stroke();
                } else if (axis === 'V' && isSouthboundLane) {
                  ctx.fillRect(px + TILE_SIZE - rowW, py, rowW, TILE_SIZE + 0.5);
                  ctx.beginPath();
                  ctx.moveTo(px + TILE_SIZE - rowW, py);
                  ctx.lineTo(px + TILE_SIZE - rowW, py + TILE_SIZE);
                  ctx.stroke();
                } else if (axis === 'V' && isNorthboundLane) {
                  ctx.fillRect(px, py, rowW, TILE_SIZE + 0.5);
                  ctx.beginPath();
                  ctx.moveTo(px + rowW, py);
                  ctx.lineTo(px + rowW, py + TILE_SIZE);
                  ctx.stroke();
                }
              }

              // 1/4-tile outer dirt/gravel shoulders + 1.5-tile inner asphalt on County Roads (7) & County Highways (8)
              if (isConcessionRoadTier(rTier)) {
                const shoulderW = TILE_SIZE * 0.25;
                ctx.fillStyle = '#5c5346';
                ctx.strokeStyle = 'rgba(226, 232, 240, 0.52)';
                ctx.lineWidth = 0.9;
                if (axis === 'H' && isWestboundLane) {
                  ctx.fillRect(px, py, TILE_SIZE + 0.5, shoulderW);
                  ctx.beginPath();
                  ctx.moveTo(px, py + shoulderW);
                  ctx.lineTo(px + TILE_SIZE, py + shoulderW);
                  ctx.stroke();
                } else if (axis === 'H' && isEastboundLane) {
                  ctx.fillRect(px, py + TILE_SIZE - shoulderW, TILE_SIZE + 0.5, shoulderW);
                  ctx.beginPath();
                  ctx.moveTo(px, py + TILE_SIZE - shoulderW);
                  ctx.lineTo(px + TILE_SIZE, py + TILE_SIZE - shoulderW);
                  ctx.stroke();
                } else if (axis === 'V' && isSouthboundLane) {
                  ctx.fillRect(px, py, shoulderW, TILE_SIZE + 0.5);
                  ctx.beginPath();
                  ctx.moveTo(px + shoulderW, py);
                  ctx.lineTo(px + shoulderW, py + TILE_SIZE);
                  ctx.stroke();
                } else if (axis === 'V' && isNorthboundLane) {
                  ctx.fillRect(px + TILE_SIZE - shoulderW, py, shoulderW, TILE_SIZE + 0.5);
                  ctx.beginPath();
                  ctx.moveTo(px + TILE_SIZE - shoulderW, py);
                  ctx.lineTo(px + TILE_SIZE - shoulderW, py + TILE_SIZE);
                  ctx.stroke();
                }
              }

              ctx.strokeStyle = isConcessionRoadTier(rTier) ? '#f59e0b' : '#eab308';
              ctx.lineWidth = rTier === 8 ? 1.8 : 1.5;
              if (axis === 'H' && southIsArterial && !northIsArterial) {
                ctx.beginPath();
                ctx.moveTo(px, py + TILE_SIZE);
                ctx.lineTo(px + TILE_SIZE, py + TILE_SIZE);
                ctx.stroke();
              }
              if (axis === 'V' && eastIsArterial && !westIsArterial) {
                ctx.beginPath();
                ctx.moveTo(px + TILE_SIZE, py);
                ctx.lineTo(px + TILE_SIZE, py + TILE_SIZE);
                ctx.stroke();
              }

              if (cam.zoom >= 0.72) {
                ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
                ctx.lineWidth = 1;
                ctx.setLineDash([4, 5]);
                const offsets =
                  rTier === 7
                    ? []
                    : rTier === 8
                    ? hasDedicatedRow
                      ? []
                      : [isWestboundLane || isSouthboundLane ? TILE_SIZE * 0.625 : TILE_SIZE * 0.375]
                    : hasDedicatedRow
                    ? isWideDiv
                      ? isWestboundLane || isSouthboundLane
                        ? [TILE_SIZE * 0.34]
                        : [TILE_SIZE * 0.68]
                      : []
                    : isWideDiv
                    ? [TILE_SIZE * 0.34, TILE_SIZE * 0.68]
                    : [TILE_SIZE * 0.5];
                for (const off of offsets) {
                  ctx.beginPath();
                  if (axis === 'H') {
                    ctx.moveTo(px, py + off);
                    ctx.lineTo(px + TILE_SIZE, py + off);
                  } else if (axis === 'V') {
                    ctx.moveTo(px + off, py);
                    ctx.lineTo(px + off, py + TILE_SIZE);
                  }
                  ctx.stroke();
                }
                ctx.setLineDash([]);
              }

              if (cam.zoom >= 0.78) {
                const adjNInt = y > 0 && isSurfaceIntersectionBox(gameState, x, y - 1);
                const adjSInt = y + 1 < GRID_H && isSurfaceIntersectionBox(gameState, x, y + 1);
                const adjWInt = x > 0 && isSurfaceIntersectionBox(gameState, x - 1, y);
                const adjEInt = x + 1 < GRID_W && isSurfaceIntersectionBox(gameState, x + 1, y);

                ctx.fillStyle = 'rgba(248, 250, 252, 0.8)';
                if (axis === 'V' && adjNInt) {
                  if (isNorthboundLane) ctx.fillRect(px + 2, py + 4.5, TILE_SIZE - 4, 2);
                  for (let cx = 3; cx < TILE_SIZE - 3; cx += 5) ctx.fillRect(px + cx, py + 0.5, 2.5, 2.5);
                }
                if (axis === 'V' && adjSInt) {
                  if (isSouthboundLane) ctx.fillRect(px + 2, py + TILE_SIZE - 6.5, TILE_SIZE - 4, 2);
                  for (let cx = 3; cx < TILE_SIZE - 3; cx += 5) ctx.fillRect(px + cx, py + TILE_SIZE - 3, 2.5, 2.5);
                }
                if (axis === 'H' && adjWInt) {
                  if (isWestboundLane) ctx.fillRect(px + 4.5, py + 2, 2, TILE_SIZE - 4);
                  for (let cy = 3; cy < TILE_SIZE - 3; cy += 5) ctx.fillRect(px + 0.5, py + cy, 2.5, 2.5);
                }
                if (axis === 'H' && adjEInt) {
                  if (isEastboundLane) ctx.fillRect(px + TILE_SIZE - 6.5, py + 2, 2, TILE_SIZE - 4);
                  for (let cy = 3; cy < TILE_SIZE - 3; cy += 5) ctx.fillRect(px + TILE_SIZE - 3, py + cy, 2.5, 2.5);
                }
              }

              // Painted white RHT stop bars on divided arterials approaching an at-grade RR level crossing
              if (cam.zoom >= 0.65 && !getRegionalCrossingTypeAt(gameState, x, y)) {
                const adjNRr = y > 0 && getRegionalCrossingTypeAt(gameState, x, y - 1) === 'at_grade';
                const adjSRr = y + 1 < GRID_H && getRegionalCrossingTypeAt(gameState, x, y + 1) === 'at_grade';
                const adjWRr = x > 0 && getRegionalCrossingTypeAt(gameState, x - 1, y) === 'at_grade';
                const adjERr = x + 1 < GRID_W && getRegionalCrossingTypeAt(gameState, x + 1, y) === 'at_grade';
                ctx.fillStyle = 'rgba(248, 250, 252, 0.88)';
                if (axis === 'V' && adjNRr && isNorthboundLane) {
                  ctx.fillRect(px + 2, py + 4, TILE_SIZE - 4, 2.3);
                }
                if (axis === 'V' && adjSRr && isSouthboundLane) {
                  ctx.fillRect(px + 2, py + TILE_SIZE - 6.3, TILE_SIZE - 4, 2.3);
                }
                if (axis === 'H' && adjWRr && isWestboundLane) {
                  ctx.fillRect(px + 4, py + 2, 2.3, TILE_SIZE - 4);
                }
                if (axis === 'H' && adjERr && isEastboundLane) {
                  ctx.fillRect(px + TILE_SIZE - 6.3, py + 2, 2.3, TILE_SIZE - 4);
                }
              }
            }
          } else if (rTier === 6) {
            // 2x2 Split-Lane Curved Ramp Vector Pass renders cleanly below
          } else if ((rTier === 1 || rTier === 2) && !inIntersection && cam.zoom >= 0.65) {
            if (rTier === 2 && cam.zoom >= 0.8) {
              const hasSurfDir = (tx: number, ty: number) =>
                inBounds(tx, ty) && isSurfaceRoadTier(gameState.roadTierArr[idxOf(tx, ty)]);
              const nArm = hasSurfDir(x, y - 1);
              const sArm = hasSurfDir(x, y + 1);
              const wArm = hasSurfDir(x - 1, y);
              const eArm = hasSurfDir(x + 1, y);
              ctx.strokeStyle = 'rgba(234, 179, 8, 0.65)';
              ctx.lineWidth = 1;
              ctx.beginPath();
              if (nArm !== sArm && wArm !== eArm) {
                const startX = px + TILE_SIZE / 2;
                const startY = nArm ? py : py + TILE_SIZE;
                const endX = eArm ? px + TILE_SIZE : px;
                const endY = py + TILE_SIZE / 2;
                ctx.moveTo(startX, startY);
                ctx.quadraticCurveTo(px + TILE_SIZE / 2, py + TILE_SIZE / 2, endX, endY);
              } else if (axis === 'V') {
                ctx.moveTo(px + TILE_SIZE / 2, py);
                ctx.lineTo(px + TILE_SIZE / 2, py + TILE_SIZE);
              } else if (axis === 'H') {
                ctx.moveTo(px, py + TILE_SIZE / 2);
                ctx.lineTo(px + TILE_SIZE, py + TILE_SIZE / 2);
              }
              ctx.stroke();
            }

            if (cam.zoom >= 0.9) {
              ctx.fillStyle = 'rgba(248, 250, 252, 0.75)';
              if (axis === 'V' && y > 0 && isSurfaceIntersectionBox(gameState, x, y - 1)) {
                ctx.fillRect(px + TILE_SIZE / 2 + 1, py + 2, TILE_SIZE / 2 - 3, 1.8);
              }
              if (axis === 'V' && y + 1 < GRID_H && isSurfaceIntersectionBox(gameState, x, y + 1)) {
                ctx.fillRect(px + 2, py + TILE_SIZE - 3.8, TILE_SIZE / 2 - 3, 1.8);
              }
              if (axis === 'H' && x > 0 && isSurfaceIntersectionBox(gameState, x - 1, y)) {
                ctx.fillRect(px + 2, py + 2, 1.8, TILE_SIZE / 2 - 3);
              }
              if (axis === 'H' && x + 1 < GRID_W && isSurfaceIntersectionBox(gameState, x + 1, y)) {
                ctx.fillRect(px + TILE_SIZE - 3.8, py + TILE_SIZE / 2 + 1, 1.8, TILE_SIZE / 2 - 3);
              }
            }
          }

          // Painted white RHT stop bars on local & collector roads approaching an at-grade RR level crossing
          if (
            (rTier === 1 || rTier === 2) &&
            !inIntersection &&
            cam.zoom >= 0.72 &&
            !getRegionalCrossingTypeAt(gameState, x, y)
          ) {
            ctx.fillStyle = 'rgba(248, 250, 252, 0.85)';
            if (axis === 'V' && y > 0 && getRegionalCrossingTypeAt(gameState, x, y - 1) === 'at_grade') {
              ctx.fillRect(px + TILE_SIZE / 2 + 1, py + 2.5, TILE_SIZE / 2 - 3, 2.2);
            }
            if (axis === 'V' && y + 1 < GRID_H && getRegionalCrossingTypeAt(gameState, x, y + 1) === 'at_grade') {
              ctx.fillRect(px + 2, py + TILE_SIZE - 4.7, TILE_SIZE / 2 - 3, 2.2);
            }
            if (axis === 'H' && x > 0 && getRegionalCrossingTypeAt(gameState, x - 1, y) === 'at_grade') {
              ctx.fillRect(px + 2.5, py + 2, 2.2, TILE_SIZE / 2 - 3);
            }
            if (axis === 'H' && x + 1 < GRID_W && getRegionalCrossingTypeAt(gameState, x + 1, y) === 'at_grade') {
              ctx.fillRect(px + TILE_SIZE - 4.7, py + TILE_SIZE / 2 + 1, 2.2, TILE_SIZE / 2 - 3);
            }
          }
        }
      }
    }
  }

  // 1d. Render Constant-Width 3.0-Tile Mitered Provincial Highway Ribbons + Overpass Decks + Interchange
  if (!isUndergroundView && hasHwyPolylines && gameState.highwayPolylines) {
    const T = TILE_SIZE;
    const isFourLanesPerSide = (gameState.cityPopulation || 0) > MAJOR_HIGHWAY_FOUR_LANE_POP;
    const laneOffsets = isFourLanesPerSide
      ? [-1.125 * T, -0.75 * T, -0.375 * T, 0.375 * T, 0.75 * T, 1.125 * T]
      : [-1.0 * T, -0.5 * T, 0.5 * T, 1.0 * T];

    const traceOffsetPolyline = (pts: { x: number; y: number }[], off: number) => {
      const n = pts.length;
      if (n < 2) return;
      const norms: { x: number; y: number }[] = [];
      for (let i = 0; i < n - 1; i++) {
        const dx = pts[i + 1].x - pts[i].x;
        const dy = pts[i + 1].y - pts[i].y;
        const len = Math.hypot(dx, dy) || 1;
        norms.push({ x: -dy / len, y: dx / len });
      }
      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        let ox = 0;
        let oy = 0;
        if (i === 0) {
          ox = norms[0].x * off;
          oy = norms[0].y * off;
        } else if (i === n - 1) {
          ox = norms[n - 2].x * off;
          oy = norms[n - 2].y * off;
        } else {
          const n0 = norms[i - 1];
          const n1 = norms[i];
          const bx = n0.x + n1.x;
          const by = n0.y + n1.y;
          const bLen = Math.hypot(bx, by);
          if (bLen > 1e-4) {
            const ux = bx / bLen;
            const uy = by / bLen;
            const denom = ux * n1.x + uy * n1.y;
            const mLen = Math.abs(denom) > 0.35 ? off / denom : off;
            ox = ux * mLen;
            oy = uy * mLen;
          } else {
            ox = n1.x * off;
            oy = n1.y * off;
          }
        }
        const vx = pts[i].x * T + ox;
        const vy = pts[i].y * T + oy;
        if (i === 0) ctx.moveTo(vx, vy);
        else ctx.lineTo(vx, vy);
      }
    };

    const ordered = [
      ...gameState.highwayPolylines.filter((h) => h.axis === 'V'),
      ...gameState.highwayPolylines.filter((h) => h.axis === 'H'),
    ];

    ctx.save();
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'miter';
    ctx.miterLimit = 4;

    for (const hwy of ordered) {
      if (hwy.points.length < 2) continue;

      // Green shoulders (3.0T + 5px -> exact synchronized miter chamfer on both sides)
      traceOffsetPolyline(hwy.points, 0);
      ctx.strokeStyle = '#15803d';
      ctx.lineWidth = 3 * T + 5;
      ctx.stroke();

      // Main dark asphalt roadbed (constant 3.0T perpendicular width across straights and 45° bends)
      traceOffsetPolyline(hwy.points, 0);
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 3 * T;
      ctx.stroke();

      if (cam.zoom >= 0.72) {
        ctx.strokeStyle = 'rgba(255,255,255,0.52)';
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 5]);
        for (const off of laneOffsets) {
          traceOffsetPolyline(hwy.points, off);
          ctx.stroke();
        }
        ctx.setLineDash([]);
      }

      if (cam.zoom >= 0.45) {
        traceOffsetPolyline(hwy.points, 0);
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
    ctx.restore();

    // Draw orthogonal bridge decks (grade 1 & 2, including over 45° bends) and main interchange (grade 3) on top
    const startOX = Math.max(0, minX - 1);
    const endOX = Math.min(GRID_W - 1, maxX + 1);
    const startOY = Math.max(0, minY - 1);
    const endOY = Math.min(GRID_H - 1, maxY + 1);
    for (let y = startOY; y <= endOY; y++) {
      for (let x = startOX; x <= endOX; x++) {
        const i = idxOf(x, y);
        if (gameState.roadTierArr[i] !== 5) continue;
        const grade = gameState.roadGradeArr[i];
        if (grade !== 1 && grade !== 2) continue;
        const px = x * T;
        const py = y * T;
        const hwyAxis = gameState.roadAxisArr[i];
        const isDiagDeck = hwyAxis === 'NW' || hwyAxis === 'NE';
        const surfAboveH = grade === 1;
        const crossTier = getOverpassCrossingRoadTier(gameState, x, y);
        const isDivCross = isDividedTwoTileRoadTier(crossTier);
        const southIsCrossDiv =
          isDivCross &&
          y + 1 < GRID_H &&
          isDividedTwoTileRoadTier(getEffectiveSurfaceRoadTierAt(gameState, x, y + 1));
        const northIsCrossDiv =
          isDivCross &&
          y > 0 &&
          isDividedTwoTileRoadTier(getEffectiveSurfaceRoadTierAt(gameState, x, y - 1));
        const eastIsCrossDiv =
          isDivCross &&
          x + 1 < GRID_W &&
          isDividedTwoTileRoadTier(getEffectiveSurfaceRoadTierAt(gameState, x + 1, y));
        const westIsCrossDiv =
          isDivCross &&
          x > 0 &&
          isDividedTwoTileRoadTier(getEffectiveSurfaceRoadTierAt(gameState, x - 1, y));

        const isWbDeck = surfAboveH && southIsCrossDiv && !northIsCrossDiv;
        const isEbDeck = surfAboveH && northIsCrossDiv && !southIsCrossDiv;
        const isSbDeck = !surfAboveH && eastIsCrossDiv && !westIsCrossDiv;
        const isNbDeck = !surfAboveH && westIsCrossDiv && !eastIsCrossDiv;

        const sameLeft =
          isDiagDeck &&
          surfAboveH &&
          x > 0 &&
          gameState.roadTierArr[idxOf(x - 1, y)] === 5 &&
          gameState.roadGradeArr[idxOf(x - 1, y)] === 1;
        const sameRight =
          isDiagDeck &&
          surfAboveH &&
          x + 1 < GRID_W &&
          gameState.roadTierArr[idxOf(x + 1, y)] === 5 &&
          gameState.roadGradeArr[idxOf(x + 1, y)] === 1;
        const sameUp =
          isDiagDeck &&
          !surfAboveH &&
          y > 0 &&
          gameState.roadTierArr[idxOf(x, y - 1)] === 5 &&
          gameState.roadGradeArr[idxOf(x, y - 1)] === 2;
        const sameDown =
          isDiagDeck &&
          !surfAboveH &&
          y + 1 < GRID_H &&
          gameState.roadTierArr[idxOf(x, y + 1)] === 5 &&
          gameState.roadGradeArr[idxOf(x, y + 1)] === 2;
        const extLeft = isDiagDeck && surfAboveH && !sameLeft ? T * 0.72 : 0;
        const extRight = isDiagDeck && surfAboveH && !sameRight ? T * 0.72 : 0;
        const extUp = isDiagDeck && !surfAboveH && !sameUp ? T * 0.72 : 0;
        const extDown = isDiagDeck && !surfAboveH && !sameDown ? T * 0.72 : 0;

        ctx.fillStyle = '#334155';
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 1.6;
        if (surfAboveH) {
          const deckX = px - extLeft;
          const deckW = T + 0.5 + extLeft + extRight;
          const deckTop = isEbDeck ? py : py + 4;
          const deckBot = isWbDeck ? py + T + 0.5 : py + T - 4;
          ctx.fillRect(deckX, deckTop, deckW, deckBot - deckTop);
          ctx.beginPath();
          if (!isEbDeck) {
            ctx.moveTo(deckX, py + 4);
            ctx.lineTo(deckX + deckW, py + 4);
          }
          if (!isWbDeck) {
            ctx.moveTo(deckX, py + T - 4);
            ctx.lineTo(deckX + deckW, py + T - 4);
          }
          ctx.stroke();
        } else {
          const deckY = py - extUp;
          const deckH = T + 0.5 + extUp + extDown;
          const deckLeft = isNbDeck ? px : px + 4;
          const deckRight = isSbDeck ? px + T + 0.5 : px + T - 4;
          ctx.fillRect(deckLeft, deckY, deckRight - deckLeft, deckH);
          ctx.beginPath();
          if (!isNbDeck) {
            ctx.moveTo(px + 4, deckY);
            ctx.lineTo(px + 4, deckY + deckH);
          }
          if (!isSbDeck) {
            ctx.moveTo(px + T - 4, deckY);
            ctx.lineTo(px + T - 4, deckY + deckH);
          }
          ctx.stroke();
        }

        if (isDivCross && cam.zoom >= 0.45) {
          const deckX = surfAboveH ? px - extLeft : px;
          const deckW = surfAboveH ? T + 0.5 + extLeft + extRight : T + 0.5;
          const deckY = !surfAboveH ? py - extUp : py;
          const deckH = !surfAboveH ? T + 0.5 + extUp + extDown : T + 0.5;
          ctx.strokeStyle = isConcessionRoadTier(crossTier) ? '#f59e0b' : '#eab308';
          ctx.lineWidth = crossTier === 8 ? 1.8 : 1.5;
          if (isWbDeck) {
            ctx.beginPath();
            ctx.moveTo(deckX, py + T);
            ctx.lineTo(deckX + deckW, py + T);
            ctx.stroke();
          } else if (isSbDeck) {
            ctx.beginPath();
            ctx.moveTo(px + T, deckY);
            ctx.lineTo(px + T, deckY + deckH);
            ctx.stroke();
          }
          if (cam.zoom >= 0.72) {
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
            ctx.lineWidth = 1;
            ctx.setLineDash([4, 5]);
            const isWideDiv = crossTier === 4;
            const offsets =
              crossTier === 7
                ? []
                : crossTier === 8
                ? [isWbDeck || isSbDeck ? T * 0.625 : T * 0.375]
                : isWideDiv
                ? [T * 0.34, T * 0.68]
                : [T * 0.5];
            for (const off of offsets) {
              ctx.beginPath();
              if (surfAboveH) {
                ctx.moveTo(deckX, py + off);
                ctx.lineTo(deckX + deckW, py + off);
              } else {
                ctx.moveTo(px + off, deckY);
                ctx.lineTo(px + off, deckY + deckH);
              }
              ctx.stroke();
            }
            ctx.setLineDash([]);
          }
        } else if (crossTier === 2 && cam.zoom >= 0.8) {
          const deckX = surfAboveH ? px - extLeft : px;
          const deckW = surfAboveH ? T + 0.5 + extLeft + extRight : T + 0.5;
          const deckY = !surfAboveH ? py - extUp : py;
          const deckH = !surfAboveH ? T + 0.5 + extUp + extDown : T + 0.5;
          ctx.strokeStyle = 'rgba(234, 179, 8, 0.65)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          if (surfAboveH) {
            ctx.moveTo(deckX, py + T / 2);
            ctx.lineTo(deckX + deckW, py + T / 2);
          } else {
            ctx.moveTo(px + T / 2, deckY);
            ctx.lineTo(px + T / 2, deckY + deckH);
          }
          ctx.stroke();
        }
      }
    }

    // Main H-V highway interchange deck (grade === 3) drawn cleanly on top
    for (let y = startOY; y <= endOY; y++) {
      for (let x = startOX; x <= endOX; x++) {
        const i = idxOf(x, y);
        if (gameState.roadTierArr[i] !== 5 || gameState.roadGradeArr[i] !== 3) continue;
        const px = x * T;
        const py = y * T;
        const nIsHwy3 = y > 0 && gameState.roadGradeArr[idxOf(x, y - 1)] === 3;
        const sIsHwy3 = y + 1 < GRID_H && gameState.roadGradeArr[idxOf(x, y + 1)] === 3;
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(px, py, T + 0.5, T + 0.5);
        ctx.fillStyle = '#94a3b8';
        if (!nIsHwy3) ctx.fillRect(px, py, T + 0.5, 2.5);
        if (!sIsHwy3) ctx.fillRect(px, py + T - 2.5, T + 0.5, 2.5);
        drawHighwayTileMarkings(
          ctx,
          gameState,
          x,
          y,
          px,
          py,
          'H',
          cam.zoom,
          (nx, ny) =>
            inBounds(nx, ny) &&
            gameState.roadTierArr[idxOf(nx, ny)] === 5 &&
            gameState.roadGradeArr[idxOf(nx, ny)] === 3
        );
      }
    }
  }

  // 1a. Render Split-Lane Curved 2x2 Highway Ramp Graphics
  if (!isUndergroundView) {
    const startRX = Math.max(0, minX - 1);
    const startRY = Math.max(0, minY - 1);
    for (let y = startRY; y <= maxY; y++) {
      for (let x = startRX; x <= maxX; x++) {
        if (gameState.roadTierArr[idxOf(x, y)] !== 6) continue;
        const leftIsRamp = x > 0 && gameState.roadTierArr[idxOf(x - 1, y)] === 6;
        const topIsRamp = y > 0 && gameState.roadTierArr[idxOf(x, y - 1)] === 6;
        if (leftIsRamp || topIsRamp) continue;

        const rightIsRamp = x + 1 < GRID_W && gameState.roadTierArr[idxOf(x + 1, y)] === 6;
        const botIsRamp = y + 1 < GRID_H && gameState.roadTierArr[idxOf(x, y + 1)] === 6;
        if (!rightIsRamp || !botIsRamp) continue;

        const px = x * TILE_SIZE;
        const py = y * TILE_SIZE;
        const T = TILE_SIZE;

        const roadStrengthAt = (tx: number, ty: number): number => {
          if (!inBounds(tx, ty)) return 0;
          const t = gameState.roadTierArr[idxOf(tx, ty)];
          return isSurfaceRoadTier(t) || t === 5 ? t : 0;
        };

        const nStr = Math.max(roadStrengthAt(x, y - 1), roadStrengthAt(x + 1, y - 1));
        const sStr = Math.max(roadStrengthAt(x, y + 2), roadStrengthAt(x + 1, y + 2));
        const wStr = Math.max(roadStrengthAt(x - 1, y), roadStrengthAt(x - 1, y + 1));
        const eStr = Math.max(roadStrengthAt(x + 2, y), roadStrengthAt(x + 2, y + 1));

        const hSide: 'E' | 'W' = eStr > wStr ? 'E' : 'W';
        const vSide: 'S' | 'N' = sStr > nStr ? 'S' : 'N';

        const pCtrl = { x: px + T, y: py + T };
        const p0 =
          hSide === 'E'
            ? { x: px + 2 * T, y: py + T }
            : { x: px, y: py + T };
        const p1 =
          vSide === 'S'
            ? { x: px + T, y: py + 2 * T }
            : { x: px + T, y: py };

        ctx.save();
        ctx.beginPath();
        ctx.rect(px, py, 2 * T, 2 * T);
        ctx.clip();

        ctx.lineCap = 'butt';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = T * 1.32;
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.quadraticCurveTo(pCtrl.x, pCtrl.y, p1.x, p1.y);
        ctx.stroke();

        ctx.strokeStyle = '#1e293b';
        ctx.lineWidth = T * 1.1;
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.quadraticCurveTo(pCtrl.x, pCtrl.y, p1.x, p1.y);
        ctx.stroke();

        ctx.strokeStyle = '#eab308';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.quadraticCurveTo(pCtrl.x, pCtrl.y, p1.x, p1.y);
        ctx.stroke();

        ctx.restore();
      }
    }
  }

  renderRoadLabels(ctx, gameState, cam, opts, bounds);
  renderWorldComplexes(ctx, gameState, cam, opts, bounds);
}
