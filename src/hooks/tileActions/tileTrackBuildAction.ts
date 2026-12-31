import {
  DEPOT_SPECS,
  INFRA_SPECS,
  isDividedTwoTileRoadTier,
  isStreetcarForbiddenRoadTier,
} from '../../types/game';
import { idxOf, inBounds } from '../../engine/cityGenerator';
import { checkAirportClearway } from '../../engine/city/airportGen';
import { isAtGradeRegionalCrossingTile } from '../../engine/city/roadAndCrossingHelpers';
import {
  canPlaceMixedStreetcarAt,
  computeStreetcarStretchPath,
  getArterialTwinTile,
} from '../../engine/pathfinding';
import { getRedevelopmentTrackCost } from '../../engine/redevelopment';
import {
  recomputeAccessibilityAndDemand,
  recordLedgerEntry,
} from '../../engine/simulation';
import {
  findTrackWideningSpan,
  getAnchorConstraint,
  isFreeformCurvedSpec,
  planCurvedCorridor,
  snapCurvedWaypointTile,
} from '../../engine/trackCurves';
import { TileToolContext } from './tileActionTypes';

export function handleTrackBuildAndUpgradeTool(ctx: TileToolContext): boolean {
  const {
    st,
    tool,
    tx,
    ty,
    ti,
    isSweep,
    draftProj,
    isDraft,
    draftFields,
    activeElevationView,
    activeDraftPhaseIdx,
    activeToolRef,
    lastTrackTapRef,
    setActiveTool,
    chargeCapital,
    showToast,
    syncHud,
  } = ctx;

  // Build Track (Streetcar on-road/stretch/double-tap OR Freeform Curved Corridor Waypoint Alignment)
  if (tool.kind === 'build_track') {
    const spec = INFRA_SPECS[tool.specId];
    if (!spec || spec.tier === undefined || !spec.mode || !spec.costPerTile || !spec.speed) return true;

    const useCurvedCorridorMode =
      isFreeformCurvedSpec(tool.specId) &&
      !(
        tool.specId === 'track_sc_row' &&
        !(tool.waypoints && tool.waypoints.length > 0) &&
        isSweep &&
        st.roadTierArr[ti] > 0
      );

    if (useCurvedCorridorMode) {
      const snapped = snapCurvedWaypointTile(st, tx, ty, spec.tier, spec.mode);
      const wxPt = snapped.x;
      const wyPt = snapped.y;
      const prevWps = tool.waypoints || [];
      const lastWp = prevWps[prevWps.length - 1];
      if (lastWp && lastWp.x === wxPt && lastWp.y === wyPt) return true;

      let nextWps = [...prevWps];
      if (prevWps.length === 0) {
        const anchor = getAnchorConstraint(st, wxPt, wyPt, spec.tier, spec.mode);
        if (anchor?.isPlatformSideBlocked) {
          showToast(`Tap a short end (or abutting tile) of ${anchor.stationName || 'station'} instead of the middle side.`);
        } else if (anchor?.isStationEnd) {
          showToast(
            anchor.isAbuttingStationShortEdge
              ? `Affixed straight throat to ${anchor.stationName || 'station'} short edge — tap next point.`
              : `Locked tangent to ${anchor.stationName || 'station'} platform end — tap next curve point or end.`
          );
        } else if (anchor?.isBranchJoint) {
          showToast('Locked tangential branch/continuation onto existing track — tap next point.');
        } else {
          showToast('Start point set — tap or hold-slide Pin #2, then Confirm.');
        }
      } else {
        // When chaining past a 3x1 station, auto-select the far short end facing the new waypoint
        if (lastWp) {
          for (const stn of st.stations) {
            const plat = (stn.platforms || []).find(
              (p) =>
                p.tier === spec.tier &&
                p.tiles.length >= 2 &&
                p.tiles.some((pt) => pt.x === lastWp.x && pt.y === lastWp.y)
            );
            if (!plat) continue;
            const endA = plat.tiles[0];
            const endB = plat.tiles[plat.tiles.length - 1];
            const dA = Math.hypot(wxPt - endA.x, wyPt - endA.y);
            const dB = Math.hypot(wxPt - endB.x, wyPt - endB.y);
            const farEnd = dA <= dB ? endA : endB;
            if (farEnd.x !== lastWp.x || farEnd.y !== lastWp.y) {
              const distFromFar = Math.hypot(wxPt - farEnd.x, wyPt - farEnd.y);
              const distFromPrev = Math.hypot(wxPt - lastWp.x, wyPt - lastWp.y);
              if (distFromFar < distFromPrev - 0.5) {
                nextWps = [...nextWps.slice(0, -1), { x: farEnd.x, y: farEnd.y }];
              }
            }
            break;
          }
        }
        const plan = planCurvedCorridor(
          st,
          tool.specId,
          [...nextWps, { x: wxPt, y: wyPt }],
          tool.rrCrossingMode ?? 'overpass'
        );
        if (!plan.valid && plan.reason) {
          showToast(plan.reason);
        }
      }
      setActiveTool({
        ...tool,
        waypoints: [...nextWps, { x: wxPt, y: wyPt }],
      });
      return true;
    }

    const canPlaceCell = (cx: number, cy: number): boolean => {
      const cti = idxOf(cx, cy);
      if (!inBounds(cx, cy)) return false;
      if (spec.tier! >= 0 && st.zoneArr[cti] === 0 && spec.tier === 0) {
        return false;
      }
      if (checkAirportClearway(st, cx, cy, { tier: spec.tier!, kind: 'track' }).blocked) {
        return false;
      }
      if (tool.specId === 'track_sub_grade' && st.roadTierArr[cti] > 0) {
        return false;
      }
      if (tool.specId === 'track_lrt_grade_row' && st.roadTierArr[cti] > 0) {
        return false;
      }
      if (
        tool.specId === 'track_sc_mixed' &&
        !canPlaceMixedStreetcarAt(st, cx, cy)
      ) {
        return false;
      }
      if (
        tool.specId === 'track_sc_row' &&
        st.roadTierArr[cti] > 0 &&
        isAtGradeRegionalCrossingTile(st, cx, cy)
      ) {
        return false;
      }
      const hitDepot = st.depots.find(
        (d) => cx >= d.x && cx < d.x + d.w && cy >= d.y && cy < d.y + d.h
      );
      if (hitDepot) {
        const depCat = DEPOT_SPECS[hitDepot.specId]?.category;
        const depotCompat =
          (spec.mode === 'subway' && depCat === 'subway') ||
          ((spec.mode === 'streetcar' || spec.mode === 'lrt') &&
            (depCat === 'streetcar' || depCat === 'lrt'));
        if (!depotCompat) {
          return false;
        }
      }
      return true;
    };

    const addTrackTileSafe = (
      ax: number,
      ay: number,
      batchTiles: { x: number; y: number; tier: number; mode: typeof spec.mode }[],
      costAcc: { total: number },
      labelSuffix = ''
    ): boolean => {
      if (!canPlaceCell(ax, ay)) return false;
      const existsHere = st.tracks.some(
        (t) => t.x === ax && t.y === ay && t.tier === spec.tier && t.mode === spec.mode
      );
      if (existsHere) return false;
      if (!isDraft) {
        const tileCost = getRedevelopmentTrackCost(st, ax, ay, spec.costPerTile!);
        if (!chargeCapital(st, tileCost, 'infra', `${spec.name}${labelSuffix}`)) {
          return false;
        }
        costAcc.total = +(costAcc.total + tileCost).toFixed(2);
      }
      st.tracks.push({
        x: ax,
        y: ay,
        mode: spec.mode!,
        tier: spec.tier!,
        speed: spec.speed!,
        id: spec.id,
        builtDay: st.day,
        ...draftFields,
      });
      batchTiles.push({ x: ax, y: ay, tier: spec.tier!, mode: spec.mode! });
      return true;
    };

    const hasSameTrackAt = (qx: number, qy: number) =>
      inBounds(qx, qy) &&
      st.tracks.some((t) => t.x === qx && t.y === qy && t.tier === spec.tier && t.mode === spec.mode);

    const find2x2ArterialBox = (bx: number, by: number): { ix: number; iy: number } | null => {
      if (!inBounds(bx, by)) return null;
      const isBoxTile = (tx: number, ty: number) => {
        if (!inBounds(tx, ty)) return false;
        const idx = idxOf(tx, ty);
        const rt = st.roadTierArr[idx];
        return isDividedTwoTileRoadTier(rt) && st.roadAxisArr[idx] === 'X';
      };
      if (!isBoxTile(bx, by)) return null;
      for (const ox of [bx - 1, bx]) {
        for (const oy of [by - 1, by]) {
          if (
            isBoxTile(ox, oy) &&
            isBoxTile(ox + 1, oy) &&
            isBoxTile(ox, oy + 1) &&
            isBoxTile(ox + 1, oy + 1)
          ) {
            return { ix: ox, iy: oy };
          }
        }
      }
      return null;
    };

    const complete2x2ArterialJunctionIfTurning = (
      bx: number,
      by: number,
      batchTiles: { x: number; y: number; tier: number; mode: typeof spec.mode }[],
      costAcc: { total: number },
      hints: { dx: number; dy: number }[] = []
    ) => {
      if (tool.specId !== 'track_sc_mixed' && tool.specId !== 'track_sc_row') return;
      const box = find2x2ArterialBox(bx, by);
      if (!box) return;
      const { ix, iy } = box;
      const touchesHoriz =
        hints.some((h) => h.dx !== 0) ||
        hasSameTrackAt(ix - 1, iy) ||
        hasSameTrackAt(ix - 1, iy + 1) ||
        hasSameTrackAt(ix + 2, iy) ||
        hasSameTrackAt(ix + 2, iy + 1);
      const touchesVert =
        hints.some((h) => h.dy !== 0) ||
        hasSameTrackAt(ix, iy - 1) ||
        hasSameTrackAt(ix + 1, iy - 1) ||
        hasSameTrackAt(ix, iy + 2) ||
        hasSameTrackAt(ix + 1, iy + 2);
      if (!touchesHoriz || !touchesVert) return;

      for (const [qx, qy] of [
        [ix, iy],
        [ix + 1, iy],
        [ix, iy + 1],
        [ix + 1, iy + 1],
      ]) {
        const qti = idxOf(qx, qy);
        if (st.zoneArr[qti] !== 0 && !isAtGradeRegionalCrossingTile(st, qx, qy)) {
          addTrackTileSafe(qx, qy, batchTiles, costAcc, ' (Intersection 2-Way)');
        }
      }
    };

    const placeTrackCellWithTwin = (
      cx: number,
      cy: number,
      batchTiles: { x: number; y: number; tier: number; mode: typeof spec.mode }[],
      costAcc: { total: number },
      travelHints: { dx: number; dy: number }[] = []
    ): boolean => {
      if (!canPlaceCell(cx, cy)) return false;

      const addedPrimary = addTrackTileSafe(cx, cy, batchTiles, costAcc);

      if (tool.specId === 'track_sc_mixed' || tool.specId === 'track_sc_row') {
        const combinedHints = [...travelHints];
        if (hasSameTrackAt(cx - 1, cy) || hasSameTrackAt(cx + 1, cy)) {
          combinedHints.push({ dx: 1, dy: 0 });
        }
        if (hasSameTrackAt(cx, cy - 1) || hasSameTrackAt(cx, cy + 1)) {
          combinedHints.push({ dx: 0, dy: 1 });
        }

        const seenTwins = new Set<string>();
        const tryTwin = (dx: number, dy: number) => {
          const twin = getArterialTwinTile(st, cx, cy, dx, dy);
          if (!twin) return;
          const tk = `${twin.x},${twin.y}`;
          if (seenTwins.has(tk)) return;
          seenTwins.add(tk);
          const twinTi = idxOf(twin.x, twin.y);
          const twinInDepot = st.depots.some(
            (d) => twin.x >= d.x && twin.x < d.x + d.w && twin.y >= d.y && twin.y < d.y + d.h
          );
          if (
            !twinInDepot &&
            st.zoneArr[twinTi] !== 0 &&
            !isAtGradeRegionalCrossingTile(st, twin.x, twin.y)
          ) {
            addTrackTileSafe(twin.x, twin.y, batchTiles, costAcc, ' (Opposite Median Track)');
          }
        };

        tryTwin(0, 0);
        for (const h of combinedHints) {
          tryTwin(h.dx, h.dy);
        }
        complete2x2ArterialJunctionIfTurning(cx, cy, batchTiles, costAcc, combinedHints);
      }
      return addedPrimary;
    };

    // Point-to-Point Track Stretch Mode (continuous chaining)
    if (tool.stretchMode && !isSweep) {
      if (tool.stretchStart && tool.stretchStart.x === tx && tool.stretchStart.y === ty) {
        const nextTool = { ...tool, stretchStart: null };
        activeToolRef.current = nextTool;
        setActiveTool(nextTool);
        showToast('Stretch anchor detached — tap new start tile.');
        return true;
      }
      if (spec.tier >= 0 && st.zoneArr[ti] === 0 && spec.tier === 0) {
        showToast('Surface track cannot be laid directly over deep water.');
        return true;
      }
      const stretchCw = checkAirportClearway(st, tx, ty, { tier: spec.tier, kind: 'track' });
      if (stretchCw.blocked) {
        showToast(stretchCw.reason || 'Blocked by Airport Runway Clearway.');
        return true;
      }
      if (tool.specId === 'track_lrt_grade_row' && st.roadTierArr[ti] > 0) {
        showToast('Closed-ROW Surface LRT/ICTS cannot cross surface roads at grade.');
        return true;
      }
      if (tool.specId === 'track_sc_mixed' && !canPlaceMixedStreetcarAt(st, tx, ty)) {
        const blockTier = st.roadTierArr[ti];
        showToast(
          isAtGradeRegionalCrossingTile(st, tx, ty)
            ? 'Cannot lay rail tracks across an at-grade RR level crossing — use a grade-separated road crossing or build an off-street Overpass/Underpass.'
            : blockTier === 5 && st.roadGradeArr[ti] !== 1 && st.roadGradeArr[ti] !== 2
            ? 'Mixed-traffic streetcars cannot run on highways — they may only cross highways along a surface road Overpass (< 70 km/h).'
            : isStreetcarForbiddenRoadTier(blockTier)
            ? 'Mixed-traffic streetcars are prohibited on roads with >= 70 km/h speed limits (Highways & County Roads). Use Dedicated LRT ROW or cross perpendicular at a signalized intersection.'
            : 'Mixed-traffic track must stay on surface roads unless connecting to a Loop, Terminal, Surface Station, Carhouse, or Dedicated ROW.'
        );
        return true;
      }
      if (!tool.stretchStart) {
        const nextTool = { ...tool, stretchStart: { x: tx, y: ty } };
        activeToolRef.current = nextTool;
        setActiveTool(nextTool);
        showToast('Point-to-point start locked — tap next point along street/corridor.');
        return true;
      }

      const pathTiles = computeStreetcarStretchPath(st, tool.stretchStart, { x: tx, y: ty }, tool.specId);
      if (pathTiles.length === 0) {
        let diagMsg = 'No legal street/track stretch path between those tiles.';
        const steps = Math.max(Math.abs(tx - tool.stretchStart.x), Math.abs(ty - tool.stretchStart.y));
        for (let s = 1; s < steps; s++) {
          const sx = Math.round(tool.stretchStart.x + ((tx - tool.stretchStart.x) * s) / steps);
          const sy = Math.round(tool.stretchStart.y + ((ty - tool.stretchStart.y) * s) / steps);
          const cwMid = checkAirportClearway(st, sx, sy, { tier: spec.tier, kind: 'track' });
          if (cwMid.blocked) {
            diagMsg = cwMid.reason || 'Stretch path blocked by Airport Runway Clearway.';
            break;
          }
          if (isAtGradeRegionalCrossingTile(st, sx, sy)) {
            diagMsg =
              'Stretch path crosses an at-grade RR level crossing — route around or build a grade separation.';
            break;
          }
        }
        showToast(diagMsg);
        return true;
      }

      const batchTiles: { x: number; y: number; tier: number; mode: typeof spec.mode }[] = [];
      const costAcc = { total: 0 };
      for (let i = 0; i < pathTiles.length; i++) {
        const pt = pathTiles[i];
        const hints: { dx: number; dy: number }[] = [];
        if (i > 0) {
          hints.push({
            dx: Math.sign(pt.x - pathTiles[i - 1].x),
            dy: Math.sign(pt.y - pathTiles[i - 1].y),
          });
        }
        if (i + 1 < pathTiles.length) {
          hints.push({
            dx: Math.sign(pathTiles[i + 1].x - pt.x),
            dy: Math.sign(pathTiles[i + 1].y - pt.y),
          });
        }
        placeTrackCellWithTwin(pt.x, pt.y, batchTiles, costAcc, hints);
      }

      const nextUndo =
        batchTiles.length > 0
          ? [...(tool.undoStack || []).slice(-39), { tiles: batchTiles, costPaid: costAcc.total }]
          : tool.undoStack;
      const nextTool = { ...tool, stretchStart: { x: tx, y: ty }, undoStack: nextUndo };
      activeToolRef.current = nextTool;
      setActiveTool(nextTool);
      syncHud();
      showToast(
        batchTiles.length > 0
          ? `Laid ${batchTiles.length} track tile(s)${
              costAcc.total > 0 ? ` ($${costAcc.total.toFixed(2)}M)` : ''
            } · Tap next point to extend.`
          : 'Point advanced along existing track · Tap next point to extend.'
      );
      return true;
    }

    if (spec.tier >= 0 && st.zoneArr[ti] === 0 && spec.tier === 0) {
      if (!isSweep) showToast('Surface track cannot be laid directly over deep water.');
      return true;
    }
    const tapCw = checkAirportClearway(st, tx, ty, { tier: spec.tier, kind: 'track' });
    if (tapCw.blocked) {
      if (!isSweep) showToast(tapCw.reason || 'Blocked by Airport Runway Clearway.');
      return true;
    }
    if (tool.specId === 'track_sub_grade' && st.roadTierArr[ti] > 0) {
      if (!isSweep) {
        showToast(
          'Closed-ROW Heavy Rail cannot cross surface roads at grade—use a 0 ↔ -1 Portal or Elevated viaduct.'
        );
      }
      return true;
    }
    if (tool.specId === 'track_lrt_grade_row' && st.roadTierArr[ti] > 0) {
      if (!isSweep) {
        showToast(
          'Closed-ROW Surface LRT/ICTS cannot cross surface roads at grade—use Dedicated ROW, Portal, or Elevated viaduct.'
        );
      }
      return true;
    }
    if (
      tool.specId === 'track_sc_mixed' &&
      !canPlaceMixedStreetcarAt(st, tx, ty)
    ) {
      if (!isSweep) {
        const blockTier = st.roadTierArr[ti];
        showToast(
          isAtGradeRegionalCrossingTile(st, tx, ty)
            ? 'Cannot lay rail tracks across an at-grade RR level crossing — use a grade-separated road crossing or build an off-street Overpass/Underpass.'
            : blockTier === 5 && st.roadGradeArr[ti] !== 1 && st.roadGradeArr[ti] !== 2
            ? 'Mixed-traffic streetcars cannot run on highways — they may only cross highways along a surface road Overpass (< 70 km/h).'
            : isStreetcarForbiddenRoadTier(blockTier)
            ? 'Mixed-traffic streetcars are prohibited on roads with >= 70 km/h speed limits (Highways & County Roads). Use Dedicated LRT ROW or cross perpendicular at a signalized intersection.'
            : 'Mixed-traffic track must stay on surface roads unless connecting to a Loop, Terminal, Surface Station, Carhouse, or Dedicated ROW.'
        );
      }
      return true;
    }
    const tappedDepot = st.depots.find(
      (d) => tx >= d.x && tx < d.x + d.w && ty >= d.y && ty < d.y + d.h
    );
    if (tappedDepot) {
      const depCat = DEPOT_SPECS[tappedDepot.specId]?.category;
      const depotCompat =
        (spec.mode === 'subway' && depCat === 'subway') ||
        ((spec.mode === 'streetcar' || spec.mode === 'lrt') &&
          (depCat === 'streetcar' || depCat === 'lrt'));
      if (!depotCompat) {
        if (!isSweep) {
          showToast(
            depCat === 'bus'
              ? 'Rail track cannot enter a Bus Garage parcel.'
              : `Incompatible with ${tappedDepot.name} (${depCat?.toUpperCase()} yard).`
          );
        }
        return true;
      }
    }

    const existingTrIdx = st.tracks.findIndex(
      (t) => t.x === tx && t.y === ty && t.tier === spec.tier && t.mode === spec.mode
    );
    if (existingTrIdx >= 0) {
      if (!isSweep) {
        const now = performance.now();
        const key = `${tx},${ty}:${spec.tier}:${spec.mode}`;
        if (now - lastTrackTapRef.current.time < 380 && lastTrackTapRef.current.key === key) {
          lastTrackTapRef.current = { time: 0, key: '' };
          const remTr = st.tracks[existingTrIdx];
          const wasPaid = !remTr.isBlueprint && remTr.constructionState !== 'draft';
          st.tracks.splice(existingTrIdx, 1);
          if (wasPaid) {
            const refundAmt = getRedevelopmentTrackCost(st, tx, ty, spec.costPerTile!);
            if (st.gameMode === 'budget') st.treasury += refundAmt;
            recordLedgerEntry(st, 'infra', `Erase ${spec.name} (100% Refund)`, refundAmt);
            recomputeAccessibilityAndDemand(st);
          }
          syncHud();
          showToast(
            `Erased track tile${
              wasPaid
                ? ` (+$${getRedevelopmentTrackCost(st, tx, ty, spec.costPerTile!).toFixed(2)}M refund)`
                : ''
            }.`
          );
        } else {
          lastTrackTapRef.current = { time: now, key };
        }
      }
      return true;
    }

    lastTrackTapRef.current = { time: 0, key: '' };
    const batchTiles: { x: number; y: number; tier: number; mode: typeof spec.mode }[] = [];
    const costAcc = { total: 0 };
    placeTrackCellWithTwin(tx, ty, batchTiles, costAcc);
    if (batchTiles.length > 0) {
      const nextUndo = [
        ...(tool.undoStack || []).slice(-39),
        { tiles: batchTiles, costPaid: costAcc.total },
      ];
      const nextTool = { ...tool, undoStack: nextUndo };
      activeToolRef.current = nextTool;
      setActiveTool(nextTool);
    }
    syncHud();
    return true;
  }

  // Position Portal / Ramp Ghost
  if (tool.kind === 'build_portal' || tool.kind === 'build_ramp') {
    setActiveTool({ ...tool, ghostX: tx, ghostY: ty });
    return true;
  }

  // Upgrade Rail Track: Crossovers, Tail Tracks & 3/4-Track Express Corridors
  if (tool.kind === 'upgrade_track') {
    const viewTier = activeElevationView === 'all' ? null : Number(activeElevationView);
    const matchingTracks = st.tracks.filter(
      (t) => t.x === tx && t.y === ty && (viewTier === null || t.tier === viewTier)
    );
    const targetTr = matchingTracks[0] || null;

    if (tool.specId === 'upgrade_crossover') {
      if (!targetTr) {
        showToast('Tap directly on rail track (at active depth tier) to install a Crossover.');
        return true;
      }
      if (
        targetTr.hasCrossover ||
        targetTr.crossoverBlueprint ||
        targetTr.upgradeConstructionState === 'draft' ||
        targetTr.upgradeConstructionState === 'under_construction'
      ) {
        showToast('This track tile already has a Crossover Switch.');
        return true;
      }
      const cost = INFRA_SPECS.upgrade_crossover.cost || 0.95;
      if (draftProj) {
        targetTr.crossoverBlueprint = true;
        targetTr.upgradeBlueprintCost = (targetTr.upgradeBlueprintCost || 0) + cost;
        targetTr.upgradeProjectId = draftProj.id;
        targetTr.upgradePhaseIdx = activeDraftPhaseIdx;
        targetTr.upgradeConstructionState = 'draft';
      } else {
        if (!chargeCapital(st, cost, 'infra', 'Install Crossover Switch (✕)')) return true;
        targetTr.hasCrossover = true;
      }
      syncHud();
      if (!isSweep) showToast(`Crossover Switch (✕) ${isDraft ? 'drafted' : 'installed'}.`);
      return true;
    }

    if (tool.specId === 'upgrade_tail_track') {
      if (targetTr) {
        if (
          targetTr.isTailTrack ||
          targetTr.tailBlueprint ||
          targetTr.upgradeConstructionState === 'draft' ||
          targetTr.upgradeConstructionState === 'under_construction'
        ) {
          showToast('This track tile is already marked as a Tail / Pocket Track.');
          return true;
        }
        const cost = 0.95;
        if (draftProj) {
          targetTr.tailBlueprint = true;
          targetTr.crossoverBlueprint = true;
          targetTr.upgradeBlueprintCost = (targetTr.upgradeBlueprintCost || 0) + cost;
          targetTr.upgradeProjectId = draftProj.id;
          targetTr.upgradePhaseIdx = activeDraftPhaseIdx;
          targetTr.upgradeConstructionState = 'draft';
        } else {
          if (!chargeCapital(st, cost, 'infra', 'Upgrade Tail / Pocket Track (Auto-✕)')) return true;
          targetTr.isTailTrack = true;
          targetTr.hasCrossover = true;
        }
        syncHud();
        showToast(
          `${isDraft ? 'Drafted' : 'Upgraded'} Tail / Pocket Track (with auto Crossover).`
        );
        return true;
      }

      const adjTr = st.tracks.find(
        (t) =>
          Math.abs(t.x - tx) + Math.abs(t.y - ty) === 1 &&
          (viewTier === null || t.tier === viewTier)
      );
      if (!adjTr) {
        showToast('Tap on an existing rail track or an adjacent tile to place a Tail Track stub.');
        return true;
      }
      if (adjTr.tier === 0 && st.zoneArr[ti] === 0) {
        showToast('Surface tail track cannot sit over deep water.');
        return true;
      }
      const tailCw = checkAirportClearway(st, tx, ty, { tier: adjTr.tier, kind: 'track' });
      if (tailCw.blocked) {
        showToast(tailCw.reason || 'Blocked by Airport Runway Clearway.');
        return true;
      }
      if (adjTr.id === 'track_sub_grade' && st.roadTierArr[ti] > 0) {
        showToast('Closed-ROW metro tail track cannot cross surface roads at grade.');
        return true;
      }
      if (
        st.depots.some(
          (d) => tx >= d.x && tx < d.x + d.w && ty >= d.y && ty < d.y + d.h
        )
      ) {
        showToast('Place tail tracks outside depot parcels.');
        return true;
      }
      const cost = INFRA_SPECS.upgrade_tail_track.cost || 1.65;
      if (!isDraft && !chargeCapital(st, cost, 'infra', 'Build Tail / Pocket Track Stub')) {
        return true;
      }
      st.tracks.push({
        x: tx,
        y: ty,
        mode: adjTr.mode,
        tier: adjTr.tier,
        speed: adjTr.speed,
        id: adjTr.id,
        trackCount: 2,
        hasCrossover: true,
        isTailTrack: true,
        ...draftFields,
      });
      syncHud();
      showToast(`${isDraft ? 'Drafted' : 'Built'} Tail / Pocket Track stub (auto Crossover & extendable).`);
      return true;
    }

    if (!targetTr) {
      showToast('Tap existing rail track at the active elevation tier.');
      return true;
    }
    const targetCount: 3 | 4 = tool.specId === 'upgrade_3track' ? 3 : 4;
    if (!tool.spanStart) {
      setActiveTool({ ...tool, spanStart: { x: tx, y: ty }, spanEnd: undefined });
      showToast(`Start point set for ${targetCount}-Track widening — tap End tile along corridor.`);
      return true;
    }
    const spanCheck = findTrackWideningSpan(
      st,
      tool.spanStart,
      { x: tx, y: ty },
      targetCount,
      targetTr.tier
    );
    if (!spanCheck.valid && spanCheck.reason) {
      showToast(spanCheck.reason);
    } else {
      showToast(
        `Highlighted ${spanCheck.upgradeableTiles.length} track tile(s) ($${spanCheck.costBreakdown.total.toFixed(
          2
        )}M) — Confirm below.`
      );
    }
    setActiveTool({ ...tool, spanEnd: { x: tx, y: ty } });
    return true;
  }

  return false;
}
