import React, { useRef, useState } from 'react';
import {
  ActiveTool,
  GameState,
  INFRA_SPECS,
  PlatformLayoutType,
  PlatformTier,
  RetailSpace,
  STATION_TIER_COSTS,
  getRetailThreshold,
  StationPlatform,
  StationWashroom,
  UndergroundTier,
} from '../types/game';
import {
  buildPlatformTiles,
  computeStationBoxDeltaCost,
  computeStationRetailSlotSpecs,
  findSuggestedPlatformPlacement,
  getMaxPlatformsForTier,
  getValidAnchorsForTier,
  tryNudgePlatform,
  tryRotatePlatform,
  validatePlatformPlacement,
} from '../engine/stations';
import { useDraggableWindow } from '../hooks/useDraggableWindow';
import {
  ArrowDown,
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  Layers,
  Plus,
  RotateCw,
  Trash2,
  X,
} from 'lucide-react';

type EditBoxTool = Extract<ActiveTool, { kind: 'edit_station_box' }>;

interface StationBoxEditorProps {
  gameState: GameState;
  tool: EditBoxTool;
  isDrafting: boolean;
  onUpdateTool: (next: EditBoxTool) => void;
  onConfirm: () => void;
  onCancel: () => void;
}

const TIERS: PlatformTier[] = [1, 0, -1, -2, -3];

export const StationBoxEditor: React.FC<StationBoxEditorProps> = ({
  gameState,
  tool,
  isDrafting,
  onUpdateTool,
  onConfirm,
  onCancel,
}) => {
  const winRef = useRef<HTMLDivElement | null>(null);
  const { dragStyle, dragHandleProps } = useDraggableWindow(
    winRef,
    `${tool.sx}_${tool.sy}_${tool.stationId || 'new'}`
  );
  const [blockedHint, setBlockedHint] = useState<string | null>(null);
  const [newAboveGroundLayout, setNewAboveGroundLayout] = useState<PlatformLayoutType>('island');
  const isSandbox = gameState.gameMode === 'sandbox';

  const existingStation = tool.stationId
    ? gameState.stations.find((s) => s.id === tool.stationId) || null
    : null;
  const savedPlatIds = new Set((existingStation?.platforms || []).map((p) => p.id));
  const savedShafts = new Set(existingStation?.shaftTiers || []);

  const tier = tool.activeTier;
  const spec = STATION_TIER_COSTS[tier];
  const tierPlats = tool.draftPlatforms.filter((p) => p.tier === tier);
  const hasShaftHere = (tier === -1 || tier === -2) && tool.draftShafts.includes(tier);
  const wasSavedShaft = (tier === -1 || tier === -2) && savedShafts.has(tier);

  const maxAllowed = getMaxPlatformsForTier(tool.draftPlatforms, tool.draftShafts, tier);
  const anchors = getValidAnchorsForTier(
    tool.sx,
    tool.sy,
    tool.draftPlatforms,
    tool.draftShafts,
    tier
  );

  const selectedDraftPlat =
    tierPlats.find((p) => p.id === tool.selectedPlatId && !savedPlatIds.has(p.id)) || null;

  const canPlaceAnotherPlatform =
    !selectedDraftPlat && tierPlats.length < maxAllowed && !hasShaftHere;
  const canUpgradeShaftToPlatform = !selectedDraftPlat && hasShaftHere && tierPlats.length === 0;

  const validation = validatePlatformPlacement(
    gameState,
    tool.stationId,
    tool.sx,
    tool.sy,
    tool.draftPlatforms,
    tool.draftShafts,
    tier,
    tool.anchorX,
    tool.anchorY,
    tool.orientation,
    tool.slide
  );

  const draftRetail = tool.draftRetail || [];
  const draftWashrooms = tool.draftWashrooms || [];
  const savedRetailIds = new Set((existingStation?.retailSpaces || []).map((r) => r.id));
  const savedWcIds = new Set((existingStation?.washrooms || []).map((w) => w.id));

  const effectiveTiers = Array.from(
    new Set([
      ...(existingStation ? existingStation.tiers.filter((t) => t >= 0) : []),
      ...tool.draftPlatforms.map((p) => p.tier),
    ])
  );
  const allRetailSlotSpecs = computeStationRetailSlotSpecs(
    tool.sx,
    tool.sy,
    effectiveTiers,
    tool.draftPlatforms
  );

  const deltaCost = computeStationBoxDeltaCost(
    existingStation,
    tool.draftPlatforms,
    tool.draftShafts,
    draftRetail,
    draftWashrooms
  );

  const selectTier = (nextTier: PlatformTier) => {
    setBlockedHint(null);
    const unsavedOnNext = tool.draftPlatforms.filter(
      (p) => p.tier === nextTier && !savedPlatIds.has(p.id)
    );
    if (unsavedOnNext.length > 0) {
      const target = unsavedOnNext[0];
      onUpdateTool({
        ...tool,
        activeTier: nextTier,
        selectedPlatId: target.id,
        anchorX: target.anchorX,
        anchorY: target.anchorY,
        orientation: target.orientation,
        slide: target.slide,
      });
      return;
    }

    const nextAnchors = getValidAnchorsForTier(
      tool.sx,
      tool.sy,
      tool.draftPlatforms,
      tool.draftShafts,
      nextTier
    );
    const sug = findSuggestedPlatformPlacement(
      gameState,
      tool.stationId,
      tool.sx,
      tool.sy,
      tool.draftPlatforms,
      tool.draftShafts,
      nextTier
    );
    onUpdateTool({
      ...tool,
      activeTier: nextTier,
      selectedPlatId: null,
      anchorX: sug?.anchorX ?? nextAnchors[0]?.x ?? tool.sx,
      anchorY: sug?.anchorY ?? nextAnchors[0]?.y ?? tool.sy,
      orientation: sug?.orientation ?? tool.orientation,
      slide: sug?.slide ?? 0,
    });
  };

  const handleSelectDraftPlatform = (plat: StationPlatform) => {
    setBlockedHint(null);
    onUpdateTool({
      ...tool,
      selectedPlatId: plat.id,
      anchorX: plat.anchorX,
      anchorY: plat.anchorY,
      orientation: plat.orientation,
      slide: plat.slide,
    });
  };

  const handleStartSecondPlatform = () => {
    setBlockedHint(null);
    const sug = findSuggestedPlatformPlacement(
      gameState,
      tool.stationId,
      tool.sx,
      tool.sy,
      tool.draftPlatforms,
      tool.draftShafts,
      tier
    );
    onUpdateTool({
      ...tool,
      selectedPlatId: null,
      anchorX: sug?.anchorX ?? anchors[0]?.x ?? tool.sx,
      anchorY: sug?.anchorY ?? anchors[0]?.y ?? tool.sy,
      orientation: sug?.orientation ?? tool.orientation,
      slide: sug?.slide ?? 0,
    });
  };

  const handleAddPlatform = (fromShaftUpgrade = false) => {
    if (!validation.valid) return;
    setBlockedHint(null);
    const newPlat: StationPlatform = {
      id: `plat_${Date.now()}_${tier}_${Math.random().toString(36).slice(2, 5)}`,
      tier,
      railSystem: tool.railSystem === 'lrt_sc' ? 'light_rail' : 'subway',
      layout: tier >= 0 ? newAboveGroundLayout : undefined,
      anchorX: tool.anchorX,
      anchorY: tool.anchorY,
      orientation: tool.orientation,
      slide: tool.slide,
      tiles: validation.tiles,
      isBlueprint: false,
    };
    const nextPlatforms = [...tool.draftPlatforms, newPlat];
    const nextShafts =
      fromShaftUpgrade && (tier === -1 || tier === -2)
        ? tool.draftShafts.filter((s) => s !== tier)
        : tool.draftShafts;

    const nextCost = computeStationBoxDeltaCost(existingStation, nextPlatforms, nextShafts);

    onUpdateTool({
      ...tool,
      selectedPlatId: newPlat.id,
      draftPlatforms: nextPlatforms,
      draftShafts: nextShafts,
      addedCost: nextCost,
    });
  };

  const handleReserveShaft = () => {
    if (tier !== -1 && tier !== -2) return;
    if (tierPlats.length > 0 || tool.draftShafts.includes(tier)) return;
    if (
      tier === -2 &&
      getValidAnchorsForTier(tool.sx, tool.sy, tool.draftPlatforms, tool.draftShafts, -2)
        .length === 0
    ) {
      return;
    }
    setBlockedHint(null);
    const nextShafts: (-1 | -2)[] = [...tool.draftShafts, tier];
    const nextCost = computeStationBoxDeltaCost(existingStation, tool.draftPlatforms, nextShafts);
    onUpdateTool({
      ...tool,
      selectedPlatId: null,
      draftShafts: nextShafts,
      addedCost: nextCost,
    });
  };

  const handleRemoveDraftPlatform = (platId: string) => {
    if (savedPlatIds.has(platId)) return;
    setBlockedHint(null);
    const removedPlat = tool.draftPlatforms.find((p) => p.id === platId);
    let nextPlatforms = tool.draftPlatforms.filter((p) => p.id !== platId);
    let nextShafts = [...tool.draftShafts];

    if (removedPlat?.tier === 0) {
      const t1Anchors = getValidAnchorsForTier(
        tool.sx,
        tool.sy,
        nextPlatforms,
        nextShafts,
        1
      );
      nextPlatforms = nextPlatforms.filter((p) => {
        if (p.tier !== 1 || savedPlatIds.has(p.id)) return true;
        return p.tiles.some((pt) => t1Anchors.some((a) => a.x === pt.x && a.y === pt.y));
      });
    }

    const hasT1 = nextPlatforms.some((p) => p.tier === -1) || nextShafts.includes(-1);
    if (!hasT1) {
      nextPlatforms = nextPlatforms.filter((p) => p.tier >= -1 || savedPlatIds.has(p.id));
      nextShafts = nextShafts.filter((s) => s === -1 || savedShafts.has(s));
    }
    const hasT2 = nextPlatforms.some((p) => p.tier === -2) || nextShafts.includes(-2);
    if (!hasT2) {
      nextPlatforms = nextPlatforms.filter((p) => p.tier !== -3 || savedPlatIds.has(p.id));
    }

    const nextCost = computeStationBoxDeltaCost(existingStation, nextPlatforms, nextShafts);
    const nextUnsavedOnTier = nextPlatforms.find(
      (p) => p.tier === tier && !savedPlatIds.has(p.id)
    );
    const nextSug = !nextUnsavedOnTier
      ? findSuggestedPlatformPlacement(
          gameState,
          tool.stationId,
          tool.sx,
          tool.sy,
          nextPlatforms,
          nextShafts,
          tier
        )
      : null;

    onUpdateTool({
      ...tool,
      selectedPlatId: nextUnsavedOnTier ? nextUnsavedOnTier.id : null,
      draftPlatforms: nextPlatforms,
      draftShafts: nextShafts,
      addedCost: nextCost,
      anchorX: nextUnsavedOnTier?.anchorX ?? nextSug?.anchorX ?? tool.anchorX,
      anchorY: nextUnsavedOnTier?.anchorY ?? nextSug?.anchorY ?? tool.anchorY,
      orientation: nextUnsavedOnTier?.orientation ?? nextSug?.orientation ?? tool.orientation,
      slide: nextUnsavedOnTier?.slide ?? nextSug?.slide ?? tool.slide,
    });
  };

  const handleRemoveDraftShaft = (shTier: -1 | -2) => {
    if (savedShafts.has(shTier)) return;
    setBlockedHint(null);
    let nextShafts = tool.draftShafts.filter((s) => s !== shTier);
    let nextPlatforms = [...tool.draftPlatforms];
    if (shTier === -1) {
      nextPlatforms = nextPlatforms.filter((p) => p.tier >= -1 || savedPlatIds.has(p.id));
      nextShafts = nextShafts.filter((s) => s === -1 || savedShafts.has(s));
    } else if (shTier === -2) {
      nextPlatforms = nextPlatforms.filter((p) => p.tier !== -3 || savedPlatIds.has(p.id));
    }
    const nextCost = computeStationBoxDeltaCost(existingStation, nextPlatforms, nextShafts);
    onUpdateTool({
      ...tool,
      selectedPlatId: null,
      draftPlatforms: nextPlatforms,
      draftShafts: nextShafts,
      addedCost: nextCost,
    });
  };

  // Active target for the 4-way D-Pad + Center Rotate (either selected draft platform OR new candidate)
  const targetId = selectedDraftPlat ? selectedDraftPlat.id : null;
  const targetOri = selectedDraftPlat ? selectedDraftPlat.orientation : tool.orientation;
  const targetAnchorX = selectedDraftPlat ? selectedDraftPlat.anchorX : tool.anchorX;
  const targetAnchorY = selectedDraftPlat ? selectedDraftPlat.anchorY : tool.anchorY;
  const targetSlide = selectedDraftPlat ? selectedDraftPlat.slide : tool.slide;
  const targetTiles = selectedDraftPlat
    ? selectedDraftPlat.tiles
    : buildPlatformTiles(tool.anchorX, tool.anchorY, tool.orientation, tool.slide);

  const showDPad =
    Boolean(selectedDraftPlat) ||
    ((canPlaceAnotherPlatform || canUpgradeShaftToPlatform) && maxAllowed > 0);

  const nudgeUp = showDPad
    ? tryNudgePlatform(
        gameState,
        tool.stationId,
        tool.sx,
        tool.sy,
        tool.draftPlatforms,
        tool.draftShafts,
        tier,
        targetTiles,
        targetOri,
        0,
        -1,
        targetId
      )
    : null;
  const nudgeDown = showDPad
    ? tryNudgePlatform(
        gameState,
        tool.stationId,
        tool.sx,
        tool.sy,
        tool.draftPlatforms,
        tool.draftShafts,
        tier,
        targetTiles,
        targetOri,
        0,
        1,
        targetId
      )
    : null;
  const nudgeLeft = showDPad
    ? tryNudgePlatform(
        gameState,
        tool.stationId,
        tool.sx,
        tool.sy,
        tool.draftPlatforms,
        tool.draftShafts,
        tier,
        targetTiles,
        targetOri,
        -1,
        0,
        targetId
      )
    : null;
  const nudgeRight = showDPad
    ? tryNudgePlatform(
        gameState,
        tool.stationId,
        tool.sx,
        tool.sy,
        tool.draftPlatforms,
        tool.draftShafts,
        tier,
        targetTiles,
        targetOri,
        1,
        0,
        targetId
      )
    : null;
  const rotateRes = showDPad
    ? tryRotatePlatform(
        gameState,
        tool.stationId,
        tool.sx,
        tool.sy,
        tool.draftPlatforms,
        tool.draftShafts,
        tier,
        targetAnchorX,
        targetAnchorY,
        targetOri,
        targetSlide,
        targetTiles,
        targetId
      )
    : null;

  const applyPlatformTransform = (
    nextTiles: typeof targetTiles,
    nextOri: 'H' | 'V',
    nextAnchorX: number,
    nextAnchorY: number,
    nextSlide: -1 | 0 | 1
  ) => {
    setBlockedHint(null);
    if (selectedDraftPlat) {
      const nextPlatforms = tool.draftPlatforms.map((p) =>
        p.id === selectedDraftPlat.id
          ? {
              ...p,
              anchorX: nextAnchorX,
              anchorY: nextAnchorY,
              orientation: nextOri,
              slide: nextSlide,
              tiles: nextTiles,
            }
          : p
      );
      onUpdateTool({
        ...tool,
        draftPlatforms: nextPlatforms,
        anchorX: nextAnchorX,
        anchorY: nextAnchorY,
        orientation: nextOri,
        slide: nextSlide,
      });
    } else {
      onUpdateTool({
        ...tool,
        anchorX: nextAnchorX,
        anchorY: nextAnchorY,
        orientation: nextOri,
        slide: nextSlide,
      });
    }
  };

  const handleNudge = (res: typeof nudgeUp) => {
    if (!res) return;
    if (!res.valid) {
      setBlockedHint(res.reason || 'Cannot move further in that direction.');
      return;
    }
    applyPlatformTransform(
      res.tiles,
      targetOri,
      res.anchorX ?? targetAnchorX,
      res.anchorY ?? targetAnchorY,
      res.slide ?? targetSlide
    );
  };

  const handleRotate = () => {
    if (!rotateRes) return;
    if (!rotateRes.valid || !rotateRes.tiles) {
      setBlockedHint(rotateRes.reason || 'Cannot rotate platform at this location.');
      return;
    }
    applyPlatformTransform(
      rotateRes.tiles,
      rotateRes.orientation,
      rotateRes.anchorX ?? targetAnchorX,
      rotateRes.anchorY ?? targetAnchorY,
      rotateRes.slide ?? targetSlide
    );
  };

  const toggleWashroomForTier = (wcTier: PlatformTier) => {
    const existingHere = draftWashrooms.find((w) => w.tier === wcTier);
    if (existingHere) {
      if (savedWcIds.has(existingHere.id)) return;
      const nextWcs = draftWashrooms.filter((w) => w.id !== existingHere.id);
      onUpdateTool({
        ...tool,
        draftWashrooms: nextWcs,
        addedCost: computeStationBoxDeltaCost(
          existingStation,
          tool.draftPlatforms,
          tool.draftShafts,
          draftRetail,
          nextWcs
        ),
      });
      return;
    }
    const platOnTier = tool.draftPlatforms.find((p) => p.tier === wcTier);
    const pt = platOnTier?.tiles[1] || { x: tool.sx, y: tool.sy };
    const newWc: StationWashroom = {
      id: `wc_${Date.now()}_${wcTier}`,
      tier: wcTier,
      x: pt.x,
      y: pt.y,
      isBlueprint: false,
    };
    const nextWcs = [...draftWashrooms, newWc];
    onUpdateTool({
      ...tool,
      draftWashrooms: nextWcs,
      addedCost: computeStationBoxDeltaCost(
        existingStation,
        tool.draftPlatforms,
        tool.draftShafts,
        draftRetail,
        nextWcs
      ),
    });
  };

  const toggleRetailSlot = (slot: ReturnType<typeof computeStationRetailSlotSpecs>[number]) => {
    const existingHere = draftRetail.find((r) => r.slotKey === slot.slotKey);
    if (existingHere) {
      if (savedRetailIds.has(existingHere.id)) return;
      const nextRetail = draftRetail.filter((r) => r.id !== existingHere.id);
      onUpdateTool({
        ...tool,
        draftRetail: nextRetail,
        addedCost: computeStationBoxDeltaCost(
          existingStation,
          tool.draftPlatforms,
          tool.draftShafts,
          nextRetail,
          draftWashrooms
        ),
      });
      return;
    }
    if (draftRetail.length >= 9) return;
    const newRetail: RetailSpace = {
      id: `ret_${Date.now()}_${slot.slotKey}`,
      tier: slot.tier,
      slotKey: slot.slotKey,
      x: slot.x,
      y: slot.y,
      status: 'vacant',
      aboveStreakDays: 0,
      belowStreakDays: 0,
      isSameLevelTransfer: slot.isSameLevelTransfer,
      isBlueprint: false,
    };
    const nextRetail = [...draftRetail, newRetail];
    onUpdateTool({
      ...tool,
      draftRetail: nextRetail,
      addedCost: computeStationBoxDeltaCost(
        existingStation,
        tool.draftPlatforms,
        tool.draftShafts,
        nextRetail,
        draftWashrooms
      ),
    });
  };

  const hasChanges =
    tool.draftPlatforms.some((p) => !savedPlatIds.has(p.id)) ||
    tool.draftShafts.some((s) => !savedShafts.has(s)) ||
    draftRetail.some((r) => !savedRetailIds.has(r.id)) ||
    draftWashrooms.some((w) => !savedWcIds.has(w.id));
  const hasAtLeastOnePlatform =
    tool.draftPlatforms.length > 0 || Boolean(existingStation?.tiers.some((t) => t >= 0));
  const sysTitle = tool.railSystem === 'lrt_sc' ? 'LRT / SC' : 'Subway';

  return (
    <div className="fixed bottom-3 left-1/2 -translate-x-1/2 z-30 w-[calc(100%-1rem)] max-w-md pointer-events-auto">
      <div
        ref={winRef}
        style={{
          ...dragStyle,
          background:
            'linear-gradient(160deg, var(--mc-gunmetal-top) 0%, var(--mc-gunmetal-bottom) 100%)',
          boxShadow: '0 20px 44px rgba(0,0,0,0.68), inset 0 1px 0 var(--mc-gunmetal-bevel)',
        }}
        className="border border-zinc-950/90 rounded-2xl overflow-hidden text-slate-100"
      >
        {/* Draggable Panel Header */}
        <div
          {...dragHandleProps}
          className="px-3.5 py-2.5 bg-zinc-950/85 border-b border-zinc-900 flex items-center justify-between gap-2 cursor-move select-none touch-none"
        >
          <div className="flex items-center gap-2 min-w-0">
            <Layers className="w-4 h-4 text-sky-400 shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-extrabold text-white truncate">
                {existingStation ? `Expand: ${existingStation.name}` : `New 3D ${sysTitle} Station Box`}
              </div>
              <div className="text-[10px] text-slate-400">
                1×1 Surface ({tool.sx}, {tool.sy}) · Drag header to move panel
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[30px] min-w-[30px] rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center"
            title="Cancel Station Editor"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3 space-y-2.5">
          {/* Tier Selector (+1 / 0 / -1 / -2 / -3) */}
          <div className="grid grid-cols-5 gap-1">
            {TIERS.map((t) => {
              const count = tool.draftPlatforms.filter((p) => p.tier === t).length;
              const isShaft = (t === -1 || t === -2) && tool.draftShafts.includes(t);
              const maxTierCount = getMaxPlatformsForTier(tool.draftPlatforms, tool.draftShafts, t);
              const isSelected = tier === t;
              const shortLabel =
                t === 1
                  ? '+1 Elev'
                  : t === 0
                  ? '0 Surf'
                  : t === -1
                  ? '-1 Shal'
                  : t === -2
                  ? '-2 Med'
                  : '-3 Deep';
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() => selectTier(t)}
                  className={`py-1.5 px-1.5 rounded-xl border text-left transition ${
                    isSelected
                      ? 'bg-sky-600/25 border-sky-400 text-white'
                      : 'bg-slate-950/70 border-slate-800 hover:border-slate-700 text-slate-300'
                  }`}
                >
                  <div className="text-[10.5px] font-extrabold leading-tight truncate">
                    {shortLabel}
                  </div>
                  <div
                    className={`mt-0.5 inline-block px-1 rounded text-[9.5px] font-mono ${
                      count > 0
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : isShaft
                        ? 'bg-cyan-500/20 text-cyan-300'
                        : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {isShaft ? '1×1 E' : `${count}/${Math.max(1, maxTierCount)}`}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Existing/Drafted Items on Selected Tier */}
          {(tierPlats.length > 0 || hasShaftHere) && (
            <div className="space-y-1">
              {tierPlats.map((p, idx) => {
                const isSaved = savedPlatIds.has(p.id);
                const isActive = selectedDraftPlat?.id === p.id;
                return (
                  <div
                    key={p.id}
                    className={`px-2.5 py-1.5 rounded-xl border flex items-center justify-between text-[11px] transition ${
                      isActive
                        ? 'bg-sky-950/60 border-amber-400/80 text-white'
                        : 'bg-slate-950/80 border-slate-800 text-slate-200'
                    }`}
                  >
                    <button
                      type="button"
                      disabled={isSaved}
                      onClick={() => !isSaved && handleSelectDraftPlatform(p)}
                      className="flex-1 text-left flex items-center gap-1.5 disabled:cursor-default"
                    >
                      <span>
                        Platform #{idx + 1} · {p.orientation === 'H' ? 'Horiz 3×1' : 'Vert 1×3'} (
                        {p.anchorX},{p.anchorY}) {isSaved ? '· Built' : isActive ? '· Editing' : '· Tap to Move'}
                      </span>
                    </button>
                    {!isSaved && (
                      <button
                        type="button"
                        onClick={() => handleRemoveDraftPlatform(p.id)}
                        className="text-rose-400 hover:text-rose-300 p-1"
                        title="Remove draft platform"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}

              {hasShaftHere && (
                <div className="px-2.5 py-1.5 rounded-xl bg-cyan-950/40 border border-cyan-500/40 flex items-center justify-between text-[11px] text-cyan-200">
                  <span>
                    1×1 Express Shaft ({wasSavedShaft ? 'Roughed-In · 60% upgrade' : 'Draft'})
                  </span>
                  {!wasSavedShaft && (tier === -1 || tier === -2) && (
                    <button
                      type="button"
                      onClick={() => handleRemoveDraftShaft(tier)}
                      className="text-rose-400 hover:text-rose-300 p-1"
                      title="Remove draft shaft"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* 4-Way D-Pad + Center Rotate Controller */}
          {showDPad && (
            <div className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800 space-y-2">
              <div className="flex items-center gap-3">
                {/* Compact D-Pad */}
                <div className="grid grid-cols-3 gap-1 shrink-0">
                  <div />
                  <button
                    type="button"
                    onClick={() => handleNudge(nudgeUp)}
                    className={`w-9 h-9 rounded-lg border flex items-center justify-center transition ${
                      nudgeUp?.valid
                        ? 'bg-slate-800 hover:bg-slate-700 border-slate-600 text-white active:scale-95'
                        : 'bg-slate-900/60 border-slate-800 text-slate-600 cursor-not-allowed'
                    }`}
                    title={nudgeUp?.valid ? 'Shift platform North (↑)' : nudgeUp?.reason}
                  >
                    <ArrowUp className="w-4 h-4" />
                  </button>
                  <div />

                  <button
                    type="button"
                    onClick={() => handleNudge(nudgeLeft)}
                    className={`w-9 h-9 rounded-lg border flex items-center justify-center transition ${
                      nudgeLeft?.valid
                        ? 'bg-slate-800 hover:bg-slate-700 border-slate-600 text-white active:scale-95'
                        : 'bg-slate-900/60 border-slate-800 text-slate-600 cursor-not-allowed'
                    }`}
                    title={nudgeLeft?.valid ? 'Shift platform West (←)' : nudgeLeft?.reason}
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={handleRotate}
                    className={`w-9 h-9 rounded-lg border flex items-center justify-center transition ${
                      rotateRes?.valid
                        ? 'bg-sky-600/35 hover:bg-sky-600/55 border-sky-400 text-sky-200 active:scale-95'
                        : 'bg-slate-900/60 border-slate-800 text-slate-600 cursor-not-allowed'
                    }`}
                    title={rotateRes?.valid ? 'Rotate 90° (3×1 ↔ 1×3)' : rotateRes?.reason}
                  >
                    <RotateCw className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleNudge(nudgeRight)}
                    className={`w-9 h-9 rounded-lg border flex items-center justify-center transition ${
                      nudgeRight?.valid
                        ? 'bg-slate-800 hover:bg-slate-700 border-slate-600 text-white active:scale-95'
                        : 'bg-slate-900/60 border-slate-800 text-slate-600 cursor-not-allowed'
                    }`}
                    title={nudgeRight?.valid ? 'Shift platform East (→)' : nudgeRight?.reason}
                  >
                    <ArrowRight className="w-4 h-4" />
                  </button>

                  <div />
                  <button
                    type="button"
                    onClick={() => handleNudge(nudgeDown)}
                    className={`w-9 h-9 rounded-lg border flex items-center justify-center transition ${
                      nudgeDown?.valid
                        ? 'bg-slate-800 hover:bg-slate-700 border-slate-600 text-white active:scale-95'
                        : 'bg-slate-900/60 border-slate-800 text-slate-600 cursor-not-allowed'
                    }`}
                    title={nudgeDown?.valid ? 'Shift platform South (↓)' : nudgeDown?.reason}
                  >
                    <ArrowDown className="w-4 h-4" />
                  </button>
                  <div />
                </div>

                {/* Live Placement Details */}
                <div className="flex-1 min-w-0 space-y-1">
                  <div className="text-[11px] font-bold text-white">
                    {selectedDraftPlat ? 'Move / Rotate Platform' : 'Position New Platform'}
                  </div>
                  <div className="text-[11px] text-slate-300 font-mono">
                    {targetOri === 'H' ? 'Horiz 3×1' : 'Vert 1×3'} · Overlap ({targetAnchorX},{' '}
                    {targetAnchorY})
                  </div>
                  <div
                    className={`text-[10.5px] leading-snug ${
                      blockedHint || (!selectedDraftPlat && !validation.valid)
                        ? 'text-rose-400 font-semibold'
                        : 'text-emerald-400'
                    }`}
                  >
                    {blockedHint
                      ? blockedHint
                      : selectedDraftPlat
                      ? `Use arrows to shift ${spec.label} or ↻ to rotate`
                      : validation.valid
                      ? `Valid placement at ${spec.label}`
                      : validation.reason}
                  </div>
                </div>
              </div>

              {/* Island / Side selector for Surface (0) and Elevated (+1) 3x1 platforms */}
              {tier >= 0 && (
                <div className="flex items-center justify-between gap-2 pt-0.5 text-[10.5px]">
                  <span className="font-bold text-slate-300">Platform Layout</span>
                  <div className="grid grid-cols-2 gap-1">
                    {(['island', 'side'] as const).map((lay) => {
                      const activeLayout = selectedDraftPlat
                        ? (selectedDraftPlat.layout || 'island') === lay
                        : newAboveGroundLayout === lay;
                      return (
                        <button
                          key={lay}
                          type="button"
                          onClick={() => {
                            if (selectedDraftPlat) {
                              onUpdateTool({
                                ...tool,
                                draftPlatforms: tool.draftPlatforms.map((p) =>
                                  p.id === selectedDraftPlat.id ? { ...p, layout: lay } : p
                                ),
                              });
                            } else {
                              setNewAboveGroundLayout(lay);
                            }
                          }}
                          className={`px-2.5 py-1 rounded-lg border text-[10px] font-bold transition ${
                            activeLayout
                              ? 'bg-emerald-600/30 border-emerald-400 text-emerald-100'
                              : 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800'
                          }`}
                        >
                          {lay === 'island' ? 'Centre Island' : 'Side Plats'}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Add / Upgrade / Shaft Buttons when creating a new platform */}
              {!selectedDraftPlat && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {canUpgradeShaftToPlatform ? (
                    <button
                      type="button"
                      disabled={!validation.valid}
                      onClick={() => handleAddPlatform(true)}
                      className="flex-1 min-h-[36px] px-3 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-40 text-xs font-extrabold text-white flex items-center justify-center gap-1.5"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>
                        Upgrade Shaft → Platform
                        {isSandbox
                          ? ''
                          : ` (${
                              wasSavedShaft
                                ? `$${spec.upgradeShaftCost.toFixed(2)}M · 60%`
                                : `$${spec.firstPlatformCost.toFixed(2)}M`
                            })`}
                      </span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={!validation.valid}
                      onClick={() => handleAddPlatform(false)}
                      className="flex-1 min-h-[36px] px-3 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-xs font-extrabold text-white flex items-center justify-center gap-1.5"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>
                        Add {tierPlats.length === 1 ? '2nd ' : ''}3×1 Platform
                        {isSandbox
                          ? ''
                          : ` ($${(tierPlats.length === 0
                              ? spec.firstPlatformCost
                              : spec.secondPlatformCost
                            ).toFixed(2)}M)`}
                      </span>
                    </button>
                  )}

                  {(tier === -1 || tier === -2) && tierPlats.length === 0 && !hasShaftHere && (
                    <button
                      type="button"
                      onClick={handleReserveShaft}
                      className="min-h-[36px] px-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-cyan-500/40 text-[11px] font-bold text-cyan-300 flex items-center gap-1"
                      title="Roughed-in 1x1 elevator shaft to reach deeper tiers (max 1 platform directly below until upgraded at 60%)"
                    >
                      <ArrowDownToLine className="w-3.5 h-3.5" />
                      <span>1×1 Shaft{isSandbox ? '' : ` ($${spec.shaftCost.toFixed(1)}M)`}</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Option to add 2nd platform on +1 / -2 / -3 when 1st draft platform is currently selected */}
          {selectedDraftPlat && tierPlats.length < maxAllowed && (
            <button
              type="button"
              onClick={handleStartSecondPlatform}
              className="w-full min-h-[34px] px-3 rounded-xl bg-sky-600/25 hover:bg-sky-600/40 border border-sky-400/60 text-xs font-bold text-sky-200 flex items-center justify-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add 2nd 3×1 Platform on {spec.label}</span>
            </button>
          )}

          {maxAllowed === 0 && (
            <div className="px-3 py-2 rounded-xl bg-amber-950/35 border border-amber-500/30 text-[11px] text-amber-200">
              Place a 3×1 Platform or 1×1 Express Shaft at tier {tier + 1} first so passengers can reach this level.
            </div>
          )}

          {/* Public Washrooms & Commercial Retail Bays (Surface + Selected Tier) */}
          <div className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800 space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-[10.5px]">
              <span className="font-bold text-slate-200">
                Public Amenities · WC{isSandbox ? '' : ' ($0.45M)'} &amp; Retail
                {isSandbox ? '' : ' ($1.25M)'}
              </span>
              <span className="font-mono text-[10px] text-amber-300">
                {draftRetail.length}/9 bays · {draftWashrooms.length} WC
              </span>
            </div>

            <div className="flex flex-wrap gap-1">
              {([0, tier] as PlatformTier[])
                .filter((v, i, arr) => arr.indexOf(v) === i)
                .map((wcT) => {
                  if (wcT !== 0 && tierPlats.length === 0) return null;
                  const wcHere = draftWashrooms.find((w) => w.tier === wcT);
                  const locked = Boolean(wcHere && savedWcIds.has(wcHere.id));
                  return (
                    <button
                      key={wcT}
                      type="button"
                      disabled={locked}
                      onClick={() => toggleWashroomForTier(wcT)}
                      className={`px-2 py-1 rounded-lg border text-[10px] font-bold transition ${
                        wcHere
                          ? 'bg-sky-600/25 border-sky-400 text-sky-100'
                          : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-300'
                      }`}
                    >
                      {wcHere ? '✓ ' : '+ '}
                      {wcT === 0 ? 'Surface L0 WC' : `Tier ${wcT > 0 ? `+${wcT}` : wcT} WC`}
                      {locked
                        ? ' (Built)'
                        : isSandbox
                        ? ''
                        : ` ($${(INFRA_SPECS.public_washroom.cost ?? 0.45).toFixed(2)}M)`}
                    </button>
                  );
                })}
            </div>

            <div className="flex flex-wrap gap-1 max-h-[68px] overflow-y-auto">
              {allRetailSlotSpecs
                .filter((s) => s.tier === 0 || s.tier === tier)
                .map((slot) => {
                  const built = draftRetail.find((r) => r.slotKey === slot.slotKey);
                  const locked = Boolean(built && savedRetailIds.has(built.id));
                  const nextThresh = getRetailThreshold(draftRetail.length);
                  return (
                    <button
                      key={slot.slotKey}
                      type="button"
                      disabled={locked || (!built && draftRetail.length >= 9)}
                      onClick={() => toggleRetailSlot(slot)}
                      title={`Opens at ${nextThresh.toLocaleString()} pax/day (30d streak)`}
                      className={`px-2 py-1 rounded-lg border text-[10px] font-bold transition ${
                        built
                          ? built.status === 'active'
                            ? 'bg-amber-600/30 border-amber-400 text-amber-100'
                            : 'bg-slate-800 border-amber-500/50 text-amber-200'
                          : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-300'
                      }`}
                    >
                      {built ? (built.status === 'active' ? '★ ' : '○ ') : '+ '}
                      {slot.isSameLevelTransfer ? 'Transfer Retail' : slot.tier === 0 ? 'L0 Retail' : `${slot.tier} Retail`}
                    </button>
                  );
                })}
            </div>
          </div>

          {/* Confirm / Cost Footer */}
          <div className="pt-1 border-t border-slate-800 flex items-center justify-between gap-2">
            <div>
              {isSandbox ? (
                <div className="text-[11px] font-bold text-slate-300">Sandbox Station Box</div>
              ) : (
                <>
                  <div className="text-[11px] font-bold text-slate-300">
                    {isDrafting ? 'Draft Estimate' : existingStation ? 'Upgrade Cost' : 'Total Station Cost'}
                  </div>
                  <div className="text-sm font-mono font-extrabold text-emerald-400">
                    ${deltaCost.toFixed(2)}M
                  </div>
                </>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onCancel}
                className="min-h-[38px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-300"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!hasChanges || !hasAtLeastOnePlatform}
                onClick={onConfirm}
                className="min-h-[38px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 disabled:cursor-not-allowed text-xs font-extrabold text-white flex items-center gap-1.5"
              >
                <Check className="w-4 h-4" />
                <span>{isDrafting ? 'Add to Draft' : 'Confirm'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
