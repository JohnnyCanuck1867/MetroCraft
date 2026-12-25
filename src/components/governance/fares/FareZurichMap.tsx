import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { GRID_H, GRID_W, GameState } from '../../../types/game';
import {
  ZURICH_MAX_ZONES,
  areZurichAssignmentsEqual,
  autoSeedZurichZones,
  buildBalancedZoneRows,
  countUnassignedZurichWards,
  createBlankZurichAssignments,
  finalizeUnassignedZurichZones,
  getLondonZoneCenter,
  getZurichZoneLabelCentroid,
  getZurichZoneSwatch,
  normalizeZurichAssignments,
} from '../../../engine/fareModels';
import { Check, Lock, Plus, RotateCcw, Search } from 'lucide-react';

interface FareZurichMapProps {
  gameState: GameState;
  zoneCount: number;
  liveAssignments: Record<string, number>;
  draftAssignments: Record<string, number>;
  premiumZones: number[];
  editMode: boolean;
  isDirty: boolean;
  onChangeCustomZones: (nextCount: number, nextAssignments: Record<string, number>, nextPremium?: number[]) => void;
  onChangePremiumZones: (nextPremium: number[]) => void;
  onPreviewOnMap: () => void;
  showZoneOverlay?: boolean;
  onToggleZoneOverlay?: () => void;
  onNotify?: (msg: string) => void;
}

const STAR_POINTS = '12,1.9 15.1,8.2 22,9.2 17,14.1 18.2,21 12,17.7 5.8,21 7,14.1 2,9.2 8.9,8.2';

/** Die-cut metallic gold foil sticker (used in edit mode & sticker sheet). */
const GoldStarStickerSvg: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => {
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
const GoldStarInkSvg: React.FC<{ className?: string }> = ({ className = 'w-3.5 h-3.5' }) => {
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

function drawCanvasGoldStar(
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

export const FareZurichMap: React.FC<FareZurichMapProps> = ({
  gameState,
  zoneCount,
  liveAssignments,
  draftAssignments,
  premiumZones,
  editMode,
  isDirty,
  onChangeCustomZones,
  onChangePremiumZones,
  onPreviewOnMap,
  showZoneOverlay = false,
  onToggleZoneOverlay,
  onNotify,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const lastTapRef = useRef<{ wardId: string; ts: number } | null>(null);

  const [activeZone, setActiveZone] = useState<number>(1);
  const [lockedZones, setLockedZones] = useState<Set<number>>(() => new Set());
  const [hoverZone, setHoverZone] = useState<number | null>(null);
  const [draggingSticker, setDraggingSticker] = useState<{ x: number; y: number } | null>(null);
  const [showLiveDiff, setShowLiveDiff] = useState<boolean>(true);
  const wasEditingRef = useRef<boolean>(false);

  const wards = gameState.neighbourhoods || [];
  const center = getLondonZoneCenter(gameState);

  const normLive = useMemo(
    () => normalizeZurichAssignments(liveAssignments, gameState, Math.max(1, zoneCount), false),
    [liveAssignments, gameState, zoneCount]
  );
  const normDraft = useMemo(
    () => normalizeZurichAssignments(draftAssignments, gameState, zoneCount, true),
    [draftAssignments, gameState, zoneCount]
  );
  const premSet = useMemo(() => new Set(premiumZones), [premiumZones]);

  const assignmentsChanged = useMemo(
    () => !areZurichAssignmentsEqual(normLive, normDraft, wards),
    [normLive, normDraft, wards]
  );
  const unassignedCount = useMemo(
    () => countUnassignedZurichWards(normDraft, wards),
    [normDraft, wards]
  );
  const effectiveActiveZone = Math.max(1, Math.min(zoneCount, activeZone));

  // Track which zones currently have at least 1 ward assigned
  const usedZoneSet = useMemo(() => {
    const s = new Set<number>();
    for (const w of wards) {
      const z = normDraft[w.id] ?? 0;
      if (z > 0) s.add(z);
    }
    return s;
  }, [wards, normDraft]);

  // When entering edit mode on an already-assigned map, lock existing zones so stray taps are blocked
  useEffect(() => {
    if (editMode && !wasEditingRef.current) {
      const initialLocked = new Set<number>();
      for (const z of usedZoneSet) initialLocked.add(z);
      setLockedZones(initialLocked);
      setActiveZone(1);
    } else if (!editMode && wasEditingRef.current) {
      setHoverZone(null);
      setDraggingSticker(null);
    }
    wasEditingRef.current = editMode;
  }, [editMode, usedZoneSet]);

  // Clamp activeZone if zoneCount shrinks (e.g. Auto 4 / Custom Blank)
  useEffect(() => {
    if (activeZone > zoneCount) setActiveZone(Math.max(1, zoneCount));
  }, [zoneCount, activeZone]);

  const sigLive = useMemo(
    () => wards.map((w) => normLive[w.id] ?? 0).join(','),
    [wards, normLive]
  );
  const sigDraft = useMemo(
    () => wards.map((w) => normDraft[w.id] ?? 0).join(','),
    [wards, normDraft]
  );
  const sigPrem = premiumZones.join(',');

  // Hit-test helper used during sticker drag
  const resolveZoneAtPoint = (clientX: number, clientY: number): number | null => {
    const el = document.elementFromPoint(clientX, clientY) as HTMLElement | null;
    const chipEl = el?.closest?.('[data-zurich-zone-chip]') as HTMLElement | null;
    if (chipEl) {
      const zVal = Number(chipEl.getAttribute('data-zurich-zone-chip'));
      if (Number.isFinite(zVal) && zVal >= 1 && zVal <= zoneCount) return zVal;
    }

    const canvas = canvasRef.current;
    const nArr = gameState.neighbourhoodArr;
    if (canvas && nArr && wards.length > 0) {
      const rect = canvas.getBoundingClientRect();
      if (
        clientX >= rect.left &&
        clientX <= rect.right &&
        clientY >= rect.top &&
        clientY <= rect.bottom
      ) {
        const tx = Math.floor(((clientX - rect.left) / Math.max(1, rect.width)) * GRID_W);
        const ty = Math.floor(((clientY - rect.top) / Math.max(1, rect.height)) * GRID_H);
        if (tx >= 0 && tx < GRID_W && ty >= 0 && ty < GRID_H) {
          const wIdx = nArr[ty * GRID_W + tx];
          if (wIdx >= 0 && wIdx < wards.length) {
            const activeMap = editMode ? normDraft : normLive;
            const z = activeMap[wards[wIdx].id] ?? 0;
            if (z >= 1) return z;
          }
        }
      }
    }
    return null;
  };

  // Global pointer listeners while dragging the gold star sticker
  useEffect(() => {
    if (!draggingSticker) return;

    const handleMove = (e: PointerEvent) => {
      setDraggingSticker({ x: e.clientX, y: e.clientY });
      setHoverZone(resolveZoneAtPoint(e.clientX, e.clientY));
    };

    const handleUp = (e: PointerEvent) => {
      const targetZ = resolveZoneAtPoint(e.clientX, e.clientY);
      if (targetZ !== null && targetZ >= 1) {
        const next = Array.from(new Set([...premiumZones, targetZ])).sort((a, b) => a - b);
        onChangePremiumZones(next);
        onNotify?.(`Zone ${targetZ} marked as Premium +1 zone.`);
      }
      setHoverZone(null);
      setDraggingSticker(null);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };
  }, [draggingSticker, premiumZones, zoneCount, normDraft, normLive, editMode, wards]);

  // Draw crisp 4:3 inked cream-paper zone-grid sketch map
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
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
    const drawLabel = (mx: number, my: number, text: string, offsetY = -7) => {
      ctx.save();
      ctx.font = 'bold 6px sans-serif';
      const tw = ctx.measureText(text).width;
      const lx = Math.max(tw / 2 + 3, Math.min(cssW - tw / 2 - 3, mx));
      const ly = Math.max(6, Math.min(cssH - 6, my + offsetY));
      ctx.fillStyle = 'rgba(250, 245, 232, 0.88)';
      ctx.fillRect(lx - tw / 2 - 1.5, ly - 3.6, tw + 3, 7.2);
      ctx.fillStyle = 'rgba(28, 25, 23, 0.88)';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, lx, ly + 0.3);
      ctx.restore();
    };

    const drawDot = (tx: number, ty: number, label: string, color = '#1c1917') => {
      const mx = tx * sx;
      const my = ty * sy;
      ctx.fillStyle = 'rgba(250, 245, 232, 0.92)';
      ctx.beginPath();
      ctx.arc(mx, my, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(mx, my, 1.8, 0, Math.PI * 2);
      ctx.fill();
      drawLabel(mx, my, label, my < 14 ? 7 : -7);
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
      if (z === 1 && Math.hypot(lx - cx, ly - cy) < 13) {
        lx += 11;
        ly += 8;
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
  }, [
    gameState,
    wards,
    zoneCount,
    sigLive,
    sigDraft,
    sigPrem,
    editMode,
    hoverZone,
    assignmentsChanged,
    isDirty,
    showLiveDiff,
    premSet,
  ]);

  // Single tap assigns blank (0) neighbourhood to activeZone; double-tap clears activeZone's neighbourhood
  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!editMode || draggingSticker) return;
    const nArr = gameState.neighbourhoodArr;
    if (!nArr || wards.length === 0) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const tx = Math.floor(((e.clientX - rect.left) / Math.max(1, rect.width)) * GRID_W);
    const ty = Math.floor(((e.clientY - rect.top) / Math.max(1, rect.height)) * GRID_H);
    if (tx < 0 || tx >= GRID_W || ty < 0 || ty >= GRID_H) return;

    const wIdx = nArr[ty * GRID_W + tx];
    if (wIdx < 0 || wIdx >= wards.length) return;
    const ward = wards[wIdx];
    const currentZone = normDraft[ward.id] ?? 0;

    // Blank / unassigned neighbourhood: single tap adds it to active zone
    if (currentZone <= 0) {
      lastTapRef.current = { wardId: ward.id, ts: Date.now() };
      onChangeCustomZones(zoneCount, {
        ...normDraft,
        [ward.id]: effectiveActiveZone,
      });
      return;
    }

    // Locked or other zone: must switch to that zone first, then double-tap to clear
    if (currentZone !== effectiveActiveZone) {
      if (lockedZones.has(currentZone)) {
        onNotify?.(`Locked in Z${currentZone}. Select Z${currentZone} and double-tap to remove.`);
      } else {
        onNotify?.(`Select Z${currentZone} and double-tap to clear this neighbourhood.`);
      }
      lastTapRef.current = null;
      return;
    }

    // Double-tap on a neighbourhood belonging to the active zone clears it back to blank (0)
    const now = Date.now();
    const prev = lastTapRef.current;
    if (prev && prev.wardId === ward.id && now - prev.ts <= 380) {
      lastTapRef.current = null;
      onChangeCustomZones(zoneCount, {
        ...normDraft,
        [ward.id]: 0,
      });
      return;
    }
    lastTapRef.current = { wardId: ward.id, ts: now };
  };

  const handleAutoSeed = (cnt: 4 | 5) => {
    const seeded = autoSeedZurichZones(gameState, cnt);
    const nextPrem = premiumZones.filter((z) => z <= cnt);
    onChangeCustomZones(cnt, seeded, nextPrem);
    setLockedZones(new Set(Array.from({ length: cnt }, (_, i) => i + 1)));
    setActiveZone(1);
    onNotify?.(`Auto-seeded ${cnt} regional zones (locked).`);
  };

  const handleStartBlank = () => {
    const blank = createBlankZurichAssignments(wards);
    onChangeCustomZones(1, blank, []);
    setLockedZones(new Set());
    setActiveZone(1);
    setShowLiveDiff(false);
    onNotify?.('Map cleared. Tap neighbourhoods for Z1, then press + Add Zone.');
  };

  const handleAddZone = () => {
    if (zoneCount >= ZURICH_MAX_ZONES) {
      onNotify?.(`Maximum of ${ZURICH_MAX_ZONES} zones reached.`);
      return;
    }
    // Lock every zone that currently has at least 1 assigned neighbourhood
    const nextLocked = new Set(lockedZones);
    for (const z of usedZoneSet) nextLocked.add(z);

    // Avoid spawning extra blank zones if top zone is still empty
    const topZoneEmpty = !usedZoneSet.has(zoneCount);
    if (topZoneEmpty) {
      setLockedZones(nextLocked);
      setActiveZone(zoneCount);
      onNotify?.(`Finish adding neighbourhoods to Z${zoneCount} first.`);
      return;
    }

    const nextCount = Math.min(ZURICH_MAX_ZONES, zoneCount + 1);
    setLockedZones(nextLocked);
    setActiveZone(nextCount);
    onChangeCustomZones(nextCount, { ...normDraft });
  };

  const handleDoneZones = () => {
    const res = finalizeUnassignedZurichZones(normDraft, wards, zoneCount);
    onChangeCustomZones(res.zoneCount, res.assignments);
    setLockedZones(new Set(Array.from({ length: res.zoneCount }, (_, i) => i + 1)));
    setActiveZone(res.sweptZone ?? res.zoneCount);
    if (res.sweptZone !== null) {
      onNotify?.(`Remaining neighbourhoods grouped into Z${res.sweptZone} (locked).`);
    } else {
      onNotify?.(`All ${res.zoneCount} zones locked.`);
    }
  };

  const startStickerDrag = (e: React.PointerEvent) => {
    if (!editMode) return;
    e.preventDefault();
    setDraggingSticker({ x: e.clientX, y: e.clientY });
    setHoverZone(resolveZoneAtPoint(e.clientX, e.clientY));
  };

  const renderZoneChip = (z: number, isEditChip: boolean) => {
    const sw = getZurichZoneSwatch(z);
    const selected = isEditChip && effectiveActiveZone === z;
    const isLocked = isEditChip && lockedZones.has(z);
    const isPrem = premSet.has(z);
    const isHovered = hoverZone === z;

    return (
      <button
        key={z}
        type="button"
        data-zurich-zone-chip={z}
        disabled={!isEditChip}
        onClick={() => isEditChip && setActiveZone(z)}
        style={{
          backgroundColor: isHovered
            ? sw.hoverFill
            : selected
            ? sw.fill
            : isEditChip
            ? '#fdfbf6'
            : sw.fill,
          borderColor: isHovered
            ? '#d97706'
            : selected
            ? sw.stroke
            : isEditChip
            ? '#a8a29e'
            : sw.stroke,
          color: sw.badgeText,
        }}
        className={`relative w-[42px] h-[21px] shrink-0 rounded-[2px] border text-[8.5px] font-extrabold leading-none flex items-center justify-center gap-0.5 transition-shadow ${
          selected ? 'ring-1 ring-[#1d4ed8]/70 shadow-sm' : ''
        } ${isHovered ? 'ring-2 ring-amber-400 shadow-[0_0_8px_rgba(245,158,11,0.75)]' : ''} ${
          isEditChip ? 'cursor-pointer' : 'cursor-default'
        }`}
        title={
          isEditChip
            ? isLocked
              ? `Zone ${z} (locked — double-tap its wards to clear)`
              : `Add blank neighbourhoods to Zone ${z}`
            : isPrem
            ? `Zone ${z} (Premium +1 zone)`
            : `Zone ${z}`
        }
      >
        {isLocked && <Lock className="w-2 h-2 opacity-65 shrink-0" />}
        <span>Z{z}</span>
        {isPrem && (
          <span className="absolute -top-1.5 -right-1.5 pointer-events-none z-10">
            {isEditChip ? (
              <GoldStarStickerSvg className="w-3.5 h-3.5" />
            ) : (
              <GoldStarInkSvg className="w-3.5 h-3.5" />
            )}
          </span>
        )}
      </button>
    );
  };

  const balancedRows = useMemo(() => buildBalancedZoneRows(zoneCount, 5), [zoneCount]);

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-1 overflow-hidden">
      <div className="border-b-2 border-stone-900 pb-0.5 pr-16 flex items-center justify-between gap-2 shrink-0">
        <h3 className="text-[13.5px] font-extrabold text-stone-950 tracking-tight leading-tight truncate">
          Zurich Zone Grid Map
        </h3>
      </div>

      {/* Upright 4:3 Sketch Map — taller in saved view, snugger in edit mode so sticker never clips */}
      <div
        data-fare-field="zurich_zurichZoneAssignments"
        className={`relative w-full aspect-[4/3] mx-auto shrink-0 rounded-[2px] overflow-hidden shadow-[inset_0_0_0_1px_rgba(41,37,36,0.35)] ${
          editMode ? 'max-h-[152px]' : 'max-h-[208px]'
        }`}
      >
        <canvas
          ref={canvasRef}
          onPointerDown={handleCanvasPointerDown}
          className={`w-full h-full block ${editMode ? 'cursor-crosshair' : 'cursor-default'}`}
        />
      </div>

      {/* Clean 2-row editing toolbar (editMode only — zero clipping!) */}
      {editMode && (
        <div
          data-fare-field="zurich_zurichZoneCount"
          className="flex flex-col gap-0.5 shrink-0"
        >
          <div className="flex items-center justify-between gap-1">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => handleAutoSeed(4)}
                className="px-1.5 py-[1px] rounded-[2px] border border-stone-600/80 bg-[#faf6ed] hover:bg-white text-[8px] font-bold text-stone-800 cursor-pointer whitespace-nowrap"
              >
                Auto 4
              </button>
              <button
                type="button"
                onClick={() => handleAutoSeed(5)}
                className="px-1.5 py-[1px] rounded-[2px] border border-stone-600/80 bg-[#faf6ed] hover:bg-white text-[8px] font-bold text-stone-800 cursor-pointer whitespace-nowrap"
              >
                Auto 5
              </button>
              <button
                type="button"
                onClick={handleStartBlank}
                className="px-1.5 py-[1px] rounded-[2px] border border-[#1d4ed8]/65 bg-[#eff6ff] hover:bg-white text-[8px] font-extrabold text-[#1d4ed8] cursor-pointer whitespace-nowrap"
                title="Start from a blank map and build custom zones"
              >
                Custom (Blank)
              </button>
            </div>
            {unassignedCount > 0 ? (
              <span className="px-1.5 py-[1px] rounded-[2px] bg-[#fef3c7] border border-amber-500/70 text-[7.5px] font-extrabold text-amber-900 whitespace-nowrap">
                {unassignedCount} left
              </span>
            ) : (
              <span className="text-[7.5px] font-bold text-stone-500 whitespace-nowrap">
                {zoneCount} zones
              </span>
            )}
          </div>

          <div className="flex items-center justify-between gap-1.5">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleAddZone}
                className="inline-flex items-center gap-0.5 px-1.5 py-[1px] rounded-[2px] border border-[#1d4ed8] bg-[#dbeafe]/80 hover:bg-[#dbeafe] text-[8px] font-extrabold text-[#1e40af] cursor-pointer whitespace-nowrap"
                title="Lock current zone and start adding the next zone"
              >
                <Plus className="w-2.5 h-2.5" />
                <span>Add Zone</span>
              </button>
              <button
                type="button"
                onClick={handleDoneZones}
                className="inline-flex items-center gap-0.5 px-1.5 py-[1px] rounded-[2px] border border-[#15803d] bg-[#dcfce7]/85 hover:bg-[#dcfce7] text-[8px] font-extrabold text-[#166534] cursor-pointer whitespace-nowrap"
                title={
                  unassignedCount > 0
                    ? 'Group all remaining blank neighbourhoods into a final zone and lock all'
                    : 'Lock all zones'
                }
              >
                <Check className="w-2.5 h-2.5" />
                <span>Done</span>
              </button>
            </div>
            <span className="text-[7px] text-stone-500 truncate">
              Tap blank · 2× tap Z{effectiveActiveZone} to clear
            </span>
          </div>
        </div>
      )}

      {/* Uniform-width Zone Boxes: flex-wrap while editing, balanced centred rows when saved */}
      {editMode ? (
        <div className="flex flex-wrap justify-start gap-1.5 max-h-[54px] overflow-y-auto pt-1.5 pr-1.5 pb-0.5 shrink-0">
          {Array.from({ length: zoneCount }, (_, i) => renderZoneChip(i + 1, true))}
        </div>
      ) : (
        <div className="flex flex-col gap-1.5 max-h-[70px] overflow-y-auto pt-1.5 pr-1.5 pb-0.5 shrink-0">
          {balancedRows.map((row, ri) => (
            <div key={ri} className="flex justify-center gap-1.5">
              {row.map((z) => renderZoneChip(z, false))}
            </div>
          ))}
        </div>
      )}

      {/* Bottom Controls: clean persistent toggle in view mode; sticker + 3-stack in edit mode */}
      {editMode ? (
        <div
          data-fare-field="zurich_zurichPremiumZones"
          className="mt-auto pt-1 border-t border-stone-400/40 flex items-center justify-between gap-2 shrink-0"
        >
          <div className="flex-1 min-w-0 flex flex-col items-center gap-1 text-center">
            <p className="text-[7.2px] leading-[1.15] text-stone-700 font-semibold">
              To enable Premium +1 zones drag this sticker to one or more zone labels or the map:
            </p>
            <button
              type="button"
              onPointerDown={startStickerDrag}
              className="w-7 h-7 rounded-[4px] border border-dashed border-amber-700/55 bg-[#fef9c3]/55 flex items-center justify-center touch-none transition-transform cursor-grab active:cursor-grabbing hover:scale-105"
              title="Drag gold star sticker onto a Z# box or zone on the map"
            >
              <GoldStarStickerSvg className="w-5 h-5" />
            </button>
          </div>

          <div className="w-[104px] shrink-0 flex flex-col gap-1">
            <button
              type="button"
              disabled={!assignmentsChanged}
              onClick={() => setShowLiveDiff((v) => !v)}
              className={`w-full px-1.5 py-[2.5px] rounded-[2px] border border-stone-700/80 bg-[#faf5e8] text-[7px] font-extrabold text-stone-900 flex items-center justify-center gap-1 leading-[1.08] transition-colors ${
                assignmentsChanged
                  ? 'cursor-pointer hover:bg-white'
                  : 'opacity-40 cursor-default'
              }`}
              title="Show or hide dashed red outlines of the current saved zones"
            >
              <span className="inline-flex items-center justify-center w-2.5 h-2.5 shrink-0 border border-stone-800 bg-[#fdfbf6] text-[7px] leading-none font-black text-[#b91c1c]">
                {showLiveDiff ? '✓' : ''}
              </span>
              <span className="text-left">
                Show current
                <br />
                zones
              </span>
            </button>

            <button
              type="button"
              onClick={onPreviewOnMap}
              className="w-full px-1.5 py-[2.5px] rounded-[2px] border border-stone-700/85 bg-[#faf5e8] hover:bg-white text-[7px] font-extrabold text-stone-900 flex items-center justify-center gap-1 leading-[1.08] cursor-pointer"
              title="Preview your draft zones on the live city map"
            >
              <Search className="w-2.5 h-2.5 text-[#1d4ed8] shrink-0" />
              <span className="text-left">
                Preview zones
                <br />
                on map
              </span>
            </button>

            <button
              type="button"
              disabled={premiumZones.length === 0}
              onClick={() => {
                onChangePremiumZones([]);
                onNotify?.('Cleared all Premium +1 star stickers.');
              }}
              className={`w-full px-1.5 py-[2.5px] rounded-[2px] border border-stone-600/75 bg-[#faf6ed] text-[7.5px] font-bold text-stone-800 flex items-center justify-center gap-1 whitespace-nowrap ${
                premiumZones.length > 0
                  ? 'cursor-pointer hover:bg-white'
                  : 'opacity-40 cursor-default'
              }`}
              title="Remove all Premium +1 gold star stickers"
            >
              <RotateCcw className="w-2.5 h-2.5 shrink-0" />
              <span>Redo stickers</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-auto pt-1.5 flex items-center justify-center gap-2 shrink-0">
          <button
            type="button"
            data-allow-view-click="true"
            onClick={() => (onToggleZoneOverlay ? onToggleZoneOverlay() : onPreviewOnMap())}
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-[3px] border text-[9px] font-extrabold transition-colors cursor-pointer ${
              showZoneOverlay
                ? 'border-[#15803d] bg-[#dcfce7]/85 text-[#166534]'
                : 'border-stone-700/85 bg-[#faf5e8] hover:bg-white text-stone-900'
            }`}
            title="Keep fare zone boundaries visible on the main play map"
          >
            <span
              className={`inline-flex items-center justify-center w-3 h-3 rounded-[2px] border text-[8px] font-black leading-none ${
                showZoneOverlay
                  ? 'border-[#15803d] bg-[#15803d] text-white'
                  : 'border-stone-700 bg-[#fdfbf6] text-transparent'
              }`}
            >
              ✓
            </span>
            <span>Show zones on play map</span>
          </button>
        </div>
      )}

      {/* Floating dragged die-cut gold star sticker */}
      {draggingSticker && (
        <div
          className="fixed z-[120] pointer-events-none"
          style={{
            left: draggingSticker.x - 16,
            top: draggingSticker.y - 24,
            transform: 'rotate(-8deg) scale(1.22)',
          }}
        >
          <GoldStarStickerSvg className="w-8 h-8" />
        </div>
      )}
    </div>
  );
};
