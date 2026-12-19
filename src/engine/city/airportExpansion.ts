import {
  AirportExpansionPlan,
  GRID_H,
  GRID_W,
  GameState,
  TileCoord,
  TileRect,
} from '../../types/game';
import { getRunwayRects, getTerminalRects } from './airportClearway';
import { idxOf, inBounds } from './genHelpers';

/**
 * Plans a rare Urban Evolution Airport Expansion (adding a parallel/staggered runway
 * and optional concourse wing) without overlapping water, parks, highways, RR ROW,
 * or protected transit facilities.
 */
export function findAirportExpansionPlan(
  st: GameState,
  rng: () => number,
  hardProtectedTiles: Set<number>
): { rect: TileRect; plan: AirportExpansionPlan } | null {
  const airport = st.airportComplex;
  if (!airport || airport.expanded) return null;

  const existingRunways = getRunwayRects(airport);
  if (existingRunways.length >= 3) return null;

  const ori = airport.orientation ?? (airport.runwayRect.w >= airport.runwayRect.h ? 'H' : 'V');
  const rw0 = existingRunways[0];

  const airportOccupied = new Set<number>();
  for (const t of airport.tiles) {
    if (inBounds(t.x, t.y)) airportOccupied.add(idxOf(t.x, t.y));
  }
  for (const t of airport.parkwayTiles || []) {
    if (inBounds(t.x, t.y)) airportOccupied.add(idxOf(t.x, t.y));
  }
  for (const t of airport.curbLoopTiles || []) {
    if (inBounds(t.x, t.y)) airportOccupied.add(idxOf(t.x, t.y));
  }

  const canUseRect = (r: TileRect, maxRoadOverwrite: number): boolean => {
    if (r.x < 4 || r.y < 4 || r.x + r.w > GRID_W - 4 || r.y + r.h > GRID_H - 4) {
      return false;
    }
    let roadCount = 0;
    for (let cy = r.y; cy < r.y + r.h; cy++) {
      for (let cx = r.x; cx < r.x + r.w; cx++) {
        const ti = idxOf(cx, cy);
        const z = st.zoneArr[ti];
        if (z === 0 || z === 5 || z === 6) return false;
        if (st.regionalRowArr[ti] > 0) return false;
        if (st.roadTierArr[ti] >= 3) return false;
        if (hardProtectedTiles.has(ti) || airportOccupied.has(ti)) return false;
        if (st.roadTierArr[ti] > 0) roadCount++;
      }
    }
    return roadCount <= maxRoadOverwrite;
  };

  const endsClear = (r: TileRect): boolean => {
    const isH = r.w >= r.h;
    for (let step = 1; step <= 5; step++) {
      const checks = isH
        ? [
            { x: r.x - step, y: r.y + 1 },
            { x: r.x + r.w - 1 + step, y: r.y + 1 },
          ]
        : [
            { x: r.x + 1, y: r.y - step },
            { x: r.x + 1, y: r.y + r.h - 1 + step },
          ];
      for (const c of checks) {
        if (!inBounds(c.x, c.y)) return false;
        const ci = idxOf(c.x, c.y);
        if (st.zoneArr[ci] === 0 || st.roadTierArr[ci] >= 5) return false;
      }
    }
    return true;
  };

  const term0 = getTerminalRects(airport)[0];
  const rwCenterCoord = ori === 'H' ? rw0.y + rw0.h / 2 : rw0.x + rw0.w / 2;
  const termCenterCoord = ori === 'H' ? term0.y + term0.h / 2 : term0.x + term0.w / 2;
  const primaryOffsets =
    termCenterCoord < rwCenterCoord
      ? [-7, -8, -6, 6, 7, -5, 5]
      : [7, 8, 6, -6, -7, 5, -5];
  const shiftOffsets = rng() < 0.5 ? [0, 3, -3] : [3, -3, 0];

  for (const off of primaryOffsets) {
    for (const shift of shiftOffsets) {
      const newRunwayRect: TileRect =
        ori === 'H'
          ? { x: rw0.x + shift, y: rw0.y + off, w: 12, h: 3 }
          : { x: rw0.x + off, y: rw0.y + shift, w: 3, h: 12 };

      if (!canUseRect(newRunwayRect, 6) || !endsClear(newRunwayRect)) continue;

      let newTerminalRect: TileRect | undefined;
      let newAnchor: TileCoord | undefined;

      const termCandidates: TileRect[] =
        ori === 'H'
          ? [
              {
                x: newRunwayRect.x + 2,
                y: off > 0 ? newRunwayRect.y - 3 : newRunwayRect.y + newRunwayRect.h,
                w: 4,
                h: 3,
              },
              {
                x: newRunwayRect.x + 6,
                y: off > 0 ? newRunwayRect.y - 3 : newRunwayRect.y + newRunwayRect.h,
                w: 4,
                h: 3,
              },
            ]
          : [
              {
                x: off > 0 ? newRunwayRect.x - 3 : newRunwayRect.x + newRunwayRect.w,
                y: newRunwayRect.y + 2,
                w: 3,
                h: 4,
              },
              {
                x: off > 0 ? newRunwayRect.x - 3 : newRunwayRect.x + newRunwayRect.w,
                y: newRunwayRect.y + 6,
                w: 3,
                h: 4,
              },
            ];

      for (const tc of termCandidates) {
        if (canUseRect(tc, 4)) {
          newTerminalRect = tc;
          newAnchor = {
            x: tc.x + Math.floor(tc.w / 2),
            y: tc.y + Math.floor(tc.h / 2),
          };
          break;
        }
      }

      const newTiles: TileCoord[] = [];
      const seen = new Set<number>();
      for (const rect of newTerminalRect ? [newRunwayRect, newTerminalRect] : [newRunwayRect]) {
        for (let cy = rect.y; cy < rect.y + rect.h; cy++) {
          for (let cx = rect.x; cx < rect.x + rect.w; cx++) {
            const ti = idxOf(cx, cy);
            if (!seen.has(ti)) {
              seen.add(ti);
              newTiles.push({ x: cx, y: cy });
            }
          }
        }
      }

      let minX = GRID_W;
      let minY = GRID_H;
      let maxX = 0;
      let maxY = 0;
      for (const t of newTiles) {
        if (t.x < minX) minX = t.x;
        if (t.y < minY) minY = t.y;
        if (t.x > maxX) maxX = t.x;
        if (t.y > maxY) maxY = t.y;
      }

      const padX0 = Math.max(2, minX - 1);
      const padY0 = Math.max(2, minY - 1);
      const padX1 = Math.min(GRID_W - 3, maxX + 1);
      const padY1 = Math.min(GRID_H - 3, maxY + 1);

      return {
        rect: { x: padX0, y: padY0, w: padX1 - padX0 + 1, h: padY1 - padY0 + 1 },
        plan: {
          newRunwayRect,
          newTerminalRect,
          newTiles,
          newAnchor,
        },
      };
    }
  }

  return null;
}
