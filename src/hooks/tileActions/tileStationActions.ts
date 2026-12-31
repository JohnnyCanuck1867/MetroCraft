import {
  INFRA_SPECS,
  StationPlatform,
  TileCoord,
  UndergroundTier,
  isConcessionRoadTier,
  isDividedTwoTileRoadTier,
} from '../../types/game';
import { idxOf, inBounds } from '../../engine/cityGenerator';
import { checkAirportClearway } from '../../engine/city/airportGen';
import {
  isNearAtGradeRegionalCrossing,
  isOnRegionalRailCrossingTile,
} from '../../engine/city/roadAndCrossingHelpers';
import { resolveStreetTierFacilityName } from '../../engine/pathfinding';
import { recomputeAccessibilityAndDemand } from '../../engine/simulation';
import {
  buildPlatformTiles,
  computeStationBoxDeltaCost,
  findSuggestedPlatformPlacement,
  getStationsCoveringTile,
  getValidAnchorsForTier,
  validatePlatformPlacement,
  validatePlatformTilesInPlace,
} from '../../engine/stations';
import { getBusTerminalAtTile } from '../../engine/terminals';
import { TileToolContext } from './tileActionTypes';

export function handleStationAndStopTool(ctx: TileToolContext): boolean {
  const {
    st,
    tool,
    tx,
    ty,
    ti,
    isSweep,
    isDraft,
    draftFields,
    activeElevationView,
    lastTrackTapRef,
    setActiveTool,
    chargeCapital,
    showToast,
    syncHud,
  } = ctx;

  // Tap inside active 3D Jenga station box editor to select an overlap anchor tile on canvas
  if (tool.kind === 'edit_station_box') {
    const selPlat = tool.selectedPlatId
      ? tool.draftPlatforms.find(
          (p) => p.id === tool.selectedPlatId && p.tier === tool.activeTier
        )
      : undefined;
    const otherDrafts = selPlat
      ? tool.draftPlatforms.filter((p) => p.id !== selPlat.id)
      : tool.draftPlatforms;
    const anchors = getValidAnchorsForTier(
      tool.sx,
      tool.sy,
      otherDrafts,
      tool.draftShafts,
      tool.activeTier
    );
    const hitAnchor = anchors.find((a) => a.x === tx && a.y === ty);
    if (hitAnchor) {
      if (selPlat) {
        const slideOrder: (-1 | 0 | 1)[] =
          selPlat.slide === 1 ? [1, 0, -1] : selPlat.slide === -1 ? [-1, 0, 1] : [0, 1, -1];
        let moved = false;
        for (const sl of slideOrder) {
          const candTiles = buildPlatformTiles(
            hitAnchor.x,
            hitAnchor.y,
            selPlat.orientation,
            sl
          );
          const check = validatePlatformTilesInPlace(
            st,
            tool.stationId,
            tool.sx,
            tool.sy,
            tool.draftPlatforms,
            tool.draftShafts,
            tool.activeTier,
            candTiles,
            selPlat.orientation,
            selPlat.id
          );
          if (check.valid) {
            const nextPlatforms = tool.draftPlatforms.map((p) =>
              p.id === selPlat.id
                ? {
                    ...p,
                    anchorX: check.anchorX ?? hitAnchor.x,
                    anchorY: check.anchorY ?? hitAnchor.y,
                    slide: check.slide ?? sl,
                    tiles: candTiles,
                  }
                : p
            );
            setActiveTool({
              ...tool,
              draftPlatforms: nextPlatforms,
              anchorX: check.anchorX ?? hitAnchor.x,
              anchorY: check.anchorY ?? hitAnchor.y,
              slide: check.slide ?? sl,
            });
            showToast(`Platform anchored to (${hitAnchor.x}, ${hitAnchor.y})`);
            moved = true;
            break;
          }
        }
        if (!moved) {
          showToast('Buffer conflict or deeper-tier disconnect at that anchor.');
        }
      } else {
        setActiveTool({ ...tool, anchorX: hitAnchor.x, anchorY: hitAnchor.y });
        showToast(`Anchor moved to (${hitAnchor.x}, ${hitAnchor.y})`);
      }
    }
    return true;
  }

  // Interactive Surface (0) & Elevated (+1) ROW Stop Recommender
  if (tool.kind === 'suggest_row_stops') {
    const existingCand = tool.candidates.find((c) => c.x === tx && c.y === ty);
    if (existingCand) {
      const now = performance.now();
      const tapKey = `rec_${tx}_${ty}`;
      if (
        lastTrackTapRef.current.key === tapKey &&
        now - lastTrackTapRef.current.time < 380
      ) {
        lastTrackTapRef.current = { time: 0, key: '' };
        setActiveTool({
          ...tool,
          candidates: tool.candidates.filter((c) => c.id !== existingCand.id),
          selectedCandidateId: null,
        });
        showToast('Removed stop suggestion from draft.');
        return true;
      }
      lastTrackTapRef.current = { time: now, key: tapKey };
      const nextLayout =
        existingCand.layout === 'island' ? 'side' : 'island';
      setActiveTool({
        ...tool,
        candidates: tool.candidates.map((c) =>
          c.id === existingCand.id ? { ...c, layout: nextLayout } : c
        ),
        selectedCandidateId: existingCand.id,
      });
      showToast(
        `Switched stop to ${nextLayout === 'island' ? 'Centre Island' : 'Side Curb Platforms'} (double-tap to remove).`
      );
      return true;
    }

    const validTrackHere = st.tracks.some(
      (tr) =>
        tr.tier === tool.tier &&
        tr.x === tx &&
        tr.y === ty &&
        (tr.mode === 'streetcar' || tr.mode === 'lrt') &&
        tr.id !== 'track_sc_mixed'
    );
    if (!validTrackHere) {
      showToast(
        tool.tier === 1
          ? 'Tap a highlighted candidate stop or any Elevated (+1) Light Rail guideway tile to add a stop.'
          : 'Tap a highlighted candidate stop or any Dedicated ROW surface track tile to add a stop.'
      );
      return true;
    }
    const alreadyBuilt = st.safetyIslands.some(
      (isl) => isl.x === tx && isl.y === ty && (isl.tier ?? 0) === tool.tier
    );
    if (alreadyBuilt) {
      showToast('A ROW stop platform already exists on this tile.');
      return true;
    }
    const newCand = {
      id: `rec_${tx}_${ty}_${tool.tier}_${Date.now()}`,
      x: tx,
      y: ty,
      tier: tool.tier,
      layout: 'island' as const,
      score: Math.round(st.demandArr[ti] || 0),
      reason: 'Custom pin',
    };
    setActiveTool({
      ...tool,
      candidates: [...tool.candidates, newCand],
      selectedCandidateId: newCand.id,
    });
    showToast('Added custom ROW stop candidate (tap to toggle Island/Side).');
    return true;
  }

  // Off-Road, Elevated (+1), & Median Safety Island / ROW Stop Infrastructure Enforcement
  if (tool.kind === 'build_island') {
    const islandType = tool.islandType || 'side_pills';
    const islTier: 0 | 1 =
      tool.tier ?? (activeElevationView === '1' ? 1 : 0);

    if (islTier === 1) {
      const hasElevTrack = st.tracks.some(
        (tr) =>
          tr.tier === 1 &&
          tr.x === tx &&
          tr.y === ty &&
          (tr.mode === 'streetcar' || tr.mode === 'lrt')
      );
      if (!hasElevTrack) {
        showToast('Elevated (+1) ROW stops must sit on an Elevated (+1) Streetcar/LRT track tile.');
        return true;
      }
    } else {
      if (isOnRegionalRailCrossingTile(st, tx, ty)) {
        showToast('Safety islands cannot be placed directly on a Regional Rail crossing.');
        return true;
      }
      if (isNearAtGradeRegionalCrossing(st, tx, ty, 1)) {
        showToast('Keep at least a 1-tile clearance from at-grade RR level crossings.');
        return true;
      }
      const rTier = st.roadTierArr[ti];
      const validRoadArterial = isDividedTwoTileRoadTier(rTier) && !isConcessionRoadTier(rTier);
      const hasRowTrackHere = st.tracks.some(
        (tr) =>
          tr.tier === 0 &&
          tr.x === tx &&
          tr.y === ty &&
          (tr.id === 'track_sc_row' || tr.id === 'track_lrt_grade_row')
      );
      if (islandType === 'centre_island') {
        if (st.zoneArr[ti] === 0 || (!validRoadArterial && !hasRowTrackHere)) {
          showToast(
            'Centre Island (LRT) stops must sit on a 4/6-lane urban arterial or Dedicated ROW track.'
          );
          return true;
        }
      } else if (st.zoneArr[ti] === 0 || (rTier > 0 && !validRoadArterial && !hasRowTrackHere)) {
        showToast('Safety islands must sit on a 4/6-lane urban arterial, Dedicated ROW, or adjacent land parcel.');
        return true;
      }
    }

    const existingIsl = st.safetyIslands.find(
      (i) => i.x === tx && i.y === ty && (i.tier ?? 0) === islTier
    );
    if (existingIsl) {
      if ((existingIsl.islandType || 'side_pills') !== islandType) {
        existingIsl.islandType = islandType;
        syncHud();
        showToast(
          `Switched stop island to ${islandType === 'centre_island' ? 'Centre Island' : 'Side Platforms'}.`
        );
      }
      return true;
    }
    const cost =
      islTier === 1
        ? INFRA_SPECS.streetcar_island.cost || 0.35
        : INFRA_SPECS.streetcar_island.cost || 0.35;
    if (
      !isDraft &&
      !chargeCapital(
        st,
        cost,
        'infra',
        islTier === 1
          ? `Elevated ROW Stop (${islandType === 'centre_island' ? 'Centre Island' : 'Side'})`
          : islandType === 'centre_island'
          ? 'Centre Island Stop (ROW)'
          : 'Streetcar Safety Island'
      )
    ) {
      return true;
    }
    const islandName = resolveStreetTierFacilityName(st, tx, ty, '');
    st.safetyIslands.push({
      x: tx,
      y: ty,
      tier: islTier,
      islandType,
      name: islandName,
      ...draftFields,
    });
    syncHud();
    return true;
  }

  if (tool.kind === 'build_loop') {
    const loopTier = tool.tier ?? (activeElevationView === '1' ? 1 : 0);
    const shape = loopTier === 1 ? '1x1' : tool.shape || '1x1';
    const ori = tool.orientation || 'H';
    const loopTiles: TileCoord[] =
      shape === '1x2'
        ? [
            { x: tx, y: ty },
            { x: ori === 'H' ? tx + 1 : tx, y: ori === 'V' ? ty + 1 : ty },
          ]
        : [{ x: tx, y: ty }];

    for (const lt of loopTiles) {
      if (!inBounds(lt.x, lt.y)) {
        showToast('Turnaround loop extends outside map bounds.');
        return true;
      }
      const lti = idxOf(lt.x, lt.y);
      if (st.zoneArr[lti] === 0 || st.roadTierArr[lti] > 0) {
        showToast('Turnaround loops must sit cleanly on non-road land parcels.');
        return true;
      }
      const loopCw = checkAirportClearway(st, lt.x, lt.y, { tier: loopTier, kind: 'facility' });
      if (loopCw.blocked) {
        showToast(loopCw.reason || 'Turnaround loop blocked by Airport Runway Clearway.');
        return true;
      }
      if (loopTier === 0) {
        const overlapsInfra =
          st.depots.some(
            (d) => lt.x >= d.x && lt.x < d.x + d.w && lt.y >= d.y && lt.y < d.y + d.h
          ) ||
          Boolean(getBusTerminalAtTile(st, lt.x, lt.y)) ||
          st.parkRides.some((p) => p.x === lt.x && p.y === lt.y) ||
          (st.kissRides || []).some((k) => k.x === lt.x && k.y === lt.y);
        if (overlapsInfra) {
          showToast(
            'Cannot place a surface Turnaround Loop over an existing depot, terminal, or P&R/K&R parcel.'
          );
          return true;
        }
      }
      const overlapsLoop = st.loops.some((l) => {
        if ((l.tier ?? 0) !== loopTier) return false;
        const existingTiles = l.tiles && l.tiles.length > 0 ? l.tiles : [{ x: l.x, y: l.y }];
        return existingTiles.some((et) => et.x === lt.x && et.y === lt.y);
      });
      if (overlapsLoop) return true;
    }

    const baseSurfCost = INFRA_SPECS.loop_turn.cost || 0.85;
    const cost =
      loopTier === 1 ? 1.45 : shape === '1x2' ? +(baseSurfCost * 1.4).toFixed(2) : baseSurfCost;
    if (
      !isDraft &&
      !chargeCapital(
        st,
        cost,
        'infra',
        loopTier === 1
          ? 'Elevated Turnaround Loop (+1)'
          : shape === '1x2'
          ? 'Compact Streetcar Loop (1×2)'
          : 'Surface Turnaround Loop (0)'
      )
    ) {
      return true;
    }
    const loopName = resolveStreetTierFacilityName(st, tx, ty, 'Loop');
    st.loops.push({
      x: tx,
      y: ty,
      tier: loopTier,
      shape,
      orientation: ori,
      tiles: loopTiles,
      name: loopName,
      ...draftFields,
    });
    syncHud();
    if (!isSweep) {
      showToast(
        `${loopName} (${
          loopTier === 1
            ? 'Elevated +1'
            : shape === '1x2'
            ? `Compact 1×2 ${ori}`
            : 'Surface 1×1'
        }) ${isDraft ? 'drafted' : 'placed'}.`
      );
    }
    return true;
  }

  if (tool.kind === 'build_station_shell') {
    if (st.zoneArr[ti] === 0 || st.roadTierArr[ti] > 0) {
      showToast('Station shells must sit on a dedicated non-road parcel.');
      return true;
    }
    if (st.stations.some((s) => s.x === tx && s.y === ty)) {
      showToast('A station already occupies this parcel.');
      return true;
    }
    const cost = INFRA_SPECS.station_hub.cost || 2.0;
    if (!isDraft && !chargeCapital(st, cost, 'infra', 'Station Entrance Shell')) return true;
    const name = resolveStreetTierFacilityName(st, tx, ty, 'Station');
    st.stations.push({
      id: `stn_${Date.now()}_${tx}_${ty}`,
      x: tx,
      y: ty,
      name,
      nameIsAuto: true,
      tiers: [],
      aboveGroundPlatforms: [],
      platforms: [],
      shaftTiers: [],
      corridors: [],
      retailSpaces: [],
      washrooms: [],
      ...draftFields,
    });
    if (!isDraft) recomputeAccessibilityAndDemand(st);
    syncHud();
    showToast(`Built ${name} Shell (attach platforms from Rail tabs or tap to upgrade).`);
    return true;
  }

  if (tool.kind === 'build_station') {
    if (st.zoneArr[ti] === 0 || st.roadTierArr[ti] > 0) {
      showToast('Station entrance shell must sit on a dedicated non-road parcel.');
      return true;
    }
    const railSys = tool.railSystem === 'subway' ? 'subway' : 'light_rail';
    const layout = tool.platformLayout || 'island';
    const platTier: 0 | 1 = tool.tier === 1 ? 1 : 0;
    const existing = st.stations.find((s) => s.x === tx && s.y === ty);
    const platCost = platTier === 1 ? 1.8 : 1.1;
    const newHubCost =
      (INFRA_SPECS.station_hub.cost || 2.0) + (platTier === 1 ? 1.8 : 1.1);

    if (existing) {
      if (!existing.platforms) existing.platforms = [];
      const existingBoxOnTier = existing.platforms.find(
        (p) => p.tier === platTier && (p.railSystem || 'subway') === railSys
      );
      if (existingBoxOnTier) {
        if ((existingBoxOnTier.layout || 'island') !== layout) {
          existingBoxOnTier.layout = layout;
          syncHud();
          showToast(
            `Switched ${existing.name} Tier ${platTier > 0 ? '+1' : '0'} 3×1 platform to ${
              layout === 'island' ? 'Centre Island' : 'Outer Side Platforms'
            }.`
          );
          return true;
        }
        showToast(
          `${existing.name} already has a ${railSys === 'subway' ? 'Subway' : 'LRT/SC'} 3×1 platform at Tier ${
            platTier > 0 ? '+1' : '0'
          } (tap station to move/rotate).`
        );
        return true;
      }

      // Check legacy aboveGroundPlatforms compatibility
      const sameLegacy = (existing.aboveGroundPlatforms || []).find(
        (ag) => ag.tier === platTier && ag.railSystem === railSys
      );
      if (sameLegacy) {
        if ((sameLegacy.layout || 'island') !== layout) {
          sameLegacy.layout = layout;
          syncHud();
          showToast(
            `Switched ${existing.name} Tier ${platTier > 0 ? '+1' : '0'} platform to ${
              layout === 'island' ? 'Centre Island' : 'Outer Side Platforms'
            }.`
          );
          return true;
        }
        showToast(
          `${existing.name} already has a ${railSys === 'subway' ? 'Subway' : 'LRT/SC'} platform at Tier ${
            platTier > 0 ? '+1' : '0'
          }.`
        );
        return true;
      }

      const sug = findSuggestedPlatformPlacement(
        st,
        existing.id,
        existing.x,
        existing.y,
        existing.platforms,
        existing.shaftTiers || [],
        platTier
      );
      if (!sug) {
        const probeH = validatePlatformPlacement(
          st,
          existing.id,
          existing.x,
          existing.y,
          existing.platforms,
          existing.shaftTiers || [],
          platTier,
          existing.x,
          existing.y,
          'H',
          0
        );
        showToast(probeH.reason || `No valid 3×1 space at Tier ${platTier > 0 ? '+1' : '0'}.`);
        return true;
      }

      const existingIsDraft =
        existing.constructionState === 'draft' || Boolean(existing.isBlueprint);
      if (
        !existingIsDraft &&
        !chargeCapital(
          st,
          platCost,
          'infra',
          `Add ${railSys === 'subway' ? 'Subway' : 'LRT/SC'} L${platTier} 3×1 Platform (${existing.name})`
        )
      ) {
        return true;
      }
      existing.platforms.push({
        id: `plat_${Date.now()}_${platTier}_${railSys}`,
        tier: platTier,
        railSystem: railSys,
        layout,
        anchorX: sug.anchorX,
        anchorY: sug.anchorY,
        orientation: sug.orientation,
        slide: sug.slide,
        tiles: buildPlatformTiles(sug.anchorX, sug.anchorY, sug.orientation, sug.slide),
        ...draftFields,
      });
      if (!existing.tiers.includes(platTier)) {
        existing.tiers = [...existing.tiers, platTier].sort((a, b) => b - a);
      }
      if (!isDraft) recomputeAccessibilityAndDemand(st);
      syncHud();
      showToast(
        `Attached ${railSys === 'subway' ? 'Subway' : 'LRT/SC'} Tier ${
          platTier > 0 ? '+1' : '0'
        } 3×1 (${layout === 'island' ? 'Island' : 'Side'}) platform to ${existing.name}.`
      );
      return true;
    }

    const sugNew = findSuggestedPlatformPlacement(st, null, tx, ty, [], [], platTier);
    if (!sugNew) {
      const probeH = validatePlatformPlacement(st, null, tx, ty, [], [], platTier, tx, ty, 'H', 0);
      showToast(
        probeH.reason ||
          `Cannot fit 3×1 Tier ${platTier > 0 ? '+1' : '0'} platform at (${tx}, ${ty}).`
      );
      return true;
    }

    if (
      !isDraft &&
      !chargeCapital(
        st,
        newHubCost,
        'infra',
        `Station + ${railSys === 'subway' ? 'Subway' : 'LRT/SC'} L${platTier} 3×1 Platform`
      )
    ) {
      return true;
    }
    const newName = resolveStreetTierFacilityName(st, tx, ty, 'Station');
    st.stations.push({
      id: `stn_${Date.now()}_${tx}_${ty}`,
      x: tx,
      y: ty,
      name: newName,
      nameIsAuto: true,
      tiers: [platTier],
      platforms: [
        {
          id: `plat_${Date.now()}_${platTier}_${railSys}`,
          tier: platTier,
          railSystem: railSys,
          layout,
          anchorX: sugNew.anchorX,
          anchorY: sugNew.anchorY,
          orientation: sugNew.orientation,
          slide: sugNew.slide,
          tiles: buildPlatformTiles(sugNew.anchorX, sugNew.anchorY, sugNew.orientation, sugNew.slide),
          ...draftFields,
        },
      ],
      shaftTiers: [],
      corridors: [],
      retailSpaces: [],
      washrooms: [],
      ...draftFields,
    });
    if (!isDraft) recomputeAccessibilityAndDemand(st);
    syncHud();
    showToast(
      `Built ${newName} (Tier ${platTier > 0 ? '+1' : '0'} 3×1 ${
        layout === 'island' ? 'Island' : 'Side'
      }). Tap station to move/rotate.`
    );
    return true;
  }

  if (tool.kind === 'build_bike_hub') {
    const stn = st.stations.find((s) => s.id === tool.stationId);
    if (!stn) {
      setActiveTool(null);
      return true;
    }
    const dist = Math.abs(tx - stn.x) + Math.abs(ty - stn.y);
    if (dist !== 1) {
      showToast('Bike Locker Hub must sit directly adjacent (N/S/E/W) to the station.');
      return true;
    }
    if (st.zoneArr[ti] === 0 || st.roadTierArr[ti] > 0) {
      showToast('Bike Locker Hub must be placed on a dedicated non-road land parcel.');
      return true;
    }
    const blocked =
      st.depots.some((d) => tx >= d.x && tx < d.x + d.w && ty >= d.y && ty < d.y + d.h) ||
      st.stations.some((s) => s.x === tx && s.y === ty) ||
      Boolean(getBusTerminalAtTile(st, tx, ty)) ||
      st.parkRides.some((p) => p.x === tx && p.y === ty) ||
      (st.kissRides || []).some((k) => k.x === tx && k.y === ty) ||
      st.loops.some((l) => (l.tier ?? 0) === 0 && (l.tiles || [{ x: l.x, y: l.y }]).some((lt) => lt.x === tx && lt.y === ty));
    if (blocked) {
      showToast('Parcel already occupied — select a clear adjacent land tile.');
      return true;
    }
    if (stn.bikeHubTile) {
      showToast(`${stn.name} already has a 1×1 Bike Locker Hub.`);
      setActiveTool(null);
      return true;
    }
    const cost = INFRA_SPECS.bike_hub.cost || 0.45;
    if (!isDraft && !chargeCapital(st, cost, 'infra', `1×1 Bike Locker Hub (${stn.name})`)) {
      return true;
    }
    stn.bikeHubTile = { x: tx, y: ty };
    if (!isDraft) recomputeAccessibilityAndDemand(st);
    setActiveTool(null);
    syncHud();
    showToast(`Built 1×1 Bike Locker Hub beside ${stn.name} (+2 tile catchment).`);
    return true;
  }

  if (tool.kind === 'build_underground_station') {
    const existing =
      getStationsCoveringTile(st, tx, ty)[0] ||
      st.stations.find((s) => s.x === tx && s.y === ty) ||
      null;
    if (!existing && (st.zoneArr[ti] === 0 || st.roadTierArr[ti] > 0)) {
      showToast('Station surface entrance must sit on a dedicated non-road parcel.');
      return true;
    }

    const sx = existing ? existing.x : tx;
    const sy = existing ? existing.y : ty;
    const initPlatforms: StationPlatform[] = existing
      ? [...(existing.platforms || [])]
      : [];
    const initShafts: (-1 | -2)[] = existing ? [...(existing.shaftTiers || [])] : [];
    let initSelectedPlatId: string | null = null;

    if (!existing || (initPlatforms.length === 0 && initShafts.length === 0)) {
      const sug = findSuggestedPlatformPlacement(st, existing?.id || null, sx, sy, [], [], -1);
      if (sug) {
        const initPlat: StationPlatform = {
          id: `plat_${Date.now()}_-1`,
          tier: -1,
          railSystem: tool.railSystem === 'lrt_sc' ? 'light_rail' : 'subway',
          anchorX: sug.anchorX,
          anchorY: sug.anchorY,
          orientation: sug.orientation,
          slide: sug.slide,
          tiles: buildPlatformTiles(sug.anchorX, sug.anchorY, sug.orientation, sug.slide),
          ...draftFields,
        };
        initPlatforms.push(initPlat);
        initSelectedPlatId = initPlat.id;
      }
    }

    const startTier: UndergroundTier = -1;
    const sugActive = findSuggestedPlatformPlacement(
      st,
      existing?.id || null,
      sx,
      sy,
      initPlatforms,
      initShafts,
      startTier
    );
    const anchors = getValidAnchorsForTier(sx, sy, initPlatforms, initShafts, startTier);
    const initialPlat = initSelectedPlatId ? initPlatforms[0] : null;

    setActiveTool({
      kind: 'edit_station_box',
      stationId: existing?.id || null,
      stationName: existing
        ? existing.name
        : resolveStreetTierFacilityName(st, sx, sy, 'Station'),
      railSystem: tool.railSystem,
      selectedPlatId: initSelectedPlatId,
      sx,
      sy,
      activeTier: startTier,
      anchorX: initialPlat?.anchorX ?? sugActive?.anchorX ?? anchors[0]?.x ?? sx,
      anchorY: initialPlat?.anchorY ?? sugActive?.anchorY ?? anchors[0]?.y ?? sy,
      orientation: initialPlat?.orientation ?? sugActive?.orientation ?? 'H',
      slide: initialPlat?.slide ?? sugActive?.slide ?? 0,
      draftPlatforms: initPlatforms,
      draftShafts: initShafts,
      draftRetail: existing?.retailSpaces ? [...existing.retailSpaces] : [],
      draftWashrooms: existing?.washrooms ? [...existing.washrooms] : [],
      addedCost: computeStationBoxDeltaCost(existing, initPlatforms, initShafts),
    });
    return true;
  }

  return false;
}
