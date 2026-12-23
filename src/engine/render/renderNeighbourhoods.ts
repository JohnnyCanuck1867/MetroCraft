import {
  DEFAULT_NEIGHBOURHOOD_PALETTE,
  DEFAULT_NEIGHBOURHOOD_SINGLE_COLOR,
  GRID_H,
  GRID_W,
  GameState,
  Neighbourhood,
  TILE_SIZE,
} from '../../types/game';
import { CameraState, RenderBounds, RenderOptions, hexToRgba } from './renderUtils';

interface SimpleSeamEdge {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

interface MiteredSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  o1x: number;
  o1y: number;
  o2x: number;
  o2y: number;
}

const uniqueSeamCache = new WeakMap<Neighbourhood[], SimpleSeamEdge[]>();
const miteredCache = new WeakMap<Neighbourhood[], MiteredSegment[][]>();

function getUniqueSeamEdges(neighbourhoods: Neighbourhood[]): SimpleSeamEdge[] {
  const cached = uniqueSeamCache.get(neighbourhoods);
  if (cached) return cached;

  const seen = new Set<string>();
  const edges: SimpleSeamEdge[] = [];

  for (const ward of neighbourhoods) {
    for (const seg of ward.boundarySegments) {
      const swap = seg.x1 > seg.x2 || (seg.x1 === seg.x2 && seg.y1 > seg.y2);
      const ax = swap ? seg.x2 : seg.x1;
      const ay = swap ? seg.y2 : seg.y1;
      const bx = swap ? seg.x1 : seg.x2;
      const by = swap ? seg.y1 : seg.y2;
      const key = `${ax.toFixed(2)},${ay.toFixed(2)}:${bx.toFixed(2)},${by.toFixed(2)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      edges.push({ x1: ax, y1: ay, x2: bx, y2: by });
    }
  }

  uniqueSeamCache.set(neighbourhoods, edges);
  return edges;
}

function getMiteredSegments(neighbourhoods: Neighbourhood[]): MiteredSegment[][] {
  const cached = miteredCache.get(neighbourhoods);
  if (cached) return cached;

  const vKey = (x: number, y: number) => `${Math.round(x * 100)},${Math.round(y * 100)}`;

  const result = neighbourhoods.map((ward) => {
    const segs = ward.boundarySegments;
    const normalsAt = new Map<string, { nx: number; ny: number }[]>();
    const addN = (x: number, y: number, nx: number, ny: number) => {
      const k = vKey(x, y);
      const list = normalsAt.get(k);
      if (list) list.push({ nx, ny });
      else normalsAt.set(k, [{ nx, ny }]);
    };

    for (const seg of segs) {
      addN(seg.x1, seg.y1, seg.inX, seg.inY);
      addN(seg.x2, seg.y2, seg.inX, seg.inY);
    }

    const miterOffset = (x: number, y: number, fnx: number, fny: number): { ox: number; oy: number } => {
      const list = normalsAt.get(vKey(x, y));
      if (!list || list.length !== 2) return { ox: fnx, oy: fny };
      const a = list[0];
      const b = list[1];
      const sx = a.nx + b.nx;
      const sy = a.ny + b.ny;
      const slen = Math.hypot(sx, sy);
      if (slen < 1e-3) return { ox: fnx, oy: fny };
      const bx = sx / slen;
      const by = sy / slen;
      const dot = bx * a.nx + by * a.ny;
      const scale = dot > 0.25 ? Math.min(1.85, 1 / dot) : 1.0;
      return { ox: bx * scale, oy: by * scale };
    };

    return segs.map((seg) => {
      const o1 = miterOffset(seg.x1, seg.y1, seg.inX, seg.inY);
      const o2 = miterOffset(seg.x2, seg.y2, seg.inX, seg.inY);
      return {
        x1: seg.x1,
        y1: seg.y1,
        x2: seg.x2,
        y2: seg.y2,
        o1x: o1.ox,
        o1y: o1.oy,
        o2x: o2.ox,
        o2y: o2.oy,
      };
    });
  });

  miteredCache.set(neighbourhoods, result);
  return result;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

export function renderNeighbourhoods(
  ctx: CanvasRenderingContext2D,
  gameState: GameState,
  cam: CameraState,
  opts: RenderOptions,
  bounds: RenderBounds
): void {
  if (!opts.showNeighbourhoods) return;
  const wards = gameState.neighbourhoods;
  if (!wards || wards.length === 0) return;

  const { minX, maxX, minY, maxY, isUndergroundView } = bounds;
  const undergroundDim = isUndergroundView ? 0.55 : 1.0;

  const colorMode = gameState.settings?.neighbourhoodColorMode ?? 'four_color';
  const singleColor =
    gameState.settings?.neighbourhoodSingleColor || DEFAULT_NEIGHBOURHOOD_SINGLE_COLOR;
  const palette =
    gameState.settings?.neighbourhoodPalette &&
    gameState.settings.neighbourhoodPalette.length === 4
      ? gameState.settings.neighbourhoodPalette
      : DEFAULT_NEIGHBOURHOOD_PALETTE;

  const isEdgeVisible = (x1: number, y1: number, x2: number, y2: number): boolean => {
    const eMinX = Math.min(x1, x2);
    const eMaxX = Math.max(x1, x2);
    const eMinY = Math.min(y1, y2);
    const eMaxY = Math.max(y1, y2);
    return (
      eMaxX >= minX - 2 &&
      eMinX <= maxX + 2 &&
      eMaxY >= minY - 2 &&
      eMinY <= maxY + 2
    );
  };

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (colorMode === 'single_color') {
    const uniqueEdges = getUniqueSeamEdges(wards);
    const traceAllVisible = () => {
      ctx.beginPath();
      for (const e of uniqueEdges) {
        if (!isEdgeVisible(e.x1, e.y1, e.x2, e.y2)) continue;
        ctx.moveTo(e.x1 * TILE_SIZE, e.y1 * TILE_SIZE);
        ctx.lineTo(e.x2 * TILE_SIZE, e.y2 * TILE_SIZE);
      }
    };

    traceAllVisible();
    ctx.strokeStyle = hexToRgba(singleColor, 0.14 * undergroundDim);
    ctx.lineWidth = Math.min(28, Math.max(7, 13 / cam.zoom));
    ctx.stroke();

    traceAllVisible();
    ctx.strokeStyle = hexToRgba(singleColor, 0.28 * undergroundDim);
    ctx.lineWidth = Math.min(14, Math.max(3.5, 6.0 / cam.zoom));
    ctx.stroke();

    traceAllVisible();
    ctx.strokeStyle = hexToRgba(singleColor, 0.88 * undergroundDim);
    ctx.lineWidth = Math.min(4.5, Math.max(1.4, 2.1 / cam.zoom));
    ctx.stroke();
  } else {
    // Crisp dark hairline seam so abutting pastel ward glows stay distinct
    const uniqueEdges = getUniqueSeamEdges(wards);
    const miteredByWard = getMiteredSegments(wards);
    ctx.beginPath();
    for (const e of uniqueEdges) {
      if (!isEdgeVisible(e.x1, e.y1, e.x2, e.y2)) continue;
      ctx.moveTo(e.x1 * TILE_SIZE, e.y1 * TILE_SIZE);
      ctx.lineTo(e.x2 * TILE_SIZE, e.y2 * TILE_SIZE);
    }
    ctx.strokeStyle = `rgba(9, 13, 22, ${0.58 * undergroundDim})`;
    ctx.lineWidth = Math.min(3.2, Math.max(1.0, 1.35 / cam.zoom));
    ctx.stroke();

    const inset = Math.min(TILE_SIZE * 0.22, 2.1 / cam.zoom);

    for (let c = 0; c < 4; c++) {
      const hex = palette[c] || DEFAULT_NEIGHBOURHOOD_PALETTE[c];
      const traceColorPass = () => {
        ctx.beginPath();
        for (let wi = 0; wi < wards.length; wi++) {
          const ward = wards[wi];
          if (ward.colorIndex !== c) continue;
          if (
            ward.maxX < minX - 2 ||
            ward.minX > maxX + 2 ||
            ward.maxY < minY - 2 ||
            ward.minY > maxY + 2
          ) {
            continue;
          }
          const mSegs = miteredByWard[wi];
          for (let si = 0; si < mSegs.length; si++) {
            const ms = mSegs[si];
            if (!isEdgeVisible(ms.x1, ms.y1, ms.x2, ms.y2)) continue;
            ctx.moveTo(ms.x1 * TILE_SIZE + ms.o1x * inset, ms.y1 * TILE_SIZE + ms.o1y * inset);
            ctx.lineTo(ms.x2 * TILE_SIZE + ms.o2x * inset, ms.y2 * TILE_SIZE + ms.o2y * inset);
          }
        }
      };

      traceColorPass();
      ctx.strokeStyle = hexToRgba(hex, 0.15 * undergroundDim);
      ctx.lineWidth = Math.min(22, Math.max(5.5, 9.5 / cam.zoom));
      ctx.stroke();

      traceColorPass();
      ctx.strokeStyle = hexToRgba(hex, 0.34 * undergroundDim);
      ctx.lineWidth = Math.min(10.5, Math.max(2.6, 4.4 / cam.zoom));
      ctx.stroke();

      traceColorPass();
      ctx.strokeStyle = hexToRgba(hex, 0.88 * undergroundDim);
      ctx.lineWidth = Math.min(3.8, Math.max(1.2, 1.65 / cam.zoom));
      ctx.stroke();
    }
  }

  // Zoom-faded interior neighbourhood names (Phase 1: name only, clear interiors)
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (const ward of wards) {
    if (
      ward.labelX < minX - 6 ||
      ward.labelX > maxX + 6 ||
      ward.labelY < minY - 4 ||
      ward.labelY > maxY + 4
    ) {
      continue;
    }

    const fadeInStart =
      ward.tileCount >= 900 ? 0.24 : ward.tileCount >= 320 ? 0.32 : 0.42;
    const fadeInEnd = fadeInStart + 0.14;
    const fadeIn = smoothstep(fadeInStart, fadeInEnd, cam.zoom);
    const fadeOut = 1 - 0.7 * smoothstep(1.65, 2.3, cam.zoom);
    const labelAlpha = fadeIn * fadeOut * undergroundDim;
    if (labelAlpha <= 0.03) continue;

    const labelHex =
      colorMode === 'single_color'
        ? singleColor
        : palette[ward.colorIndex] || DEFAULT_NEIGHBOURHOOD_PALETTE[ward.colorIndex];
    const screenPx = ward.tileCount >= 900 ? 12.2 : ward.tileCount >= 320 ? 11.2 : 10.2;
    const worldPx = Math.max(6.8, Math.min(36, screenPx / cam.zoom));

    const wx = ward.labelX * TILE_SIZE;
    let wy = ward.labelY * TILE_SIZE;
    if (ward.kind === 'port' && gameState.portComplex) {
      const anchor = gameState.portComplex.anchor;
      const midRow = Math.round(ward.minY + (ward.maxY - ward.minY) * 0.5);
      const onRoad =
        anchor.x >= 0 &&
        anchor.x < GRID_W &&
        midRow >= 0 &&
        midRow < GRID_H &&
        gameState.roadTierArr[midRow * GRID_W + anchor.x] > 0;
      const bannerY = ward.minY + (ward.maxY - ward.minY) * 0.5 + (onRoad ? -1.8 : 0);
      if (Math.abs(ward.labelY - bannerY) < 1.9 && Math.abs(ward.labelX - (anchor.x + 0.5)) < 6) {
        const upY = Math.max(ward.minY + 0.75, Math.min(ward.minY + 1.15, bannerY - 2.2));
        const downY = Math.min(ward.maxY - 0.6, Math.max(ward.maxY - 1.15, bannerY + 2.2));
        wy = (Math.abs(upY - bannerY) >= Math.abs(downY - bannerY) ? upY : downY) * TILE_SIZE;
      }
    }
    const labelText = ward.name.toUpperCase();

    ctx.font = `800 ${worldPx.toFixed(2)}px Inter, ui-sans-serif, system-ui, sans-serif`;
    ctx.strokeStyle = `rgba(9, 13, 22, ${(0.92 * labelAlpha).toFixed(3)})`;
    ctx.lineWidth = Math.max(2.2, worldPx * 0.34);
    ctx.strokeText(labelText, wx, wy);

    ctx.fillStyle = hexToRgba(labelHex, 0.96 * labelAlpha);
    ctx.fillText(labelText, wx, wy);
  }

  ctx.restore();
}
