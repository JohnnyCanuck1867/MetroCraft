import { GRID_H, GRID_W, GameState, TILE_SIZE } from '../../types/game';
import { idxOf } from '../cityGenerator';
import { getRegionalCrossingTypeAt } from '../city/roadAndCrossingHelpers';
import { getRegionalWorldCenterline, traceQuadraticSmoothPolyline } from '../regionalCurve';
import { CameraState, RenderBounds, RenderOptions } from './renderUtils';

export function renderRegionalRailUnderRoads(
  ctx: CanvasRenderingContext2D,
  gameState: GameState,
  opts: RenderOptions,
  bounds: RenderBounds
): void {
  const { isUndergroundView, isElevatedView } = bounds;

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
}

export function renderRegionalRail(
  ctx: CanvasRenderingContext2D,
  gameState: GameState,
  cam: CameraState,
  opts: RenderOptions,
  bounds: RenderBounds
): void {
  if (opts.activeElevationView !== 'all' && opts.activeElevationView !== '0') {
    return;
  }

  const { minX, maxX, minY, maxY } = bounds;
  const lines = gameState.regionalLines?.length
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
  const regWorldPaths = lines
    .filter((line) => line.path && line.path.length >= 2)
    .map((line) => getRegionalWorldCenterline(line.path, line.stations));
  if (regWorldPaths.length === 0) return;

  const regRailColor =
    gameState.settings?.defaultRouteColors?.regionalRail || '#a855f7';

  // Collect post-road crossing overlays (surface roads & road_overpass already rendered consistently in renderWorldBase)
  const railOverpassTiles: Array<{ x: number; y: number }> = [];
  const atGradeTiles: Array<{ x: number; y: number; axis: string }> = [];

  for (let y = Math.max(0, minY); y <= Math.min(GRID_H - 1, maxY); y++) {
    for (let x = Math.max(0, minX); x <= Math.min(GRID_W - 1, maxX); x++) {
      const cType = getRegionalCrossingTypeAt(gameState, x, y);
      if (!cType || cType === 'road_overpass') continue;
      const ti = idxOf(x, y);
      if (gameState.roadTierArr[ti] <= 0) continue;
      if (cType === 'rail_overpass') {
        railOverpassTiles.push({ x, y });
      } else {
        atGradeTiles.push({ x, y, axis: gameState.roadAxisArr[ti] });
      }
    }
  }

  // 4y. At-grade level crossing tracks layered cleanly atop intact road tiles
  if (atGradeTiles.length > 0) {
    ctx.save();
    ctx.beginPath();
    for (const ag of atGradeTiles) {
      ctx.rect(ag.x * TILE_SIZE - 1, ag.y * TILE_SIZE - 1, TILE_SIZE + 2, TILE_SIZE + 2);
    }
    ctx.clip();
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'round';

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

  // 4z. Elevated rail overpass concrete viaduct decks & tracks layered atop intact surface roads
  if (railOverpassTiles.length > 0) {
    ctx.save();
    ctx.beginPath();
    for (const rop of railOverpassTiles) {
      ctx.rect(rop.x * TILE_SIZE - 3, rop.y * TILE_SIZE - 3, TILE_SIZE + 6, TILE_SIZE + 6);
    }
    ctx.clip();
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'round';

    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 9.2;
    for (const worldPts of regWorldPaths) {
      traceQuadraticSmoothPolyline(ctx, worldPts, TILE_SIZE * 5.5);
      ctx.stroke();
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

  if (atGradeTiles.length > 0 && cam.zoom >= 0.68) {
    ctx.save();
    for (const ag of atGradeTiles) {
      const px = ag.x * TILE_SIZE;
      const py = ag.y * TILE_SIZE;
      const drawBeacon = (bx: number, by: number) => {
        ctx.fillStyle = '#dc2626';
        ctx.beginPath();
        ctx.arc(bx, by, 1.9, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(bx, by, 0.75, 0, Math.PI * 2);
        ctx.fill();
      };
      const nAg = ag.y > 0 && getRegionalCrossingTypeAt(gameState, ag.x, ag.y - 1) === 'at_grade';
      const sAg = ag.y + 1 < GRID_H && getRegionalCrossingTypeAt(gameState, ag.x, ag.y + 1) === 'at_grade';
      const wAg = ag.x > 0 && getRegionalCrossingTypeAt(gameState, ag.x - 1, ag.y) === 'at_grade';
      const eAg = ag.x + 1 < GRID_W && getRegionalCrossingTypeAt(gameState, ag.x + 1, ag.y) === 'at_grade';
      if (ag.axis === 'H') {
        if (!nAg) drawBeacon(px + 2.6, py + 2.4);
        if (!sAg) drawBeacon(px + TILE_SIZE - 2.6, py + TILE_SIZE - 2.4);
      } else {
        if (!wAg) drawBeacon(px + 2.4, py + TILE_SIZE - 2.6);
        if (!eAg) drawBeacon(px + TILE_SIZE - 2.4, py + 2.6);
      }
    }
    ctx.restore();
  }
}
