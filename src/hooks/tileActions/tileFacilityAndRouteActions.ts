import { INFRA_SPECS, TILE_SIZE, TileCoord, isInfraOperational } from '../../types/game';
import {
  canStreetcarStopAtTile,
  collectDisplayedStops,
  findClosestCurbPathIndex,
  findClosestPathIndex,
  findCorridorPath,
  findLoopForTile,
  findSafetyIslandForTile,
  getAvailableRailTiersAtTile,
  getCurbDirectionLabel,
  getRouteDirectionAt,
  getStreetIntersectionName,
  resolveStreetTierFacilityName,
} from '../../engine/pathfinding';
import { checkAirportClearway } from '../../engine/city/airportGen';
import { isNearAtGradeRegionalCrossing, isOnRegionalRailCrossingTile } from '../../engine/city/roadAndCrossingHelpers';
import { recomputeAccessibilityAndDemand } from '../../engine/simulation';
import {
  areTiles8Contiguous,
  EDGE_DELTAS,
  getStationAnchorAt,
  getTerminalAbuttingEdges,
  isAdjacent8ToAny,
  isValidBusTerminalTile,
  TERMINAL_KR_COST,
  tileKey,
} from '../../engine/terminals';
import { getStationsCoveringTile } from '../../engine/stations';
import { TileToolContext } from './tileActionTypes';

export function handleFacilityAndRouteTool(ctx: TileToolContext): boolean {
  const {
    st,
    tool,
    tx,
    ty,
    ti,
    wx,
    wy,
    isSweep,
    isDraft,
    draftFields,
    activeElevationView,
    selectedStopRef,
    camRef,
    lastTapInfoRef,
    setActiveTool,
    setSelectedStopRef,
    setHighlightRouteStopsId,
    chargeCapital,
    showToast,
    syncHud,
  } = ctx;

  if (tool.kind === 'build_parkride') {
    if (st.zoneArr[ti] === 0 || st.roadTierArr[ti] > 0) {
      showToast('Park-and-Ride lots must sit on a non-road parcel.');
      return true;
    }
    const prCw = checkAirportClearway(st, tx, ty, { tier: 0, kind: 'facility' });
    if (prCw.blocked) {
      showToast(prCw.reason || 'Park-and-Ride blocked by Airport Runway Clearway.');
      return true;
    }
    if (st.parkRides.some((p) => p.x === tx && p.y === ty)) return true;
    const cost = INFRA_SPECS.park_ride.cost || 1.9;
    if (!isDraft && !chargeCapital(st, cost, 'infra', 'Park-and-Ride Lot')) return true;
    st.parkRides.push({ x: tx, y: ty, ...draftFields });
    if (!isDraft) recomputeAccessibilityAndDemand(st);
    syncHud();
    return true;
  }

  if (tool.kind === 'build_kiss_ride') {
    if ((st.kissRides || []).some((k) => k.x === tx && k.y === ty)) return true;
    const check = isValidBusTerminalTile(st, tx, ty, 'kiss_ride');
    if (!check.valid) {
      showToast(check.reason || 'Kiss-and-Ride squares must sit on a valid non-road parcel.');
      return true;
    }
    const cost = INFRA_SPECS.kiss_ride.cost || TERMINAL_KR_COST;
    if (!isDraft && !chargeCapital(st, cost, 'infra', 'Kiss-and-Ride Drop-Off Square')) return true;
    if (!st.kissRides) st.kissRides = [];
    st.kissRides.push({ x: tx, y: ty, ...draftFields });
    if (!isDraft) recomputeAccessibilityAndDemand(st);
    syncHud();
    showToast(`${isDraft ? 'Drafted' : 'Placed'} Kiss-and-Ride square (+0 bus slots).`);
    return true;
  }

  if (tool.kind === 'build_bus_terminal') {
    const existingTerm = tool.expandTerminalId
      ? st.busTerminals.find((b) => b.id === tool.expandTerminalId) || null
      : null;
    const termMode: 'bus' | 'streetcar' =
      existingTerm?.mode || tool.terminalMode || 'bus';

    if (tool.step === 'draw_tiles') {
      const k = tileKey(tx, ty);
      const alreadyDraftIdx = tool.draftTiles.findIndex((t) => t.x === tx && t.y === ty);
      if (alreadyDraftIdx >= 0) {
        const isSavedExisting = Boolean(
          existingTerm?.tiles.some((t) => t.x === tx && t.y === ty)
        );
        if (isSavedExisting) {
          showToast('Existing terminal tiles can only be removed with Demolish.');
          return true;
        }
        const nextTiles = tool.draftTiles.filter((_, idx) => idx !== alreadyDraftIdx);
        if (nextTiles.length > 0 && !areTiles8Contiguous(nextTiles)) {
          showToast('Removing this tile would split the terminal footprint.');
          return true;
        }
        const nextStations = tool.draftStationTiles.filter((t) => tileKey(t.x, t.y) !== k);
        const nextKrs = tool.draftKissRideTiles.filter((t) => tileKey(t.x, t.y) !== k);
        const clearEnt = tool.draftEntrance && tool.draftEntrance.x === tx && tool.draftEntrance.y === ty;
        const clearExt = tool.draftExit && tool.draftExit.x === tx && tool.draftExit.y === ty;
        setActiveTool({
          ...tool,
          draftTiles: nextTiles,
          draftStationTiles: nextStations,
          draftKissRideTiles: nextKrs,
          draftEntrance: clearEnt ? undefined : tool.draftEntrance,
          draftExit: clearExt ? undefined : tool.draftExit,
        });
        return true;
      }

      if (tool.draftTiles.length > 0 && !isAdjacent8ToAny(tx, ty, tool.draftTiles)) {
        showToast('Terminal tiles must stay contiguous (orthogonal or diagonal).');
        return true;
      }

      const anchor = getStationAnchorAt(st, tx, ty);
      const role: 'station' | 'bay' | 'kiss_ride' = anchor ? 'station' : tool.drawPaintMode;
      const validCheck = isValidBusTerminalTile(
        st,
        tx,
        ty,
        role,
        tool.expandTerminalId,
        termMode
      );
      if (!validCheck.valid) {
        showToast(validCheck.reason || 'Invalid terminal tile.');
        return true;
      }

      const nextTiles = [...tool.draftTiles, { x: tx, y: ty }];
      const nextStations =
        role === 'station'
          ? [...tool.draftStationTiles, { x: tx, y: ty }]
          : tool.draftStationTiles;
      const nextKrs =
        role === 'kiss_ride'
          ? [...tool.draftKissRideTiles, { x: tx, y: ty }]
          : tool.draftKissRideTiles;

      setActiveTool({
        ...tool,
        draftTiles: nextTiles,
        draftStationTiles: nextStations,
        draftKissRideTiles: nextKrs,
      });
      if (anchor) {
        showToast(`Attached rail station "${anchor.name}" (+0 slots · direct transfer link).`);
      }
      return true;
    }

    if (!tool.draftTiles.some((t) => t.x === tx && t.y === ty)) {
      showToast('Tap a tile inside the highlighted terminal footprint.');
      return true;
    }
    const edges = getTerminalAbuttingEdges(st, tx, ty, termMode);
    if (edges.length === 0) {
      showToast(
        termMode === 'streetcar'
          ? 'Entrance and Exit must sit on a terminal tile touching a street or streetcar track.'
          : 'Entrance and Exit must be placed on a terminal tile abutting a street (tiers 1–4).'
      );
      return true;
    }

    let chosenEdge = edges[0];
    if (edges.length > 1 && wx !== undefined && wy !== undefined) {
      const cx = (tx + 0.5) * TILE_SIZE;
      const cy = (ty + 0.5) * TILE_SIZE;
      const dx = wx - cx;
      const dy = wy - cy;
      let bestDot = -Infinity;
      for (const e of edges) {
        const d = EDGE_DELTAS[e];
        const dot = dx * d.dx + dy * d.dy;
        if (dot > bestDot) {
          bestDot = dot;
          chosenEdge = e;
        }
      }
    }

    const threshold = { x: tx, y: ty, edgeDir: chosenEdge };
    if (tool.step === 'pick_entrance') {
      const sharesWithExit =
        tool.draftExit &&
        tool.draftExit.x === tx &&
        tool.draftExit.y === ty &&
        tool.draftExit.edgeDir === chosenEdge;
      setActiveTool({
        ...tool,
        draftEntrance: threshold,
        step: tool.draftExit ? 'pick_entrance' : 'pick_exit',
      });
      showToast(
        sharesWithExit
          ? `Shared IN / OUT driveway set (${EDGE_DELTAS[chosenEdge].label} edge · left entry / right exit).`
          : tool.draftExit
          ? `Entrance set (${EDGE_DELTAS[chosenEdge].label} edge).`
          : `Entrance locked (${EDGE_DELTAS[chosenEdge].label}). Now tap road-edge tile for Exit (or same edge to share).`
      );
    } else {
      const sharesWithEntrance =
        tool.draftEntrance &&
        tool.draftEntrance.x === tx &&
        tool.draftEntrance.y === ty &&
        tool.draftEntrance.edgeDir === chosenEdge;
      setActiveTool({
        ...tool,
        draftExit: threshold,
      });
      showToast(
        sharesWithEntrance
          ? `Shared IN / OUT driveway locked (${EDGE_DELTAS[chosenEdge].label} edge · left entry / right exit).`
          : `Exit locked (${EDGE_DELTAS[chosenEdge].label} edge). Ready to build terminal!`
      );
    }
    return true;
  }

  // Place / Remove Directional Curb Stops
  if (tool.kind === 'place_stops') {
    const route = st.routes.find((r) => r.id === tool.routeId);
    if (!route || !route.path.length) return true;
    const clickWx = wx ?? (tx + 0.5) * TILE_SIZE;
    const clickWy = wy ?? (ty + 0.5) * TILE_SIZE;

    if (!isSweep) {
      const displayed = collectDisplayedStops([route], new Set([route.id]), st);
      const hitRadius = Math.max(8, 12 / camRef.current.zoom);
      let bestHit = null as (typeof displayed)[number] | null;
      let bestDist = hitRadius;
      for (const m of displayed) {
        const d = Math.hypot(m.wx - clickWx, m.wy - clickWy);
        if (d <= bestDist) {
          bestDist = d;
          bestHit = m;
        }
      }
      if (bestHit) {
        route.stops = route.stops.filter((s) => s.id !== bestHit!.stop.id);
        if (selectedStopRef?.stopId === bestHit.stop.id) setSelectedStopRef(null);
        recomputeAccessibilityAndDemand(st);
        syncHud();
        showToast(
          `Removed ${getCurbDirectionLabel(bestHit.dx, bestHit.dy)} curb stop at ${bestHit.stop.name}.`
        );
        return true;
      }
    }

    let pIdx = findClosestCurbPathIndex(route.path, clickWx, clickWy);
    if (pIdx < 0) pIdx = findClosestPathIndex(route.path, { x: tx, y: ty });
    if (pIdx < 0) {
      showToast('Tap directly on or adjacent to the route corridor.');
      return true;
    }
    const pt = route.path[pIdx];
    const ptTier = pt.tier ?? 0;
    if (ptTier === 0 && isOnRegionalRailCrossingTile(st, pt.x, pt.y)) {
      if (!isSweep) {
        showToast('Stops cannot be placed directly on a Regional Rail crossing.');
      }
      return true;
    }
    if (ptTier === 0 && isNearAtGradeRegionalCrossing(st, pt.x, pt.y, 1)) {
      if (!isSweep) {
        showToast('Keep at least a 1-tile gap from at-grade RR level crossings.');
      }
      return true;
    }
    if (route.mode === 'streetcar' && !canStreetcarStopAtTile(st, pt.x, pt.y, ptTier)) {
      if (!isSweep) {
        showToast(
          '6-lane arterials prohibit curbside streetcar stops—place a Safety Island first.'
        );
      }
      return true;
    }
    if (route.mode === 'subway') {
      const onPlatform = getStationsCoveringTile(st, pt.x, pt.y, ptTier).some((s) =>
        (s.platforms || []).some(
          (p) => p.tier === ptTier && p.tiles.some((t) => t.x === pt.x && t.y === pt.y)
        )
      ) || st.stations.some(
        (s) => s.x === pt.x && s.y === pt.y && s.tiers.includes(ptTier)
      );
      if (!onPlatform) {
        if (!isSweep) {
          showToast('Subway stops can only be placed inside a station platform at matching depth.');
        }
        return true;
      }
    }
    const dir = getRouteDirectionAt(route.path, pIdx);
    const exists = route.stops.some((s) => {
      if (s.x !== pt.x || s.y !== pt.y) return false;
      if ((s.tier ?? 0) !== ptTier) return false;
      if (s.dirX !== undefined && s.dirY !== undefined) {
        return s.dirX === dir.dx && s.dirY === dir.dy;
      }
      return true;
    });
    if (!exists) {
      const matchedLoop = findLoopForTile(st, pt.x, pt.y, ptTier);
      const matchedIsland =
        ptTier === 0 || ptTier === 1 ? findSafetyIslandForTile(st, pt.x, pt.y, ptTier) : null;
      const stopName =
        matchedLoop?.name?.trim() ||
        matchedIsland?.name?.trim() ||
        (route.mode !== 'bus'
          ? resolveStreetTierFacilityName(st, pt.x, pt.y, '', {
              extraUsedNames: route.stops.map((s) => s.name),
            })
          : getStreetIntersectionName(st, pt.x, pt.y));
      route.stops.push({
        id: `stp_m_${pt.x}_${pt.y}_${ptTier}_${dir.dx}_${dir.dy}_${Date.now()}`,
        x: pt.x,
        y: pt.y,
        tier: ptTier,
        name: stopName,
        manual: true,
        dirX: dir.dx,
        dirY: dir.dy,
        pathIdx: pIdx,
      });
      setHighlightRouteStopsId(route.id);
      recomputeAccessibilityAndDemand(st);
      syncHud();
      if (!isSweep) {
        showToast(`Added ${getCurbDirectionLabel(dir.dx, dir.dy)} curb stop at ${stopName}.`);
      }
    }
    return true;
  }

  // Draw Route
  if (tool.kind === 'draw_route' || tool.kind === 'branch_draw') {
    const wps = [...tool.waypoints];
    const now = performance.now();

    let hitWpIdx = -1;
    let bestDist = 0.72;
    for (let i = 0; i < wps.length; i++) {
      const d = Math.hypot(wps[i].x - tx, wps[i].y - ty);
      if (d <= bestDist) {
        bestDist = d;
        hitWpIdx = i;
      }
    }

    const isClosingTapOnOrigin =
      hitWpIdx === 0 &&
      wps.length >= 2 &&
      !(wps[wps.length - 1].x === wps[0].x && wps[wps.length - 1].y === wps[0].y);

    if (hitWpIdx >= 0 && !isClosingTapOnOrigin) {
      const isDoubleTap =
        now - lastTapInfoRef.current.time < 380 && lastTapInfoRef.current.wpIdx === hitWpIdx;

      if (isDoubleTap) {
        lastTapInfoRef.current = { time: 0, wpIdx: -1 };
        if (tool.kind === 'branch_draw' && hitWpIdx < 2) {
          showToast('Trunk anchor points cannot be removed; use Undo or Cancel.');
          return true;
        }
        if (wps.length <= 1) {
          setActiveTool({
            ...tool,
            waypoints: [],
            previewPath: [],
            closingPreviewLeg: undefined,
          });
          showToast('Removed starting waypoint.');
          return true;
        }

        const nextWps = wps.filter((_, idx) => idx !== hitWpIdx);
        const rebuilt: TileCoord[] = [nextWps[0]];
        let reStitchOk = true;
        for (let i = 1; i < nextWps.length; i++) {
          let segHeading: { dx: number; dy: number } | undefined;
          if (rebuilt.length >= 2) {
            const a = rebuilt[rebuilt.length - 2];
            const b = rebuilt[rebuilt.length - 1];
            segHeading = { dx: b.x - a.x, dy: b.y - a.y };
          }
          const seg = findCorridorPath(st, nextWps[i - 1], nextWps[i], tool.mode, segHeading);
          if (seg.length === 0) {
            reStitchOk = false;
            break;
          }
          for (let j = 1; j < seg.length; j++) rebuilt.push(seg[j]);
        }

        if (!reStitchOk) {
          showToast('Cannot remove waypoint: legal corridor path between neighbors would break.');
          return true;
        }

        setActiveTool({
          ...tool,
          waypoints: nextWps,
          previewPath: rebuilt,
          closingPreviewLeg: undefined,
        });
        showToast(`Removed Waypoint #${hitWpIdx + 1}.`);
        return true;
      }

      lastTapInfoRef.current = { time: now, wpIdx: hitWpIdx };
      return true;
    }

    const explainUnavailableRailTile = (isStart: boolean): string => {
      const anyTracksHere = st.tracks.filter((t) => t.x === tx && t.y === ty);
      const anyPlatformsHere = st.stations.flatMap((s) =>
        (s.platforms || [])
          .filter((p) => p.tiles.some((pt) => pt.x === tx && pt.y === ty))
          .map((p) => ({ stn: s, plat: p }))
      );

      const buildingTrack = anyTracksHere.find((t) => !isInfraOperational(t));
      const buildingPlat = anyPlatformsHere.find(({ plat }) => !isInfraOperational(plat));
      if (buildingPlat) {
        return `${buildingPlat.stn.name} platform is still under construction (wait for completion to route through it).`;
      }
      if (buildingTrack && !anyTracksHere.some((t) => isInfraOperational(t))) {
        return 'Track here is still under construction (wait for completion before routing).';
      }

      if (anyPlatformsHere.length > 0) {
        const platSystems = Array.from(
          new Set(
            anyPlatformsHere.map(({ plat, stn }) =>
              (plat.railSystem || stn.mode || 'unknown').toUpperCase()
            )
          )
        ).join('/');
        return `Station platform here is built for ${platSystems}, incompatible with ${tool.mode.toUpperCase()}.`;
      }

      if (tool.mode === 'lrt' && anyTracksHere.some((t) => t.id === 'track_sc_mixed')) {
        return 'Mixed-traffic streetcar track is Streetcar-only; LRT requires Dedicated ROW, +1 Guideway, or -1 Tunnel.';
      }
      if (tool.mode !== 'subway' && anyTracksHere.some((t) => t.mode === 'subway')) {
        return 'Heavy-rail Subway track is incompatible with Streetcar/LRT.';
      }
      if (tool.mode === 'subway' && anyTracksHere.some((t) => t.mode !== 'subway')) {
        return 'Subway routes require Heavy-Rail Subway track.';
      }
      if (anyTracksHere.length > 0) {
        return `Built track here isn't compatible with ${tool.mode.toUpperCase()}.`;
      }
      return isStart
        ? 'Rail routes must start on compatible built rail track or station platforms.'
        : 'Rail waypoints must sit on compatible built rail track or station platforms.';
    };

    if (wps.length === 0) {
      let initTier = 0;
      if (tool.mode !== 'bus') {
        const availTiers = getAvailableRailTiersAtTile(st, tx, ty, tool.mode);
        if (availTiers.length === 0) {
          showToast(explainUnavailableRailTile(true));
          return true;
        }
        if (activeElevationView !== 'all') {
          const viewTier = Number(activeElevationView);
          if (!availTiers.includes(viewTier)) {
            showToast(
              `No compatible ${tool.mode.toUpperCase()} track at Tier ${
                viewTier > 0 ? `+${viewTier}` : viewTier
              } here (check Elevation View).`
            );
            return true;
          }
          initTier = viewTier;
        } else {
          initTier = availTiers[0];
        }
      }
      lastTapInfoRef.current = { time: now, wpIdx: 0 };
      const startWp: TileCoord = { x: tx, y: ty, tier: initTier };
      setActiveTool({
        ...tool,
        waypoints: [startWp],
        previewPath: [startWp],
        closingPreviewLeg: undefined,
      });
      return true;
    }

    let targetPt: TileCoord;
    if (isClosingTapOnOrigin) {
      targetPt = wps[0];
    } else if (tool.mode !== 'bus') {
      const availTiers = getAvailableRailTiersAtTile(st, tx, ty, tool.mode);
      if (availTiers.length === 0) {
        showToast(explainUnavailableRailTile(false));
        return true;
      }
      const prevTier = wps[wps.length - 1].tier;
      let chosenTier = availTiers[0];
      if (activeElevationView !== 'all') {
        const viewTier = Number(activeElevationView);
        if (!availTiers.includes(viewTier)) {
          showToast(
            `No compatible ${tool.mode.toUpperCase()} track at Tier ${
              viewTier > 0 ? `+${viewTier}` : viewTier
            } here.`
          );
          return true;
        }
        chosenTier = viewTier;
      } else if (prevTier !== undefined && availTiers.includes(prevTier)) {
        chosenTier = prevTier;
      }
      targetPt = { x: tx, y: ty, tier: chosenTier };
    } else {
      targetPt = { x: tx, y: ty, tier: 0 };
    }

    const prevWp = wps[wps.length - 1];
    if (
      prevWp.x === targetPt.x &&
      prevWp.y === targetPt.y &&
      (prevWp.tier ?? 0) === (targetPt.tier ?? 0)
    ) {
      return true;
    }

    let initHeading: { dx: number; dy: number } | undefined;
    if (tool.previewPath.length >= 2) {
      const pLast = tool.previewPath[tool.previewPath.length - 1];
      const pPrev = tool.previewPath[tool.previewPath.length - 2];
      initHeading = { dx: pLast.x - pPrev.x, dy: pLast.y - pPrev.y };
    }

    const seg = findCorridorPath(st, prevWp, targetPt, tool.mode, initHeading);
    if (seg.length === 0) {
      if (tool.mode === 'bus') {
        showToast('No legal path (check 2×2 ramps for highway entry or U-turn restriction).');
      } else if ((prevWp.tier ?? 0) !== (targetPt.tier ?? 0)) {
        const tFrom = prevWp.tier ?? 0;
        const tTo = targetPt.tier ?? 0;
        showToast(
          `Tier mismatch (Tier ${tFrom > 0 ? `+${tFrom}` : tFrom} → Tier ${
            tTo > 0 ? `+${tTo}` : tTo
          }): no portal/ramp connects those depths.`
        );
      } else {
        const hasPendingWork =
          st.tracks.some((t) => !isInfraOperational(t) && t.tier === (targetPt.tier ?? 0)) ||
          st.stations.some((s) =>
            (s.platforms || []).some((p) => !isInfraOperational(p) && p.tier === (targetPt.tier ?? 0))
          );
        showToast(
          hasPendingWork
            ? `No completed continuous ${tool.mode.toUpperCase()} path yet (some track or station platforms on this level are still under construction).`
            : `No continuous ${tool.mode.toUpperCase()} track connects those two points at Tier ${
                (targetPt.tier ?? 0) > 0 ? `+${targetPt.tier}` : targetPt.tier ?? 0
              }.`
        );
      }
      return true;
    }

    const combined = [...tool.previewPath];
    for (let i = 1; i < seg.length; i++) combined.push(seg[i]);
    lastTapInfoRef.current = { time: 0, wpIdx: -1 };
    setActiveTool({
      ...tool,
      waypoints: [...wps, targetPt],
      previewPath: combined,
      closingPreviewLeg: undefined,
    });
    if (isClosingTapOnOrigin) {
      showToast('Loop closed at Waypoint #1. Tap Finish Route to save.');
    }
    return true;
  }

  // Branch picking steps
  if (tool.kind === 'branch_pick_end') {
    const trunk = st.routes.find((r) => r.id === tool.trunkId);
    if (!trunk) return true;
    const pIdx = findClosestPathIndex(trunk.path, { x: tx, y: ty });
    if (pIdx < 0) {
      showToast('Tap along the trunk corridor to select anchor stop.');
      return true;
    }
    setActiveTool({
      kind: 'branch_pick_diverge',
      trunkId: trunk.id,
      mode: trunk.mode,
      keepStart: tool.keepStart,
      waypoints: [trunk.path[pIdx]],
      previewPath: [trunk.path[pIdx]],
    });
    showToast('Now tap where the branch diverges from the trunk.');
    return true;
  }

  if (tool.kind === 'branch_pick_diverge') {
    const trunk = st.routes.find((r) => r.id === tool.trunkId);
    if (!trunk) return true;
    const anchorPt = tool.waypoints[0];
    const anchorIdx = findClosestPathIndex(trunk.path, anchorPt);
    const divIdx = findClosestPathIndex(trunk.path, { x: tx, y: ty });
    if (anchorIdx < 0 || divIdx < 0) {
      showToast('Tap directly on the trunk route.');
      return true;
    }
    const sliceStart = Math.min(anchorIdx, divIdx);
    const sliceEnd = Math.max(anchorIdx, divIdx);
    const sharedSeg = trunk.path.slice(sliceStart, sliceEnd + 1);
    if (divIdx < anchorIdx) sharedSeg.reverse();
    const divergePt = trunk.path[divIdx];

    setActiveTool({
      kind: 'branch_draw',
      trunkId: trunk.id,
      mode: trunk.mode,
      keepStart: tool.keepStart,
      waypoints: [anchorPt, divergePt],
      previewPath: sharedSeg,
    });
    showToast('Now tap waypoints to extend the branch corridor.');
    return true;
  }

  return false;
}
