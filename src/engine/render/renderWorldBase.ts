import {
  GRID_H,
  GRID_W,
  GameState,
  TILE_SIZE,
  ZONE_PALETTE,
} from '../../types/game';
import { idxOf, inBounds } from '../cityGenerator';
import { getRegionalCrossingTypeAt } from '../city/genHelpers';
import {
  CameraState,
  RenderBounds,
  RenderOptions,
  hexToRgba,
  isSurfaceIntersectionBox,
} from './renderUtils';
import { getRegionalWorldCenterline, traceQuadraticSmoothPolyline } from '../regionalCurve';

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

        if (z === 5) {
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

  // 1B. Render Smooth Angled Regional Railbed & Stone Ballast Embankment (under roads, trimming diagonal borders cleanly)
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

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, GRID_W * TILE_SIZE, GRID_H * TILE_SIZE);
    ctx.clip();
    for (const line of regLines) {
      if (!line.path || line.path.length < 2) continue;
      const worldPts = getRegionalWorldCenterline(line.path, line.stations);
      ctx.save();
      if (isElevatedView) ctx.globalAlpha = 0.35;
      ctx.lineCap = 'butt';
      ctx.lineJoin = 'round';

      ctx.strokeStyle = '#1c1917';
      ctx.lineWidth = TILE_SIZE * 1.46;
      traceQuadraticSmoothPolyline(ctx, worldPts, TILE_SIZE * 5.5);
      ctx.stroke();

      ctx.strokeStyle = '#292524';
      ctx.lineWidth = TILE_SIZE * 1.2;
      traceQuadraticSmoothPolyline(ctx, worldPts, TILE_SIZE * 5.5);
      ctx.stroke();

      ctx.strokeStyle = '#44403c';
      ctx.lineWidth = TILE_SIZE * 0.88;
      traceQuadraticSmoothPolyline(ctx, worldPts, TILE_SIZE * 5.5);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  // 1C. Render Full-Tile Surface Roads, Highways & Crosswalks
  if (!isUndergroundView) {
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const i = idxOf(x, y);
        const rTier = gameState.roadTierArr[i];
        if (rTier <= 0) continue;
        const px = x * TILE_SIZE;
        const py = y * TILE_SIZE;

        ctx.fillStyle = rTier === 5 ? '#0f172a' : rTier === 6 ? '#243a2e' : '#1e293b';
        ctx.fillRect(px, py, TILE_SIZE + 0.5, TILE_SIZE + 0.5);

        if (rTier === 5 && gameState.roadGradeArr[i] === 0) {
          const nTier = y > 0 ? gameState.roadTierArr[idxOf(x, y - 1)] : 0;
          const sTier = y + 1 < GRID_H ? gameState.roadTierArr[idxOf(x, y + 1)] : 0;
          const wTier = x > 0 ? gameState.roadTierArr[idxOf(x - 1, y)] : 0;
          const eTier = x + 1 < GRID_W ? gameState.roadTierArr[idxOf(x + 1, y)] : 0;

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
              if (nIsHwy3 && sIsHwy3) {
                ctx.strokeStyle = '#f59e0b';
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.moveTo(px, py + TILE_SIZE / 2);
                ctx.lineTo(px + TILE_SIZE, py + TILE_SIZE / 2);
                ctx.stroke();
              } else if (cam.zoom >= 0.72) {
                ctx.strokeStyle = 'rgba(255,255,255,0.52)';
                ctx.lineWidth = 1;
                ctx.setLineDash([4, 5]);
                ctx.beginPath();
                ctx.moveTo(px, py + TILE_SIZE / 2);
                ctx.lineTo(px + TILE_SIZE, py + TILE_SIZE / 2);
                ctx.stroke();
                ctx.setLineDash([]);
              }
            } else {
              const isCenterH =
                axis === 'H' &&
                y > 0 &&
                y + 1 < GRID_H &&
                gameState.roadTierArr[idxOf(x, y - 1)] === 5 &&
                gameState.roadTierArr[idxOf(x, y + 1)] === 5;
              const isCenterV =
                axis === 'V' &&
                x > 0 &&
                x + 1 < GRID_W &&
                gameState.roadTierArr[idxOf(x - 1, y)] === 5 &&
                gameState.roadTierArr[idxOf(x + 1, y)] === 5;

              if (isCenterH || isCenterV) {
                ctx.strokeStyle = '#f59e0b';
                ctx.lineWidth = 2;
                ctx.beginPath();
                if (isCenterH) {
                  ctx.moveTo(px, py + TILE_SIZE / 2);
                  ctx.lineTo(px + TILE_SIZE, py + TILE_SIZE / 2);
                } else {
                  ctx.moveTo(px + TILE_SIZE / 2, py);
                  ctx.lineTo(px + TILE_SIZE / 2, py + TILE_SIZE);
                }
                ctx.stroke();
              } else if (cam.zoom >= 0.72) {
                ctx.strokeStyle = 'rgba(255,255,255,0.52)';
                ctx.lineWidth = 1;
                ctx.setLineDash([4, 5]);
                ctx.beginPath();
                if (axis === 'H') {
                  ctx.moveTo(px, py + TILE_SIZE / 2);
                  ctx.lineTo(px + TILE_SIZE, py + TILE_SIZE / 2);
                } else if (axis === 'V') {
                  ctx.moveTo(px + TILE_SIZE / 2, py);
                  ctx.lineTo(px + TILE_SIZE / 2, py + TILE_SIZE);
                }
                ctx.stroke();
                ctx.setLineDash([]);
              }

              if (grade > 0) {
                const surfAboveH = grade === 1;
                ctx.fillStyle = '#334155';
                ctx.strokeStyle = '#cbd5e1';
                ctx.lineWidth = 1.6;
                if (surfAboveH) {
                  ctx.fillRect(px, py + 4, TILE_SIZE + 0.5, TILE_SIZE - 8);
                  ctx.beginPath();
                  ctx.moveTo(px, py + 4);
                  ctx.lineTo(px + TILE_SIZE, py + 4);
                  ctx.moveTo(px, py + TILE_SIZE - 4);
                  ctx.lineTo(px + TILE_SIZE, py + TILE_SIZE - 4);
                  ctx.stroke();
                } else {
                  ctx.fillRect(px + 4, py, TILE_SIZE - 8, TILE_SIZE + 0.5);
                  ctx.beginPath();
                  ctx.moveTo(px + 4, py);
                  ctx.lineTo(px + 4, py + TILE_SIZE);
                  ctx.moveTo(px + TILE_SIZE - 4, py);
                  ctx.lineTo(px + TILE_SIZE - 4, py + TILE_SIZE);
                  ctx.stroke();
                }
              }
            }
          } else if (rTier === 3 || rTier === 4) {
            if (!inIntersection) {
              const southIsArterial =
                y + 1 < GRID_H &&
                (gameState.roadTierArr[idxOf(x, y + 1)] === 3 ||
                  gameState.roadTierArr[idxOf(x, y + 1)] === 4) &&
                !isSurfaceIntersectionBox(gameState, x, y + 1);
              const northIsArterial =
                y > 0 &&
                (gameState.roadTierArr[idxOf(x, y - 1)] === 3 ||
                  gameState.roadTierArr[idxOf(x, y - 1)] === 4);
              const eastIsArterial =
                x + 1 < GRID_W &&
                (gameState.roadTierArr[idxOf(x + 1, y)] === 3 ||
                  gameState.roadTierArr[idxOf(x + 1, y)] === 4) &&
                !isSurfaceIntersectionBox(gameState, x + 1, y);
              const westIsArterial =
                x > 0 &&
                (gameState.roadTierArr[idxOf(x - 1, y)] === 3 ||
                  gameState.roadTierArr[idxOf(x - 1, y)] === 4);

              const isNorthboundLane = westIsArterial && !eastIsArterial;
              const isSouthboundLane = eastIsArterial && !westIsArterial;
              const isWestboundLane = southIsArterial && !northIsArterial;
              const isEastboundLane = northIsArterial && !southIsArterial;
              const hasDedicatedRow = scRowSet.has(`${x},${y}`);

              if (hasDedicatedRow) {
                const rowW = rTier === 4 ? TILE_SIZE * 0.32 : TILE_SIZE * 0.5;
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

              ctx.strokeStyle = '#eab308';
              ctx.lineWidth = 1.5;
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
                const offsets = hasDedicatedRow
                  ? rTier === 4
                    ? isWestboundLane || isSouthboundLane
                      ? [TILE_SIZE * 0.34]
                      : [TILE_SIZE * 0.68]
                    : []
                  : rTier === 4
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
          } else if ((rTier === 1 || rTier === 2) && !inIntersection && cam.zoom >= 0.8) {
            if (rTier === 2) {
              ctx.strokeStyle = 'rgba(234, 179, 8, 0.65)';
              ctx.lineWidth = 1;
              ctx.beginPath();
              if (axis === 'V') {
                ctx.moveTo(px + TILE_SIZE / 2, py);
                ctx.lineTo(px + TILE_SIZE / 2, py + TILE_SIZE);
              } else if (axis === 'H') {
                ctx.moveTo(px, py + TILE_SIZE / 2);
                ctx.lineTo(px + TILE_SIZE, py + TILE_SIZE / 2);
              }
              ctx.stroke();
            }

            if (cam.zoom >= 0.9) {
              ctx.fillStyle = 'rgba(248, 250, 252, 0.7)';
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

          // Painted white RHT stop bars on local & collector streets approaching an at-grade RR level crossing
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
          return t >= 1 && t <= 5 ? t : 0;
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

  // 1C-b. Google-Maps Style Street & Highway Labels along Yellow Medians (24-30 tile intervals)
  if (!isUndergroundView && (opts.showStreetLabels ?? true) && cam.zoom >= 0.78) {
    const LABEL_INTERVAL = 26;
    const isNearRamp = (tx: number, ty: number): boolean => {
      if (tx > 0 && gameState.roadTierArr[idxOf(tx - 1, ty)] === 6) return true;
      if (tx + 1 < GRID_W && gameState.roadTierArr[idxOf(tx + 1, ty)] === 6) return true;
      if (ty > 0 && gameState.roadTierArr[idxOf(tx, ty - 1)] === 6) return true;
      if (ty + 1 < GRID_H && gameState.roadTierArr[idxOf(tx, ty + 1)] === 6) return true;
      return false;
    };

    const canShowTierAtZoom = (rTier: number): boolean => {
      if (rTier >= 3 && rTier <= 5) return cam.zoom >= 0.78;
      if (rTier === 2) return cam.zoom >= 1.18;
      if (rTier === 1) return cam.zoom >= 1.58;
      return false;
    };

    interface LabelSpan {
      start: number;
      end: number;
      label: string;
      tierGroup: number;
      medianCoord: number;
    }

    const drawMedianLabel = (
      text: string,
      wx: number,
      wy: number,
      tierGroup: number,
      vertical: boolean
    ) => {
      const targetScreenPx = tierGroup === 5 ? 10.5 : tierGroup >= 3 ? 9.5 : 8.8;
      const worldFontPx = Math.max(5.4, Math.min(12.0, targetScreenPx / cam.zoom));
      ctx.save();
      ctx.translate(wx, wy);
      if (vertical) ctx.rotate(-Math.PI / 2);
      ctx.font = `700 ${worldFontPx.toFixed(2)}px Inter, ui-sans-serif, system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.94)';
      ctx.lineWidth = Math.max(1.8, worldFontPx * 0.36);
      ctx.strokeText(text, 0, 0.3);
      ctx.fillStyle = tierGroup >= 3 ? '#fef08a' : '#e2e8f0';
      ctx.fillText(text, 0, 0.3);
      ctx.restore();
    };

    const getLabelPixelWidth = (text: string, tierGroup: number): number => {
      const targetScreenPx = tierGroup === 5 ? 10.5 : tierGroup >= 3 ? 9.5 : 8.8;
      const worldFontPx = Math.max(5.4, Math.min(12.0, targetScreenPx / cam.zoom));
      ctx.font = `700 ${worldFontPx.toFixed(2)}px Inter, ui-sans-serif, system-ui, sans-serif`;
      return ctx.measureText(text).width;
    };

    const placeSpansAlongAxis = (
      spans: LabelSpan[],
      staggerOffset: number,
      scanMin: number,
      scanMax: number,
      visMin: number,
      visMax: number,
      vertical: boolean,
      fixedMedianCoord?: number
    ) => {
      if (spans.length === 0) return;
      const firstK = Math.floor((scanMin - 4 - staggerOffset) / LABEL_INTERVAL);
      const lastK = Math.ceil((scanMax + 4 - staggerOffset) / LABEL_INTERVAL);
      let lastPlacedCenter = -999;

      for (let k = firstK; k <= lastK; k++) {
        const anchor = k * LABEL_INTERVAL + staggerOffset;
        let bestSpan: LabelSpan | null = null;
        let bestCenter = 0;
        let bestDist = Infinity;

        for (const sp of spans) {
          if (anchor < sp.start - 4 || anchor > sp.end + 4) continue;
          const center = (sp.start + sp.end + 1) / 2;
          if (center < visMin - 3 || center > visMax + 3) continue;
          if (Math.abs(center - lastPlacedCenter) < 20) continue;
          const textW = getLabelPixelWidth(sp.label, sp.tierGroup);
          const spanPx = (sp.end - sp.start + 1) * TILE_SIZE;
          if (spanPx < textW + 10) continue;
          const d = Math.abs(center - anchor);
          if (d < bestDist) {
            bestDist = d;
            bestSpan = sp;
            bestCenter = center;
          }
        }

        if (bestSpan) {
          lastPlacedCenter = bestCenter;
          const alongWorld = bestCenter * TILE_SIZE;
          const med = fixedMedianCoord ?? bestSpan.medianCoord;
          if (vertical) {
            drawMedianLabel(bestSpan.label, med, alongWorld, bestSpan.tierGroup, true);
          } else {
            drawMedianLabel(bestSpan.label, alongWorld, med, bestSpan.tierGroup, false);
          }
        }
      }
    };

    const scanMinX = Math.max(0, minX - 16);
    const scanMaxX = Math.min(GRID_W - 1, maxX + 16);
    const scanMinY = Math.max(0, minY - 16);
    const scanMaxY = Math.min(GRID_H - 1, maxY + 16);

    // Horizontal roads
    for (let y = Math.max(0, minY - 1); y <= Math.min(GRID_H - 1, maxY + 1); y++) {
      const spans: LabelSpan[] = [];
      let cur: LabelSpan | null = null;

      for (let x = scanMinX; x <= scanMaxX; x++) {
        const i = idxOf(x, y);
        const rTier = gameState.roadTierArr[i];
        let matched: { label: string; tierGroup: number; medianCoord: number } | null = null;

        if (
          canShowTierAtZoom(rTier) &&
          gameState.roadGradeArr[i] === 0 &&
          (!gameState.regionalRowArr || gameState.regionalRowArr[i] === 0) &&
          gameState.roadAxisArr[i] === 'H' &&
          !isSurfaceIntersectionBox(gameState, x, y) &&
          !isNearRamp(x, y)
        ) {
          if (rTier === 5) {
            const isCenterH =
              y > 0 &&
              y + 1 < GRID_H &&
              gameState.roadTierArr[idxOf(x, y - 1)] === 5 &&
              gameState.roadTierArr[idxOf(x, y + 1)] === 5;
            const lbl = gameState.highwayNames?.[`H:${y}`] || '';
            if (isCenterH && lbl) {
              matched = { label: lbl, tierGroup: 5, medianCoord: (y + 0.5) * TILE_SIZE };
            }
          } else if (rTier === 3 || rTier === 4) {
            const southArt =
              y + 1 < GRID_H &&
              (gameState.roadTierArr[idxOf(x, y + 1)] === 3 ||
                gameState.roadTierArr[idxOf(x, y + 1)] === 4) &&
              !isSurfaceIntersectionBox(gameState, x, y + 1);
            const northArt =
              y > 0 &&
              (gameState.roadTierArr[idxOf(x, y - 1)] === 3 ||
                gameState.roadTierArr[idxOf(x, y - 1)] === 4);
            const lbl = gameState.hStreetNames?.[y] || '';
            if (southArt && !northArt && lbl) {
              matched = { label: lbl, tierGroup: 3, medianCoord: (y + 1) * TILE_SIZE };
            }
          } else {
            const lbl = gameState.hStreetNames?.[y] || '';
            if (lbl) {
              matched = { label: lbl, tierGroup: rTier, medianCoord: (y + 0.5) * TILE_SIZE };
            }
          }
        }

        if (
          matched &&
          cur &&
          cur.end === x - 1 &&
          cur.label === matched.label &&
          cur.tierGroup === matched.tierGroup &&
          cur.medianCoord === matched.medianCoord
        ) {
          cur.end = x;
        } else {
          if (cur) spans.push(cur);
          cur = matched
            ? {
                start: x,
                end: x,
                label: matched.label,
                tierGroup: matched.tierGroup,
                medianCoord: matched.medianCoord,
              }
            : null;
        }
      }
      if (cur) spans.push(cur);
      placeSpansAlongAxis(spans, (y * 7) % LABEL_INTERVAL, scanMinX, scanMaxX, minX, maxX, false);
    }

    // Vertical roads
    for (let x = Math.max(0, minX - 1); x <= Math.min(GRID_W - 1, maxX + 1); x++) {
      const spans: LabelSpan[] = [];
      let cur: LabelSpan | null = null;

      for (let y = scanMinY; y <= scanMaxY; y++) {
        const i = idxOf(x, y);
        const rTier = gameState.roadTierArr[i];
        let matched: { label: string; tierGroup: number; medianCoord: number } | null = null;

        if (
          canShowTierAtZoom(rTier) &&
          gameState.roadGradeArr[i] === 0 &&
          (!gameState.regionalRowArr || gameState.regionalRowArr[i] === 0) &&
          gameState.roadAxisArr[i] === 'V' &&
          !isSurfaceIntersectionBox(gameState, x, y) &&
          !isNearRamp(x, y)
        ) {
          if (rTier === 5) {
            const isCenterV =
              x > 0 &&
              x + 1 < GRID_W &&
              gameState.roadTierArr[idxOf(x - 1, y)] === 5 &&
              gameState.roadTierArr[idxOf(x + 1, y)] === 5;
            const lbl = gameState.highwayNames?.[`V:${x}`] || '';
            if (isCenterV && lbl) {
              matched = { label: lbl, tierGroup: 5, medianCoord: (x + 0.5) * TILE_SIZE };
            }
          } else if (rTier === 3 || rTier === 4) {
            const eastArt =
              x + 1 < GRID_W &&
              (gameState.roadTierArr[idxOf(x + 1, y)] === 3 ||
                gameState.roadTierArr[idxOf(x + 1, y)] === 4) &&
              !isSurfaceIntersectionBox(gameState, x + 1, y);
            const westArt =
              x > 0 &&
              (gameState.roadTierArr[idxOf(x - 1, y)] === 3 ||
                gameState.roadTierArr[idxOf(x - 1, y)] === 4);
            const lbl = gameState.vStreetNames?.[x] || '';
            if (eastArt && !westArt && lbl) {
              matched = { label: lbl, tierGroup: 3, medianCoord: (x + 1) * TILE_SIZE };
            }
          } else {
            const lbl = gameState.vStreetNames?.[x] || '';
            if (lbl) {
              matched = { label: lbl, tierGroup: rTier, medianCoord: (x + 0.5) * TILE_SIZE };
            }
          }
        }

        if (
          matched &&
          cur &&
          cur.end === y - 1 &&
          cur.label === matched.label &&
          cur.tierGroup === matched.tierGroup &&
          cur.medianCoord === matched.medianCoord
        ) {
          cur.end = y;
        } else {
          if (cur) spans.push(cur);
          cur = matched
            ? {
                start: y,
                end: y,
                label: matched.label,
                tierGroup: matched.tierGroup,
                medianCoord: matched.medianCoord,
              }
            : null;
        }
      }
      if (cur) spans.push(cur);
      placeSpansAlongAxis(spans, (x * 11) % LABEL_INTERVAL, scanMinY, scanMaxY, minY, maxY, true);
    }
  }

  // 1b. Render Contiguous Multi-Tile Airport Complex
  if (!isUndergroundView && gameState.airportComplex) {
    const { runwayRect, terminalRect } = gameState.airportComplex;
    const rx = runwayRect.x * TILE_SIZE;
    const ry = runwayRect.y * TILE_SIZE;
    const rw = runwayRect.w * TILE_SIZE;
    const rh = runwayRect.h * TILE_SIZE;

    const tx = terminalRect.x * TILE_SIZE;
    const ty = terminalRect.y * TILE_SIZE;
    const tw = terminalRect.w * TILE_SIZE;
    const th = terminalRect.h * TILE_SIZE;

    if (
      rx + rw >= minX * TILE_SIZE &&
      rx <= (maxX + 1) * TILE_SIZE &&
      ty + th + rh >= minY * TILE_SIZE &&
      ty <= (maxY + 1) * TILE_SIZE
    ) {
      ctx.save();
      if (isElevatedView) ctx.globalAlpha = 0.3;

      ctx.fillStyle = '#1e293b';
      ctx.fillRect(rx + 2, ry + 3, rw - 4, rh - 6);
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 1.6;
      ctx.strokeRect(rx + 2, ry + 3, rw - 4, rh - 6);

      ctx.fillStyle = 'rgba(248, 250, 252, 0.8)';
      for (let k = 0; k < 4; k++) {
        const ky = ry + 10 + k * ((rh - 24) / 4);
        ctx.fillRect(rx + 8, ky, 14, 4);
        ctx.fillRect(rx + rw - 22, ky, 14, 4);
      }

      ctx.strokeStyle = 'rgba(248, 250, 252, 0.85)';
      ctx.lineWidth = 2.2;
      ctx.setLineDash([12, 9]);
      ctx.beginPath();
      ctx.moveTo(rx + 28, ry + rh / 2);
      ctx.lineTo(rx + rw - 28, ry + rh / 2);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = '#263244';
      ctx.fillRect(tx + 2, ty + 2, tw - 4, th - 2);
      ctx.fillStyle = '#581c87';
      ctx.strokeStyle = '#c084fc';
      ctx.lineWidth = 2;
      ctx.fillRect(tx + 8, ty + 6, tw - 16, th - 22);
      ctx.strokeRect(tx + 8, ty + 6, tw - 16, th - 22);

      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(tx + tw * 0.25, ty + th - 16);
      ctx.lineTo(tx + tw * 0.25, ry + rh * 0.28);
      ctx.moveTo(tx + tw * 0.75, ty + th - 16);
      ctx.lineTo(tx + tw * 0.75, ry + rh * 0.28);
      ctx.stroke();

      ctx.restore();
    }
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

  // 1e. Render Multi-Tile Civic Complexes (SportsBall Place 4x4, Convention Centre, Library, Hospitals)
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
        // 4x4 SportsBall Place Plaza & Bowl Roof
        ctx.fillStyle = '#334155';
        ctx.fillRect(sx, sy, pw, ph);
        ctx.strokeStyle = '#94a3b8';
        ctx.lineWidth = 1.4;
        ctx.strokeRect(sx + 1, sy + 1, pw - 2, ph - 2);

        const cx = sx + pw / 2;
        const cy = sy + ph / 2;
        ctx.fillStyle = '#475569';
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.ellipse(cx, cy, pw * 0.42, ph * 0.36, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#0f766e';
        ctx.strokeStyle = '#5eead4';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.ellipse(cx, cy, pw * 0.25, ph * 0.2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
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
        // Central Reference Library Stone Wing & Rotunda
        ctx.fillStyle = '#44403c';
        ctx.fillRect(sx, sy, pw, ph);
        ctx.fillStyle = '#a8a29e';
        ctx.fillRect(sx + 3, sy + 3, pw - 6, ph - 6);
        ctx.strokeStyle = '#fef3c7';
        ctx.lineWidth = 1.2;
        ctx.strokeRect(sx + 3, sy + 3, pw - 6, ph - 6);
        ctx.fillStyle = '#78716c';
        ctx.beginPath();
        ctx.arc(sx + pw / 2, sy + ph / 2, Math.min(pw, ph) * 0.28, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#fde68a';
        ctx.stroke();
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
      } else if (poi.type === 'hospital') {
        // Multi-tile Hospital Campus Wing & Apron
        ctx.fillStyle = '#1e3a8a';
        ctx.fillRect(sx, sy, pw, ph);
        ctx.fillStyle = '#2563eb';
        ctx.fillRect(sx + 3, sy + 3, pw - 6, ph - 6);
        ctx.strokeStyle = '#bfdbfe';
        ctx.lineWidth = 1.3;
        ctx.strokeRect(sx + 3, sy + 3, pw - 6, ph - 6);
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

      // Subtle waterfront berth bollards / crane ticks along water-facing edges (non-blocking)
      if (cam.zoom >= 0.65) {
        ctx.fillStyle = '#0f172a';
        ctx.strokeStyle = '#93c5fd';
        ctx.lineWidth = 0.9;
        for (let idx = 0; idx < port.tiles.length; idx++) {
          const t = port.tiles[idx];
          if (t.x < minX - 1 || t.x > maxX + 1 || t.y < minY - 1 || t.y > maxY + 1) continue;
          const touchesWaterS = inBounds(t.x, t.y + 1) && gameState.zoneArr[idxOf(t.x, t.y + 1)] === 0;
          const touchesWaterE = inBounds(t.x + 1, t.y) && gameState.zoneArr[idxOf(t.x + 1, t.y)] === 0;
          if (!touchesWaterS && !touchesWaterE) continue;
          const px = t.x * TILE_SIZE;
          const py = t.y * TILE_SIZE;
          if ((t.x + t.y) % 3 === 0) {
            // Tiny edge berth cleat / crane foot strictly on waterfront lip
            if (touchesWaterS) {
              ctx.fillRect(px + TILE_SIZE * 0.28, py + TILE_SIZE - 4.5, TILE_SIZE * 0.44, 3.5);
              ctx.strokeRect(px + TILE_SIZE * 0.28, py + TILE_SIZE - 4.5, TILE_SIZE * 0.44, 3.5);
            } else if (touchesWaterE) {
              ctx.fillRect(px + TILE_SIZE - 4.5, py + TILE_SIZE * 0.28, 3.5, TILE_SIZE * 0.44);
              ctx.strokeRect(px + TILE_SIZE - 4.5, py + TILE_SIZE * 0.28, 3.5, TILE_SIZE * 0.44);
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
