import { ROAD_TIERS, TILE_SIZE, ZONE_NAMES } from '../../types/game';
import { getCurbDirectionLabel, getRoadDisplayName } from '../../engine/pathfinding';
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
    setTrackPopover,
    findCurbClusterAtWorld,
    worldToScreen,
    showToast,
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
    return;
  }
  setTerminalPopover(null);
  setStationPopover(null);

  const stn =
    getStationsCoveringTile(st, tx, ty)[0] ||
    st.stations.find(
      (s) =>
        (s.x === tx && s.y === ty) ||
        (s.bikeHubTile && s.bikeHubTile.x === tx && s.bikeHubTile.y === ty)
    );
  const regStn = st.regionalStations.find((rs) => rs.x === tx && rs.y === ty);
  const krHit = (st.kissRides || []).find((kr) => kr.x === tx && kr.y === ty);
  const poi = st.pois.find((p) =>
    p.tiles?.length
      ? p.tiles.some((t) => t.x === tx && t.y === ty)
      : p.rect
      ? tx >= p.rect.x && tx < p.rect.x + p.rect.w && ty >= p.rect.y && ty < p.rect.y + p.rect.h
      : p.x === tx && p.y === ty
  );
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
    return;
  } else if (regStn) {
    const regPax = Math.round((st.regionalFreqPerHr || 2) * (regStn.isUnion ? 450 : 210));
    const regCap = regStn.isUnion ? 5200 : 1800;
    const regStatus = regPax > regCap ? 'Crowded' : 'Fluid';
    showToast(
      `Regional Rail: ${regStn.name} · ${regPax.toLocaleString()}/${regCap.toLocaleString()} pax/hr (${regStatus})`
    );
  } else if (krHit) {
    showToast('Kiss-and-Ride Drop-Off Square (+0 bus slots · boosts local feeder access)');
  } else if (dep) {
    showToast(`Facility: ${dep.name} (${dep.vehicles.length} fleet)`);
  } else {
    const preferredTier = activeElevationView === 'all' ? null : Number(activeElevationView);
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
