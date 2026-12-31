import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  getZurichZoneSwatch,
  normalizeZurichAssignments,
} from '../../../engine/fareModels';
import {
  GoldStarInkSvg,
  GoldStarStickerSvg,
  drawZurichSketchMap,
} from './FareZurichMapDraw';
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
  title?: string;
  hideHeader?: boolean;
  hideAutoSeeds?: boolean;
  compact?: boolean;
  premiumToggle?: {
    checked: boolean;
    originalChecked: boolean;
    onToggle: () => void;
  };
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
  title = 'Zurich Zone Grid Map',
  hideHeader = false,
  hideAutoSeeds = false,
  compact = false,
  premiumToggle,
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
    drawZurichSketchMap({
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
    });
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

  const premiumOn = premiumToggle ? premiumToggle.checked : true;

  const startStickerDrag = (e: React.PointerEvent) => {
    if (!editMode || !premiumOn) return;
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
      {!hideHeader && (
        <div className="border-b-2 border-stone-900 pb-0.5 pr-16 flex items-center justify-between gap-2 shrink-0">
          <h3 className="text-[13.5px] font-extrabold text-stone-950 tracking-tight leading-tight truncate">
            {title}
          </h3>
        </div>
      )}

      {/* Upright 4:3 Sketch Map — taller in saved view, snugger in edit mode so sticker never clips */}
      <div
        data-fare-field="zurich_zurichZoneAssignments"
        className={`relative w-full aspect-[4/3] mx-auto shrink-0 rounded-[2px] overflow-hidden shadow-[inset_0_0_0_1px_rgba(41,37,36,0.35)] ${
          editMode
            ? compact
              ? 'max-h-[144px]'
              : 'max-h-[152px]'
            : compact
            ? 'max-h-[188px]'
            : 'max-h-[208px]'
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
              {!hideAutoSeeds && (
                <>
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
                </>
              )}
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
              <span className="text-[7.5px] font-bold text-stone-600 whitespace-nowrap">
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
            <span className="text-[7.5px] font-medium text-stone-700 truncate">
              Tap blank · 2× tap Z{effectiveActiveZone} to clear
            </span>
          </div>
        </div>
      )}

      {/* Uniform-width Zone Boxes: flex-wrap while editing, balanced centred rows when saved */}
      {editMode ? (
        <div
          className={`flex flex-wrap justify-start gap-1.5 overflow-y-auto pt-1 pr-1.5 pb-0.5 shrink-0 ${
            compact ? 'max-h-[40px]' : 'max-h-[54px]'
          }`}
        >
          {Array.from({ length: zoneCount }, (_, i) => renderZoneChip(i + 1, true))}
        </div>
      ) : (
        <div
          className={`flex flex-col gap-1.5 overflow-y-auto pt-1 pr-1.5 pb-0.5 shrink-0 ${
            compact ? 'max-h-[56px]' : 'max-h-[70px]'
          }`}
        >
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
          <div className="flex-1 min-w-0 flex flex-col items-center gap-0.5 text-center">
            {premiumToggle && (
              <button
                type="button"
                data-fare-field="custom_prem"
                onClick={premiumToggle.onToggle}
                aria-pressed={premiumToggle.checked}
                className="inline-flex items-center gap-1 px-1 py-[1px] rounded-[2px] text-[8.5px] font-extrabold text-stone-900 cursor-pointer hover:bg-stone-900/[0.05]"
              >
                <span className="relative w-3 h-3 shrink-0 rounded-[2px] border border-stone-800 bg-[#fdfbf6] flex items-center justify-center">
                  {premiumToggle.checked && (
                    <span className="text-[8px] font-black leading-none text-[#1d4ed8]">✓</span>
                  )}
                </span>
                <span className={premiumToggle.checked !== premiumToggle.originalChecked ? 'bg-[#fef08a]/85 px-0.5 rounded-[2px]' : ''}>
                  Premium Zones ★
                </span>
              </button>
            )}
            <p className="text-[7px] leading-[1.15] text-stone-700 font-semibold">
              {premiumOn
                ? premiumToggle
                  ? 'Drag sticker onto a zone label or map:'
                  : 'To enable Premium +1 zones drag this sticker to one or more zone labels or the map:'
                : 'Enable Premium Zones ★ to place +1 star stickers.'}
            </p>
            <button
              type="button"
              disabled={!premiumOn}
              onPointerDown={startStickerDrag}
              className={`w-6 h-6 rounded-[4px] border border-dashed border-amber-700/55 bg-[#fef9c3]/55 flex items-center justify-center touch-none transition-transform ${
                premiumOn
                  ? 'cursor-grab active:cursor-grabbing hover:scale-105 opacity-100'
                  : 'opacity-35 cursor-default'
              }`}
              title={
                premiumOn
                  ? 'Drag gold star sticker onto a Z# box or zone on the map'
                  : 'Enable Premium Zones ★ first'
              }
            >
              <GoldStarStickerSvg className="w-4 h-4" />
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
