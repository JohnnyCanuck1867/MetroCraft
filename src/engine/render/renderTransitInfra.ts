import {
  GRID_H,
  GRID_W,
  GameState,
  TILE_SIZE,
} from '../../types/game';
import { idxOf, inBounds } from '../cityGenerator';
import { getArterialTwinTile } from '../routing/roadLanesAndStreetcar';
import {
  CameraState,
  RenderBounds,
  RenderOptions,
  tileToWorldCenter,
} from './renderUtils';
import { getRegionalWorldCenterline, traceQuadraticSmoothPolyline } from '../regionalCurve';
import { renderRailTrackAndLoopLayers } from './renderTrackLayer';
import {
  drawOrangeHatchRect,
  getItemConstructionState,
} from './constructionOverlay';
import { renderRegionalRail } from './renderRegionalRail';
import { renderLotsAndTerminals } from './renderLotsAndTerminals';
import { renderStationsAndDepots } from './renderStationsAndDepots';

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

  // 3. Render Water-Only Ferry Route(s) & Docks
  const activeFerryPaths =
    gameState.ferryRoutes && gameState.ferryRoutes.length > 0
      ? gameState.ferryRoutes.map((fr) => fr.waterPath).filter((p) => p && p.length > 1)
      : gameState.ferryWaterPath?.length > 1
      ? [gameState.ferryWaterPath]
      : [];
  if (
    (opts.activeElevationView === 'all' || opts.activeElevationView === '0') &&
    activeFerryPaths.length > 0
  ) {
    ctx.save();
    ctx.strokeStyle = '#e0f2fe';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([6, 5]);
    for (const fPath of activeFerryPaths) {
      const ferryWorldPts = fPath.map((pt) => tileToWorldCenter(pt.x, pt.y));
      traceQuadraticSmoothPolyline(ctx, ferryWorldPts, TILE_SIZE * 2.8);
      ctx.stroke();
    }
    ctx.restore();

    const hasFerryPoiComplex = gameState.pois.some(
      (p) => p.type === 'ferry_terminal' && Boolean(p.rect)
    );
    if (!hasFerryPoiComplex) {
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
  }

  // 4 & 4z. Closed Ballasted Regional Commuter Rail & Crossings
  renderRegionalRail(ctx, gameState, cam, opts, bounds);

  // 4a–4b-ii. P+R/K&R Lots, Surface Terminals & Intermodal Bridges
  renderLotsAndTerminals(ctx, gameState, cam, opts, bounds);

  // 4c–7. Render Curved Corridors, Arterial/Streetcar Tracks, Portals, & Turnaround Loops
  renderRailTrackAndLoopLayers(ctx, gameState, cam, opts, bounds);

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

  // 9–10b. Depots, Stations & Regional Station Anchors
  renderStationsAndDepots(ctx, gameState, cam, opts, bounds);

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

      const p =
        poi.type === 'marina' && poi.rect
          ? {
              x: (poi.rect.x + poi.rect.w / 2) * TILE_SIZE,
              y: (poi.rect.y + 1) * TILE_SIZE,
            }
          : poi.tiles?.length
          ? tileToWorldCenter(poi.x, poi.y)
          : poi.rect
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
      } else if (poi.type !== 'marina' && poi.type !== 'historic_market') {
        ctx.font = poi.rect ? '14px sans-serif' : '12px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(poi.icon, p.x, p.y);
      }

      const isMajorPark =
        poi.type === 'major_park' ||
        poi.type === 'park_zoo' ||
        poi.type === 'petting_zoo' ||
        poi.type === 'amusement_park';
      const isCivicComplex =
        poi.type === 'arena' ||
        poi.type === 'convention' ||
        poi.type === 'library' ||
        poi.type === 'city_hall' ||
        poi.type === 'historic_market' ||
        poi.type === 'park_zoo' ||
        poi.type === 'petting_zoo' ||
        poi.type === 'amusement_park' ||
        poi.type === 'union_hub' ||
        poi.type === 'exhibition' ||
        poi.type === 'mall' ||
        poi.type === 'ferry_terminal' ||
        poi.type === 'marina' ||
        poi.type === 'beach_pavilion' ||
        poi.type === 'lighthouse' ||
        poi.type === 'island_attraction';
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
        const topRowY =
          poi.rect && poi.secondaryRect
            ? Math.min(poi.rect.y, poi.secondaryRect.y)
            : poi.rect?.y;
        const labelY = topRowY !== undefined ? topRowY * TILE_SIZE - 4 : p.y - 11;
        if (poi.type === 'convention' && poi.name.length > 22 && poi.name.includes('Convention')) {
          const splitIdx = poi.name.indexOf('Convention');
          const line1 = poi.name.slice(0, splitIdx).trim();
          const line2 = poi.name.slice(splitIdx).trim();
          ctx.strokeText(line1, p.x, labelY - 10);
          ctx.fillStyle = '#f8fafc';
          ctx.fillText(line1, p.x, labelY - 10);
          ctx.strokeText(line2, p.x, labelY);
          ctx.fillText(line2, p.x, labelY);
        } else {
          ctx.strokeText(poi.name, p.x, labelY);
          ctx.fillStyle = isMajorPark
            ? '#bbf7d0'
            : poi.type === 'historic_market'
            ? '#fde68a'
            : '#f8fafc';
          ctx.fillText(poi.name, p.x, labelY);
        }
        ctx.restore();
      }
    }
  }
}
