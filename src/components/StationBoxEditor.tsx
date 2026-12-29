import React, { useState } from 'react';
import {
  GameState,
  PlatformLayoutType,
  PlatformTier,
  RetailSpace,
  STATION_TIER_COSTS,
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
  EditBoxTool,
  StationBoxAmenitiesPod,
  StationBoxBottomLeftPod,
  StationBoxTopPod,
} from './station/StationBoxPods';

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
      <StationBoxTopPod
        topOffsetPx={topOffsetPx}
        stationNameValue={stationNameValue}
        isSandbox={isSandbox}
        deltaCost={deltaCost}
        hasChanges={hasChanges}
        hasAtLeastOnePlatform={hasAtLeastOnePlatform}
        isDrafting={isDrafting}
        statusTone={statusTone}
        statusText={statusText}
        railSystem={tool.railSystem}
        defaultRouteColors={gameState.settings?.defaultRouteColors}
        onNameChange={(nextName) => onUpdateTool({ ...tool, stationName: nextName })}
        onCancel={onCancel}
        onConfirm={onConfirm}
      />

      <StationBoxBottomLeftPod
        tool={tool}
        tier={tier}
        spec={spec}
        tierPlats={tierPlats}
        savedPlatIds={savedPlatIds}
        selectedDraftPlat={selectedDraftPlat}
        defaultRouteColors={gameState.settings?.defaultRouteColors}
        hasShaftHere={hasShaftHere}
        wasSavedShaft={wasSavedShaft}
        maxAllowed={maxAllowed}
        showDPad={showDPad}
        canUpgradeShaftToPlatform={canUpgradeShaftToPlatform}
        validationValid={validation.valid}
        isSandbox={isSandbox}
        targetOri={targetOri}
        targetAnchorX={targetAnchorX}
        targetAnchorY={targetAnchorY}
        newAboveGroundLayout={newAboveGroundLayout}
        nudgeUp={nudgeUp}
        nudgeDown={nudgeDown}
        nudgeLeft={nudgeLeft}
        nudgeRight={nudgeRight}
        rotateRes={rotateRes}
        onSelectTier={selectTier}
        onSelectDraftPlatform={handleSelectDraftPlatform}
        onRemoveDraftPlatform={handleRemoveDraftPlatform}
        onRemoveDraftShaft={handleRemoveDraftShaft}
        onNudge={handleNudge}
        onRotate={handleRotate}
        onSetLayout={(lay) => {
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
        onAddPlatform={handleAddPlatform}
        onReserveShaft={handleReserveShaft}
        onStartSecondPlatform={handleStartSecondPlatform}
      />

      <StationBoxAmenitiesPod
        amenitiesOpen={amenitiesOpen}
        isSandbox={isSandbox}
        draftWashrooms={draftWashrooms}
        draftRetail={draftRetail}
        savedWcIds={savedWcIds}
        savedRetailIds={savedRetailIds}
        wcTierChoices={wcTierChoices}
        retailChoices={retailChoices}
        onToggleOpen={setAmenitiesOpen}
        onToggleWashroom={toggleWashroomForTier}
        onToggleRetail={toggleRetailSlot}
      />
    </>
  );
};
