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
import {
  getEffectiveSurfaceRoadTierAt,
  getOverpassCrossingRoadTier,
} from '../routing/roadLanesAndStreetcar';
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
}
