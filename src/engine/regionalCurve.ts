import { GRID_H, GRID_W, TILE_SIZE, TileCoord } from '../types/game';

export type SmoothSegment =
  | { kind: 'line'; p0: { x: number; y: number }; p1: { x: number; y: number } }
  | {
      kind: 'quad';
      p0: { x: number; y: number };
      ctrl: { x: number; y: number };
      p1: { x: number; y: number };
    };

function ptToSegDist(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

export function simplifyGridPath(
  pts: TileCoord[],
  pinnedCoords?: Set<string>,
  maxDevTiles = 1.35
): { x: number; y: number }[] {
  if (pts.length <= 2) return pts.map((p) => ({ x: p.x, y: p.y }));
  const out: { x: number; y: number }[] = [{ x: pts[0].x, y: pts[0].y }];
  let anchorIdx = 0;

  for (let i = 1; i < pts.length; i++) {
    const isLast = i === pts.length - 1;
    const key = `${pts[i].x},${pts[i].y}`;
    const isPinned = Boolean(pinnedCoords?.has(key));

    if (isLast || isPinned) {
      let maxDev = 0;
      for (let k = anchorIdx + 1; k < i; k++) {
        const d = ptToSegDist(
          pts[k].x,
          pts[k].y,
          pts[anchorIdx].x,
          pts[anchorIdx].y,
          pts[i].x,
          pts[i].y
        );
        if (d > maxDev) maxDev = d;
        if (maxDev > maxDevTiles) break;
      }
      if (maxDev > maxDevTiles && i - 1 > anchorIdx) {
        out.push({ x: pts[i - 1].x, y: pts[i - 1].y });
        anchorIdx = i - 1;
      }
      out.push({ x: pts[i].x, y: pts[i].y });
      anchorIdx = i;
      continue;
    }

    const cand = pts[i + 1];
    let ok = true;
    for (let k = anchorIdx + 1; k <= i; k++) {
      if (
        ptToSegDist(
          pts[k].x,
          pts[k].y,
          pts[anchorIdx].x,
          pts[anchorIdx].y,
          cand.x,
          cand.y
        ) > maxDevTiles
      ) {
        ok = false;
        break;
      }
    }
    if (!ok) {
      out.push({ x: pts[i].x, y: pts[i].y });
      anchorIdx = i;
    }
  }
  return out;
}

export function buildQuadraticSmoothSegments(
  pts: { x: number; y: number }[],
  cornerRadius: number
): SmoothSegment[] {
  if (pts.length < 2) return [];
  if (pts.length === 2) {
    return [{ kind: 'line', p0: pts[0], p1: pts[1] }];
  }

  const segs: SmoothSegment[] = [];
  let cursor = { x: pts[0].x, y: pts[0].y };

  for (let i = 1; i < pts.length - 1; i++) {
    const prev = pts[i - 1];
    const curr = pts[i];
    const next = pts[i + 1];
    const d1 = Math.hypot(curr.x - prev.x, curr.y - prev.y);
    const d2 = Math.hypot(next.x - curr.x, next.y - curr.y);
    const tDist = Math.min(cornerRadius, d1 * 0.45, d2 * 0.45);

    if (tDist < 0.05 || d1 < 1e-4 || d2 < 1e-4) {
      segs.push({ kind: 'line', p0: cursor, p1: { x: curr.x, y: curr.y } });
      cursor = { x: curr.x, y: curr.y };
      continue;
    }

    const t1 = {
      x: curr.x + ((prev.x - curr.x) / d1) * tDist,
      y: curr.y + ((prev.y - curr.y) / d1) * tDist,
    };
    const t2 = {
      x: curr.x + ((next.x - curr.x) / d2) * tDist,
      y: curr.y + ((next.y - curr.y) / d2) * tDist,
    };

    if (Math.hypot(t1.x - cursor.x, t1.y - cursor.y) > 1e-4) {
      segs.push({ kind: 'line', p0: cursor, p1: t1 });
    }
    segs.push({
      kind: 'quad',
      p0: t1,
      ctrl: { x: curr.x, y: curr.y },
      p1: t2,
    });
    cursor = t2;
  }

  const last = pts[pts.length - 1];
  if (Math.hypot(last.x - cursor.x, last.y - cursor.y) > 1e-4) {
    segs.push({ kind: 'line', p0: cursor, p1: { x: last.x, y: last.y } });
  }
  return segs;
}

export function traceQuadraticSmoothPolyline(
  ctx: CanvasRenderingContext2D,
  worldPts: { x: number; y: number }[],
  cornerRadius: number
): void {
  const segs = buildQuadraticSmoothSegments(worldPts, cornerRadius);
  if (segs.length === 0) return;
  ctx.beginPath();
  ctx.moveTo(segs[0].p0.x, segs[0].p0.y);
  for (const seg of segs) {
    if (seg.kind === 'line') {
      ctx.lineTo(seg.p1.x, seg.p1.y);
    } else {
      ctx.quadraticCurveTo(seg.ctrl.x, seg.ctrl.y, seg.p1.x, seg.p1.y);
    }
  }
}

function buildPinnedStationSet(
  path: TileCoord[],
  stations: { x: number; y: number; isUnion?: boolean }[]
): Set<string> {
  const pinned = new Set(stations.map((s) => `${s.x},${s.y}`));
  const unionSt = stations.find((s) => s.isUnion);
  if (unionSt) {
    let minLeftX = Infinity;
    let maxRightX = -Infinity;
    for (const pt of path) {
      if (pt.y === unionSt.y) {
        const dx = pt.x - unionSt.x;
        if (dx <= -4 && dx >= -9 && pt.x < minLeftX) minLeftX = pt.x;
        if (dx >= 4 && dx <= 9 && pt.x > maxRightX) maxRightX = pt.x;
      }
    }
    if (minLeftX < Infinity) pinned.add(`${minLeftX},${unionSt.y}`);
    if (maxRightX > -Infinity) pinned.add(`${maxRightX},${unionSt.y}`);
  }
  return pinned;
}

export function sampleRegionalCurveTileCenters(
  path: TileCoord[],
  stations: { x: number; y: number; isUnion?: boolean }[],
  cornerRadiusTiles = 5.5,
  stepTiles = 0.22
): { x: number; y: number }[] {
  if (path.length < 2) return path.map((p) => ({ x: p.x + 0.5, y: p.y + 0.5 }));
  const pinned = buildPinnedStationSet(path, stations);
  const simplified = simplifyGridPath(path, pinned, 1.35);
  const tileCenterPts = simplified.map((p, idx) => {
    const isEnd = idx === 0 || idx === simplified.length - 1;
    let cx = p.x + 0.5;
    let cy = p.y + 0.5;
    if (isEnd) {
      if (p.x === 0) cx = 0;
      else if (p.x === GRID_W - 1) cx = GRID_W;
      if (p.y === 0) cy = 0;
      else if (p.y === GRID_H - 1) cy = GRID_H;
    }
    return { x: cx, y: cy };
  });
  const segs = buildQuadraticSmoothSegments(tileCenterPts, cornerRadiusTiles);

  const samples: { x: number; y: number }[] = [];
  for (const seg of segs) {
    if (seg.kind === 'line') {
      const len = Math.hypot(seg.p1.x - seg.p0.x, seg.p1.y - seg.p0.y);
      const n = Math.max(1, Math.ceil(len / stepTiles));
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        samples.push({
          x: seg.p0.x + (seg.p1.x - seg.p0.x) * t,
          y: seg.p0.y + (seg.p1.y - seg.p0.y) * t,
        });
      }
    } else {
      const approxLen =
        Math.hypot(seg.ctrl.x - seg.p0.x, seg.ctrl.y - seg.p0.y) +
        Math.hypot(seg.p1.x - seg.ctrl.x, seg.p1.y - seg.ctrl.y);
      const n = Math.max(2, Math.ceil(approxLen / stepTiles));
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const mt = 1 - t;
        samples.push({
          x: mt * mt * seg.p0.x + 2 * mt * t * seg.ctrl.x + t * t * seg.p1.x,
          y: mt * mt * seg.p0.y + 2 * mt * t * seg.ctrl.y + t * t * seg.p1.y,
        });
      }
    }
  }
  return samples;
}

export function getRegionalWorldCenterline(
  path: TileCoord[],
  stations: { x: number; y: number; isUnion?: boolean }[]
): { x: number; y: number }[] {
  const pinned = buildPinnedStationSet(path, stations);
  const simplified = simplifyGridPath(path, pinned, 1.35);
  return simplified.map((pt, idx) => {
    const isEnd = idx === 0 || idx === simplified.length - 1;
    let wx = (pt.x + 0.5) * TILE_SIZE;
    let wy = (pt.y + 0.5) * TILE_SIZE;
    if (isEnd) {
      if (pt.x === 0) wx = 0;
      else if (pt.x === GRID_W - 1) wx = GRID_W * TILE_SIZE;
      if (pt.y === 0) wy = 0;
      else if (pt.y === GRID_H - 1) wy = GRID_H * TILE_SIZE;
    }
    return { x: wx, y: wy };
  });
}
