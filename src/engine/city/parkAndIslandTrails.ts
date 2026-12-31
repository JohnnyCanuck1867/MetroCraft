import {
  GRID_W,
  POI,
  TileCoord,
  isSurfaceRoadTier,
} from '../../types/game';
import {
  BFS_DIRS,
  CityGridBuffers,
  idxOf,
  inBounds,
} from './genHelpers';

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

export interface IslandPoisAndTrailsInput {
  buf: CityGridBuffers;
  pois: POI[];
  ferryTerminals: { x: number; y: number; name: string }[];
  islandComps: TileCoord[][];
  beachSet: Set<number>;
  primaryIslandBeachTiles: TileCoord[];
  hasPlacedPavilion: boolean;
  urbanTilesCount: number;
  poiOccupiedSet: Set<number>;
  registerPoiFootprint: (p: POI) => void;
  footpathPolylines: TileCoord[][];
}

/**
 * 3. Size-Scaled Island POIs (Max 2 per island), Car-Free Cottages & Footpaths
 */
export function populateIslandPoisAndTrails(input: IslandPoisAndTrailsInput): void {
  const {
    buf,
    pois,
    ferryTerminals,
    islandComps,
    beachSet,
    primaryIslandBeachTiles,
    hasPlacedPavilion,
    urbanTilesCount,
    poiOccupiedSet,
    registerPoiFootprint,
    footpathPolylines,
  } = input;
  const { zoneArr, densityArr } = buf;

  const dockTilesPerIsland = new Map<number, TileCoord>();
  for (const ft of ferryTerminals) {
    for (let cIdx = 0; cIdx < islandComps.length; cIdx++) {
      if (islandComps[cIdx].some((t) => t.x === ft.x && t.y === ft.y)) {
        dockTilesPerIsland.set(cIdx, ft);
      }
    }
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
}

/**
 * 4. Random Meandering & Forked Walking Trails Inside 6x6 Anchor Parks
 */
export function generateAnchorParkTrails(
  buf: CityGridBuffers,
  anchorParks: { x: number; y: number; w: number; h: number }[],
  poiOccupiedSet: Set<number>,
  footpathPolylines: TileCoord[][]
): void {
  const { zoneArr, roadTierArr } = buf;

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
}
