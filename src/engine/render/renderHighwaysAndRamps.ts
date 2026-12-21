import {
  GRID_H,
  GRID_W,
  GameState,
  TILE_SIZE,
  isConcessionRoadTier,
  isDividedTwoTileRoadTier,
  isSurfaceRoadTier,
} from '../../types/game';
import { idxOf, inBounds } from '../cityGenerator';
import { getOverpassCrossingRoadTier } from '../routing/roadLanesAndStreetcar';
import {
  CameraState,
  MAJOR_HIGHWAY_FOUR_LANE_POP,
  RenderBounds,
  drawHighwayTileMarkings,
} from './renderUtils';

export function renderHighwaysAndRamps(
  ctx: CanvasRenderingContext2D,
  gameState: GameState,
  cam: CameraState,
  bounds: RenderBounds,
  hasHwyPolylines: boolean
): void {
  const { minX, maxX, minY, maxY, isUndergroundView } = bounds;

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

    // Helper: trace a closed polygon wrapping a polyline at ±halfW using synchronized miter offsets
    const computeOffsetVertices = (pts: { x: number; y: number }[], off: number) => {
      const n = pts.length;
      const out: { x: number; y: number }[] = [];
      if (n < 2) return out;
      const norms: { x: number; y: number }[] = [];
      for (let i = 0; i < n - 1; i++) {
        const dx = pts[i + 1].x - pts[i].x;
        const dy = pts[i + 1].y - pts[i].y;
        const len = Math.hypot(dx, dy) || 1;
        norms.push({ x: -dy / len, y: dx / len });
      }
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
        out.push({ x: pts[i].x * T + ox, y: pts[i].y * T + oy });
      }
      return out;
    };

    const traceRibbonPolygon = (pts: { x: number; y: number }[], halfW: number) => {
      const upper = computeOffsetVertices(pts, halfW);
      const lower = computeOffsetVertices(pts, -halfW);
      if (upper.length < 2 || lower.length < 2) return false;
      ctx.beginPath();
      ctx.moveTo(upper[0].x, upper[0].y);
      for (let i = 1; i < upper.length; i++) ctx.lineTo(upper[i].x, upper[i].y);
      for (let i = lower.length - 1; i >= 0; i--) ctx.lineTo(lower[i].x, lower[i].y);
      ctx.closePath();
      return true;
    };

    const hwyHPoly = gameState.highwayPolylines.find((h) => h.axis === 'H')?.points;
    const hwyVPoly = gameState.highwayPolylines.find((h) => h.axis === 'V')?.points;
    const clipHalfW = 1.5 * T + 3.0;

    // Draw unified overpass bridge decks (grade 1 & 2) clipped flush to the 3.0T mitered highway ribbon
    const startOX = Math.max(0, minX - 2);
    const endOX = Math.min(GRID_W - 1, maxX + 2);
    const startOY = Math.max(0, minY - 2);
    const endOY = Math.min(GRID_H - 1, maxY + 2);
    const visitedOverpass = new Set<number>();

    const isSameGradeCrossing = (tx: number, ty: number, grade: 1 | 2): boolean => {
      if (!inBounds(tx, ty)) return false;
      const ti = idxOf(tx, ty);
      return gameState.roadTierArr[ti] === 5 && gameState.roadGradeArr[ti] === grade;
    };

    for (let y = startOY; y <= endOY; y++) {
      for (let x = startOX; x <= endOX; x++) {
        const i = idxOf(x, y);
        if (visitedOverpass.has(i)) continue;
        if (gameState.roadTierArr[i] !== 5) continue;
        const grade = gameState.roadGradeArr[i];
        if (grade !== 1 && grade !== 2) continue;

        const surfAboveH = grade === 1;
        const crossTier = getOverpassCrossingRoadTier(gameState, x, y);
        const isDivCross = isDividedTwoTileRoadTier(crossTier);

        // Determine unified deck width (1 or 2 tiles) across divided carriageways
        let wStart = surfAboveH ? y : x;
        let wEnd = wStart;
        if (isDivCross) {
          if (surfAboveH) {
            if (
              wStart > 0 &&
              isSameGradeCrossing(x, wStart - 1, 1) &&
              isDividedTwoTileRoadTier(getOverpassCrossingRoadTier(gameState, x, wStart - 1))
            ) {
              wStart--;
            }
            if (
              wEnd + 1 < GRID_H &&
              isSameGradeCrossing(x, wEnd + 1, 1) &&
              isDividedTwoTileRoadTier(getOverpassCrossingRoadTier(gameState, x, wEnd + 1)) &&
              wEnd - wStart < 1
            ) {
              wEnd++;
            }
          } else {
            if (
              wStart > 0 &&
              isSameGradeCrossing(wStart - 1, y, 2) &&
              isDividedTwoTileRoadTier(getOverpassCrossingRoadTier(gameState, wStart - 1, y))
            ) {
              wStart--;
            }
            if (
              wEnd + 1 < GRID_W &&
              isSameGradeCrossing(wEnd + 1, y, 2) &&
              isDividedTwoTileRoadTier(getOverpassCrossingRoadTier(gameState, wEnd + 1, y)) &&
              wEnd - wStart < 1
            ) {
              wEnd++;
            }
          }
        }

        // Collect all crossing tiles along the span (handles wide 45° segments cleanly)
        let spanMin = surfAboveH ? x : y;
        let spanMax = spanMin;
        for (let w = wStart; w <= wEnd; w++) {
          let p = surfAboveH ? x : y;
          while (p > 0 && isSameGradeCrossing(surfAboveH ? p - 1 : w, surfAboveH ? w : p - 1, grade)) {
            p--;
          }
          if (p < spanMin) spanMin = p;
          p = surfAboveH ? x : y;
          while (
            p + 1 < (surfAboveH ? GRID_W : GRID_H) &&
            isSameGradeCrossing(surfAboveH ? p + 1 : w, surfAboveH ? w : p + 1, grade)
          ) {
            p++;
          }
          if (p > spanMax) spanMax = p;
        }
        for (let w = wStart; w <= wEnd; w++) {
          for (let p = spanMin; p <= spanMax; p++) {
            visitedOverpass.add(idxOf(surfAboveH ? p : w, surfAboveH ? w : p));
          }
        }

        const ribbonPts = surfAboveH ? hwyVPoly : hwyHPoly;
        const deckPad = isDivCross ? 0 : 4;
        const spanPad = 2.2 * T;
        const unifiedDiv = isDivCross && wEnd > wStart;

        ctx.save();
        if (ribbonPts && traceRibbonPolygon(ribbonPts, clipHalfW)) {
          ctx.clip();
        }

        ctx.fillStyle = '#334155';
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 1.8;

        if (surfAboveH) {
          const deckX0 = spanMin * T - spanPad;
          const deckX1 = (spanMax + 1) * T + spanPad;
          const deckY0 = wStart * T + deckPad;
          const deckY1 = (wEnd + 1) * T - deckPad;
          ctx.fillRect(deckX0, deckY0, deckX1 - deckX0, deckY1 - deckY0);
          ctx.beginPath();
          ctx.moveTo(deckX0, deckY0);
          ctx.lineTo(deckX1, deckY0);
          ctx.moveTo(deckX0, deckY1);
          ctx.lineTo(deckX1, deckY1);
          ctx.stroke();

          if (unifiedDiv && cam.zoom >= 0.45) {
            const medY = (wStart + 1) * T;
            ctx.strokeStyle = isConcessionRoadTier(crossTier) ? '#f59e0b' : '#eab308';
            ctx.lineWidth = crossTier === 8 ? 1.8 : 1.5;
            ctx.beginPath();
            ctx.moveTo(deckX0, medY);
            ctx.lineTo(deckX1, medY);
            ctx.stroke();
            if (cam.zoom >= 0.72 && crossTier !== 7) {
              ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
              ctx.lineWidth = 1;
              ctx.setLineDash([4, 5]);
              const laneOffs =
                crossTier === 8
                  ? [0.625 * T, 1.375 * T]
                  : crossTier === 4
                  ? [0.34 * T, 0.68 * T, 1.32 * T, 1.66 * T]
                  : [0.5 * T, 1.5 * T];
              for (const off of laneOffs) {
                ctx.beginPath();
                ctx.moveTo(deckX0, wStart * T + off);
                ctx.lineTo(deckX1, wStart * T + off);
                ctx.stroke();
              }
              ctx.setLineDash([]);
            }
          } else if (isDivCross && cam.zoom >= 0.72 && crossTier !== 7) {
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
            ctx.lineWidth = 1;
            ctx.setLineDash([4, 5]);
            const laneOffs = crossTier === 4 ? [0.34 * T, 0.68 * T] : [0.5 * T];
            for (const off of laneOffs) {
              ctx.beginPath();
              ctx.moveTo(deckX0, wStart * T + off);
              ctx.lineTo(deckX1, wStart * T + off);
              ctx.stroke();
            }
            ctx.setLineDash([]);
          } else if (crossTier === 2 && cam.zoom >= 0.8) {
            ctx.strokeStyle = 'rgba(234, 179, 8, 0.65)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(deckX0, wStart * T + T / 2);
            ctx.lineTo(deckX1, wStart * T + T / 2);
            ctx.stroke();
          }
        } else {
          const deckY0 = spanMin * T - spanPad;
          const deckY1 = (spanMax + 1) * T + spanPad;
          const deckX0 = wStart * T + deckPad;
          const deckX1 = (wEnd + 1) * T - deckPad;
          ctx.fillRect(deckX0, deckY0, deckX1 - deckX0, deckY1 - deckY0);
          ctx.beginPath();
          ctx.moveTo(deckX0, deckY0);
          ctx.lineTo(deckX0, deckY1);
          ctx.moveTo(deckX1, deckY0);
          ctx.lineTo(deckX1, deckY1);
          ctx.stroke();

          if (unifiedDiv && cam.zoom >= 0.45) {
            const medX = (wStart + 1) * T;
            ctx.strokeStyle = isConcessionRoadTier(crossTier) ? '#f59e0b' : '#eab308';
            ctx.lineWidth = crossTier === 8 ? 1.8 : 1.5;
            ctx.beginPath();
            ctx.moveTo(medX, deckY0);
            ctx.lineTo(medX, deckY1);
            ctx.stroke();
            if (cam.zoom >= 0.72 && crossTier !== 7) {
              ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
              ctx.lineWidth = 1;
              ctx.setLineDash([4, 5]);
              const laneOffs =
                crossTier === 8
                  ? [0.625 * T, 1.375 * T]
                  : crossTier === 4
                  ? [0.34 * T, 0.68 * T, 1.32 * T, 1.66 * T]
                  : [0.5 * T, 1.5 * T];
              for (const off of laneOffs) {
                ctx.beginPath();
                ctx.moveTo(wStart * T + off, deckY0);
                ctx.lineTo(wStart * T + off, deckY1);
                ctx.stroke();
              }
              ctx.setLineDash([]);
            }
          } else if (isDivCross && cam.zoom >= 0.72 && crossTier !== 7) {
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
            ctx.lineWidth = 1;
            ctx.setLineDash([4, 5]);
            const laneOffs = crossTier === 4 ? [0.34 * T, 0.68 * T] : [0.5 * T];
            for (const off of laneOffs) {
              ctx.beginPath();
              ctx.moveTo(wStart * T + off, deckY0);
              ctx.lineTo(wStart * T + off, deckY1);
              ctx.stroke();
            }
            ctx.setLineDash([]);
          } else if (crossTier === 2 && cam.zoom >= 0.8) {
            ctx.strokeStyle = 'rgba(234, 179, 8, 0.65)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(wStart * T + T / 2, deckY0);
            ctx.lineTo(wStart * T + T / 2, deckY1);
            ctx.stroke();
          }
        }

        ctx.restore();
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
}
