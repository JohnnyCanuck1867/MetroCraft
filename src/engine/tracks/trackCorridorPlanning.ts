import {
  CorridorCostBreakdown,
  DEPOT_SPECS,
  DIRS_4,
  GRID_H,
  GameState,
  INFRA_SPECS,
  RrGuidewayCrossingMode,
  StationPlatform,
  TileCoord,
  TrackCorridor,
  TrackSegment,
  TrackSubLeg,
  TransitMode,
  VEHICLE_SPECS,
  VehicleSpec,
} from '../../types/game';
import { idxOf, inBounds } from '../cityGenerator';
import {
  isAtGradeRegionalCrossingTile,
  isOnRegionalRailCrossingTile,
} from '../city/genHelpers';
import { checkAirportClearway } from '../city/airportGen';
import { getStationsCoveringTile } from '../stations';
import { archiveMajorCorridorProject } from './projectArchiving';
import {
  TILE_METERS,
  buildSubLegsFromWaypoints,
  getAnchorConstraint,
  getVehicleCurveCompatibility,
  normAngleDiff,
  sampleSubLegPolyline,
} from './trackCurveGeometry';

export interface CorridorPlanResult {
  valid: boolean;
  reason?: string;
  specId: string;
  mode: TransitMode;
  tier: number;
  waypoints: { x: number; y: number }[];
  subLegs: TrackSubLeg[];
  tiles: TileCoord[];
  polyline: { x: number; y: number }[];
  totalLengthM: number;
  minRadiusM: number | null;
  civilMaxSpeed: number;
  costBreakdown: CorridorCostBreakdown;
  hasStationStartBell: boolean;
  hasStationEndBell: boolean;
  hasBranchConnection: boolean;
  demolishParkCount: number;
  demolishZoneCount: number;
  bridgeCount: number;
  underwaterBoreCount: number;
  rrCrossingMode: RrGuidewayCrossingMode;
  rrCrossingCount: number;
  rrCrossingTiles: TileCoord[];
  rrUnderpassTiles: TileCoord[];
}

export interface WideningSpanResult {
  valid: boolean;
  reason?: string;
  tier: number;
  targetCount: 3 | 4;
  tiles: TileCoord[];
  upgradeableTiles: TileCoord[];
  corridorIds: string[];
  costBreakdown: {
    trackUpgrade: number;
    stationPlatforms: number;
    bridges: number;
    total: number;
  };
}

export interface TrackTechSpecsInfo {
  track: TrackSegment;
  corridor: TrackCorridor | null;
  subLeg: TrackSubLeg | null;
  modeLabel: string;
  tierLabel: string;
  trackCount: 2 | 3 | 4;
  lengthM: number;
  minRadiusM: number | null;
  civilMaxSpeed: number;
  builtDay: number;
  ageYears: number;
  ageMonths: number;
  isViaductBridge: boolean;
  compatibleFleet: { spec: VehicleSpec; allowed: boolean; note: string }[];
}

export function isFreeformCurvedSpec(specId: string): boolean {
  return (
    specId === 'track_sc_row' ||
    specId === 'track_lrt_grade_row' ||
    specId === 'track_lrt_elev' ||
    specId === 'track_lrt_sub' ||
    specId === 'track_lrt_sub2' ||
    specId === 'track_sub_grade' ||
    specId === 'track_sub_elev' ||
    specId === 'track_sub_1' ||
    specId === 'track_sub_2' ||
    specId === 'track_sub_3'
  );
}

function isRiverChannelWater(gameState: GameState, tx: number, ty: number): boolean {
  const ti = idxOf(tx, ty);
  if (gameState.zoneArr[ti] !== 0) return false;
  // River ravine has opposing land banks within 6 tiles horizontally or vertically with higher terrain
  let leftLand = false;
  let rightLand = false;
  for (let d = 1; d <= 6; d++) {
    if (inBounds(tx - d, ty) && gameState.zoneArr[idxOf(tx - d, ty)] !== 0) leftLand = true;
    if (inBounds(tx + d, ty) && gameState.zoneArr[idxOf(tx + d, ty)] !== 0) rightLand = true;
  }
  if (leftLand && rightLand && ty < GRID_H - 30) return true;

  let topLand = false;
  let botLand = false;
  for (let d = 1; d <= 6; d++) {
    if (inBounds(tx, ty - d) && gameState.zoneArr[idxOf(tx, ty - d)] !== 0) topLand = true;
    if (inBounds(tx, ty + d) && gameState.zoneArr[idxOf(tx, ty + d)] !== 0) botLand = true;
  }
  return topLand && botLand && ty < GRID_H - 30;
}

function isHardObstacle(gameState: GameState, tx: number, ty: number, tier: number): boolean {
  if (!inBounds(tx, ty)) return true;

  // Underground tunnels avoid deep obstacles except going out of bounds
  if (tier < 0) return false;

  // Non-rail depots still block surface tracks; rail yards allow edge/interior lead-in track tiles
  if (
    gameState.depots.some(
      (d) =>
        d.specId.startsWith('bus') &&
        tx >= d.x &&
        tx < d.x + d.w &&
        ty >= d.y &&
        ty < d.y + d.h
    )
  ) {
    return true;
  }
  // Bus terminals block surface interior
  if (
    tier === 0 &&
    (gameState.busTerminals || []).some((bt) => bt.tiles.some((t) => t.x === tx && t.y === ty))
  ) {
    return true;
  }

  // Municipal POIs, Airport (+ graded clearways), University, Schools cannot be demolished at surface/elevated
  if (checkAirportClearway(gameState, tx, ty, { tier, kind: 'track' }).blocked) return true;
  if (gameState.universityComplex?.tiles.some((t) => t.x === tx && t.y === ty)) return true;
  if (
    (gameState.schools || []).some(
      (s) => tx >= s.rect.x && tx < s.rect.x + s.rect.w && ty >= s.rect.y && ty < s.rect.y + s.rect.h
    )
  ) {
    return true;
  }
  if (
    gameState.pois.some((p) => {
      if (p.type === 'port_harbour') return false;
      if (p.waterRect) {
        const wr = p.waterRect;
        if (tx >= wr.x && tx < wr.x + wr.w && ty >= wr.y && ty < wr.y + wr.h) return true;
      }
      return p.tiles?.length
        ? p.tiles.some((t) => t.x === tx && t.y === ty)
        : p.rect
        ? tx >= p.rect.x && tx < p.rect.x + p.rect.w && ty >= p.rect.y && ty < p.rect.y + p.rect.h
        : p.x === tx && p.y === ty;
    })
  ) {
    return true;
  }
  return false;
}

function isParkTile(gameState: GameState, tx: number, ty: number): boolean {
  const ti = idxOf(tx, ty);
  if (gameState.zoneArr[ti] === 5) return true;
  return Boolean(
    gameState.majorParks?.some(
      (mp) => tx >= mp.rect.x && tx < mp.rect.x + mp.rect.w && ty >= mp.rect.y && ty < mp.rect.y + mp.rect.h
    )
  );
}

/**
 * Rasterize continuous curve polyline into a strictly 4-connected orthogonal TileCoord path
 * so runCorridorAStar & railConnectivity traverse cleanly without diagonal gaps.
 */
function rasterizeSubLegsToTiles(
  subLegs: TrackSubLeg[],
  tier: number,
  gameState: GameState
): { tiles: TileCoord[]; polyline: { x: number; y: number }[] } {
  const polyline: { x: number; y: number }[] = [];
  const allTiles: TileCoord[] = [];
  const pushOrthTile = (tx: number, ty: number, legTiles: TileCoord[]) => {
    if (!inBounds(tx, ty)) return;
    if (allTiles.length === 0) {
      const t = { x: tx, y: ty, tier };
      allTiles.push(t);
      legTiles.push(t);
      return;
    }
    const prev = allTiles[allTiles.length - 1];
    if (prev.x === tx && prev.y === ty) return;

    // Step orth bridge if diagonal jump or gap > 1
    let cx = prev.x;
    let cy = prev.y;
    let guard = 0;
    while ((cx !== tx || cy !== ty) && guard < 16) {
      guard++;
      const remX = tx - cx;
      const remY = ty - cy;
      if (remX !== 0 && remY !== 0) {
        // Choose corner bridge avoiding non-demolishable POI if possible
        const c1 = { x: cx + Math.sign(remX), y: cy };
        const c2 = { x: cx, y: cy + Math.sign(remY) };
        const b1 = isHardObstacle(gameState, c1.x, c1.y, tier);
        const b2 = isHardObstacle(gameState, c2.x, c2.y, tier);
        if (!b1 || b2) cx = c1.x;
        else cy = c2.y;
      } else if (remX !== 0) {
        cx += Math.sign(remX);
      } else {
        cy += Math.sign(remY);
      }
      const stepTile = { x: cx, y: cy, tier };
      allTiles.push(stepTile);
      legTiles.push(stepTile);
    }
  };

  for (const leg of subLegs) {
    const legPts = sampleSubLegPolyline(leg, 0.16);
    const legTiles: TileCoord[] = [];
    for (let i = 0; i < legPts.length; i++) {
      const pt = legPts[i];
      if (polyline.length === 0 || i > 0) polyline.push(pt);
      pushOrthTile(Math.floor(pt.x), Math.floor(pt.y), legTiles);
    }
    leg.tiles = legTiles;
  }

  // Deduplicate global tiles while preserving order
  const seen = new Set<string>();
  const dedupTiles: TileCoord[] = [];
  for (const t of allTiles) {
    const k = `${t.x},${t.y}`;
    if (!seen.has(k)) {
      seen.add(k);
      dedupTiles.push(t);
    }
  }
  return { tiles: dedupTiles, polyline };
}

/**
 * Plan and validate a curved corridor from clicked waypoints without mutating GameState.
 */
export function planCurvedCorridor(
  gameState: GameState,
  specId: string,
  waypoints: { x: number; y: number }[],
  rrCrossingMode: RrGuidewayCrossingMode = 'overpass'
): CorridorPlanResult {
  const spec = INFRA_SPECS[specId];
  const emptyCost: CorridorCostBreakdown = {
    trackBoring: 0,
    demolition: 0,
    structures: 0,
    total: 0,
    demolishedTiles: [],
    bridgeTiles: [],
    rrUnderpassTiles: [],
  };

  if (!spec || spec.tier === undefined || !spec.mode || !spec.costPerTile || !spec.speed) {
    return {
      valid: false,
      reason: 'Unsupported corridor spec',
      specId,
      mode: 'subway',
      tier: -1,
      waypoints,
      subLegs: [],
      tiles: [],
      polyline: [],
      totalLengthM: 0,
      minRadiusM: null,
      civilMaxSpeed: 80,
      costBreakdown: emptyCost,
      hasStationStartBell: false,
      hasStationEndBell: false,
      hasBranchConnection: false,
      demolishParkCount: 0,
      demolishZoneCount: 0,
      bridgeCount: 0,
      underwaterBoreCount: 0,
      rrCrossingMode,
      rrCrossingCount: 0,
      rrCrossingTiles: [],
      rrUnderpassTiles: [],
    };
  }

  const tier = spec.tier;
  const mode = spec.mode;
  const startWp = waypoints[0];
  const endWp = waypoints[waypoints.length - 1];
  const startAnchor = startWp ? getAnchorConstraint(gameState, startWp.x, startWp.y, tier, mode) : null;
  const endAnchor =
    waypoints.length >= 2 && endWp
      ? getAnchorConstraint(gameState, endWp.x, endWp.y, tier, mode)
      : null;

  const subLegs = buildSubLegsFromWaypoints(waypoints, startAnchor, endAnchor, spec.speed);
  const { tiles: rawTiles, polyline } = rasterizeSubLegsToTiles(subLegs, tier, gameState);

  // Exclude attached 3x1 platform interior end tiles when user started/ended on the abutting open tile
  const affixedPlatSkipKeys = new Set<string>();
  if (startAnchor?.isAbuttingStationShortEdge && startAnchor.attachedPlatTile) {
    affixedPlatSkipKeys.add(`${startAnchor.attachedPlatTile.x},${startAnchor.attachedPlatTile.y}`);
  }
  if (endAnchor?.isAbuttingStationShortEdge && endAnchor.attachedPlatTile) {
    affixedPlatSkipKeys.add(`${endAnchor.attachedPlatTile.x},${endAnchor.attachedPlatTile.y}`);
  }
  const tiles =
    affixedPlatSkipKeys.size > 0
      ? rawTiles.filter((t) => !affixedPlatSkipKeys.has(`${t.x},${t.y}`))
      : rawTiles;

  let valid =
    tiles.length >= 2 ||
    (tiles.length === 1 &&
      Boolean(startAnchor?.isStationEnd) &&
      Boolean(endAnchor?.isStationEnd));
  let reason: string | undefined = valid ? undefined : 'Select at least 2 distinct tiles';

  if (valid && (startAnchor?.isPlatformSideBlocked || endAnchor?.isPlatformSideBlocked)) {
    valid = false;
    reason = 'Rail alignments must enter or exit 3×1 stations from a platform short-edge end';
  }

  let trackBoring = 0;
  let demolition = 0;
  let structures = 0;
  const demolishedTiles: TileCoord[] = [];
  const bridgeTiles: TileCoord[] = [];
  const rrCrossingTiles: TileCoord[] = [];
  const rrUnderpassTiles: TileCoord[] = [];
  let demolishParkCount = 0;
  let demolishZoneCount = 0;
  let underwaterBoreCount = 0;
  let rrCrossingCount = 0;
  let inOffStreetRrSpan = false;

  const existingSameTierKeys = new Set<string>();
  const existingTracksByKey = new Map<string, TrackSegment>();
  for (const tr of gameState.tracks) {
    if (tr.tier === tier) {
      const k = `${tr.x},${tr.y}`;
      existingSameTierKeys.add(k);
      existingTracksByKey.set(k, tr);
    }
  }

  // Allowed joint tiles (start & end tiles and immediate throat tiles of anchors)
  const exemptJointKeys = new Set<string>();
  if (startWp) {
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        exemptJointKeys.add(`${startWp.x + dx},${startWp.y + dy}`);
      }
    }
  }
  if (endWp) {
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        exemptJointKeys.add(`${endWp.x + dx},${endWp.y + dy}`);
      }
    }
  }

  // Detect same-tier 3x1 station platform interiors across ALL tiers (+1 to -3) that may only be entered/exited via short ends
  const stationBodyMap = new Map<string, StationPlatform>();
  for (const stn of gameState.stations) {
    for (const plat of stn.platforms || []) {
      if (plat.tier === tier) {
        for (const pt of plat.tiles) {
          stationBodyMap.set(`${pt.x},${pt.y}`, plat);
        }
      }
    }
  }

  let mergeAdjacentRun = 0;
  if (valid) for (let i = 0; i < tiles.length; i++) {
    const t = tiles[i];
    if (!inBounds(t.x, t.y)) {
      valid = false;
      reason = 'Alignment goes outside map bounds';
      break;
    }
    const ti = idxOf(t.x, t.y);
    const key = `${t.x},${t.y}`;

    // 1. Airport runway clearway & hard municipal obstacles / depots
    const cwCheck = checkAirportClearway(gameState, t.x, t.y, { tier, kind: 'track' });
    if (cwCheck.blocked) {
      valid = false;
      reason = cwCheck.reason || 'Blocked by Airport Runway Clearway';
      break;
    }
    if (isHardObstacle(gameState, t.x, t.y, tier)) {
      valid = false;
      reason = 'Blocked by bus depot or protected civic infrastructure';
      break;
    }
    if (tier === 0) {
      const hitDepot = gameState.depots.find(
        (d) => t.x >= d.x && t.x < d.x + d.w && t.y >= d.y && t.y < d.y + d.h
      );
      if (hitDepot) {
        const depCat = DEPOT_SPECS[hitDepot.specId]?.category;
        const depotCompat =
          (mode === 'subway' && depCat === 'subway') ||
          ((mode === 'streetcar' || mode === 'lrt') &&
            (depCat === 'streetcar' || depCat === 'lrt'));
        if (!depotCompat) {
          valid = false;
          reason = `Incompatible with ${hitDepot.name} (${depCat?.toUpperCase() || 'other'} yard)`;
          break;
        }
      }
    }

    // 2. Closed-ROW heavy rail & Closed-ROW LRT/ICTS surface check: cannot cross surface roads at grade
    if (specId === 'track_sub_grade' && gameState.roadTierArr[ti] > 0) {
      valid = false;
      reason = 'Closed-ROW Heavy Rail cannot cross surface roads at grade (use Portal or Viaduct)';
      break;
    }
    if (specId === 'track_lrt_grade_row' && gameState.roadTierArr[ti] > 0) {
      valid = false;
      reason = 'Closed-ROW Surface LRT/ICTS cannot cross surface roads at grade (use Portal or Elevated)';
      break;
    }
    if (
      tier === 0 &&
      gameState.roadTierArr[ti] > 0 &&
      isAtGradeRegionalCrossingTile(gameState, t.x, t.y)
    ) {
      valid = false;
      reason =
        'Surface rail tracks cannot cross an at-grade RR level crossing on the road network (build an off-street Overpass/Underpass or route via a grade-separated road)';
      break;
    }

    // 3. Station platform side-wall guard across all tiles & tiers (+1 to -3)
    const hitPlat = stationBodyMap.get(key);
    if (hitPlat) {
      const prev = i > 0 ? tiles[i - 1] : null;
      const next = i + 1 < tiles.length ? tiles[i + 1] : null;
      const moveHoriz =
        (prev && prev.y === t.y && prev.x !== t.x) || (next && next.y === t.y && next.x !== t.x);
      const moveVert =
        (prev && prev.x === t.x && prev.y !== t.y) || (next && next.x === t.x && next.y !== t.y);
      if ((hitPlat.orientation === 'H' && moveVert) || (hitPlat.orientation === 'V' && moveHoriz)) {
        valid = false;
        reason = 'Rail alignment must enter and exit stations tangentially from platform short ends';
        break;
      }
    }

    // 4. Keep a gentle buffer from parallel same-level tracks, while permitting
    //    crossings and branching turnouts anywhere on an existing same-tier rail
    if (!exemptJointKeys.has(key)) {
      const dStart = startWp ? Math.hypot(t.x - startWp.x, t.y - startWp.y) : Infinity;
      const dEnd = endWp ? Math.hypot(t.x - endWp.x, t.y - endWp.y) : Infinity;
      const isBranchMergeThroat =
        (Boolean(startAnchor?.isBranchJoint) && dStart <= 4.5) ||
        (Boolean(endAnchor?.isBranchJoint) && dEnd <= 4.5);
      const directOverlap = existingSameTierKeys.has(key);
      if (directOverlap) {
        // Auto-anchor a branch/crossing junction instead of hard-blocking
        mergeAdjacentRun = 0;
      } else {
        let adjacentConflict = false;
        for (let dx = -1; dx <= 1; dx++) {
          for (let dy = -1; dy <= 1; dy++) {
            if (dx === 0 && dy === 0) continue;
            const nk = `${t.x + dx},${t.y + dy}`;
            if (existingSameTierKeys.has(nk) && !exemptJointKeys.has(nk)) {
              adjacentConflict = true;
              break;
            }
          }
          if (adjacentConflict) break;
        }
        if (adjacentConflict) {
          mergeAdjacentRun++;
          // Allow generous diverging/converging throats (up to 4 tiles) near existing junctions
          if (!isBranchMergeThroat && mergeAdjacentRun >= 5) {
            valid = false;
            reason = 'Maintain a 1-tile buffer from long parallel same-level tracks';
            break;
          }
        } else {
          mergeAdjacentRun = 0;
        }
      }
    } else {
      mergeAdjacentRun = 0;
    }

    // Check whether existing track already sits here (shared junction tile)
    const alreadyOwned = existingTracksByKey.has(key);
    const isWater = gameState.zoneArr[ti] === 0;
    const isRavineChannel = isWater && isRiverChannelWater(gameState, t.x, t.y);

    if (!alreadyOwned) {
      // Water / River Ravine breakout vs Sub-riverbed tunnel
      if (isWater) {
        if (tier === -1 && isRavineChannel) {
          // Shallow -1 bursts out of ravine wall onto bridge viaduct
          trackBoring += spec.costPerTile;
          structures += 4.5;
          bridgeTiles.push({ x: t.x, y: t.y, tier });
        } else if (tier < 0) {
          // Deep bore (-2/-3) or bay crossing stays submerged under riverbed
          trackBoring += spec.costPerTile * 1.45;
          underwaterBoreCount++;
        } else if (tier === 1) {
          trackBoring += spec.costPerTile;
          structures += 2.4;
          bridgeTiles.push({ x: t.x, y: t.y, tier });
        } else {
          // Surface track_sc_row / track_sub_grade crossing water needs water bridge
          trackBoring += spec.costPerTile;
          structures += 3.2;
          bridgeTiles.push({ x: t.x, y: t.y, tier });
        }
      } else {
        trackBoring += spec.costPerTile;
      }

      // Surface (tier === 0) off-street Regional Rail crossing: choose Overpass ($5.2M) vs Underpass ($9.6M) per distinct RR span
      const isOffStreetRrSpan =
        tier === 0 &&
        !isWater &&
        gameState.roadTierArr[ti] === 0 &&
        isOnRegionalRailCrossingTile(gameState, t.x, t.y);
      if (isOffStreetRrSpan) {
        if (!inOffStreetRrSpan) {
          rrCrossingCount++;
          structures += rrCrossingMode === 'underpass' ? 9.6 : 5.2;
          inOffStreetRrSpan = true;
        }
        const rrPt = { x: t.x, y: t.y, tier };
        rrCrossingTiles.push(rrPt);
        if (rrCrossingMode === 'underpass') {
          rrUnderpassTiles.push(rrPt);
        } else {
          bridgeTiles.push(rrPt);
        }
      } else {
        inOffStreetRrSpan = false;
      }

      // Surface At-Grade (tier === 0) zoned land & park property acquisition/demolition
      if (tier === 0 && !isWater && gameState.roadTierArr[ti] === 0 && !isOffStreetRrSpan) {
        const z = gameState.zoneArr[ti];
        if (isParkTile(gameState, t.x, t.y)) {
          demolition += 1.2;
          demolishParkCount++;
          demolishedTiles.push({ x: t.x, y: t.y, tier });
        } else if (z === 2 || z === 3 || z === 4) {
          const dens = Math.max(1, gameState.densityArr[ti] || 1);
          const parcelCost = z === 3 ? 2.2 * dens : z === 4 ? 1.8 : 1.5 * dens;
          demolition += parcelCost;
          demolishZoneCount++;
          demolishedTiles.push({ x: t.x, y: t.y, tier });
        }
      }
      // Note: Elevated (+1) intentionally flies cleanly over parks WITHOUT demolishing them!
    } else {
      inOffStreetRrSpan = false;
    }
  }

  // Flag bridge sub-legs for rendering (keep off-street RR overpasses limited to actual bridgeTiles on surface tier 0)
  const bridgeKeySet = new Set(bridgeTiles.map((b) => `${b.x},${b.y}`));
  for (const sl of subLegs) {
    if (tier !== 0 && sl.tiles.some((t) => bridgeKeySet.has(`${t.x},${t.y}`))) {
      sl.isViaductBridge = true;
    }
  }

  const totalLengthM = +subLegs.reduce((s, l) => s + l.lengthM, 0).toFixed(1);
  const arcRadii = subLegs
    .filter((l) => l.kind === 'arc' && typeof l.radiusM === 'number' && (l.radiusM ?? 0) > 0)
    .map((l) => l.radiusM as number);
  const minRadiusM = arcRadii.length > 0 ? Math.round(Math.min(...arcRadii)) : null;
  const civilMaxSpeed =
    subLegs.length > 0
      ? Math.min(...subLegs.map((l) => l.civilMaxSpeed))
      : spec.speed;

  trackBoring = +trackBoring.toFixed(2);
  demolition = +demolition.toFixed(2);
  structures = +structures.toFixed(2);
  const total = +(trackBoring + demolition + structures).toFixed(2);

  return {
    valid,
    reason,
    specId,
    mode,
    tier,
    waypoints,
    subLegs,
    tiles,
    polyline,
    totalLengthM,
    minRadiusM,
    civilMaxSpeed,
    costBreakdown: {
      trackBoring,
      demolition,
      structures,
      total,
      demolishedTiles,
      bridgeTiles,
      rrUnderpassTiles,
    },
    hasStationStartBell: Boolean(startAnchor?.isStationEnd && tier < 0),
    hasStationEndBell: Boolean(endAnchor?.isStationEnd && tier < 0),
    hasBranchConnection: Boolean(startAnchor?.isBranchJoint || endAnchor?.isBranchJoint),
    demolishParkCount,
    demolishZoneCount,
    bridgeCount: bridgeTiles.length,
    underwaterBoreCount,
    rrCrossingMode,
    rrCrossingCount,
    rrCrossingTiles,
    rrUnderpassTiles,
  };
}

/**
 * Sample continuous center coordinate (tile-space) along a TrackCorridor from [0..1] progress
 * or find nearest continuous curve point for smoother train movement.
 */
export function sampleCorridorPointAtDistance(
  corridor: TrackCorridor,
  targetDistM: number
): { x: number; y: number; angleRad: number } | null {
  if (corridor.subLegs.length === 0) return null;
  let rem = Math.max(0, Math.min(corridor.totalLengthM, targetDistM));
  for (const leg of corridor.subLegs) {
    if (rem <= leg.lengthM + 1e-4 || leg === corridor.subLegs[corridor.subLegs.length - 1]) {
      const f = leg.lengthM > 0 ? Math.max(0, Math.min(1, rem / leg.lengthM)) : 0;
      if (
        leg.kind === 'tangent' ||
        leg.cx === undefined ||
        leg.cy === undefined ||
        leg.radiusTiles === undefined
      ) {
        const dx = leg.p1.x - leg.p0.x;
        const dy = leg.p1.y - leg.p0.y;
        return {
          x: leg.p0.x + dx * f,
          y: leg.p0.y + dy * f,
          angleRad: Math.atan2(dy, dx),
        };
      }
      const a0 = leg.startAngle ?? 0;
      const a1 = leg.endAngle ?? 0;
      const ccw = leg.ccw ?? true;
      const dAng = normAngleDiff(a0, a1, ccw);
      const a = a0 + dAng * f;
      const tanAngle = a + (ccw ? Math.PI / 2 : -Math.PI / 2);
      return {
        x: leg.cx + leg.radiusTiles * Math.cos(a),
        y: leg.cy + leg.radiusTiles * Math.sin(a),
        angleRad: tanAngle,
      };
    }
    rem -= leg.lengthM;
  }
  return null;
}

/**
 * Commit a planned curved corridor into GameState, creating TrackCorridor + TrackSegments,
 * clearing demolished zoned/park land at grade, charging treasury (unless blueprint draft),
 * and logging major infrastructure to archivedProjects when completed immediately.
 */
export function commitCurvedCorridor(
  st: GameState,
  plan: CorridorPlanResult,
  opts: {
    isDraft?: boolean;
    projectId?: string;
    phaseIdx?: number;
  } = { isDraft: false }
): { corridor: TrackCorridor; addedTiles: number } {
  const spec = INFRA_SPECS[plan.specId]!;
  const corrId = `corr-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const bridgeSet = new Set(plan.costBreakdown.bridgeTiles.map((b) => `${b.x},${b.y}`));
  const rrUnderpassSet = new Set((plan.rrUnderpassTiles || []).map((u) => `${u.x},${u.y}`));

  const corridor: TrackCorridor = {
    id: corrId,
    specId: plan.specId,
    mode: plan.mode,
    tier: plan.tier,
    trackCount: 2,
    builtDay: st.day,
    waypoints: plan.waypoints.map((w) => ({ ...w })),
    subLegs: plan.subLegs.map((l) => ({ ...l })),
    tiles: plan.tiles.map((t) => ({ ...t })),
    totalLengthM: plan.totalLengthM,
    minRadiusM: plan.minRadiusM,
    civilMaxSpeed: plan.civilMaxSpeed,
    costBreakdown: {
      ...plan.costBreakdown,
      demolishedTiles: plan.costBreakdown.demolishedTiles.map((t) => ({ ...t })),
      bridgeTiles: plan.costBreakdown.bridgeTiles.map((t) => ({ ...t })),
      rrUnderpassTiles: (plan.costBreakdown.rrUnderpassTiles || []).map((t) => ({ ...t })),
    },
    hasStationStartBell: plan.hasStationStartBell,
    hasStationEndBell: plan.hasStationEndBell,
    rrCrossingMode: plan.rrCrossingCount > 0 ? plan.rrCrossingMode : undefined,
    rrCrossingTiles:
      plan.rrCrossingTiles.length > 0
        ? plan.rrCrossingTiles.map((t) => ({ ...t }))
        : undefined,
    isBlueprint: false,
    projectId: opts.projectId,
    phaseIdx: opts.phaseIdx,
    constructionState: opts.isDraft ? 'draft' : 'complete',
  };

  if (!st.trackCorridors) st.trackCorridors = [];
  st.trackCorridors.push(corridor);

  // Map tiles back to sub-leg attributes
  const tileSubLegMap = new Map<string, TrackSubLeg>();
  for (const sl of plan.subLegs) {
    for (const t of sl.tiles) {
      tileSubLegMap.set(`${t.x},${t.y}`, sl);
    }
  }

  let addedTiles = 0;
  for (const t of plan.tiles) {
    const k = `${t.x},${t.y}`;
    const sl = tileSubLegMap.get(k);
    const exists = st.tracks.some(
      (ex) => ex.x === t.x && ex.y === t.y && ex.tier === plan.tier && ex.mode === plan.mode
    );
    if (!exists) {
      addedTiles++;
      st.tracks.push({
        x: t.x,
        y: t.y,
        mode: plan.mode,
        tier: plan.tier,
        speed: sl?.civilMaxSpeed ?? spec.speed ?? 75,
        id: spec.id,
        trackCount: 2,
        corridorId: corrId,
        subLegId: sl?.id,
        curveRadiusM: sl?.radiusM,
        curveSpeedLimit: sl?.civilMaxSpeed,
        builtDay: st.day,
        isViaductBridge: bridgeSet.has(k),
        isRrUnderpass: rrUnderpassSet.has(k),
        isBlueprint: false,
        projectId: opts.projectId,
        phaseIdx: opts.phaseIdx,
        constructionState: opts.isDraft ? 'draft' : 'complete',
      });
    }
  }

  // Clear demolished zoned/park tiles if completed (not blueprint)
  if (!opts.isDraft) {
    for (const dt of plan.costBreakdown.demolishedTiles) {
      const dti = idxOf(dt.x, dt.y);
      if (st.zoneArr[dti] === 2 || st.zoneArr[dti] === 3 || st.zoneArr[dti] === 4 || st.zoneArr[dti] === 5) {
        st.zoneArr[dti] = 1; // Redeveloped as cleared transit ROW parcel
        st.densityArr[dti] = 0;
      }
    }
    // Archive non-trivial major corridors (>= 4 tiles or >= $5M) in Past Infrastructure Projects
    if (plan.tiles.length >= 4 || plan.costBreakdown.total >= 5) {
      archiveMajorCorridorProject(st, corridor, spec.name);
    }
  }

  return { corridor, addedTiles };
}

/**
 * Find the contiguous shortest track span between Start and End tiles at `tier`
 * for Start/End 3-Track / 4-Track widening preview & confirmation.
 */
export function findTrackWideningSpan(
  gameState: GameState,
  startTile: TileCoord,
  endTile: TileCoord,
  targetCount: 3 | 4,
  tier: number
): WideningSpanResult {
  const sameTierTracks = gameState.tracks.filter((tr) => tr.tier === tier);
  const trackMap = new Map<string, TrackSegment>();
  for (const tr of sameTierTracks) {
    trackMap.set(`${tr.x},${tr.y}`, tr);
  }

  const startKey = `${startTile.x},${startTile.y}`;
  const endKey = `${endTile.x},${endTile.y}`;
  if (!trackMap.has(startKey) || !trackMap.has(endKey)) {
    return {
      valid: false,
      reason: 'Start and end points must be on existing rail tracks at this elevation tier.',
      tier,
      targetCount,
      tiles: [],
      upgradeableTiles: [],
      corridorIds: [],
      costBreakdown: { trackUpgrade: 0, stationPlatforms: 0, bridges: 0, total: 0 },
    };
  }

  // BFS shortest path along tracks on this tier
  const queue: string[] = [startKey];
  const parent = new Map<string, string | null>([[startKey, null]]);
  let found = false;

  while (queue.length > 0) {
    const currKey = queue.shift()!;
    if (currKey === endKey) {
      found = true;
      break;
    }
    const currTr = trackMap.get(currKey)!;
    for (const d of DIRS_4) {
      const nk = `${currTr.x + d.dx},${currTr.y + d.dy}`;
      if (!parent.has(nk) && trackMap.has(nk)) {
        parent.set(nk, currKey);
        queue.push(nk);
      }
    }
  }

  if (!found) {
    return {
      valid: false,
      reason: 'Selected start and end tracks are not connected on this tier.',
      tier,
      targetCount,
      tiles: [],
      upgradeableTiles: [],
      corridorIds: [],
      costBreakdown: { trackUpgrade: 0, stationPlatforms: 0, bridges: 0, total: 0 },
    };
  }

  const pathTiles: TileCoord[] = [];
  let cur: string | null = endKey;
  while (cur) {
    const tr = trackMap.get(cur)!;
    pathTiles.push({ x: tr.x, y: tr.y, tier });
    cur = parent.get(cur) ?? null;
  }
  pathTiles.reverse();

  let trackUpgrade = 0;
  let stationPlatforms = 0;
  let bridges = 0;
  const upgradeableTiles: TileCoord[] = [];
  const corridorIdSet = new Set<string>();

  for (const pt of pathTiles) {
    const tr = trackMap.get(`${pt.x},${pt.y}`)!;
    if (tr.corridorId) corridorIdSet.add(tr.corridorId);
    const currTracks = Math.max(tr.trackCount ?? 2, tr.upgradedTrackCountBlueprint ?? 2);
    if (currTracks >= targetCount) continue;

    upgradeableTiles.push(pt);
    const onStation =
      getStationsCoveringTile(gameState, pt.x, pt.y).some(
        (s) =>
          s.tiers.includes(tr.tier) ||
          (s.platforms || []).some((p) => p.tier === tr.tier && p.tiles.some((x) => x.x === pt.x && x.y === pt.y))
      ) || gameState.stations.some((s) => s.x === pt.x && s.y === pt.y && s.tiers.includes(tr.tier));

    let base = 1.8;
    let stSurcharge = 0;
    if (targetCount === 3) {
      base = INFRA_SPECS.upgrade_3track.costPerTile || 1.8;
      stSurcharge = onStation ? 1.4 : 0;
    } else if (currTracks === 3) {
      base = 1.6;
      stSurcharge = onStation ? 1.2 : 0;
    } else {
      base = INFRA_SPECS.upgrade_4track.costPerTile || 3.4;
      stSurcharge = onStation ? 2.6 : 0;
    }
    trackUpgrade += base;
    stationPlatforms += stSurcharge;
    if (tr.isViaductBridge) bridges += targetCount === 3 ? 0.65 : 1.1;
  }

  trackUpgrade = +trackUpgrade.toFixed(2);
  stationPlatforms = +stationPlatforms.toFixed(2);
  bridges = +bridges.toFixed(2);
  const total = +(trackUpgrade + stationPlatforms + bridges).toFixed(2);

  return {
    valid: upgradeableTiles.length > 0,
    reason: upgradeableTiles.length > 0 ? undefined : `Selected span is already ${targetCount}-track or higher.`,
    tier,
    targetCount,
    tiles: pathTiles,
    upgradeableTiles,
    corridorIds: Array.from(corridorIdSet),
    costBreakdown: { trackUpgrade, stationPlatforms, bridges, total },
  };
}

/**
 * Inspect track / corridor segment at tile for clickable Tech Specs card.
 */
export function inspectTrackAtTile(
  gameState: GameState,
  tx: number,
  ty: number,
  preferredTier?: number | null
): TrackTechSpecsInfo | null {
  const candidates = gameState.tracks.filter((tr) => tr.x === tx && tr.y === ty);
  if (candidates.length === 0) return null;

  const track =
    (preferredTier !== undefined && preferredTier !== null
      ? candidates.find((c) => c.tier === preferredTier)
      : undefined) || candidates[0];

  const corridor = track.corridorId
    ? (gameState.trackCorridors || []).find((c) => c.id === track.corridorId) || null
    : null;
  const subLeg =
    corridor && track.subLegId
      ? corridor.subLegs.find((l) => l.id === track.subLegId) || null
      : null;

  const minRadiusM = subLeg?.radiusM ?? track.curveRadiusM ?? corridor?.minRadiusM ?? null;
  const trackCount: 2 | 3 | 4 =
    (track.upgradedTrackCountBlueprint ?? track.trackCount ?? corridor?.trackCount ?? 2) as 2 | 3 | 4;

  // Estimate contiguous length if legacy track has no corridor
  let lengthM = corridor?.totalLengthM ?? 0;
  if (!corridor) {
    // Flood-fill count same-mode same-tier track tiles
    const seen = new Set<string>([`${tx},${ty}`]);
    const q: TrackSegment[] = [track];
    while (q.length > 0 && seen.size < 400) {
      const c = q.shift()!;
      for (const d of DIRS_4) {
        const nk = `${c.x + d.dx},${c.y + d.dy}`;
        if (seen.has(nk)) continue;
        const nb = gameState.tracks.find(
          (t) => t.x === c.x + d.dx && t.y === c.y + d.dy && t.tier === track.tier && t.mode === track.mode
        );
        if (nb) {
          seen.add(nk);
          q.push(nb);
        }
      }
    }
    lengthM = +(seen.size * TILE_METERS).toFixed(0);
  }

  const civilMaxSpeed =
    subLeg?.civilMaxSpeed ?? track.curveSpeedLimit ?? corridor?.civilMaxSpeed ?? track.speed;
  const builtDay = Math.max(1, track.builtDay ?? corridor?.builtDay ?? 1);
  const ageDays = Math.max(0, gameState.day - builtDay);
  const totalMonths = Math.floor(ageDays / 30);
  const ageYears = Math.floor(totalMonths / 12);
  const ageMonths = totalMonths % 12;

  const tierLabel =
    track.tier === 1
      ? 'Elevated (+1)'
      : track.tier === 0
      ? 'Surface / At-Grade (0)'
      : `Underground (${track.tier})`;
  const modeLabel =
    track.id === 'track_sc_mixed'
      ? 'Streetcar (Mixed Traffic)'
      : track.mode === 'streetcar' || track.mode === 'lrt'
      ? 'Light Rail / Streetcar ROW'
      : 'Heavy Metro (Subway)';

  const onRoadSurface =
    track.tier === 0 && inBounds(tx, ty) && gameState.roadTierArr[idxOf(tx, ty)] > 0;

  const compatibleFleet = Object.values(VEHICLE_SPECS)
    .filter((v) =>
      track.mode === 'subway'
        ? v.mode === 'subway'
        : v.mode === 'streetcar' || v.mode === 'lrt'
    )
    .map((v) => {
      if (track.id === 'track_sc_mixed' && v.mode === 'lrt') {
        return {
          spec: v,
          allowed: false,
          note: 'Blocked on mixed-traffic track (Streetcar only)',
        };
      }
      if (v.gradeSeparatedOnly && onRoadSurface) {
        return {
          spec: v,
          allowed: false,
          note: 'Blocked on surface roads (ICTS requires Closed/Grade-Sep ROW)',
        };
      }
      const check = getVehicleCurveCompatibility(minRadiusM, v);
      return {
        spec: v,
        allowed: check.allowed,
        note: check.note,
      };
    });

  return {
    track,
    corridor,
    subLeg,
    modeLabel,
    tierLabel,
    trackCount,
    lengthM,
    minRadiusM,
    civilMaxSpeed,
    builtDay,
    ageYears,
    ageMonths,
    isViaductBridge: Boolean(track.isViaductBridge || subLeg?.isViaductBridge),
    compatibleFleet,
  };
}
