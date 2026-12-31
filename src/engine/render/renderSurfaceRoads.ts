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
import { getRegionalCrossingTypeAt } from '../city/roadAndCrossingHelpers';
import {
  getEffectiveSurfaceRoadTierAt,
  getOverpassCrossingRoadTier,
} from '../routing/roadLanesAndStreetcar';
import {
  CameraState,
  RenderBounds,
  RenderOptions,
  drawHighwayTileMarkings,
  hexToRgba,
  isSurfaceIntersectionBox,
} from './renderUtils';

export function renderSurfaceRoads(
  ctx: CanvasRenderingContext2D,
  gameState: GameState,
  cam: CameraState,
  _opts: RenderOptions,
  bounds: RenderBounds,
  scRowSet: Set<string>,
  hasHwyPolylines: boolean
): void {
  const { minX, maxX, minY, maxY, isUndergroundView, isElevatedView } = bounds;

  // 1C. Render Full-Tile Surface Roads, Highways & Crosswalks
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

        // Smooth quarter-circle bend geometry for pure 2-arm 90° corners on Tier 1/2 land roads
        const bendSpec = (() => {
          if (rTier !== 1 && rTier !== 2) return null;
          if (gameState.zoneArr[i] === 0 || gameState.roadGradeArr[i] !== 0) return null;
          if (isSurfaceIntersectionBox(gameState, x, y)) return null;
          if (getRegionalCrossingTypeAt(gameState, x, y)) return null;
          const hasSurf = (tx: number, ty: number) =>
            inBounds(tx, ty) && isSurfaceRoadTier(gameState.roadTierArr[idxOf(tx, ty)]);
          const nArm = hasSurf(x, y - 1);
          const sArm = hasSurf(x, y + 1);
          const wArm = hasSurf(x - 1, y);
          const eArm = hasSurf(x + 1, y);
          if (nArm === sArm || wArm === eArm) return null;
          const T = TILE_SIZE;
          if (nArm && eArm) return { cx: px + T, cy: py, a0: Math.PI / 2, a1: Math.PI, outerDx: -1, outerDy: 1 };
          if (nArm && wArm) return { cx: px, cy: py, a0: 0, a1: Math.PI / 2, outerDx: 1, outerDy: 1 };
          if (sArm && wArm) return { cx: px, cy: py + T, a0: -Math.PI / 2, a1: 0, outerDx: 1, outerDy: -1 };
          return { cx: px + T, cy: py + T, a0: Math.PI, a1: Math.PI * 1.5, outerDx: -1, outerDy: -1 };
        })();

        if (bendSpec) {
          const isOverlay = _opts.overlayMode !== 'none';
          if (!isOverlay) {
            let parkOrRes = false;
            const oxDiag = x + bendSpec.outerDx;
            const oyDiag = y + bendSpec.outerDy;
            if (inBounds(oxDiag, oyDiag)) {
              const oi = idxOf(oxDiag, oyDiag);
              if (gameState.roadTierArr[oi] === 0 && (gameState.zoneArr[oi] === 5 || gameState.zoneArr[oi] === 2)) {
                parkOrRes = true;
              }
            }
            if (!parkOrRes) {
              for (const [ox, oy] of [
                [bendSpec.outerDx, 0],
                [0, bendSpec.outerDy],
              ]) {
                if (!inBounds(x + ox, y + oy)) continue;
                const oi = idxOf(x + ox, y + oy);
                if (gameState.roadTierArr[oi] === 0 && (gameState.zoneArr[oi] === 5 || gameState.zoneArr[oi] === 2)) {
                  parkOrRes = true;
                  break;
                }
              }
            }
            ctx.fillStyle = isElevatedView
              ? hexToRgba(parkOrRes ? ZONE_PALETTE.parkland : ZONE_PALETTE.undeveloped, 0.35)
              : parkOrRes
              ? hexToRgba(ZONE_PALETTE.parkland, 0.85)
              : ZONE_PALETTE.undeveloped;
            ctx.fillRect(px, py, TILE_SIZE + 0.5, TILE_SIZE + 0.5);
          }

          ctx.fillStyle = roadBgColor;
          ctx.beginPath();
          ctx.moveTo(bendSpec.cx, bendSpec.cy);
          ctx.arc(bendSpec.cx, bendSpec.cy, TILE_SIZE + 0.3, bendSpec.a0, bendSpec.a1);
          ctx.closePath();
          ctx.fill();

          ctx.strokeStyle = '#090d16';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(bendSpec.cx, bendSpec.cy, TILE_SIZE - 0.8, bendSpec.a0, bendSpec.a1);
          ctx.stroke();
        } else {
          ctx.fillStyle = roadBgColor;
          ctx.fillRect(px, py, TILE_SIZE + 0.5, TILE_SIZE + 0.5);
        }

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
        } else if (rTier !== 5 && rTier !== 6 && !bendSpec) {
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
            if (rTier === 2) {
              const hasSurfDir = (tx: number, ty: number) =>
                inBounds(tx, ty) && isSurfaceRoadTier(gameState.roadTierArr[idxOf(tx, ty)]);
              const nArm = hasSurfDir(x, y - 1);
              const sArm = hasSurfDir(x, y + 1);
              const wArm = hasSurfDir(x - 1, y);
              const eArm = hasSurfDir(x + 1, y);
              ctx.strokeStyle = 'rgba(234, 179, 8, 0.65)';
              ctx.lineWidth = 1;
              ctx.beginPath();
              if (bendSpec) {
                ctx.arc(bendSpec.cx, bendSpec.cy, TILE_SIZE / 2, bendSpec.a0, bendSpec.a1);
              } else if (nArm !== sArm && wArm !== eArm) {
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
}
