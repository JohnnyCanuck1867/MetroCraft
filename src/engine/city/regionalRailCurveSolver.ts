import { GRID_H, GRID_W, RegionalLine, TileCoord, isSurfaceRoadTier } from '../../types/game';
import { sampleRegionalCurveTileCenters } from '../regionalCurve';
import { CityGridBuffers, findNonRoadParcel, idxOf, inBounds } from './genHelpers';
import {
  MASK_RAIL_CORRIDOR,
  MASK_RAIL_STATION,
  ensureReservationState,
  isPlannedHighwayTile,
} from './macroReservation';
import {
  AIRPORT_CURVE_PAD,
  MAX_CURVE_ROAD_RUN,
  RegionalRailHazardContext,
  UNIV_CURVE_PAD,
  traceRailWaypoints,
} from './regionalRailHazards';

export function findClearRegionalParcel(
  buf: CityGridBuffers,
  hazards: RegionalRailHazardContext,
  targetX: number,
  targetY: number,
  avoidCoords: { x: number; y: number }[],
  minSpacing: number
): TileCoord {
  const {
    zoneArr,
    roadTierArr,
    airportTileSet,
    universityTileSet,
    portTileSet,
    reservationMask,
  } = buf;
  const hasAnyRoad = buf.isPreRoadPhase
    ? false
    : !reservationMask || roadTierArr.some((t) => isSurfaceRoadTier(t));
  let bestPt: TileCoord | null = null;
  let bestScore = -1e9;
  for (let r = 0; r <= 15; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const cx = targetX + dx;
        const cy = targetY + dy;
        if (!inBounds(cx, cy)) continue;
        const ci = idxOf(cx, cy);
        if (zoneArr[ci] === 0 || zoneArr[ci] === 5 || roadTierArr[ci] > 0) continue;
        if (airportTileSet.has(ci) || universityTileSet.has(ci) || portTileSet.has(ci)) continue;
        if (isPlannedHighwayTile(buf, cx, cy)) continue;
        if (hazards.minDistToRamps(cx + 0.5, cy + 0.5) < 3.2) continue;
        if (hazards.minDistToAirport(cx + 0.5, cy + 0.5) < 2.2) continue;
        if (hazards.isNearWater(cx, cy, 2)) continue;
        let touchesSurface = !hasAnyRoad;
        if (hasAnyRoad) {
          for (const [rx, ry] of [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ]) {
            if (!inBounds(cx + rx, cy + ry)) continue;
            const rt = roadTierArr[idxOf(cx + rx, cy + ry)];
            if (rt >= 1 && rt <= 4) {
              touchesSurface = true;
              break;
            }
          }
        }
        if (!touchesSurface) continue;
        if (avoidCoords.some((p) => Math.hypot(p.x - cx, p.y - cy) < minSpacing)) continue;

        let urbanNbrs = 0;
        for (let ny = -4; ny <= 4; ny++) {
          for (let nx = -4; nx <= 4; nx++) {
            if (!inBounds(cx + nx, cy + ny)) continue;
            const nz = zoneArr[idxOf(cx + nx, cy + ny)];
            if (nz === 2 || nz === 3 || nz === 4) urbanNbrs++;
          }
        }
        const score = urbanNbrs * 1.4 - r * 1.05;
        if (score > bestScore) {
          bestScore = score;
          bestPt = { x: cx, y: cy };
        }
      }
    }
    if (bestPt && bestScore >= 12 && r >= 6) break;
  }
  if (bestPt) return bestPt;
  return findNonRoadParcel(buf, targetX, targetY, avoidCoords, minSpacing, false, hasAnyRoad, false);
}

export function buildCleanRegionalRailPath(
  buf: CityGridBuffers,
  hazards: RegionalRailHazardContext,
  unionSpot: TileCoord,
  safeWestThroat: TileCoord,
  safeEastThroat: TileCoord,
  rawWaypoints: TileCoord[],
  stations: { x: number; y: number }[]
): TileCoord[] {
  const { zoneArr, roadTierArr } = buf;

  const isUnionInteriorCoord = (pt: TileCoord): boolean =>
    Math.abs(pt.y - unionSpot.y) <= 3 &&
    pt.x >= safeWestThroat.x &&
    pt.x <= safeEastThroat.x &&
    Math.abs(pt.x - unionSpot.x) <= 8;

  const isSmoothDetourTriple = (
    p0: TileCoord,
    p1: TileCoord,
    p2: TileCoord,
    minCos = 0.25
  ): boolean => {
    const dx1 = p1.x - p0.x;
    const dy1 = p1.y - p0.y;
    const dx2 = p2.x - p1.x;
    const dy2 = p2.y - p1.y;
    const l1 = Math.hypot(dx1, dy1);
    const l2 = Math.hypot(dx2, dy2);
    if (l1 < 2.5 || l2 < 2.5) return false;
    return (dx1 * dx2 + dy1 * dy2) / (l1 * l2) >= minCos;
  };

  const hasSmoothWaypoints = (candWps: TileCoord[]): boolean => {
    const pinnedSet = new Set(stations.map((s) => `${s.x},${s.y}`));
    for (let i = 1; i < candWps.length - 1; i++) {
      const mid = candWps[i];
      if (pinnedSet.has(`${mid.x},${mid.y}`) || isUnionInteriorCoord(mid)) continue;
      if (!isSmoothDetourTriple(candWps[i - 1], mid, candWps[i + 1], 0.22)) {
        return false;
      }
    }
    return true;
  };

  let wps: TileCoord[] = [rawWaypoints[0]];
  for (let i = 0; i < rawWaypoints.length - 1; i++) {
    const a = rawWaypoints[i];
    const b = rawWaypoints[i + 1];
    if (isUnionInteriorCoord(a) && isUnionInteriorCoord(b)) {
      wps.push(b);
    } else {
      const leg = hazards.sanitizeLeg(a, b, 0);
      for (let k = 1; k < leg.length; k++) wps.push(leg[k]);
    }
  }

  const evaluateCurveHazards = (candidateWps: TileCoord[]) => {
    const p = traceRailWaypoints(candidateWps);
    const samples = sampleRegionalCurveTileCenters(p, stations, 5.5, 0.25);
    let worstRampDist = 999;
    let worstRampSample: { x: number; y: number } | null = null;
    let worstAirportDist = 999;
    let worstAirportSample: { x: number; y: number } | null = null;
    let worstUnivDist = 999;
    let worstUnivSample: { x: number; y: number } | null = null;
    let curWaterCount = 0;
    let maxWaterCount = 0;
    let waterMid: { x: number; y: number } | null = null;
    let curRoadCount = 0;
    let maxRoadCount = 0;
    let roadMid: { x: number; y: number } | null = null;

    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      const dRamp = hazards.minDistToRamps(s.x, s.y);
      if (dRamp < worstRampDist) {
        worstRampDist = dRamp;
        worstRampSample = s;
      }
      if (hazards.airportCoords.length > 0) {
        const dAir = hazards.minDistToAirport(s.x, s.y);
        if (dAir < worstAirportDist) {
          worstAirportDist = dAir;
          worstAirportSample = s;
        }
      }
      if (hazards.universityCoords.length > 0) {
        const dUni = hazards.minDistToUniversity(s.x, s.y);
        if (dUni < worstUnivDist) {
          worstUnivDist = dUni;
          worstUnivSample = s;
        }
      }
      const fx = Math.max(0, Math.min(GRID_W - 1, Math.floor(s.x)));
      const fy = Math.max(0, Math.min(GRID_H - 1, Math.floor(s.y)));
      const fi = idxOf(fx, fy);
      if (zoneArr[fi] === 0) {
        curWaterCount++;
        if (curWaterCount > maxWaterCount) {
          maxWaterCount = curWaterCount;
          waterMid = samples[Math.max(0, i - Math.floor(curWaterCount / 2))];
        }
      } else {
        curWaterCount = 0;
      }
      if (roadTierArr[fi] > 0) {
        curRoadCount++;
        if (curRoadCount > maxRoadCount) {
          maxRoadCount = curRoadCount;
          roadMid = samples[Math.max(0, i - Math.floor(curRoadCount / 2))];
        }
      } else {
        curRoadCount = 0;
      }
    }
    return {
      path: p,
      worstRampDist,
      worstRampSample,
      worstAirportDist,
      worstAirportSample,
      worstUnivDist,
      worstUnivSample,
      maxWaterTiles: maxWaterCount * 0.25,
      waterMid,
      maxRoadTiles: maxRoadCount * 0.25,
      roadMid,
    };
  };

  const closestSegmentIndex = (candidateWps: TileCoord[], pt: { x: number; y: number }): number => {
    let bestIdx = 0;
    let bestDist = 1e9;
    for (let i = 0; i < candidateWps.length - 1; i++) {
      const a = candidateWps[i];
      const b = candidateWps[i + 1];
      if (isUnionInteriorCoord(a) && isUnionInteriorCoord(b)) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const lenSq = dx * dx + dy * dy;
      const t = lenSq > 0 ? Math.max(0, Math.min(1, ((pt.x - a.x) * dx + (pt.y - a.y) * dy) / lenSq)) : 0;
      const d = Math.hypot(pt.x - (a.x + t * dx), pt.y - (a.y + t * dy));
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    return bestIdx;
  };

  // Curve-level refinement (catches Bezier corner rounding near airports, campuses, ramps, river crossings, and parallel road overlaps)
  for (let iter = 0; iter < 9; iter++) {
    const ev = evaluateCurveHazards(wps);
    if (
      ev.worstAirportDist >= AIRPORT_CURVE_PAD &&
      ev.worstUnivDist >= UNIV_CURVE_PAD &&
      ev.worstRampDist >= 1.9 &&
      ev.maxWaterTiles <= 6.2 &&
      ev.maxRoadTiles <= MAX_CURVE_ROAD_RUN
    ) {
      break;
    }

    if (ev.worstAirportDist < AIRPORT_CURVE_PAD && ev.worstAirportSample) {
      const segIdx = closestSegmentIndex(wps, ev.worstAirportSample);
      const bypass = hazards.findComplexBypass(
        wps[segIdx],
        wps[segIdx + 1],
        ev.worstAirportSample,
        hazards.airportCoords,
        'airport'
      );
      if (bypass) {
        const nextWps = [...wps.slice(0, segIdx + 1), bypass, ...wps.slice(segIdx + 1)];
        const nextEv = evaluateCurveHazards(nextWps);
        if (nextEv.worstAirportDist > ev.worstAirportDist + 0.15) {
          wps = nextWps;
          continue;
        }
      }
      const a = wps[segIdx];
      const b = wps[segIdx + 1];
      const pinnedSet = new Set(stations.map((s) => `${s.x},${s.y}`));
      const bendIdx =
        !pinnedSet.has(`${a.x},${a.y}`) && segIdx > 0 && !isUnionInteriorCoord(a)
          ? segIdx
          : !pinnedSet.has(`${b.x},${b.y}`) && segIdx + 1 < wps.length - 1 && !isUnionInteriorCoord(b)
          ? segIdx + 1
          : -1;
      if (bendIdx >= 0) {
        const curPt = wps[bendIdx];
        const awayX = curPt.x - ev.worstAirportSample.x;
        const awayY = curPt.y - ev.worstAirportSample.y;
        const awayL = Math.hypot(awayX, awayY) || 1;
        const shifted: TileCoord = {
          x: Math.max(2, Math.min(GRID_W - 3, Math.round(curPt.x + (awayX / awayL) * 7))),
          y: Math.max(2, Math.min(GRID_H - 28, Math.round(curPt.y + (awayY / awayL) * 7))),
        };
        if (hazards.isGoodDetourTile(shifted.x, shifted.y)) {
          const nextWps = wps.slice();
          nextWps[bendIdx] = shifted;
          const nextEv = evaluateCurveHazards(nextWps);
          if (nextEv.worstAirportDist > ev.worstAirportDist + 0.15) {
            wps = nextWps;
            continue;
          }
        }
      }
    }

    if (ev.worstUnivDist < UNIV_CURVE_PAD && ev.worstUnivSample) {
      const segIdx = closestSegmentIndex(wps, ev.worstUnivSample);
      const bypass = hazards.findComplexBypass(
        wps[segIdx],
        wps[segIdx + 1],
        ev.worstUnivSample,
        hazards.universityCoords,
        'univ'
      );
      if (bypass) {
        const nextWps = [...wps.slice(0, segIdx + 1), bypass, ...wps.slice(segIdx + 1)];
        const nextEv = evaluateCurveHazards(nextWps);
        if (nextEv.worstUnivDist > ev.worstUnivDist + 0.15) {
          wps = nextWps;
          continue;
        }
      }
    }

    if (ev.maxWaterTiles > 6.2 && ev.waterMid) {
      const segIdx = closestSegmentIndex(wps, ev.waterMid);
      const bridge = hazards.findRiverBridgePair(wps[segIdx], wps[segIdx + 1], ev.waterMid);
      if (bridge) {
        const nextWps = [...wps.slice(0, segIdx + 1), bridge[0], bridge[1], ...wps.slice(segIdx + 1)];
        const nextEv = evaluateCurveHazards(nextWps);
        if (nextEv.maxWaterTiles + 0.5 < ev.maxWaterTiles) {
          wps = nextWps;
          continue;
        }
      }
    }

    if (ev.worstRampDist < 1.9 && ev.worstRampSample) {
      const segIdx = closestSegmentIndex(wps, ev.worstRampSample);
      const a = wps[segIdx];
      const b = wps[segIdx + 1];
      const hit = ev.worstRampSample;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy) || 1;
      const px = -dy / len;
      const py = dx / len;
      const tryDirs: [number, number][] = [
        [px, py],
        [-px, -py],
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ];
      let bestWps: TileCoord[] | null = null;
      let bestDist = ev.worstRampDist;
      for (const rad of [7, 11, 14]) {
        for (const [ux, uy] of tryDirs) {
          const cand: TileCoord = {
            x: Math.round(hit.x + ux * rad),
            y: Math.round(hit.y + uy * rad),
          };
          if (!hazards.isGoodDetourTile(cand.x, cand.y)) continue;
          const nextWps = [...wps.slice(0, segIdx + 1), cand, ...wps.slice(segIdx + 1)];
          const nextEv = evaluateCurveHazards(nextWps);
          if (nextEv.maxWaterTiles <= 6.2 && nextEv.worstRampDist > bestDist + 0.15) {
            bestDist = nextEv.worstRampDist;
            bestWps = nextWps;
          }
        }
        if (bestWps && bestDist >= 1.95) break;
      }
      if (bestWps) {
        wps = bestWps;
        continue;
      }
      const pinnedSet = new Set(stations.map((s) => `${s.x},${s.y}`));
      const bendIdx =
        !pinnedSet.has(`${a.x},${a.y}`) && segIdx > 0 && !isUnionInteriorCoord(a)
          ? segIdx
          : !pinnedSet.has(`${b.x},${b.y}`) && segIdx + 1 < wps.length - 1 && !isUnionInteriorCoord(b)
          ? segIdx + 1
          : -1;
      if (bendIdx >= 0) {
        const curPt = wps[bendIdx];
        const awayX = curPt.x - ev.worstRampSample.x;
        const awayY = curPt.y - ev.worstRampSample.y;
        const awayL = Math.hypot(awayX, awayY) || 1;
        const shifted: TileCoord = {
          x: Math.max(2, Math.min(GRID_W - 3, Math.round(curPt.x + (awayX / awayL) * 6))),
          y: Math.max(2, Math.min(GRID_H - 28, Math.round(curPt.y + (awayY / awayL) * 6))),
        };
        if (hazards.isGoodDetourTile(shifted.x, shifted.y)) {
          const nextWps = wps.slice();
          nextWps[bendIdx] = shifted;
          const nextEv = evaluateCurveHazards(nextWps);
          if (nextEv.worstRampDist > ev.worstRampDist + 0.15) {
            wps = nextWps;
            continue;
          }
        }
      }
    }

    if (ev.maxRoadTiles > MAX_CURVE_ROAD_RUN && ev.roadMid) {
      const segIdx = closestSegmentIndex(wps, ev.roadMid);
      const a = wps[segIdx];
      const b = wps[segIdx + 1];
      const hit = ev.roadMid;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy) || 1;
      const px = -dy / len;
      const py = dx / len;
      const tryDirs: [number, number][] = [
        [px, py],
        [-px, -py],
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ];
      let bestWps: TileCoord[] | null = null;
      let bestRoadTiles = ev.maxRoadTiles;
      for (const rad of [2.5, 4, 6, 8]) {
        for (const [ux, uy] of tryDirs) {
          const cand: TileCoord = {
            x: Math.round(hit.x + ux * rad),
            y: Math.round(hit.y + uy * rad),
          };
          if (!hazards.isGoodDetourTile(cand.x, cand.y, true)) continue;
          if (!isSmoothDetourTriple(a, cand, b, 0.35)) continue;
          const nextWps = [...wps.slice(0, segIdx + 1), cand, ...wps.slice(segIdx + 1)];
          if (!hasSmoothWaypoints(nextWps)) continue;
          const nextEv = evaluateCurveHazards(nextWps);
          if (
            nextEv.worstAirportDist >= AIRPORT_CURVE_PAD &&
            nextEv.worstUnivDist >= UNIV_CURVE_PAD &&
            nextEv.worstRampDist >= 1.9 &&
            nextEv.maxWaterTiles <= 6.2 &&
            nextEv.maxRoadTiles < bestRoadTiles - 0.4
          ) {
            bestRoadTiles = nextEv.maxRoadTiles;
            bestWps = nextWps;
          }
        }
        if (bestWps && bestRoadTiles <= MAX_CURVE_ROAD_RUN) break;
      }
      if (!bestWps) {
        const pinnedSet = new Set(stations.map((s) => `${s.x},${s.y}`));
        for (const idxTry of [segIdx, segIdx + 1]) {
          if (idxTry <= 0 || idxTry >= wps.length - 1) continue;
          const ptTry = wps[idxTry];
          if (pinnedSet.has(`${ptTry.x},${ptTry.y}`) || isUnionInteriorCoord(ptTry)) continue;
          for (const rad of [2.5, 4]) {
            for (const [ux, uy] of tryDirs) {
              const shifted: TileCoord = {
                x: Math.round(ptTry.x + ux * rad),
                y: Math.round(ptTry.y + uy * rad),
              };
              if (!hazards.isGoodDetourTile(shifted.x, shifted.y, true) || hazards.isSurfaceRoadTile(shifted.x, shifted.y)) {
                continue;
              }
              const nextWps = wps.slice();
              nextWps[idxTry] = shifted;
              if (!hasSmoothWaypoints(nextWps)) continue;
              const nextEv = evaluateCurveHazards(nextWps);
              if (
                nextEv.worstAirportDist >= AIRPORT_CURVE_PAD &&
                nextEv.worstUnivDist >= UNIV_CURVE_PAD &&
                nextEv.worstRampDist >= 1.9 &&
                nextEv.maxWaterTiles <= 6.2 &&
                nextEv.maxRoadTiles < bestRoadTiles - 0.4
              ) {
                bestRoadTiles = nextEv.maxRoadTiles;
                bestWps = nextWps;
              }
            }
          }
        }
      }
      if (bestWps) {
        wps = bestWps;
        continue;
      }
    }

    break;
  }

  // Smooth out any overly tight unpinned S-bends / doglegs when terrain hazards stay clear
  const pinnedFinal = new Set(stations.map((s) => `${s.x},${s.y}`));
  for (let pass = 0; pass < 3; pass++) {
    let changed = false;
    for (let i = 1; i < wps.length - 1; i++) {
      const curr = wps[i];
      if (pinnedFinal.has(`${curr.x},${curr.y}`) || isUnionInteriorCoord(curr)) continue;
      const prev = wps[i - 1];
      const next = wps[i + 1];
      if (isSmoothDetourTriple(prev, curr, next, 0.45)) continue;
      const withoutWps = [...wps.slice(0, i), ...wps.slice(i + 1)];
      const evDrop = evaluateCurveHazards(withoutWps);
      if (
        evDrop.worstAirportDist >= AIRPORT_CURVE_PAD &&
        evDrop.worstUnivDist >= UNIV_CURVE_PAD &&
        evDrop.worstRampDist >= 1.9 &&
        evDrop.maxWaterTiles <= 6.2 &&
        evDrop.maxRoadTiles <= MAX_CURVE_ROAD_RUN + 1.5
      ) {
        wps = withoutWps;
        changed = true;
        i--;
        continue;
      }
      const midPt: TileCoord = {
        x: Math.round((prev.x + curr.x + next.x) / 3),
        y: Math.round((prev.y + curr.y + next.y) / 3),
      };
      if (hazards.isGoodDetourTile(midPt.x, midPt.y, true)) {
        const relaxedWps = wps.slice();
        relaxedWps[i] = midPt;
        const evRelax = evaluateCurveHazards(relaxedWps);
        if (
          evRelax.worstAirportDist >= AIRPORT_CURVE_PAD &&
          evRelax.worstUnivDist >= UNIV_CURVE_PAD &&
          evRelax.worstRampDist >= 1.9 &&
          evRelax.maxWaterTiles <= 6.2
        ) {
          wps = relaxedWps;
          changed = true;
        }
      }
    }
    if (!changed) break;
  }

  return traceRailWaypoints(wps);
}

export function stampRegionalRowMaskAndStubs(
  buf: CityGridBuffers,
  regionalLines: RegionalLine[]
): void {
  const {
    zoneArr,
    densityArr,
    roadTierArr,
    regionalRowArr,
    airportTileSet,
    universityTileSet,
  } = buf;
  const hasMask = Boolean(buf.reservationMask);
  const resState = hasMask ? ensureReservationState(buf) : null;
  const seenStationKey = new Set<string>();

  const stampRegionalRow = (line: RegionalLine) => {
    const samples = sampleRegionalCurveTileCenters(line.path, line.stations, 5.5, 0.22);
    for (const s of samples) {
      const bx = Math.floor(s.x);
      const by = Math.floor(s.y);
      for (let oy = -1; oy <= 1; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          const tx = bx + ox;
          const ty = by + oy;
          if (!inBounds(tx, ty)) continue;
          if (Math.hypot(tx + 0.5 - s.x, ty + 0.5 - s.y) > 0.68) continue;
          const ti = idxOf(tx, ty);
          if (airportTileSet.has(ti) || universityTileSet.has(ti)) continue;
          if (roadTierArr[ti] > 0) {
            regionalRowArr[ti] = 2;
          } else if (zoneArr[ti] !== 0) {
            regionalRowArr[ti] = 1;
            if (zoneArr[ti] !== 6) {
              zoneArr[ti] = 1;
              densityArr[ti] = 0;
            }
          }
          if (resState) resState.mask[ti] |= MASK_RAIL_CORRIDOR;
        }
      }
    }
    for (const st of line.stations) {
      if (!inBounds(st.x, st.y)) continue;
      const ti = idxOf(st.x, st.y);
      if (roadTierArr[ti] === 0 && zoneArr[ti] !== 0) {
        regionalRowArr[ti] = 1;
        if (zoneArr[ti] !== 6) {
          zoneArr[ti] = 1;
          densityArr[ti] = 0;
        }
      }
      if (resState) {
        resState.mask[ti] |= MASK_RAIL_CORRIDOR | MASK_RAIL_STATION;
        const sk = `${st.x},${st.y}`;
        if (!st.isUnion && !seenStationKey.has(sk)) {
          seenStationKey.add(sk);
          resState.stubs.push({
            id: `reg_st_${st.x}_${st.y}`,
            source: 'regional_station',
            x: st.x,
            y: st.y,
            dirX: 0,
            dirY: 0,
            axis: 'H',
            tier: 2,
            allowConnectToLocal: true,
          });
        }
      }
    }
  };
  for (const rl of regionalLines) {
    stampRegionalRow(rl);
  }
}

export function seedRegionalStationVillages(
  buf: CityGridBuffers,
  unionSpot: TileCoord,
  regionalLines: RegionalLine[]
): void {
  const {
    rng,
    zoneArr,
    densityArr,
    roadTierArr,
    regionalRowArr,
    airportTileSet,
    universityTileSet,
  } = buf;

  // Seed organic transit-oriented village pockets around non-Union regional stations
  const seedRegionalStationVillage = (
    st: { x: number; y: number; isUnion?: boolean },
    isInnerHub: boolean
  ) => {
    if (st.isUnion) return;
    const baseRadius = isInnerHub ? 7.2 : 5.8;
    const phaseA = rng() * Math.PI * 2;
    const phaseB = rng() * Math.PI * 2;
    const rCeil = Math.ceil(baseRadius + 2);

    const hasNearbySurfaceRoad = (tx: number, ty: number, maxR = 4): boolean => {
      for (let dy = -maxR; dy <= maxR; dy++) {
        for (let dx = -maxR; dx <= maxR; dx++) {
          if (Math.abs(dx) + Math.abs(dy) > maxR + 1) continue;
          const nx = tx + dx;
          const ny = ty + dy;
          if (!inBounds(nx, ny)) continue;
          const rt = roadTierArr[idxOf(nx, ny)];
          if (rt >= 1 && rt <= 4) return true;
        }
      }
      return false;
    };

    for (let dy = -rCeil; dy <= rCeil; dy++) {
      for (let dx = -rCeil; dx <= rCeil; dx++) {
        const tx = st.x + dx;
        const ty = st.y + dy;
        if (!inBounds(tx, ty)) continue;
        const ti = idxOf(tx, ty);
        if (roadTierArr[ti] > 0 || regionalRowArr[ti] > 0) continue;
        if (zoneArr[ti] !== 1) continue;
        if (airportTileSet.has(ti) || universityTileSet.has(ti)) continue;

        const angle = Math.atan2(dy, dx);
        const organicR =
          baseRadius *
          (0.84 + 0.24 * Math.sin(angle * 2 + phaseA) + 0.16 * Math.cos(angle * 3 - phaseB));
        const dist = Math.hypot(dx, dy);
        if (dist > organicR) continue;
        if (dist > 2.5 && !hasNearbySurfaceRoad(tx, ty, 4)) continue;

        const fillProb =
          dist <= 2.4 ? 0.86 : dist <= organicR * 0.68 ? 0.68 : 0.38;
        if (rng() > fillProb) continue;

        const touchesMainRoad = hasNearbySurfaceRoad(tx, ty, 1);
        const commChance = dist <= 2.2 ? 0.42 : touchesMainRoad ? 0.24 : 0.08;
        zoneArr[ti] = rng() < commChance ? 3 : 2;
        densityArr[ti] = dist <= 2.3 && (isInnerHub || rng() < 0.45) ? 2 : 1;
      }
    }
  };

  for (const rl of regionalLines) {
    for (let sIdx = 0; sIdx < rl.stations.length; sIdx++) {
      const st = rl.stations[sIdx];
      if (st.isUnion) continue;
      const distUnion = Math.hypot(st.x - unionSpot.x, st.y - unionSpot.y);
      seedRegionalStationVillage(st, distUnion < 76);
    }
  }
}

export function stampRegionalRowAndVillages(
  buf: CityGridBuffers,
  unionSpot: TileCoord,
  regionalLines: RegionalLine[]
): void {
  stampRegionalRowMaskAndStubs(buf, regionalLines);
  if (!buf.reservationMask) {
    seedRegionalStationVillages(buf, unionSpot, regionalLines);
  }
}
