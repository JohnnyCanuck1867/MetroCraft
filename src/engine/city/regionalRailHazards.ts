import { GRID_H, GRID_W, TileCoord } from '../../types/game';
import { CityGridBuffers, idxOf, inBounds } from './genHelpers';

export const MAX_SEG_ROAD_RUN = 3.8;
export const MAX_CURVE_ROAD_RUN = 4.2;
export const AIRPORT_SEG_PAD = 2.0;
export const AIRPORT_CURVE_PAD = 1.65;
export const UNIV_SEG_PAD = 1.6;
export const UNIV_CURVE_PAD = 1.35;
export const PORT_PAD = 1.15;

export interface SegmentAnalysis {
  maxWaterLen: number;
  waterMid: { x: number; y: number } | null;
  rampHit: { x: number; y: number } | null;
  airportHit: { x: number; y: number } | null;
  univHit: { x: number; y: number } | null;
  portHit: { x: number; y: number } | null;
  maxRoadLen: number;
  roadMid: { x: number; y: number } | null;
}

export interface RegionalRailHazardContext {
  rampTiles: { x: number; y: number }[];
  airportBlockedSet: Set<number>;
  airportCoords: { x: number; y: number }[];
  universityCoords: { x: number; y: number }[];
  portCoords: { x: number; y: number }[];
  minDistToRamps: (sx: number, sy: number) => number;
  minDistToAirport: (sx: number, sy: number) => number;
  minDistToUniversity: (sx: number, sy: number) => number;
  minDistToPort: (sx: number, sy: number) => number;
  isNearWater: (tx: number, ty: number, rad?: number) => boolean;
  isSurfaceRoadTile: (tx: number, ty: number) => boolean;
  nudgeOffRoad: (pt: TileCoord, maxShift?: number) => TileCoord;
  isGoodDetourTile: (x: number, y: number, requireOffRoad?: boolean) => boolean;
  analyzeSegment: (a: TileCoord, b: TileCoord) => SegmentAnalysis;
  findRiverBridgePair: (
    a: TileCoord,
    b: TileCoord,
    mid: { x: number; y: number }
  ) => [TileCoord, TileCoord] | null;
  findComplexBypass: (
    a: TileCoord,
    b: TileCoord,
    hit: { x: number; y: number },
    coords: { x: number; y: number }[],
    kind: 'airport' | 'univ' | 'port'
  ) => TileCoord | null;
  sanitizeLeg: (a: TileCoord, b: TileCoord, depth?: number) => TileCoord[];
}

export function buildSlopedRailLeg(a: TileCoord, b: TileCoord): TileCoord[] {
  const pts: TileCoord[] = [{ x: a.x, y: a.y }];
  let cx = a.x;
  let cy = a.y;
  const dx = Math.abs(b.x - a.x);
  const dy = Math.abs(b.y - a.y);
  const sx = a.x < b.x ? 1 : -1;
  const sy = a.y < b.y ? 1 : -1;
  let err = dx - dy;

  while (cx !== b.x || cy !== b.y) {
    const e2 = 2 * err;
    if (e2 > -dy && (e2 < dx || dx >= dy) && cx !== b.x) {
      err -= dy;
      cx += sx;
    } else if (cy !== b.y) {
      err += dx;
      cy += sy;
    } else if (cx !== b.x) {
      err -= dy;
      cx += sx;
    }
    pts.push({ x: cx, y: cy });
  }
  return pts;
}

export function traceRailWaypoints(waypoints: TileCoord[]): TileCoord[] {
  const out: TileCoord[] = [];
  for (let w = 0; w < waypoints.length - 1; w++) {
    const leg = buildSlopedRailLeg(waypoints[w], waypoints[w + 1]);
    leg.forEach((pt, idx) => {
      if (w === 0 || idx > 0) out.push(pt);
    });
  }
  return out;
}

export function createRegionalRailHazardContext(
  buf: CityGridBuffers
): RegionalRailHazardContext {
  const {
    zoneArr,
    roadTierArr,
    airportTileSet,
    airportClearwaySet,
    universityTileSet,
    portTileSet,
  } = buf;

  // Pre-collect 2x2 highway off-ramp tiles (roadTierArr === 6), Airport tiles, University tiles, and Port tiles
  const rampTiles: { x: number; y: number }[] = [];
  for (let y = 0; y < GRID_H; y++) {
    for (let x = 0; x < GRID_W; x++) {
      if (roadTierArr[idxOf(x, y)] === 6) rampTiles.push({ x, y });
    }
  }
  if (rampTiles.length === 0 && buf.plannedHighways) {
    const hw = buf.plannedHighways;
    const addPlannedRamp = (rx: number, ry: number) => {
      for (let dy = 0; dy < 2; dy++) {
        for (let dx = 0; dx < 2; dx++) {
          const x = rx + dx;
          const y = ry + dy;
          if (inBounds(x, y) && zoneArr[idxOf(x, y)] !== 0) {
            rampTiles.push({ x, y });
          }
        }
      }
    };
    (hw.rampXs ?? [62, buf.dtX, 196]).forEach((ax) => {
      const hyAt = hw.hYByX && ax >= 0 && ax < hw.hYByX.length ? hw.hYByX[ax] : hw.hY;
      addPlannedRamp(ax + 2, hyAt + 2);
      addPlannedRamp(ax - 2, hyAt - 3);
    });
    (hw.rampYs ?? [74, buf.dtY]).forEach((ay) => {
      const vxAt = hw.vXByY && ay >= 0 && ay < hw.vXByY.length ? hw.vXByY[ay] : hw.vX;
      addPlannedRamp(vxAt + 2, ay - 2);
      addPlannedRamp(vxAt - 3, ay + 2);
    });
    const vTermX =
      hw.vXByY && hw.vMaxY >= 0 && hw.vMaxY < hw.vXByY.length ? hw.vXByY[hw.vMaxY] : hw.vX;
    addPlannedRamp(vTermX - 3, hw.vMaxY - 1);
    addPlannedRamp(vTermX + 2, hw.vMaxY - 1);
    addPlannedRamp(hw.vX + 2, hw.hY + 2);
    addPlannedRamp(hw.vX - 3, hw.hY - 3);
    addPlannedRamp(hw.vX + 2, hw.hY - 3);
    addPlannedRamp(hw.vX - 3, hw.hY + 2);
  }
  const collectTileCoords = (set: Set<number>): { x: number; y: number }[] => {
    const out: { x: number; y: number }[] = [];
    set.forEach((ti) => out.push({ x: ti % GRID_W, y: Math.floor(ti / GRID_W) }));
    return out;
  };
  const airportBlockedSet = new Set<number>(airportTileSet);
  airportClearwaySet?.forEach((ti) => airportBlockedSet.add(ti));
  const airportCoords = collectTileCoords(airportBlockedSet);
  const universityCoords = collectTileCoords(universityTileSet);
  const portCoords = collectTileCoords(portTileSet);

  const minDistToCoords = (
    sx: number,
    sy: number,
    coords: { x: number; y: number }[]
  ): number => {
    let best = 999;
    for (let i = 0; i < coords.length; i++) {
      const pt = coords[i];
      const d = Math.hypot(sx - (pt.x + 0.5), sy - (pt.y + 0.5));
      if (d < best) best = d;
    }
    return best;
  };
  const minDistToRamps = (sx: number, sy: number): number =>
    minDistToCoords(sx, sy, rampTiles);
  const minDistToAirport = (sx: number, sy: number): number =>
    minDistToCoords(sx, sy, airportCoords);
  const minDistToUniversity = (sx: number, sy: number): number =>
    minDistToCoords(sx, sy, universityCoords);
  const minDistToPort = (sx: number, sy: number): number =>
    minDistToCoords(sx, sy, portCoords);

  const isNearWater = (tx: number, ty: number, rad = 2): boolean => {
    for (let oy = -rad; oy <= rad; oy++) {
      for (let ox = -rad; ox <= rad; ox++) {
        const nx = tx + ox;
        const ny = ty + oy;
        if (!inBounds(nx, ny)) continue;
        if (zoneArr[idxOf(nx, ny)] === 0) return true;
      }
    }
    return false;
  };

  const isSurfaceRoadTile = (tx: number, ty: number): boolean =>
    inBounds(tx, ty) && roadTierArr[idxOf(tx, ty)] > 0;

  const nudgeOffRoad = (pt: TileCoord, maxShift = 4): TileCoord => {
    if (
      inBounds(pt.x, pt.y) &&
      roadTierArr[idxOf(pt.x, pt.y)] === 0 &&
      zoneArr[idxOf(pt.x, pt.y)] !== 0 &&
      minDistToRamps(pt.x + 0.5, pt.y + 0.5) >= 2.6
    ) {
      return pt;
    }
    for (let d = 1; d <= maxShift; d++) {
      for (const [ox, oy] of [
        [0, -d],
        [0, d],
        [-d, 0],
        [d, 0],
      ]) {
        const nx = Math.max(0, Math.min(GRID_W - 1, pt.x + ox));
        const ny = Math.max(0, Math.min(GRID_H - 32, pt.y + oy));
        const ni = idxOf(nx, ny);
        if (
          zoneArr[ni] !== 0 &&
          roadTierArr[ni] === 0 &&
          !airportBlockedSet.has(ni) &&
          !universityTileSet.has(ni) &&
          !portTileSet.has(ni) &&
          minDistToRamps(nx + 0.5, ny + 0.5) >= 2.6 &&
          minDistToAirport(nx + 0.5, ny + 0.5) >= AIRPORT_SEG_PAD
        ) {
          return { x: nx, y: ny };
        }
      }
    }
    return pt;
  };

  const isGoodDetourTile = (x: number, y: number, requireOffRoad = false): boolean => {
    if (x < 2 || x >= GRID_W - 2 || y < 2 || y >= GRID_H - 26) return false;
    const ti = idxOf(x, y);
    if (zoneArr[ti] === 0 || roadTierArr[ti] === 6) return false;
    if (requireOffRoad && roadTierArr[ti] > 0) return false;
    if (airportTileSet.has(ti) || universityTileSet.has(ti) || portTileSet.has(ti)) return false;
    if (minDistToRamps(x + 0.5, y + 0.5) < 2.6) return false;
    if (minDistToAirport(x + 0.5, y + 0.5) < AIRPORT_SEG_PAD) return false;
    if (minDistToUniversity(x + 0.5, y + 0.5) < UNIV_SEG_PAD) return false;
    if (minDistToPort(x + 0.5, y + 0.5) < PORT_PAD) return false;
    return true;
  };

  const analyzeSegment = (a: TileCoord, b: TileCoord): SegmentAnalysis => {
    const dist = Math.hypot(b.x - a.x, b.y - a.y);
    if (dist < 1) {
      return {
        maxWaterLen: 0,
        waterMid: null,
        rampHit: null,
        airportHit: null,
        univHit: null,
        portHit: null,
        maxRoadLen: 0,
        roadMid: null,
      };
    }
    const step = 0.28;
    const n = Math.max(4, Math.ceil(dist / step));
    const stepLen = dist / n;
    let curRunStart = -1;
    let maxWaterLen = 0;
    let waterMid: { x: number; y: number } | null = null;
    let curRoadStart = -1;
    let maxRoadLen = 0;
    let roadMid: { x: number; y: number } | null = null;
    let rampHit: { x: number; y: number } | null = null;
    let airportHit: { x: number; y: number } | null = null;
    let univHit: { x: number; y: number } | null = null;
    let portHit: { x: number; y: number } | null = null;

    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const sx = a.x + 0.5 + (b.x - a.x) * t;
      const sy = a.y + 0.5 + (b.y - a.y) * t;
      const fx = Math.max(0, Math.min(GRID_W - 1, Math.floor(sx)));
      const fy = Math.max(0, Math.min(GRID_H - 1, Math.floor(sy)));
      const fi = idxOf(fx, fy);
      const inWater = zoneArr[fi] === 0;
      const onRoad = roadTierArr[fi] > 0;
      if (inWater) {
        if (curRunStart < 0) curRunStart = i;
        const runLen = (i - curRunStart + 1) * stepLen;
        if (runLen > maxWaterLen) {
          maxWaterLen = runLen;
          const midT = (curRunStart + i) / (2 * n);
          waterMid = {
            x: a.x + (b.x - a.x) * midT,
            y: a.y + (b.y - a.y) * midT,
          };
        }
      } else {
        curRunStart = -1;
      }
      if (onRoad) {
        if (curRoadStart < 0) curRoadStart = i;
        const rLen = (i - curRoadStart + 1) * stepLen;
        if (rLen > maxRoadLen) {
          maxRoadLen = rLen;
          const midT = (curRoadStart + i) / (2 * n);
          roadMid = {
            x: a.x + (b.x - a.x) * midT,
            y: a.y + (b.y - a.y) * midT,
          };
        }
      } else {
        curRoadStart = -1;
      }
      if (!rampHit && minDistToRamps(sx, sy) < 2.6) {
        rampHit = { x: sx, y: sy };
      }
      if (!airportHit && airportCoords.length > 0 && minDistToAirport(sx, sy) < AIRPORT_SEG_PAD) {
        airportHit = { x: sx, y: sy };
      }
      if (!univHit && universityCoords.length > 0 && minDistToUniversity(sx, sy) < UNIV_SEG_PAD) {
        univHit = { x: sx, y: sy };
      }
      if (!portHit && portCoords.length > 0 && minDistToPort(sx, sy) < PORT_PAD) {
        portHit = { x: sx, y: sy };
      }
    }
    return { maxWaterLen, waterMid, rampHit, airportHit, univHit, portHit, maxRoadLen, roadMid };
  };

  const findRiverBridgePair = (
    a: TileCoord,
    b: TileCoord,
    mid: { x: number; y: number }
  ): [TileCoord, TileCoord] | null => {
    const baseY = Math.max(16, Math.min(GRID_H - 34, Math.round(mid.y)));
    const yOffsets = [0, -3, 3, -6, 6, -10, 10, -14, 14];
    for (const yo of yOffsets) {
      const by = baseY + yo;
      if (by < 16 || by >= GRID_H - 30) continue;
      const midX = Math.round(mid.x);
      let waterSeedX = -1;
      for (let d = 0; d <= 18; d++) {
        for (const s of d === 0 ? [0] : [-d, d]) {
          const cx = midX + s;
          if (inBounds(cx, by) && zoneArr[idxOf(cx, by)] === 0) {
            waterSeedX = cx;
            break;
          }
        }
        if (waterSeedX >= 0) break;
      }
      if (waterSeedX < 0) continue;
      let wMinX = waterSeedX;
      let wMaxX = waterSeedX;
      while (wMinX > 4 && zoneArr[idxOf(wMinX - 1, by)] === 0) wMinX--;
      while (wMaxX < GRID_W - 5 && zoneArr[idxOf(wMaxX + 1, by)] === 0) wMaxX++;
      if (wMaxX - wMinX > 7) continue;

      for (const pad of [5, 6, 4]) {
        const wBank: TileCoord = { x: wMinX - pad, y: by };
        const eBank: TileCoord = { x: wMaxX + pad, y: by };
        if (!isGoodDetourTile(wBank.x, wBank.y) || !isGoodDetourTile(eBank.x, eBank.y)) continue;
        const bridgeCheck = analyzeSegment(wBank, eBank);
        if (bridgeCheck.rampHit || bridgeCheck.maxWaterLen > 5.4) continue;
        return a.x <= b.x ? [wBank, eBank] : [eBank, wBank];
      }
    }
    return null;
  };

  const findRampBypass = (
    a: TileCoord,
    b: TileCoord,
    hit: { x: number; y: number }
  ): TileCoord | null => {
    let sumX = 0;
    let sumY = 0;
    let cnt = 0;
    for (const rt of rampTiles) {
      if (Math.hypot(rt.x + 0.5 - hit.x, rt.y + 0.5 - hit.y) <= 4.2) {
        sumX += rt.x + 0.5;
        sumY += rt.y + 0.5;
        cnt++;
      }
    }
    const rcx = cnt > 0 ? Math.round(sumX / cnt) : Math.round(hit.x);
    const rcy = cnt > 0 ? Math.round(sumY / cnt) : Math.round(hit.y);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const px = -dy / len;
    const py = dx / len;

    const dirs: [number, number][] = [
      [px, py],
      [-px, -py],
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
      [0.707, 0.707],
      [-0.707, 0.707],
      [0.707, -0.707],
      [-0.707, -0.707],
    ];

    const isSmoothBypass = (cand: TileCoord, minCos = 0.25): boolean => {
      const dx1 = cand.x - a.x;
      const dy1 = cand.y - a.y;
      const dx2 = b.x - cand.x;
      const dy2 = b.y - cand.y;
      const l1 = Math.hypot(dx1, dy1);
      const l2 = Math.hypot(dx2, dy2);
      if (l1 < 3 || l2 < 3) return false;
      return (dx1 * dx2 + dy1 * dy2) / (l1 * l2) >= minCos;
    };

    let best: { pt: TileCoord; score: number } | null = null;
    for (const dist of [7, 10, 13, 15]) {
      for (const [ux, uy] of dirs) {
        const cand: TileCoord = {
          x: Math.round(rcx + ux * dist),
          y: Math.round(rcy + uy * dist),
        };
        if (!isGoodDetourTile(cand.x, cand.y) || !isSmoothBypass(cand, 0.25)) continue;
        const c1 = analyzeSegment(a, cand);
        const c2 = analyzeSegment(cand, b);
        if (c1.rampHit || c2.rampHit) continue;
        const waterPenalty =
          (c1.maxWaterLen > 5.5 ? c1.maxWaterLen * 20 : 0) +
          (c2.maxWaterLen > 5.5 ? c2.maxWaterLen * 20 : 0);
        const detourLen =
          Math.hypot(cand.x - a.x, cand.y - a.y) + Math.hypot(b.x - cand.x, b.y - cand.y);
        const score = detourLen + waterPenalty;
        if (!best || score < best.score) {
          best = { pt: cand, score };
        }
      }
      if (best && best.score < Math.hypot(dx, dy) + 18) break;
    }
    return best ? best.pt : null;
  };

  const findRoadBypass = (
    a: TileCoord,
    b: TileCoord,
    hit: { x: number; y: number },
    origMaxRoadLen: number
  ): TileCoord | null => {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const px = -dy / len;
    const py = dx / len;
    const dirs: [number, number][] = [
      [px, py],
      [-px, -py],
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    let best: { pt: TileCoord; score: number; worstRoad: number } | null = null;
    for (const dist of [2.5, 3.5, 5, 7]) {
      for (const [ux, uy] of dirs) {
        const cand: TileCoord = {
          x: Math.round(hit.x + ux * dist),
          y: Math.round(hit.y + uy * dist),
        };
        if (!isGoodDetourTile(cand.x, cand.y, true)) continue;
        const d1x = cand.x - a.x;
        const d1y = cand.y - a.y;
        const d2x = b.x - cand.x;
        const d2y = b.y - cand.y;
        const l1 = Math.hypot(d1x, d1y);
        const l2 = Math.hypot(d2x, d2y);
        if (l1 < 3 || l2 < 3 || (d1x * d2x + d1y * d2y) / (l1 * l2) < 0.35) continue;
        const c1 = analyzeSegment(a, cand);
        const c2 = analyzeSegment(cand, b);
        if (c1.rampHit || c2.rampHit) continue;
        const worstRoad = Math.max(c1.maxRoadLen, c2.maxRoadLen);
        if (worstRoad >= origMaxRoadLen - 0.8 && worstRoad > MAX_SEG_ROAD_RUN) continue;
        const waterPenalty =
          (c1.maxWaterLen > 5.5 ? c1.maxWaterLen * 20 : 0) +
          (c2.maxWaterLen > 5.5 ? c2.maxWaterLen * 20 : 0);
        const detourLen = l1 + l2;
        const score = detourLen + worstRoad * 5 + waterPenalty;
        if (!best || score < best.score) {
          best = { pt: cand, score, worstRoad };
        }
      }
      if (best && best.worstRoad <= 3.0) break;
    }
    return best ? best.pt : null;
  };

  const findComplexBypass = (
    a: TileCoord,
    b: TileCoord,
    hit: { x: number; y: number },
    coords: { x: number; y: number }[],
    kind: 'airport' | 'univ' | 'port'
  ): TileCoord | null => {
    let minX = GRID_W;
    let maxX = 0;
    let minY = GRID_H;
    let maxY = 0;
    for (const c of coords) {
      if (c.x < minX) minX = c.x;
      if (c.x > maxX) maxX = c.x;
      if (c.y < minY) minY = c.y;
      if (c.y > maxY) maxY = c.y;
    }
    const cx = Math.round((minX + maxX) / 2);
    const cy = Math.round((minY + maxY) / 2);
    const halfW = Math.max(4, Math.ceil((maxX - minX) / 2));
    const halfH = Math.max(3, Math.ceil((maxY - minY) / 2));
    const pad = kind === 'airport' ? 3 : 2;

    const cands: TileCoord[] = [
      { x: minX - pad, y: minY - pad },
      { x: maxX + pad, y: minY - pad },
      { x: minX - pad, y: maxY + pad },
      { x: maxX + pad, y: maxY + pad },
      { x: cx, y: minY - pad },
      { x: cx, y: maxY + pad },
      { x: minX - pad, y: cy },
      { x: maxX + pad, y: cy },
    ];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const px = -dy / len;
    const py = dx / len;
    for (const dist of [halfH + 4, halfW + 4, halfW + 7, 14, 18]) {
      for (const [ux, uy] of [
        [px, py],
        [-px, -py],
        [0, -1],
        [0, 1],
        [-1, 0],
        [1, 0],
      ]) {
        cands.push({
          x: Math.round(hit.x + ux * dist),
          y: Math.round(hit.y + uy * dist),
        });
      }
    }

    let best: { pt: TileCoord; score: number } | null = null;
    for (const cand of cands) {
      if (!isGoodDetourTile(cand.x, cand.y)) continue;
      const c1 = analyzeSegment(a, cand);
      const c2 = analyzeSegment(cand, b);
      if (kind === 'airport' && (c1.airportHit || c2.airportHit)) continue;
      if (kind === 'univ' && (c1.univHit || c2.univHit)) continue;
      if (kind === 'port' && (c1.portHit || c2.portHit)) continue;
      if (c1.rampHit || c2.rampHit) continue;
      const waterPenalty =
        (c1.maxWaterLen > 5.5 ? c1.maxWaterLen * 20 : 0) +
        (c2.maxWaterLen > 5.5 ? c2.maxWaterLen * 20 : 0);
      const detourLen =
        Math.hypot(cand.x - a.x, cand.y - a.y) + Math.hypot(b.x - cand.x, b.y - cand.y);
      const score = detourLen + waterPenalty;
      if (!best || score < best.score) {
        best = { pt: cand, score };
      }
    }
    return best ? best.pt : null;
  };

  const sanitizeLeg = (a: TileCoord, b: TileCoord, depth = 0): TileCoord[] => {
    if (depth >= 6) return [a, b];
    const info = analyzeSegment(a, b);
    if (info.airportHit) {
      const bypass = findComplexBypass(a, b, info.airportHit, airportCoords, 'airport');
      if (bypass) {
        const left = sanitizeLeg(a, bypass, depth + 1);
        const right = sanitizeLeg(bypass, b, depth + 1);
        return [...left, ...right.slice(1)];
      }
    }
    if (info.univHit) {
      const bypass = findComplexBypass(a, b, info.univHit, universityCoords, 'univ');
      if (bypass) {
        const left = sanitizeLeg(a, bypass, depth + 1);
        const right = sanitizeLeg(bypass, b, depth + 1);
        return [...left, ...right.slice(1)];
      }
    }
    if (info.portHit) {
      const bypass = findComplexBypass(a, b, info.portHit, portCoords, 'port');
      if (bypass) {
        const left = sanitizeLeg(a, bypass, depth + 1);
        const right = sanitizeLeg(bypass, b, depth + 1);
        return [...left, ...right.slice(1)];
      }
    }
    if (info.maxWaterLen > 5.6 && info.waterMid) {
      const bridge = findRiverBridgePair(a, b, info.waterMid);
      if (bridge) {
        const [b1, b2] = bridge;
        const left = sanitizeLeg(a, b1, depth + 1);
        const right = sanitizeLeg(b2, b, depth + 1);
        return [...left, ...right];
      }
    }
    if (info.rampHit) {
      const bypass = findRampBypass(a, b, info.rampHit);
      if (bypass) {
        const left = sanitizeLeg(a, bypass, depth + 1);
        const right = sanitizeLeg(bypass, b, depth + 1);
        return [...left, ...right.slice(1)];
      }
    }
    if (info.maxRoadLen > MAX_SEG_ROAD_RUN && info.roadMid) {
      const bypass = findRoadBypass(a, b, info.roadMid, info.maxRoadLen);
      if (bypass) {
        const left = sanitizeLeg(a, bypass, depth + 1);
        const right = sanitizeLeg(bypass, b, depth + 1);
        return [...left, ...right.slice(1)];
      }
    }
    return [a, b];
  };

  return {
    rampTiles,
    airportBlockedSet,
    airportCoords,
    universityCoords,
    portCoords,
    minDistToRamps,
    minDistToAirport,
    minDistToUniversity,
    minDistToPort,
    isNearWater,
    isSurfaceRoadTile,
    nudgeOffRoad,
    isGoodDetourTile,
    analyzeSegment,
    findRiverBridgePair,
    findComplexBypass,
    sanitizeLeg,
  };
}
