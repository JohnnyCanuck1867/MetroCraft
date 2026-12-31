import {
  DEPOT_SPECS,
  INFRA_SPECS,
  VEHICLE_SPECS,
} from '../../types/game';
import { handleMixedTrackDemolishInRedevelopment } from '../../engine/redevelopment';
import {
  rebuildLiveVehicles,
  recomputeAccessibilityAndDemand,
  recordLedgerEntry,
} from '../../engine/simulation';
import {
  computeStationBoxDeltaCost,
  getStationsCoveringTile,
} from '../../engine/stations';
import {
  areTiles8Contiguous,
  STREETCAR_TERMINAL_BAY_COST,
  TERMINAL_BAY_COST,
  TERMINAL_KR_COST,
  TERMINAL_STATION_LINK_COST,
  tileKey,
} from '../../engine/terminals';
import { TileToolContext } from './tileActionTypes';
import { handleStationAndStopTool } from './tileStationActions';
import { handleTrackBuildAndUpgradeTool } from './tileTrackBuildAction';

export function handleTrackAndStationTool(ctx: TileToolContext): boolean {
  if (handleStationAndStopTool(ctx)) return true;
  if (handleTrackBuildAndUpgradeTool(ctx)) return true;

  const {
    st,
    tool,
    tx,
    ty,
    activeElevationView,
    chargeCapital: _chargeCapital,
    showToast,
    syncHud,
  } = ctx;

  // Demolish (50% Salvage on constructed/paid items; $0 refund on uncharged draft items)
  if (tool.kind === 'demolish') {
    let refundedM = 0;
    const isPaidInfra = (item?: { isBlueprint?: boolean; constructionState?: string }) =>
      Boolean(item && !item.isBlueprint && item.constructionState !== 'draft');

    const depIdx = st.depots.findIndex(
      (d) => tx >= d.x && tx < d.x + d.w && ty >= d.y && ty < d.y + d.h
    );
    if (depIdx >= 0) {
      const dep = st.depots[depIdx];
      if (isPaidInfra(dep)) {
        refundedM += (DEPOT_SPECS[dep.specId]?.cost || 10) * 0.5;
        for (const v of dep.vehicles) {
          refundedM += (VEHICLE_SPECS[v.specId]?.cost || 0.5) * 0.5;
        }
      }
      st.routes.forEach((r) => {
        if (r.divisionId === dep.id) r.divisionId = null;
      });
      st.depots.splice(depIdx, 1);
      rebuildLiveVehicles(st);
    }

    const stIdx = st.stations.findIndex(
      (s) =>
        (s.x === tx && s.y === ty) ||
        (s.platforms || []).some((p) => p.tiles.some((pt) => pt.x === tx && pt.y === ty))
    );
    if (stIdx >= 0) {
      const stn = st.stations[stIdx];
      if (isPaidInfra(stn)) {
        const hasLegacySurf =
          (stn.aboveGroundPlatforms?.length ?? 0) > 0 ||
          (stn.tiers.some((t) => t >= 0) && !(stn.platforms || []).some((p) => p.tier >= 0));
        const surfCost = hasLegacySurf ? (INFRA_SPECS.station_hub.cost || 2.0) : 0;
        const ugCost =
          stn.platforms?.length || stn.shaftTiers?.length
            ? computeStationBoxDeltaCost(null, stn.platforms || [], stn.shaftTiers || [])
            : 0;
        refundedM += Math.max(2.0, surfCost + ugCost) * 0.5;
      }
      st.stations.splice(stIdx, 1);
    }

    const porIdx = st.portals.findIndex(
      (p) => (p.x === tx && p.y === ty) || (p.x2 === tx && p.y2 === ty)
    );
    if (porIdx >= 0) {
      if (isPaidInfra(st.portals[porIdx])) refundedM += 4.5 * 0.5;
      st.portals.splice(porIdx, 1);
    }

    const islandsBefore = st.safetyIslands.length;
    const loopsBefore = st.loops.length;
    const parkRidesBefore = st.parkRides.length;
    const kissRidesBefore = (st.kissRides || []).length;
    let bikeHubRemoved = false;
    const viewTier = activeElevationView === 'all' ? null : Number(activeElevationView);
    const trBefore = st.tracks.length;
    let redevSalvageNote: string | undefined;
    st.tracks = st.tracks.filter((tr) => {
      if (tr.x === tx && tr.y === ty && (viewTier === null || tr.tier === viewTier)) {
        if (isPaidInfra(tr)) {
          const baseTileCost = INFRA_SPECS[tr.id]?.costPerTile || 1;
          const onStn =
            getStationsCoveringTile(st, tx, ty).some(
              (s) =>
                s.tiers.includes(tr.tier) ||
                (s.platforms || []).some(
                  (p) =>
                    p.tier === tr.tier && p.tiles.some((pt) => pt.x === tx && pt.y === ty)
                )
            ) || st.stations.some((s) => s.x === tx && s.y === ty && s.tiers.includes(tr.tier));
          let upgradeValue = 0;
          if (tr.isTailTrack) upgradeValue += 0.95;
          else if (tr.hasCrossover) upgradeValue += 0.95;
          if (tr.trackCount === 3) upgradeValue += 1.8 + (onStn ? 1.4 : 0);
          else if (tr.trackCount === 4) upgradeValue += 3.4 + (onStn ? 2.6 : 0);

          const redevSalvage =
            tr.id === 'track_sc_mixed' && tr.tier === 0
              ? handleMixedTrackDemolishInRedevelopment(st, tx, ty, baseTileCost)
              : null;
          if (redevSalvage) {
            refundedM += redevSalvage.refundAmount + upgradeValue * 0.5;
            if (redevSalvage.extraMessage) redevSalvageNote = redevSalvage.extraMessage;
          } else {
            refundedM += (baseTileCost + upgradeValue) * 0.5;
          }
        }
        return false;
      }
      return true;
    });

    st.safetyIslands = st.safetyIslands.filter((i) => {
      if (i.x === tx && i.y === ty) {
        if (isPaidInfra(i)) refundedM += (INFRA_SPECS.streetcar_island.cost || 0.35) * 0.5;
        return false;
      }
      return true;
    });

    st.loops = st.loops.filter((l) => {
      const lTier = l.tier ?? 0;
      const lTiles = l.tiles && l.tiles.length > 0 ? l.tiles : [{ x: l.x, y: l.y }];
      const hits = lTiles.some((lt) => lt.x === tx && lt.y === ty);
      if (hits && (viewTier === null || lTier === viewTier)) {
        if (isPaidInfra(l)) {
          const unitCost =
            lTier === 1
              ? 1.45
              : l.shape === '1x2'
              ? +(INFRA_SPECS.loop_turn.cost! * 1.4).toFixed(2)
              : INFRA_SPECS.loop_turn.cost || 0.85;
          refundedM += unitCost * 0.5;
        }
        return false;
      }
      return true;
    });

    st.parkRides = st.parkRides.filter((p) => {
      if (p.x === tx && p.y === ty) {
        if (isPaidInfra(p)) refundedM += (INFRA_SPECS.park_ride.cost || 1.9) * 0.5;
        return false;
      }
      return true;
    });

    st.kissRides = (st.kissRides || []).filter((kr) => {
      if (kr.x === tx && kr.y === ty) {
        if (isPaidInfra(kr)) refundedM += (INFRA_SPECS.kiss_ride.cost || TERMINAL_KR_COST) * 0.5;
        return false;
      }
      return true;
    });

    for (const s of st.stations) {
      if (s.bikeHubTile && s.bikeHubTile.x === tx && s.bikeHubTile.y === ty) {
        s.bikeHubTile = null;
        bikeHubRemoved = true;
        refundedM += (INFRA_SPECS.bike_hub.cost || 0.45) * 0.5;
      }
    }

    const btIdx = (st.busTerminals || []).findIndex((bt) =>
      bt.tiles.some((t) => t.x === tx && t.y === ty)
    );
    if (btIdx >= 0) {
      const bt = st.busTerminals[btIdx];
      const bayUnitCost =
        bt.mode === 'streetcar' ? STREETCAR_TERMINAL_BAY_COST : TERMINAL_BAY_COST;
      const k = tileKey(tx, ty);
      const remTiles = bt.tiles.filter((t) => tileKey(t.x, t.y) !== k);
      if (remTiles.length === 0) {
        if (isPaidInfra(bt)) {
          const stSet = new Set((bt.stationTiles || []).map((t) => tileKey(t.x, t.y)));
          const krSet = new Set((bt.kissAndRideTiles || []).map((t) => tileKey(t.x, t.y)));
          for (const t of bt.tiles) {
            const tk = tileKey(t.x, t.y);
            refundedM +=
              (stSet.has(tk)
                ? TERMINAL_STATION_LINK_COST
                : krSet.has(tk)
                ? TERMINAL_KR_COST
                : bayUnitCost) * 0.5;
          }
        }
        st.busTerminals.splice(btIdx, 1);
      } else if (!areTiles8Contiguous(remTiles)) {
        showToast('Demolish outer/threshold tiles first so the terminal stays contiguous.');
        return true;
      } else {
        const wasSt = (bt.stationTiles || []).some((t) => tileKey(t.x, t.y) === k);
        const wasKr = (bt.kissAndRideTiles || []).some((t) => tileKey(t.x, t.y) === k);
        if (isPaidInfra(bt)) {
          refundedM +=
            (wasSt
              ? TERMINAL_STATION_LINK_COST
              : wasKr
              ? TERMINAL_KR_COST
              : bayUnitCost) * 0.5;
        }
        bt.tiles = remTiles;
        bt.stationTiles = (bt.stationTiles || []).filter((t) => tileKey(t.x, t.y) !== k);
        bt.kissAndRideTiles = (bt.kissAndRideTiles || []).filter((t) => tileKey(t.x, t.y) !== k);
        let thresholdBroken = false;
        if (bt.entrance && bt.entrance.x === tx && bt.entrance.y === ty) {
          bt.entrance = undefined;
          bt.incomplete = true;
          thresholdBroken = true;
        }
        if (bt.exit && bt.exit.x === tx && bt.exit.y === ty) {
          bt.exit = undefined;
          bt.incomplete = true;
          thresholdBroken = true;
        }
        if (thresholdBroken) {
          showToast(
            `Threshold demolished (+$${refundedM.toFixed(2)}M)—tap terminal & Rebuild Entrance/Exit.`
          );
          if (st.gameMode === 'budget' && refundedM > 0) {
            st.treasury += refundedM;
            recordLedgerEntry(st, 'infra', 'Demolish Terminal Tile (50%)', refundedM);
          }
          recomputeAccessibilityAndDemand(st);
          syncHud();
          return true;
        }
      }
    }

    const removedAny =
      refundedM > 0 ||
      trBefore !== st.tracks.length ||
      btIdx >= 0 ||
      depIdx >= 0 ||
      stIdx >= 0 ||
      porIdx >= 0 ||
      islandsBefore !== st.safetyIslands.length ||
      loopsBefore !== st.loops.length ||
      parkRidesBefore !== st.parkRides.length ||
      kissRidesBefore !== (st.kissRides || []).length ||
      bikeHubRemoved;

    if (removedAny) {
      if (st.gameMode === 'budget' && refundedM > 0) {
        st.treasury += refundedM;
        recordLedgerEntry(st, 'infra', 'Demolish Salvage', refundedM);
      }
      recomputeAccessibilityAndDemand(st);
      syncHud();
      showToast(
        redevSalvageNote
          ? redevSalvageNote
          : refundedM > 0
          ? `Demolished (+$${refundedM.toFixed(2)}M Salvage)`
          : 'Draft demolished'
      );
    }
    return true;
  }

  return false;
}
