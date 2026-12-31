import React, { useId } from 'react';
import { GRID_H, GRID_W, GameState } from '../../../types/game';
import {
  getZurichZoneLabelCentroid,
  getZurichZoneSwatch,
} from '../../../engine/fareModels';

const STAR_POINTS = '12,1.9 15.1,8.2 22,9.2 17,14.1 18.2,21 12,17.7 5.8,21 7,14.1 2,9.2 8.9,8.2';

/** Die-cut metallic gold foil sticker (used in edit mode & sticker sheet). */
export const GoldStarStickerSvg: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => {
  const uid = useId().replace(/:/g, '');
  const foilId = `zh-foil-${uid}`;
  const glintId = `zh-glint-${uid}`;
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      style={{ filter: 'drop-shadow(0 1px 1.2px rgba(28,25,23,0.45))' }}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={foilId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#fff7be" />
          <stop offset="28%" stopColor="#f8d23b" />
          <stop offset="56%" stopColor="#fff4ad" />
          <stop offset="78%" stopColor="#e5a910" />
          <stop offset="100%" stopColor="#a87306" />
        </linearGradient>
        <linearGradient id={glintId} x1="0%" y1="0%" x2="70%" y2="100%">
          <stop offset="0%" stopColor="rgba(255,255,255,0.75)" />
          <stop offset="45%" stopColor="rgba(255,255,255,0.08)" />
          <stop offset="100%" stopColor="rgba(255,255,255,0)" />
        </linearGradient>
      </defs>
      {/* Cream die-cut peel border */}
      <polygon
        points={STAR_POINTS}
        fill="#fffdf5"
        stroke="#fffdf5"
        strokeWidth="3.2"
        strokeLinejoin="round"
      />
      {/* Metallic gold foil star */}
      <polygon
        points={STAR_POINTS}
        fill={`url(#${foilId})`}
        stroke="#926207"
        strokeWidth="0.9"
        strokeLinejoin="round"
      />
      {/* Diagonal foil specular glint */}
      <polygon points="12,3.4 14.5,8.6 19.6,9.4 13,12.5 8.1,9.7 9.4,8.6" fill={`url(#${glintId})`} />
    </svg>
  );
};

/** Flat metallic gold printed ink star with thin regular black keyline stroke (saved/view mode). */
export const GoldStarInkSvg: React.FC<{ className?: string }> = ({ className = 'w-3.5 h-3.5' }) => {
  const uid = useId().replace(/:/g, '');
  const inkId = `zh-ink-${uid}`;
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={inkId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#f0c419" />
          <stop offset="55%" stopColor="#ddb016" />
          <stop offset="100%" stopColor="#c49110" />
        </linearGradient>
      </defs>
      <polygon
        points={STAR_POINTS}
        fill={`url(#${inkId})`}
        stroke="#1c1917"
        strokeWidth="1.45"
        strokeLinejoin="round"
      />
    </svg>
  );
};

export function drawCanvasGoldStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  isFoil: boolean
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

  if (isFoil) {
    ctx.strokeStyle = '#fffdf5';
    ctx.lineWidth = 2.0;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }

  const grad = ctx.createLinearGradient(cx - outerR, cy - outerR, cx + outerR, cy + outerR);
  if (isFoil) {
    grad.addColorStop(0, '#fff7be');
    grad.addColorStop(0.5, '#f5c518');
    grad.addColorStop(1, '#b8860b');
  } else {
    grad.addColorStop(0, '#f0c419');
    grad.addColorStop(1, '#c99712');
  }
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = isFoil ? '#926207' : '#1c1917';
  ctx.lineWidth = isFoil ? 0.65 : 0.9;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.restore();
}

export interface DrawZurichSketchMapParams {
  canvas: HTMLCanvasElement;
  gameState: GameState;
  zoneCount: number;
  normLive: Record<string, number>;
  normDraft: Record<string, number>;
  premSet: Set<number>;
  center: { x: number; y: number };
  editMode: boolean;
  hoverZone: number | null;
  assignmentsChanged: boolean;
  showLiveDiff: boolean;
}

export function drawZurichSketchMap({
  canvas,
  gameState,
  zoneCount,
  normLive,
  normDraft,
  premSet,
  center,
  editMode,
  hoverZone,
  assignmentsChanged,
  showLiveDiff,
}: DrawZurichSketchMapParams): void {
  const wards = gameState.neighbourhoods || [];
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const cssW = canvas.clientWidth || 280;
  const cssH = canvas.clientHeight || 210;
  canvas.width = Math.round(cssW * dpr);
  canvas.height = Math.round(cssH * dpr);

  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const sx = cssW / GRID_W;
  const sy = cssH / GRID_H;
  const activeMap = editMode ? normDraft : normLive;

  // Cream paper ground
  ctx.fillStyle = '#faf5e8';
  ctx.fillRect(0, 0, cssW, cssH);

  // Water wash (every 2x2 tile)
  ctx.fillStyle = '#dce8f0';
  for (let y = 0; y < GRID_H; y += 2) {
    for (let x = 0; x < GRID_W; x += 2) {
      if (gameState.zoneArr[y * GRID_W + x] === 0) {
        ctx.fillRect(x * sx, y * sy, sx * 2 + 0.4, sy * 2 + 0.4);
      }
    }
  }

  // Zone-tinted neighbourhood polygons via offscreen GRID_W x GRID_H ImageData
  const nArr = gameState.neighbourhoodArr;
  if (nArr && wards.length > 0) {
    const off = document.createElement('canvas');
    off.width = GRID_W;
    off.height = GRID_H;
    const octx = off.getContext('2d');
    if (octx) {
      const img = octx.createImageData(GRID_W, GRID_H);
      const data = img.data;
      for (let i = 0; i < GRID_W * GRID_H; i++) {
        const wIdx = nArr[i];
        if (wIdx < 0 || wIdx >= wards.length) continue;
        const z = activeMap[wards[wIdx].id] ?? 0;
        if (z <= 0) continue; // Unassigned stays blank cream paper
        const sw = getZurichZoneSwatch(z);
        const isHovered = hoverZone === z;
        const p = i * 4;
        data[p] = sw.fillRgba[0];
        data[p + 1] = sw.fillRgba[1];
        data[p + 2] = sw.fillRgba[2];
        data[p + 3] = isHovered ? Math.min(210, sw.fillRgba[3] + 102) : sw.fillRgba[3];
      }
      octx.putImageData(img, 0, 0);
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(off, 0, 0, cssW, cssH);
      ctx.restore();
    }
  }

  // Faint coastline edges
  ctx.fillStyle = 'rgba(71, 85, 105, 0.34)';
  for (let y = 0; y < GRID_H - 2; y += 2) {
    for (let x = 0; x < GRID_W - 2; x += 2) {
      const z = gameState.zoneArr[y * GRID_W + x];
      const zr = gameState.zoneArr[y * GRID_W + (x + 2)];
      const zd = gameState.zoneArr[(y + 2) * GRID_W + x];
      if ((z === 0) !== (zr === 0) || (z === 0) !== (zd === 0)) {
        ctx.fillRect(x * sx, y * sy, 1.0, 1.0);
      }
    }
  }

  // Internal neighbourhood lines (crisp green while editing so tappable wards stand out)
  if (wards.length > 0) {
    ctx.save();
    ctx.strokeStyle = editMode ? 'rgba(22, 163, 74, 0.72)' : 'rgba(120, 113, 108, 0.30)';
    ctx.lineWidth = editMode ? 1.0 : 0.65;
    ctx.beginPath();
    for (const w of wards) {
      for (const seg of w.boundarySegments) {
        ctx.moveTo(seg.x1 * sx, seg.y1 * sy);
        ctx.lineTo(seg.x2 * sx, seg.y2 * sy);
      }
    }
    ctx.stroke();
    ctx.restore();
  }

  // Crisp outer zone-border seams where adjacent neighbourhoods differ in zone
  // Blue pen ink while editing; charcoal ink in saved/view mode
  if (nArr && wards.length > 0) {
    ctx.save();
    ctx.strokeStyle = editMode ? '#1d4ed8' : 'rgba(28, 25, 23, 0.72)';
    ctx.lineWidth = editMode ? 1.5 : 1.3;
    ctx.beginPath();
    for (const w of wards) {
      const wz = activeMap[w.id] ?? 0;
      if (wz <= 0) continue;
      for (const seg of w.boundarySegments) {
        const mx = Math.floor((seg.x1 + seg.x2) * 0.5 - seg.inX * 0.65);
        const my = Math.floor((seg.y1 + seg.y2) * 0.5 - seg.inY * 0.65);
        if (mx < 0 || mx >= GRID_W || my < 0 || my >= GRID_H) continue;
        const adjIdx = nArr[my * GRID_W + mx];
        const az = adjIdx >= 0 && adjIdx < wards.length ? activeMap[wards[adjIdx].id] ?? 0 : 0;
        if (az !== wz) {
          ctx.moveTo(seg.x1 * sx, seg.y1 * sy);
          ctx.lineTo(seg.x2 * sx, seg.y2 * sy);
        }
      }
    }
    ctx.stroke();
    ctx.restore();

    // Soft warm gold glow around the hovered zone during sticker drag
    if (hoverZone !== null && hoverZone >= 1) {
      ctx.save();
      ctx.shadowColor = '#f59e0b';
      ctx.shadowBlur = 10;
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      for (const w of wards) {
        if ((activeMap[w.id] ?? 0) !== hoverZone) continue;
        for (const seg of w.boundarySegments) {
          const mx = Math.floor((seg.x1 + seg.x2) * 0.5 - seg.inX * 0.65);
          const my = Math.floor((seg.y1 + seg.y2) * 0.5 - seg.inY * 0.65);
          const adjIdx =
            mx >= 0 && mx < GRID_W && my >= 0 && my < GRID_H ? nArr[my * GRID_W + mx] : -1;
          const az =
            adjIdx >= 0 && adjIdx < wards.length ? activeMap[wards[adjIdx].id] ?? 0 : -1;
          if (az !== hoverZone) {
            ctx.moveTo(seg.x1 * sx, seg.y1 * sy);
            ctx.lineTo(seg.x2 * sx, seg.y2 * sy);
          }
        }
      }
      ctx.stroke();
      ctx.restore();
    }

    // Overlay dashed red outer borders strictly between TWO assigned saved (live) zones
    // (skip water/coastline edges where la === 0 so rivers never get outlined in red)
    if (editMode && showLiveDiff && assignmentsChanged && hoverZone === null) {
      ctx.save();
      ctx.strokeStyle = 'rgba(185, 28, 28, 0.68)';
      ctx.lineWidth = 1.45;
      ctx.setLineDash([3.5, 2.5]);
      ctx.beginPath();
      for (const w of wards) {
        const lw = normLive[w.id] ?? 0;
        if (lw <= 0) continue;
        for (const seg of w.boundarySegments) {
          const mx = Math.floor((seg.x1 + seg.x2) * 0.5 - seg.inX * 0.65);
          const my = Math.floor((seg.y1 + seg.y2) * 0.5 - seg.inY * 0.65);
          if (mx < 0 || mx >= GRID_W || my < 0 || my >= GRID_H) continue;
          const adjIdx = nArr[my * GRID_W + mx];
          const la = adjIdx >= 0 && adjIdx < wards.length ? normLive[wards[adjIdx].id] ?? 0 : 0;
          if (la > 0 && la !== lw) {
            ctx.moveTo(seg.x1 * sx, seg.y1 * sy);
            ctx.lineTo(seg.x2 * sx, seg.y2 * sy);
          }
        }
      }
      ctx.stroke();
      ctx.restore();
    }
  }

  // Faint arterials & highways
  ctx.fillStyle = 'rgba(87, 83, 78, 0.22)';
  for (let y = 0; y < GRID_H; y += 2) {
    for (let x = 0; x < GRID_W; x += 2) {
      const rt = gameState.roadTierArr[y * GRID_W + x];
      if (rt >= 3 && rt !== 5) {
        ctx.fillRect(x * sx, y * sy, Math.max(0.75, sx * 1.3), Math.max(0.75, sy * 1.3));
      }
    }
  }
  ctx.fillStyle = 'rgba(51, 65, 85, 0.34)';
  for (let y = 0; y < GRID_H; y += 1) {
    for (let x = 0; x < GRID_W; x += 1) {
      if (gameState.roadTierArr[y * GRID_W + x] === 5) {
        ctx.fillRect(x * sx, y * sy, Math.max(0.9, sx), Math.max(0.9, sy));
      }
    }
  }

  // Penned Regional Rail dashed ink line
  ctx.save();
  ctx.strokeStyle = 'rgba(30, 41, 59, 0.62)';
  ctx.lineWidth = 1.1;
  ctx.setLineDash([3.5, 2.5]);
  if (gameState.regionalLines && gameState.regionalLines.length > 0) {
    for (const rl of gameState.regionalLines) {
      if (!rl.path || rl.path.length < 2) continue;
      ctx.beginPath();
      ctx.moveTo(rl.path[0].x * sx, rl.path[0].y * sy);
      for (let i = 1; i < rl.path.length; i += 2) {
        ctx.lineTo(rl.path[i].x * sx, rl.path[i].y * sy);
      }
      ctx.stroke();
    }
  } else if (gameState.regionalPath && gameState.regionalPath.length >= 2) {
    ctx.beginPath();
    ctx.moveTo(gameState.regionalPath[0].x * sx, gameState.regionalPath[0].y * sy);
    for (let i = 1; i < gameState.regionalPath.length; i += 2) {
      ctx.lineTo(gameState.regionalPath[i].x * sx, gameState.regionalPath[i].y * sy);
    }
    ctx.stroke();
  }
  ctx.restore();

  // Landmark stamps
  const drawLabel = (mx: number, my: number, text: string, offsetY = -9) => {
    ctx.save();
    ctx.font = 'bold 6.5px sans-serif';
    const tw = ctx.measureText(text).width;
    const lx = Math.max(tw / 2 + 3, Math.min(cssW - tw / 2 - 3, mx));
    const ly = Math.max(6, Math.min(cssH - 6, my + offsetY));
    ctx.fillStyle = 'rgba(250, 245, 232, 0.92)';
    ctx.fillRect(lx - tw / 2 - 1.5, ly - 3.9, tw + 3, 7.8);
    ctx.fillStyle = 'rgba(28, 25, 23, 0.92)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, lx, ly + 0.3);
    ctx.restore();
  };

  const drawDot = (tx: number, ty: number, label: string, color = '#1c1917') => {
    const mx = tx * sx;
    const my = ty * sy;
    ctx.fillStyle = 'rgba(250, 245, 232, 0.94)';
    ctx.beginPath();
    ctx.arc(mx, my, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(mx, my, 1.8, 0, Math.PI * 2);
    ctx.fill();
    drawLabel(mx, my, label, my < 16 ? 9 : -9);
  };

  const cx = center.x * sx;
  const cy = center.y * sy;
  drawDot(center.x, center.y, 'DT', '#0f766e');
  const airport = gameState.pois?.find((p) => p.type === 'airport');
  if (airport) drawDot(airport.x, airport.y, 'Airport');
  const uni = gameState.pois?.find((p) => p.type === 'university');
  if (uni) drawDot(uni.x, uni.y, 'Univ.');
  const portWard = wards.find((w) => w.kind === 'port');
  if (portWard) drawDot(portWard.labelX, portWard.labelY, 'PORT');

  // Zone badges (Z1..Zn) with small gold star on premium (+1) zones
  ctx.font = 'bold 7.5px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let z = 1; z <= zoneCount; z++) {
    const centroid = getZurichZoneLabelCentroid(z, wards, activeMap);
    if (!centroid) continue;
    let lx = centroid.x * sx;
    let ly = centroid.y * sy;
    if (z === 1 && Math.hypot(lx - cx, ly - cy) < 16) {
      lx += 13;
      ly += 9;
    }
    const isPrem = premSet.has(z);
    const isHovered = hoverZone === z;
    const tag = `Z${z}`;
    const tw = ctx.measureText(tag).width;
    const boxW = tw + 5;
    const boxH = 9.5;
    lx = Math.max(boxW / 2 + 2, Math.min(cssW - boxW / 2 - 4, lx));
    ly = Math.max(boxH / 2 + 2, Math.min(cssH - boxH / 2 - 2, ly));

    const sw = getZurichZoneSwatch(z);
    ctx.save();
    if (isHovered) {
      ctx.shadowColor = '#f59e0b';
      ctx.shadowBlur = 7;
    }
    ctx.fillStyle = isHovered ? '#fef9c3' : 'rgba(250, 245, 232, 0.94)';
    ctx.strokeStyle = isHovered ? '#b45309' : sw.stroke;
    ctx.lineWidth = isHovered ? 1.4 : 1;
    ctx.fillRect(lx - boxW / 2, ly - boxH / 2, boxW, boxH);
    ctx.strokeRect(lx - boxW / 2, ly - boxH / 2, boxW, boxH);
    ctx.restore();

    ctx.fillStyle = sw.badgeText;
    ctx.fillText(tag, lx, ly + 0.5);

    if (isPrem) {
      drawCanvasGoldStar(ctx, lx + boxW / 2 - 0.5, ly - boxH / 2 + 0.5, 4.4, editMode);
    }
  }

  // Subtle paper frame border
  ctx.strokeStyle = 'rgba(41, 37, 36, 0.55)';
  ctx.lineWidth = 1;
  ctx.strokeRect(0.5, 0.5, cssW - 1, cssH - 1);
}
