import { LondonRingPreview, TILE_SIZE } from '../../types/game';

/**
 * Renders white/silver-cased concentric fare rings on the live interactive city map
 * during London Fare Policy preview mode so faded-red (live) and blue-ink (draft) rings
 * stay sharply legible over red residential and blue commercial/civic tiles.
 */
export function renderLondonRingPreview(
  ctx: CanvasRenderingContext2D,
  preview: LondonRingPreview | null | undefined,
  zoom: number
): void {
  if (!preview || !preview.draftRadii.length) return;

  const cx = (preview.centerX + 0.5) * TILE_SIZE;
  const cy = (preview.centerY + 0.5) * TILE_SIZE;
  const invZ = 1 / Math.max(0.08, zoom);

  const drawCasedRing = (
    radiusTiles: number,
    strokeColor: string,
    linePx: number,
    dashed: boolean
  ) => {
    const rWorld = radiusTiles * TILE_SIZE;
    ctx.save();
    if (dashed) ctx.setLineDash([10 * invZ, 7 * invZ]);
    // Crisp white/silver outer + inner casing stroke so red/blue rings never blur into zoned tiles
    ctx.strokeStyle = 'rgba(241, 245, 249, 0.92)';
    ctx.lineWidth = (linePx + 3.0) * invZ;
    ctx.beginPath();
    ctx.arc(cx, cy, rWorld, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = linePx * invZ;
    ctx.beginPath();
    ctx.arc(cx, cy, rWorld, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  };

  // Faded red live rings
  for (const r of preview.liveRadii) {
    drawCasedRing(r, 'rgba(185, 28, 28, 0.72)', 2.4, true);
  }

  // Royal blue draft rings
  const hasDiff =
    preview.liveRadii.length !== preview.draftRadii.length ||
    preview.liveRadii.some((r, i) => Math.abs(r - preview.draftRadii[i]) > 0);
  if (hasDiff) {
    for (const r of preview.draftRadii) {
      drawCasedRing(r, '#1d4ed8', 2.8, false);
    }
  }

  // Zone labels along NE diagonal
  const labelRadii = hasDiff ? preview.draftRadii : preview.liveRadii;
  ctx.save();
  ctx.font = `bold ${Math.round(12 * invZ)}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let z = 0; z < preview.zoneCount; z++) {
    const rIn = z === 0 ? 0 : labelRadii[z - 1] * TILE_SIZE;
    const rOut = z < labelRadii.length ? labelRadii[z] * TILE_SIZE : rIn + 22 * TILE_SIZE;
    const rMid = (rIn + rOut) / 2;
    const lx = cx + rMid * 0.707;
    const ly = cy - rMid * 0.707;
    const label = `Zone ${z + 1}`;
    const padX = 6 * invZ;
    const h = 18 * invZ;
    const tw = ctx.measureText(label).width;
    ctx.fillStyle = 'rgba(248, 250, 252, 0.94)';
    ctx.strokeStyle = hasDiff ? '#1d4ed8' : 'rgba(185, 28, 28, 0.75)';
    ctx.lineWidth = 1.5 * invZ;
    ctx.fillRect(lx - tw / 2 - padX, ly - h / 2, tw + padX * 2, h);
    ctx.strokeRect(lx - tw / 2 - padX, ly - h / 2, tw + padX * 2, h);
    ctx.fillStyle = hasDiff ? '#1d4ed8' : '#7f1d1d';
    ctx.fillText(label, lx, ly + 0.5 * invZ);
  }
  ctx.restore();
}
