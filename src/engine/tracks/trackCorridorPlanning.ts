import {
  CorridorCostBreakdown,
  DEPOT_SPECS,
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
  VehicleSpec,
} from '../../types/game';
import { idxOf, inBounds } from '../cityGenerator';
import {
  isAtGradeRegionalCrossingTile,
  isOnRegionalRailCrossingTile,
} from '../city/roadAndCrossingHelpers';
import { checkAirportClearway } from '../city/airportGen';
import {
  getAnchorConstraint,
  sampleSubLegPolyline,
} from './trackCurveGeometry';
import {
  buildSubLegsFromWaypoints,
  findStationPassThroughAt,
} from './trackWaypointChaining';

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

  const subLegs = buildSubLegsFromWaypoints(
    waypoints,
    startAnchor,
    endAnchor,
    spec.speed,
    gameState,
    tier,
    mode
  );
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
  for (let i = 1; i < waypoints.length - 1; i++) {
    const pass = findStationPassThroughAt(gameState, waypoints[i].x, waypoints[i].y, tier, mode);
    if (!pass) continue;
    for (const pt of pass.tiles) {
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          exemptJointKeys.add(`${pt.x + dx},${pt.y + dy}`);
        }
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
