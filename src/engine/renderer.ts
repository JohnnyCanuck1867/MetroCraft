import { GRID_H, GRID_W, GameState, TILE_SIZE } from '../types/game';
import { renderRedevelopmentOverlay } from './redevelopment';
import { renderRoutesAndFleet } from './render/renderRoutesAndFleet';
import { renderSystemMapCanvas } from './render/renderSystemMap';
import { renderTransitInfra } from './render/renderTransitInfra';
import {
  CameraState,
  RenderBounds,
  RenderOptions,
  tileToWorldCenter,
} from './render/renderUtils';
import { renderLondonRingPreview } from './render/renderLondonRingPreview';
import { renderZurichZonePreview } from './render/renderZurichZonePreview';
import { renderProtoRouteOverlay } from './render/renderProtoRouteOverlay';
import { renderNeighbourhoods } from './render/renderNeighbourhoods';
import { renderWorldBase } from './render/renderWorldBase';

export type { CameraState, RenderOptions };
export { tileToWorldCenter, renderSystemMapCanvas };

export function renderMapCanvas(
  canvas: HTMLCanvasElement,
  gameState: GameState | null,
  cam: CameraState,
  opts: RenderOptions
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const dpr = Math.max(1, Math.min(2, Number(canvas.dataset.dpr) || 1));
  const w = canvas.width / dpr;
  const h = canvas.height / dpr;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#08101e';
  ctx.fillRect(0, 0, w, h);

  if (!gameState) return;

  const halfW = w / 2 / cam.zoom;
  const halfH = h / 2 / cam.zoom;
  const bounds: RenderBounds = {
    minX: Math.max(0, Math.floor((cam.x - halfW) / TILE_SIZE) - 2),
    maxX: Math.min(GRID_W - 1, Math.ceil((cam.x + halfW) / TILE_SIZE) + 2),
    minY: Math.max(0, Math.floor((cam.y - halfH) / TILE_SIZE) - 2),
    maxY: Math.min(GRID_H - 1, Math.ceil((cam.y + halfH) / TILE_SIZE) + 2),
    isUndergroundView:
      opts.activeElevationView === '-1' ||
      opts.activeElevationView === '-2' ||
      opts.activeElevationView === '-3',
    isElevatedView: opts.activeElevationView === '1',
  };

  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.scale(cam.zoom, cam.zoom);
  ctx.translate(-cam.x, -cam.y);

  renderWorldBase(ctx, gameState, cam, opts, bounds);
  renderNeighbourhoods(ctx, gameState, cam, opts, bounds);
  renderTransitInfra(ctx, gameState, cam, opts, bounds);
  renderRedevelopmentOverlay(ctx, gameState, cam.zoom);
  renderRoutesAndFleet(ctx, gameState, cam, opts, bounds);
  renderLondonRingPreview(ctx, opts.londonRingPreview, cam.zoom);
  renderZurichZonePreview(ctx, gameState, opts.zurichZonePreview, cam.zoom);
  renderProtoRouteOverlay(ctx, opts.protoRoutePreview, cam.zoom, Boolean(opts.protoRoutePinned));

  ctx.restore();
}
