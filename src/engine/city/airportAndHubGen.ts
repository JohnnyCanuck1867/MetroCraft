import {
  GRID_W,
  GRID_H,
  POI,
  TileCoord,
  UNION_HUB_NAMES,
} from '../../types/game';
import {
  BFS_DIRS,
  CityGridBuffers,
  findNonRoadParcel,
  idxOf,
  inBounds,
} from './genHelpers';
import { UnionPlacementInfo } from './regionalRailGen';

export {
  checkAirportClearway,
  getAirportClearwayZoneAt,
  placeAirportComplex,
} from './airportGen';

export function placeUnionHub(buf: CityGridBuffers, pois: POI[]): UnionPlacementInfo {
  const { rng, dtX, dtY, zoneArr, densityArr, roadTierArr, airportTileSet, universityTileSet, portTileSet } = buf;
  const unionName = UNION_HUB_NAMES[Math.floor(rng() * UNION_HUB_NAMES.length)];

  const UNION_W = 3;
  const UNION_H = 2;
  let unionOrigin: TileCoord | null = null;
  for (let r = 0; r <= 20 && !unionOrigin; r++) {
    for (let oy = -r; oy <= r && !unionOrigin; oy++) {
      for (let ox = -r; ox <= r && !unionOrigin; ox++) {
        if (Math.max(Math.abs(ox), Math.abs(oy)) !== r) continue;
        const ux = dtX + 3 + ox;
        const uy = dtY + 3 + oy;
        let ok = true;
        let hasRoad = false;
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
        if (ok && hasRoad) {
          unionOrigin = { x: ux, y: uy };
        }
      }
    }
  }
  if (!unionOrigin) {
    const fb = findNonRoadParcel(buf, dtX + 4, dtY + 4, [], 2, false, true, false);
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
  const pickOffRoadThroatY = (tx: number, baseY: number): number => {
    for (const dy of [0, -1, 1, -2, 2, -3, 3]) {
      const cy = Math.max(4, Math.min(GRID_H - 28, baseY + dy));
      if (!inBounds(tx, cy)) continue;
      const ci = idxOf(tx, cy);
      if (zoneArr[ci] !== 0 && roadTierArr[ci] === 0) return cy;
    }
    return baseY;
  };
  const westThroatX = Math.max(4, unionRect.x - 6);
  const eastThroatX = Math.min(GRID_W - 5, unionRect.x + UNION_W + 5);
  const westThroat = { x: westThroatX, y: pickOffRoadThroatY(westThroatX, unionRect.y + 1) };
  const eastThroat = { x: eastThroatX, y: pickOffRoadThroatY(eastThroatX, unionRect.y + 1) };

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
