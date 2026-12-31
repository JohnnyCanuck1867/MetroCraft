import {
  ActiveTool,
  ElevationKey,
  GRID_H,
  GRID_W,
  GameState,
  INFRA_SPECS,
  LondonRingPreview,
  OverlayMode,
  TILE_SIZE,
  ZurichZonePreview,
  isDividedTwoTileRoadTier,
  isSurfaceRoadTier,
} from '../../types/game';
import { idxOf, inBounds } from '../cityGenerator';
import { isTerminalDrivewayRoadTile } from '../routing/roadLanesAndStreetcar';
import type { ProtoRouteSuggestion } from '../routeRecommender';

export interface CameraState {
  x: number;
  y: number;
  zoom: number;
  hoverTile: { x: number; y: number } | null;
}

export interface RenderOptions {
  activeElevationView: ElevationKey;
  overlayMode: OverlayMode;
  selectedRouteId: string | null;
  highlightRouteStopsId: string | null;
  focusedDivisionId: string | null;
  activeTool: ActiveTool;
  rampDirIdx: number;
  showAllStops?: boolean;
  showRouteShields?: boolean;
  showStreetLabels?: boolean;
  showNeighbourhoods?: boolean;
  selectedStopRef?: { routeId: string; stopId: string } | null;
  hoveredStopClusterId?: string | null;
  londonRingPreview?: LondonRingPreview | null;
  zurichZonePreview?: ZurichZonePreview | null;
  protoRoutePreview?: ProtoRouteSuggestion | null;
  protoRoutePinned?: boolean;
}

export interface RenderBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  isUndergroundView: boolean;
  isElevatedView: boolean;
}

export function getPortalOverlayGhostTier(opts: RenderOptions): number | null {
  if (
    opts.activeElevationView === 'all' ||
    !opts.activeTool ||
    (opts.activeTool.kind !== 'build_portal' && opts.activeTool.kind !== 'build_ramp')
  ) {
    return null;
  }
  const spec = INFRA_SPECS[opts.activeTool.specId];
  if (!spec || spec.fromTier === undefined || spec.toTier === undefined) return null;
  const activeNum = Number(opts.activeElevationView);
  if (Number.isNaN(activeNum)) return null;
  return activeNum === spec.toTier ? spec.fromTier : spec.toTier;
}

export function drawRouteShield(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  label: string,
  color: string,
  scale = 1
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.font = '900 8.5px sans-serif';
  const textW = ctx.measureText(label).width;
  const boxW = Math.max(15, textW + 7);
  const boxH = 12;

  ctx.fillStyle = color;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.roundRect(-boxW / 2, -boxH / 2, boxW, boxH, 2.5);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 0, 0.5);
  ctx.restore();
}

export { hexToRgba } from '../../utils/format';

export function tileToWorldCenter(tx: number, ty: number): { x: number; y: number } {
  return { x: (tx + 0.5) * TILE_SIZE, y: (ty + 0.5) * TILE_SIZE };
}

export function pointToSegDist(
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

export function simplifyStaircasePath(
  pts: { x: number; y: number }[],
  pinnedCoords?: Set<string>,
  maxDevTiles = 0.72
): { x: number; y: number }[] {
  if (pts.length <= 2) return pts;
  const out: { x: number; y: number }[] = [pts[0]];
  let anchorIdx = 0;

  for (let i = 1; i < pts.length; i++) {
    const isLast = i === pts.length - 1;
    const key = `${pts[i].x},${pts[i].y}`;
    const isPinned = Boolean(pinnedCoords?.has(key));

    if (isLast || isPinned) {
      let maxDev = 0;
      for (let k = anchorIdx + 1; k < i; k++) {
        const d = pointToSegDist(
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
        out.push(pts[i - 1]);
        anchorIdx = i - 1;
      }
      out.push(pts[i]);
      anchorIdx = i;
      continue;
    }

    const cand = pts[i + 1];
    let ok = true;
    for (let k = anchorIdx + 1; k <= i; k++) {
      if (
        pointToSegDist(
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
      out.push(pts[i]);
      anchorIdx = i;
    }
  }
  return out;
}

export function traceSmoothPolyline(
  ctx: CanvasRenderingContext2D,
  worldPts: { x: number; y: number }[],
  cornerRadius: number | number[]
): void {
  if (worldPts.length === 0) return;
  ctx.beginPath();
  ctx.moveTo(worldPts[0].x, worldPts[0].y);
  if (worldPts.length === 2) {
    ctx.lineTo(worldPts[1].x, worldPts[1].y);
    return;
  }
  for (let i = 1; i < worldPts.length - 1; i++) {
    const prev = worldPts[i - 1];
    const curr = worldPts[i];
    const next = worldPts[i + 1];
    const v1x = prev.x - curr.x;
    const v1y = prev.y - curr.y;
    const v2x = next.x - curr.x;
    const v2y = next.y - curr.y;
    const d1 = Math.hypot(v1x, v1y);
    const d2 = Math.hypot(v2x, v2y);
    if (d1 < 1 || d2 < 1) {
      ctx.lineTo(curr.x, curr.y);
      continue;
    }
    const cosTheta = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (d1 * d2)));
    // Collinear straight (theta ~ pi) or tight hairpin (theta ~ 0): avoid arcTo tangent overshoot horns
    if (cosTheta < -0.995 || cosTheta > 0.985) {
      ctx.lineTo(curr.x, curr.y);
      continue;
    }
    const theta = Math.acos(cosTheta);
    const halfTan = Math.tan(theta * 0.5);
    const maxSafeR = Math.min(d1, d2) * 0.45 * halfTan;
    const baseR = Array.isArray(cornerRadius) ? cornerRadius[i] ?? TILE_SIZE * 0.42 : cornerRadius;
    const r = Math.min(baseR, maxSafeR);
    if (r < 0.75 || !Number.isFinite(r)) {
      ctx.lineTo(curr.x, curr.y);
    } else {
      ctx.arcTo(curr.x, curr.y, next.x, next.y, r);
    }
  }
  const last = worldPts[worldPts.length - 1];
  ctx.lineTo(last.x, last.y);
}

export function prepareBusRenderPoints(
  gameState: GameState,
  path: { x: number; y: number }[],
  pinnedCoords?: Set<string>
): { pts: { x: number; y: number }[]; radii: number[] } {
  if (path.length <= 2) {
    return {
      pts: path,
      radii: path.map(() => TILE_SIZE * 0.42),
    };
  }
  const pts: { x: number; y: number }[] = [];
  const radii: number[] = [];

  let i = 0;
  while (i < path.length) {
    const pt = path[i];
    const ti = idxOf(pt.x, pt.y);
    if (gameState.roadTierArr[ti] === 6) {
      let j = i;
      while (j + 1 < path.length && gameState.roadTierArr[idxOf(path[j + 1].x, path[j + 1].y)] === 6) {
        j++;
      }
      const hasPinned =
        pinnedCoords &&
        path.slice(i, j + 1).some((p) => pinnedCoords.has(`${p.x},${p.y}`));
      if (!hasPinned && j > i) {
        const entryPt = path[i];
        const exitPt = path[j];
        pts.push({
          x: (entryPt.x + exitPt.x) / 2,
          y: (entryPt.y + exitPt.y) / 2,
        });
        radii.push(TILE_SIZE * 1.4);
      } else {
        for (let k = i; k <= j; k++) {
          pts.push(path[k]);
          radii.push(TILE_SIZE * 1.25);
        }
      }
      i = j + 1;
    } else {
      pts.push(pt);
      const nearRamp =
        (i > 0 && gameState.roadTierArr[idxOf(path[i - 1].x, path[i - 1].y)] === 6) ||
        (i + 1 < path.length && gameState.roadTierArr[idxOf(path[i + 1].x, path[i + 1].y)] === 6);
      radii.push(nearRamp ? TILE_SIZE * 1.25 : TILE_SIZE * 0.42);
      i++;
    }
  }
  return { pts, radii };
}

export function isSurfaceIntersectionBox(gameState: GameState, x: number, y: number): boolean {
  if (!inBounds(x, y)) return false;
  const ti = idxOf(x, y);
  const tier = gameState.roadTierArr[ti];
  if (!isSurfaceRoadTier(tier)) return false;
  if (isTerminalDrivewayRoadTile(gameState, x, y)) return true;

  const hasRoadAlongDir = (
    dx: number,
    dy: number,
    targetAxis: 'H' | 'V',
    overpassGrade: number
  ): boolean => {
    for (let step = 1; step <= 2; step++) {
      const nx = x + dx * step;
      const ny = y + dy * step;
      if (!inBounds(nx, ny)) return false;
      const nti = idxOf(nx, ny);
      const nt = gameState.roadTierArr[nti];
      if (nt === 5 && gameState.roadGradeArr[nti] === overpassGrade) return true;
      if (!isSurfaceRoadTier(nt)) return false;
      const na = gameState.roadAxisArr[nti];
      if (na === targetAxis) return true;
      if (na !== 'X') return false;
    }
    return false;
  };

  const axis = gameState.roadAxisArr[ti];
  const hasH = hasRoadAlongDir(-1, 0, 'H', 1) || hasRoadAlongDir(1, 0, 'H', 1);
  const hasV = hasRoadAlongDir(0, -1, 'V', 2) || hasRoadAlongDir(0, 1, 'V', 2);

  if (!isDividedTwoTileRoadTier(tier)) {
    const nArm = hasRoadAlongDir(0, -1, 'V', 2);
    const sArm = hasRoadAlongDir(0, 1, 'V', 2);
    const wArm = hasRoadAlongDir(-1, 0, 'H', 1);
    const eArm = hasRoadAlongDir(1, 0, 'H', 1);
    const armCount = (nArm ? 1 : 0) + (sArm ? 1 : 0) + (wArm ? 1 : 0) + (eArm ? 1 : 0);
    if (armCount <= 2) return false;
  }

  if (axis === 'X') return hasH && hasV;
  if (axis === 'H') return hasV;
  if (axis === 'V') return hasH;
  return hasH && hasV;
}

export const MAJOR_HIGHWAY_FOUR_LANE_POP = 850_000;

export function drawHighwayTileMarkings(
  ctx: CanvasRenderingContext2D,
  gameState: GameState,
  x: number,
  y: number,
  px: number,
  py: number,
  axis: string,
  zoom: number,
  sameSideCheck?: (nx: number, ny: number) => boolean
): void {
  const matches =
    sameSideCheck ??
    ((nx: number, ny: number) =>
      inBounds(nx, ny) && gameState.roadTierArr[idxOf(nx, ny)] === 5);

  const nMatch = matches(x, y - 1);
  const sMatch = matches(x, y + 1);
  const wMatch = matches(x - 1, y);
  const eMatch = matches(x + 1, y);

  const isCenterH = axis === 'H' && nMatch && sMatch;
  const isCenterV = axis === 'V' && wMatch && eMatch;
  const isCenterNW = axis === 'NW' && nMatch && sMatch && wMatch && eMatch;
  const isCenterNE = axis === 'NE' && nMatch && sMatch && wMatch && eMatch;
  const isFourLanesPerSide = (gameState.cityPopulation || 0) > MAJOR_HIGHWAY_FOUR_LANE_POP;

  const drawSolidMedian = (mode: 'H' | 'V' | 'NW' | 'NE') => {
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (mode === 'H') {
      ctx.moveTo(px, py + TILE_SIZE / 2);
      ctx.lineTo(px + TILE_SIZE, py + TILE_SIZE / 2);
    } else if (mode === 'V') {
      ctx.moveTo(px + TILE_SIZE / 2, py);
      ctx.lineTo(px + TILE_SIZE / 2, py + TILE_SIZE);
    } else if (mode === 'NW') {
      ctx.moveTo(px, py);
      ctx.lineTo(px + TILE_SIZE, py + TILE_SIZE);
    } else {
      ctx.moveTo(px, py + TILE_SIZE);
      ctx.lineTo(px + TILE_SIZE, py);
    }
    ctx.stroke();
  };

  if (isCenterH) drawSolidMedian('H');
  else if (isCenterV) drawSolidMedian('V');
  else if (isCenterNW) drawSolidMedian('NW');
  else if (isCenterNE) drawSolidMedian('NE');

  if (zoom < 0.72) return;

  if (axis === 'NW' || axis === 'NE') {
    const T = TILE_SIZE;
    ctx.save();
    ctx.beginPath();
    ctx.rect(px, py, T, T);
    ctx.clip();
    ctx.strokeStyle = 'rgba(255,255,255,0.52)';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 5]);
    const offsets = isCenterNW || isCenterNE
      ? [-T * 0.5, T * 0.5]
      : axis === 'NW'
      ? (sMatch && !nMatch ? [-T * 0.5] : [T * 0.5])
      : (sMatch && !nMatch ? [T * 0.5] : [-T * 0.5]);
    for (const off of offsets) {
      ctx.beginPath();
      if (axis === 'NW') {
        ctx.moveTo(px + off, py);
        ctx.lineTo(px + off + T, py + T);
      } else {
        ctx.moveTo(px + off, py + T);
        ctx.lineTo(px + off + T, py);
      }
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.restore();
    return;
  }

  let laneOffsets: number[] = [];
  if (axis === 'H') {
    if (isCenterH) {
      laneOffsets = isFourLanesPerSide
        ? [TILE_SIZE * 0.125, TILE_SIZE * 0.875]
        : [0.6, TILE_SIZE - 0.6];
    } else if (sMatch && !nMatch) {
      laneOffsets = isFourLanesPerSide
        ? [TILE_SIZE * 0.375, TILE_SIZE * 0.75]
        : [TILE_SIZE * 0.5];
    } else if (nMatch && !sMatch) {
      laneOffsets = isFourLanesPerSide
        ? [TILE_SIZE * 0.25, TILE_SIZE * 0.625]
        : [TILE_SIZE * 0.5];
    } else {
      laneOffsets = [TILE_SIZE * 0.5];
    }
  } else if (axis === 'V') {
    if (isCenterV) {
      laneOffsets = isFourLanesPerSide
        ? [TILE_SIZE * 0.125, TILE_SIZE * 0.875]
        : [0.6, TILE_SIZE - 0.6];
    } else if (eMatch && !wMatch) {
      laneOffsets = isFourLanesPerSide
        ? [TILE_SIZE * 0.375, TILE_SIZE * 0.75]
        : [TILE_SIZE * 0.5];
    } else if (wMatch && !eMatch) {
      laneOffsets = isFourLanesPerSide
        ? [TILE_SIZE * 0.25, TILE_SIZE * 0.625]
        : [TILE_SIZE * 0.5];
    } else {
      laneOffsets = [TILE_SIZE * 0.5];
    }
  }

  if (laneOffsets.length === 0) return;

  ctx.strokeStyle = 'rgba(255,255,255,0.52)';
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 5]);
  for (const off of laneOffsets) {
    ctx.beginPath();
    if (axis === 'H') {
      ctx.moveTo(px, py + off);
      ctx.lineTo(px + TILE_SIZE, py + off);
    } else {
      ctx.moveTo(px + off, py);
      ctx.lineTo(px + off, py + TILE_SIZE);
    }
    ctx.stroke();
  }
  ctx.setLineDash([]);
}
