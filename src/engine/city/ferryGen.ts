import {
  FerryRoute,
  GRID_H,
  GRID_W,
  POI,
  TileCoord,
  isSurfaceRoadTier,
} from '../../types/game';
import {
  BFS_DIRS,
  CityGridBuffers,
  computeWaterFerryPath,
  idxOf,
  inBounds,
  markAxis,
  pruneDeadEndStreets,
  recomputeSurfaceRoadAxes,
} from './genHelpers';
import {
  MASK_CLEARWAY,
  MASK_MACRO_HARD,
  MASK_RAIL_CORRIDOR,
  MASK_RAIL_STATION,
  MASK_SUPER_PARCEL,
  ensureReservationState,
  hasMaskFlag,
  isPlannedHighwayTile,
  markRectOnMask,
} from './macroReservation';

export function placeFerryTerminalsAndRoute(
  buf: CityGridBuffers,
  pois: POI[]
): {
  ferryTerminals: { x: number; y: number; name: string }[];
  ferryCalc: { path: TileCoord[]; isSightseeingLoop: boolean };
  ferryRoutes: FerryRoute[];
} {
  const {
    dtX,
    zoneArr,
    densityArr,
    roadTierArr,
    roadAxisArr,
    roadGradeArr,
    regionalRowArr,
    islandTileSet,
    airportTileSet,
    airportClearwaySet,
    universityTileSet,
    portTileSet,
    portFrontageSet,
    reservationMask,
  } = buf;
  const hasAnyRoad = buf.isPreRoadPhase
    ? false
    : !reservationMask || roadTierArr.some((t) => isSurfaceRoadTier(t));

  const isMainlandFerryTileOk = (tx: number, ty: number, allowLocalRoad: boolean): boolean => {
    if (!inBounds(tx, ty)) return false;
    const ti = idxOf(tx, ty);
    if (islandTileSet.has(ti)) return false;
    const z = zoneArr[ti];
    if (z === 0 || z === 5 || z === 6) return false;
    if (allowLocalRoad ? roadTierArr[ti] >= 2 : roadTierArr[ti] > 0) return false;
    if ((regionalRowArr[ti] ?? 0) > 0) return false;
    if (isPlannedHighwayTile(buf, tx, ty)) return false;
    if (
      airportTileSet.has(ti) ||
      airportClearwaySet?.has(ti) ||
      universityTileSet.has(ti) ||
      portTileSet.has(ti) ||
      hasMaskFlag(
        reservationMask,
        ti,
        MASK_MACRO_HARD | MASK_CLEARWAY | MASK_RAIL_CORRIDOR | MASK_RAIL_STATION | MASK_SUPER_PARCEL
      )
    ) {
      return false;
    }
    return true;
  };

  const countLakeWaterFacing = (
    sx: number,
    sy: number
  ): { southWater: number; totalWater: number; dockTile: TileCoord | null } => {
    let southWater = 0;
    let totalWater = 0;
    let dockTile: TileCoord | null = null;
    for (let dy = 0; dy < 2; dy++) {
      for (let dx = 0; dx < 2; dx++) {
        const tx = sx + dx;
        const ty = sy + dy;
        let touchesLake = false;
        if (dy === 1 && inBounds(tx, ty + 1) && zoneArr[idxOf(tx, ty + 1)] === 0) {
          southWater++;
          touchesLake = true;
        } else if (
          (dx === 0 && inBounds(tx - 1, ty) && zoneArr[idxOf(tx - 1, ty)] === 0) ||
          (dx === 1 && inBounds(tx + 1, ty) && zoneArr[idxOf(tx + 1, ty)] === 0)
        ) {
          touchesLake = true;
        }
        if (touchesLake) {
          totalWater++;
          if (!dockTile || dy === 1) dockTile = { x: tx, y: ty };
        }
      }
    }
    return { southWater, totalWater, dockTile };
  };

  const findTier2SpurToRect = (sx: number, sy: number): number[] | null => {
    const startTiles: number[] = [];
    const parent = new Map<number, number>();
    const rectSet = new Set([
      idxOf(sx, sy),
      idxOf(sx + 1, sy),
      idxOf(sx, sy + 1),
      idxOf(sx + 1, sy + 1),
    ]);
    for (let dy = -1; dy <= 2; dy++) {
      for (let dx = -1; dx <= 2; dx++) {
        if (dx >= 0 && dx < 2 && dy >= 0 && dy < 2) continue;
        if ((dx < 0 || dx > 1) && (dy < 0 || dy > 1)) continue; // edge-adjacent only
        const nx = sx + dx;
        const ny = sy + dy;
        if (!inBounds(nx, ny)) continue;
        const ni = idxOf(nx, ny);
        if (zoneArr[ni] === 0 || islandTileSet.has(ni)) continue;
        const rt = roadTierArr[ni];
        if (isSurfaceRoadTier(rt) && rt >= 2 && rt <= 4) {
          return []; // already directly touches Tier >= 2 road
        }
        if (rt <= 1 && regionalRowArr[ni] === 0 && !portTileSet.has(ni)) {
          startTiles.push(ni);
          parent.set(ni, -1);
        }
      }
    }
    const q = [...startTiles];
    let head = 0;
    while (head < q.length && head < 500) {
      const ci = q[head++];
      const cx = ci % GRID_W;
      const cy = Math.floor(ci / GRID_W);
      if (q.length > 180) break;
      for (const [ddx, ddy] of BFS_DIRS) {
        const nx = cx + ddx;
        const ny = cy + ddy;
        if (!inBounds(nx, ny)) continue;
        const ni = idxOf(nx, ny);
        if (rectSet.has(ni) || parent.has(ni) || islandTileSet.has(ni)) continue;
        const rt = roadTierArr[ni];
        if (isSurfaceRoadTier(rt) && rt >= 2 && rt <= 4) {
          const path: number[] = [];
          let cur: number | undefined = ci;
          while (cur !== undefined && cur !== -1) {
            path.push(cur);
            cur = parent.get(cur);
          }
          return path.length <= 12 ? path : null;
        }
        if (
          zoneArr[ni] === 0 ||
          zoneArr[ni] === 5 ||
          zoneArr[ni] === 6 ||
          rt >= 5 ||
          regionalRowArr[ni] > 0 ||
          airportTileSet.has(ni) ||
          airportClearwaySet?.has(ni) ||
          universityTileSet.has(ni) ||
          portTileSet.has(ni)
        ) {
          continue;
        }
        parent.set(ni, ci);
        q.push(ni);
      }
    }
    return null;
  };

  let mainlandDock = { x: dtX, y: GRID_H - 24, name: 'Harbourfront Ferry Terminal' };
  let mainlandPlaced = false;

  for (let pass = 0; pass < 2 && !mainlandPlaced; pass++) {
    const allowLocal = pass === 1;
    for (let dist = 0; dist <= 46 && !mainlandPlaced; dist++) {
      const offsets = dist === 0 ? [0] : [-dist, dist];
      for (const ox of offsets) {
        const sx = dtX + ox;
        if (sx < 6 || sx >= GRID_W - 8) continue;
        for (let sy = GRID_H - 5; sy >= Math.max(125, GRID_H - 56); sy--) {
          if (
            !isMainlandFerryTileOk(sx, sy, allowLocal) ||
            !isMainlandFerryTileOk(sx + 1, sy, allowLocal) ||
            !isMainlandFerryTileOk(sx, sy + 1, allowLocal) ||
            !isMainlandFerryTileOk(sx + 1, sy + 1, allowLocal)
          ) {
            continue;
          }
          const waterInfo = countLakeWaterFacing(sx, sy);
          if (waterInfo.southWater < 1 && waterInfo.totalWater < 2) continue;
          if (!waterInfo.dockTile) continue;
          if (pois.some((p) => Math.abs(p.x - sx) < 5 && Math.abs(p.y - sy) < 5)) continue;

          const spur = hasAnyRoad
            ? findTier2SpurToRect(sx, sy)
            : isMainlandFerryTileOk(sx, sy - 1, true)
            ? []
            : null;
          if (!spur) continue;
          if (hasAnyRoad && pass === 0 && spur.length > 0) continue; // Pass 0 prefers existing Tier >= 2 abutment

          let touchedRoads = spur.length > 0;
          for (let dy = 0; dy < 2; dy++) {
            for (let dx = 0; dx < 2; dx++) {
              const ti = idxOf(sx + dx, sy + dy);
              if (roadTierArr[ti] === 1) {
                roadTierArr[ti] = 0;
                roadAxisArr[ti] = '';
                roadGradeArr[ti] = 0;
                touchedRoads = true;
              }
              zoneArr[ti] = 6;
              densityArr[ti] = 3;
            }
          }
          for (let si = 0; si < spur.length; si++) {
            const tileIdx = spur[si];
            const cx = tileIdx % GRID_W;
            const prevIdx = si > 0 ? spur[si - 1] : idxOf(sx, sy);
            const px = prevIdx % GRID_W;
            roadTierArr[tileIdx] = 2;
            markAxis(roadAxisArr, tileIdx, cx !== px ? 'H' : 'V');
          }
          if (touchedRoads) {
            pruneDeadEndStreets(buf);
            recomputeSurfaceRoadAxes(buf);
          }

          if (reservationMask) {
            const { mask, stubs } = ensureReservationState(buf);
            markRectOnMask(mask, sx, sy, 2, 2, MASK_MACRO_HARD);
            if (!hasAnyRoad && inBounds(sx, sy - 1)) {
              const fi = idxOf(sx, sy - 1);
              if (zoneArr[fi] !== 0 && zoneArr[fi] !== 5) {
                if (roadTierArr[fi] < 2) roadTierArr[fi] = 2;
                markAxis(roadAxisArr, fi, 'V');
                portFrontageSet.add(fi);
                stubs.push({
                  id: `ferry_dock_${sx}_${sy}`,
                  source: 'ferry',
                  x: sx,
                  y: sy - 1,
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
            x: sx,
            y: sy,
            rect: { x: sx, y: sy, w: 2, h: 2 },
            type: 'ferry_terminal',
            name: 'Harbourfront Ferry Terminal',
            icon: '⛴️',
            weight: 80,
            shiftPattern: 'weekend',
          });
          mainlandDock = {
            x: waterInfo.dockTile.x,
            y: waterInfo.dockTile.y,
            name: 'Harbourfront Ferry Terminal',
          };
          mainlandPlaced = true;
          break;
        }
        if (mainlandPlaced) break;
      }
    }
  }

  const islandDocks: { x: number; y: number; name: string }[] = [];
  const ferryRoutes: {
    id: string;
    name: string;
    isSightseeingLoop: boolean;
    terminals: { x: number; y: number; name: string }[];
    waterPath: TileCoord[];
  }[] = [];

  if (islandTileSet.size > 0) {
    // Group island tiles into connected components so every qualifying island receives its own dock & direct route
    const visited = new Set<number>();
    const islandComps: TileCoord[][] = [];
    for (const startTi of islandTileSet) {
      if (visited.has(startTi)) continue;
      const comp: TileCoord[] = [];
      const q: number[] = [startTi];
      visited.add(startTi);
      for (let head = 0; head < q.length; head++) {
        const cur = q[head];
        const cx = cur % GRID_W;
        const cy = Math.floor(cur / GRID_W);
        comp.push({ x: cx, y: cy });
        for (const [ddx, ddy] of BFS_DIRS) {
          const nx = cx + ddx;
          const ny = cy + ddy;
          if (!inBounds(nx, ny)) continue;
          const ni = idxOf(nx, ny);
          if (!visited.has(ni) && islandTileSet.has(ni)) {
            visited.add(ni);
            q.push(ni);
          }
        }
      }
      islandComps.push(comp);
    }

    // Sort components closest to mainland dock first so primary Centre Island gets ferry_1
    const compDist = (comp: TileCoord[]) => {
      let sx = 0;
      let sy = 0;
      for (const t of comp) {
        sx += t.x;
        sy += t.y;
      }
      const cx = sx / comp.length;
      const cy = sy / comp.length;
      return Math.hypot(cx - mainlandDock.x, cy - mainlandDock.y);
    };
    islandComps.sort((a, b) => compDist(a) - compDist(b));

    const usedNames = new Set<string>();
    const pickIslandDockName = (idx: number, dockX: number): string => {
      const candidates: string[] = [];
      if (idx === 0) {
        candidates.push('Centre Island Dock');
      } else if (dockX < mainlandDock.x - 14) {
        candidates.push('West Island Dock', 'Bayview Island Dock', 'Point West Dock');
      } else if (dockX > mainlandDock.x + 14) {
        candidates.push('East Island Dock', 'Harbour East Dock', 'Beacon Island Dock');
      } else {
        candidates.push('Outer Island Dock', 'South Bay Island Dock', 'Wards Island Dock');
      }
      candidates.push(`Island ${idx + 1} Dock`);
      for (const c of candidates) {
        if (!usedNames.has(c)) {
          usedNames.add(c);
          return c;
        }
      }
      return `Island ${idx + 1} Dock`;
    };

    const pickDockOnComponent = (
      comp: TileCoord[]
    ): { x: number; y: number; dock: TileCoord } | null => {
      const compSet = new Set(comp.map((t) => idxOf(t.x, t.y)));
      let bestScore = Infinity;
      let bestOrigin: { x: number; y: number; dock: TileCoord } | null = null;
      for (const t of comp) {
        const ix = t.x;
        const iy = t.y;
        if (!inBounds(ix + 1, iy + 1)) continue;
        if (
          !compSet.has(idxOf(ix + 1, iy)) ||
          !compSet.has(idxOf(ix, iy + 1)) ||
          !compSet.has(idxOf(ix + 1, iy + 1))
        ) {
          continue;
        }
        // Check any water-facing edge around the 2x2 footprint (preferring north water facing the mainland)
        let bestDock: TileCoord | null = null;
        let bestDockBonus = 0;
        for (let dy = 0; dy < 2; dy++) {
          for (let dx = 0; dx < 2; dx++) {
            const tx = ix + dx;
            const ty = iy + dy;
            const touchesNorth = inBounds(tx, ty - 1) && zoneArr[idxOf(tx, ty - 1)] === 0;
            const touchesSideOrSouth =
              (inBounds(tx - 1, ty) && zoneArr[idxOf(tx - 1, ty)] === 0) ||
              (inBounds(tx + 1, ty) && zoneArr[idxOf(tx + 1, ty)] === 0) ||
              (inBounds(tx, ty + 1) && zoneArr[idxOf(tx, ty + 1)] === 0);
            if (!touchesNorth && !touchesSideOrSouth) continue;
            const bonus = touchesNorth ? 4 : 0;
            const dScore = Math.hypot(tx - mainlandDock.x, ty - mainlandDock.y) - bonus;
            if (!bestDock || dScore < Math.hypot(bestDock.x - mainlandDock.x, bestDock.y - mainlandDock.y) - bestDockBonus) {
              bestDock = { x: tx, y: ty };
              bestDockBonus = bonus;
            }
          }
        }
        if (!bestDock) continue;
        const score = Math.hypot(bestDock.x - mainlandDock.x, bestDock.y - mainlandDock.y) - bestDockBonus;
        if (score < bestScore) {
          bestScore = score;
          bestOrigin = { x: ix, y: iy, dock: bestDock };
        }
      }
      return bestOrigin;
    };

    for (const comp of islandComps) {
      if (comp.length < 20) continue;
      const bestOrigin = pickDockOnComponent(comp);
      if (!bestOrigin) continue;

      const dockName = pickIslandDockName(islandDocks.length, bestOrigin.dock.x);
      for (let dy = 0; dy < 2; dy++) {
        for (let dx = 0; dx < 2; dx++) {
          const ti = idxOf(bestOrigin.x + dx, bestOrigin.y + dy);
          zoneArr[ti] = 6;
          densityArr[ti] = 2;
        }
      }
      pois.push({
        x: bestOrigin.x,
        y: bestOrigin.y,
        rect: { x: bestOrigin.x, y: bestOrigin.y, w: 2, h: 2 },
        type: 'ferry_terminal',
        name: dockName,
        icon: '⛴️',
        weight: islandDocks.length === 0 ? 64 : 52,
        shiftPattern: 'weekend',
      });
      const dockObj = { x: bestOrigin.dock.x, y: bestOrigin.dock.y, name: dockName };
      islandDocks.push(dockObj);
      const calc = computeWaterFerryPath(zoneArr, mainlandDock, dockObj);
      const shortName = dockName.replace(/\s+Dock$/i, '');
      ferryRoutes.push({
        id: `ferry_${ferryRoutes.length + 1}`,
        name: calc.isSightseeingLoop
          ? 'Harbour Sightseeing Loop'
          : `Harbour–${shortName} Ferry`,
        isSightseeingLoop: calc.isSightseeingLoop,
        terminals: [mainlandDock, dockObj],
        waterPath: calc.path,
      });
    }

    // Fallback only if a qualifying (>= 20-tile) island had no room for a 2x2 dock
    if (islandDocks.length === 0) {
      const qualifyingComp = islandComps.find((c) => c.length >= 20);
      if (qualifyingComp) {
        for (const pt of qualifyingComp) {
          const ix = pt.x;
          const iy = pt.y;
          if (inBounds(ix, iy - 1) && zoneArr[idxOf(ix, iy - 1)] === 0) {
            const fallbackDock = { x: ix, y: iy, name: 'Centre Island Dock' };
            islandDocks.push(fallbackDock);
            const calc = computeWaterFerryPath(zoneArr, mainlandDock, fallbackDock);
            ferryRoutes.push({
              id: 'ferry_1',
              name: calc.isSightseeingLoop
                ? 'Harbour Sightseeing Loop'
                : 'Harbour–Island Ferry',
              isSightseeingLoop: calc.isSightseeingLoop,
              terminals: [mainlandDock, fallbackDock],
              waterPath: calc.path,
            });
            break;
          }
        }
      }
    }
  }

  const ferryTerminals = [mainlandDock, ...islandDocks];
  const ferryCalc =
    ferryRoutes.length > 0
      ? { path: ferryRoutes[0].waterPath, isSightseeingLoop: ferryRoutes[0].isSightseeingLoop }
      : computeWaterFerryPath(zoneArr, mainlandDock, mainlandDock);
  if (ferryRoutes.length === 0) {
    ferryRoutes.push({
      id: 'ferry_1',
      name: ferryCalc.isSightseeingLoop
        ? 'Harbour Sightseeing Loop'
        : 'Harbour–Island Ferry',
      isSightseeingLoop: ferryCalc.isSightseeingLoop,
      terminals: ferryTerminals,
      waterPath: ferryCalc.path,
    });
  }
  return { ferryTerminals, ferryCalc, ferryRoutes };
}
