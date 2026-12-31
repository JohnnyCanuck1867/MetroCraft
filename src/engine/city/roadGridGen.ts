import {
  AirportComplex,
  GRID_H,
  GRID_W,
  PortComplex,
  RegionalLine,
  TOTAL_TILES,
  TileCoord,
  UniversityComplex,
  isConcessionRoadTier,
  isSurfaceRoadTier,
} from '../../types/game';
import { enforcePortRoadAccess } from './portGen';
import { ensureUniversityRoadAccess } from './campusAndPoiGen';
import type { CorridorManifest } from './corridorManifest';
import {
  BFS_DIRS,
  CityGridBuffers,
  idxOf,
  inBounds,
  markAxis,
  pruneDeadEndStreets,
  recomputeSurfaceRoadAxes,
} from './genHelpers';
import { cleanDividedArterialPairsAndTransitions } from './roadAndCrossingHelpers';
import {
  MASK_CLEARWAY,
  MASK_MACRO_HARD,
  MASK_RAIL_STATION,
  MASK_SUPER_PARCEL,
  connectStubToMainNetwork,
  hasMaskFlag,
} from './macroReservation';
import { seedRegionalStationVillages } from './regionalRailCurveSolver';

export interface FinalizeNetworkParams {
  manifest: CorridorManifest;
  airportComplex: AirportComplex | undefined;
  universityComplex: UniversityComplex | undefined;
  portComplex?: PortComplex | undefined;
  unionSpot: TileCoord;
  regionalLines: RegionalLine[];
}

/**
 * Phase 4 Single Finalize Pass:
 * 1. Converts rural arterial edges into Concession Highways/Roads (Tier 8 / Tier 7)
 * 2. Seeds TOD station villages around non-Union Regional Rail stations
 * 3. Ensures surface road network connectivity via BFS
 * 4. Runs unified dead-end prune, university check, divided arterial cleanup, overpass revalidation,
 *    bridge metadata sync, and <= 4-tile rural pocket reversion.
 */
export function finalizeRoadAndRailNetwork(
  buf: CityGridBuffers,
  params: FinalizeNetworkParams
): void {
  const {
    dtX,
    dtY,
    zoneArr,
    densityArr,
    roadTierArr,
    roadGradeArr,
    roadAxisArr,
    regionalRowArr,
    airportTileSet,
    airportClearwaySet,
    universityTileSet,
    portTileSet,
    airportFrontageSet,
    portFrontageSet,
    bridges,
    reservationMask,
  } = buf;
  const { manifest, airportComplex, universityComplex, portComplex, unionSpot, regionalLines } = params;
  const hHighwayY = manifest.hHighway.coord;
  const vHighwayX = manifest.vHighway.coord;
  const southHighwayTerminusY = manifest.southHighwayTerminusY;

  const isReservedUrbanCorridorTile = (tx: number, ty: number): boolean => {
    if (Math.hypot(tx - dtX, ty - dtY) < 34) return true;
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const nx = tx + dx;
        const ny = ty + dy;
        if (!inBounds(nx, ny)) continue;
        const ni = idxOf(nx, ny);
        if (
          airportTileSet.has(ni) ||
          universityTileSet.has(ni) ||
          portTileSet.has(ni) ||
          airportFrontageSet.has(ni) ||
          portFrontageSet.has(ni) ||
          roadTierArr[ni] === 5 ||
          roadTierArr[ni] === 6
        ) {
          return true;
        }
      }
    }
    let urbanScore = 0;
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const nx = tx + dx;
        const ny = ty + dy;
        if (!inBounds(nx, ny)) continue;
        const ni = idxOf(nx, ny);
        if (roadTierArr[ni] > 0) continue;
        const z = zoneArr[ni];
        const d = densityArr[ni] || 0;
        if (z === 3 || z === 6) urbanScore += 2;
        if (d >= 2) urbanScore += 1.5;
        else if (z === 2 || z === 4) urbanScore += 0.35;
      }
    }
    return urbanScore >= 12;
  };

  const countRuralSurroundings = (tx: number, ty: number): number => {
    let developed = 0;
    for (let dy = -5; dy <= 5; dy++) {
      for (let dx = -5; dx <= 5; dx++) {
        const nx = tx + dx;
        const ny = ty + dy;
        if (!inBounds(nx, ny)) continue;
        const ni = idxOf(nx, ny);
        if (roadTierArr[ni] > 0) continue;
        const z = zoneArr[ni];
        if (z === 2 || z === 3 || z === 4 || z === 6) developed++;
      }
    }
    return developed;
  };

  // 1. Concession Highway / Road conversion driven directly by CorridorManifest
  const applyConcessionHighwayConversionPass = () => {
    for (const cor of manifest.realizedCorridors) {
      const isHoriz = cor.axis === 'H';
      const length = cor.coordByPos.length;
      const eligible = new Uint8Array(length);

      for (let p = 0; p < length; p++) {
        const bandCoord = cor.coordByPos[p];
        if (bandCoord < 0) continue;
        const x0 = isHoriz ? p : bandCoord;
        const y0 = isHoriz ? bandCoord : p;
        const x1 = isHoriz ? p : bandCoord + 1;
        const y1 = isHoriz ? bandCoord + 1 : p;
        if (!inBounds(x0, y0) || !inBounds(x1, y1)) continue;
        const i0 = idxOf(x0, y0);
        const i1 = idxOf(x1, y1);
        const t0 = roadTierArr[i0];
        const t1 = roadTierArr[i1];
        if ((t0 !== 3 && t0 !== 4) || (t1 !== 3 && t1 !== 4)) continue;
        if (isReservedUrbanCorridorTile(x0, y0) || isReservedUrbanCorridorTile(x1, y1)) continue;
        eligible[p] = 1;
      }

      let p = 0;
      while (p < length) {
        if (!eligible[p]) {
          p++;
          continue;
        }
        let end = p;
        while (end + 1 < length && eligible[end + 1]) end++;
        if (end - p + 1 >= 8) {
          for (let q = p; q <= end; q++) {
            const bandCoord = cor.coordByPos[q];
            if (bandCoord < 0) continue;
            const x0 = isHoriz ? q : bandCoord;
            const y0 = isHoriz ? bandCoord : q;
            const x1 = isHoriz ? q : bandCoord + 1;
            const y1 = isHoriz ? bandCoord + 1 : q;
            roadTierArr[idxOf(x0, y0)] = 8;
            roadTierArr[idxOf(x1, y1)] = 8;
          }

          const tier7Eligible = new Uint8Array(end - p + 1);
          for (let q = p + 2; q <= end - 2; q++) {
            const bandCoord = cor.coordByPos[q];
            if (bandCoord < 0) continue;
            const x0 = isHoriz ? q : bandCoord;
            const y0 = isHoriz ? bandCoord : q;
            const x1 = isHoriz ? q : bandCoord + 1;
            const y1 = isHoriz ? bandCoord + 1 : q;
            if (Math.hypot(x0 - dtX, y0 - dtY) < 52) continue;
            if (countRuralSurroundings(x0, y0) > 12) continue;

            const hasMajorCross = isHoriz
              ? (y0 > 0 && roadTierArr[idxOf(x0, y0 - 1)] >= 2) ||
                (y1 + 1 < GRID_H && roadTierArr[idxOf(x1, y1 + 1)] >= 2)
              : (x0 > 0 && roadTierArr[idxOf(x0 - 1, y0)] >= 2) ||
                (x1 + 1 < GRID_W && roadTierArr[idxOf(x1 + 1, y1)] >= 2);
            if (hasMajorCross) continue;
            tier7Eligible[q - p] = 1;
          }

          let sq = 0;
          while (sq < tier7Eligible.length) {
            if (!tier7Eligible[sq]) {
              sq++;
              continue;
            }
            let sEnd = sq;
            while (sEnd + 1 < tier7Eligible.length && tier7Eligible[sEnd + 1]) sEnd++;
            if (sEnd - sq + 1 >= 7) {
              for (let k = sq; k <= sEnd; k++) {
                const q = p + k;
                const bandCoord = cor.coordByPos[q];
                if (bandCoord < 0) continue;
                const x0 = isHoriz ? q : bandCoord;
                const y0 = isHoriz ? bandCoord : q;
                const x1 = isHoriz ? q : bandCoord + 1;
                const y1 = isHoriz ? bandCoord + 1 : q;
                const i0 = idxOf(x0, y0);
                const i1 = idxOf(x1, y1);
                roadTierArr[i0] = 7;
                roadAxisArr[i0] = isHoriz ? 'H' : 'V';
                roadTierArr[i1] = 7;
                roadAxisArr[i1] = isHoriz ? 'H' : 'V';
              }
            }
            sq = sEnd + 1;
          }
        }
        p = end + 1;
      }
    }

    for (const br of bridges) {
      const bi = idxOf(br.x, br.y);
      if (isSurfaceRoadTier(roadTierArr[bi])) {
        br.tier = roadTierArr[bi];
      }
    }

    for (let y = 1; y < GRID_H - 1; y++) {
      for (let x = 1; x < GRID_W - 1; x++) {
        const i = idxOf(x, y);
        if (!isConcessionRoadTier(roadTierArr[i])) continue;
        for (const [dx, dy] of BFS_DIRS) {
          const nx = x + dx;
          const ny = y + dy;
          if (!inBounds(nx, ny)) continue;
          const ni = idxOf(nx, ny);
          if (roadTierArr[ni] !== 1) continue;
          if (airportFrontageSet.has(ni) || portFrontageSet.has(ni)) continue;
          roadTierArr[ni] = 0;
          roadAxisArr[ni] = '';
          roadGradeArr[ni] = 0;
        }
      }
    }
  };

  applyConcessionHighwayConversionPass();

  // 2. Seed TOD villages around non-Union Regional Rail stations now that roads exist
  seedRegionalStationVillages(buf, unionSpot, regionalLines);

  // 3. Register Airport terminal frontage & run pre-connectivity cleanup pass
  if (airportComplex) {
    const terms =
      airportComplex.terminalRects && airportComplex.terminalRects.length > 0
        ? airportComplex.terminalRects
        : [airportComplex.terminalRect];
    for (const tr of terms) {
      for (let fx = tr.x; fx < tr.x + tr.w; fx++) {
        if (inBounds(fx, tr.y - 1)) airportFrontageSet.add(idxOf(fx, tr.y - 1));
        if (inBounds(fx, tr.y + tr.h)) airportFrontageSet.add(idxOf(fx, tr.y + tr.h));
      }
      for (let fy = tr.y; fy < tr.y + tr.h; fy++) {
        if (inBounds(tr.x - 1, fy)) airportFrontageSet.add(idxOf(tr.x - 1, fy));
        if (inBounds(tr.x + tr.w, fy)) airportFrontageSet.add(idxOf(tr.x + tr.w, fy));
      }
    }
  }

  const revalidateHighwayOverpasses = () => {
    const hYByX = manifest.hHighway.coordByPos;
    const hAxisByX = manifest.hHighway.axisByPos;
    const vXByY = manifest.vHighway.coordByPos;
    const vAxisByY = manifest.vHighway.axisByPos;
    for (let x = 0; x < GRID_W; x++) {
      const hy = hYByX ? hYByX[x] : hHighwayY;
      const hAx = hAxisByX ? hAxisByX[x] : 'H';
      const vxAtH = vXByY ? vXByY[hy] : vHighwayX;
      if (x >= vxAtH - 1 && x <= vxAtH + 1) continue;
      const centerIdx = idxOf(x, hy);
      if (roadTierArr[centerIdx] === 5 && roadGradeArr[centerIdx] === 2) {
        const nI = hy >= 2 ? idxOf(x, hy - 2) : -1;
        const sI = hy + 2 < GRID_H ? idxOf(x, hy + 2) : -1;
        const nRoad = nI >= 0 ? roadTierArr[nI] : 0;
        const sRoad = sI >= 0 ? roadTierArr[sI] : 0;
        const nPerp = nI >= 0 && (roadAxisArr[nI] === 'V' || roadAxisArr[nI] === 'X');
        const sPerp = sI >= 0 && (roadAxisArr[sI] === 'V' || roadAxisArr[sI] === 'X');
        if (!(isSurfaceRoadTier(nRoad) && isSurfaceRoadTier(sRoad) && nPerp && sPerp)) {
          const keepDiag = hAx === 'NW' || hAx === 'NE';
          for (let dy = -1; dy <= 1; dy++) {
            const hi = idxOf(x, hy + dy);
            if (roadTierArr[hi] === 5) {
              roadGradeArr[hi] = 0;
              if (!keepDiag && roadAxisArr[hi] !== 'NW' && roadAxisArr[hi] !== 'NE') {
                roadAxisArr[hi] = 'H';
              }
            }
          }
        }
      }
    }
    for (let y = 0; y < southHighwayTerminusY; y++) {
      const vx = vXByY ? vXByY[y] : vHighwayX;
      const vAx = vAxisByY ? vAxisByY[y] : 'V';
      const hyAtV = hYByX ? hYByX[vx] : hHighwayY;
      if (y >= hyAtV - 1 && y <= hyAtV + 1) continue;
      const centerIdx = idxOf(vx, y);
      if (roadTierArr[centerIdx] === 5 && roadGradeArr[centerIdx] === 1) {
        const wI = vx >= 2 ? idxOf(vx - 2, y) : -1;
        const eI = vx + 2 < GRID_W ? idxOf(vx + 2, y) : -1;
        const wRoad = wI >= 0 ? roadTierArr[wI] : 0;
        const eRoad = eI >= 0 ? roadTierArr[eI] : 0;
        const wPerp = wI >= 0 && (roadAxisArr[wI] === 'H' || roadAxisArr[wI] === 'X');
        const ePerp = eI >= 0 && (roadAxisArr[eI] === 'H' || roadAxisArr[eI] === 'X');
        if (!(isSurfaceRoadTier(wRoad) && isSurfaceRoadTier(eRoad) && wPerp && ePerp)) {
          const keepDiag = vAx === 'NW' || vAx === 'NE';
          for (let dx = -1; dx <= 1; dx++) {
            const vi = idxOf(vx + dx, y);
            if (roadTierArr[vi] === 5) {
              roadGradeArr[vi] = 0;
              if (!keepDiag && roadAxisArr[vi] !== 'NW' && roadAxisArr[vi] !== 'NE') {
                roadAxisArr[vi] = 'V';
              }
            }
          }
        }
      }
    }
  };

  pruneDeadEndStreets(buf);
  ensureUniversityRoadAccess(buf, universityComplex);
  cleanDividedArterialPairsAndTransitions(buf);
  pruneDeadEndStreets(buf);
  cleanDividedArterialPairsAndTransitions(buf);
  pruneDeadEndStreets(buf);
  if (buf.connectorStubs) {
    for (const stub of buf.connectorStubs) {
      if (stub.source === 'airport_parkway') {
        connectStubToMainNetwork(buf, stub);
      }
    }
  }
  revalidateHighwayOverpasses();

  // 4. Surface road BFS connectivity (drop trapped rural/map-edge scraps, bridge/drop isolated pockets)
  const visitedRoad = new Uint8Array(TOTAL_TILES);
  const canStepSurfaceBfs = (
    cx: number,
    cy: number,
    dx: number,
    dy: number,
    nx: number,
    ny: number
  ): boolean => {
    const ci = idxOf(cx, cy);
    const ni = idxOf(nx, ny);
    const cTier = roadTierArr[ci];
    const nTier = roadTierArr[ni];
    const cGrade = roadGradeArr[ci];
    const nGrade = roadGradeArr[ni];

    if (nTier === 0 || nTier === 6) return false;
    if (nTier === 5) {
      const okOverpass = (nGrade === 1 && dy === 0) || (nGrade === 2 && dx === 0);
      if (!okOverpass) return false;
      if (cTier === 5 && cGrade !== nGrade) return false;
      return true;
    }
    if (cTier === 5) {
      return (cGrade === 1 && dy === 0) || (cGrade === 2 && dx === 0);
    }
    return true;
  };

  const runSurfaceBfs = (sx: number, sy: number): number[] => {
    const comp: number[] = [];
    const q: number[] = [idxOf(sx, sy)];
    visitedRoad[idxOf(sx, sy)] = 1;
    let head = 0;
    while (head < q.length) {
      const ci = q[head++];
      comp.push(ci);
      const cx = ci % GRID_W;
      const cy = Math.floor(ci / GRID_W);
      for (const [dx, dy] of BFS_DIRS) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (!inBounds(nx, ny)) continue;
        const ni = idxOf(nx, ny);
        if (visitedRoad[ni]) continue;
        if (!canStepSurfaceBfs(cx, cy, dx, dy, nx, ny)) continue;
        visitedRoad[ni] = 1;
        q.push(ni);
      }
    }
    return comp;
  };

  const mainComp = runSurfaceBfs(dtX, dtY);
  const mainSurfaceSet = new Set(mainComp.filter((i) => isSurfaceRoadTier(roadTierArr[i])));

  const isTrappedEdgeOrRuralScrap = (comp: number[]): boolean => {
    if (comp.length > 24) return false;
    let ruralOrEdgeCount = 0;
    for (const ti of comp) {
      if (airportFrontageSet.has(ti) || portFrontageSet.has(ti)) return false;
      const tx = ti % GRID_W;
      const ty = Math.floor(ti / GRID_W);
      for (const [dx, dy] of BFS_DIRS) {
        const ax = tx + dx;
        const ay = ty + dy;
        if (!inBounds(ax, ay)) continue;
        const ai = idxOf(ax, ay);
        if (
          airportTileSet.has(ai) ||
          universityTileSet.has(ai) ||
          portTileSet.has(ai) ||
          hasMaskFlag(reservationMask, ai, MASK_RAIL_STATION)
        ) {
          return false;
        }
      }
      if (zoneArr[ti] === 1 || tx < 10 || ty < 10 || tx >= GRID_W - 10) {
        ruralOrEdgeCount++;
      }
    }
    return ruralOrEdgeCount >= Math.ceil(comp.length * 0.65);
  };

  for (let y = 0; y < GRID_H; y++) {
    for (let x = 0; x < GRID_W; x++) {
      const i = idxOf(x, y);
      if (isSurfaceRoadTier(roadTierArr[i]) && !visitedRoad[i]) {
        const islandComp = runSurfaceBfs(x, y);
        let bridged = false;

        const hasProtectedFrontage = islandComp.some(
          (ii) => airportFrontageSet.has(ii) || portFrontageSet.has(ii)
        );
        if (
          (islandComp.length > 8 && !isTrappedEdgeOrRuralScrap(islandComp)) ||
          hasProtectedFrontage
        ) {
          const parent = new Map<number, number>();
          const bq: number[] = [];
          for (const ii of islandComp) {
            if (isSurfaceRoadTier(roadTierArr[ii])) {
              parent.set(ii, -1);
              bq.push(ii);
            }
          }
          let hitTarget: number | null = null;
          let bh = 0;
          while (bh < bq.length && bh < 4500) {
            const ci = bq[bh++];
            if (mainSurfaceSet.has(ci)) {
              hitTarget = ci;
              break;
            }
            const cx = ci % GRID_W;
            const cy = Math.floor(ci / GRID_W);
            for (const [dx, dy] of BFS_DIRS) {
              const nx = cx + dx;
              const ny = cy + dy;
              if (!inBounds(nx, ny)) continue;
              const ni = idxOf(nx, ny);
              if (parent.has(ni)) continue;
              if (roadTierArr[ni] === 6) continue;
              if (roadTierArr[ni] === 5) {
                const g = roadGradeArr[ni];
                if (!((g === 1 && dy === 0) || (g === 2 && dx === 0))) continue;
              }
              if (zoneArr[ni] === 0 && !mainSurfaceSet.has(ni)) continue;
              if (
                (zoneArr[ni] === 5 ||
                  airportTileSet.has(ni) ||
                  (!hasProtectedFrontage && airportClearwaySet?.has(ni)) ||
                  universityTileSet.has(ni) ||
                  portTileSet.has(ni) ||
                  hasMaskFlag(
                    reservationMask,
                    ni,
                    hasProtectedFrontage
                      ? MASK_MACRO_HARD | MASK_RAIL_STATION | MASK_SUPER_PARCEL
                      : MASK_MACRO_HARD | MASK_CLEARWAY | MASK_RAIL_STATION | MASK_SUPER_PARCEL
                  )) &&
                roadTierArr[ni] === 0
              ) {
                continue;
              }
              parent.set(ni, ci);
              bq.push(ni);
            }
          }

          if (hitTarget !== null) {
            let cur = hitTarget;
            while (cur !== -1) {
              const prev = parent.get(cur) ?? -1;
              if (roadTierArr[cur] === 0) {
                const cx = cur % GRID_W;
                const px = prev >= 0 ? prev % GRID_W : cx;
                roadTierArr[cur] = 2;
                markAxis(roadAxisArr, cur, cx !== px ? 'H' : 'V');
                visitedRoad[cur] = 1;
                mainSurfaceSet.add(cur);
              }
              cur = prev;
            }
            for (const ii of islandComp) {
              if (isSurfaceRoadTier(roadTierArr[ii])) mainSurfaceSet.add(ii);
            }
            bridged = true;
          }
        }

        if (!bridged) {
          for (const ti of islandComp) {
            if (isSurfaceRoadTier(roadTierArr[ti])) {
              roadTierArr[ti] = 0;
              roadAxisArr[ti] = '';
              roadGradeArr[ti] = 0;
            }
          }
        }
      }
    }
  }

  pruneDeadEndStreets(buf);
  enforcePortRoadAccess(buf, portComplex);
  ensureUniversityRoadAccess(buf, universityComplex);
  revalidateHighwayOverpasses();
  recomputeSurfaceRoadAxes(buf);
  for (let bi = bridges.length - 1; bi >= 0; bi--) {
    const rt = roadTierArr[idxOf(bridges[bi].x, bridges[bi].y)];
    if (!isSurfaceRoadTier(rt) && rt !== 5) {
      bridges.splice(bi, 1);
    } else if (isSurfaceRoadTier(rt)) {
      bridges[bi].tier = rt;
    }
  }

  // 5. Revert remaining > 4-tile rural/pinched R/C/I pockets cleanly back to Undeveloped
  const distToRoad = new Int16Array(TOTAL_TILES).fill(999);
  const roadQ: number[] = [];
  for (let i = 0; i < TOTAL_TILES; i++) {
    if (isSurfaceRoadTier(roadTierArr[i])) {
      distToRoad[i] = 0;
      roadQ.push(i);
    }
  }
  let rHead = 0;
  while (rHead < roadQ.length) {
    const ci = roadQ[rHead++];
    const cx = ci % GRID_W;
    const cy = Math.floor(ci / GRID_W);
    const nd = distToRoad[ci] + 1;
    if (nd > 5) continue;
    for (const [dx, dy] of BFS_DIRS) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (!inBounds(nx, ny)) continue;
      const ni = idxOf(nx, ny);
      if (zoneArr[ni] === 0 || roadTierArr[ni] === 6) continue;
      if (roadTierArr[ni] === 5) {
        const g = roadGradeArr[ni];
        if (!((g === 1 && dy === 0) || (g === 2 && dx === 0))) continue;
      }
      if (nd < distToRoad[ni]) {
        distToRoad[ni] = nd;
        roadQ.push(ni);
      }
    }
  }
  const isDistRuleExemptTile = (ti: number): boolean =>
    zoneArr[ti] === 0 ||
    zoneArr[ti] === 5 ||
    regionalRowArr[ti] > 0 ||
    airportTileSet.has(ti) ||
    universityTileSet.has(ti) ||
    portTileSet.has(ti);

  for (let i = 0; i < TOTAL_TILES; i++) {
    const z = zoneArr[i];
    if (
      (z === 2 || z === 3 || z === 4) &&
      roadTierArr[i] === 0 &&
      !isDistRuleExemptTile(i) &&
      distToRoad[i] > 4
    ) {
      zoneArr[i] = 1;
      densityArr[i] = 0;
    }
  }
}
