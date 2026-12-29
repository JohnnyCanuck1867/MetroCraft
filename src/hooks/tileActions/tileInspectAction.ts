import { ROAD_TIERS, TILE_SIZE, ZONE_NAMES } from '../../types/game';
import {
  getCurbDirectionLabel,
  getRoadDisplayName,
  resolveStreetTierFacilityName,
} from '../../engine/pathfinding';
import { computeStationRetailSlotSpecs, getStationsCoveringTile } from '../../engine/stations';
import {
  computeBusTerminalStats,
  computeStationCrowding,
  getBusTerminalAtTile,
  getStationAnchorAt,
} from '../../engine/terminals';
import { inspectTrackAtTile } from '../../engine/trackCurves';
import { TileInspectContext } from './tileActionTypes';

export function handleTileInspect(ctx: TileInspectContext): void {
  const {
    st,
    tx,
    ty,
    ti,
    wx,
    wy,
    activeElevationView,
    setSelectedStopRef,
    setHoveredStopCluster,
    setStopPopover,
    setHoveredTerminal,
    setTerminalPopover,
    setStationPopover,
    setDepotPopover,
    setTrackPopover,
    setLoopOrIslandPopover,
    findCurbClusterAtWorld,
    worldToScreen,
    showToast,
    onOpenStationBoxEditor,
  } = ctx;

  if (wx !== undefined && wy !== undefined) {
    const hit = findCurbClusterAtWorld(st, wx, wy);
    if (hit) {
      const { cluster, bestEntry } = hit;
      const pos = worldToScreen(cluster.anchorWx, cluster.anchorWy);
      setSelectedStopRef({ routeId: bestEntry.route.id, stopId: bestEntry.stop.id });
      setHoveredStopCluster(null);
      setStopPopover({
        cluster,
        stopName: bestEntry.stop.name,
        dirLabel: getCurbDirectionLabel(bestEntry.dx, bestEntry.dy),
        clientX: pos.clientX,
        clientY: pos.clientY,
      });
      setDepotPopover(null);
      setLoopOrIslandPopover(null);
      return;
    }
  }
  setSelectedStopRef(null);
  setStopPopover(null);

  const termHit = getBusTerminalAtTile(st, tx, ty);
  if (termHit) {
    const pos = worldToScreen((tx + 0.5) * TILE_SIZE, (ty + 0.5) * TILE_SIZE);
    const stats = computeBusTerminalStats(st, termHit);
    const directNames = (termHit.stationTiles || [])
      .map((s) => getStationAnchorAt(st, s.x, s.y)?.name)
      .filter((n): n is string => Boolean(n));
    const linkedNames = Array.from(new Set([...directNames, ...stats.hubStationNames]));
    setHoveredTerminal(null);
    setTerminalPopover({
      terminal: termHit,
      stats,
      linkedStationNames: linkedNames,
      clientX: pos.clientX,
      clientY: pos.clientY,
    });
    setStationPopover(null);
    setDepotPopover(null);
    setLoopOrIslandPopover(null);
    return;
  }
  setTerminalPopover(null);
  setStationPopover(null);
  setDepotPopover(null);
  setLoopOrIslandPopover(null);

  const stn =
    getStationsCoveringTile(st, tx, ty)[0] ||
    st.stations.find(
      (s) =>
        (s.x === tx && s.y === ty) ||
        (s.bikeHubTile && s.bikeHubTile.x === tx && s.bikeHubTile.y === ty)
    );
  const regStn = st.regionalStations.find((rs) => rs.x === tx && rs.y === ty);
  const krHit = (st.kissRides || []).find((kr) => kr.x === tx && kr.y === ty);
  const poi = st.pois.find((p) => {
    if (
      p.waterRect &&
      tx >= p.waterRect.x &&
      tx < p.waterRect.x + p.waterRect.w &&
      ty >= p.waterRect.y &&
      ty < p.waterRect.y + p.waterRect.h
    ) {
      return true;
    }
    return p.tiles?.length
      ? p.tiles.some((t) => t.x === tx && t.y === ty)
      : p.rect
      ? tx >= p.rect.x && tx < p.rect.x + p.rect.w && ty >= p.rect.y && ty < p.rect.y + p.rect.h
      : p.x === tx && p.y === ty;
  });
  const airportHit = st.airportComplex?.tiles.some((t) => t.x === tx && t.y === ty);
  const universityHit = st.universityComplex?.tiles.some((t) => t.x === tx && t.y === ty);
  const schoolHit = st.schools?.find(
    (sch) =>
      tx >= sch.rect.x &&
      tx < sch.rect.x + sch.rect.w &&
      ty >= sch.rect.y &&
      ty < sch.rect.y + sch.rect.h
  );
  const majorParkHit = st.majorParks?.find(
    (mp) =>
      tx >= mp.rect.x &&
      tx < mp.rect.x + mp.rect.w &&
      ty >= mp.rect.y &&
      ty < mp.rect.y + mp.rect.h
  );
  const dep = st.depots.find(
    (d) => tx >= d.x && tx < d.x + d.w && ty >= d.y && ty < d.y + d.h
  );
  const rTier = st.roadTierArr[ti];
  const zName = ZONE_NAMES[st.zoneArr[ti]] || 'Parcel';

  if (stn) {
    const isDraftProto =
      stn.constructionState === 'draft' || Boolean(stn.isBlueprint);
    if (
      st.gameMode === 'sandbox' &&
      isDraftProto &&
      !stn.isUnion &&
      onOpenStationBoxEditor
    ) {
      setTrackPopover(null);
      onOpenStationBoxEditor(stn);
      return;
    }
    const pos = worldToScreen((stn.x + 0.5) * TILE_SIZE, (stn.y + 0.5) * TILE_SIZE);
    const crowd = computeStationCrowding(st, stn);
    setStationPopover({
      station: stn,
      crowding: crowd,
      retailSlots: computeStationRetailSlotSpecs(
        stn.x,
        stn.y,
        stn.tiers,
        stn.platforms || []
      ),
      clientX: pos.clientX,
      clientY: pos.clientY,
    });
    setTrackPopover(null);
    return;
  } else {
    const preferredTier = activeElevationView === 'all' ? null : Number(activeElevationView);
    const loopHit = (st.loops || []).find((l) => {
      const lTier = l.tier ?? 0;
      if (preferredTier !== null && lTier !== preferredTier) return false;
      const tiles = l.tiles && l.tiles.length > 0 ? l.tiles : [{ x: l.x, y: l.y }];
      return tiles.some((lt) => lt.x === tx && lt.y === ty);
    });
    if (loopHit) {
      const lTier = loopHit.tier ?? 0;
      const loopTiles =
        loopHit.tiles && loopHit.tiles.length > 0
          ? loopHit.tiles
          : [{ x: loopHit.x, y: loopHit.y }];
      const servingRoutes = (st.routes || []).filter((r) =>
        (r.path || []).some(
          (pt) =>
            (pt.tier ?? 0) === lTier &&
            loopTiles.some((lt) => Math.abs(lt.x - pt.x) + Math.abs(lt.y - pt.y) <= 1)
        )
      );
      const pos = worldToScreen((tx + 0.5) * TILE_SIZE, (ty + 0.5) * TILE_SIZE);
      setTrackPopover(null);
      setLoopOrIslandPopover({
        kind: 'loop',
        key: `loop_${loopHit.x}_${loopHit.y}_${lTier}`,
        x: loopHit.x,
        y: loopHit.y,
        tier: lTier,
        name:
          loopHit.name?.trim() ||
          resolveStreetTierFacilityName(st, loopHit.x, loopHit.y, 'Loop'),
        subtitle: `${lTier === 1 ? 'Elevated (+1)' : loopHit.shape === '1x2' ? `Compact 1×2 (${loopHit.orientation || 'H'})` : 'Surface 1×1'} Turnaround Loop`,
        routes: servingRoutes,
        clientX: pos.clientX,
        clientY: pos.clientY,
      });
      return;
    }

    const islandHit = (st.safetyIslands || []).find((isl) => {
      const iTier = isl.tier ?? 0;
      if (preferredTier !== null && iTier !== preferredTier) return false;
      return isl.x === tx && isl.y === ty;
    });
    if (islandHit) {
      const iTier = islandHit.tier ?? 0;
      const servingRoutes = (st.routes || []).filter(
        (r) =>
          r.mode !== 'bus' &&
          ((r.stops || []).some(
            (s) =>
              (s.tier ?? 0) === iTier &&
              Math.abs(s.x - islandHit.x) + Math.abs(s.y - islandHit.y) <= 1
          ) ||
            (r.path || []).some(
              (pt) =>
                (pt.tier ?? 0) === iTier &&
                Math.abs(pt.x - islandHit.x) + Math.abs(pt.y - islandHit.y) <= 1
            ))
      );
      const pos = worldToScreen((tx + 0.5) * TILE_SIZE, (ty + 0.5) * TILE_SIZE);
      setTrackPopover(null);
      setLoopOrIslandPopover({
        kind: 'island',
        key: `island_${islandHit.x}_${islandHit.y}_${iTier}`,
        x: islandHit.x,
        y: islandHit.y,
        tier: iTier,
        name:
          islandHit.name?.trim() ||
          resolveStreetTierFacilityName(st, islandHit.x, islandHit.y, ''),
        subtitle: `${iTier === 1 ? 'Elevated (+1)' : 'Surface'} ${
          islandHit.islandType === 'centre_island' ? 'Centre Island' : 'Safety Island'
        } Stop`,
        routes: servingRoutes,
        clientX: pos.clientX,
        clientY: pos.clientY,
      });
      return;
    }

    if (regStn) {
      const regPax = Math.round((st.regionalFreqPerHr || 2) * (regStn.isUnion ? 450 : 210));
      const regCap = regStn.isUnion ? 5200 : 1800;
      const regStatus = regPax > regCap ? 'Crowded' : 'Fluid';
      showToast(
        `Regional Rail: ${regStn.name} · ${regPax.toLocaleString()}/${regCap.toLocaleString()} pax/hr (${regStatus})`
      );
    } else if (krHit) {
      showToast('Kiss-and-Ride Drop-Off Square (+0 bus slots · boosts local feeder access)');
    } else if (dep) {
      const pos = worldToScreen((dep.x + (dep.w || 2) * 0.5) * TILE_SIZE, (dep.y + (dep.h || 2) * 0.5) * TILE_SIZE);
      setTrackPopover(null);
      setDepotPopover({
        depotId: dep.id,
        clientX: pos.clientX,
        clientY: pos.clientY,
      });
      return;
    } else {
      const trackSpecs = inspectTrackAtTile(st, tx, ty, preferredTier);
      if (trackSpecs) {
        const pos = worldToScreen((tx + 0.5) * TILE_SIZE, (ty + 0.5) * TILE_SIZE);
        setTrackPopover({
          specs: trackSpecs,
          clientX: pos.clientX,
          clientY: pos.clientY,
        });
        return;
      }
      setTrackPopover(null);
      if (airportHit && st.airportComplex) {
        showToast(`${st.airportComplex.name} · Runway & Terminal Complex`);
      } else if (universityHit && st.universityComplex) {
        showToast(
          `${st.universityComplex.name} · Campus & Quad · Demand ${st.demandArr[ti]}`
        );
      } else if (schoolHit) {
        const kindLabel = schoolHit.kind === 'high_school' ? 'High School' : 'Grade School';
        showToast(
          `${schoolHit.name} · ${kindLabel} · Demand ${st.demandArr[ti]}`
        );
      } else if (majorParkHit) {
        showToast(
          `Major Park: ${majorParkHit.name} · Demand ${st.demandArr[ti]}`
        );
      } else if (poi) {
        if (poi.hiddenIcon) {
          showToast(`Industrial · ${poi.name} · Demand ${st.demandArr[ti]}`);
        } else if (poi.rect) {
          showToast(`${poi.name} · Demand ${st.demandArr[ti]}`);
        } else {
          showToast(`Landmark: ${poi.name} · Demand ${st.demandArr[ti]}`);
        }
      } else if (rTier > 0) {
        const roadName = getRoadDisplayName(st, tx, ty);
        showToast(
          `${roadName} · ${ROAD_TIERS[rTier]?.name} · ${ROAD_TIERS[rTier]?.speed} km/h`
        );
      } else {
        showToast(
          `${zName} (Dens ${st.densityArr[ti]}) · Demand ${st.demandArr[ti]} · Acc ${Math.round(st.accArr[ti])}`
        );
      }
    }
  }
}
