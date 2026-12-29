import React, { useCallback } from 'react';
import {
  ActiveTool,
  DrawerKey,
  GameState,
  INFRA_SPECS,
  RetailSpace,
  Station,
  StationCorridor,
  StationPlatform,
  StationWashroom,
} from '../../types/game';
import { CutawayCommitPayload } from '../../components/station/cutaway/cutawayUiHelpers';
import {
  computeRecommendedRowStops,
  CurbStopCluster,
  findLoopForTile,
  findSafetyIslandForTile,
  resolveStreetTierFacilityName,
} from '../../engine/pathfinding';
import { recomputeAccessibilityAndDemand } from '../../engine/simulation';
import {
  computeStationBoxDeltaCost,
  computeStationRetailSlotSpecs,
  findSuggestedPlatformPlacement,
  getStationsCoveringTile,
  getValidAnchorsForTier,
  StationRetailSlotSpec,
} from '../../engine/stations';
import { computeStationCrowding } from '../../engine/terminals';
import { archiveCompletedStation } from '../../engine/trackCurves';
import { StationOverlayData } from '../../components/TerminalOverlays';
import { StopClusterOverlayData } from '../../components/CurbStopOverlays';
import { LoopOrIslandOverlayData } from '../../components/InlineFacilityRename';

export interface StationAndRowHandlerDeps {
  gameStateRef: React.MutableRefObject<GameState | null>;
  activeToolRef: React.MutableRefObject<ActiveTool>;
  activeDraftPhaseIdx: number;
  setActiveDrawer: React.Dispatch<React.SetStateAction<DrawerKey>>;
  setActiveTool: React.Dispatch<React.SetStateAction<ActiveTool>>;
  setDragBuildEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  setStationPopover: React.Dispatch<React.SetStateAction<StationOverlayData | null>>;
  setStopPopover: React.Dispatch<React.SetStateAction<StopClusterOverlayData | null>>;
  setLoopOrIslandPopover: React.Dispatch<React.SetStateAction<LoopOrIslandOverlayData | null>>;
  chargeCapital: (
    st: GameState,
    costM: number,
    category: 'infra' | 'vehicles',
    label: string
  ) => boolean;
  showToast: (msg: string) => void;
  syncHud: () => void;
}

export function useStationAndRowHandlers({
  gameStateRef,
  activeToolRef,
  activeDraftPhaseIdx,
  setActiveDrawer,
  setActiveTool,
  setDragBuildEnabled,
  setStationPopover,
  setStopPopover,
  setLoopOrIslandPopover,
  chargeCapital,
  showToast,
  syncHud,
}: StationAndRowHandlerDeps) {
  const handleConfirmStationBox = useCallback(() => {
    const st = gameStateRef.current;
    const tool = activeToolRef.current;
    if (!st || !tool || tool.kind !== 'edit_station_box') return;

    const existing = tool.stationId
      ? st.stations.find((s) => s.id === tool.stationId) || null
      : null;
    if (
      tool.draftPlatforms.length === 0 &&
      !(
        existing &&
        (existing.tiers.some((t) => t >= 0) ||
          (existing.aboveGroundPlatforms?.length ?? 0) > 0)
      )
    ) {
      showToast('Add at least one 3×1 platform before confirming.');
      return;
    }

    const draftProj = st.activeDraftProjectId
      ? (st.projects || []).find(
          (p) => p.id === st.activeDraftProjectId && p.status === 'drafting'
        ) || null
      : null;

    const draftRetail = (tool.draftRetail || []).slice(0, 9);
    const draftWashrooms = tool.draftWashrooms || [];
    const deltaCost = computeStationBoxDeltaCost(
      existing,
      tool.draftPlatforms,
      tool.draftShafts,
      draftRetail,
      draftWashrooms
    );
    const existingIsDraft = Boolean(
      existing && (existing.constructionState === 'draft' || existing.isBlueprint)
    );
    const shouldChargeNow = existing ? !draftProj && !existingIsDraft : !draftProj;

    if (shouldChargeNow && deltaCost > 0) {
      if (
        !chargeCapital(
          st,
          deltaCost,
          'infra',
          existing
            ? `Expand ${existing.name} (3D Box)`
            : `Build ${tool.railSystem === 'lrt_sc' ? 'LRT/SC' : 'Subway'} Station (${resolveStreetTierFacilityName(
                st,
                tool.sx,
                tool.sy,
                'Station'
              )})`
        )
      ) {
        return;
      }
    }

    const legacySurfaceTiers = existing
      ? (existing.aboveGroundPlatforms || []).map((ag) => ag.tier)
      : [];
    const platTiers = Array.from(new Set(tool.draftPlatforms.map((p) => p.tier)));
    const nextTiers = Array.from(new Set([...legacySurfaceTiers, ...platTiers])).sort(
      (a, b) => b - a
    );
    const savedPlatIds = new Set((existing?.platforms || []).map((p) => p.id));
    const stampedPlatforms = tool.draftPlatforms.map((p) => {
      if (savedPlatIds.has(p.id)) return p;
      if (draftProj) {
        return {
          ...p,
          isBlueprint: false,
          constructionState: 'draft' as const,
          projectId: existingIsDraft ? existing?.projectId || draftProj.id : draftProj.id,
          phaseIdx: existingIsDraft ? existing?.phaseIdx ?? activeDraftPhaseIdx : activeDraftPhaseIdx,
        };
      }
      return {
        ...p,
        isBlueprint: false,
        constructionState: 'complete' as const,
      };
    });

    const savedRetailIds = new Set((existing?.retailSpaces || []).map((r) => r.id));
    const stampedRetail: RetailSpace[] = draftRetail.map((r) => {
      if (savedRetailIds.has(r.id)) return r;
      if (draftProj) {
        return {
          ...r,
          isBlueprint: false,
          constructionState: 'draft' as const,
          projectId: existingIsDraft ? existing?.projectId || draftProj.id : draftProj.id,
          phaseIdx: existingIsDraft ? existing?.phaseIdx ?? activeDraftPhaseIdx : activeDraftPhaseIdx,
        };
      }
      return {
        ...r,
        isBlueprint: false,
        constructionState: 'complete' as const,
      };
    });

    const savedWcIds = new Set((existing?.washrooms || []).map((w) => w.id));
    const stampedWashrooms: StationWashroom[] = draftWashrooms.map((w) => {
      if (savedWcIds.has(w.id)) return w;
      if (draftProj) {
        return {
          ...w,
          isBlueprint: false,
          constructionState: 'draft' as const,
          projectId: existingIsDraft ? existing?.projectId || draftProj.id : draftProj.id,
          phaseIdx: existingIsDraft ? existing?.phaseIdx ?? activeDraftPhaseIdx : activeDraftPhaseIdx,
        };
      }
      return {
        ...w,
        isBlueprint: false,
        constructionState: 'complete' as const,
      };
    });

    const draftCorridors = tool.draftCorridors || [];
    const savedCorrIds = new Set((existing?.corridors || []).map((c) => c.id));
    const stampedCorridors: StationCorridor[] = draftCorridors.map((c) => {
      if (savedCorrIds.has(c.id)) return c;
      if (draftProj) {
        return {
          ...c,
          isBlueprint: false,
          constructionState: 'draft' as const,
          projectId: existingIsDraft ? existing?.projectId || draftProj.id : draftProj.id,
          phaseIdx: existingIsDraft ? existing?.phaseIdx ?? activeDraftPhaseIdx : activeDraftPhaseIdx,
        };
      }
      return {
        ...c,
        isBlueprint: false,
        constructionState: 'complete' as const,
      };
    });

    const trimmedName = tool.stationName?.trim();
    if (existing) {
      if (trimmedName) {
        existing.name = trimmedName;
        if (tool.nameIsAuto !== undefined) existing.nameIsAuto = tool.nameIsAuto;
      }
      existing.tiers = nextTiers;
      existing.platforms = stampedPlatforms;
      existing.shaftTiers = [...tool.draftShafts];
      existing.corridors = stampedCorridors;
      existing.retailSpaces = stampedRetail;
      existing.washrooms = stampedWashrooms;
      showToast(
        `${draftProj ? 'Drafted update to' : 'Updated'} ${existing.name} (${stampedPlatforms.length} platform${
          stampedPlatforms.length === 1 ? '' : 's'
        }).`
      );
    } else {
      const name = trimmedName || resolveStreetTierFacilityName(st, tool.sx, tool.sy, 'Station');
      const newStn: Station = {
        id: `stn_ug_${Date.now()}_${tool.sx}_${tool.sy}`,
        x: tool.sx,
        y: tool.sy,
        name,
        nameIsAuto: tool.nameIsAuto ?? !trimmedName,
        tiers: nextTiers,
        platforms: stampedPlatforms,
        shaftTiers: [...tool.draftShafts],
        corridors: stampedCorridors,
        retailSpaces: stampedRetail,
        washrooms: stampedWashrooms,
        isBlueprint: false,
        constructionState: (draftProj ? 'draft' : 'complete') as 'draft' | 'complete',
        projectId: draftProj?.id,
        phaseIdx: draftProj ? activeDraftPhaseIdx : undefined,
      };
      st.stations.push(newStn);
      if (!draftProj) {
        archiveCompletedStation(st, newStn, deltaCost);
      }
      const costStr = st.gameMode === 'sandbox' ? '' : ` ($${deltaCost.toFixed(2)}M)`;
      showToast(`${name} ${draftProj ? 'drafted in project' : 'constructed'}${costStr}.`);
    }

    if (!draftProj) recomputeAccessibilityAndDemand(st);
    setActiveTool(null);
    syncHud();
  }, [activeDraftPhaseIdx, activeToolRef, chargeCapital, gameStateRef, setActiveTool, showToast, syncHud]);

  const handleCommitCutawayStation = useCallback(
    (payload: CutawayCommitPayload) => {
      const st = gameStateRef.current;
      const tool = activeToolRef.current;
      if (!st || !tool || tool.kind !== 'edit_station_box') return;

      const existing = tool.stationId
        ? st.stations.find((s) => s.id === tool.stationId) || null
        : null;
      const draftProj = st.activeDraftProjectId
        ? (st.projects || []).find(
            (p) => p.id === st.activeDraftProjectId && p.status === 'drafting'
          ) || null
        : null;
      const existingIsDraft = Boolean(
        existing && (existing.constructionState === 'draft' || existing.isBlueprint)
      );

      const legacySurfaceTiers = existing
        ? (existing.aboveGroundPlatforms || []).map((ag) => ag.tier)
        : [];
      const platTiers = Array.from(new Set(payload.draftPlatforms.map((p) => p.tier)));
      const nextTiers = Array.from(new Set([...legacySurfaceTiers, ...platTiers])).sort(
        (a, b) => b - a
      );

      const stampItem = <T extends { id: string }>(item: T, savedIds: Set<string>) => {
        if (savedIds.has(item.id)) return item;
        if (draftProj) {
          return {
            ...item,
            isBlueprint: false,
            constructionState: 'draft' as const,
            projectId: existingIsDraft ? existing?.projectId || draftProj.id : draftProj.id,
            phaseIdx: existingIsDraft ? existing?.phaseIdx ?? activeDraftPhaseIdx : activeDraftPhaseIdx,
          };
        }
        return {
          ...item,
          isBlueprint: false,
          constructionState: 'complete' as const,
        };
      };

      const savedPlatIds = new Set((existing?.platforms || []).map((p) => p.id));
      const savedCorrIds = new Set((existing?.corridors || []).map((c) => c.id));
      const savedRetailIds = new Set((existing?.retailSpaces || []).map((r) => r.id));
      const savedWcIds = new Set((existing?.washrooms || []).map((w) => w.id));

      const stampedPlatforms = payload.draftPlatforms.map((p) => stampItem(p, savedPlatIds));
      const stampedCorridors = payload.draftCorridors.map((c) => stampItem(c, savedCorrIds));
      const stampedRetail = payload.draftRetail.map((r) => stampItem(r, savedRetailIds));
      const stampedWashrooms = payload.draftWashrooms.map((w) => stampItem(w, savedWcIds));
      const cleanName =
        payload.stationName.trim() ||
        resolveStreetTierFacilityName(st, tool.sx, tool.sy, 'Station');

      if (existing) {
        existing.name = cleanName;
        existing.nameIsAuto = payload.nameIsAuto;
        existing.tiers = nextTiers;
        existing.platforms = stampedPlatforms;
        existing.shaftTiers = [...payload.draftShafts];
        existing.corridors = stampedCorridors;
        existing.retailSpaces = stampedRetail;
        existing.washrooms = stampedWashrooms;
      } else {
        const newStn: Station = {
          id: `stn_ug_${Date.now()}_${tool.sx}_${tool.sy}`,
          x: tool.sx,
          y: tool.sy,
          name: cleanName,
          nameIsAuto: payload.nameIsAuto,
          tiers: nextTiers,
          platforms: stampedPlatforms,
          shaftTiers: [...payload.draftShafts],
          corridors: stampedCorridors,
          retailSpaces: stampedRetail,
          washrooms: stampedWashrooms,
          isBlueprint: false,
          constructionState: draftProj ? 'draft' : 'complete',
          projectId: draftProj?.id,
          phaseIdx: draftProj ? activeDraftPhaseIdx : undefined,
        };
        st.stations.push(newStn);
        if (!draftProj) archiveCompletedStation(st, newStn, 0);
      }

      if (!draftProj) recomputeAccessibilityAndDemand(st);
      if (payload.closeAfterSave) {
        setActiveTool(null);
      }
      syncHud();
      const instant = Boolean(st.settings?.sandboxInstantBuild) || !draftProj;
      if (payload.newCount > 0 || payload.closeAfterSave) {
        const verb = instant ? 'complete' : 'queued';
        showToast(
          `${cleanName} Station Expansion ${verb} (${payload.costLabel} · ${payload.newCount} item${
            payload.newCount === 1 ? '' : 's'
          })`
        );
      }
    },
    [activeDraftPhaseIdx, activeToolRef, gameStateRef, setActiveTool, showToast, syncHud]
  );

  const handleBuyStationWashroom = useCallback(
    (stationId: string, tier: number) => {
      const st = gameStateRef.current;
      if (!st) return;
      const stn = st.stations.find((s) => s.id === stationId);
      if (!stn) return;
      if ((stn.washrooms || []).some((w) => w.tier === tier)) {
        showToast(`Tier ${tier} already has a public washroom.`);
        return;
      }
      const cost = INFRA_SPECS.public_washroom.cost ?? 0.45;
      if (!chargeCapital(st, cost, 'infra', `Public Washroom (${stn.name} L${tier})`)) return;
      if (!stn.washrooms) stn.washrooms = [];
      const platOnTier = (stn.platforms || []).find((p) => p.tier === tier);
      const pt = platOnTier?.tiles[1] || { x: stn.x, y: stn.y };
      stn.washrooms.push({
        id: `wc_${Date.now()}_${tier}`,
        tier,
        x: pt.x,
        y: pt.y,
        isBlueprint: false,
        constructionState: 'complete',
      });
      setStationPopover((prev) =>
        prev && prev.station.id === stationId
          ? {
              ...prev,
              station: { ...stn },
              crowding: computeStationCrowding(st, stn),
              retailSlots: computeStationRetailSlotSpecs(
                stn.x,
                stn.y,
                stn.tiers,
                stn.platforms || []
              ),
            }
          : prev
      );
      syncHud();
      showToast(`Added public washroom (WC) at ${stn.name} (Tier ${tier}).`);
    },
    [chargeCapital, gameStateRef, setStationPopover, showToast, syncHud]
  );

  const handleBuyStationRetail = useCallback(
    (stationId: string, slot: StationRetailSlotSpec) => {
      const st = gameStateRef.current;
      if (!st) return;
      const stn = st.stations.find((s) => s.id === stationId);
      if (!stn) return;
      if (!stn.retailSpaces) stn.retailSpaces = [];
      if (stn.retailSpaces.length >= 9) {
        showToast('Station already at maximum 9 commercial retail bays.');
        return;
      }
      if (stn.retailSpaces.some((r) => r.slotKey === slot.slotKey)) return;
      const cost = INFRA_SPECS.retail_bay.cost ?? 1.25;
      if (!chargeCapital(st, cost, 'infra', `Commercial Retail Bay (${stn.name})`)) return;
      stn.retailSpaces.push({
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
        constructionState: 'complete',
      });
      setStationPopover((prev) =>
        prev && prev.station.id === stationId
          ? {
              ...prev,
              station: { ...stn },
              crowding: computeStationCrowding(st, stn),
              retailSlots: computeStationRetailSlotSpecs(
                stn.x,
                stn.y,
                stn.tiers,
                stn.platforms || []
              ),
            }
          : prev
      );
      syncHud();
      showToast(`Built retail bay at ${stn.name} (${slot.label}).`);
    },
    [chargeCapital, gameStateRef, setStationPopover, showToast, syncHud]
  );

  const handleOpenStationBoxEditor = useCallback(
    (stn: Station) => {
      const st = gameStateRef.current;
      if (!st) return;
      setStationPopover(null);
      setActiveDrawer(null);
      setDragBuildEnabled(false);
      const initPlatforms: StationPlatform[] = [...(stn.platforms || [])];
      const initShafts: (-1 | -2)[] = [...(stn.shaftTiers || [])];
      const initRetail: RetailSpace[] = [...(stn.retailSpaces || [])];
      const initWashrooms: StationWashroom[] = [...(stn.washrooms || [])];
      const initTier =
        initPlatforms.some((p) => p.tier === -1)
          ? (-1 as const)
          : initPlatforms.length > 0
          ? initPlatforms[0].tier
          : (-1 as const);
      const sug = findSuggestedPlatformPlacement(
        st,
        stn.id,
        stn.x,
        stn.y,
        initPlatforms,
        initShafts,
        initTier
      );
      const anchors = getValidAnchorsForTier(stn.x, stn.y, initPlatforms, initShafts, initTier);
      setActiveTool({
        kind: 'edit_station_box',
        stationId: stn.id,
        stationName: stn.name,
        nameIsAuto: stn.nameIsAuto,
        railSystem: stn.tiers.some((t) => t <= -2) ? 'subway' : 'lrt_sc',
        selectedPlatId: null,
        sx: stn.x,
        sy: stn.y,
        activeTier: initTier,
        anchorX: sug?.anchorX ?? anchors[0]?.x ?? stn.x,
        anchorY: sug?.anchorY ?? anchors[0]?.y ?? stn.y,
        orientation: sug?.orientation ?? 'H',
        slide: sug?.slide ?? 0,
        draftPlatforms: initPlatforms,
        draftShafts: initShafts,
        draftCorridors: [...(stn.corridors || [])],
        draftRetail: initRetail,
        draftWashrooms: initWashrooms,
        addedCost: 0,
      });
    },
    [gameStateRef, setActiveDrawer, setActiveTool, setDragBuildEnabled, setStationPopover]
  );

  const handleOpenProjectStationIn3D = useCallback(
    (stationId?: string) => {
      const st = gameStateRef.current;
      if (!st || !st.activeDraftProjectId) return;
      const draftStations = st.stations.filter(
        (s) =>
          s.projectId === st.activeDraftProjectId &&
          (s.constructionState === 'draft' || s.isBlueprint) &&
          !s.isUnion
      );
      if (draftStations.length === 0) {
        showToast('Place a station pin in this project first.');
        return;
      }
      const target = stationId
        ? draftStations.find((s) => s.id === stationId) || draftStations[0]
        : draftStations[0];
      handleOpenStationBoxEditor(target);
    },
    [gameStateRef, handleOpenStationBoxEditor, showToast]
  );

  const handleRemoveDraftProjectStation = useCallback(
    (stationId: string) => {
      const st = gameStateRef.current;
      if (!st) return;
      const idx = st.stations.findIndex(
        (s) => s.id === stationId && (s.constructionState === 'draft' || s.isBlueprint)
      );
      if (idx < 0) return;
      const removed = st.stations[idx];
      st.stations.splice(idx, 1);
      if (activeToolRef.current?.kind === 'edit_station_box' && activeToolRef.current.stationId === stationId) {
        setActiveTool(null);
      }
      syncHud();
      showToast(`Removed draft station ${removed.name || 'Station'}.`);
    },
    [activeToolRef, gameStateRef, setActiveTool, showToast, syncHud]
  );

  const refreshStationPopover = useCallback(
    (st: GameState, stn: Station) => {
      setStationPopover((prev) =>
        prev && prev.station.id === stn.id
          ? {
              ...prev,
              station: { ...stn },
              crowding: computeStationCrowding(st, stn),
              retailSlots: computeStationRetailSlotSpecs(
                stn.x,
                stn.y,
                stn.tiers,
                stn.platforms || []
              ),
            }
          : prev
      );
    },
    [setStationPopover]
  );

  const handleBuyStationBikeRacks = useCallback(
    (stationId: string) => {
      const st = gameStateRef.current;
      if (!st) return;
      const stn = st.stations.find((s) => s.id === stationId);
      if (!stn || stn.hasBikeRacks) return;
      const cost = INFRA_SPECS.bike_racks.cost ?? 0.08;
      if (!chargeCapital(st, cost, 'infra', `Entrance Bike Racks (${stn.name})`)) return;
      stn.hasBikeRacks = true;
      recomputeAccessibilityAndDemand(st);
      refreshStationPopover(st, stn);
      syncHud();
      showToast(`Installed Bike Racks at ${stn.name} (+1 tile catchment).`);
    },
    [chargeCapital, gameStateRef, refreshStationPopover, showToast, syncHud]
  );

  const handleStartBuildBikeHub = useCallback(
    (stationId: string) => {
      const st = gameStateRef.current;
      if (!st) return;
      const stn = st.stations.find((s) => s.id === stationId);
      if (!stn) return;
      setStationPopover(null);
      setActiveDrawer(null);
      setDragBuildEnabled(false);
      setActiveTool({ kind: 'build_bike_hub', stationId: stn.id });
      showToast(`Tap an empty land parcel directly N/S/E/W of ${stn.name} for the 1×1 Bike Locker Hub.`);
    },
    [gameStateRef, setActiveDrawer, setActiveTool, setDragBuildEnabled, setStationPopover, showToast]
  );

  const handleToggleStationBusker = useCallback(
    (stationId: string) => {
      const st = gameStateRef.current;
      if (!st) return;
      const stn = st.stations.find((s) => s.id === stationId);
      if (!stn) return;
      if (!stn.buskerUnlocked) {
        showToast(
          `Licensed Busking Zone unlocks after 30 days ≥ 1,500 pax/day (${stn.buskerEligibleDays || 0}/30d).`
        );
        return;
      }
      stn.buskerEnabled = !stn.buskerEnabled;
      refreshStationPopover(st, stn);
      syncHud();
      showToast(
        stn.buskerEnabled
          ? `Licensed Busking Zone opened at ${stn.name} (permit $${st.buskerPermitFee ?? 75}/mo).`
          : `Licensed Busking Zone paused at ${stn.name}.`
      );
    },
    [gameStateRef, refreshStationPopover, showToast, syncHud]
  );

  const handleToggleAboveGroundPlatformLayout = useCallback(
    (stationId: string, platId: string) => {
      const st = gameStateRef.current;
      if (!st) return;
      const stn = st.stations.find((s) => s.id === stationId);
      if (!stn) return;
      const boxPlat = (stn.platforms || []).find((p) => p.id === platId && p.tier >= 0);
      if (boxPlat) {
        boxPlat.layout = boxPlat.layout === 'side' ? 'island' : 'side';
        refreshStationPopover(st, stn);
        syncHud();
        showToast(
          `${stn.name} Tier ${boxPlat.tier > 0 ? '+1' : '0'} switched to ${
            boxPlat.layout === 'island' ? 'Centre Island' : 'Side Platforms'
          }.`
        );
        return;
      }
      if (!stn.aboveGroundPlatforms) return;
      const ag = stn.aboveGroundPlatforms.find((p) => p.id === platId);
      if (!ag) return;
      ag.layout = ag.layout === 'side' ? 'island' : 'side';
      refreshStationPopover(st, stn);
      syncHud();
      showToast(
        `${stn.name} Tier ${ag.tier > 0 ? '+1' : '0'} switched to ${
          ag.layout === 'island' ? 'Centre Island' : 'Side Platforms'
        }.`
      );
    },
    [gameStateRef, refreshStationPopover, showToast, syncHud]
  );

  const handleStartSuggestRowStops = useCallback(
    (mode: 'streetcar' | 'lrt', tier: 0 | 1, minM = 340, maxM = 620) => {
      const st = gameStateRef.current;
      if (!st) return;
      const candidates = computeRecommendedRowStops(st, mode, tier, minM, maxM);
      setActiveDrawer(null);
      setDragBuildEnabled(false);
      setActiveTool({
        kind: 'suggest_row_stops',
        tier,
        mode,
        spacingMinM: minM,
        spacingMaxM: maxM,
        candidates,
      });
      showToast(
        candidates.length > 0
          ? `Found ${candidates.length} recommended ROW stop(s) — tap markers to swap Island/Side or add custom stops.`
          : `No unserved ${tier === 1 ? 'Elevated (+1)' : 'Dedicated ROW'} stretches found — tap any ROW track tile manually.`
      );
    },
    [gameStateRef, setActiveDrawer, setActiveTool, setDragBuildEnabled, showToast]
  );

  const handleRecomputeSuggestRowStops = useCallback(
    (minM: number, maxM: number) => {
      const st = gameStateRef.current;
      const tool = activeToolRef.current;
      if (!st || !tool || tool.kind !== 'suggest_row_stops') return;
      const nextMin = Math.max(170, Math.min(1200, minM));
      const nextMax = Math.max(nextMin + 85, Math.min(2000, maxM));
      const candidates = computeRecommendedRowStops(st, tool.mode, tool.tier, nextMin, nextMax);
      setActiveTool({
        ...tool,
        spacingMinM: nextMin,
        spacingMaxM: nextMax,
        candidates,
        selectedCandidateId: null,
      });
      showToast(`Recomputed ${candidates.length} ROW stop suggestion(s).`);
    },
    [activeToolRef, gameStateRef, setActiveTool, showToast]
  );

  const handleConfirmSuggestRowStops = useCallback(() => {
    const st = gameStateRef.current;
    const tool = activeToolRef.current;
    if (!st || !tool || tool.kind !== 'suggest_row_stops') return;
    if (tool.candidates.length === 0) {
      setActiveTool(null);
      return;
    }

    const draftProj = st.activeDraftProjectId
      ? (st.projects || []).find(
          (p) => p.id === st.activeDraftProjectId && p.status === 'drafting'
        ) || null
      : null;

    const toPlace = tool.candidates.filter(
      (c) => !st.safetyIslands.some((isl) => isl.x === c.x && isl.y === c.y && (isl.tier ?? 0) === c.tier)
    );
    if (toPlace.length === 0) {
      setActiveTool(null);
      return;
    }
    const unitCost = INFRA_SPECS.streetcar_island.cost || 0.35;
    const totalCost = +(toPlace.length * unitCost).toFixed(2);
    if (
      !draftProj &&
      !chargeCapital(
        st,
        totalCost,
        'infra',
        `ROW Stops (${toPlace.length}× Tier ${tool.tier > 0 ? '+1' : '0'})`
      )
    ) {
      return;
    }
    for (const c of toPlace) {
      st.safetyIslands.push({
        x: c.x,
        y: c.y,
        tier: c.tier,
        islandType: c.layout === 'island' ? 'centre_island' : 'side_pills',
        name: resolveStreetTierFacilityName(st, c.x, c.y, ''),
        isBlueprint: false,
        projectId: draftProj?.id,
        phaseIdx: draftProj ? activeDraftPhaseIdx : undefined,
        constructionState: draftProj ? 'draft' : 'complete',
      });
    }
    if (!draftProj) recomputeAccessibilityAndDemand(st);
    setActiveTool(null);
    syncHud();
    showToast(
      `${draftProj ? 'Drafted' : 'Placed'} ${toPlace.length} ROW stop platform${
        toPlace.length === 1 ? '' : 's'
      } ($${totalCost.toFixed(2)}M).`
    );
  }, [activeDraftPhaseIdx, activeToolRef, chargeCapital, gameStateRef, setActiveTool, showToast, syncHud]);

  const handleRenameStation = useCallback(
    (stationId: string, name: string) => {
      const st = gameStateRef.current;
      const cleanName = name.trim();
      if (!st || !cleanName) return;
      const stn = st.stations.find((s) => s.id === stationId);
      if (!stn) return;
      const oldName = stn.name;
      stn.name = cleanName;
      for (const rt of st.routes || []) {
        for (const stp of rt.stops || []) {
          const onStationTile =
            getStationsCoveringTile(st, stp.x, stp.y, undefined, false).some(
              (covered) => covered.id === stationId
            ) ||
            (Math.abs(stp.x - stn.x) + Math.abs(stp.y - stn.y) <= 1 && stp.name === oldName);
          if (onStationTile) {
            stp.name = cleanName;
          }
        }
      }
      refreshStationPopover(st, stn);
      syncHud();
      showToast(`Renamed station to "${cleanName}".`);
    },
    [gameStateRef, refreshStationPopover, showToast, syncHud]
  );

  const handleRenameStopCluster = useCallback(
    (cluster: CurbStopCluster, name: string) => {
      const st = gameStateRef.current;
      const cleanName = name.trim();
      if (!st || !cleanName) return;

      for (const ent of cluster.entries) {
        const rt = (st.routes || []).find((r) => r.id === ent.route.id);
        const stp = rt?.stops.find((s) => s.id === ent.stop.id);
        if (stp) {
          stp.name = cleanName;
          const stpTier = stp.tier ?? 0;
          const lp = findLoopForTile(st, stp.x, stp.y, stpTier);
          if (lp) lp.name = cleanName;
          const isl =
            stpTier === 0 || stpTier === 1
              ? findSafetyIslandForTile(st, stp.x, stp.y, stpTier)
              : null;
          if (isl) isl.name = cleanName;
        }
      }
      setStopPopover((prev) =>
        prev && prev.cluster.id === cluster.id ? { ...prev, stopName: cleanName } : prev
      );
      syncHud();
      showToast(`Renamed stop to "${cleanName}".`);
    },
    [gameStateRef, setStopPopover, showToast, syncHud]
  );

  const handleRenameLoopOrIsland = useCallback(
    (target: LoopOrIslandOverlayData, name: string) => {
      const st = gameStateRef.current;
      const cleanName = name.trim();
      if (!st || !cleanName) return;

      if (target.kind === 'loop') {
        const lp = (st.loops || []).find(
          (l) => l.x === target.x && l.y === target.y && (l.tier ?? 0) === target.tier
        );
        if (!lp) return;
        lp.name = cleanName;
        const lpTiles = lp.tiles && lp.tiles.length > 0 ? lp.tiles : [{ x: lp.x, y: lp.y }];
        for (const rt of st.routes || []) {
          for (const stp of rt.stops || []) {
            if (
              (stp.tier ?? 0) === target.tier &&
              lpTiles.some((lt) => Math.abs(lt.x - stp.x) + Math.abs(lt.y - stp.y) <= 1) &&
              getStationsCoveringTile(st, stp.x, stp.y, undefined, false).length === 0
            ) {
              stp.name = cleanName;
            }
          }
        }
      } else {
        const isl = (st.safetyIslands || []).find(
          (i) => i.x === target.x && i.y === target.y && (i.tier ?? 0) === target.tier
        );
        if (!isl) return;
        isl.name = cleanName;
        for (const rt of st.routes || []) {
          if (rt.mode === 'bus') continue;
          for (const stp of rt.stops || []) {
            if (
              (stp.tier ?? 0) === target.tier &&
              Math.abs(stp.x - isl.x) + Math.abs(stp.y - isl.y) <= 1 &&
              getStationsCoveringTile(st, stp.x, stp.y, undefined, false).length === 0
            ) {
              stp.name = cleanName;
            }
          }
        }
      }

      setLoopOrIslandPopover((prev) =>
        prev && prev.key === target.key ? { ...prev, name: cleanName } : prev
      );
      syncHud();
      showToast(
        `Renamed ${target.kind === 'loop' ? 'turnaround loop' : 'ROW stop'} to "${cleanName}".`
      );
    },
    [gameStateRef, setLoopOrIslandPopover, showToast, syncHud]
  );

  return {
    handleConfirmStationBox,
    handleCommitCutawayStation,
    handleBuyStationWashroom,
    handleBuyStationRetail,
    handleOpenStationBoxEditor,
    handleOpenProjectStationIn3D,
    handleRemoveDraftProjectStation,
    handleBuyStationBikeRacks,
    handleStartBuildBikeHub,
    handleToggleStationBusker,
    handleToggleAboveGroundPlatformLayout,
    handleStartSuggestRowStops,
    handleRecomputeSuggestRowStops,
    handleConfirmSuggestRowStops,
    handleRenameStation,
    handleRenameStopCluster,
    handleRenameLoopOrIsland,
  };
}
