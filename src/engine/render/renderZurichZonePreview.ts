import {
  GRID_H,
  GRID_W,
  GameState,
  Neighbourhood,
  TILE_SIZE,
  ZurichZonePreview,
} from '../../types/game';
import {
  getZurichZoneLabelCentroid,
  getZurichZoneSwatch,
} from '../fares/zurichZones';

interface CachedTint {
  signature: string;
  neighbourhoods: Neighbourhood[];
  canvas: HTMLCanvasElement;
}

let cachedTint: CachedTint | null = null;

function getOrBuildZoneTintCanvas(
  neighbourhoods: Neighbourhood[],
  nArr: number[],
  assignments: Record<string, number>
): HTMLCanvasElement {
  const sig = neighbourhoods.map((w) => assignments[w.id] ?? 0).join(',');
  if (
    cachedTint &&
    cachedTint.neighbourhoods === neighbourhoods &&
    cachedTint.signature === sig
  ) {
    return cachedTint.canvas;
  }

  const off = document.createElement('canvas');
  off.width = GRID_W;
  off.height = GRID_H;
  const octx = off.getContext('2d');
  if (octx) {
    const img = octx.createImageData(GRID_W, GRID_H);
    const data = img.data;
    for (let i = 0; i < GRID_W * GRID_H; i++) {
      const wIdx = nArr[i];
      if (wIdx < 0 || wIdx >= neighbourhoods.length) continue;
      const z = assignments[neighbourhoods[wIdx].id] ?? 0;
      if (z <= 0) continue;
      const sw = getZurichZoneSwatch(z);
      const p = i * 4;
      data[p] = sw.mapFillRgba[0];
      data[p + 1] = sw.mapFillRgba[1];
      data[p + 2] = sw.mapFillRgba[2];
      data[p + 3] = sw.mapFillRgba[3];
    }
    octx.putImageData(img, 0, 0);
  }

  cachedTint = {
    signature: sig,
    neighbourhoods,
    canvas: off,
  };
  return off;
}

function drawPreviewGoldStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  strokeW: number
): void {
  const innerR = outerR * 0.46;
  ctx.save();
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    const x = cx + Math.cos(angle) * r;
    const y = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = '#f0c419';
  ctx.fill();
  ctx.strokeStyle = '#1c1917';
  ctx.lineWidth = strokeW;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.restore();
}

/**
 * Renders soft neighbourhood-level fare zone fills, white-cased zone seams,
 * changed-ward diff outlines (dashed red live / solid blue draft), and zone badges
 * with gold stars for Premium +1 zones over the live interactive city map.
 */
export function renderZurichZonePreview(
  ctx: CanvasRenderingContext2D,
  gameState: GameState,
  preview: ZurichZonePreview | null | undefined,
  zoom: number
): void {
  if (!preview) return;
  const wards = gameState.neighbourhoods;
  const nArr = gameState.neighbourhoodArr;
  if (!wards || !wards.length || !nArr) return;

  const invZ = 1 / Math.max(0.08, zoom);
  const premSet = new Set(preview.premiumZones ?? (preview.doubleCore ? [1] : []));
  const tintCanvas = getOrBuildZoneTintCanvas(wards, nArr, preview.draftAssignments);

  // Soft zone tint fill across live map
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(tintCanvas, 0, 0, GRID_W * TILE_SIZE, GRID_H * TILE_SIZE);
  ctx.restore();

  // White-cased seams along boundaries between different draft zones
  ctx.save();
  ctx.beginPath();
  for (const w of wards) {
    const wz = preview.draftAssignments[w.id] ?? 0;
    if (wz <= 0) continue;
    for (const seg of w.boundarySegments) {
      const mx = Math.floor((seg.x1 + seg.x2) * 0.5 - seg.inX * 0.65);
      const my = Math.floor((seg.y1 + seg.y2) * 0.5 - seg.inY * 0.65);
      if (mx < 0 || mx >= GRID_W || my < 0 || my >= GRID_H) continue;
      const adjIdx = nArr[my * GRID_W + mx];
      const az = adjIdx >= 0 && adjIdx < wards.length ? preview.draftAssignments[wards[adjIdx].id] ?? 0 : 0;
      if (az !== wz) {
        ctx.moveTo(seg.x1 * TILE_SIZE, seg.y1 * TILE_SIZE);
        ctx.lineTo(seg.x2 * TILE_SIZE, seg.y2 * TILE_SIZE);
      }
    }
  }
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.92)';
  ctx.lineWidth = 4.2 * invZ;
  ctx.stroke();

  ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)';
  ctx.lineWidth = 2.0 * invZ;
  ctx.stroke();
  ctx.restore();

  // Highlight reassigned neighbourhoods (dashed red vs solid blue)
  const changedWards = wards.filter(
    (w) =>
      (preview.draftAssignments[w.id] ?? 0) > 0 &&
      (preview.liveAssignments[w.id] ?? 0) !== (preview.draftAssignments[w.id] ?? 0)
  );
  for (const w of changedWards) {
    ctx.save();
    ctx.strokeStyle = 'rgba(239, 68, 68, 0.85)';
    ctx.lineWidth = 2.8 * invZ;
    ctx.setLineDash([8 * invZ, 6 * invZ]);
    ctx.beginPath();
    for (const seg of w.boundarySegments) {
      ctx.moveTo(seg.x1 * TILE_SIZE, seg.y1 * TILE_SIZE);
      ctx.lineTo(seg.x2 * TILE_SIZE, seg.y2 * TILE_SIZE);
    }
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.strokeStyle = '#1d4ed8';
    ctx.lineWidth = 2.0 * invZ;
    ctx.beginPath();
    for (const seg of w.boundarySegments) {
      ctx.moveTo((seg.x1 + seg.inX * 0.45) * TILE_SIZE, (seg.y1 + seg.inY * 0.45) * TILE_SIZE);
      ctx.lineTo((seg.x2 + seg.inX * 0.45) * TILE_SIZE, (seg.y2 + seg.inY * 0.45) * TILE_SIZE);
    }
    ctx.stroke();
    ctx.restore();
  }

  // Zone badges at weighted centroid of each zone with gold star for Premium +1 zones
  ctx.save();
  ctx.font = `bold ${Math.round(12 * invZ)}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let z = 1; z <= preview.zoneCount; z++) {
    const centroid = getZurichZoneLabelCentroid(z, wards, preview.draftAssignments);
    if (!centroid) continue;
    const sw = getZurichZoneSwatch(z);
    const isPrem = premSet.has(z);
    const lx = centroid.x * TILE_SIZE;
    const ly = centroid.y * TILE_SIZE;
    const label = isPrem ? `Zone ${z} (+1)` : `Zone ${z}`;
    const padX = 7 * invZ;
    const h = 19 * invZ;
    const tw = ctx.measureText(label).width;
    const boxW = tw + padX * 2;
    ctx.fillStyle = 'rgba(248, 250, 252, 0.94)';
    ctx.strokeStyle = sw.stroke;
    ctx.lineWidth = 1.8 * invZ;
    ctx.fillRect(lx - boxW / 2, ly - h / 2, boxW, h);
    ctx.strokeRect(lx - boxW / 2, ly - h / 2, boxW, h);
    ctx.fillStyle = sw.badgeText;
    ctx.fillText(label, lx, ly + 0.5 * invZ);

    if (isPrem) {
      drawPreviewGoldStar(ctx, lx + boxW / 2 - 1 * invZ, ly - h / 2 + 1 * invZ, 7.2 * invZ, 1.3 * invZ);
    }
  }
  ctx.restore();
}
