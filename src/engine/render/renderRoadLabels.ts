// Extracted verbatim from renderWorldBase.ts lines 618–881
import { GRID_H, GRID_W, GameState, TILE_SIZE, isDividedTwoTileRoadTier } from '../../types/game';
import { idxOf } from '../cityGenerator';
import {
  CameraState,
  RenderBounds,
  RenderOptions,
  isSurfaceIntersectionBox,
} from './renderUtils';

export function renderRoadLabels(
  ctx: CanvasRenderingContext2D,
  gameState: GameState,
  cam: CameraState,
  opts: RenderOptions,
  bounds: RenderBounds
): void {
  const { minX, maxX, minY, maxY, isUndergroundView } = bounds;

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
      if ((rTier >= 3 && rTier <= 5) || rTier === 7 || rTier === 8) return cam.zoom >= 0.78;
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
          } else if (isDividedTwoTileRoadTier(rTier)) {
            const southArt =
              y + 1 < GRID_H &&
              isDividedTwoTileRoadTier(gameState.roadTierArr[idxOf(x, y + 1)]) &&
              !isSurfaceIntersectionBox(gameState, x, y + 1);
            const northArt =
              y > 0 && isDividedTwoTileRoadTier(gameState.roadTierArr[idxOf(x, y - 1)]);
            const lbl = gameState.hStreetNames?.[y] || '';
            if (southArt && !northArt && lbl) {
              matched = { label: lbl, tierGroup: rTier, medianCoord: (y + 1) * TILE_SIZE };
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
          } else if (isDividedTwoTileRoadTier(rTier)) {
            const eastArt =
              x + 1 < GRID_W &&
              isDividedTwoTileRoadTier(gameState.roadTierArr[idxOf(x + 1, y)]) &&
              !isSurfaceIntersectionBox(gameState, x + 1, y);
            const westArt =
              x > 0 && isDividedTwoTileRoadTier(gameState.roadTierArr[idxOf(x - 1, y)]);
            const lbl = gameState.vStreetNames?.[x] || '';
            if (eastArt && !westArt && lbl) {
              matched = { label: lbl, tierGroup: rTier, medianCoord: (x + 1) * TILE_SIZE };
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
}
