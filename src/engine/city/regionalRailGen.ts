import { GRID_H, GRID_W, RegionalLine, TileCoord } from '../../types/game';
import { sampleRegionalCurveTileCenters } from '../regionalCurve';
import { CityGridBuffers, findNonRoadParcel, idxOf, inBounds } from './genHelpers';

export interface UnionPlacementInfo {
  unionName: string;
  unionRect: { x: number; y: number; w: number; h: number };
  unionSpot: TileCoord;
  unionWestTile: TileCoord;
  unionEastTile: TileCoord;
  westThroat: TileCoord;
  eastThroat: TileCoord;
}

export function generateRegionalRailLines(
  buf: CityGridBuffers,
  union: UnionPlacementInfo
): RegionalLine[] {
  const {
    cityName,
    rng,
    zoneArr,
    densityArr,
    roadTierArr,
    regionalRowArr,
    airportTileSet,
    airportClearwaySet,
    universityTileSet,
    portTileSet,
  } = buf;
  const { unionName, unionRect, unionSpot, unionWestTile, unionEastTile, westThroat, eastThroat } = union;

  const buildSlopedRailLeg = (a: TileCoord, b: TileCoord): TileCoord[] => {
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
  };

  const traceRailWaypoints = (waypoints: TileCoord[]): TileCoord[] => {
    const out: TileCoord[] = [];
    for (let w = 0; w < waypoints.length - 1; w++) {
      const leg = buildSlopedRailLeg(waypoints[w], waypoints[w + 1]);
      leg.forEach((pt, idx) => {
        if (w === 0 || idx > 0) out.push(pt);
      });
    }
    return out;
  };

  // Pre-collect 2x2 highway off-ramp tiles (roadTierArr === 6), Airport tiles, University tiles, and Port tiles
  const rampTiles: { x: number; y: number }[] = [];
  for (let y = 0; y < GRID_H; y++) {
    for (let x = 0; x < GRID_W; x++) {
      if (roadTierArr[idxOf(x, y)] === 6) rampTiles.push({ x, y });
    }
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

  const AIRPORT_SEG_PAD = 2.0;
  const AIRPORT_CURVE_PAD = 1.65;
  const UNIV_SEG_PAD = 1.6;
  const UNIV_CURVE_PAD = 1.35;
  const PORT_PAD = 1.15;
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

  type BearingKey = 'W' | 'NW' | 'N' | 'NE' | 'E' | 'WNW' | 'ENE';
  const clampLandEdgeCoord = (x: number, y: number): TileCoord =>
    nudgeOffRoad(
      {
        x: Math.max(0, Math.min(GRID_W - 1, Math.round(x))),
        y: Math.max(0, Math.min(GRID_H - 36, Math.round(y))),
      },
      4
    );

  const safeWestThroat = nudgeOffRoad(westThroat, 3);
  const safeEastThroat = nudgeOffRoad(eastThroat, 3);

  const jitter = (span: number) => Math.round((rng() - 0.5) * 2 * span);
  const wingBlueprints: Record<
    BearingKey,
    {
      edge: TileCoord;
      outer: TileCoord;
      inner: TileCoord;
      outerName: string;
      innerName: string;
      opposite: BearingKey[];
      lineLabel: string;
    }
  > = {
    W: {
      edge: clampLandEdgeCoord(0, unionSpot.y + 4 + jitter(10)),
      outer: { x: 26 + jitter(4), y: unionSpot.y + 3 + jitter(8) },
      inner: { x: 70 + jitter(5), y: unionSpot.y + 2 + jitter(5) },
      outerName: 'Westbrook Regional',
      innerName: 'Junction Regional',
      opposite: ['E', 'NE', 'ENE'],
      lineLabel: 'Lakeshore West',
    },
    WNW: {
      edge: clampLandEdgeCoord(0, 66 + jitter(12)),
      outer: { x: 28 + jitter(4), y: 74 + jitter(8) },
      inner: { x: 78 + jitter(5), y: 94 + jitter(6) },
      outerName: 'Brampton West Regional',
      innerName: 'Weston Regional',
      opposite: ['E', 'ENE'],
      lineLabel: 'Kitchener–Weston',
    },
    NW: {
      edge: clampLandEdgeCoord(Math.max(54, 64 + jitter(10)), 0),
      outer: { x: Math.max(58, 70 + jitter(6)), y: 25 + jitter(4) },
      inner: { x: 94 + jitter(6), y: 74 + jitter(6) },
      outerName: 'Maple Regional',
      innerName: 'Downsview Regional',
      opposite: ['E', 'ENE'],
      lineLabel: 'Barrie–Midtown',
    },
    N: {
      edge: clampLandEdgeCoord(unionSpot.x - 10 + jitter(14), 0),
      outer: { x: unionSpot.x - 10 + jitter(6), y: 24 + jitter(4) },
      inner: { x: Math.min(unionSpot.x - 4, unionSpot.x - 7 + jitter(4)), y: 72 + jitter(6) },
      outerName: 'York Mills Regional',
      innerName: 'Northgate Regional',
      opposite: ['E', 'W'],
      lineLabel: 'North Radial',
    },
    NE: {
      edge: clampLandEdgeCoord(198 + jitter(12), 0),
      outer: { x: 204 + jitter(6), y: 25 + jitter(4) },
      inner: { x: 148 + jitter(5), y: 74 + jitter(6) },
      outerName: 'Markham Regional',
      innerName: 'Agincourt Regional',
      opposite: ['W', 'WNW'],
      lineLabel: 'Stouffville',
    },
    ENE: {
      edge: clampLandEdgeCoord(GRID_W - 1, 56 + jitter(12)),
      outer: { x: 228 + jitter(5), y: 66 + jitter(8) },
      inner: { x: 192 + jitter(4), y: 92 + jitter(6) },
      outerName: 'Rouge Hill Regional',
      innerName: 'Don Valley Regional',
      opposite: ['W', 'WNW', 'NW'],
      lineLabel: 'Don–Rouge',
    },
    E: {
      edge: clampLandEdgeCoord(GRID_W - 1, unionSpot.y - 24 + jitter(14)),
      outer: { x: 230 + jitter(4), y: unionSpot.y - 22 + jitter(10) },
      inner: { x: 194 + jitter(4), y: unionSpot.y - 10 + jitter(6) },
      outerName: 'Meadowvale Regional',
      innerName: 'Guildwood Regional',
      opposite: ['W', 'WNW', 'NW'],
      lineLabel: 'Lakeshore East',
    },
  };

  const allRegionalStationCoords: { x: number; y: number }[] = [];
  for (let dy = 0; dy < unionRect.h; dy++) {
    for (let dx = 0; dx < unionRect.w; dx++) {
      allRegionalStationCoords.push({ x: unionRect.x + dx, y: unionRect.y + dy });
    }
  }

  const findClearRegionalParcel = (
    targetX: number,
    targetY: number,
    avoidCoords: { x: number; y: number }[],
    minSpacing: number
  ): TileCoord => {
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
          if (minDistToRamps(cx + 0.5, cy + 0.5) < 3.2) continue;
          if (minDistToAirport(cx + 0.5, cy + 0.5) < 2.2) continue;
          if (isNearWater(cx, cy, 2)) continue;
          let touchesSurface = false;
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
    return findNonRoadParcel(buf, targetX, targetY, avoidCoords, minSpacing, false, true, false);
  };

  const resolveWingStations = (b: BearingKey) => {
    const spec = wingBlueprints[b];
    const outerSt = findClearRegionalParcel(spec.outer.x, spec.outer.y, allRegionalStationCoords, 10);
    allRegionalStationCoords.push(outerSt);
    const innerSt = findClearRegionalParcel(spec.inner.x, spec.inner.y, allRegionalStationCoords, 10);
    allRegionalStationCoords.push(innerSt);
    return {
      edge: spec.edge,
      outer: { x: outerSt.x, y: outerSt.y, name: spec.outerName },
      inner: { x: innerSt.x, y: innerSt.y, name: spec.innerName },
      lineLabel: spec.lineLabel,
    };
  };

  const westChoices: BearingKey[] = ['W', 'WNW', 'NW'];
  const primaryIn = westChoices[Math.floor(rng() * westChoices.length)];
  const oppList = wingBlueprints[primaryIn].opposite;
  const primaryOut = oppList[Math.floor(rng() * oppList.length)];

  const usedBearings = new Set<BearingKey>([primaryIn, primaryOut]);
  const wPrimaryIn = resolveWingStations(primaryIn);
  const wPrimaryOut = resolveWingStations(primaryOut);

  const regionalLines: RegionalLine[] = [];
  const unionStationObj = { x: unionSpot.x, y: unionSpot.y, name: unionName, isUnion: true };

  const buildUnionThroatWaypoints = (
    inInner: TileCoord,
    outTarget?: TileCoord
  ): TileCoord[] => {
    if (!outTarget) {
      return inInner.x <= unionSpot.x
        ? [safeWestThroat, unionWestTile, unionSpot]
        : [safeEastThroat, unionEastTile, unionSpot];
    }
    return inInner.x <= outTarget.x
      ? [safeWestThroat, unionWestTile, unionSpot, unionEastTile, safeEastThroat]
      : [safeEastThroat, unionEastTile, unionSpot, unionWestTile, safeWestThroat];
  };

  const isUnionInteriorCoord = (pt: TileCoord): boolean =>
    Math.abs(pt.y - unionSpot.y) <= 3 &&
    pt.x >= safeWestThroat.x &&
    pt.x <= safeEastThroat.x &&
    Math.abs(pt.x - unionSpot.x) <= 8;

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

  const MAX_SEG_ROAD_RUN = 3.8;
  const MAX_CURVE_ROAD_RUN = 4.2;

  const analyzeSegment = (
    a: TileCoord,
    b: TileCoord
  ): {
    maxWaterLen: number;
    waterMid: { x: number; y: number } | null;
    rampHit: { x: number; y: number } | null;
    airportHit: { x: number; y: number } | null;
    univHit: { x: number; y: number } | null;
    portHit: { x: number; y: number } | null;
    maxRoadLen: number;
    roadMid: { x: number; y: number } | null;
  } => {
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

    let best: { pt: TileCoord; score: number } | null = null;
    for (const dist of [7, 10, 13, 15]) {
      for (const [ux, uy] of dirs) {
        const cand: TileCoord = {
          x: Math.round(rcx + ux * dist),
          y: Math.round(rcy + uy * dist),
        };
        if (!isGoodDetourTile(cand.x, cand.y)) continue;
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
        const c1 = analyzeSegment(a, cand);
        const c2 = analyzeSegment(cand, b);
        if (c1.rampHit || c2.rampHit) continue;
        const worstRoad = Math.max(c1.maxRoadLen, c2.maxRoadLen);
        if (worstRoad >= origMaxRoadLen - 0.8 && worstRoad > MAX_SEG_ROAD_RUN) continue;
        const waterPenalty =
          (c1.maxWaterLen > 5.5 ? c1.maxWaterLen * 20 : 0) +
          (c2.maxWaterLen > 5.5 ? c2.maxWaterLen * 20 : 0);
        const detourLen =
          Math.hypot(cand.x - a.x, cand.y - a.y) + Math.hypot(b.x - cand.x, b.y - cand.y);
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

    // Include perimeter corner points + outward orthogonal/normal points so track routes parallel & around the runway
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

  const buildCleanRailPath = (
    rawWaypoints: TileCoord[],
    stations: { x: number; y: number }[]
  ): TileCoord[] => {
    let wps: TileCoord[] = [rawWaypoints[0]];
    for (let i = 0; i < rawWaypoints.length - 1; i++) {
      const a = rawWaypoints[i];
      const b = rawWaypoints[i + 1];
      if (isUnionInteriorCoord(a) && isUnionInteriorCoord(b)) {
        wps.push(b);
      } else {
        const leg = sanitizeLeg(a, b, 0);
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
        const dRamp = minDistToRamps(s.x, s.y);
        if (dRamp < worstRampDist) {
          worstRampDist = dRamp;
          worstRampSample = s;
        }
        if (airportCoords.length > 0) {
          const dAir = minDistToAirport(s.x, s.y);
          if (dAir < worstAirportDist) {
            worstAirportDist = dAir;
            worstAirportSample = s;
          }
        }
        if (universityCoords.length > 0) {
          const dUni = minDistToUniversity(s.x, s.y);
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
        const bypass = findComplexBypass(
          wps[segIdx],
          wps[segIdx + 1],
          ev.worstAirportSample,
          airportCoords,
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
        // Fallback: push intermediate unpinned bend waypoint away from airport center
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
          if (isGoodDetourTile(shifted.x, shifted.y)) {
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
        const bypass = findComplexBypass(
          wps[segIdx],
          wps[segIdx + 1],
          ev.worstUnivSample,
          universityCoords,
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
        const bridge = findRiverBridgePair(wps[segIdx], wps[segIdx + 1], ev.waterMid);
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
            if (!isGoodDetourTile(cand.x, cand.y)) continue;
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
        // Fallback: if ramp overshoot came from an intermediate (non-station) bend rounding, push it away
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
          if (isGoodDetourTile(shifted.x, shifted.y)) {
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
            if (!isGoodDetourTile(cand.x, cand.y, true)) continue;
            const nextWps = [...wps.slice(0, segIdx + 1), cand, ...wps.slice(segIdx + 1)];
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
        // Also try shifting a nearby non-station bend waypoint off pavement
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
                if (!isGoodDetourTile(shifted.x, shifted.y, true) || isSurfaceRoadTile(shifted.x, shifted.y)) {
                  continue;
                }
                const nextWps = wps.slice();
                nextWps[idxTry] = shifted;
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

    return traceRailWaypoints(wps);
  };

  const THROAT_CLEAR_TILES = 10;
  const MIN_ARM_ANGLE_DEG = 38;
  const MIN_POST_THROAT_SEP_TILES = 5.5;

  const armAngleRad = (pt: TileCoord): number =>
    Math.atan2(pt.y - unionSpot.y, pt.x - unionSpot.x);
  const angleDiffDeg = (aRad: number, bRad: number): number => {
    let diff = Math.abs(aRad - bRad);
    if (diff > Math.PI) diff = Math.PI * 2 - diff;
    return (diff * 180) / Math.PI;
  };

  const committedArmAngles: number[] = [];
  const committedPostThroatSamples: { x: number; y: number }[][] = [];

  const isAngleSeparated = (rad: number, extraDeg = 0): boolean =>
    committedArmAngles.every((a) => angleDiffDeg(rad, a) >= MIN_ARM_ANGLE_DEG + extraDeg);

  const extractPostThroatSamples = (
    path: TileCoord[],
    stations: { x: number; y: number }[]
  ): { x: number; y: number }[] =>
    sampleRegionalCurveTileCenters(path, stations, 5.5, 0.45).filter(
      (s) => Math.hypot(s.x - unionSpot.x, s.y - unionSpot.y) > THROAT_CLEAR_TILES
    );

  const hasPostThroatSeparation = (postSamples: { x: number; y: number }[]): boolean => {
    for (const prevLine of committedPostThroatSamples) {
      for (let i = 0; i < postSamples.length; i++) {
        const a = postSamples[i];
        for (let j = 0; j < prevLine.length; j++) {
          const b = prevLine[j];
          if (Math.hypot(a.x - b.x, a.y - b.y) < MIN_POST_THROAT_SEP_TILES) {
            return false;
          }
        }
      }
    }
    return true;
  };

  const line1Stations = [
    wPrimaryIn.outer,
    wPrimaryIn.inner,
    unionStationObj,
    wPrimaryOut.inner,
    wPrimaryOut.outer,
  ];
  const line1Path = buildCleanRailPath(
    [
      wPrimaryIn.edge,
      wPrimaryIn.outer,
      wPrimaryIn.inner,
      ...buildUnionThroatWaypoints(wPrimaryIn.inner, wPrimaryOut.inner),
      wPrimaryOut.inner,
      wPrimaryOut.outer,
      wPrimaryOut.edge,
    ],
    line1Stations
  );
  regionalLines.push({
    id: 'reg_1',
    name: `${cityName} ${wPrimaryIn.lineLabel}–${wPrimaryOut.lineLabel}`,
    topology: 'edge-to-edge',
    path: line1Path,
    stations: line1Stations,
  });
  committedArmAngles.push(armAngleRad(wPrimaryIn.inner), armAngleRad(wPrimaryOut.inner));
  committedPostThroatSamples.push(extractPostThroatSamples(line1Path, line1Stations));

  const desiredLineCount = 1 + Math.floor(rng() * 4);
  const candidateWings: BearingKey[] = (['N', 'NE', 'NW', 'WNW', 'ENE', 'W', 'E'] as BearingKey[])
    .filter((b) => !usedBearings.has(b))
    .sort(() => rng() - 0.5);

  while (regionalLines.length < desiredLineCount && candidateWings.length > 0) {
    const entryBearing = candidateWings.shift()!;
    if (!isAngleSeparated(armAngleRad(wingBlueprints[entryBearing].inner))) continue;

    const wIn = resolveWingStations(entryBearing);
    const inAngle = armAngleRad(wIn.inner);
    if (!isAngleSeparated(inAngle, -3)) continue;
    usedBearings.add(entryBearing);

    const roll = rng();
    const validThroughTargets = wingBlueprints[entryBearing].opposite.filter(
      (b) =>
        !usedBearings.has(b) &&
        isAngleSeparated(armAngleRad(wingBlueprints[b].inner)) &&
        angleDiffDeg(inAngle, armAngleRad(wingBlueprints[b].inner)) >= 75
    );

    let committed = false;

    if (regionalLines.length === 1 && roll < 0.38 && validThroughTargets.length > 0) {
      for (const exitBearing of validThroughTargets) {
        const wOut = resolveWingStations(exitBearing);
        const outAngle = armAngleRad(wOut.inner);
        if (!isAngleSeparated(outAngle, -3) || angleDiffDeg(inAngle, outAngle) < 70) continue;
        const throughStations = [wIn.outer, wIn.inner, unionStationObj, wOut.inner, wOut.outer];
        const candidatePath = buildCleanRailPath(
          [
            wIn.edge,
            wIn.outer,
            wIn.inner,
            ...buildUnionThroatWaypoints(wIn.inner, wOut.inner),
            wOut.inner,
            wOut.outer,
            wOut.edge,
          ],
          throughStations
        );
        const postSamples = extractPostThroatSamples(candidatePath, throughStations);
        if (hasPostThroatSeparation(postSamples)) {
          usedBearings.add(exitBearing);
          const cIdx = candidateWings.indexOf(exitBearing);
          if (cIdx >= 0) candidateWings.splice(cIdx, 1);
          regionalLines.push({
            id: `reg_${regionalLines.length + 1}`,
            name: `${cityName} ${wIn.lineLabel}–${wOut.lineLabel}`,
            topology: 'edge-to-edge',
            path: candidatePath,
            stations: throughStations,
          });
          committedArmAngles.push(inAngle, outAngle);
          committedPostThroatSamples.push(postSamples);
          committed = true;
          break;
        }
      }
    }

    if (!committed && roll < 0.74 && validThroughTargets.length > 0) {
      for (const oppKey of validThroughTargets) {
        const pastSpec = wingBlueprints[oppKey];
        const stubPast1 = findClearRegionalParcel(
          Math.round(unionSpot.x + (pastSpec.inner.x - unionSpot.x) * 0.68),
          Math.round(unionSpot.y + (pastSpec.inner.y - unionSpot.y) * 0.68),
          allRegionalStationCoords,
          9
        );
        const pastAngle = armAngleRad(stubPast1);
        if (
          Math.hypot(stubPast1.x - unionSpot.x, stubPast1.y - unionSpot.y) <= THROAT_CLEAR_TILES + 8 ||
          !isAngleSeparated(pastAngle, -3) ||
          angleDiffDeg(inAngle, pastAngle) < 70
        ) {
          continue;
        }
        const pastStations = [
          {
            x: stubPast1.x,
            y: stubPast1.y,
            name: `${pastSpec.innerName.replace(' Regional', '')} Park Regional`,
          },
        ];
        const pastWaypoints: TileCoord[] = [stubPast1];
        if (rng() < 0.5) {
          const stubPast2 = findClearRegionalParcel(
            pastSpec.inner.x + jitter(4),
            pastSpec.inner.y + jitter(4),
            [...allRegionalStationCoords, stubPast1],
            10
          );
          if (
            Math.hypot(stubPast2.x - unionSpot.x, stubPast2.y - unionSpot.y) >
            Math.hypot(stubPast1.x - unionSpot.x, stubPast1.y - unionSpot.y) + 8
          ) {
            pastStations.push({
              x: stubPast2.x,
              y: stubPast2.y,
              name: `${pastSpec.outerName.replace(' Regional', '')} Yard Regional`,
            });
            pastWaypoints.push(stubPast2);
          }
        }
        const branchStations = [wIn.outer, wIn.inner, unionStationObj, ...pastStations];
        const candidatePath = buildCleanRailPath(
          [
            wIn.edge,
            wIn.outer,
            wIn.inner,
            ...buildUnionThroatWaypoints(wIn.inner, pastWaypoints[0]),
            ...pastWaypoints,
          ],
          branchStations
        );
        const postSamples = extractPostThroatSamples(candidatePath, branchStations);
        if (hasPostThroatSeparation(postSamples)) {
          allRegionalStationCoords.push(...pastWaypoints);
          usedBearings.add(oppKey);
          const cIdx = candidateWings.indexOf(oppKey);
          if (cIdx >= 0) candidateWings.splice(cIdx, 1);
          regionalLines.push({
            id: `reg_${regionalLines.length + 1}`,
            name: `${cityName} ${wIn.lineLabel} Through-Line`,
            topology: 'radial-branch',
            path: candidatePath,
            stations: branchStations,
          });
          committedArmAngles.push(inAngle, pastAngle);
          committedPostThroatSamples.push(postSamples);
          committed = true;
          break;
        }
      }
    }

    if (!committed) {
      const stubStations = [wIn.outer, wIn.inner, unionStationObj];
      const candidatePath = buildCleanRailPath(
        [wIn.edge, wIn.outer, wIn.inner, ...buildUnionThroatWaypoints(wIn.inner)],
        stubStations
      );
      const postSamples = extractPostThroatSamples(candidatePath, stubStations);
      if (hasPostThroatSeparation(postSamples)) {
        regionalLines.push({
          id: `reg_${regionalLines.length + 1}`,
          name: `${cityName} ${wIn.lineLabel} Line`,
          topology: 'union-stub',
          path: candidatePath,
          stations: stubStations,
        });
        committedArmAngles.push(inAngle);
        committedPostThroatSamples.push(postSamples);
      }
    }
  }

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
    }
  };
  for (const rl of regionalLines) {
    stampRegionalRow(rl);
  }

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

  return regionalLines;
}
