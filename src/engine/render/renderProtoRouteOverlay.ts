import { TILE_SIZE } from '../../types/game';
import { ProtoRouteSuggestion } from '../routeRecommender';
import { tileToWorldCenter, traceSmoothPolyline } from './renderUtils';

/**
 * Renders a single advisory Proto Route corridor as a crisp cased dashed line
 * (including station/loop entry legs) with clean terminal rings and zero stop dots.
 */
export function renderProtoRouteOverlay(
  ctx: CanvasRenderingContext2D,
  proto: ProtoRouteSuggestion | null | undefined,
  zoom: number,
  pinned = false
): void {
  if (!proto || proto.path.length < 2) return;

  const invZ = 1 / Math.max(0.08, zoom);
  const worldPts = proto.path.map((pt) => tileToWorldCenter(pt.x, pt.y));

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (pinned) ctx.globalAlpha = 0.78;

  // White/ivory casing keeps the dashed advisory line crisp over coloured zoned tiles
  ctx.setLineDash([12 * invZ, 8 * invZ]);
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.92)';
  ctx.lineWidth = (pinned ? 6.2 : 7.4) * invZ;
  traceSmoothPolyline(ctx, worldPts, TILE_SIZE * 0.45);
  ctx.stroke();

  // Mode-coloured dashed corridor line
  ctx.strokeStyle = proto.color || '#38bdf8';
  ctx.lineWidth = (pinned ? 3.4 : 4.2) * invZ;
  traceSmoothPolyline(ctx, worldPts, TILE_SIZE * 0.45);
  ctx.stroke();
  ctx.setLineDash([]);

  // Clean terminal rings (no stop dots along the route)
  const endpoints = [worldPts[0], worldPts[worldPts.length - 1]];
  for (let i = 0; i < endpoints.length; i++) {
    const ep = endpoints[i];
    const r = (pinned ? 6.2 : 7.4) * invZ;
    ctx.beginPath();
    ctx.arc(ep.x, ep.y, r, 0, Math.PI * 2);
    ctx.fillStyle = '#0f172a';
    ctx.fill();
    ctx.lineWidth = 2.4 * invZ;
    ctx.strokeStyle = '#f8fafc';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(ep.x, ep.y, r * 0.56, 0, Math.PI * 2);
    ctx.fillStyle = proto.color || '#38bdf8';
    ctx.fill();
  }

  // Subtle midpoint tag when zoomed reasonably close
  if (zoom >= 0.35) {
    const mid = worldPts[Math.floor(worldPts.length / 2)];
    const tag = `${proto.title}${pinned ? ' · Pinned' : ''}`;
    ctx.font = `bold ${Math.round(11 * invZ)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const tw = ctx.measureText(tag).width;
    const padX = 7 * invZ;
    const boxH = 18 * invZ;
    const by = mid.y - 16 * invZ;

    ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
    ctx.strokeStyle = proto.color || '#38bdf8';
    ctx.lineWidth = 1.6 * invZ;
    ctx.beginPath();
    ctx.roundRect(mid.x - tw / 2 - padX, by - boxH / 2, tw + padX * 2, boxH, 5 * invZ);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    ctx.fillText(tag, mid.x, by + 0.5 * invZ);
  }

  ctx.restore();
}
