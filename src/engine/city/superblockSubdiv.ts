import {
  GRID_H,
  GRID_W,
  TOTAL_TILES,
  isConcessionRoadTier,
  isSurfaceRoadTier,
} from '../../types/game';
import type { CorridorManifest } from './corridorManifest';
import {
  BFS_DIRS,
  CityGridBuffers,
  hasParallelSurfaceRoadNeighbor,
  idxOf,
  inBounds,
  markAxis,
} from './genHelpers';
import {
  MASK_CLEARWAY,
  MASK_ISLAND,
  MASK_MACRO_HARD,
  MASK_RAIL_STATION,
  MASK_SUPER_PARCEL,
  canBridgeWaterSpanForBuf,
  connectStubToMainNetwork,
  ensureReservationState,
  getConsecutiveRailOverlapLen,
  hasMaskFlag,
} from './macroReservation';

/**
 * Phase 3: Subdivides open superblocks between Primary Arterials into Stage-A Collector (Tier 2)
 * and Local (Tier 1) streets respecting `ReservationMask`, shifting +-1 around longitudinal rail
 * overlaps, preserving cross-river alignment, and extending all remaining ConnectorStubs.
 */
export function subdivideSuperblocksAndConnectStubs(
  buf: CityGridBuffers,
  manifest: CorridorManifest
): void {
  const {
    rng,
    dtX,
    dtY,
    zoneArr,
    densityArr,
    roadTierArr,
    roadAxisArr,
    roadGradeArr,
    regionalRowArr,
    bridges,
    airportTileSet,
    universityTileSet,
    portTileSet,
  } = buf;
  const { mask, stubs } = ensureReservationState(buf);

  const hHighwayY = manifest.hHighway.coord;
  const vHighwayX = manifest.vHighway.coord;
  const hYByX = manifest.hHighway.coordByPos;
  const hAxisByX = manifest.hHighway.axisByPos;
  const vXByY = manifest.vHighway.coordByPos;
  const vAxisByY = manifest.vHighway.axisByPos;
  const southHighwayTerminusY = manifest.southHighwayTerminusY;

  const isNearRealizedCorridor = (
    axis: 'H' | 'V',
    coord: number,
    minClear: number,
    pos?: number
  ): boolean => {
    for (const rc of manifest.realizedCorridors) {
      if (rc.axis !== axis) continue;
      if (pos !== undefined && pos >= 0 && pos < rc.coordByPos.length) {
        const cAt = rc.coordByPos[pos];
        if (cAt >= 0 && coord >= cAt - minClear && coord <= cAt + 1 + minClear) {
          return true;
        }
      } else if (coord >= rc.baseCoord - minClear && coord <= rc.baseCoord + 1 + minClear) {
        return true;
      }
    }
    return false;
  };
  const isNearHMajor = (y: number, minClear = 2): boolean => {
    return (
      manifest.hArterials.some((a) => y >= a.baseCoord - minClear && y <= a.baseCoord + 1 + minClear) ||
      isNearRealizedCorridor('H', y, minClear)
    );
  };
  const isNearVMajor = (x: number, minClear = 2): boolean => {
    return (
      manifest.vArterials.some((a) => x >= a.baseCoord - minClear && x <= a.baseCoord + 1 + minClear) ||
      isNearRealizedCorridor('V', x, minClear)
    );
  };

  const blockedMask =
    MASK_ISLAND | MASK_MACRO_HARD | MASK_CLEARWAY | MASK_RAIL_STATION | MASK_SUPER_PARCEL;

  const canStampSubdivLand = (
    tx: number,
    ty: number,
    axis: 'H' | 'V',
    isCollector: boolean
  ): boolean => {
    if (!inBounds(tx, ty)) return false;
    const ti = idxOf(tx, ty);
    if (zoneArr[ti] === 0) return false;
    if ((mask[ti] & blockedMask) !== 0) return false;
    if (!isCollector && zoneArr[ti] === 1) return false;
    const rt = roadTierArr[ti];
    if (rt === 5 || rt === 6) return false;
    if ((regionalRowArr[ti] ?? 0) > 0 && getConsecutiveRailOverlapLen(buf, tx, ty, axis, 4) >= 4) {
      return false;
    }
    if (rt === 0 && hasParallelSurfaceRoadNeighbor(roadTierArr, roadAxisArr, tx, ty, axis)) {
      return false;
    }
    if (
      rt === 0 &&
      isNearRealizedCorridor(axis, axis === 'H' ? ty : tx, 1, axis === 'H' ? tx : ty)
    ) {
      return false;
    }
    if (axis === 'H') {
      if (
        (ty > 0 &&
          roadTierArr[idxOf(tx, ty - 1)] === 5 &&
          roadAxisArr[idxOf(tx, ty - 1)] === 'H') ||
        (ty + 1 < GRID_H &&
          roadTierArr[idxOf(tx, ty + 1)] === 5 &&
          roadAxisArr[idxOf(tx, ty + 1)] === 'H')
      ) {
        return false;
      }
    } else if (
      (tx > 0 &&
        roadTierArr[idxOf(tx - 1, ty)] === 5 &&
        roadAxisArr[idxOf(tx - 1, ty)] === 'V') ||
      (tx + 1 < GRID_W &&
        roadTierArr[idxOf(tx + 1, ty)] === 5 &&
        roadAxisArr[idxOf(tx + 1, ty)] === 'V')
    ) {
      return false;
    }
    return true;
  };

  const stampSegmentLine = (
    axis: 'H' | 'V',
    baseCoord: number,
    isCollector: boolean,
    pinnedBridgeLine: boolean
  ) => {
    const pickLineCoord = (): number => {
      // Check if baseCoord runs longitudinally along regional rail (>= 4 consecutive overlap); if so shift +-1
      let longOverlap = 0;
      const spanMax = axis === 'H' ? GRID_W - 12 : GRID_H - 4;
      for (let p = 12; p < spanMax; p++) {
        const tx = axis === 'H' ? p : baseCoord;
        const ty = axis === 'H' ? baseCoord : p;
        const ti = idxOf(tx, ty);
        if ((regionalRowArr[ti] ?? 0) > 0 && getConsecutiveRailOverlapLen(buf, tx, ty, axis, 4) >= 4) {
          longOverlap++;
        }
      }
      if (longOverlap === 0 || pinnedBridgeLine) return baseCoord;

      for (const delta of [-1, 1]) {
        const cand = baseCoord + delta;
        if (cand < 12 || cand >= (axis === 'H' ? GRID_H - 4 : GRID_W - 12)) continue;
        if (axis === 'H' ? isNearHMajor(cand, 2) : isNearVMajor(cand, 2)) continue;
        let candOverlap = 0;
        let parallelHit = 0;
        for (let p = 12; p < spanMax; p += 2) {
          const tx = axis === 'H' ? p : cand;
          const ty = axis === 'H' ? cand : p;
          const ti = idxOf(tx, ty);
          if ((regionalRowArr[ti] ?? 0) > 0 && getConsecutiveRailOverlapLen(buf, tx, ty, axis, 4) >= 4) {
            candOverlap++;
          }
          if (hasParallelSurfaceRoadNeighbor(roadTierArr, roadAxisArr, tx, ty, axis)) {
            parallelHit++;
          }
        }
        if (candOverlap === 0 && parallelHit === 0) return cand;
      }
      return baseCoord;
    };

    const coord = pickLineCoord();
    const pMin = 12;
    const pMax = axis === 'H' ? GRID_W - 13 : GRID_H - 5;

    let pos = pMin;
    while (pos <= pMax) {
      const tx = axis === 'H' ? pos : coord;
      const ty = axis === 'H' ? coord : pos;
      if (!inBounds(tx, ty)) {
        pos++;
        continue;
      }
      const ti = idxOf(tx, ty);
      const rt = roadTierArr[ti];

      // Bridge water if collector & safe river span
      if (zoneArr[ti] === 0) {
        if (
          isCollector &&
          (mask[ti] & (MASK_ISLAND | MASK_MACRO_HARD | MASK_RAIL_STATION)) === 0 &&
          canBridgeWaterSpanForBuf(buf, tx, ty, axis)
        ) {
          if (roadTierArr[ti] === 0) {
            roadTierArr[ti] = 2;
            markAxis(roadAxisArr, ti, axis);
            bridges.push({ x: tx, y: ty, axis, tier: 2 });
          }
        }
        pos++;
        continue;
      }

      // Cross highway strip cleanly on both straight and 45° bend stretches (keep diagonal axis intact)
      if (rt === 5) {
        const hwCenter =
          axis === 'H' ? (vXByY ? vXByY[ty] : vHighwayX) : (hYByX ? hYByX[tx] : hHighwayY);
        const hwAxis = roadAxisArr[ti];
        const hwSegAx =
          axis === 'H' ? (vAxisByY ? vAxisByY[ty] : 'V') : (hAxisByX ? hAxisByX[tx] : 'H');
        const isDiag =
          hwAxis === 'NE' || hwAxis === 'NW' || hwSegAx === 'NE' || hwSegAx === 'NW';
        const distFromCenter = Math.abs((axis === 'H' ? tx : ty) - hwCenter);
        if (distFromCenter <= 1) {
          const entryPos = hwCenter - 2;
          const exitPos = hwCenter + 2;
          const inBoundsOpp = entryPos >= pMin && exitPos <= pMax;
          if (inBoundsOpp) {
            const exX = axis === 'H' ? entryPos : coord;
            const exY = axis === 'H' ? coord : entryPos;
            const outX = axis === 'H' ? exitPos : coord;
            const outY = axis === 'H' ? coord : exitPos;
            const entryOk =
              isSurfaceRoadTier(roadTierArr[idxOf(exX, exY)]) ||
              canStampSubdivLand(exX, exY, axis, isCollector);
            const exitOk =
              isSurfaceRoadTier(roadTierArr[idxOf(outX, outY)]) ||
              canStampSubdivLand(outX, outY, axis, isCollector);
            if (entryOk && exitOk) {
              // Ensure none of the 3 highway tiles is an interchange (grade === 3) or blocked
              let stripOk = true;
              for (let d = -1; d <= 1; d++) {
                const hx = axis === 'H' ? hwCenter + d : coord;
                const hy = axis === 'H' ? coord : hwCenter + d;
                if (
                  !inBounds(hx, hy) ||
                  roadGradeArr[idxOf(hx, hy)] === 3 ||
                  roadTierArr[idxOf(hx, hy)] !== 5
                ) {
                  stripOk = false;
                  break;
                }
              }
              if (stripOk) {
                for (let d = -1; d <= 1; d++) {
                  const hx = axis === 'H' ? hwCenter + d : coord;
                  const hy = axis === 'H' ? coord : hwCenter + d;
                  const hi = idxOf(hx, hy);
                  roadGradeArr[hi] = axis === 'H' ? 1 : 2;
                  if (!isDiag && roadAxisArr[hi] !== 'NE' && roadAxisArr[hi] !== 'NW') {
                    roadAxisArr[hi] = 'X';
                  }
                }
              }
            }
          }
        }
        pos++;
        continue;
      }

      if (rt > 0) {
        if (isSurfaceRoadTier(rt) && (isCollector || zoneArr[ti] !== 1)) {
          markAxis(roadAxisArr, ti, axis);
        }
        pos++;
        continue;
      }

      if (canStampSubdivLand(tx, ty, axis, isCollector)) {
        roadTierArr[ti] = isCollector ? 2 : 1;
        markAxis(roadAxisArr, ti, axis);
      }
      pos++;
    }
  };

  // Subdivide horizontal & vertical Collectors / Locals with seeded variable block cadence
  // (4-6 inner urban / 5-8 outer suburban), keeping sharedBridgeRows pinned across the river
  const pickBlockStep = (coord: number, dtCoord: number): number => {
    const r = rng();
    if (Math.abs(coord - dtCoord) <= 44) {
      return r < 0.25 ? 4 : r < 0.75 ? 5 : 6;
    }
    return r < 0.25 ? 5 : r < 0.6 ? 6 : r < 0.85 ? 7 : 8;
  };

  const placedHRows: number[] = [];
  const pinnedHSet = new Set<number>(manifest.sharedBridgeRows);
  const candidateHRows: { y: number; pinned: boolean }[] = manifest.sharedBridgeRows
    .filter((y) => y >= 12 && y < GRID_H - 4 && !isNearHMajor(y, 2))
    .map((y) => ({ y, pinned: true }));
  for (let y = 12 + Math.floor(rng() * 2); y < GRID_H - 4; y += pickBlockStep(y, dtY)) {
    if (isNearHMajor(y, 2)) continue;
    if (candidateHRows.some((c) => Math.abs(c.y - y) <= 2)) continue;
    candidateHRows.push({ y, pinned: false });
  }
  candidateHRows.sort((a, b) => a.y - b.y);
  let hLocalParity = 0;
  for (const cand of candidateHRows) {
    if (placedHRows.some((ry) => Math.abs(ry - cand.y) <= 2)) continue;
    const isOuter = Math.abs(cand.y - dtY) > 48;
    const isCollector = cand.pinned || hLocalParity++ % 2 === 0;
    // Skip ~35% of continuous outer local rows so the per-block staggered T-junction pass varies suburbs
    if (!isCollector && isOuter && rng() < 0.35) continue;
    placedHRows.push(cand.y);
    stampSegmentLine('H', cand.y, isCollector, pinnedHSet.has(cand.y));
  }

  const placedVCols: number[] = [];
  let vLocalParity = 0;
  for (let x = 12 + Math.floor(rng() * 2); x < GRID_W - 12; x += pickBlockStep(x, dtX)) {
    if (isNearVMajor(x, 2)) continue;
    if (placedVCols.some((rx) => Math.abs(rx - x) <= 2)) continue;
    const isOuter = Math.abs(x - dtX) > 48;
    const isCollector = vLocalParity++ % 2 === 0;
    if (!isCollector && isOuter && rng() < 0.35) continue;
    placedVCols.push(x);
    stampSegmentLine('V', x, isCollector, false);
  }

  // Per-superblock staggered T-junction pass inside wide outer suburban blocks (edge-to-edge Tier 1 only)
  const sortedHBounds = [
    ...new Set([
      ...manifest.hArterials.map((a) => a.baseCoord),
      ...manifest.hArterials.map((a) => a.baseCoord + 1),
      ...placedHRows,
    ]),
  ]
    .filter((y) => y >= 12 && y < GRID_H - 4)
    .sort((a, b) => a - b);
  const sortedVBounds = [
    ...new Set([
      ...manifest.vArterials.map((a) => a.baseCoord),
      ...manifest.vArterials.map((a) => a.baseCoord + 1),
      ...placedVCols,
    ]),
  ]
    .filter((x) => x >= 12 && x < GRID_W - 12)
    .sort((a, b) => a - b);

  const tryStampBoundedLocal = (
    axis: 'H' | 'V',
    coord: number,
    startBound: number,
    endBound: number
  ): boolean => {
    const sx = axis === 'H' ? startBound : coord;
    const sy = axis === 'H' ? coord : startBound;
    const ex = axis === 'H' ? endBound : coord;
    const ey = axis === 'H' ? coord : endBound;
    if (!inBounds(sx, sy) || !inBounds(ex, ey)) return false;
    if (!isSurfaceRoadTier(roadTierArr[idxOf(sx, sy)]) || !isSurfaceRoadTier(roadTierArr[idxOf(ex, ey)])) {
      return false;
    }
    const segTiles: { x: number; y: number }[] = [];
    for (let p = startBound + 1; p < endBound; p++) {
      const tx = axis === 'H' ? p : coord;
      const ty = axis === 'H' ? coord : p;
      const ti = idxOf(tx, ty);
      if (roadTierArr[ti] > 0) return false;
      if (!canStampSubdivLand(tx, ty, axis, false)) return false;
      segTiles.push({ x: tx, y: ty });
    }
    if (segTiles.length === 0) return false;
    for (const pt of segTiles) {
      const ti = idxOf(pt.x, pt.y);
      roadTierArr[ti] = 1;
      markAxis(roadAxisArr, ti, axis);
    }
    markAxis(roadAxisArr, idxOf(sx, sy), axis);
    markAxis(roadAxisArr, idxOf(ex, ey), axis);
    return true;
  };

  for (let yi = 0; yi < sortedHBounds.length - 1; yi++) {
    const y0 = sortedHBounds[yi];
    const y1 = sortedHBounds[yi + 1];
    const hGap = y1 - y0;
    if (hGap < 4) continue;
    for (let xi = 0; xi < sortedVBounds.length - 1; xi++) {
      const x0 = sortedVBounds[xi];
      const x1 = sortedVBounds[xi + 1];
      const wGap = x1 - x0;
      if (wGap < 4) continue;
      const cx = (x0 + x1) * 0.5;
      const cy = (y0 + y1) * 0.5;
      if (Math.hypot(cx - dtX, cy - dtY) <= 44) continue;
      if (wGap >= 8 && (wGap >= 10 || rng() < 0.7)) {
        const midX = Math.floor((x0 + x1) * 0.5);
        const offsets = rng() < 0.5 ? [-1, 1, 0, -2, 2] : [1, -1, 0, 2, -2];
        for (const off of offsets) {
          const candX = midX + off;
          if (candX <= x0 + 2 || candX >= x1 - 2) continue;
          if (tryStampBoundedLocal('V', candX, y0, y1)) break;
        }
      }
      if (hGap >= 8 && (hGap >= 10 || rng() < 0.7)) {
        const midY = Math.floor((y0 + y1) * 0.5);
        const offsets = rng() < 0.5 ? [-1, 1, 0, -2, 2] : [1, -1, 0, 2, -2];
        for (const off of offsets) {
          const candY = midY + off;
          if (candY <= y0 + 2 || candY >= y1 - 2) continue;
          if (tryStampBoundedLocal('H', candY, x0, x1)) break;
        }
      }
    }
  }

  // Connect all remaining Phase 1A ConnectorStubs (major parkway/hubs first, then campus/ferry/stations)
  const stubPriority = (s: (typeof stubs)[number]): number => {
    if (s.source === 'airport_parkway') return 0;
    if (s.source === 'union_hub') return 1;
    if (s.source === 'port') return 2;
    if (s.source === 'university') return 3;
    return 4;
  };
  const orderedStubs = [...stubs].sort(
    (a, b) => stubPriority(a) - stubPriority(b) || b.tier - a.tier
  );
  for (const stub of orderedStubs) {
    connectStubToMainNetwork(buf, stub);
  }

  // District-driven continuous through-street pass for any urban block pinched > 4 tiles by super-parcels/rail
  const isDistRuleExemptTile = (ti: number): boolean =>
    zoneArr[ti] === 0 ||
    zoneArr[ti] === 5 ||
    regionalRowArr[ti] > 0 ||
    airportTileSet.has(ti) ||
    universityTileSet.has(ti) ||
    portTileSet.has(ti);

  const computeDistToSurfaceRoad = (): Int16Array => {
    const dist = new Int16Array(TOTAL_TILES).fill(999);
    const roadQ: number[] = [];
    for (let i = 0; i < TOTAL_TILES; i++) {
      if (isSurfaceRoadTier(roadTierArr[i])) {
        dist[i] = 0;
        roadQ.push(i);
      }
    }
    let head = 0;
    while (head < roadQ.length) {
      const ci = roadQ[head++];
      const cx = ci % GRID_W;
      const cy = Math.floor(ci / GRID_W);
      const nd = dist[ci] + 1;
      if (nd > 6) continue;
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
        if (nd < dist[ni]) {
          dist[ni] = nd;
          roadQ.push(ni);
        }
      }
    }
    return dist;
  };

  const isBuiltDistrictTile = (tx: number, ty: number): boolean => {
    if (Math.hypot(tx - dtX, ty - dtY) < 44) return true;
    const ti = idxOf(tx, ty);
    if ((densityArr[ti] || 0) >= 2 || zoneArr[ti] === 3 || zoneArr[ti] === 6) return true;
    let devCount = 0;
    for (let dy = -3; dy <= 3; dy++) {
      for (let dx = -3; dx <= 3; dx++) {
        const nx = tx + dx;
        const ny = ty + dy;
        if (!inBounds(nx, ny)) continue;
        const ni = idxOf(nx, ny);
        const nz = zoneArr[ni];
        if ((nz === 2 || nz === 3 || nz === 4 || nz === 6) && roadTierArr[ni] === 0) {
          devCount++;
          if (devCount >= 14) return true;
        }
      }
    }
    return false;
  };

  const tryStampThroughStreet = (sx: number, sy: number): boolean => {
    let bestChain: { tiles: { x: number; y: number }[]; axis: 'H' | 'V'; score: number } | null = null;
    for (const axis of ['H', 'V'] as const) {
      const dx = axis === 'H' ? 1 : 0;
      const dy = axis === 'V' ? 1 : 0;
      const traceDir = (dir: 1 | -1) => {
        const seg: { x: number; y: number }[] = [];
        let endTier = 0;
        for (let step = dir === 1 ? 1 : 0; step <= 20; step++) {
          const cx = sx + dx * dir * step;
          const cy = sy + dy * dir * step;
          if (!inBounds(cx, cy)) break;
          const ci = idxOf(cx, cy);
          const rt = roadTierArr[ci];
          if (isSurfaceRoadTier(rt)) {
            if (isConcessionRoadTier(rt)) break;
            endTier = rt;
            break;
          }
          if (rt === 5 || rt === 6) break;
          if (isDistRuleExemptTile(ci) || hasMaskFlag(mask, ci, blockedMask)) break;
          if (hasParallelSurfaceRoadNeighbor(roadTierArr, roadAxisArr, cx, cy, axis)) break;
          seg.push({ x: cx, y: cy });
        }
        return { seg, endTier };
      };
      const neg = traceDir(-1);
      const pos = traceDir(1);
      if (neg.endTier === 0 || pos.endTier === 0) continue;
      const combined = [...neg.seg.reverse(), ...pos.seg];
      if (combined.length === 0 || combined.length > 24) continue;
      const score = combined.length - (neg.endTier >= 2 ? 3 : 0) - (pos.endTier >= 2 ? 3 : 0);
      if (!bestChain || score < bestChain.score) {
        bestChain = { tiles: combined, axis, score };
      }
    }
    if (!bestChain) return false;
    for (const seg of bestChain.tiles) {
      const si = idxOf(seg.x, seg.y);
      if (roadTierArr[si] === 0) {
        roadTierArr[si] = 1;
        markAxis(roadAxisArr, si, bestChain.axis);
      }
    }
    return true;
  };

  let distToRoad = computeDistToSurfaceRoad();
  for (let pass = 0; pass < 3; pass++) {
    let stamped = false;
    for (let y = 8; y < GRID_H - 4; y += 2) {
      for (let x = 8; x < GRID_W - 8; x += 2) {
        const i = idxOf(x, y);
        const z = zoneArr[i];
        if (
          (z === 2 || z === 3 || z === 4 || z === 6) &&
          roadTierArr[i] === 0 &&
          !isDistRuleExemptTile(i) &&
          !hasMaskFlag(mask, i, blockedMask) &&
          distToRoad[i] > 4 &&
          isBuiltDistrictTile(x, y)
        ) {
          if (tryStampThroughStreet(x, y)) {
            distToRoad = computeDistToSurfaceRoad();
            stamped = true;
          }
        }
      }
    }
    if (!stamped) break;
  }

  // Ensure highway overpass flags align cleanly where local/collector segments cross straight or 45° highways
  for (let x = 0; x < GRID_W; x++) {
    const hy = hYByX ? hYByX[x] : hHighwayY;
    const hAx = hAxisByX ? hAxisByX[x] : 'H';
    const vxAtH = vXByY ? vXByY[hy] : vHighwayX;
    if (x >= vxAtH - 1 && x <= vxAtH + 1) continue;
    const nI = hy >= 2 ? idxOf(x, hy - 2) : -1;
    const sI = hy + 2 < GRID_H ? idxOf(x, hy + 2) : -1;
    const nRoad = nI >= 0 ? roadTierArr[nI] : 0;
    const sRoad = sI >= 0 ? roadTierArr[sI] : 0;
    const nPerp = nI >= 0 && (roadAxisArr[nI] === 'V' || roadAxisArr[nI] === 'X');
    const sPerp = sI >= 0 && (roadAxisArr[sI] === 'V' || roadAxisArr[sI] === 'X');
    if (isSurfaceRoadTier(nRoad) && isSurfaceRoadTier(sRoad) && nPerp && sPerp) {
      const keepDiag = hAx === 'NW' || hAx === 'NE';
      for (let dy = -1; dy <= 1; dy++) {
        const hi = idxOf(x, hy + dy);
        if (zoneArr[hi] !== 0 && roadTierArr[hi] === 5 && roadGradeArr[hi] === 0) {
          roadGradeArr[hi] = 2;
          if (!keepDiag && roadAxisArr[hi] !== 'NW' && roadAxisArr[hi] !== 'NE') {
            roadAxisArr[hi] = 'X';
          }
        }
      }
    }
  }
  for (let y = 12; y < southHighwayTerminusY; y++) {
    const vx = vXByY ? vXByY[y] : vHighwayX;
    const vAx = vAxisByY ? vAxisByY[y] : 'V';
    const hyAtV = hYByX ? hYByX[vx] : hHighwayY;
    if (y >= hyAtV - 1 && y <= hyAtV + 1) continue;
    const wI = vx >= 2 ? idxOf(vx - 2, y) : -1;
    const eI = vx + 2 < GRID_W ? idxOf(vx + 2, y) : -1;
    const wRoad = wI >= 0 ? roadTierArr[wI] : 0;
    const eRoad = eI >= 0 ? roadTierArr[eI] : 0;
    const wPerp = wI >= 0 && (roadAxisArr[wI] === 'H' || roadAxisArr[wI] === 'X');
    const ePerp = eI >= 0 && (roadAxisArr[eI] === 'H' || roadAxisArr[eI] === 'X');
    if (isSurfaceRoadTier(wRoad) && isSurfaceRoadTier(eRoad) && wPerp && ePerp) {
      const keepDiag = vAx === 'NW' || vAx === 'NE';
      for (let dx = -1; dx <= 1; dx++) {
        const vi = idxOf(vx + dx, y);
        if (zoneArr[vi] !== 0 && roadTierArr[vi] === 5 && roadGradeArr[vi] === 0) {
          roadGradeArr[vi] = 1;
          if (!keepDiag && roadAxisArr[vi] !== 'NW' && roadAxisArr[vi] !== 'NE') {
            roadAxisArr[vi] = 'X';
          }
        }
      }
    }
  }
}
