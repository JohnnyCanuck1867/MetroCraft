import {
  GRID_H,
  GRID_W,
  POI,
  TileCoord,
  TileRect,
  isSurfaceRoadTier,
} from '../../types/game';
import {
  BFS_DIRS,
  CityGridBuffers,
  idxOf,
  inBounds,
  markAxis,
  pruneDeadEndStreets,
  recomputeSurfaceRoadAxes,
} from './genHelpers';
import {
  MASK_CLEARWAY,
  MASK_MACRO_FRONTAGE,
  MASK_MACRO_HARD,
  MASK_RAIL_CORRIDOR,
  MASK_RAIL_STATION,
  MASK_SUPER_PARCEL,
  ensureReservationState,
  hasMaskFlag,
  isPlannedHighwayTile,
  markRectOnMask,
} from './macroReservation';

function simplifyFootpath(pts: TileCoord[]): TileCoord[] {
  if (pts.length <= 2) return pts;
  const out: TileCoord[] = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const prev = out[out.length - 1];
    const curr = pts[i];
    const next = pts[i + 1];
    const dx1 = Math.sign(curr.x - prev.x);
    const dy1 = Math.sign(curr.y - prev.y);
    const dx2 = Math.sign(next.x - curr.x);
    const dy2 = Math.sign(next.y - curr.y);
    if (dx1 !== dx2 || dy1 !== dy2) {
      out.push(curr);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

function buildPoiOccupiedSet(pois: POI[]): Set<number> {
  const occupied = new Set<number>();
  for (const p of pois) {
    if (p.tiles?.length) {
      for (const t of p.tiles) occupied.add(idxOf(t.x, t.y));
    } else if (p.rect) {
      for (let dy = 0; dy < p.rect.h; dy++) {
        for (let dx = 0; dx < p.rect.w; dx++) {
          occupied.add(idxOf(p.rect.x + dx, p.rect.y + dy));
        }
      }
    } else {
      occupied.add(idxOf(p.x, p.y));
    }
    if (p.waterRect) {
      for (let dy = 0; dy < p.waterRect.h; dy++) {
        for (let dx = 0; dx < p.waterRect.w; dx++) {
          occupied.add(idxOf(p.waterRect.x + dx, p.waterRect.y + dy));
        }
      }
    }
  }
  return occupied;
}

function isMarinaTileBlocked(buf: CityGridBuffers, poiOccupiedSet: Set<number>, tx: number, ty: number): boolean {
  if (!inBounds(tx, ty)) return true;
  const ti = idxOf(tx, ty);
  return (
    poiOccupiedSet.has(ti) ||
    (buf.regionalRowArr[ti] ?? 0) > 0 ||
    isPlannedHighwayTile(buf, tx, ty) ||
    buf.airportTileSet.has(ti) ||
    Boolean(buf.airportClearwaySet?.has(ti)) ||
    buf.universityTileSet.has(ti) ||
    buf.portTileSet.has(ti) ||
    hasMaskFlag(
      buf.reservationMask,
      ti,
      MASK_MACRO_HARD | MASK_CLEARWAY | MASK_RAIL_CORRIDOR | MASK_RAIL_STATION | MASK_SUPER_PARCEL
    )
  );
}

function findTier2Spur(
  buf: CityGridBuffers,
  poiOccupiedSet: Set<number>,
  rect: TileRect,
  minTier: number,
  maxLen: number
): number[] | null {
  const { zoneArr, roadTierArr, islandTileSet } = buf;
  const inside = new Set<number>();
  for (let dy = 0; dy < rect.h; dy++) {
    for (let dx = 0; dx < rect.w; dx++) {
      inside.add(idxOf(rect.x + dx, rect.y + dy));
    }
  }
  const starts: number[] = [];
  const parent = new Map<number, number>();
  for (let dy = -1; dy <= rect.h; dy++) {
    for (let dx = -1; dx <= rect.w; dx++) {
      if (dx >= 0 && dx < rect.w && dy >= 0 && dy < rect.h) continue;
      if ((dx < 0 || dx >= rect.w) && (dy < 0 || dy >= rect.h)) continue;
      const nx = rect.x + dx;
      const ny = rect.y + dy;
      if (!inBounds(nx, ny)) continue;
      const ni = idxOf(nx, ny);
      if (zoneArr[ni] === 0 || islandTileSet.has(ni)) continue;
      const rt = roadTierArr[ni];
      if (isSurfaceRoadTier(rt) && rt >= minTier) return [];
      if (rt <= 1 && !isMarinaTileBlocked(buf, poiOccupiedSet, nx, ny)) {
        starts.push(ni);
        parent.set(ni, -1);
      }
    }
  }
  const q = [...starts];
  let head = 0;
  while (head < q.length && head < 280) {
    const ci = q[head++];
    const cx = ci % GRID_W;
    const cy = Math.floor(ci / GRID_W);
    for (const [ddx, ddy] of BFS_DIRS) {
      const nx = cx + ddx;
      const ny = cy + ddy;
      if (!inBounds(nx, ny)) continue;
      const ni = idxOf(nx, ny);
      if (inside.has(ni) || parent.has(ni) || islandTileSet.has(ni)) continue;
      const rt = roadTierArr[ni];
      if (isSurfaceRoadTier(rt) && rt >= minTier) {
        const path: number[] = [];
        let cur: number | undefined = ci;
        while (cur !== undefined && cur !== -1) {
          path.push(cur);
          cur = parent.get(cur);
        }
        return path.length <= maxLen ? path : null;
      }
      if (
        zoneArr[ni] === 0 ||
        zoneArr[ni] === 5 ||
        zoneArr[ni] === 6 ||
        rt >= 5 ||
        isMarinaTileBlocked(buf, poiOccupiedSet, nx, ny)
      ) {
        continue;
      }
      parent.set(ni, ci);
      q.push(ni);
    }
  }
  return null;
}

export function placeLakeshoreMarina(
  buf: CityGridBuffers,
  pois: POI[],
  existingOccupiedSet?: Set<number>
): void {
  if (pois.some((p) => p.type === 'marina')) return;
  const { zoneArr, densityArr, roadTierArr, roadAxisArr, roadGradeArr, islandTileSet, reservationMask } = buf;
  const hasAnyRoad = buf.isPreRoadPhase
    ? false
    : !reservationMask || roadTierArr.some((t) => isSurfaceRoadTier(t));
  const poiOccupiedSet = existingOccupiedSet ?? buildPoiOccupiedSet(pois);

  const marinaW = 4;
  const marinaH = buf.rng() < 0.5 ? 4 : 5;
  const marinaLandRows = 2;

  let bestMarina: { x: number; y: number; spur: number[]; score: number } | null = null;
  for (let my = Math.floor(GRID_H * 0.68); my <= GRID_H - marinaH - 4; my++) {
    for (let mx = 16; mx <= GRID_W - marinaW - 16; mx++) {
      let ok = true;
      for (let dy = 0; dy < marinaH && ok; dy++) {
        for (let dx = 0; dx < marinaW; dx++) {
          const tx = mx + dx;
          const ty = my + dy;
          const ti = idxOf(tx, ty);
          if (islandTileSet.has(ti)) {
            ok = false;
            break;
          }
          if (dy < marinaLandRows) {
            if (zoneArr[ti] === 0 || zoneArr[ti] === 5 || zoneArr[ti] === 6) {
              ok = false;
              break;
            }
            if (roadTierArr[ti] >= 2 || isMarinaTileBlocked(buf, poiOccupiedSet, tx, ty)) {
              ok = false;
              break;
            }
          } else if (zoneArr[ti] !== 0 || poiOccupiedSet.has(ti)) {
            ok = false;
            break;
          }
        }
      }
      if (!ok) continue;

      let southOpen = true;
      for (let dx = 0; dx < marinaW; dx++) {
        const sy = my + marinaH;
        if (!inBounds(mx + dx, sy) || zoneArr[idxOf(mx + dx, sy)] !== 0) {
          southOpen = false;
          break;
        }
      }
      if (!southOpen) continue;

      const tooClosePoi = pois.some((p) => {
        if (p.type === 'port_harbour') return Math.hypot(p.x - (mx + 2), p.y - (my + 1)) < 16;
        if (p.type === 'ferry_terminal') return Math.hypot(p.x - (mx + 2), p.y - (my + 1)) < 12;
        return Math.hypot(p.x - (mx + 2), p.y - (my + 1)) < 9;
      });
      if (tooClosePoi) continue;

      const landRect: TileRect = { x: mx, y: my, w: marinaW, h: marinaLandRows };
      const spur = hasAnyRoad
        ? findTier2Spur(buf, poiOccupiedSet, landRect, 2, 7)
        : !isMarinaTileBlocked(buf, poiOccupiedSet, mx + 1, my - 1) && zoneArr[idxOf(mx + 1, my - 1)] !== 0
        ? []
        : null;
      if (!spur) continue;

      const distCenter = Math.abs(mx - buf.dtX);
      const score = 120 - spur.length * 10 - distCenter * 0.45 + (buf.rng() - 0.5) * 8;
      if (!bestMarina || score > bestMarina.score) {
        bestMarina = { x: mx, y: my, spur, score };
      }
    }
  }

  if (bestMarina) {
    const { x: mx, y: my, spur } = bestMarina;
    const landTiles: TileCoord[] = [];
    let clearedLocal = false;
    for (let dy = 0; dy < marinaLandRows; dy++) {
      for (let dx = 0; dx < marinaW; dx++) {
        const tx = mx + dx;
        const ty = my + dy;
        const ti = idxOf(tx, ty);
        if (roadTierArr[ti] === 1) {
          roadTierArr[ti] = 0;
          roadAxisArr[ti] = '';
          roadGradeArr[ti] = 0;
          clearedLocal = true;
        }
        zoneArr[ti] = 6;
        densityArr[ti] = 2;
        landTiles.push({ x: tx, y: ty });
        poiOccupiedSet.add(ti);
      }
    }
    for (const si of spur) {
      if (roadTierArr[si] < 2) {
        roadTierArr[si] = 2;
        roadGradeArr[si] = 0;
        zoneArr[si] = 1;
        densityArr[si] = 0;
      }
      buf.portFrontageSet.add(si);
      if (reservationMask) {
        reservationMask[si] |= MASK_MACRO_FRONTAGE;
      }
    }
    if (clearedLocal || spur.length > 0) {
      pruneDeadEndStreets(buf);
      recomputeSurfaceRoadAxes(buf);
    }
    if (reservationMask) {
      const { mask, stubs } = ensureReservationState(buf);
      markRectOnMask(mask, mx, my, marinaW, marinaLandRows, MASK_MACRO_HARD);
      if (!hasAnyRoad && inBounds(mx + 1, my - 1)) {
        const mi = idxOf(mx + 1, my - 1);
        if (zoneArr[mi] !== 0 && zoneArr[mi] !== 5) {
          if (roadTierArr[mi] < 2) roadTierArr[mi] = 2;
          markAxis(roadAxisArr, mi, 'V');
          buf.portFrontageSet.add(mi);
          mask[mi] |= MASK_MACRO_FRONTAGE;
          stubs.push({
            id: `marina_access_${mx}_${my}`,
            source: 'marina',
            x: mx + 1,
            y: my - 1,
            dirX: 0,
            dirY: -1,
            axis: 'V',
            tier: 2,
            protectAsPortFrontage: true,
          });
        }
      }
    }

    pois.push({
      x: mx + 1,
      y: my + 1,
      rect: { x: mx, y: my, w: marinaW, h: marinaH },
      waterRect: { x: mx, y: my + marinaLandRows, w: marinaW, h: marinaH - marinaLandRows },
      tiles: landTiles,
      type: 'marina',
      name: buf.rng() < 0.5 ? 'Harbourview Yacht Club & Marina' : 'Lakeshore Marina & Yacht Club',
      icon: '⛵',
      weight: 66,
      shiftPattern: 'weekend',
    });
  }
}

export function placeBeachesMarinaAndIslandLife(
  buf: CityGridBuffers,
  pois: POI[],
  ferryTerminals: { x: number; y: number; name: string }[],
  anchorParks: { x: number; y: number; w: number; h: number }[] = []
): {
  beachTiles: TileCoord[];
  islandTiles: TileCoord[];
  footpathPolylines: TileCoord[][];
} {
  const { zoneArr, densityArr, roadTierArr, roadGradeArr, islandTileSet } = buf;

  const beachTiles: TileCoord[] = [];
  const islandTiles: TileCoord[] = [];
  const footpathPolylines: TileCoord[][] = [];

  for (const ti of islandTileSet) {
    islandTiles.push({ x: ti % GRID_W, y: Math.floor(ti / GRID_W) });
  }

  const poiOccupiedSet = buildPoiOccupiedSet(pois);
  const registerPoiFootprint = (p: POI) => {
    for (const ti of buildPoiOccupiedSet([p])) poiOccupiedSet.add(ti);
  };
  const isReservedOrBlocked = (tx: number, ty: number): boolean =>
    isMarinaTileBlocked(buf, poiOccupiedSet, tx, ty);

  // Connected island components sorted largest-first
  const islandComps: TileCoord[][] = [];
  const seenIsl = new Set<number>();
  for (const ti of islandTileSet) {
    if (seenIsl.has(ti)) continue;
    const q = [ti];
    seenIsl.add(ti);
    const comp: TileCoord[] = [];
    let head = 0;
    while (head < q.length) {
      const ci = q[head++];
      const cx = ci % GRID_W;
      const cy = Math.floor(ci / GRID_W);
      comp.push({ x: cx, y: cy });
      for (const [dx, dy] of BFS_DIRS) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (!inBounds(nx, ny)) continue;
        const ni = idxOf(nx, ny);
        if (islandTileSet.has(ni) && !seenIsl.has(ni)) {
          seenIsl.add(ni);
          q.push(ni);
        }
      }
    }
    islandComps.push(comp);
  }
  islandComps.sort((a, b) => b.length - a.length);

  // Measure urban tile count for subtle island POI scaling
  let urbanTilesCount = 0;
  for (let i = 0; i < zoneArr.length; i++) {
    if (zoneArr[i] >= 2 && zoneArr[i] <= 4) urbanTilesCount++;
  }

  // 1. Mainland Lakeshore Marina / Yacht Club (if not already reserved in Phase 1A)
  placeLakeshoreMarina(buf, pois, poiOccupiedSet);
  const marinaPoi = pois.find((p) => p.type === 'marina');
  if (marinaPoi && marinaPoi.rect) {
    const landRect: TileRect = {
      x: marinaPoi.rect.x,
      y: marinaPoi.rect.y,
      w: marinaPoi.rect.w,
      h: Math.min(2, marinaPoi.rect.h),
    };
    const spur =
      findTier2Spur(buf, poiOccupiedSet, landRect, 2, 12) ??
      findTier2Spur(buf, poiOccupiedSet, landRect, 1, 14);
    if (spur && spur.length > 0) {
      for (const si of spur) {
        if (roadTierArr[si] < 2) {
          roadTierArr[si] = 2;
          roadGradeArr[si] = 0;
          zoneArr[si] = 1;
          densityArr[si] = 0;
        }
        buf.portFrontageSet.add(si);
        if (buf.reservationMask) {
          buf.reservationMask[si] |= MASK_MACRO_FRONTAGE;
        }
      }
      recomputeSurfaceRoadAxes(buf);
    }
  }

  // =========================================================================
  // 2. Guaranteed Island Beach (1x4..7) + Mainland Cove Beaches (1..2 x 4..8, >= Tier 1 road)
  // =========================================================================
  const beachSet = new Set<number>();
  const primaryIslandBeachTiles: TileCoord[] = [];
  const mainlandBeachStrips: TileCoord[][] = [];

  if (islandComps.length > 0) {
    const mainComp = islandComps[0];
    const shoreCandidates = mainComp
      .filter((t) => {
        const ti = idxOf(t.x, t.y);
        if (poiOccupiedSet.has(ti)) return false;
        return inBounds(t.x, t.y + 1) && zoneArr[idxOf(t.x, t.y + 1)] === 0;
      })
      .sort((a, b) => a.x - b.x);

    // Pick longest contiguous x-run along the outer south beach face
    let bestRun: TileCoord[] = [];
    let curRun: TileCoord[] = [];
    for (const pt of shoreCandidates) {
      if (
        curRun.length === 0 ||
        (Math.abs(pt.x - curRun[curRun.length - 1].x) === 1 &&
          Math.abs(pt.y - curRun[curRun.length - 1].y) <= 1)
      ) {
        curRun.push(pt);
      } else {
        if (curRun.length > bestRun.length) bestRun = curRun;
        curRun = [pt];
      }
    }
    if (curRun.length > bestRun.length) bestRun = curRun;

    if (bestRun.length >= 2) {
      const capLen = Math.min(7, Math.max(4, bestRun.length));
      const trimmed =
        bestRun.length > capLen
          ? bestRun.slice(Math.floor((bestRun.length - capLen) / 2), Math.floor((bestRun.length - capLen) / 2) + capLen)
          : bestRun;
      for (const bt of trimmed) {
        const bti = idxOf(bt.x, bt.y);
        beachSet.add(bti);
        beachTiles.push(bt);
        primaryIslandBeachTiles.push(bt);
      }
      // Fill inland diagonal corner squares so curving island beaches stay 4-connected
      for (let k = 1; k < trimmed.length; k++) {
        const prev = trimmed[k - 1];
        const curr = trimmed[k];
        if (curr.y === prev.y) continue;
        const cornerX = curr.y > prev.y ? curr.x : prev.x;
        const yLo = Math.min(prev.y, curr.y);
        const yHi = Math.max(prev.y, curr.y);
        for (let cy = yLo; cy < yHi; cy++) {
          if (!inBounds(cornerX, cy)) continue;
          const ci = idxOf(cornerX, cy);
          if (
            !islandTileSet.has(ci) ||
            beachSet.has(ci) ||
            poiOccupiedSet.has(ci) ||
            roadTierArr[ci] > 0 ||
            zoneArr[ci] === 0 ||
            zoneArr[ci] === 6
          ) {
            continue;
          }
          const cornerPt = { x: cornerX, y: cy };
          beachSet.add(ci);
          beachTiles.push(cornerPt);
          primaryIslandBeachTiles.push(cornerPt);
        }
      }
    }
  }

  // Mainland Great Lake cove beaches (1-2 strips, 4..8 tiles long, min Tier 1 road access)
  const mainlandShoreCandidates: TileCoord[] = [];
  for (let x = 14; x < GRID_W - 14; x++) {
    for (let y = Math.floor(GRID_H * 0.64); y < GRID_H - 12; y++) {
      const ti = idxOf(x, y);
      if (islandTileSet.has(ti) || zoneArr[ti] === 0 || zoneArr[ti] === 6) continue;
      if (roadTierArr[ti] > 0 || isReservedOrBlocked(x, y)) continue;
      if (!inBounds(x, y + 1) || zoneArr[idxOf(x, y + 1)] !== 0) continue;
      // Verify Great Lake water continues southward (not river ravine edge)
      if (!inBounds(x, y + 2) || zoneArr[idxOf(x, y + 2)] !== 0) continue;
      // Require inland neighbor is land (not Tier 5 highway)
      if (inBounds(x, y - 1) && roadTierArr[idxOf(x, y - 1)] >= 5) continue;
      mainlandShoreCandidates.push({ x, y });
      break;
    }
  }

  // Group into contiguous shoreline runs of >= 4 tiles
  const shoreRuns: TileCoord[][] = [];
  let run: TileCoord[] = [];
  for (const pt of mainlandShoreCandidates) {
    if (
      run.length === 0 ||
      (pt.x - run[run.length - 1].x === 1 && Math.abs(pt.y - run[run.length - 1].y) <= 1)
    ) {
      run.push(pt);
    } else {
      if (run.length >= 4) shoreRuns.push(run);
      run = [pt];
    }
  }
  if (run.length >= 4) shoreRuns.push(run);

  // Pick up to 2 well-separated mainland beach coves
  const maxMainlandBeaches = buf.rng() < 0.72 ? 2 : 1;
  const chosenCenters: TileCoord[] = [];
  for (const sr of shoreRuns.sort((a, b) => b.length - a.length)) {
    if (mainlandBeachStrips.length >= maxMainlandBeaches) break;
    const len = Math.min(8, Math.max(4, sr.length));
    const offset = Math.floor((sr.length - len) / 2);
    const slice = sr.slice(offset, offset + len);
    const mid = slice[Math.floor(slice.length / 2)];

    if (
      pois.some((p) => Math.hypot(p.x - mid.x, p.y - mid.y) < 10) ||
      chosenCenters.some((c) => Math.hypot(c.x - mid.x, c.y - mid.y) < 26)
    ) {
      continue;
    }

    // Ensure min Tier 1 surface road touches inland side or link with a short Tier 1 lane
    let touchesRoad = false;
    for (const bt of slice) {
      for (const [dx, dy] of BFS_DIRS) {
        if (!inBounds(bt.x + dx, bt.y + dy)) continue;
        if (isSurfaceRoadTier(roadTierArr[idxOf(bt.x + dx, bt.y + dy)])) {
          touchesRoad = true;
          break;
        }
      }
      if (touchesRoad) break;
    }

    if (!touchesRoad) {
      const spur = findTier2Spur(buf, poiOccupiedSet, { x: mid.x, y: mid.y, w: 1, h: 1 }, 1, 6);
      if (!spur) continue;
      for (const si of spur) {
        if (roadTierArr[si] === 0) {
          roadTierArr[si] = 1;
          roadGradeArr[si] = 0;
          zoneArr[si] = 1;
          densityArr[si] = 0;
        }
      }
      if (spur.length > 0) {
        recomputeSurfaceRoadAxes(buf);
      }
    }

    for (const bt of slice) {
      const bti = idxOf(bt.x, bt.y);
      zoneArr[bti] = 5;
      densityArr[bti] = 0;
      beachSet.add(bti);
      beachTiles.push(bt);
    }
    // Fill inland diagonal corner squares on curving mainland beaches for continuous coverage
    for (let k = 1; k < slice.length; k++) {
      const prev = slice[k - 1];
      const curr = slice[k];
      if (curr.y === prev.y) continue;
      const cornerX = curr.y > prev.y ? curr.x : prev.x;
      const yLo = Math.min(prev.y, curr.y);
      const yHi = Math.max(prev.y, curr.y);
      for (let cy = yLo; cy < yHi; cy++) {
        if (!inBounds(cornerX, cy)) continue;
        const ci = idxOf(cornerX, cy);
        if (
          islandTileSet.has(ci) ||
          beachSet.has(ci) ||
          zoneArr[ci] === 0 ||
          zoneArr[ci] === 6 ||
          roadTierArr[ci] > 0 ||
          isReservedOrBlocked(cornerX, cy)
        ) {
          continue;
        }
        zoneArr[ci] = 5;
        densityArr[ci] = 0;
        beachSet.add(ci);
        beachTiles.push({ x: cornerX, y: cy });
      }
    }
    mainlandBeachStrips.push(slice);
    chosenCenters.push(mid);
  }

  // Optional Mainland Boardwalk Pavilion behind one of the wider mainland beaches
  let hasPlacedPavilion = false;
  if (mainlandBeachStrips.length > 0 && buf.rng() < 0.6) {
    const targetStrip = mainlandBeachStrips[0];
    const midIdx = Math.floor(targetStrip.length / 2);
    for (let k = Math.max(0, midIdx - 1); k <= Math.min(targetStrip.length - 2, midIdx + 1); k++) {
      const px = targetStrip[k].x;
      const py = targetStrip[k].y - 1;
      if (
        inBounds(px, py) &&
        inBounds(px + 1, py) &&
        !islandTileSet.has(idxOf(px, py)) &&
        !islandTileSet.has(idxOf(px + 1, py)) &&
        !beachSet.has(idxOf(px, py)) &&
        !beachSet.has(idxOf(px + 1, py)) &&
        zoneArr[idxOf(px, py)] !== 0 &&
        zoneArr[idxOf(px + 1, py)] !== 0 &&
        roadTierArr[idxOf(px, py)] === 0 &&
        roadTierArr[idxOf(px + 1, py)] === 0 &&
        !isReservedOrBlocked(px, py) &&
        !isReservedOrBlocked(px + 1, py)
      ) {
        zoneArr[idxOf(px, py)] = 6;
        zoneArr[idxOf(px + 1, py)] = 6;
        densityArr[idxOf(px, py)] = 2;
        densityArr[idxOf(px + 1, py)] = 2;
        const pavPoi: POI = {
          x: px,
          y: py,
          rect: { x: px, y: py, w: 2, h: 1 },
          type: 'beach_pavilion',
          name: 'Lakeshore Boardwalk Pavilion',
          icon: '🏖️',
          weight: 56,
          shiftPattern: 'weekend',
        };
        pois.push(pavPoi);
        registerPoiFootprint(pavPoi);
        hasPlacedPavilion = true;
        break;
      }
    }
  }

  // =========================================================================
  // 3. Size-Scaled Island POIs (Max 2 per island), Car-Free Cottages & Footpaths
  // =========================================================================
  const dockTilesPerIsland = new Map<number, TileCoord>();
  for (const ft of ferryTerminals) {
    const fti = idxOf(ft.x, ft.y);
    for (let cIdx = 0; cIdx < islandComps.length; cIdx++) {
      if (islandComps[cIdx].some((t) => Math.hypot(t.x - ft.x, t.y - ft.y) <= 2.5)) {
        dockTilesPerIsland.set(cIdx, ft);
      }
    }
    void fti;
  }

  for (let cIdx = 0; cIdx < islandComps.length; cIdx++) {
    const comp = islandComps[cIdx];
    const compSet = new Set(comp.map((t) => idxOf(t.x, t.y)));
    const dockPt = dockTilesPerIsland.get(cIdx) || comp[Math.floor(comp.length / 2)];
    const maxPois =
      cIdx === 0
        ? comp.length >= 95 && urbanTilesCount >= 900
          ? 2
          : 1
        : comp.length >= 65
        ? 1
        : 0;

    let islandPoiCount = 0;
    const trailTargets: TileCoord[] = [];
    if (cIdx === 0 && primaryIslandBeachTiles.length > 0) {
      trailTargets.push(primaryIslandBeachTiles[Math.floor(primaryIslandBeachTiles.length / 2)]);
    }

    // Attraction 1: Lighthouse at an outer water-facing point furthest from dock
    if (islandPoiCount < maxPois) {
      let bestLh: TileCoord | null = null;
      let bestLhScore = -Infinity;
      for (const t of comp) {
        const ti = idxOf(t.x, t.y);
        if (poiOccupiedSet.has(ti) || beachSet.has(ti)) continue;
        let touchesWater = 0;
        for (const [dx, dy] of BFS_DIRS) {
          if (inBounds(t.x + dx, t.y + dy) && zoneArr[idxOf(t.x + dx, t.y + dy)] === 0) {
            touchesWater++;
          }
        }
        if (touchesWater === 0) continue;
        const dDock = Math.hypot(t.x - dockPt.x, t.y - dockPt.y);
        const s = dDock + touchesWater * 1.8;
        if (s > bestLhScore) {
          bestLhScore = s;
          bestLh = t;
        }
      }
      if (bestLh) {
        const lti = idxOf(bestLh.x, bestLh.y);
        zoneArr[lti] = 6;
        densityArr[lti] = 2;
        const lhPoi: POI = {
          x: bestLh.x,
          y: bestLh.y,
          rect: { x: bestLh.x, y: bestLh.y, w: 1, h: 1 },
          type: 'lighthouse',
          name: cIdx === 0 ? 'Harbour Point Lighthouse' : 'East Reef Lighthouse',
          icon: '🗼',
          weight: 50,
          shiftPattern: 'weekend',
        };
        pois.push(lhPoi);
        registerPoiFootprint(lhPoi);
        trailTargets.push(bestLh);
        islandPoiCount++;
      }
    }

    // Attraction 2 (Primary Island only when capped at 2): Island Petting Zoo / Farm OR Beach Pavilion
    if (cIdx === 0 && islandPoiCount < maxPois) {
      let placedSecond = false;
      if (!hasPlacedPavilion && primaryIslandBeachTiles.length >= 4 && buf.rng() < 0.45) {
        const midB = primaryIslandBeachTiles[Math.floor(primaryIslandBeachTiles.length / 2)];
        const px = midB.x;
        const py = midB.y - 1;
        if (
          inBounds(px, py) &&
          inBounds(px + 1, py) &&
          compSet.has(idxOf(px, py)) &&
          compSet.has(idxOf(px + 1, py)) &&
          !poiOccupiedSet.has(idxOf(px, py)) &&
          !poiOccupiedSet.has(idxOf(px + 1, py))
        ) {
          zoneArr[idxOf(px, py)] = 6;
          zoneArr[idxOf(px + 1, py)] = 6;
          densityArr[idxOf(px, py)] = 2;
          densityArr[idxOf(px + 1, py)] = 2;
          const bPav: POI = {
            x: px,
            y: py,
            rect: { x: px, y: py, w: 2, h: 1 },
            type: 'beach_pavilion',
            name: 'Centre Island Boardwalk',
            icon: '🏖️',
            weight: 58,
            shiftPattern: 'weekend',
          };
          pois.push(bPav);
          registerPoiFootprint(bPav);
          trailTargets.push({ x: px, y: py });
          islandPoiCount++;
          placedSecond = true;
        }
      }

      if (!placedSecond) {
        let bestFarm: TileCoord | null = null;
        let bestFarmScore = -Infinity;
        for (const t of comp) {
          let allOk = true;
          for (let dy = 0; dy < 2 && allOk; dy++) {
            for (let dx = 0; dx < 2; dx++) {
              const ni = idxOf(t.x + dx, t.y + dy);
              if (!compSet.has(ni) || poiOccupiedSet.has(ni) || beachSet.has(ni)) {
                allOk = false;
                break;
              }
            }
          }
          if (!allOk) continue;
          const dDock = Math.hypot(t.x - dockPt.x, t.y - dockPt.y);
          if (dDock < 3.2) continue;
          if (dDock > bestFarmScore) {
            bestFarmScore = dDock;
            bestFarm = t;
          }
        }
        if (bestFarm) {
          for (let dy = 0; dy < 2; dy++) {
            for (let dx = 0; dx < 2; dx++) {
              const ni = idxOf(bestFarm.x + dx, bestFarm.y + dy);
              zoneArr[ni] = 6;
              densityArr[ni] = 2;
            }
          }
          const farmPoi: POI = {
            x: bestFarm.x,
            y: bestFarm.y,
            rect: { x: bestFarm.x, y: bestFarm.y, w: 2, h: 2 },
            type: 'island_attraction',
            name: 'Island Petting Zoo & Farm',
            icon: '🐐',
            weight: 60,
            shiftPattern: 'weekend',
          };
          pois.push(farmPoi);
          registerPoiFootprint(farmPoi);
          trailTargets.push(bestFarm);
          islandPoiCount++;
        }
      }
    }

    // Limited Car-Free Island Cottages (2-6 low-density residential tiles on primary island)
    if (cIdx === 0 && comp.length >= 60) {
      const cottageTargetCount = Math.min(6, Math.max(2, Math.floor(comp.length / 32)));
      const candidates = comp.filter((t) => {
        const ti = idxOf(t.x, t.y);
        if (poiOccupiedSet.has(ti) || beachSet.has(ti) || zoneArr[ti] !== 5) return false;
        const dDock = Math.hypot(t.x - dockPt.x, t.y - dockPt.y);
        return dDock >= 2.2 && dDock <= 7.5;
      });
      // Deterministic sort near a cozy cluster
      candidates.sort((a, b) => a.x + a.y * 0.5 - (b.x + b.y * 0.5));
      const placedCottages: TileCoord[] = [];
      for (const ct of candidates) {
        if (placedCottages.length >= cottageTargetCount) break;
        const cti = idxOf(ct.x, ct.y);
        zoneArr[cti] = 2;
        densityArr[cti] = 1;
        placedCottages.push(ct);
      }
      if (placedCottages.length > 0) {
        trailTargets.push(placedCottages[placedCottages.length - 1]);
      }
    }

    // Connect Island Ferry Dock -> beach / POIs / cottages via car-free crushed-stone footpaths
    if (trailTargets.length > 0 && comp.length >= 20) {
      const startPt = compSet.has(idxOf(dockPt.x, dockPt.y))
        ? dockPt
        : comp.reduce((best, cur) =>
            Math.hypot(cur.x - dockPt.x, cur.y - dockPt.y) <
            Math.hypot(best.x - dockPt.x, best.y - dockPt.y)
              ? cur
              : best
          );
      const startKey = idxOf(startPt.x, startPt.y);
      const parent = new Map<number, number | null>([[startKey, null]]);
      const q: number[] = [startKey];
      let head = 0;
      while (head < q.length) {
        const ci = q[head++];
        const cx = ci % GRID_W;
        const cy = Math.floor(ci / GRID_W);
        for (const [dx, dy] of BFS_DIRS) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (!inBounds(nx, ny)) continue;
          const ni = idxOf(nx, ny);
          if (!compSet.has(ni) || parent.has(ni)) continue;
          parent.set(ni, ci);
          q.push(ni);
        }
      }
      for (const tgt of trailTargets) {
        const tgtKey = idxOf(tgt.x, tgt.y);
        if (!parent.has(tgtKey)) continue;
        const rawChain: TileCoord[] = [];
        let cur: number | null = tgtKey;
        while (cur !== null) {
          rawChain.unshift({ x: cur % GRID_W, y: Math.floor(cur / GRID_W) });
          cur = parent.get(cur) ?? null;
        }
        if (rawChain.length >= 2) {
          footpathPolylines.push(simplifyFootpath(rawChain));
        }
      }
    }
  }

  // =========================================================================
  // 4. Random Meandering & Forked Walking Trails Inside 6x6 Anchor Parks
  // =========================================================================
  for (const ap of anchorParks) {
    if (ap.w < 4 || ap.h < 4) continue;
    const parkSet = new Set<number>();
    const tileCost = new Map<number, number>();
    for (let dy = 0; dy < ap.h; dy++) {
      for (let dx = 0; dx < ap.w; dx++) {
        const px = ap.x + dx;
        const py = ap.y + dy;
        if (!inBounds(px, py)) continue;
        const ti = idxOf(px, py);
        if (zoneArr[ti] === 5 && roadTierArr[ti] === 0 && !poiOccupiedSet.has(ti)) {
          parkSet.add(ti);
          tileCost.set(ti, 1 + buf.rng() * 3.2);
        }
      }
    }
    if (parkSet.size < 12) continue;

    const findWeightedParkPath = (from: TileCoord, to: TileCoord): TileCoord[] | null => {
      const startKey = idxOf(from.x, from.y);
      const goalKey = idxOf(to.x, to.y);
      if (!parkSet.has(startKey) || !parkSet.has(goalKey)) return null;
      const dist = new Map<number, number>([[startKey, 0]]);
      const parent = new Map<number, number | null>([[startKey, null]]);
      const unvisited = new Set<number>([startKey]);
      while (unvisited.size > 0) {
        let bestKey = -1;
        let bestD = Infinity;
        for (const k of unvisited) {
          const d = dist.get(k) ?? Infinity;
          if (d < bestD) {
            bestD = d;
            bestKey = k;
          }
        }
        if (bestKey === -1 || bestKey === goalKey) break;
        unvisited.delete(bestKey);
        const cx = bestKey % GRID_W;
        const cy = Math.floor(bestKey / GRID_W);
        for (const [dx, dy] of BFS_DIRS) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (!inBounds(nx, ny)) continue;
          const ni = idxOf(nx, ny);
          if (!parkSet.has(ni)) continue;
          const nd = bestD + (tileCost.get(ni) ?? 1);
          if (nd < (dist.get(ni) ?? Infinity)) {
            dist.set(ni, nd);
            parent.set(ni, bestKey);
            unvisited.add(ni);
          }
        }
      }
      if (!parent.has(goalKey)) return null;
      const out: TileCoord[] = [];
      let cur: number | null = goalKey;
      while (cur !== null) {
        out.unshift({ x: cur % GRID_W, y: Math.floor(cur / GRID_W) });
        cur = parent.get(cur) ?? null;
      }
      return out;
    };

    // Gather road-side entrances grouped by side (N, S, W, E)
    const sideGroups: TileCoord[][] = [[], [], [], []];
    for (let dy = 0; dy < ap.h; dy++) {
      for (let dx = 0; dx < ap.w; dx++) {
        const px = ap.x + dx;
        const py = ap.y + dy;
        const ti = idxOf(px, py);
        if (!parkSet.has(ti)) continue;
        if (dy === 0 && inBounds(px, py - 1) && isSurfaceRoadTier(roadTierArr[idxOf(px, py - 1)])) {
          sideGroups[0].push({ x: px, y: py });
        }
        if (
          dy === ap.h - 1 &&
          inBounds(px, py + 1) &&
          isSurfaceRoadTier(roadTierArr[idxOf(px, py + 1)])
        ) {
          sideGroups[1].push({ x: px, y: py });
        }
        if (dx === 0 && inBounds(px - 1, py) && isSurfaceRoadTier(roadTierArr[idxOf(px - 1, py)])) {
          sideGroups[2].push({ x: px, y: py });
        }
        if (
          dx === ap.w - 1 &&
          inBounds(px + 1, py) &&
          isSurfaceRoadTier(roadTierArr[idxOf(px + 1, py)])
        ) {
          sideGroups[3].push({ x: px, y: py });
        }
      }
    }

    const entrances: TileCoord[] = [];
    for (const grp of sideGroups) {
      if (grp.length > 0) {
        entrances.push(grp[Math.floor(buf.rng() * grp.length)]);
      }
    }
    if (entrances.length < 2) {
      const perim: TileCoord[] = [];
      for (const ti of parkSet) {
        const px = ti % GRID_W;
        const py = Math.floor(ti / GRID_W);
        if (px === ap.x || px === ap.x + ap.w - 1 || py === ap.y || py === ap.y + ap.h - 1) {
          perim.push({ x: px, y: py });
        }
      }
      if (perim.length >= 2) {
        entrances.push(perim[0], perim[Math.floor(perim.length / 2)]);
      }
    }
    if (entrances.length < 2) continue;

    // Shuffle entrances deterministically
    for (let i = entrances.length - 1; i > 0; i--) {
      const j = Math.floor(buf.rng() * (i + 1));
      [entrances[i], entrances[j]] = [entrances[j], entrances[i]];
    }

    // Pick an interior meadow hub for natural meandering
    const interiorNodes: TileCoord[] = [];
    for (let dy = 1; dy < ap.h - 1; dy++) {
      for (let dx = 1; dx < ap.w - 1; dx++) {
        const px = ap.x + dx;
        const py = ap.y + dy;
        if (parkSet.has(idxOf(px, py))) interiorNodes.push({ x: px, y: py });
      }
    }
    const meadow =
      interiorNodes.length > 0
        ? interiorNodes[Math.floor(buf.rng() * interiorNodes.length)]
        : entrances[0];

    const legA = findWeightedParkPath(entrances[0], meadow) || [entrances[0]];
    const legB = findWeightedParkPath(meadow, entrances[1]) || [entrances[1]];
    const mainSpine = [...legA, ...legB.slice(1)];
    if (mainSpine.length >= 2) {
      footpathPolylines.push(simplifyFootpath(mainSpine));
    }

    const spineKeys = new Set(mainSpine.map((t) => idxOf(t.x, t.y)));

    // Fork 1: branch off an interior spine tile to a 3rd road entrance (or unused perimeter edge)
    const forkCandidates = mainSpine.slice(1, Math.max(2, mainSpine.length - 1));
    if (forkCandidates.length > 0) {
      const forkStart1 = forkCandidates[Math.floor(buf.rng() * forkCandidates.length)];
      let forkEnd1 = entrances.length >= 3 ? entrances[2] : null;
      if (!forkEnd1) {
        const edgeRest: TileCoord[] = [];
        for (const ti of parkSet) {
          if (spineKeys.has(ti)) continue;
          const px = ti % GRID_W;
          const py = Math.floor(ti / GRID_W);
          if (px === ap.x || px === ap.x + ap.w - 1 || py === ap.y || py === ap.h - 1 + ap.y) {
            edgeRest.push({ x: px, y: py });
          }
        }
        if (edgeRest.length > 0) {
          forkEnd1 = edgeRest[Math.floor(buf.rng() * edgeRest.length)];
        }
      }
      if (forkEnd1) {
        const forkPath1 = findWeightedParkPath(forkStart1, forkEnd1);
        if (forkPath1 && forkPath1.length >= 2) {
          footpathPolylines.push(simplifyFootpath(forkPath1));
          for (const t of forkPath1) spineKeys.add(idxOf(t.x, t.y));
        }
      }

      // Optional Fork 2 (65% chance): extra branch to a 4th entrance or unvisited corner grove
      if (buf.rng() < 0.65 && forkCandidates.length > 0) {
        const forkStart2 = forkCandidates[Math.floor(buf.rng() * forkCandidates.length)];
        let forkEnd2 = entrances.length >= 4 ? entrances[3] : null;
        if (!forkEnd2) {
          const unusedTiles: TileCoord[] = [];
          for (const ti of parkSet) {
            if (!spineKeys.has(ti)) unusedTiles.push({ x: ti % GRID_W, y: Math.floor(ti / GRID_W) });
          }
          if (unusedTiles.length > 0) {
            forkEnd2 = unusedTiles[Math.floor(buf.rng() * unusedTiles.length)];
          }
        }
        if (forkEnd2) {
          const forkPath2 = findWeightedParkPath(forkStart2, forkEnd2);
          if (forkPath2 && forkPath2.length >= 2) {
            footpathPolylines.push(simplifyFootpath(forkPath2));
          }
        }
      }
    }
  }

  return { beachTiles, islandTiles, footpathPolylines };
}
