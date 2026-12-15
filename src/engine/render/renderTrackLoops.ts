import { GameState, TILE_SIZE, TrackSegment } from '../../types/game';
import { getArterialTwinTile } from '../routing/roadLanesAndStreetcar';
import { CameraState, RenderBounds, RenderOptions, tileToWorldCenter } from './renderUtils';
import { drawOrangeHatchRect, getItemConstructionState } from './constructionOverlay';

export interface LoopTransitionInfo {
  lp: GameState['loops'][number];
  lt: { x: number; y: number };
  tr: TrackSegment;
  dx: number;
  dy: number;
  hasN: boolean;
  hasS: boolean;
  hasW: boolean;
  hasE: boolean;
  terminatesIntoLoop: boolean;
}

export function collectLoopTransitions(opts: {
  gameState: GameState;
  renderOpts: RenderOptions;
  trackByKey: Map<string, TrackSegment>;
  hasTrackAt: (tx: number, ty: number, mode: string, tier: number) => boolean;
  routeEdgeLinks: Set<string>;
}): {
  loopTransitions: LoopTransitionInfo[];
  skipTrackKeysForLoop: Set<string>;
  skipDirOnTrack: Map<string, string>;
} {
  const { gameState, renderOpts, trackByKey, hasTrackAt, routeEdgeLinks } = opts;
  const loopTransitions: LoopTransitionInfo[] = [];
  const skipTrackKeysForLoop = new Set<string>();
  const skipDirOnTrack = new Map<string, string>(); // trackKey -> 'dx,dy' facing loop

  for (const lp of gameState.loops) {
    const lpTier = lp.tier ?? 0;
    if (lpTier !== 0) continue;
    if (renderOpts.activeElevationView !== 'all' && renderOpts.activeElevationView !== '0') {
      continue;
    }
    const lpTiles = lp.tiles && lp.tiles.length > 0 ? lp.tiles : [{ x: lp.x, y: lp.y }];
    const lpTileSet = new Set(lpTiles.map((pt) => `${pt.x},${pt.y}`));

    for (const lt of lpTiles) {
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const tx = lt.x + dx;
        const ty = lt.y + dy;
        if (lpTileSet.has(`${tx},${ty}`)) continue;
        const tr =
          trackByKey.get(`${tx},${ty}:streetcar:0`) || trackByKey.get(`${tx},${ty}:lrt:0`);
        if (!tr) continue;

        const hasTrackInsideLoop = Boolean(trackByKey.get(`${lt.x},${lt.y}:${tr.mode}:0`));
        const nonLoopNbrCount = [
          [0, -1],
          [0, 1],
          [-1, 0],
          [1, 0],
        ].filter(([nx, ny]) => {
          const cx = tx + nx;
          const cy = ty + ny;
          if (lpTileSet.has(`${cx},${cy}`)) return false;
          return hasTrackAt(cx, cy, tr.mode, 0);
        }).length;

        const routeConnects = routeEdgeLinks.has(`${lt.x},${lt.y}->${tx},${ty}:0`);

        if (!hasTrackInsideLoop && nonLoopNbrCount > 1 && !routeConnects) {
          continue;
        }

        const hasN = !lpTileSet.has(`${tx},${ty - 1}`) && hasTrackAt(tx, ty - 1, tr.mode, 0);
        const hasS = !lpTileSet.has(`${tx},${ty + 1}`) && hasTrackAt(tx, ty + 1, tr.mode, 0);
        const hasW = !lpTileSet.has(`${tx - 1},${ty}`) && hasTrackAt(tx - 1, ty, tr.mode, 0);
        const hasE = !lpTileSet.has(`${tx + 1},${ty}`) && hasTrackAt(tx + 1, ty, tr.mode, 0);
        const terminatesIntoLoop = nonLoopNbrCount <= 1;

        loopTransitions.push({
          lp,
          lt,
          tr,
          dx,
          dy,
          hasN,
          hasS,
          hasW,
          hasE,
          terminatesIntoLoop,
        });

        skipDirOnTrack.set(`${tx},${ty}:${tr.mode}:0`, `${-dx},${-dy}`);
        if (hasTrackInsideLoop) {
          skipTrackKeysForLoop.add(`${lt.x},${lt.y}:${tr.mode}:0`);
        }
        if (terminatesIntoLoop) {
          skipTrackKeysForLoop.add(`${tx},${ty}:${tr.mode}:0`);
        }
      }
    }
  }

  return { loopTransitions, skipTrackKeysForLoop, skipDirOnTrack };
}

export function renderTurnaroundLoops(opts: {
  ctx: CanvasRenderingContext2D;
  gameState: GameState;
  cam: CameraState;
  renderOpts: RenderOptions;
  bounds: RenderBounds;
  loopTransitions: LoopTransitionInfo[];
  getEffectiveTwin: (
    tx: number,
    ty: number,
    mode: string,
    tier: number
  ) => ReturnType<typeof getArterialTwinTile>;
  getMedianTrackOffset: (
    tx: number,
    ty: number,
    mode: string,
    tier: number
  ) => { ox: number; oy: number };
  scHalfGap: number;
}): void {
  const {
    ctx,
    gameState,
    cam,
    renderOpts,
    bounds,
    loopTransitions,
    getEffectiveTwin,
    getMedianTrackOffset,
    scHalfGap,
  } = opts;
  const { minX, maxX, minY, maxY } = bounds;
  const T = TILE_SIZE;
  const half = T * 0.5;

  for (const lp of gameState.loops) {
    const lpTiles = lp.tiles && lp.tiles.length > 0 ? lp.tiles : [{ x: lp.x, y: lp.y }];
    const inViewport = lpTiles.some(
      (t) => t.x >= minX - 2 && t.x <= maxX + 2 && t.y >= minY - 2 && t.y <= maxY + 2
    );
    if (!inViewport) continue;
    const lpTier = lp.tier ?? 0;
    if (
      renderOpts.activeElevationView !== 'all' &&
      String(lpTier) !== renderOpts.activeElevationView
    ) {
      continue;
    }
    const lpState = getItemConstructionState(lp);
    ctx.save();
    if (lpState === 'draft') ctx.globalAlpha = 0.56;

    const is1x2 = lpTiles.length >= 2 || lp.shape === '1x2';
    const xs = lpTiles.map((t) => t.x);
    const ys = lpTiles.map((t) => t.y);
    const bx = Math.min(...xs) * T;
    const by = Math.min(...ys) * T;
    const bw = (Math.max(...xs) - Math.min(...xs) + 1) * T;
    const bh = (Math.max(...ys) - Math.min(...ys) + 1) * T;

    // 7a. Loop pad background (drawn before lead-in rail curves so rails flow smoothly atop the apron!)
    if (is1x2) {
      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = lpState === 'under_construction' ? '#f97316' : '#64748b';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(bx + 2, by + 2, bw - 4, bh - 4, 6);
      ctx.fill();
      ctx.stroke();
      if (lpState === 'under_construction') {
        drawOrangeHatchRect(ctx, bx + 2, by + 2, bw - 4, bh - 4, 6);
      }
    } else if (lpState === 'under_construction') {
      drawOrangeHatchRect(ctx, lp.x * T + 2, lp.y * T + 2, T - 4, T - 4, 4);
    }

    // 7b. Smooth tangential curved track lead-in/out from adjacent road tracks into loop perimeter
    const myTransitions = loopTransitions.filter((t) => t.lp === lp);
    const ox = bx + 6;
    const oy = by + 6;
    const ow = bw - 12;
    const oh = bh - 12;
    const rad = is1x2 ? Math.min(bw, bh) * 0.28 : 7.2;
    const loopCenterX = bx + bw * 0.5;
    const loopCenterY = by + bh * 0.5;
    const isVert1x2 = is1x2 && bh > bw;
    const isHoriz1x2 = is1x2 && bw > bh;

    for (const trInfo of myTransitions) {
      const { tr, dx, dy, hasN, hasS, hasW, hasE } = trInfo;
      const medOff = getMedianTrackOffset(tr.x, tr.y, tr.mode, tr.tier);
      const sx = tr.x * T + half + medOff.ox;
      const sy = tr.y * T + half + medOff.oy;
      const trTwin = getEffectiveTwin(tr.x, tr.y, tr.mode, tr.tier);
      const isSingleDirH = tr.mode === 'streetcar' && trTwin?.axis === 'H';
      const isSingleDirV = tr.mode === 'streetcar' && trTwin?.axis === 'V';
      const isMixed = tr.id === 'track_sc_mixed';
      const curves: {
        x0: number;
        y0: number;
        c1x: number;
        c1y: number;
        c2x: number;
        c2y: number;
        x1: number;
        y1: number;
      }[] = [];

      const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

      if (dx !== 0) {
        // Loop sits West (dx = +1) or East (dx = -1) of street tile (tr.x, tr.y)
        if (isVert1x2) {
          const xOval = dx > 0 ? ox + ow : ox;
          const yMin = oy + rad;
          const yMax = oy + oh - rad;
          if (hasS) {
            const yEdge = tr.y * T + T;
            const yLow = clamp(sy, yMin, yMax);
            const yHigh = clamp(yLow - 11, yMin, yMax);
            if (isSingleDirV) {
              curves.push({
                x0: sx,
                y0: yEdge,
                c1x: sx,
                c1y: sy + 5,
                c2x: xOval,
                c2y: yLow + 7,
                x1: xOval,
                y1: yLow,
              });
            } else {
              curves.push({
                x0: sx - dx * scHalfGap,
                y0: yEdge,
                c1x: sx - dx * scHalfGap,
                c1y: sy + 7,
                c2x: xOval,
                c2y: yLow + 7,
                x1: xOval,
                y1: yLow,
              });
              curves.push({
                x0: sx + dx * scHalfGap,
                y0: yEdge,
                c1x: sx + dx * scHalfGap,
                c1y: sy + 4,
                c2x: xOval,
                c2y: yHigh + 8,
                x1: xOval,
                y1: yHigh,
              });
            }
          }
          if (hasN) {
            const yEdge = tr.y * T;
            const yHigh = clamp(sy, yMin, yMax);
            const yLow = clamp(yHigh + 11, yMin, yMax);
            if (isSingleDirV) {
              curves.push({
                x0: sx,
                y0: yEdge,
                c1x: sx,
                c1y: sy - 5,
                c2x: xOval,
                c2y: yHigh - 7,
                x1: xOval,
                y1: yHigh,
              });
            } else {
              curves.push({
                x0: sx - dx * scHalfGap,
                y0: yEdge,
                c1x: sx - dx * scHalfGap,
                c1y: sy - 7,
                c2x: xOval,
                c2y: yHigh - 7,
                x1: xOval,
                y1: yHigh,
              });
              curves.push({
                x0: sx + dx * scHalfGap,
                y0: yEdge,
                c1x: sx + dx * scHalfGap,
                c1y: sy - 4,
                c2x: xOval,
                c2y: yLow - 8,
                x1: xOval,
                y1: yLow,
              });
            }
          }
          if (!hasN && !hasS) {
            const xEdge = dx > 0 ? tr.x * T + T : tr.x * T;
            const yTop = clamp(sy - 8, yMin, yMax);
            const yBot = clamp(sy + 8, yMin, yMax);
            curves.push({
              x0: xEdge,
              y0: sy - scHalfGap,
              c1x: sx - dx * 2,
              c1y: sy - scHalfGap,
              c2x: xOval,
              c2y: yTop + 6,
              x1: xOval,
              y1: yTop,
            });
            curves.push({
              x0: xEdge,
              y0: sy + scHalfGap,
              c1x: sx - dx * 2,
              c1y: sy + scHalfGap,
              c2x: xOval,
              c2y: yBot - 6,
              x1: xOval,
              y1: yBot,
            });
          }
        } else {
          // 1x1 circle or horizontal 1x2 endcap facing East/West
          const r = isHoriz1x2 ? rad : 7.2;
          const endCx = isHoriz1x2 ? (dx > 0 ? ox + ow - r : ox + r) : loopCenterX;
          if (hasS) {
            const yEdge = tr.y * T + T;
            if (isSingleDirV) {
              curves.push({
                x0: sx,
                y0: yEdge,
                c1x: sx,
                c1y: sy + 4,
                c2x: endCx + dx * r,
                c2y: loopCenterY + r,
                x1: endCx + dx * r,
                y1: loopCenterY,
              });
            } else {
              curves.push({
                x0: sx - dx * scHalfGap,
                y0: yEdge,
                c1x: sx - dx * scHalfGap,
                c1y: sy + 5,
                c2x: endCx + dx * (r * 1.15),
                c2y: loopCenterY + r,
                x1: endCx,
                y1: loopCenterY + r,
              });
              curves.push({
                x0: sx + dx * scHalfGap,
                y0: yEdge,
                c1x: sx + dx * scHalfGap,
                c1y: sy + 4,
                c2x: endCx + dx * r,
                c2y: loopCenterY + r,
                x1: endCx + dx * r,
                y1: loopCenterY,
              });
            }
          }
          if (hasN) {
            const yEdge = tr.y * T;
            if (isSingleDirV) {
              curves.push({
                x0: sx,
                y0: yEdge,
                c1x: sx,
                c1y: sy - 4,
                c2x: endCx + dx * r,
                c2y: loopCenterY - r,
                x1: endCx + dx * r,
                y1: loopCenterY,
              });
            } else {
              curves.push({
                x0: sx - dx * scHalfGap,
                y0: yEdge,
                c1x: sx - dx * scHalfGap,
                c1y: sy - 5,
                c2x: endCx + dx * (r * 1.15),
                c2y: loopCenterY - r,
                x1: endCx,
                y1: loopCenterY - r,
              });
              curves.push({
                x0: sx + dx * scHalfGap,
                y0: yEdge,
                c1x: sx + dx * scHalfGap,
                c1y: sy - 4,
                c2x: endCx + dx * r,
                c2y: loopCenterY - r,
                x1: endCx + dx * r,
                y1: loopCenterY,
              });
            }
          }
          if (!hasN && !hasS) {
            const xEdge = dx > 0 ? tr.x * T + T : tr.x * T;
            curves.push({
              x0: xEdge,
              y0: sy - scHalfGap,
              c1x: sx - dx * 2,
              c1y: sy - scHalfGap,
              c2x: endCx + dx * (r * 1.1),
              c2y: loopCenterY - r,
              x1: endCx,
              y1: loopCenterY - r,
            });
            curves.push({
              x0: xEdge,
              y0: sy + scHalfGap,
              c1x: sx - dx * 2,
              c1y: sy + scHalfGap,
              c2x: endCx + dx * (r * 1.1),
              c2y: loopCenterY + r,
              x1: endCx,
              y1: loopCenterY + r,
            });
          }
        }
      } else if (dy !== 0) {
        // Loop sits North (dy = +1) or South (dy = -1) of street tile (tr.x, tr.y)
        if (isHoriz1x2) {
          const yOval = dy > 0 ? oy + oh : oy;
          const xMin = ox + rad;
          const xMax = ox + ow - rad;
          if (hasE) {
            const xEdge = tr.x * T + T;
            const xLow = clamp(sx, xMin, xMax);
            const xHigh = clamp(xLow - 11, xMin, xMax);
            if (isSingleDirH) {
              curves.push({
                x0: xEdge,
                y0: sy,
                c1x: sx + 5,
                c1y: sy,
                c2x: xLow + 7,
                c2y: yOval,
                x1: xLow,
                y1: yOval,
              });
            } else {
              curves.push({
                x0: xEdge,
                y0: sy - dy * scHalfGap,
                c1x: sx + 7,
                c1y: sy - dy * scHalfGap,
                c2x: xLow + 7,
                c2y: yOval,
                x1: xLow,
                y1: yOval,
              });
              curves.push({
                x0: xEdge,
                y0: sy + dy * scHalfGap,
                c1x: sx + 4,
                c1y: sy + dy * scHalfGap,
                c2x: xHigh + 8,
                c2y: yOval,
                x1: xHigh,
                y1: yOval,
              });
            }
          }
          if (hasW) {
            const xEdge = tr.x * T;
            const xHigh = clamp(sx, xMin, xMax);
            const xLow = clamp(xHigh + 11, xMin, xMax);
            if (isSingleDirH) {
              curves.push({
                x0: xEdge,
                y0: sy,
                c1x: sx - 5,
                c1y: sy,
                c2x: xHigh - 7,
                c2y: yOval,
                x1: xHigh,
                y1: yOval,
              });
            } else {
              curves.push({
                x0: xEdge,
                y0: sy - dy * scHalfGap,
                c1x: sx - 7,
                c1y: sy - dy * scHalfGap,
                c2x: xHigh - 7,
                c2y: yOval,
                x1: xHigh,
                y1: yOval,
              });
              curves.push({
                x0: xEdge,
                y0: sy + dy * scHalfGap,
                c1x: sx - 4,
                c1y: sy + dy * scHalfGap,
                c2x: xLow - 8,
                c2y: yOval,
                x1: xLow,
                y1: yOval,
              });
            }
          }
          if (!hasW && !hasE) {
            const yEdge = dy > 0 ? tr.y * T + T : tr.y * T;
            const xLeft = clamp(sx - 8, xMin, xMax);
            const xRight = clamp(sx + 8, xMin, xMax);
            curves.push({
              x0: sx - scHalfGap,
              y0: yEdge,
              c1x: sx - scHalfGap,
              c1y: sy - dy * 2,
              c2x: xLeft + 6,
              c2y: yOval,
              x1: xLeft,
              y1: yOval,
            });
            curves.push({
              x0: sx + scHalfGap,
              y0: yEdge,
              c1x: sx + scHalfGap,
              c1y: sy - dy * 2,
              c2x: xRight - 6,
              c2y: yOval,
              x1: xRight,
              y1: yOval,
            });
          }
        } else {
          // 1x1 circle or vertical 1x2 endcap facing North/South
          const r = isVert1x2 ? rad : 7.2;
          const endCy = isVert1x2 ? (dy > 0 ? oy + oh - r : oy + r) : loopCenterY;
          if (hasE) {
            const xEdge = tr.x * T + T;
            if (isSingleDirH) {
              curves.push({
                x0: xEdge,
                y0: sy,
                c1x: sx + 4,
                c1y: sy,
                c2x: loopCenterX + r,
                c2y: endCy + dy * (r * 1.15),
                x1: loopCenterX + r,
                y1: endCy,
              });
            } else {
              curves.push({
                x0: xEdge,
                y0: sy - dy * scHalfGap,
                c1x: sx + 5,
                c1y: sy - dy * scHalfGap,
                c2x: loopCenterX + r,
                c2y: endCy + dy * (r * 1.15),
                x1: loopCenterX + r,
                y1: endCy,
              });
              curves.push({
                x0: xEdge,
                y0: sy + dy * scHalfGap,
                c1x: sx + 4,
                c1y: sy + dy * scHalfGap,
                c2x: loopCenterX + r,
                c2y: endCy + dy * r,
                x1: loopCenterX,
                y1: endCy + dy * r,
              });
            }
          }
          if (hasW) {
            const xEdge = tr.x * T;
            if (isSingleDirH) {
              curves.push({
                x0: xEdge,
                y0: sy,
                c1x: sx - 4,
                c1y: sy,
                c2x: loopCenterX - r,
                c2y: endCy + dy * (r * 1.15),
                x1: loopCenterX - r,
                y1: endCy,
              });
            } else {
              curves.push({
                x0: xEdge,
                y0: sy - dy * scHalfGap,
                c1x: sx - 5,
                c1y: sy - dy * scHalfGap,
                c2x: loopCenterX - r,
                c2y: endCy + dy * (r * 1.15),
                x1: loopCenterX - r,
                y1: endCy,
              });
              curves.push({
                x0: xEdge,
                y0: sy + dy * scHalfGap,
                c1x: sx - 4,
                c1y: sy + dy * scHalfGap,
                c2x: loopCenterX - r,
                c2y: endCy + dy * r,
                x1: loopCenterX,
                y1: endCy + dy * r,
              });
            }
          }
          if ((isSingleDirH && ((dy < 0 && hasS) || (dy > 0 && hasN))) || (!hasW && !hasE)) {
            const yEdge = dy > 0 ? tr.y * T + T : tr.y * T;
            const oppYEdge = dy < 0 ? tr.y * T + T : tr.y * T;
            if (isSingleDirH && (hasW || hasE)) {
              const sideSign = hasW ? 1 : -1;
              curves.push({
                x0: sx,
                y0: oppYEdge,
                c1x: sx,
                c1y: sy,
                c2x: loopCenterX + sideSign * r,
                c2y: endCy + dy * (r * 1.1),
                x1: loopCenterX + sideSign * r,
                y1: endCy,
              });
            } else {
              curves.push({
                x0: sx - scHalfGap,
                y0: yEdge,
                c1x: sx - scHalfGap,
                c1y: sy - dy * 2,
                c2x: loopCenterX - r,
                c2y: endCy + dy * (r * 1.1),
                x1: loopCenterX - r,
                y1: endCy,
              });
              curves.push({
                x0: sx + scHalfGap,
                y0: yEdge,
                c1x: sx + scHalfGap,
                c1y: sy - dy * 2,
                c2x: loopCenterX + r,
                c2y: endCy + dy * (r * 1.1),
                x1: loopCenterX + r,
                y1: endCy,
              });
            }
          }
        }
      }

      if (curves.length > 0) {
        const traceLoopCurves = () => {
          ctx.beginPath();
          for (const c of curves) {
            ctx.moveTo(c.x0, c.y0);
            ctx.bezierCurveTo(c.c1x, c.c1y, c.c2x, c.c2y, c.x1, c.y1);
          }
        };
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        if (!isMixed) {
          ctx.strokeStyle = '#64748b';
          ctx.lineWidth = 4.6;
          traceLoopCurves();
          ctx.stroke();
        }
        ctx.strokeStyle = isMixed ? '#334155' : '#475569';
        ctx.lineWidth = isMixed ? 2.6 : 3.4;
        traceLoopCurves();
        ctx.stroke();

        ctx.strokeStyle = isMixed ? '#cbd5e1' : '#e2e8f0';
        ctx.lineWidth = 1.15;
        traceLoopCurves();
        ctx.stroke();
        ctx.restore();
      }
    }

    // 7c. Stadium or Circular Loop Rail Ring
    if (is1x2) {
      const r1x2 = Math.min(bw, bh) * 0.28;
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.roundRect(ox, oy, ow, oh, r1x2);
      ctx.stroke();
    } else {
      const p = tileToWorldCenter(lp.x, lp.y);
      ctx.strokeStyle =
        lpState === 'under_construction'
          ? '#f97316'
          : lpTier === 1
          ? '#fb923c'
          : '#cbd5e1';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 7.2, 0, Math.PI * 2);
      ctx.stroke();
      if (lpTier === 1 && cam.zoom >= 0.7) {
        ctx.fillStyle = '#fed7aa';
        ctx.font = 'bold 7.5px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('+1', p.x, p.y - 9.5);
      }
    }

    ctx.restore();
  }
}
