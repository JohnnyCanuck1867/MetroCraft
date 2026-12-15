import {
  DEPOT_SPECS,
  DIRS_4,
  INFRA_SPECS,
  PlatformTier,
  StationPlatform,
  TileCoord,
  UndergroundTier,
  VEHICLE_SPECS,
  isConcessionRoadTier,
  isDividedTwoTileRoadTier,
  isStreetcarForbiddenRoadTier,
} from '../../types/game';
import { idxOf, inBounds } from '../../engine/cityGenerator';
import {
  isAtGradeRegionalCrossingTile,
  isNearAtGradeRegionalCrossing,
  isOnRegionalRailCrossingTile,
} from '../../engine/city/genHelpers';
import {
  canPlaceMixedStreetcarAt,
  computeStreetcarStretchPath,
  getArterialTwinTile,
  getStreetIntersectionName,
} from '../../engine/pathfinding';
import {
  getRedevelopmentTrackCost,
  handleMixedTrackDemolishInRedevelopment,
} from '../../engine/redevelopment';
import {
  rebuildLiveVehicles,
  recomputeAccessibilityAndDemand,
  recordLedgerEntry,
} from '../../engine/simulation';
import {
  buildPlatformTiles,
  computeStationBoxDeltaCost,
  findSuggestedPlatformPlacement,
  getStationsCoveringTile,
  getValidAnchorsForTier,
  validatePlatformPlacement,
  validatePlatformTilesInPlace,
} from '../../engine/stations';
import {
  areTiles8Contiguous,
  getBusTerminalAtTile,
  STREETCAR_TERMINAL_BAY_COST,
  TERMINAL_BAY_COST,
  TERMINAL_KR_COST,
  TERMINAL_STATION_LINK_COST,
  tileKey,
} from '../../engine/terminals';
import {
  findTrackWideningSpan,
  getAnchorConstraint,
  isFreeformCurvedSpec,
  planCurvedCorridor,
  snapCurvedWaypointTile,
} from '../../engine/trackCurves';
import { TileToolContext } from './tileActionTypes';

export function handleTrackAndStationTool(ctx: TileToolContext): boolean {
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
    rampDirIdx,
    activeToolRef,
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
        const plan = planCurvedCorridor(
          st,
          tool.specId,
          [...prevWps, { x: wxPt, y: wyPt }],
          tool.rrCrossingMode ?? 'overpass'
        );
        if (!plan.valid && plan.reason) {
          showToast(plan.reason);
        }
      }
      setActiveTool({
        ...tool,
        waypoints: [...prevWps, { x: wxPt, y: wyPt }],
      });
      return true;
    }

    const canPlaceCell = (cx: number, cy: number): boolean => {
      const cti = idxOf(cx, cy);
      if (!inBounds(cx, cy)) return false;
      if (spec.tier! >= 0 && st.zoneArr[cti] === 0 && spec.tier === 0) {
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
      if (tool.specId === 'track_lrt_grade_row' && st.roadTierArr[ti] > 0) {
        showToast('Closed-ROW Surface LRT/ICTS cannot cross surface roads at grade.');
        return true;
      }
      if (tool.specId === 'track_sc_mixed' && !canPlaceMixedStreetcarAt(st, tx, ty)) {
        const blockTier = st.roadTierArr[ti];
        showToast(
          isAtGradeRegionalCrossingTile(st, tx, ty)
            ? 'Cannot lay rail tracks across an at-grade RR level crossing — use a grade-separated road crossing or build an off-street Overpass/Underpass.'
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
        showToast('No legal street/track stretch path between those tiles.');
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
    st.safetyIslands.push({ x: tx, y: ty, tier: islTier, islandType, ...draftFields });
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
    st.loops.push({
      x: tx,
      y: ty,
      tier: loopTier,
      shape,
      orientation: ori,
      tiles: loopTiles,
      ...draftFields,
    });
    syncHud();
    if (!isSweep) {
      showToast(
        `${
          loopTier === 1
            ? 'Elevated (+1)'
            : shape === '1x2'
            ? `Compact 1×2 (${ori})`
            : 'Surface 1×1'
        } Turnaround Loop ${isDraft ? 'drafted' : 'placed'}.`
      );
    }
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
    const name = getStreetIntersectionName(st, tx, ty);
    st.stations.push({
      id: `stn_${Date.now()}_${tx}_${ty}`,
      x: tx,
      y: ty,
      name,
      tiers: [],
      aboveGroundPlatforms: [],
      platforms: [],
      shaftTiers: [],
      retailSpaces: [],
      washrooms: [],
      ...draftFields,
    });
    if (!isDraft) recomputeAccessibilityAndDemand(st);
    syncHud();
    showToast(`Built ${name} Station Shell (attach platforms from Rail tabs or tap to upgrade).`);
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
    const newName = getStreetIntersectionName(st, tx, ty);
    st.stations.push({
      id: `stn_${Date.now()}_${tx}_${ty}`,
      x: tx,
      y: ty,
      name: newName,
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
      retailSpaces: [],
      washrooms: [],
      ...draftFields,
    });
    if (!isDraft) recomputeAccessibilityAndDemand(st);
    syncHud();
    showToast(
      `Built ${newName} Tier ${platTier > 0 ? '+1' : '0'} 3×1 (${
        layout === 'island' ? 'Island' : 'Side'
      }) station. Tap station to move/rotate.`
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

    if (refundedM > 0 || trBefore !== st.tracks.length || btIdx >= 0) {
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
