import {
  DIRS_4,
  GameState,
  INFRA_SPECS,
  TileCoord,
  TrackCorridor,
  TrackSegment,
  TrackSubLeg,
  VEHICLE_SPECS,
} from '../../types/game';
import { idxOf, inBounds } from '../cityGenerator';
import { getStationsCoveringTile } from '../stations';
import { archiveMajorCorridorProject } from './projectArchiving';
import type {
  CorridorPlanResult,
  TrackTechSpecsInfo,
  WideningSpanResult,
} from './trackCorridorPlanning';
import {
  TILE_METERS,
  getVehicleCurveCompatibility,
  normAngleDiff,
} from './trackCurveGeometry';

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
