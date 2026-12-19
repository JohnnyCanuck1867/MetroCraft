import {
  GRID_W,
  GRID_H,
  POI,
  TileCoord,
  UNION_HUB_NAMES,
  isSurfaceRoadTier,
} from '../../types/game';
import {
  BFS_DIRS,
  CityGridBuffers,
  findNonRoadParcel,
  idxOf,
  inBounds,
} from './genHelpers';
import {
  MASK_MACRO_HARD,
  MASK_RAIL_CORRIDOR,
  MASK_RAIL_STATION,
  ensureReservationState,
  markRectOnMask,
} from './macroReservation';
import { UnionPlacementInfo } from './regionalRailGen';

export {
  checkAirportClearway,
  getAirportClearwayZoneAt,
  placeAirportComplex,
} from './airportGen';

export function placeUnionHub(buf: CityGridBuffers, pois: POI[]): UnionPlacementInfo {
  const {
    rng,
    dtX,
    dtY,
    zoneArr,
    densityArr,
    roadTierArr,
    airportTileSet,
    universityTileSet,
    portTileSet,
    reservationMask,
  } = buf;
  const unionName = UNION_HUB_NAMES[Math.floor(rng() * UNION_HUB_NAMES.length)];
  const hasAnyRoad = buf.isPreRoadPhase
    ? false
    : !reservationMask || roadTierArr.some((t) => isSurfaceRoadTier(t));

  const UNION_W = 3;
  const UNION_H = 2;
  let unionOrigin: TileCoord | null = null;
  // Prefer placing Union Hub directly south of dtY (Front St alignment) when laying rail first
  const anchorY = hasAnyRoad ? dtY + 3 : dtY + 2;
  for (let r = 0; r <= 20 && !unionOrigin; r++) {
    for (let oy = -r; oy <= r && !unionOrigin; oy++) {
      for (let ox = -r; ox <= r && !unionOrigin; ox++) {
        if (Math.max(Math.abs(ox), Math.abs(oy)) !== r) continue;
        const ux = dtX + 3 + ox;
        const uy = anchorY + oy;
        let ok = true;
        let hasRoad = !hasAnyRoad;
        for (let dy = 0; dy < UNION_H && ok; dy++) {
          for (let dx = 0; dx < UNION_W && ok; dx++) {
            if (!inBounds(ux + dx, uy + dy)) {
              ok = false;
              break;
            }
            const ti = idxOf(ux + dx, uy + dy);
            if (
              zoneArr[ti] === 0 ||
              zoneArr[ti] === 5 ||
              roadTierArr[ti] > 0 ||
              airportTileSet.has(ti) ||
              universityTileSet.has(ti) ||
              portTileSet.has(ti)
            ) {
              ok = false;
              break;
            }
            if (hasAnyRoad && !hasRoad) {
              for (const [rx, ry] of BFS_DIRS) {
                const nx = ux + dx + rx;
                const ny = uy + dy + ry;
                if (inBounds(nx, ny)) {
                  const rt = roadTierArr[idxOf(nx, ny)];
                  if (rt >= 1 && rt <= 4) hasRoad = true;
                }
              }
            }
          }
        }
        // In pre-road mode, ensure east/west throat tiles are also clear of water/islands
        if (ok && !hasAnyRoad) {
          const ty = uy + 1;
          for (let tx = ux - 6; tx <= ux + UNION_W + 5; tx++) {
            if (!inBounds(tx, ty)) continue;
            const zi = zoneArr[idxOf(tx, ty)];
            if (zi === 5) {
              ok = false;
              break;
            }
          }
        }
        if (ok && hasRoad) {
          unionOrigin = { x: ux, y: uy };
        }
      }
    }
  }
  if (!unionOrigin) {
    const fb = findNonRoadParcel(buf, dtX + 4, dtY + 4, [], 2, false, hasAnyRoad, false);
    unionOrigin = {
      x: Math.max(2, Math.min(GRID_W - UNION_W - 2, fb.x)),
      y: Math.max(2, Math.min(GRID_H - UNION_H - 2, fb.y)),
    };
  }
  const unionRect = { x: unionOrigin.x, y: unionOrigin.y, w: UNION_W, h: UNION_H };
  for (let dy = 0; dy < UNION_H; dy++) {
    for (let dx = 0; dx < UNION_W; dx++) {
      if (inBounds(unionRect.x + dx, unionRect.y + dy)) {
        const ui = idxOf(unionRect.x + dx, unionRect.y + dy);
        zoneArr[ui] = 6;
        densityArr[ui] = 3;
      }
    }
  }
  const unionWestTile = { x: unionRect.x, y: unionRect.y + 1 };
  const unionSpot = { x: unionRect.x + 1, y: unionRect.y + 1 };
  const unionEastTile = { x: Math.min(GRID_W - 2, unionRect.x + 2), y: unionRect.y + 1 };
  const pickHorizThroatX = (startX: number, stepDir: -1 | 1, ty: number): number => {
    for (let s = 0; s <= 4; s++) {
      const cx = Math.max(4, Math.min(GRID_W - 5, startX + stepDir * s));
      if (zoneArr[idxOf(cx, ty)] !== 0) return cx;
    }
    return Math.max(4, Math.min(GRID_W - 5, startX));
  };
  const westThroatX = pickHorizThroatX(unionRect.x - 6, 1, unionSpot.y);
  const eastThroatX = pickHorizThroatX(unionRect.x + UNION_W + 5, -1, unionSpot.y);
  const westThroat = { x: westThroatX, y: unionSpot.y };
  const eastThroat = { x: eastThroatX, y: unionSpot.y };

  if (reservationMask) {
    const { mask, stubs } = ensureReservationState(buf);
    markRectOnMask(mask, unionRect.x, unionRect.y, UNION_W, UNION_H, MASK_MACRO_HARD | MASK_RAIL_STATION);
    for (let tx = westThroat.x; tx <= eastThroat.x; tx++) {
      if (inBounds(tx, unionSpot.y)) {
        mask[idxOf(tx, unionSpot.y)] |= MASK_RAIL_CORRIDOR;
      }
    }
    if (inBounds(unionSpot.x, unionRect.y - 1)) {
      stubs.push({
        id: 'union_hub_north_frontage',
        source: 'union_hub',
        x: unionSpot.x,
        y: unionRect.y - 1,
        dirX: 0,
        dirY: -1,
        axis: 'H',
        tier: 4,
      });
    }
  }

  pois.push({
    x: unionRect.x,
    y: unionRect.y,
    rect: unionRect,
    type: 'union_hub',
    name: unionName,
    icon: '🚆',
    weight: 100,
    shiftPattern: 'commuter',
  });

  return {
    unionName,
    unionRect,
    unionSpot,
    unionWestTile,
    unionEastTile,
    westThroat,
    eastThroat,
  };
}
