import { ProjectConstructionState } from '../../types/game';

let cachedOrangeHatchPattern: CanvasPattern | null = null;

export function getConstructionHatchPattern(
  ctx: CanvasRenderingContext2D
): CanvasPattern | null {
  if (cachedOrangeHatchPattern) return cachedOrangeHatchPattern;
  if (typeof document === 'undefined') return null;
  const tile = document.createElement('canvas');
  tile.width = 10;
  tile.height = 10;
  const tctx = tile.getContext('2d');
  if (!tctx) return null;
  tctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
  tctx.fillRect(0, 0, 10, 10);
  tctx.strokeStyle = '#f97316';
  tctx.lineWidth = 4.2;
  tctx.beginPath();
  tctx.moveTo(-5, 10);
  tctx.lineTo(10, -5);
  tctx.moveTo(0, 15);
  tctx.lineTo(15, 0);
  tctx.stroke();
  cachedOrangeHatchPattern = ctx.createPattern(tile, 'repeat');
  return cachedOrangeHatchPattern;
}

export function getItemConstructionState(item: {
  isBlueprint?: boolean;
  constructionState?: ProjectConstructionState;
}): ProjectConstructionState {
  if (item.constructionState) return item.constructionState;
  return item.isBlueprint ? 'draft' : 'complete';
}

export function drawOrangeHatchRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius = 0
): void {
  const pat = getConstructionHatchPattern(ctx);
  ctx.save();
  ctx.beginPath();
  if (radius > 0) ctx.roundRect(x, y, w, h, radius);
  else ctx.rect(x, y, w, h);
  if (pat) {
    ctx.fillStyle = pat;
    ctx.fill();
  }
  ctx.strokeStyle = '#fb923c';
  ctx.lineWidth = 1.8;
  ctx.stroke();
  ctx.restore();
}
