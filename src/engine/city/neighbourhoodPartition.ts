import { GRID_H, GRID_W } from '../../types/game';
import { idxOf } from './genHelpers';

export {
  type AtomicBlock,
  type LandmarkProtectInput,
  tileFootprintWeight,
  getTargetFootprint,
  extractIslandComponents,
  splitLargeParcel,
  buildMainlandAtomicBlocks,
} from './neighbourhoodBlocks';
export { mergeBlocksIntoWards } from './neighbourhoodMerge';

/**
 * Splits 2-tile divided arterials (Tier 3/4) cleanly along their median whenever opposite
 * sides belong to different wards, preventing the ward seam from hugging an outer curb.
 */
export function alignDividedRoadBorders(
  wardArr: Int32Array | number[],
  zoneArr: number[],
  roadTierArr: number[]
): void {
  const isDiv = (rt: number) => rt === 3 || rt === 4;

  // Vertical carriageway pairs along horizontal divided arterials
  for (let y = 1; y < GRID_H - 2; y++) {
    for (let x = 0; x < GRID_W; x++) {
      const i0 = idxOf(x, y);
      const i1 = idxOf(x, y + 1);
      if (zoneArr[i0] === 0 || zoneArr[i1] === 0) continue;
      const rt = roadTierArr[i0];
      if (!isDiv(rt) || roadTierArr[i1] !== rt) continue;
      if (roadTierArr[idxOf(x, y - 1)] === rt || roadTierArr[idxOf(x, y + 2)] === rt) continue;

      const wNorth = wardArr[idxOf(x, y - 1)];
      const wSouth = wardArr[idxOf(x, y + 2)];
      if (wNorth >= 0 && wSouth >= 0 && wNorth !== wSouth) {
        wardArr[i0] = wNorth;
        wardArr[i1] = wSouth;
      }
    }
  }

  // Horizontal carriageway pairs along vertical divided arterials
  for (let y = 0; y < GRID_H; y++) {
    for (let x = 1; x < GRID_W - 2; x++) {
      const i0 = idxOf(x, y);
      const i1 = idxOf(x + 1, y);
      if (zoneArr[i0] === 0 || zoneArr[i1] === 0) continue;
      const rt = roadTierArr[i0];
      if (!isDiv(rt) || roadTierArr[i1] !== rt) continue;
      if (roadTierArr[idxOf(x - 1, y)] === rt || roadTierArr[idxOf(x + 2, y)] === rt) continue;

      const wWest = wardArr[idxOf(x - 1, y)];
      const wEast = wardArr[idxOf(x + 2, y)];
      if (wWest >= 0 && wEast >= 0 && wWest !== wEast) {
        wardArr[i0] = wWest;
        wardArr[i1] = wEast;
      }
    }
  }

  // Carry horizontal/vertical seams straight across 1-6 tile highway or major intersection boxes
  // (e.g. a 2-tile divided arterial crossing a 4-lane Tier 5 highway where sideways fill splits lanes).
  const isCrossH = (x: number, y: number) => {
    const i0 = idxOf(x, y);
    const i1 = idxOf(x, y + 1);
    if (zoneArr[i0] === 0 || zoneArr[i1] === 0) return false;
    if (roadTierArr[i0] < 3 || roadTierArr[i1] < 3) return false;
    return (
      roadTierArr[i0] === 5 ||
      roadTierArr[i1] === 5 ||
      (y > 0 && y + 2 < GRID_H && roadTierArr[idxOf(x, y - 1)] >= 3 && roadTierArr[idxOf(x, y + 2)] >= 3)
    );
  };

  for (let y = 1; y < GRID_H - 2; y++) {
    let x = 1;
    while (x < GRID_W - 1) {
      if (!isCrossH(x, y)) {
        x++;
        continue;
      }
      let end = x;
      while (end < GRID_W - 1 && end - x < 8 && isCrossH(end, y)) {
        end++;
      }
      const span = end - x;
      if (span >= 1 && span <= 8 && x > 0 && end < GRID_W) {
        const wNLeft = wardArr[idxOf(x - 1, y)];
        const wSLeft = wardArr[idxOf(x - 1, y + 1)];
        const wNRight = wardArr[idxOf(end, y)];
        const wSRight = wardArr[idxOf(end, y + 1)];
        if (wNLeft >= 0 && wSLeft >= 0 && wNRight >= 0 && wSRight >= 0) {
          const mid = x + Math.floor(span / 2);
          if (wNLeft !== wSLeft && wNLeft === wNRight && wSLeft === wSRight) {
            for (let cx = x; cx < end; cx++) {
              wardArr[idxOf(cx, y)] = wNLeft;
              wardArr[idxOf(cx, y + 1)] = wSLeft;
            }
          } else if (
            wSLeft === wSRight &&
            wNLeft !== wNRight &&
            wNLeft !== wSLeft &&
            wNRight !== wSLeft
          ) {
            for (let cx = x; cx < end; cx++) {
              wardArr[idxOf(cx, y)] = cx < mid ? wNLeft : wNRight;
              wardArr[idxOf(cx, y + 1)] = wSLeft;
            }
          } else if (
            wNLeft === wNRight &&
            wSLeft !== wSRight &&
            wSLeft !== wNLeft &&
            wSRight !== wNLeft
          ) {
            for (let cx = x; cx < end; cx++) {
              wardArr[idxOf(cx, y)] = wNLeft;
              wardArr[idxOf(cx, y + 1)] = cx < mid ? wSLeft : wSRight;
            }
          } else if (wNLeft !== wSLeft && wNRight !== wSRight) {
            for (let cx = x; cx < end; cx++) {
              wardArr[idxOf(cx, y)] = cx < mid ? wNLeft : wNRight;
              wardArr[idxOf(cx, y + 1)] = cx < mid ? wSLeft : wSRight;
            }
          }
        }
      }
      x = Math.max(end, x + 1);
    }
  }

  const isCrossV = (x: number, y: number) => {
    const i0 = idxOf(x, y);
    const i1 = idxOf(x + 1, y);
    if (zoneArr[i0] === 0 || zoneArr[i1] === 0) return false;
    if (roadTierArr[i0] < 3 || roadTierArr[i1] < 3) return false;
    return (
      roadTierArr[i0] === 5 ||
      roadTierArr[i1] === 5 ||
      (x > 0 && x + 2 < GRID_W && roadTierArr[idxOf(x - 1, y)] >= 3 && roadTierArr[idxOf(x + 2, y)] >= 3)
    );
  };

  for (let x = 1; x < GRID_W - 2; x++) {
    let y = 1;
    while (y < GRID_H - 1) {
      if (!isCrossV(x, y)) {
        y++;
        continue;
      }
      let end = y;
      while (end < GRID_H - 1 && end - y < 8 && isCrossV(x, end)) {
        end++;
      }
      const span = end - y;
      if (span >= 1 && span <= 8 && y > 0 && end < GRID_H) {
        const wWTop = wardArr[idxOf(x, y - 1)];
        const wETop = wardArr[idxOf(x + 1, y - 1)];
        const wWBot = wardArr[idxOf(x, end)];
        const wEBot = wardArr[idxOf(x + 1, end)];
        if (wWTop >= 0 && wETop >= 0 && wWBot >= 0 && wEBot >= 0) {
          const mid = y + Math.floor(span / 2);
          if (wWTop !== wETop && wWTop === wWBot && wETop === wEBot) {
            for (let cy = y; cy < end; cy++) {
              wardArr[idxOf(x, cy)] = wWTop;
              wardArr[idxOf(x + 1, cy)] = wETop;
            }
          } else if (
            wETop === wEBot &&
            wWTop !== wWBot &&
            wWTop !== wETop &&
            wWBot !== wETop
          ) {
            for (let cy = y; cy < end; cy++) {
              wardArr[idxOf(x, cy)] = cy < mid ? wWTop : wWBot;
              wardArr[idxOf(x + 1, cy)] = wETop;
            }
          } else if (
            wWTop === wWBot &&
            wETop !== wEBot &&
            wETop !== wWTop &&
            wEBot !== wWTop
          ) {
            for (let cy = y; cy < end; cy++) {
              wardArr[idxOf(x, cy)] = wWTop;
              wardArr[idxOf(x + 1, cy)] = cy < mid ? wETop : wEBot;
            }
          } else if (wWTop !== wETop && wWBot !== wEBot) {
            for (let cy = y; cy < end; cy++) {
              wardArr[idxOf(x, cy)] = cy < mid ? wWTop : wWBot;
              wardArr[idxOf(x + 1, cy)] = cy < mid ? wETop : wEBot;
            }
          }
        }
      }
      y = Math.max(end, y + 1);
    }
  }
}
