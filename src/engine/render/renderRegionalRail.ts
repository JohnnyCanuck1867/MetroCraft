import { GRID_H, GRID_W, GameState, TILE_SIZE, isConcessionRoadTier, isDividedTwoTileRoadTier } from '../../types/game';
import { idxOf } from '../cityGenerator';
import { getRegionalCrossingTypeAt } from '../city/genHelpers';
import { getRegionalWorldCenterline, traceQuadraticSmoothPolyline } from '../regionalCurve';
import {
  CameraState,
  RenderBounds,
  RenderOptions,
  drawHighwayTileMarkings,
  isSurfaceIntersectionBox,
} from './renderUtils';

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

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, GRID_W * TILE_SIZE, GRID_H * TILE_SIZE);
  ctx.clip();
  const regRailColor =
    gameState.settings?.defaultRouteColors?.regionalRail || '#a855f7';
  for (const line of lines) {
    if (!line.path || line.path.length < 2) continue;
    const worldPts = getRegionalWorldCenterline(line.path, line.stations);

    ctx.save();
    ctx.strokeStyle = '#57534e';
    ctx.lineWidth = 6.5;
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'round';
    traceQuadraticSmoothPolyline(ctx, worldPts, TILE_SIZE * 5.5);
    ctx.stroke();

    ctx.strokeStyle = regRailColor;
    ctx.lineWidth = 3.2;
    ctx.setLineDash([7, 4]);
    traceQuadraticSmoothPolyline(ctx, worldPts, TILE_SIZE * 5.5);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();

  // 4z. Render Regional Rail Crossing Classifications (Road Overpass / Rail Overpass / At-Grade Beacons)
  const roadOverpassTiles: Array<{ x: number; y: number; rTier: number; axis: string }> = [];
  const railOverpassTiles: Array<{ x: number; y: number }> = [];
  const atGradeTiles: Array<{ x: number; y: number; rTier: number; axis: string }> = [];

  for (let y = Math.max(0, minY); y <= Math.min(GRID_H - 1, maxY); y++) {
    for (let x = Math.max(0, minX); x <= Math.min(GRID_W - 1, maxX); x++) {
      const cType = getRegionalCrossingTypeAt(gameState, x, y);
      if (!cType) continue;
      const rTier = gameState.roadTierArr[idxOf(x, y)];
      if (rTier <= 0) continue;
      const axis = gameState.roadAxisArr[idxOf(x, y)];
      if (cType === 'road_overpass') roadOverpassTiles.push({ x, y, rTier, axis });
      else if (cType === 'rail_overpass') railOverpassTiles.push({ x, y });
      else atGradeTiles.push({ x, y, rTier, axis });
    }
  }

  if (roadOverpassTiles.length > 0) {
    const scRowSet = new Set<string>();
    for (const tr of gameState.tracks) {
      if (tr.tier === 0 && tr.id === 'track_sc_row') {
        scRowSet.add(`${tr.x},${tr.y}`);
      }
    }

    ctx.save();
    for (const ro of roadOverpassTiles) {
      const px = ro.x * TILE_SIZE;
      const py = ro.y * TILE_SIZE;
      ctx.fillStyle = ro.rTier === 5 ? '#0f172a' : ro.rTier === 6 ? '#243a2e' : isConcessionRoadTier(ro.rTier) ? '#182232' : '#1e293b';
      ctx.fillRect(px, py, TILE_SIZE + 0.5, TILE_SIZE + 0.5);

      const nRoad = ro.y > 0 && gameState.roadTierArr[idxOf(ro.x, ro.y - 1)] > 0;
      const sRoad = ro.y + 1 < GRID_H && gameState.roadTierArr[idxOf(ro.x, ro.y + 1)] > 0;
      const wRoad = ro.x > 0 && gameState.roadTierArr[idxOf(ro.x - 1, ro.y)] > 0;
      const eRoad = ro.x + 1 < GRID_W && gameState.roadTierArr[idxOf(ro.x + 1, ro.y)] > 0;

      // Concrete bridge parapets along exposed outer deck edges over the rail trench
      ctx.fillStyle = '#94a3b8';
      if (ro.axis === 'H' || (!nRoad && !sRoad)) {
        if (!nRoad) ctx.fillRect(px, py, TILE_SIZE + 0.5, 2.2);
        if (!sRoad) ctx.fillRect(px, py + TILE_SIZE - 2.2, TILE_SIZE + 0.5, 2.2);
      }
      if (ro.axis === 'V' || (!wRoad && !eRoad)) {
        if (!wRoad) ctx.fillRect(px, py, 2.2, TILE_SIZE + 0.5);
        if (!eRoad) ctx.fillRect(px + TILE_SIZE - 2.2, py, 2.2, TILE_SIZE + 0.5);
      }

      const inIntersection = isSurfaceIntersectionBox(gameState, ro.x, ro.y);

      // Preserve highway/arterial yellow median and lane markings across the overpass deck
      if (ro.rTier === 5) {
        drawHighwayTileMarkings(ctx, gameState, ro.x, ro.y, px, py, ro.axis, cam.zoom);
      } else if (isDividedTwoTileRoadTier(ro.rTier) && !inIntersection) {
        const southArt =
          ro.y + 1 < GRID_H &&
          isDividedTwoTileRoadTier(gameState.roadTierArr[idxOf(ro.x, ro.y + 1)]) &&
          !isSurfaceIntersectionBox(gameState, ro.x, ro.y + 1);
        const northArt =
          ro.y > 0 && isDividedTwoTileRoadTier(gameState.roadTierArr[idxOf(ro.x, ro.y - 1)]);
        const eastArt =
          ro.x + 1 < GRID_W &&
          isDividedTwoTileRoadTier(gameState.roadTierArr[idxOf(ro.x + 1, ro.y)]) &&
          !isSurfaceIntersectionBox(gameState, ro.x + 1, ro.y);
        const westArt =
          ro.x > 0 && isDividedTwoTileRoadTier(gameState.roadTierArr[idxOf(ro.x - 1, ro.y)]);

        const isNorthboundLane = westArt && !eastArt;
        const isSouthboundLane = eastArt && !westArt;
        const isWestboundLane = southArt && !northArt;
        const isEastboundLane = northArt && !southArt;
        const hasDedicatedRow = scRowSet.has(`${ro.x},${ro.y}`);

        if (hasDedicatedRow) {
          const rowW =
            ro.rTier === 4
              ? TILE_SIZE * 0.32
              : isConcessionRoadTier(ro.rTier)
              ? TILE_SIZE * 0.34
              : TILE_SIZE * 0.5;
          ctx.fillStyle = 'rgba(71, 85, 105, 0.92)';
          ctx.strokeStyle = 'rgba(226, 232, 240, 0.85)';
          ctx.lineWidth = 1.1;
          if (ro.axis === 'H' && isWestboundLane) {
            ctx.fillRect(px, py + TILE_SIZE - rowW, TILE_SIZE + 0.5, rowW);
            ctx.beginPath();
            ctx.moveTo(px, py + TILE_SIZE - rowW);
            ctx.lineTo(px + TILE_SIZE, py + TILE_SIZE - rowW);
            ctx.stroke();
          } else if (ro.axis === 'H' && isEastboundLane) {
            ctx.fillRect(px, py, TILE_SIZE + 0.5, rowW);
            ctx.beginPath();
            ctx.moveTo(px, py + rowW);
            ctx.lineTo(px + TILE_SIZE, py + rowW);
            ctx.stroke();
          } else if (ro.axis === 'V' && isSouthboundLane) {
            ctx.fillRect(px + TILE_SIZE - rowW, py, rowW, TILE_SIZE + 0.5);
            ctx.beginPath();
            ctx.moveTo(px + TILE_SIZE - rowW, py);
            ctx.lineTo(px + TILE_SIZE - rowW, py + TILE_SIZE);
            ctx.stroke();
          } else if (ro.axis === 'V' && isNorthboundLane) {
            ctx.fillRect(px, py, rowW, TILE_SIZE + 0.5);
            ctx.beginPath();
            ctx.moveTo(px + rowW, py);
            ctx.lineTo(px + rowW, py + TILE_SIZE);
            ctx.stroke();
          }
        }

        if (isConcessionRoadTier(ro.rTier)) {
          const shoulderW = TILE_SIZE * 0.25;
          ctx.fillStyle = '#5c5346';
          ctx.strokeStyle = 'rgba(226, 232, 240, 0.52)';
          ctx.lineWidth = 0.9;
          if (ro.axis === 'H' && isWestboundLane) {
            ctx.fillRect(px, py, TILE_SIZE + 0.5, shoulderW);
            ctx.beginPath();
            ctx.moveTo(px, py + shoulderW);
            ctx.lineTo(px + TILE_SIZE, py + shoulderW);
            ctx.stroke();
          } else if (ro.axis === 'H' && isEastboundLane) {
            ctx.fillRect(px, py + TILE_SIZE - shoulderW, TILE_SIZE + 0.5, shoulderW);
            ctx.beginPath();
            ctx.moveTo(px, py + TILE_SIZE - shoulderW);
            ctx.lineTo(px + TILE_SIZE, py + TILE_SIZE - shoulderW);
            ctx.stroke();
          } else if (ro.axis === 'V' && isSouthboundLane) {
            ctx.fillRect(px, py, shoulderW, TILE_SIZE + 0.5);
            ctx.beginPath();
            ctx.moveTo(px + shoulderW, py);
            ctx.lineTo(px + shoulderW, py + TILE_SIZE);
            ctx.stroke();
          } else if (ro.axis === 'V' && isNorthboundLane) {
            ctx.fillRect(px + TILE_SIZE - shoulderW, py, shoulderW, TILE_SIZE + 0.5);
            ctx.beginPath();
            ctx.moveTo(px + TILE_SIZE - shoulderW, py);
            ctx.lineTo(px + TILE_SIZE - shoulderW, py + TILE_SIZE);
            ctx.stroke();
          }
        }

        ctx.strokeStyle = isConcessionRoadTier(ro.rTier) ? '#f59e0b' : '#eab308';
        ctx.lineWidth = ro.rTier === 8 ? 1.8 : 1.5;
        if (ro.axis === 'H' && southArt && !northArt) {
          ctx.beginPath();
          ctx.moveTo(px, py + TILE_SIZE);
          ctx.lineTo(px + TILE_SIZE, py + TILE_SIZE);
          ctx.stroke();
        }
        if (ro.axis === 'V' && eastArt && !westArt) {
          ctx.beginPath();
          ctx.moveTo(px + TILE_SIZE, py);
          ctx.lineTo(px + TILE_SIZE, py + TILE_SIZE);
          ctx.stroke();
        }

        if (cam.zoom >= 0.72) {
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
          ctx.lineWidth = 1;
          ctx.setLineDash([4, 5]);
          const isWide = ro.rTier === 4;
          const offsets =
            ro.rTier === 7
              ? []
              : ro.rTier === 8
              ? hasDedicatedRow
                ? []
                : [isWestboundLane || isSouthboundLane ? TILE_SIZE * 0.625 : TILE_SIZE * 0.375]
              : hasDedicatedRow
              ? isWide
                ? isWestboundLane || isSouthboundLane
                  ? [TILE_SIZE * 0.34]
                  : [TILE_SIZE * 0.68]
                : []
              : isWide
              ? [TILE_SIZE * 0.34, TILE_SIZE * 0.68]
              : [TILE_SIZE * 0.5];
          for (const off of offsets) {
            ctx.beginPath();
            if (ro.axis === 'H') {
              ctx.moveTo(px, py + off);
              ctx.lineTo(px + TILE_SIZE, py + off);
            } else if (ro.axis === 'V') {
              ctx.moveTo(px + off, py);
              ctx.lineTo(px + off, py + TILE_SIZE);
            }
            ctx.stroke();
          }
          ctx.setLineDash([]);
        }

        if (cam.zoom >= 0.78) {
          const adjNInt = ro.y > 0 && isSurfaceIntersectionBox(gameState, ro.x, ro.y - 1);
          const adjSInt =
            ro.y + 1 < GRID_H && isSurfaceIntersectionBox(gameState, ro.x, ro.y + 1);
          const adjWInt = ro.x > 0 && isSurfaceIntersectionBox(gameState, ro.x - 1, ro.y);
          const adjEInt =
            ro.x + 1 < GRID_W && isSurfaceIntersectionBox(gameState, ro.x + 1, ro.y);

          ctx.fillStyle = 'rgba(248, 250, 252, 0.8)';
          if (ro.axis === 'V' && adjNInt) {
            if (isNorthboundLane) ctx.fillRect(px + 2, py + 4.5, TILE_SIZE - 4, 2);
            for (let cx = 3; cx < TILE_SIZE - 3; cx += 5) {
              ctx.fillRect(px + cx, py + 0.5, 2.5, 2.5);
            }
          }
          if (ro.axis === 'V' && adjSInt) {
            if (isSouthboundLane) ctx.fillRect(px + 2, py + TILE_SIZE - 6.5, TILE_SIZE - 4, 2);
            for (let cx = 3; cx < TILE_SIZE - 3; cx += 5) {
              ctx.fillRect(px + cx, py + TILE_SIZE - 3, 2.5, 2.5);
            }
          }
          if (ro.axis === 'H' && adjWInt) {
            if (isWestboundLane) ctx.fillRect(px + 4.5, py + 2, 2, TILE_SIZE - 4);
            for (let cy = 3; cy < TILE_SIZE - 3; cy += 5) {
              ctx.fillRect(px + 0.5, py + cy, 2.5, 2.5);
            }
          }
          if (ro.axis === 'H' && adjEInt) {
            if (isEastboundLane) ctx.fillRect(px + TILE_SIZE - 6.5, py + 2, 2, TILE_SIZE - 4);
            for (let cy = 3; cy < TILE_SIZE - 3; cy += 5) {
              ctx.fillRect(px + TILE_SIZE - 3, py + cy, 2.5, 2.5);
            }
          }
        }
      } else if (ro.rTier === 2 && !inIntersection && cam.zoom >= 0.72) {
        ctx.strokeStyle = 'rgba(234, 179, 8, 0.65)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        if (ro.axis === 'V') {
          ctx.moveTo(px + TILE_SIZE / 2, py);
          ctx.lineTo(px + TILE_SIZE / 2, py + TILE_SIZE);
        } else {
          ctx.moveTo(px, py + TILE_SIZE / 2);
          ctx.lineTo(px + TILE_SIZE, py + TILE_SIZE / 2);
        }
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  if (railOverpassTiles.length > 0) {
    ctx.save();
    ctx.beginPath();
    for (const rop of railOverpassTiles) {
      ctx.rect(rop.x * TILE_SIZE - 2, rop.y * TILE_SIZE - 2, TILE_SIZE + 4, TILE_SIZE + 4);
    }
    ctx.clip();
    for (const line of lines) {
      if (!line.path || line.path.length < 2) continue;
      const worldPts = getRegionalWorldCenterline(line.path, line.stations);
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 9.2;
      ctx.lineCap = 'butt';
      ctx.lineJoin = 'round';
      traceQuadraticSmoothPolyline(ctx, worldPts, TILE_SIZE * 5.5);
      ctx.stroke();

      ctx.strokeStyle = '#57534e';
      ctx.lineWidth = 6.5;
      traceQuadraticSmoothPolyline(ctx, worldPts, TILE_SIZE * 5.5);
      ctx.stroke();

      ctx.strokeStyle = regRailColor;
      ctx.lineWidth = 3.2;
      ctx.setLineDash([7, 4]);
      traceQuadraticSmoothPolyline(ctx, worldPts, TILE_SIZE * 5.5);
      ctx.stroke();
      ctx.setLineDash([]);
    }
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
