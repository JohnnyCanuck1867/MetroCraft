import {
  CardinalEdge,
  DEPOT_SPECS,
  GRID_H,
  GRID_W,
  GameState,
  ProjectConstructionState,
  TILE_SIZE,
  isInfraOperational,
} from '../../types/game';
import { idxOf, inBounds } from '../cityGenerator';
import { getRegionalCrossingTypeAt } from '../city/genHelpers';
import { getArterialTwinTile } from '../corridorRouting';
import { computeBusTerminalStats, EDGE_DELTAS, tileKey } from '../terminals';
import {
  CameraState,
  RenderBounds,
  RenderOptions,
  tileToWorldCenter,
} from './renderUtils';
import { getRegionalWorldCenterline, traceQuadraticSmoothPolyline } from '../regionalCurve';
import { renderRailTrackAndLoopLayers } from './renderTrackLayer';

let cachedOrangeHatchPattern: CanvasPattern | null = null;

function getConstructionHatchPattern(ctx: CanvasRenderingContext2D): CanvasPattern | null {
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

function getItemConstructionState(item: {
  isBlueprint?: boolean;
  constructionState?: ProjectConstructionState;
}): ProjectConstructionState {
  if (item.constructionState) return item.constructionState;
  return item.isBlueprint ? 'draft' : 'complete';
}

function drawOrangeHatchRect(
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

function drawDirectionalChevron(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angleRad: number,
  fill: string,
  stroke: string,
  size = 5.5
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angleRad);
  ctx.fillStyle = fill;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(size, 0);
  ctx.lineTo(-size * 0.65, -size * 0.72);
  ctx.lineTo(-size * 0.25, 0);
  ctx.lineTo(-size * 0.65, size * 0.72);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

export function renderTransitInfra(
  ctx: CanvasRenderingContext2D,
  gameState: GameState,
  cam: CameraState,
  opts: RenderOptions,
  bounds: RenderBounds
): void {
  const { minX, maxX, minY, maxY, isUndergroundView } = bounds;

  // 2. Render Streetcar Safety Islands ('side_pills' curb pills vs LRT 'centre_island') on tier 0 and +1
  for (const isl of gameState.safetyIslands) {
    const islTier = isl.tier ?? 0;
    if (opts.activeElevationView !== 'all' && opts.activeElevationView !== String(islTier)) {
      continue;
    }
    if (isl.x < minX || isl.x > maxX || isl.y < minY || isl.y > maxY) continue;
    const px = isl.x * TILE_SIZE;
    const py = isl.y * TILE_SIZE;
    const rTier = islTier === 0 ? gameState.roadTierArr[idxOf(isl.x, isl.y)] : 0;
    const twin =
      islTier === 0 && (rTier === 3 || rTier === 4)
        ? getArterialTwinTile(gameState, isl.x, isl.y)
        : null;
    const cState = getItemConstructionState(isl);

    // Determine track axis at (isl.x, isl.y)
    let axis: 'H' | 'V' = twin ? twin.axis : 'H';
    if (!twin) {
      const hasH = gameState.tracks.some(
        (t) =>
          t.tier === islTier &&
          t.y === isl.y &&
          (t.x === isl.x - 1 || t.x === isl.x + 1) &&
          (t.mode === 'streetcar' || t.mode === 'lrt')
      );
      const hasV = gameState.tracks.some(
        (t) =>
          t.tier === islTier &&
          t.x === isl.x &&
          (t.y === isl.y - 1 || t.y === isl.y + 1) &&
          (t.mode === 'streetcar' || t.mode === 'lrt')
      );
      if (hasV && !hasH) axis = 'V';
    }

    // Match median track centerline offset if sitting on 4/6-lane arterial
    let trackCenterX = px + TILE_SIZE / 2;
    let trackCenterY = py + TILE_SIZE / 2;
    if (twin) {
      const shift = TILE_SIZE * (rTier === 4 ? 0.34 : 0.25);
      if (twin.axis === 'H') trackCenterY += twin.isPositiveSide ? -shift : shift;
      else trackCenterX += twin.isPositiveSide ? -shift : shift;
    }

    ctx.save();
    if (cState === 'draft') ctx.globalAlpha = 0.56;
    const isCentre = isl.islandType === 'centre_island';
    ctx.fillStyle = islTier === 1 ? '#e2e8f0' : '#f5f5f4';
    ctx.strokeStyle =
      cState === 'under_construction'
        ? '#f97316'
        : cState === 'draft'
        ? '#38bdf8'
        : islTier === 1
        ? '#f59e0b'
        : isCentre
        ? '#ea580c'
        : '#94a3b8';
    ctx.lineWidth = isCentre || islTier === 1 ? 1.5 : 1.1;

    if (isCentre) {
      const w = axis === 'H' ? TILE_SIZE - 5 : 6.2;
      const h = axis === 'H' ? 6.2 : TILE_SIZE - 5;
      const ix = trackCenterX - w / 2;
      const iy = trackCenterY - h / 2;
      ctx.beginPath();
      ctx.roundRect(ix, iy, w, h, 3);
      ctx.fill();
      ctx.stroke();
      if (cState === 'under_construction') drawOrangeHatchRect(ctx, ix, iy, w, h, 3);
    } else {
      const pillLen = TILE_SIZE - 6;
      const pillThick = 3.2;
      const offset = twin ? 3.8 : 5.8;
      for (const side of [-1, 1]) {
        const w = axis === 'H' ? pillLen : pillThick;
        const h = axis === 'H' ? pillThick : pillLen;
        const ix =
          axis === 'H' ? trackCenterX - w / 2 : trackCenterX + side * offset - w / 2;
        const iy =
          axis === 'H' ? trackCenterY + side * offset - h / 2 : trackCenterY - h / 2;
        ctx.beginPath();
        ctx.roundRect(ix, iy, w, h, 1.8);
        ctx.fill();
        ctx.stroke();
        if (cState === 'under_construction') drawOrangeHatchRect(ctx, ix, iy, w, h, 1.8);
      }
    }
    ctx.restore();
  }

  // 3. Render Water-Only Ferry Route & Docks
  if (
    (opts.activeElevationView === 'all' || opts.activeElevationView === '0') &&
    gameState.ferryWaterPath?.length > 1
  ) {
    ctx.save();
    ctx.strokeStyle = '#e0f2fe';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    gameState.ferryWaterPath.forEach((pt, idx) => {
      const p = tileToWorldCenter(pt.x, pt.y);
      if (idx === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.stroke();
    ctx.restore();

    for (const dock of gameState.ferryTerminals) {
      if (dock.x < minX - 1 || dock.x > maxX + 1 || dock.y < minY - 1 || dock.y > maxY + 1) continue;
      const p = tileToWorldCenter(dock.x, dock.y);
      ctx.fillStyle = '#0369a1';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.fillRect(p.x - 6, p.y - 6, 12, 12);
      ctx.strokeRect(p.x - 6, p.y - 6, 12, 12);
    }
  }

  // 4. Render Closed Ballasted Regional Commuter Rail Lines
  if (opts.activeElevationView === 'all' || opts.activeElevationView === '0') {
    const lines = gameState.regionalLines?.length
      ? gameState.regionalLines
      : [{ id: 'main', name: 'Regional', topology: 'edge-to-edge' as const, path: gameState.regionalPath, stations: gameState.regionalStations }];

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
      ctx.save();
      for (const ro of roadOverpassTiles) {
        const px = ro.x * TILE_SIZE;
        const py = ro.y * TILE_SIZE;
        ctx.fillStyle = ro.rTier === 5 ? '#0f172a' : ro.rTier === 6 ? '#243a2e' : '#1e293b';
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

        // Preserve highway/arterial yellow median and lane markings across the overpass deck
        if (ro.rTier === 5) {
          const isCenterH =
            ro.axis === 'H' &&
            ro.y > 0 &&
            ro.y + 1 < GRID_H &&
            gameState.roadTierArr[idxOf(ro.x, ro.y - 1)] === 5 &&
            gameState.roadTierArr[idxOf(ro.x, ro.y + 1)] === 5;
          const isCenterV =
            ro.axis === 'V' &&
            ro.x > 0 &&
            ro.x + 1 < GRID_W &&
            gameState.roadTierArr[idxOf(ro.x - 1, ro.y)] === 5 &&
            gameState.roadTierArr[idxOf(ro.x + 1, ro.y)] === 5;
          if (isCenterH || isCenterV) {
            ctx.strokeStyle = '#f59e0b';
            ctx.lineWidth = 2;
            ctx.beginPath();
            if (isCenterH) {
              ctx.moveTo(px, py + TILE_SIZE / 2);
              ctx.lineTo(px + TILE_SIZE, py + TILE_SIZE / 2);
            } else {
              ctx.moveTo(px + TILE_SIZE / 2, py);
              ctx.lineTo(px + TILE_SIZE / 2, py + TILE_SIZE);
            }
            ctx.stroke();
          }
        } else if (ro.rTier === 3 || ro.rTier === 4) {
          const southArt =
            ro.y + 1 < GRID_H &&
            (gameState.roadTierArr[idxOf(ro.x, ro.y + 1)] === 3 ||
              gameState.roadTierArr[idxOf(ro.x, ro.y + 1)] === 4);
          const northArt =
            ro.y > 0 &&
            (gameState.roadTierArr[idxOf(ro.x, ro.y - 1)] === 3 ||
              gameState.roadTierArr[idxOf(ro.x, ro.y - 1)] === 4);
          const eastArt =
            ro.x + 1 < GRID_W &&
            (gameState.roadTierArr[idxOf(ro.x + 1, ro.y)] === 3 ||
              gameState.roadTierArr[idxOf(ro.x + 1, ro.y)] === 4);
          const westArt =
            ro.x > 0 &&
            (gameState.roadTierArr[idxOf(ro.x - 1, ro.y)] === 3 ||
              gameState.roadTierArr[idxOf(ro.x - 1, ro.y)] === 4);
          ctx.strokeStyle = '#eab308';
          ctx.lineWidth = 1.5;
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
        } else if (ro.rTier === 2 && cam.zoom >= 0.8) {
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

    // 4a. Render Park-and-Ride & Kiss-and-Ride Lots
    for (const pr of gameState.parkRides || []) {
      if (pr.x < minX || pr.x > maxX || pr.y < minY || pr.y > maxY) continue;
      const px = pr.x * TILE_SIZE;
      const py = pr.y * TILE_SIZE;
      const cState = getItemConstructionState(pr);
      ctx.save();
      if (cState === 'draft') ctx.globalAlpha = 0.56;
      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = cState === 'under_construction' ? '#f97316' : '#38bdf8';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(px + 2, py + 2, TILE_SIZE - 4, TILE_SIZE - 4, 3);
      ctx.fill();
      ctx.stroke();
      if (cState === 'under_construction') {
        drawOrangeHatchRect(ctx, px + 2, py + 2, TILE_SIZE - 4, TILE_SIZE - 4, 3);
      }
      if (cam.zoom >= 0.65) {
        ctx.fillStyle = '#bae6fd';
        ctx.font = '900 7.5px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('P+R', px + TILE_SIZE / 2, py + TILE_SIZE / 2);
      }
      ctx.restore();
    }

    for (const kr of gameState.kissRides || []) {
      if (kr.x < minX || kr.x > maxX || kr.y < minY || kr.y > maxY) continue;
      const px = kr.x * TILE_SIZE;
      const py = kr.y * TILE_SIZE;
      const cState = getItemConstructionState(kr);
      ctx.save();
      if (cState === 'draft') ctx.globalAlpha = 0.56;
      ctx.fillStyle = '#334155';
      ctx.strokeStyle = cState === 'under_construction' ? '#f97316' : '#2dd4bf';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.roundRect(px + 2.5, py + 2.5, TILE_SIZE - 5, TILE_SIZE - 5, 5);
      ctx.fill();
      ctx.stroke();
      if (cState === 'under_construction') {
        drawOrangeHatchRect(ctx, px + 2.5, py + 2.5, TILE_SIZE - 5, TILE_SIZE - 5, 5);
      }
      if (cam.zoom >= 0.65) {
        ctx.fillStyle = '#99f6e4';
        ctx.font = '900 7.5px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('K&R', px + TILE_SIZE / 2, py + TILE_SIZE / 2);
      }
      ctx.restore();
    }

    // 4b. Render Freeform Surface Bus Terminals (asphalt yard, driveway cutouts, 8-way pill canopy with 7-step capacity gradient, zoom-gated In/Out chevrons)
    for (const term of gameState.busTerminals || []) {
      if (!term.tiles.length) continue;
      const xs = term.tiles.map((t) => t.x);
      const ys = term.tiles.map((t) => t.y);
      if (
        Math.max(...xs) < minX - 2 ||
        Math.min(...xs) > maxX + 2 ||
        Math.max(...ys) < minY - 2 ||
        Math.min(...ys) > maxY + 2
      ) {
        continue;
      }

      const stats = computeBusTerminalStats(gameState, term);
      const stnSet = new Set((term.stationTiles || []).map((t) => tileKey(t.x, t.y)));
      const krSet = new Set((term.kissAndRideTiles || []).map((t) => tileKey(t.x, t.y)));
      const tileSet = new Set(term.tiles.map((t) => tileKey(t.x, t.y)));
      const termState = getItemConstructionState(term);

      ctx.save();
      if (termState === 'draft') ctx.globalAlpha = 0.56;

      // 1) Base grey asphalt yard apron across all terminal tiles
      ctx.fillStyle = '#334155';
      for (const t of term.tiles) {
        ctx.fillRect(t.x * TILE_SIZE + 0.5, t.y * TILE_SIZE + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);
      }

      // 2) Grey/asphalt driveway cutouts extending toward street edge on Entrance & Exit
      const drawDrivewayCutout = (th: { x: number; y: number; edgeDir: CardinalEdge }) => {
        const d = EDGE_DELTAS[th.edgeDir];
        const px = th.x * TILE_SIZE;
        const py = th.y * TILE_SIZE;
        ctx.fillStyle = '#1e293b';
        if (d.dx === 1) ctx.fillRect(px + TILE_SIZE * 0.45, py + 4, TILE_SIZE * 0.72, TILE_SIZE - 8);
        else if (d.dx === -1) ctx.fillRect(px - TILE_SIZE * 0.17, py + 4, TILE_SIZE * 0.72, TILE_SIZE - 8);
        else if (d.dy === 1) ctx.fillRect(px + 4, py + TILE_SIZE * 0.45, TILE_SIZE - 8, TILE_SIZE * 0.72);
        else if (d.dy === -1) ctx.fillRect(px + 4, py - TILE_SIZE * 0.17, TILE_SIZE - 8, TILE_SIZE * 0.72);
      };
      if (term.entrance) drawDrivewayCutout(term.entrance);
      if (term.exit) drawDrivewayCutout(term.exit);

      // Incomplete warning border
      if (term.incomplete) {
        ctx.save();
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 3]);
        for (const t of term.tiles) {
          ctx.strokeRect(t.x * TILE_SIZE + 1.5, t.y * TILE_SIZE + 1.5, TILE_SIZE - 3, TILE_SIZE - 3);
        }
        ctx.restore();
      }

      // 3) Contiguous Pill Canopy Roof spanning orthogonal + diagonal terminal links
      const canopyTiles = term.tiles.filter((t) => !krSet.has(tileKey(t.x, t.y)));
      const canopySet = new Set(canopyTiles.map((t) => tileKey(t.x, t.y)));

      const drawCanopyLayer = (color: string, width: number) => {
        ctx.strokeStyle = color;
        ctx.fillStyle = color;
        ctx.lineWidth = width;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (const t of canopyTiles) {
          const c1 = tileToWorldCenter(t.x, t.y);
          let hasNbr = false;
          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              if (dx === 0 && dy === 0) continue;
              const nx = t.x + dx;
              const ny = t.y + dy;
              if (!canopySet.has(tileKey(nx, ny))) continue;
              // Skip interior diagonal chords when an orthogonal corner tile bridges the turn cleanly (prevents X pattern in 2x2 boxes)
              if (
                dx !== 0 &&
                dy !== 0 &&
                (canopySet.has(tileKey(t.x + dx, t.y)) || canopySet.has(tileKey(t.x, t.y + dy)))
              ) {
                continue;
              }
              hasNbr = true;
              if (ny > t.y || (ny === t.y && nx > t.x)) {
                const c2 = tileToWorldCenter(nx, ny);
                ctx.beginPath();
                ctx.moveTo(c1.x, c1.y);
                ctx.lineTo(c2.x, c2.y);
                ctx.stroke();
              }
            }
          }
          if (!hasNbr) {
            ctx.beginPath();
            ctx.arc(c1.x, c1.y, width * 0.5, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      };

      drawCanopyLayer(term.incomplete ? '#f59e0b' : '#0f172a', TILE_SIZE * 0.64);
      drawCanopyLayer(
        term.mode === 'streetcar' ? '#3f3f46' : '#475569',
        TILE_SIZE * 0.52
      );
      drawCanopyLayer(stats.canopyColor, TILE_SIZE * 0.19);

      // Streetcar Terminal steel trackway guideway strips across bays + entrance/exit
      if (term.mode === 'streetcar') {
        ctx.save();
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 1.25;
        for (const bt of term.tiles) {
          const k = tileKey(bt.x, bt.y);
          if (krSet.has(k) || stnSet.has(k)) continue;
          const cx = bt.x * TILE_SIZE + TILE_SIZE / 2;
          const cy = bt.y * TILE_SIZE + TILE_SIZE / 2;
          ctx.beginPath();
          ctx.moveTo(cx - TILE_SIZE * 0.38, cy - 2.4);
          ctx.lineTo(cx + TILE_SIZE * 0.38, cy - 2.4);
          ctx.moveTo(cx - TILE_SIZE * 0.38, cy + 2.4);
          ctx.lineTo(cx + TILE_SIZE * 0.38, cy + 2.4);
          ctx.stroke();
        }
        ctx.restore();
      }

      // 4) Terminal K&R square curb cutouts
      for (const kt of term.kissAndRideTiles || []) {
        if (!tileSet.has(tileKey(kt.x, kt.y))) continue;
        const px = kt.x * TILE_SIZE;
        const py = kt.y * TILE_SIZE;
        ctx.fillStyle = '#0f172a';
        ctx.strokeStyle = '#2dd4bf';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.roundRect(px + 3, py + 3, TILE_SIZE - 6, TILE_SIZE - 6, 4);
        ctx.fill();
        ctx.stroke();
        if (cam.zoom >= 0.65) {
          ctx.fillStyle = '#99f6e4';
          ctx.font = '900 7px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('K&R', px + TILE_SIZE / 2, py + TILE_SIZE / 2);
        }
      }

      // 5) Subtle concourse highlight beneath attached station tile(s)
      for (const stTile of term.stationTiles || []) {
        if (stnSet.has(tileKey(stTile.x, stTile.y))) {
          const sc = tileToWorldCenter(stTile.x, stTile.y);
          ctx.strokeStyle = '#e0f2fe';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(sc.x, sc.y, 10.5, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      // 5b) Terminal WC & Retail on-tile badges (active gold vs vacant dark)
      if (cam.zoom >= 0.62 && (term.hasWashroom || term.retailSpace)) {
        const badgeBase = tileToWorldCenter(term.tiles[0].x, term.tiles[0].y);
        if (term.hasWashroom) {
          ctx.fillStyle = '#0284c7';
          ctx.strokeStyle = '#e0f2fe';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.roundRect(badgeBase.x - 12.5, badgeBase.y - 12, 13, 8.5, 2.5);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#ffffff';
          ctx.font = '900 6px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('WC', badgeBase.x - 6, badgeBase.y - 7.5);
        }
        if (term.retailSpace) {
          const isActiveRet = term.retailSpace.status === 'active';
          ctx.fillStyle = isActiveRet ? '#fbbf24' : '#334155';
          ctx.strokeStyle = isActiveRet ? '#fef08a' : '#94a3b8';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.roundRect(badgeBase.x + 2, badgeBase.y - 12, 10, 8.5, 2.5);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = isActiveRet ? '#0f172a' : '#cbd5e1';
          ctx.font = '900 6.5px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('R', badgeBase.x + 7, badgeBase.y - 7.5);
        }
      }

      // 6) Zoom-gated Entry (IN) & Exit (OUT) driveway chevron arrows (left-IN / right-OUT when shared)
      if (cam.zoom >= 0.62) {
        const sharesEdge = Boolean(
          term.entrance &&
            term.exit &&
            term.entrance.x === term.exit.x &&
            term.entrance.y === term.exit.y &&
            term.entrance.edgeDir === term.exit.edgeDir
        );
        if (sharesEdge && term.entrance) {
          const d = EDGE_DELTAS[term.entrance.edgeDir];
          const c = tileToWorldCenter(term.entrance.x, term.entrance.y);
          const bx = c.x + d.dx * (TILE_SIZE * 0.44);
          const by = c.y + d.dy * (TILE_SIZE * 0.44);
          // Subtle divider line across the shared driveway throat
          ctx.save();
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(c.x + d.dx * (TILE_SIZE * 0.25), c.y + d.dy * (TILE_SIZE * 0.25));
          ctx.lineTo(c.x + d.dx * (TILE_SIZE * 0.56), c.y + d.dy * (TILE_SIZE * 0.56));
          ctx.stroke();
          ctx.restore();
          // Looking inward (-d.dx, -d.dy): left side is (-d.dy, +d.dx), right side is (+d.dy, -d.dx)
          const laneShift = TILE_SIZE * 0.21;
          drawDirectionalChevron(
            ctx,
            bx + -d.dy * laneShift,
            by + d.dx * laneShift,
            Math.atan2(-d.dy, -d.dx),
            '#34d399',
            '#064e3b',
            4.5
          );
          drawDirectionalChevron(
            ctx,
            bx + d.dy * laneShift,
            by + -d.dx * laneShift,
            Math.atan2(d.dy, d.dx),
            '#fbbf24',
            '#78350f',
            4.5
          );
        } else {
          if (term.entrance) {
            const d = EDGE_DELTAS[term.entrance.edgeDir];
            const c = tileToWorldCenter(term.entrance.x, term.entrance.y);
            const ax = c.x + d.dx * (TILE_SIZE * 0.44);
            const ay = c.y + d.dy * (TILE_SIZE * 0.44);
            // Point inward (-d.dx, -d.dy)
            drawDirectionalChevron(
              ctx,
              ax,
              ay,
              Math.atan2(-d.dy, -d.dx),
              '#34d399',
              '#064e3b',
              5.2
            );
          }
          if (term.exit) {
            const d = EDGE_DELTAS[term.exit.edgeDir];
            const c = tileToWorldCenter(term.exit.x, term.exit.y);
            const ax = c.x + d.dx * (TILE_SIZE * 0.44);
            const ay = c.y + d.dy * (TILE_SIZE * 0.44);
            // Point outward (+d.dx, +d.dy)
            drawDirectionalChevron(
              ctx,
              ax,
              ay,
              Math.atan2(d.dy, d.dx),
              '#fbbf24',
              '#78350f',
              5.2
            );
          }
        }
      }

      if (termState === 'under_construction') {
        for (const t of term.tiles) {
          drawOrangeHatchRect(
            ctx,
            t.x * TILE_SIZE + 1,
            t.y * TILE_SIZE + 1,
            TILE_SIZE - 2,
            TILE_SIZE - 2
          );
        }
      } else if (termState === 'draft') {
        ctx.save();
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 1.6;
        ctx.setLineDash([4, 3]);
        for (const t of term.tiles) {
          ctx.strokeRect(
            t.x * TILE_SIZE + 1.5,
            t.y * TILE_SIZE + 1.5,
            TILE_SIZE - 3,
            TILE_SIZE - 3
          );
        }
        ctx.restore();
      }

      ctx.restore();
    }

    // 4b-ii. Intermodal concourse canopy bridges linking abutting Bus & Streetcar Terminals
    const termsList = gameState.busTerminals || [];
    for (let i = 0; i < termsList.length; i++) {
      const a = termsList[i];
      if (!a.tiles.length || a.incomplete) continue;
      for (let j = i + 1; j < termsList.length; j++) {
        const b = termsList[j];
        if (!b.tiles.length || b.incomplete) continue;
        const aKr = new Set((a.kissAndRideTiles || []).map((t) => tileKey(t.x, t.y)));
        const bKr = new Set((b.kissAndRideTiles || []).map((t) => tileKey(t.x, t.y)));
        const aTiles = a.tiles.filter((t) => !aKr.has(tileKey(t.x, t.y)));
        const bTiles = b.tiles.filter((t) => !bKr.has(tileKey(t.x, t.y)));
        let bridgePair: [{ x: number; y: number }, { x: number; y: number }] | null = null;
        for (const ta of aTiles) {
          for (const tb of bTiles) {
            const dx = Math.abs(ta.x - tb.x);
            const dy = Math.abs(ta.y - tb.y);
            if (dx + dy === 1) {
              bridgePair = [ta, tb];
              break;
            }
            if (!bridgePair && dx <= 1 && dy <= 1) {
              bridgePair = [ta, tb];
            }
          }
          if (bridgePair && Math.abs(bridgePair[0].x - bridgePair[1].x) + Math.abs(bridgePair[0].y - bridgePair[1].y) === 1) {
            break;
          }
        }
        if (!bridgePair) continue;
        const [ta, tb] = bridgePair;
        const c1 = tileToWorldCenter(ta.x, ta.y);
        const c2 = tileToWorldCenter(tb.x, tb.y);
        const mx = (c1.x + c2.x) * 0.5;
        const my = (c1.y + c2.y) * 0.5;
        const aDraft = getItemConstructionState(a) === 'draft';
        const bDraft = getItemConstructionState(b) === 'draft';
        ctx.save();
        if (aDraft || bDraft) ctx.globalAlpha = 0.56;
        ctx.lineCap = 'round';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = TILE_SIZE * 0.58;
        ctx.beginPath();
        ctx.moveTo(c1.x, c1.y);
        ctx.lineTo(c2.x, c2.y);
        ctx.stroke();

        ctx.strokeStyle = '#475569';
        ctx.lineWidth = TILE_SIZE * 0.44;
        ctx.beginPath();
        ctx.moveTo(c1.x, c1.y);
        ctx.lineTo(c2.x, c2.y);
        ctx.stroke();

        ctx.fillStyle = '#38bdf8';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(mx, my, 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  // 4c–7. Render Curved Corridors, Arterial/Streetcar Tracks, Portals, & Turnaround Loops
  renderRailTrackAndLoopLayers(
    ctx,
    gameState,
    cam,
    opts,
    bounds,
    getItemConstructionState,
    getConstructionHatchPattern,
    drawOrangeHatchRect
  );

  // 7b. Draw RR bridge decks & track continuously OVER any surface guideway Underpass crossing RR
  if (opts.activeElevationView === 'all' || opts.activeElevationView === '0') {
    const rrUnderpassTiles = gameState.tracks.filter(
      (tr) =>
        tr.tier === 0 &&
        tr.isRrUnderpass &&
        tr.x >= minX - 1 &&
        tr.x <= maxX + 1 &&
        tr.y >= minY - 1 &&
        tr.y <= maxY + 1
    );
    if (rrUnderpassTiles.length > 0) {
      const underpassSet = new Set(rrUnderpassTiles.map((u) => idxOf(u.x, u.y)));
      ctx.save();
      for (const ut of rrUnderpassTiles) {
        const px = ut.x * TILE_SIZE;
        const py = ut.y * TILE_SIZE;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
        ctx.fillRect(px + 0.5, py + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);
        ctx.strokeStyle = '#94a3b8';
        ctx.lineWidth = 1.6;
        ctx.strokeRect(px + 1.5, py + 1.5, TILE_SIZE - 3, TILE_SIZE - 3);
      }

      const lines = gameState.regionalLines?.length
        ? gameState.regionalLines
        : [{ id: 'main', name: 'Regional', topology: 'edge-to-edge' as const, path: gameState.regionalPath, stations: gameState.regionalStations }];
      ctx.beginPath();
      for (const ut of rrUnderpassTiles) {
        if (!inBounds(ut.x, ut.y) || !underpassSet.has(idxOf(ut.x, ut.y))) continue;
        ctx.rect(ut.x * TILE_SIZE - 2, ut.y * TILE_SIZE - 2, TILE_SIZE + 4, TILE_SIZE + 4);
      }
      ctx.clip();
      const regRailColor =
        gameState.settings?.defaultRouteColors?.regionalRail || '#a855f7';
      for (const line of lines) {
        if (!line.path || line.path.length < 2) continue;
        const worldPts = getRegionalWorldCenterline(line.path, line.stations);
        ctx.strokeStyle = '#57534e';
        ctx.lineWidth = 7.2;
        ctx.lineCap = 'butt';
        ctx.lineJoin = 'round';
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
  }

  // 9. Render Multi-Tile Depots / Carhouses / Rail Yards
  for (const dep of gameState.depots) {
    const dw = dep.w || 2;
    const dh = dep.h || 2;
    if (dep.x + dw < minX || dep.x > maxX || dep.y + dh < minY || dep.y > maxY) continue;
    const px = dep.x * TILE_SIZE;
    const py = dep.y * TILE_SIZE;
    const pw = dw * TILE_SIZE;
    const ph = dh * TILE_SIZE;
    const depState = getItemConstructionState(dep);

    ctx.save();
    if (depState === 'draft') ctx.globalAlpha = 0.56;
    ctx.fillStyle = dep.specId.startsWith('bus')
      ? '#059669'
      : dep.specId.startsWith('sc')
      ? '#d97706'
      : dep.specId.startsWith('lrt')
      ? '#ea580c'
      : '#dc2626';
    ctx.strokeStyle =
      depState === 'under_construction'
        ? '#fb923c'
        : opts.focusedDivisionId === dep.id
        ? '#facc15'
        : '#ffffff';
    ctx.lineWidth = 2;
    ctx.fillRect(px + 2, py + 2, pw - 4, ph - 4);
    ctx.strokeRect(px + 2, py + 2, pw - 4, ph - 4);
    if (depState === 'under_construction') {
      drawOrangeHatchRect(ctx, px + 2, py + 2, pw - 4, ph - 4);
    }

    const cat = DEPOT_SPECS[dep.specId]?.category;
    const isRailDepot = cat !== 'bus' && !dep.specId.startsWith('bus');

    // Render yard ladder rails inside rail depots + bright lead-in track rails entering depot parcel
    if (isRailDepot) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
      ctx.lineWidth = 1.4;
      for (let row = 0; row < 3; row++) {
        const ly = py + 8 + ((ph - 16) * (row + 0.5)) / 3;
        ctx.beginPath();
        ctx.moveTo(px + 6, ly);
        ctx.lineTo(px + pw - 6, ly);
        ctx.stroke();
      }

      // Draw explicit connecting track segments entering this rail depot parcel
      const insideTracks = gameState.tracks.filter(
        (t) =>
          t.x >= dep.x &&
          t.x < dep.x + dw &&
          t.y >= dep.y &&
          t.y < dep.y + dh &&
          (opts.activeElevationView === 'all' || String(t.tier) === opts.activeElevationView)
      );
      for (const itr of insideTracks) {
        const cx = itr.x * TILE_SIZE + TILE_SIZE / 2;
        const cy = itr.y * TILE_SIZE + TILE_SIZE / 2;
        const hasN = gameState.tracks.some((o) => o.x === itr.x && o.y === itr.y - 1 && o.tier === itr.tier);
        const hasS = gameState.tracks.some((o) => o.x === itr.x && o.y === itr.y + 1 && o.tier === itr.tier);
        const hasW = gameState.tracks.some((o) => o.x === itr.x - 1 && o.y === itr.y && o.tier === itr.tier);
        const hasE = gameState.tracks.some((o) => o.x === itr.x + 1 && o.y === itr.y && o.tier === itr.tier);
        ctx.strokeStyle = '#1e293b';
        ctx.lineWidth = 5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        if (hasN) { ctx.moveTo(cx, cy); ctx.lineTo(cx, itr.y * TILE_SIZE); }
        if (hasS) { ctx.moveTo(cx, cy); ctx.lineTo(cx, (itr.y + 1) * TILE_SIZE); }
        if (hasW) { ctx.moveTo(cx, cy); ctx.lineTo(itr.x * TILE_SIZE, cy); }
        if (hasE) { ctx.moveTo(cx, cy); ctx.lineTo((itr.x + 1) * TILE_SIZE, cy); }
        if (!hasN && !hasS && !hasW && !hasE) {
          ctx.moveTo(cx - 6, cy);
          ctx.lineTo(cx + 6, cy);
        }
        ctx.stroke();

        ctx.strokeStyle = '#f8fafc';
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
      ctx.restore();
    }

    const depotLabel =
      cat === 'bus' || dep.specId.startsWith('bus')
        ? 'Bus Div.'
        : cat === 'streetcar' || dep.specId.startsWith('sc')
        ? 'Carhouse'
        : cat === 'lrt' || dep.specId.startsWith('lrt')
        ? 'LRT Yard'
        : 'Sub Yard';

    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.beginPath();
    ctx.roundRect(px + pw / 2 - 22, py + ph / 2 - 6.5, 44, 13, 3);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 8.5px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(depotLabel, px + pw / 2, py + ph / 2);
    ctx.restore();
  }

  // 10. Render 3x1 Underground Station Platforms, 1x1 Express Shafts & Surface Markers
  const tierColor = (tier: number) =>
    tier === -1 ? '#ef4444' : tier === -2 ? '#ec4899' : tier === -3 ? '#8b5cf6' : '#38bdf8';

  for (const st of gameState.stations) {
    if (st.x < minX - 4 || st.x > maxX + 4 || st.y < minY - 4 || st.y > maxY + 4) continue;
    const stState = getItemConstructionState(st);

    for (const plat of st.platforms || []) {
      if (opts.activeElevationView !== 'all' && String(plat.tier) !== opts.activeElevationView) {
        continue;
      }
      const xs = plat.tiles.map((t) => t.x);
      const ys = plat.tiles.map((t) => t.y);
      const minPx = Math.min(...xs) * TILE_SIZE;
      const minPy = Math.min(...ys) * TILE_SIZE;
      const boxW = (Math.max(...xs) - Math.min(...xs) + 1) * TILE_SIZE;
      const boxH = (Math.max(...ys) - Math.min(...ys) + 1) * TILE_SIZE;
      const stackShift = opts.activeElevationView === 'all' ? (plat.tier + 1) * -1.4 : 0;
      const platState: ProjectConstructionState =
        plat.constructionState || (plat.isBlueprint ? 'draft' : stState);

      ctx.save();
      if (platState === 'draft') ctx.globalAlpha = 0.56;
      const col = tierColor(plat.tier);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
      ctx.strokeStyle = platState === 'under_construction' ? '#f97316' : col;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.roundRect(minPx + 2.5 + stackShift, minPy + 2.5 + stackShift, boxW - 5, boxH - 5, 5);
      ctx.fill();
      ctx.stroke();

      if (platState === 'under_construction') {
        drawOrangeHatchRect(
          ctx,
          minPx + 2.5 + stackShift,
          minPy + 2.5 + stackShift,
          boxW - 5,
          boxH - 5,
          5
        );
      }

      ctx.fillStyle = col;
      if (plat.orientation === 'H') {
        ctx.fillRect(minPx + 2 + stackShift, minPy + boxH / 2 - 3 + stackShift, 3, 6);
        ctx.fillRect(minPx + boxW - 5 + stackShift, minPy + boxH / 2 - 3 + stackShift, 3, 6);
      } else {
        ctx.fillRect(minPx + boxW / 2 - 3 + stackShift, minPy + 2 + stackShift, 6, 3);
        ctx.fillRect(minPx + boxW / 2 - 3 + stackShift, minPy + boxH - 5 + stackShift, 6, 3);
      }

      if (cam.zoom >= 0.72) {
        ctx.fillStyle = '#f8fafc';
        ctx.font = 'bold 8px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(
          `${plat.tier}`,
          minPx + boxW / 2 + stackShift,
          minPy + boxH / 2 + stackShift
        );
      }
      ctx.restore();
    }

    const activeViewNum = opts.activeElevationView === 'all' ? null : Number(opts.activeElevationView);
    const visibleAtView =
      activeViewNum === null ||
      activeViewNum === 0 ||
      st.tiers.includes(activeViewNum) ||
      Boolean(st.platforms?.some((p) => p.tier === activeViewNum)) ||
      Boolean(st.aboveGroundPlatforms?.some((ag) => ag.tier === activeViewNum)) ||
      Boolean(st.shaftTiers?.includes(activeViewNum as -1 | -2));

    if (!visibleAtView) continue;

    // 1x1 Adjacent Bike Locker Hub Parcel (rendered at ground/all views)
    if (st.bikeHubTile && (activeViewNum === null || activeViewNum === 0)) {
      const bpx = st.bikeHubTile.x * TILE_SIZE;
      const bpy = st.bikeHubTile.y * TILE_SIZE;
      ctx.save();
      ctx.strokeStyle = 'rgba(52, 211, 153, 0.55)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([3, 2]);
      ctx.beginPath();
      ctx.moveTo((st.x + 0.5) * TILE_SIZE, (st.y + 0.5) * TILE_SIZE);
      ctx.lineTo(bpx + TILE_SIZE / 2, bpy + TILE_SIZE / 2);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = '#064e3b';
      ctx.strokeStyle = '#34d399';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(bpx + 3, bpy + 3, TILE_SIZE - 6, TILE_SIZE - 6, 4);
      ctx.fill();
      ctx.stroke();
      if (cam.zoom >= 0.65) {
        ctx.fillStyle = '#a7f3d0';
        ctx.font = '900 7.5px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('BK+', bpx + TILE_SIZE / 2, bpy + TILE_SIZE / 2 + 0.5);
      }
      ctx.restore();
    }

    const p = tileToWorldCenter(st.x, st.y);
    ctx.save();
    if (stState === 'draft') ctx.globalAlpha = 0.56;
    if (stState === 'under_construction') {
      drawOrangeHatchRect(
        ctx,
        st.x * TILE_SIZE + 2,
        st.y * TILE_SIZE + 2,
        TILE_SIZE - 4,
        TILE_SIZE - 4,
        4
      );
    }
    if (!st.isUnion) {
      const hasShaftAtView =
        activeViewNum !== null
          ? Boolean(st.shaftTiers?.includes(activeViewNum as -1 | -2))
          : Boolean(st.shaftTiers?.length);
      const totalPlatLevels =
        st.tiers.length + (st.aboveGroundPlatforms?.length ? 0 : 0);
      const isShellOnly =
        st.tiers.length === 0 &&
        (st.platforms?.length || 0) === 0 &&
        (st.aboveGroundPlatforms?.length || 0) === 0;
      const isStacked =
        totalPlatLevels > 1 ||
        (st.platforms?.length || 0) > 1 ||
        (st.aboveGroundPlatforms?.length || 0) > 1 ||
        hasShaftAtView;

      ctx.fillStyle = isShellOnly ? '#1e293b' : '#0f172a';
      ctx.strokeStyle =
        stState === 'under_construction'
          ? '#fb923c'
          : hasShaftAtView
          ? '#38bdf8'
          : isShellOnly
          ? '#94a3b8'
          : '#ffffff';
      ctx.lineWidth = isStacked ? 2.4 : 1.8;
      if (isShellOnly) ctx.setLineDash([2.5, 2]);
      ctx.beginPath();
      ctx.arc(p.x, p.y, isStacked ? 7.5 : 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);

      if (isStacked) {
        ctx.strokeStyle = stState === 'under_construction' ? '#f97316' : '#facc15';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 10, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (hasShaftAtView) {
        ctx.fillStyle = '#38bdf8';
        ctx.font = 'bold 7.5px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('E', p.x, p.y + 0.5);
      }
    }

    // Same-level transfer corridor bars between parallel -2 / -3 platforms
    for (const r of st.retailSpaces || []) {
      if (!r.isSameLevelTransfer) continue;
      if (activeViewNum !== null && r.tier !== activeViewNum) continue;
      const tierPlats = (st.platforms || []).filter((pl) => pl.tier === r.tier);
      if (tierPlats.length >= 2) {
        const c0 = tierPlats[0].tiles[1] || { x: tierPlats[0].anchorX, y: tierPlats[0].anchorY };
        const c1 = tierPlats[1].tiles[1] || { x: tierPlats[1].anchorX, y: tierPlats[1].anchorY };
        const w0 = tileToWorldCenter(c0.x, c0.y);
        const w1 = tileToWorldCenter(c1.x, c1.y);
        ctx.save();
        ctx.strokeStyle = r.status === 'active' ? '#fbbf24' : '#94a3b8';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(w0.x, w0.y);
        ctx.lineTo(w1.x, w1.y);
        ctx.stroke();
        ctx.restore();
      }
    }

    // Station WC & Commercial Retail icon badges (bright gold active vs dark vacant)
    if (cam.zoom >= 0.62) {
      const visibleWcs = (st.washrooms || []).filter(
        (w) => activeViewNum === null || w.tier === activeViewNum
      );
      if (visibleWcs.length > 0 && isInfraOperational(visibleWcs[0])) {
        ctx.fillStyle = '#0284c7';
        ctx.strokeStyle = '#e0f2fe';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(p.x - 14, p.y - 13, 13, 8, 2.5);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.font = '900 5.8px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('WC', p.x - 7.5, p.y - 8.8);
      }

      const visibleRetail = (st.retailSpaces || []).filter(
        (r) => activeViewNum === null || r.tier === activeViewNum
      );
      visibleRetail.forEach((ret, idx) => {
        const rp = tileToWorldCenter(ret.x, ret.y);
        const offsetX = ret.x === st.x && ret.y === st.y ? 9 : ((idx % 3) - 1) * 7;
        const offsetY = ret.x === st.x && ret.y === st.y ? -9 : ret.tier < 0 ? 9 : -9;
        const isActiveRet = ret.status === 'active';
        ctx.fillStyle = isActiveRet ? '#fbbf24' : '#334155';
        ctx.strokeStyle = isActiveRet ? '#fef08a' : '#94a3b8';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(rp.x + offsetX - 4.5, rp.y + offsetY - 4, 9, 8, 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = isActiveRet ? '#0f172a' : '#cbd5e1';
        ctx.font = '900 6px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('R', rp.x + offsetX, rp.y + offsetY + 0.2);
      });

      if (st.hasBikeRacks && !st.bikeHubTile) {
        ctx.fillStyle = '#0f766e';
        ctx.strokeStyle = '#5eead4';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(p.x - 13, p.y + 6, 11, 7.5, 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.font = '900 5.5px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('BK', p.x - 7.5, p.y + 9.8);
      }

      if (st.buskerEnabled) {
        ctx.fillStyle = '#854d0e';
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(p.x + 4.5, p.y + 6, 9, 7.5, 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#fef08a';
        ctx.font = '900 6px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('♪', p.x + 9, p.y + 9.8);
      }
    }
    ctx.restore();
  }

  // 10b. Render Regional Rail Station Anchors (eligible for Bus Terminal links!)
  if (opts.activeElevationView === 'all' || opts.activeElevationView === '0') {
    for (const rs of gameState.regionalStations || []) {
      if (rs.x < minX - 2 || rs.x > maxX + 2 || rs.y < minY - 2 || rs.y > maxY + 2) continue;
      // Union hubs already have a player station anchor rendered above if colocated
      const hasPlayerHere = gameState.stations.some((s) => s.x === rs.x && s.y === rs.y);
      if (hasPlayerHere) continue;
      const p = tileToWorldCenter(rs.x, rs.y);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.fillStyle = '#581c87';
      ctx.strokeStyle = '#e9d5ff';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(-6.5, -6.5, 13, 13, 3);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 7.5px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(rs.isUnion ? 'U' : 'R', 0, 0.5);
      ctx.restore();
    }
  }

  // 11. Render POIs & Hospitals
  if (!isUndergroundView) {
    for (const poi of gameState.pois) {
      if (poi.hiddenIcon) continue;
      const inRect = poi.rect
        ? poi.rect.x + poi.rect.w >= minX - 2 &&
          poi.rect.x <= maxX + 2 &&
          poi.rect.y + poi.rect.h >= minY - 2 &&
          poi.rect.y <= maxY + 2
        : poi.x >= minX - 2 && poi.x <= maxX + 2 && poi.y >= minY - 2 && poi.y <= maxY + 2;
      if (!inRect) continue;

      const p = poi.rect
        ? {
            x: (poi.rect.x + poi.rect.w / 2) * TILE_SIZE,
            y: (poi.rect.y + poi.rect.h / 2) * TILE_SIZE,
          }
        : tileToWorldCenter(poi.x, poi.y);

      const isSchoolPoi = poi.type === 'high_school' || poi.type === 'grade_school';
      const isCampusPoi = poi.type === 'university' && Boolean(gameState.universityComplex);

      if (poi.type === 'hospital') {
        ctx.fillStyle = '#2563eb';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.8;
        ctx.fillRect(p.x - 8, p.y - 8, 16, 16);
        ctx.strokeRect(p.x - 8, p.y - 8, 16, 16);
        ctx.fillStyle = '#ffffff';
        ctx.font = '900 11px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('H', p.x, p.y + 0.5);
      } else if (isCampusPoi || isSchoolPoi) {
        ctx.fillStyle = isCampusPoi ? '#581c87' : poi.type === 'high_school' ? '#3730a3' : '#92400e';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.roundRect(p.x - 8, p.y - 7, 16, 14, 3);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.font = '900 8px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(isCampusPoi ? 'U' : poi.type === 'high_school' ? 'HS' : 'PS', p.x, p.y + 0.5);
      } else if (poi.type === 'union_hub') {
        // Left-facing sleek TGV high-speed power car towing a single articulated passenger coach
        ctx.save();
        ctx.translate(p.x, p.y);

        // Subtle rail line beneath train
        ctx.strokeStyle = 'rgba(196, 181, 253, 0.55)';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(-21, 5.8);
        ctx.lineTo(21, 5.8);
        ctx.stroke();

        // Articulated inter-car vestibule diaphragm
        ctx.fillStyle = '#1e1b4b';
        ctx.fillRect(-1.4, -4.3, 3.0, 8.3);
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(-0.5, -3.7, 1.2, 7.1);

        // Left-facing TGV aerodynamic power car
        ctx.fillStyle = '#f8fafc';
        ctx.strokeStyle = '#1e1b4b';
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(-1.2, -5.8);
        ctx.lineTo(-10.2, -5.8);
        ctx.quadraticCurveTo(-15.8, -3.5, -20.2, 2.2);
        ctx.lineTo(-19.5, 4.4);
        ctx.lineTo(-1.2, 4.4);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // TGV wraparound sloped cab windshield & side louvers
        ctx.fillStyle = '#1e1b4b';
        ctx.beginPath();
        ctx.moveTo(-10.3, -4.6);
        ctx.quadraticCurveTo(-14.6, -2.9, -17.3, -0.4);
        ctx.lineTo(-10.3, -0.4);
        ctx.closePath();
        ctx.fill();
        ctx.fillRect(-8.6, -3.5, 2.3, 2.5);
        ctx.fillRect(-5.2, -3.5, 2.1, 2.5);

        // TGV power car livery accent stripe
        ctx.fillStyle = '#fb923c';
        ctx.fillRect(-16.5, 1.3, 15.1, 1.4);

        // Roof pantograph diamond
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 0.95;
        ctx.beginPath();
        ctx.moveTo(-5.6, -5.8);
        ctx.lineTo(-3.9, -7.6);
        ctx.lineTo(-2.2, -5.8);
        ctx.moveTo(-5.3, -7.6);
        ctx.lineTo(-2.5, -7.6);
        ctx.stroke();

        // Nose headlight
        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.arc(-18.4, 2.8, 1.05, 0, Math.PI * 2);
        ctx.fill();

        // Single streamlined TGV passenger car (right)
        ctx.fillStyle = '#e2e8f0';
        ctx.strokeStyle = '#1e1b4b';
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.roundRect(1.5, -5.4, 18.0, 9.8, [1.4, 2.8, 1.6, 1.4]);
        ctx.fill();
        ctx.stroke();

        // Coach flush window band (4 bays) + matching livery stripe
        ctx.fillStyle = '#1e1b4b';
        for (const wx of [3.2, 7.1, 11.0, 14.9]) {
          ctx.fillRect(wx, -3.1, 2.9, 2.9);
        }
        ctx.fillStyle = '#fb923c';
        ctx.fillRect(1.7, 1.3, 17.4, 1.4);

        // Bogie wheels (power car, Jacobs shared bogie, rear coach)
        ctx.fillStyle = '#0f172a';
        for (const wx of [-14.2, -5.6, 0.1, 7.8, 15.8]) {
          ctx.beginPath();
          ctx.arc(wx, 4.7, 1.25, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      } else {
        ctx.font = poi.rect ? '14px sans-serif' : '12px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(poi.icon, p.x, p.y);
      }

      const isMajorPark = poi.type === 'major_park';
      const isCivicComplex =
        poi.type === 'arena' ||
        poi.type === 'convention' ||
        poi.type === 'library' ||
        poi.type === 'union_hub' ||
        poi.type === 'exhibition';
      const labelZoom = isMajorPark
        ? 0.45
        : isCampusPoi || isCivicComplex
        ? 0.58
        : poi.type === 'high_school'
        ? 0.8
        : poi.type === 'grade_school'
        ? 0.92
        : 0.78;
      if (cam.zoom >= labelZoom) {
        ctx.save();
        ctx.font = isMajorPark || isCivicComplex ? '800 9.5px sans-serif' : 'bold 8.5px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'alphabetic';
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.92)';
        const labelY = poi.rect ? poi.rect.y * TILE_SIZE - 4 : p.y - 11;
        ctx.strokeText(poi.name, p.x, labelY);
        ctx.fillStyle = isMajorPark ? '#bbf7d0' : '#f8fafc';
        ctx.fillText(poi.name, p.x, labelY);
        ctx.restore();
      }
    }
  }
}
