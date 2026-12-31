import React, { useEffect, useRef, useState } from 'react';
import { GRID_H, GRID_W, GameState } from '../../../types/game';
import {
  LONDON_MAX_RING_RADIUS,
  LONDON_MIN_RING_GAP,
  LONDON_MIN_RING_RADIUS,
  getLondonZoneCenter,
  normalizeLondonRadii,
} from '../../../engine/fareModels';
import { Search } from 'lucide-react';

interface FareLondonMapProps {
  gameState: GameState;
  zoneCount: number;
  liveRadii: number[];
  draftRadii: number[];
  editMode: boolean;
  isDirty: boolean;
  onChangeZoneCount: (nextCount: number) => void;
  onChangeRadii: (nextRadii: number[]) => void;
  onPreviewOnMap: () => void;
  showRingOverlay?: boolean;
  onToggleRingOverlay?: () => void;
  hideHeader?: boolean;
}

export const FareLondonMap: React.FC<FareLondonMapProps> = ({
  gameState,
  zoneCount,
  liveRadii,
  draftRadii,
  editMode,
  isDirty,
  onChangeZoneCount,
  onChangeRadii,
  onPreviewOnMap,
  showRingOverlay = false,
  onToggleRingOverlay,
  hideHeader = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [showLiveRings, setShowLiveRings] = useState(true);

  const center = getLondonZoneCenter(gameState);
  const normLive = normalizeLondonRadii(liveRadii, zoneCount);
  const normDraft = normalizeLondonRadii(draftRadii, zoneCount);
  const radiiChanged =
    normLive.length !== normDraft.length ||
    normLive.some((r, i) => Math.abs(r - normDraft[i]) > 0);

  // Draw crisp 4:3 inked cartographic sketch map on cream paper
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
    const tileScale = Math.min(sx, sy);

    // Cream paper ground
    ctx.fillStyle = '#faf5e8';
    ctx.fillRect(0, 0, cssW, cssH);

    // Subtle water wash (every 2x2 tile for super fast crisp outline)
    ctx.fillStyle = '#dce8f0';
    for (let y = 0; y < GRID_H; y += 2) {
      for (let x = 0; x < GRID_W; x += 2) {
        if (gameState.zoneArr[y * GRID_W + x] === 0) {
          ctx.fillRect(x * sx, y * sy, sx * 2 + 0.4, sy * 2 + 0.4);
        }
      }
    }

    // Faint coastline edges where land meets water
    ctx.fillStyle = 'rgba(71, 85, 105, 0.32)';
    for (let y = 0; y < GRID_H - 2; y += 2) {
      for (let x = 0; x < GRID_W - 2; x += 2) {
        const z = gameState.zoneArr[y * GRID_W + x];
        const zr = gameState.zoneArr[y * GRID_W + (x + 2)];
        const zd = gameState.zoneArr[(y + 2) * GRID_W + x];
        if ((z === 0) !== (zr === 0) || (z === 0) !== (zd === 0)) {
          ctx.fillRect(x * sx, y * sy, 1.1, 1.1);
        }
      }
    }

    // Faint neighbourhood boundaries
    if (gameState.neighbourhoods && gameState.neighbourhoods.length > 0) {
      ctx.strokeStyle = 'rgba(120, 113, 108, 0.25)';
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      for (const w of gameState.neighbourhoods) {
        for (const seg of w.boundarySegments) {
          ctx.moveTo(seg.x1 * sx, seg.y1 * sy);
          ctx.lineTo(seg.x2 * sx, seg.y2 * sy);
        }
      }
      ctx.stroke();
    }

    // Faint major arterials & highways
    ctx.fillStyle = 'rgba(87, 83, 78, 0.26)';
    for (let y = 0; y < GRID_H; y += 2) {
      for (let x = 0; x < GRID_W; x += 2) {
        const rt = gameState.roadTierArr[y * GRID_W + x];
        if (rt >= 3 && rt !== 5) {
          ctx.fillRect(x * sx, y * sy, Math.max(0.8, sx * 1.4), Math.max(0.8, sy * 1.4));
        }
      }
    }
    ctx.fillStyle = 'rgba(51, 65, 85, 0.36)';
    for (let y = 0; y < GRID_H; y += 1) {
      for (let x = 0; x < GRID_W; x += 1) {
        if (gameState.roadTierArr[y * GRID_W + x] === 5) {
          ctx.fillRect(x * sx, y * sy, Math.max(1.0, sx), Math.max(1.0, sy));
        }
      }
    }

    // Penned Regional Rail dashed ink line
    ctx.save();
    ctx.strokeStyle = 'rgba(30, 41, 59, 0.62)';
    ctx.lineWidth = 1.25;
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

    // Key landmark stamps: DT bullseye, plane (Airport), mortarboard (University), cargo ship (PORT)
    const drawLabel = (mx: number, my: number, text: string, offsetY = -7) => {
      ctx.save();
      ctx.font = 'bold 7px sans-serif';
      const tw = ctx.measureText(text).width;
      const lx = Math.max(tw / 2 + 3, Math.min(cssW - tw / 2 - 3, mx));
      const ly = Math.max(6, Math.min(cssH - 6, my + offsetY));
      ctx.fillStyle = 'rgba(250, 245, 232, 0.88)';
      ctx.fillRect(lx - tw / 2 - 1.5, ly - 4.5, tw + 3, 9);
      ctx.fillStyle = 'rgba(28, 25, 23, 0.9)';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, lx, ly + 0.3);
      ctx.restore();
    };

    const drawIconHalo = (mx: number, my: number, r = 5.5) => {
      ctx.fillStyle = 'rgba(250, 245, 232, 0.92)';
      ctx.beginPath();
      ctx.arc(mx, my, r, 0, Math.PI * 2);
      ctx.fill();
    };

    const drawAirportIcon = (tx: number, ty: number) => {
      const mx = tx * sx;
      const my = ty * sy;
      drawIconHalo(mx, my, 5.5);
      ctx.save();
      ctx.translate(mx, my);
      ctx.fillStyle = '#1c1917';
      // Crisp top-down airplane silhouette
      ctx.beginPath();
      ctx.moveTo(0, -4.4);
      ctx.lineTo(1.0, -1.2);
      ctx.lineTo(4.6, 1.0);
      ctx.lineTo(4.6, 2.0);
      ctx.lineTo(1.0, 0.8);
      ctx.lineTo(0.8, 3.0);
      ctx.lineTo(2.2, 4.0);
      ctx.lineTo(2.2, 4.6);
      ctx.lineTo(0, 3.9);
      ctx.lineTo(-2.2, 4.6);
      ctx.lineTo(-2.2, 4.0);
      ctx.lineTo(-0.8, 3.0);
      ctx.lineTo(-1.0, 0.8);
      ctx.lineTo(-4.6, 2.0);
      ctx.lineTo(-4.6, 1.0);
      ctx.lineTo(-1.0, -1.2);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      drawLabel(mx, my, 'Airport', my < 14 ? 8.5 : -8.5);
    };

    const drawUniversityIcon = (tx: number, ty: number) => {
      const mx = tx * sx;
      const my = ty * sy;
      drawIconHalo(mx, my, 5.5);
      ctx.save();
      ctx.translate(mx, my);
      ctx.fillStyle = '#1c1917';
      ctx.strokeStyle = '#1c1917';
      // Mortarboard diamond cap
      ctx.beginPath();
      ctx.moveTo(0, -3.4);
      ctx.lineTo(4.8, -1.0);
      ctx.lineTo(0, 1.2);
      ctx.lineTo(-4.8, -1.0);
      ctx.closePath();
      ctx.fill();
      // Skullcap base
      ctx.beginPath();
      ctx.moveTo(-2.6, 0.3);
      ctx.lineTo(-2.6, 2.2);
      ctx.quadraticCurveTo(0, 3.4, 2.6, 2.2);
      ctx.lineTo(2.6, 0.3);
      ctx.lineTo(0, 1.5);
      ctx.closePath();
      ctx.fill();
      // Tassel
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(4.2, -0.7);
      ctx.lineTo(4.4, 2.7);
      ctx.stroke();
      ctx.restore();
      drawLabel(mx, my, 'University', my < 14 ? 8.5 : -8.5);
    };

    const drawPortIcon = (tx: number, ty: number) => {
      const mx = tx * sx;
      const my = ty * sy;
      drawIconHalo(mx, my, 5.5);
      ctx.save();
      ctx.translate(mx, my);
      ctx.fillStyle = '#1c1917';
      // Cargo ship hull
      ctx.beginPath();
      ctx.moveTo(-4.8, 0.8);
      ctx.lineTo(4.8, 0.8);
      ctx.lineTo(3.6, 3.0);
      ctx.lineTo(-3.9, 3.0);
      ctx.closePath();
      ctx.fill();
      // Stacked containers & bridge
      ctx.fillRect(-3.4, -1.0, 2.1, 1.5);
      ctx.fillRect(-1.0, -1.0, 2.1, 1.5);
      ctx.fillRect(1.5, -2.2, 2.0, 2.7);
      ctx.fillRect(-2.4, -2.2, 1.8, 1.0);
      ctx.restore();
      drawLabel(mx, my, 'PORT', -8);
    };

    const cx = center.x * sx;
    const cy = center.y * sy;
    drawIconHalo(cx, cy, 4);
    ctx.fillStyle = '#1c1917';
    ctx.beginPath();
    ctx.arc(cx, cy, 2.4, 0, Math.PI * 2);
    ctx.fill();
    drawLabel(cx, cy, 'DT', -7.5);

    const airport = gameState.pois?.find((p) => p.type === 'airport');
    if (airport) drawAirportIcon(airport.x, airport.y);
    const uni = gameState.pois?.find((p) => p.type === 'university');
    if (uni) drawUniversityIcon(uni.x, uni.y);
    const portWard = gameState.neighbourhoods?.find((w) => w.kind === 'port');
    if (portWard) drawPortIcon(portWard.labelX, portWard.labelY);

    // Concentric Fare Rings — Live (ultra-faint red dashed if toggled on) & Draft (blue ink solid)
    const showDraftBlue = editMode && (radiiChanged || isDirty);

    if (editMode || radiiChanged) {
      if (showLiveRings) {
        ctx.save();
        ctx.strokeStyle = 'rgba(185, 28, 28, 0.25)';
        ctx.lineWidth = 0.95;
        ctx.setLineDash([3.5, 2.5]);
        for (const r of normLive) {
          ctx.beginPath();
          ctx.arc(cx, cy, r * tileScale, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      }
    } else {
      ctx.save();
      ctx.strokeStyle = 'rgba(28, 25, 23, 0.78)';
      ctx.lineWidth = 1.4;
      for (const r of normLive) {
        ctx.beginPath();
        ctx.arc(cx, cy, r * tileScale, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    if (showDraftBlue) {
      ctx.save();
      ctx.strokeStyle = '#1d4ed8';
      ctx.lineWidth = 1.8;
      for (const r of normDraft) {
        ctx.beginPath();
        ctx.arc(cx, cy, r * tileScale, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Ring zone labels (Z1..Zn) along upper-right angle for clear reading
    const labelRadii = showDraftBlue ? normDraft : normLive;
    ctx.font = 'bold 8px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let z = 0; z < zoneCount; z++) {
      const rIn = z === 0 ? 0 : labelRadii[z - 1] * tileScale;
      const rOut = z < labelRadii.length ? labelRadii[z] * tileScale : rIn + 18;
      const rMid = (rIn + rOut) / 2;
      const lx = cx + rMid * 0.7;
      const ly = cy - rMid * 0.7;
      if (lx < 8 || lx > cssW - 8 || ly < 8 || ly > cssH - 8) continue;
      ctx.fillStyle = 'rgba(250, 245, 232, 0.88)';
      ctx.fillRect(lx - 7.5, ly - 5, 15, 10);
      ctx.fillStyle = showDraftBlue ? '#1d4ed8' : '#1c1917';
      ctx.fillText(`Z${z + 1}`, lx, ly + 0.5);
    }

    // Subtle paper frame border
    ctx.strokeStyle = 'rgba(41, 37, 36, 0.55)';
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, cssW - 1, cssH - 1);
  }, [gameState, zoneCount, normLive.join(','), normDraft.join(','), editMode, radiiChanged, isDirty, showLiveRings]);

  // Multi-thumb horizontal slider pointer handling
  useEffect(() => {
    if (dragIdx === null) return;

    const handleMove = (e: PointerEvent) => {
      const track = trackRef.current;
      if (!track) return;
      const rect = track.getBoundingClientRect();
      const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
      const rawTile = Math.round(
        LONDON_MIN_RING_RADIUS + frac * (LONDON_MAX_RING_RADIUS - LONDON_MIN_RING_RADIUS)
      );
      const next = [...normDraft];
      const min = dragIdx === 0 ? LONDON_MIN_RING_RADIUS : next[dragIdx - 1] + LONDON_MIN_RING_GAP;
      const max =
        dragIdx === next.length - 1
          ? LONDON_MAX_RING_RADIUS
          : next[dragIdx + 1] - LONDON_MIN_RING_GAP;
      next[dragIdx] = Math.max(min, Math.min(max, rawTile));
      onChangeRadii(next);
    };

    const handleUp = () => setDragIdx(null);
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };
  }, [dragIdx, normDraft, onChangeRadii]);

  const toPct = (r: number) =>
    ((r - LONDON_MIN_RING_RADIUS) / (LONDON_MAX_RING_RADIUS - LONDON_MIN_RING_RADIUS)) * 100;

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-1 overflow-hidden">
      {!hideHeader && (
        <div className="border-b-2 border-stone-900 pb-0.5 pr-16 flex items-center justify-between gap-2 shrink-0">
          <h3 className="text-[13.5px] font-extrabold text-stone-950 tracking-tight leading-tight truncate">
            London Zone Map
          </h3>
        </div>
      )}

      {/* Upright 4:3 Sketch Map matching 256×192 city grid — unobstructed */}
      <div
        className={`relative w-full aspect-[4/3] mx-auto shrink-0 rounded-[2px] overflow-hidden shadow-[inset_0_0_0_1px_rgba(41,37,36,0.35)] ${
          editMode ? (hideHeader ? 'max-h-[164px]' : 'max-h-[174px]') : hideHeader ? 'max-h-[198px]' : 'max-h-[214px]'
        }`}
      >
        <canvas ref={canvasRef} className="w-full h-full block" />
      </div>

      {/* Mode-matched compact action strip below map (matches Zurich Page 17 parity) */}
      {editMode ? (
        <div className="grid grid-cols-2 gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowLiveRings((v) => !v)}
            className="inline-flex items-center justify-center gap-1.5 px-2 py-1 rounded-[2px] border border-stone-800/80 bg-[#faf5e8] hover:bg-white text-[8.5px] font-extrabold text-stone-900 shadow-sm cursor-pointer leading-tight"
            title="Show or hide live red rings behind draft rings"
          >
            <span className="inline-flex items-center justify-center w-3 h-3 border border-stone-800 bg-[#fdfbf6] text-[8px] leading-none font-black text-[#b91c1c] shrink-0">
              {showLiveRings ? '✓' : ''}
            </span>
            <span className="truncate">Show current rings</span>
          </button>
          <button
            type="button"
            onClick={onPreviewOnMap}
            className="inline-flex items-center justify-center gap-1 px-2 py-1 rounded-[2px] border border-stone-800/85 bg-[#faf5e8] hover:bg-white text-[8.5px] font-extrabold text-stone-900 shadow-sm cursor-pointer leading-tight text-center"
            title="Open live city map with concentric ring overlay"
          >
            <Search className="w-2.5 h-2.5 text-[#1d4ed8] shrink-0" />
            <span>
              Preview rings
              <br />
              on map
            </span>
          </button>
        </div>
      ) : (
        onToggleRingOverlay && (
          <button
            type="button"
            data-allow-view-click="true"
            onClick={onToggleRingOverlay}
            className={`w-full inline-flex items-center justify-center gap-1.5 px-2 py-1 rounded-[2px] border text-[9px] font-extrabold shadow-sm cursor-pointer shrink-0 transition-colors ${
              showRingOverlay
                ? 'border-[#1d4ed8] bg-[#dbeafe] text-[#1e3a8a]'
                : 'border-stone-800/80 bg-[#faf5e8] hover:bg-white text-stone-900'
            }`}
            title="Keep live fare rings visible while playing"
          >
            <span className="inline-flex items-center justify-center w-3 h-3 border border-stone-800 bg-[#fdfbf6] text-[8px] leading-none font-black text-[#1d4ed8]">
              {showRingOverlay ? '✓' : ''}
            </span>
            <span>Show rings on play map</span>
          </button>
        )
      )}

      {/* Zone Count selector */}
      <div
        data-fare-field="london_londonZoneCount"
        className="flex items-center justify-between gap-2 pt-0.5 shrink-0"
      >
        <span className="text-[9.5px] font-extrabold uppercase tracking-wider text-stone-800">
          Zones
        </span>
        <div className="flex items-center gap-1">
          {[3, 4, 5].map((cnt) => {
            const active = zoneCount === cnt;
            return (
              <button
                key={cnt}
                type="button"
                disabled={!editMode}
                onClick={() => onChangeZoneCount(cnt)}
                className={`px-2 py-[2px] rounded-[2px] border text-[9.5px] font-bold transition-colors ${
                  active && editMode
                    ? 'border-[#1d4ed8] bg-[#fef08a]/85 text-[#1d4ed8]'
                    : active
                    ? 'border-stone-900 bg-stone-900 text-[#fdfbf6]'
                    : 'border-stone-400 text-stone-700'
                } ${editMode ? 'cursor-pointer' : 'cursor-default opacity-75'}`}
              >
                {cnt}
              </button>
            );
          })}
        </div>
        <span className="text-[8.5px] font-mono-num text-stone-500 whitespace-nowrap">
          {normDraft.map((r, i) => `Z${i + 1}:${r}`).join(' ')}
        </span>
      </div>

      {/* Multi-thumb horizontal ring boundary slider */}
      <div data-fare-field="london_londonZoneRadii" className="px-1 pt-1 shrink-0">
        <div
          ref={trackRef}
          className="relative h-6 flex items-center select-none touch-none"
        >
          <div className="w-full h-1.5 rounded-full bg-stone-300 border border-stone-500/70" />
          {/* Faded-red live markers underneath when editing */}
          {editMode &&
            normLive.map((r, i) => (
              <div
                key={`live-${i}`}
                style={{ left: `${toPct(r)}%` }}
                className="absolute -translate-x-1/2 w-[2px] h-3.5 bg-[#b91c1c]/45 pointer-events-none"
              />
            ))}
          {/* Interactive blue-ink / black-ink handles */}
          {normDraft.map((r, i) => (
            <button
              key={`draft-${i}`}
              type="button"
              disabled={!editMode}
              onPointerDown={(e) => {
                if (!editMode) return;
                e.preventDefault();
                setDragIdx(i);
              }}
              aria-label={`Adjust Zone ${i + 1} / ${i + 2} boundary`}
              style={{ left: `${toPct(r)}%` }}
              className={`absolute -translate-x-1/2 w-4 h-4 rounded-full border-2 shadow-sm flex items-center justify-center text-[7px] font-extrabold transition-transform ${
                editMode
                  ? 'border-[#1d4ed8] bg-[#fef08a] text-[#1d4ed8] cursor-grab active:cursor-grabbing hover:scale-110'
                  : 'border-stone-800 bg-[#faf6ed] text-stone-900 cursor-default'
              }`}
            >
              {i + 1}
            </button>
          ))}
        </div>
        <div className="flex items-center justify-between text-[7.5px] text-stone-500 leading-none">
          <span>Tight Core</span>
          <span>{editMode ? 'Drag handles to resize rings' : 'Pick up blue pen to move rings'}</span>
          <span>Outer Suburbs</span>
        </div>
      </div>
    </div>
  );
};
