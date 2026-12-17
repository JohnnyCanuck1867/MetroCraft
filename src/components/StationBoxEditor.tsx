import React, { useState } from 'react';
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
import { resolveStreetTierFacilityName } from '../engine/pathfinding';
import {
  ArrowDown,
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  ChevronLeft,
  ChevronRight,
  Layers,
  Plus,
  RotateCw,
  Store,
  Toilet,
  Trash2,
  X,
} from 'lucide-react';
import { ConsolePlate, HardSwitchKey, LcdWell } from './console/ConsolePrimitives';
import { ENGRAVED_ON_GUNMETAL_STYLE } from './console/consoleTokens';
import { CONSOLE_SUBWELL_CLASS } from './governance/governanceShared';

type EditBoxTool = Extract<ActiveTool, { kind: 'edit_station_box' }>;

interface StationBoxEditorProps {
  gameState: GameState;
  tool: EditBoxTool;
  isDrafting: boolean;
  inlineToast?: string | null;
  topOffsetPx?: number;
  onUpdateTool: (next: EditBoxTool) => void;
  onConfirm: () => void;
  onCancel: () => void;
}

const TIERS: PlatformTier[] = [1, 0, -1, -2, -3];

export const StationBoxEditor: React.FC<StationBoxEditorProps> = ({
  gameState,
  tool,
  isDrafting,
  inlineToast,
  topOffsetPx,
  onUpdateTool,
  onConfirm,
  onCancel,
}) => {
  const [blockedHint, setBlockedHint] = useState<string | null>(null);
  const [newAboveGroundLayout, setNewAboveGroundLayout] = useState<PlatformLayoutType>('island');
  const [amenitiesOpen, setAmenitiesOpen] = useState(false);
  const isSandbox = gameState.gameMode === 'sandbox';

  const existingStation = tool.stationId
    ? gameState.stations.find((s) => s.id === tool.stationId) || null
    : null;
  const savedPlatIds = new Set((existingStation?.platforms || []).map((p) => p.id));
  const savedShafts = new Set(existingStation?.shaftTiers || []);

  const defaultStationName =
    existingStation?.name ||
    resolveStreetTierFacilityName(gameState, tool.sx, tool.sy, 'Station');
  const stationNameValue = tool.stationName ?? defaultStationName;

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

    const nextCost = computeStationBoxDeltaCost(
      existingStation,
      nextPlatforms,
      nextShafts,
      draftRetail,
      draftWashrooms
    );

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
    const nextCost = computeStationBoxDeltaCost(
      existingStation,
      tool.draftPlatforms,
      nextShafts,
      draftRetail,
      draftWashrooms
    );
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

    const nextCost = computeStationBoxDeltaCost(
      existingStation,
      nextPlatforms,
      nextShafts,
      draftRetail,
      draftWashrooms
    );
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
    const nextCost = computeStationBoxDeltaCost(
      existingStation,
      nextPlatforms,
      nextShafts,
      draftRetail,
      draftWashrooms
    );
    onUpdateTool({
      ...tool,
      selectedPlatId: null,
      draftPlatforms: nextPlatforms,
      draftShafts: nextShafts,
      addedCost: nextCost,
    });
  };

  // Active target for the 44px 4-way D-Pad + Center Rotate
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

  const hasNameEdit = Boolean(
    existingStation &&
      tool.stationName !== undefined &&
      tool.stationName.trim().length > 0 &&
      tool.stationName.trim() !== existingStation.name
  );
  const hasChanges =
    hasNameEdit ||
    tool.draftPlatforms.some((p) => !savedPlatIds.has(p.id)) ||
    tool.draftShafts.some((s) => !savedShafts.has(s)) ||
    draftRetail.some((r) => !savedRetailIds.has(r.id)) ||
    draftWashrooms.some((w) => !savedWcIds.has(w.id));
  const hasAtLeastOnePlatform =
    tool.draftPlatforms.length > 0 || Boolean(existingStation?.tiers.some((t) => t >= 0));
  const sysTitle = tool.railSystem === 'lrt_sc' ? 'LRT/SC' : 'Subway';

  const statusTone = inlineToast
    ? 'text-[#fff1d0]'
    : blockedHint || (showDPad && !selectedDraftPlat && !validation.valid)
    ? 'text-rose-300'
    : maxAllowed === 0
    ? 'text-amber-300'
    : 'text-[#7dff9b]';

  const statusText = inlineToast
    ? inlineToast
    : blockedHint
    ? blockedHint
    : maxAllowed === 0
    ? `Place a 3×1 Platform or 1×1 Shaft at tier ${tier + 1} first.`
    : selectedDraftPlat
    ? `Editing ${spec.label} · D-Pad shifts or ↻ rotates`
    : showDPad
    ? validation.valid
      ? `${sysTitle} (${tool.sx}, ${tool.sy}) · ${spec.label} ready`
      : validation.reason
    : `${sysTitle} (${tool.sx}, ${tool.sy}) · ${spec.label} full`;

  const wcTierChoices = ([0, tier] as PlatformTier[]).filter(
    (v, i, arr) => arr.indexOf(v) === i && (v === 0 || tierPlats.length > 0)
  );
  const retailChoices = allRetailSlotSpecs.filter((s) => s.tier === 0 || s.tier === tier);

  return (
    <>
      {/* 1. TOP-CENTER POD: Editable LCD Station Name + Cost + Done / Cancel */}
      <div
        style={{ ['--station-top' as string]: `${topOffsetPx ?? 74}px` }}
        className="fixed left-1/2 -translate-x-1/2 top-[calc(var(--station-top)+44px)] sm:top-[var(--station-top)] z-30 w-[calc(100vw-1rem)] max-w-[468px] pointer-events-auto"
      >
        <ConsolePlate surface="gunmetal" className="px-2.5 py-2 space-y-1.5">
          <div className="flex items-center gap-1.5">
            <Layers className="w-4 h-4 text-sky-300 shrink-0" />
            <input
              type="text"
              value={stationNameValue}
              onChange={(e) => onUpdateTool({ ...tool, stationName: e.target.value })}
              aria-label="Station Name"
              placeholder="Station Name"
              className="flex-1 min-w-0 min-h-[34px] px-2.5 rounded-lg bg-[#0b1410] border border-zinc-950 shadow-[inset_0_2px_5px_rgba(0,0,0,0.9),0_1px_0_rgba(255,255,255,0.08)] font-lcd text-xs text-[#7dff9b] placeholder:text-emerald-900 focus:outline-none focus:border-emerald-400/75"
            />
            {isSandbox ? (
              <LcdWell tone="amber" className="px-2 py-1 text-[10px] shrink-0">
                SANDBOX
              </LcdWell>
            ) : (
              <LcdWell className="px-2 py-1 text-[11px] shrink-0">
                ${deltaCost.toFixed(2)}M
              </LcdWell>
            )}
            <HardSwitchKey
              compact
              tone="dark"
              onClick={onCancel}
              aria-label="Cancel Station Editor"
              title="Cancel"
              className="shrink-0"
            >
              <X className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Cancel</span>
            </HardSwitchKey>
            <HardSwitchKey
              compact
              tone="emerald"
              active={hasChanges && hasAtLeastOnePlatform}
              disabled={!hasChanges || !hasAtLeastOnePlatform}
              onClick={onConfirm}
              className="shrink-0"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{isDrafting ? 'Add' : 'Done'}</span>
            </HardSwitchKey>
          </div>

          <div
            className={`px-2 py-1 rounded-md bg-[#0b1016] border border-zinc-950/90 text-[10.5px] font-medium truncate ${statusTone}`}
            title={statusText}
          >
            {statusText}
          </div>
        </ConsolePlate>
      </div>

      {/* 2. BOTTOM-LEFT POD: Depth Selector + 44px Tactile D-Pad & Rotate + Platform Actions */}
      <div className="fixed left-2.5 sm:left-4 bottom-[62px] sm:bottom-3.5 z-30 w-[calc(100vw-1.25rem)] max-w-[356px] pointer-events-auto">
        <ConsolePlate surface="gunmetal" className="p-2.5 space-y-2">
          {/* Depth Strip (+1 / 0 / -1 / -2 / -3) */}
          <div className="grid grid-cols-5 gap-1">
            {TIERS.map((t) => {
              const count = tool.draftPlatforms.filter((p) => p.tier === t).length;
              const isShaft = (t === -1 || t === -2) && tool.draftShafts.includes(t);
              const maxTierCount = getMaxPlatformsForTier(tool.draftPlatforms, tool.draftShafts, t);
              const isSelected = tier === t;
              const shortTag = t > 0 ? `+${t}` : `${t}`;
              return (
                <HardSwitchKey
                  key={t}
                  compact
                  tone={isSelected ? 'frost' : 'dark'}
                  active={isSelected}
                  onClick={() => selectTier(t)}
                  className="flex-col min-h-[42px] py-1 px-1 gap-0.5 leading-none"
                  title={STATION_TIER_COSTS[t].label}
                >
                  <span className="text-[11px] font-extrabold">{shortTag}</span>
                  <span
                    className={`font-lcd text-[9px] ${
                      isSelected
                        ? 'text-slate-900 font-bold'
                        : count > 0
                        ? 'text-emerald-300'
                        : isShaft
                        ? 'text-cyan-300'
                        : 'text-slate-400'
                    }`}
                  >
                    {isShaft ? '1×1 E' : `${count}/${Math.max(1, maxTierCount)}`}
                  </span>
                </HardSwitchKey>
              );
            })}
          </div>

          {/* Existing / Drafted Platforms & Shafts on Selected Tier */}
          {(tierPlats.length > 0 || hasShaftHere) && (
            <div className="space-y-1 max-h-[82px] overflow-y-auto">
              {tierPlats.map((p, idx) => {
                const isSaved = savedPlatIds.has(p.id);
                const isActive = selectedDraftPlat?.id === p.id;
                return (
                  <div
                    key={p.id}
                    className={`px-2 py-1 rounded-lg border flex items-center justify-between gap-1.5 text-[10.5px] transition ${
                      isActive
                        ? 'bg-[#162738] border-sky-400/80 text-white'
                        : 'bg-[#12171e] border-zinc-950/90 text-slate-300'
                    }`}
                  >
                    <button
                      type="button"
                      disabled={isSaved}
                      onClick={() => !isSaved && handleSelectDraftPlatform(p)}
                      className="flex-1 min-w-0 text-left truncate disabled:cursor-default"
                    >
                      #{idx + 1} · {p.orientation === 'H' ? '3×1' : '1×3'} ({p.anchorX},{p.anchorY}){' '}
                      {isSaved ? '· Built' : isActive ? '· Editing' : '· Tap'}
                    </button>
                    {!isSaved && (
                      <button
                        type="button"
                        onClick={() => handleRemoveDraftPlatform(p.id)}
                        className="text-rose-400 hover:text-rose-300 p-0.5 shrink-0"
                        title="Remove draft platform"
                        aria-label="Remove draft platform"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}

              {hasShaftHere && (
                <div className="px-2 py-1 rounded-lg bg-[#0e2026] border border-cyan-500/45 flex items-center justify-between gap-1.5 text-[10.5px] text-cyan-200">
                  <span className="truncate">
                    1×1 Shaft ({wasSavedShaft ? 'Roughed-In · 60%' : 'Draft'})
                  </span>
                  {!wasSavedShaft && (tier === -1 || tier === -2) && (
                    <button
                      type="button"
                      onClick={() => handleRemoveDraftShaft(tier)}
                      className="text-rose-400 hover:text-rose-300 p-0.5 shrink-0"
                      title="Remove draft shaft"
                      aria-label="Remove draft shaft"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* 44px 4-Way D-Pad + Center Rotate + Platform Controls */}
          {showDPad && (
            <div className={`${CONSOLE_SUBWELL_CLASS} flex items-center gap-2.5`}>
              {/* 44px D-Pad */}
              <div className="grid grid-cols-3 gap-1 shrink-0">
                <div />
                <HardSwitchKey
                  tone={nudgeUp?.valid ? 'dark' : 'dark'}
                  disabled={!nudgeUp?.valid}
                  onClick={() => handleNudge(nudgeUp)}
                  className="w-[44px] h-[44px] min-h-[44px] p-0"
                  title={nudgeUp?.valid ? 'Shift North (↑)' : nudgeUp?.reason}
                  aria-label="Shift platform North"
                >
                  <ArrowUp className="w-4 h-4" />
                </HardSwitchKey>
                <div />

                <HardSwitchKey
                  tone="dark"
                  disabled={!nudgeLeft?.valid}
                  onClick={() => handleNudge(nudgeLeft)}
                  className="w-[44px] h-[44px] min-h-[44px] p-0"
                  title={nudgeLeft?.valid ? 'Shift West (←)' : nudgeLeft?.reason}
                  aria-label="Shift platform West"
                >
                  <ArrowLeft className="w-4 h-4" />
                </HardSwitchKey>
                <HardSwitchKey
                  tone="frost"
                  active={Boolean(rotateRes?.valid)}
                  disabled={!rotateRes?.valid}
                  onClick={handleRotate}
                  className="w-[44px] h-[44px] min-h-[44px] p-0"
                  title={rotateRes?.valid ? 'Rotate 90° (3×1 ↔ 1×3)' : rotateRes?.reason}
                  aria-label="Rotate platform 90 degrees"
                >
                  <RotateCw className="w-4 h-4" />
                </HardSwitchKey>
                <HardSwitchKey
                  tone="dark"
                  disabled={!nudgeRight?.valid}
                  onClick={() => handleNudge(nudgeRight)}
                  className="w-[44px] h-[44px] min-h-[44px] p-0"
                  title={nudgeRight?.valid ? 'Shift East (→)' : nudgeRight?.reason}
                  aria-label="Shift platform East"
                >
                  <ArrowRight className="w-4 h-4" />
                </HardSwitchKey>

                <div />
                <HardSwitchKey
                  tone="dark"
                  disabled={!nudgeDown?.valid}
                  onClick={() => handleNudge(nudgeDown)}
                  className="w-[44px] h-[44px] min-h-[44px] p-0"
                  title={nudgeDown?.valid ? 'Shift South (↓)' : nudgeDown?.reason}
                  aria-label="Shift platform South"
                >
                  <ArrowDown className="w-4 h-4" />
                </HardSwitchKey>
                <div />
              </div>

              {/* Right Info & Action Stack */}
              <div className="flex-1 min-w-0 space-y-1.5">
                <div className="text-[10px] font-bold uppercase tracking-wider" style={ENGRAVED_ON_GUNMETAL_STYLE}>
                  {selectedDraftPlat ? 'Move Platform' : 'New Platform'}
                </div>
                <div className="font-lcd text-[10.5px] text-slate-300 truncate">
                  {targetOri === 'H' ? 'Horiz 3×1' : 'Vert 1×3'} · ({targetAnchorX},{targetAnchorY})
                </div>

                {tier >= 0 && (
                  <div className="grid grid-cols-2 gap-1">
                    {(['island', 'side'] as const).map((lay) => {
                      const activeLayout = selectedDraftPlat
                        ? (selectedDraftPlat.layout || 'island') === lay
                        : newAboveGroundLayout === lay;
                      return (
                        <HardSwitchKey
                          key={lay}
                          compact
                          tone={activeLayout ? 'emerald' : 'dark'}
                          active={activeLayout}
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
                          className="text-[10px] px-1.5"
                        >
                          {lay === 'island' ? 'Island' : 'Side'}
                        </HardSwitchKey>
                      );
                    })}
                  </div>
                )}

                {!selectedDraftPlat && (
                  <div className="space-y-1">
                    {canUpgradeShaftToPlatform ? (
                      <HardSwitchKey
                        compact
                        tone="amber"
                        active={validation.valid}
                        disabled={!validation.valid}
                        onClick={() => handleAddPlatform(true)}
                        className="w-full"
                      >
                        <Plus className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">
                          Upgrade Shaft
                          {isSandbox
                            ? ''
                            : ` ($${(wasSavedShaft
                                ? spec.upgradeShaftCost
                                : spec.firstPlatformCost
                              ).toFixed(2)}M)`}
                        </span>
                      </HardSwitchKey>
                    ) : (
                      <HardSwitchKey
                        compact
                        tone="frost"
                        active={validation.valid}
                        disabled={!validation.valid}
                        onClick={() => handleAddPlatform(false)}
                        className="w-full"
                      >
                        <Plus className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">
                          Add {tierPlats.length === 1 ? '2nd ' : ''}3×1
                          {isSandbox
                            ? ''
                            : ` ($${(tierPlats.length === 0
                                ? spec.firstPlatformCost
                                : spec.secondPlatformCost
                              ).toFixed(2)}M)`}
                        </span>
                      </HardSwitchKey>
                    )}

                    {(tier === -1 || tier === -2) && tierPlats.length === 0 && !hasShaftHere && (
                      <HardSwitchKey
                        compact
                        tone="dark"
                        onClick={handleReserveShaft}
                        className="w-full text-cyan-300"
                        title="Roughed-in 1×1 elevator shaft to unlock deeper tiers"
                      >
                        <ArrowDownToLine className="w-3.5 h-3.5 shrink-0" />
                        <span>1×1 Shaft{isSandbox ? '' : ` ($${spec.shaftCost.toFixed(1)}M)`}</span>
                      </HardSwitchKey>
                    )}
                  </div>
                )}

                {selectedDraftPlat && tierPlats.length < maxAllowed && (
                  <HardSwitchKey
                    compact
                    tone="frost"
                    active
                    onClick={handleStartSecondPlatform}
                    className="w-full"
                  >
                    <Plus className="w-3.5 h-3.5 shrink-0" />
                    <span>2nd 3×1</span>
                  </HardSwitchKey>
                )}
              </div>
            </div>
          )}

          {!showDPad && selectedDraftPlat && tierPlats.length < maxAllowed && (
            <HardSwitchKey
              compact
              tone="frost"
              active
              onClick={handleStartSecondPlatform}
              className="w-full"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add 2nd 3×1 Platform on {spec.label}</span>
            </HardSwitchKey>
          )}
        </ConsolePlate>
      </div>

      {/* 3. BOTTOM-RIGHT POD: Horizontal-Slide Amenities (WC · Shop) Pullout Pill */}
      <div className="fixed right-2.5 sm:right-4 bottom-2.5 sm:bottom-3.5 z-30 pointer-events-auto flex items-end justify-end">
        {!amenitiesOpen ? (
          <ConsolePlate surface="gunmetal" className="p-1 flex items-center gap-1">
            <HardSwitchKey
              tone="dark"
              onClick={() => setAmenitiesOpen(true)}
              aria-expanded={false}
              aria-label="Open station amenities pullout"
              className="min-h-[40px] px-2.5 gap-1.5"
            >
              <ChevronLeft className="w-3.5 h-3.5 text-sky-300" />
              <span className="text-[11px] font-extrabold uppercase tracking-wide text-slate-200">
                Amenities
              </span>
              <LcdWell tone="amber" className="px-1.5 py-0.5 text-[10px]">
                {draftWashrooms.length} WC · {draftRetail.length}/9
              </LcdWell>
            </HardSwitchKey>
          </ConsolePlate>
        ) : (
          <ConsolePlate
            surface="gunmetal"
            className="p-2.5 w-[min(calc(100vw-1.25rem),384px)] space-y-2 transition-all duration-150"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <span
                  className="text-[10.5px] font-extrabold uppercase tracking-wider truncate"
                  style={ENGRAVED_ON_GUNMETAL_STYLE}
                >
                  Amenities · WC &amp; Shop
                </span>
                <LcdWell tone="amber" className="px-1.5 py-0.5 text-[10px] shrink-0">
                  {draftWashrooms.length} WC · {draftRetail.length}/9
                </LcdWell>
              </div>
              <HardSwitchKey
                compact
                tone="dark"
                onClick={() => setAmenitiesOpen(false)}
                aria-expanded={true}
                aria-label="Collapse station amenities pullout"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </HardSwitchKey>
            </div>

            {/* WC Row */}
            <div className="flex flex-wrap gap-1">
              {wcTierChoices.map((wcT) => {
                const wcHere = draftWashrooms.find((w) => w.tier === wcT);
                const locked = Boolean(wcHere && savedWcIds.has(wcHere.id));
                return (
                  <HardSwitchKey
                    key={wcT}
                    compact
                    tone={wcHere ? 'frost' : 'dark'}
                    active={Boolean(wcHere)}
                    disabled={locked}
                    onClick={() => toggleWashroomForTier(wcT)}
                    className="text-[10px]"
                  >
                    <Toilet className="w-3 h-3 shrink-0" />
                    <span>
                      {wcHere ? '✓ ' : '+ '}
                      {wcT === 0 ? 'L0 WC' : `${wcT > 0 ? `+${wcT}` : wcT} WC`}
                      {locked
                        ? ' (Built)'
                        : isSandbox
                        ? ''
                        : ` ($${(INFRA_SPECS.public_washroom.cost ?? 0.45).toFixed(2)}M)`}
                    </span>
                  </HardSwitchKey>
                );
              })}
            </div>

            {/* Retail Bays Row */}
            <div className="flex flex-wrap gap-1 max-h-[80px] overflow-y-auto">
              {retailChoices.map((slot) => {
                const built = draftRetail.find((r) => r.slotKey === slot.slotKey);
                const locked = Boolean(built && savedRetailIds.has(built.id));
                const nextThresh = getRetailThreshold(draftRetail.length);
                return (
                  <HardSwitchKey
                    key={slot.slotKey}
                    compact
                    tone={built ? 'amber' : 'dark'}
                    active={Boolean(built)}
                    disabled={locked || (!built && draftRetail.length >= 9)}
                    onClick={() => toggleRetailSlot(slot)}
                    title={`Opens at ${nextThresh.toLocaleString()} pax/day (30d streak)`}
                    className="text-[10px]"
                  >
                    <Store className="w-3 h-3 shrink-0" />
                    <span>
                      {built ? (built.status === 'active' ? '★ ' : '○ ') : '+ '}
                      {slot.isSameLevelTransfer
                        ? 'Xfer Shop'
                        : slot.tier === 0
                        ? 'L0 Shop'
                        : `${slot.tier} Shop`}
                    </span>
                  </HardSwitchKey>
                );
              })}
            </div>
          </ConsolePlate>
        )}
      </div>
    </>
  );
};
