import { GameState, RouteAdvisorSettings, TransitRoute } from '../types/game';
import {
  CandidateCorridor,
  buildCandidates,
  buildTrackTileMap,
  getEntryFacilities,
  getOperationalStopPoints,
  manhattan,
  mulberry32,
  shareSignificantOverlap,
} from './routeRecommenderPathing';
import {
  COVERAGE_REPLACE_THRESHOLD,
  ProtoRouteBatch,
  ProtoRouteKind,
  ProtoRouteScorecard,
  ProtoRouteSuggestion,
  ProtoRouteWildCard,
  STAFF_ROSTER,
  formatModeDisclaimer,
  getEffectiveAdvisorSettings,
  scoreAndBuildSuggestion,
} from './routeRecommenderScoring';

export { STAFF_ROSTER };
export type {
  ProtoRouteKind,
  ProtoRouteWildCard,
  ProtoRouteScorecard,
  ProtoRouteSuggestion,
  ProtoRouteBatch,
};

export function generateProtoRouteBatch(
  gameState: GameState,
  seed: number
): ProtoRouteBatch {
  const settings = getEffectiveAdvisorSettings(gameState);
  const rng = mulberry32(seed);
  const stopPts = getOperationalStopPoints(gameState);
  const facilities = getEntryFacilities(gameState);
  const trackMap = buildTrackTileMap(gameState);
  const allowOffRoad = settings.modePreference === 'subway' || settings.modePreference === 'lrt';

  const nbhdCount =
    settings.layoutStyle === 'neighbourhood'
      ? settings.proposalCount
      : settings.layoutStyle === 'grid'
      ? 0
      : Math.ceil(settings.proposalCount / 2);
  const gridCount = settings.proposalCount - nbhdCount;

  const nbhdCands = nbhdCount > 0 ? buildCandidates(gameState, 'neighbourhood', allowOffRoad, stopPts, facilities, rng) : [];
  const gridCands = gridCount > 0 ? buildCandidates(gameState, 'grid', allowOffRoad, stopPts, facilities, rng) : [];

  const chosen: ProtoRouteSuggestion[] = [];
  let wildCardUsed = false;

  const pickFrom = (
    cands: CandidateCorridor[],
    wantCount: number,
    activeSettings: RouteAdvisorSettings
  ) => {
    const scored: ProtoRouteSuggestion[] = [];
    for (const c of cands) {
      const s = scoreAndBuildSuggestion(
        gameState,
        c,
        activeSettings,
        trackMap,
        stopPts,
        rng,
        seed,
        !wildCardUsed
      );
      if (!s) continue;
      if (chosen.some((ex) => shareSignificantOverlap(ex.path, s.path))) continue;
      if (scored.some((ex) => shareSignificantOverlap(ex.path, s.path))) continue;
      scored.push(s);
    }

    // Sort highest overall utility first (crowd relief bonus when present)
    scored.sort((a, b) => {
      const sa =
        a.scorecard.pois + a.scorecard.underserved + a.scorecard.futureGrowth + (a.scorecard.crowdRelief ?? 40);
      const sb =
        b.scorecard.pois + b.scorecard.underserved + b.scorecard.futureGrowth + (b.scorecard.crowdRelief ?? 40);
      return sb - sa;
    });

    for (const s of scored) {
      if (wantCount <= 0) break;
      if (s.wildCard !== null) wildCardUsed = true;
      chosen.push(s);
      wantCount--;
    }
    return wantCount;
  };

  let remNbhd = pickFrom(nbhdCands, nbhdCount, settings);
  let remGrid = pickFrom(gridCands, gridCount, settings);

  // Track preferred-mode matches before falling back to regular mix
  let modeMatchedCount =
    settings.modePreference === 'auto'
      ? chosen.length
      : chosen.filter((s) => s.mode === settings.modePreference).length;
  let disclaimer: string | null = null;

  if ((remNbhd > 0 || remGrid > 0) && settings.modePreference !== 'auto') {
    const fallbackSettings: RouteAdvisorSettings = { ...settings, modePreference: 'auto' };
    if (remNbhd > 0) remNbhd = pickFrom(nbhdCands, remNbhd, fallbackSettings);
    if (remGrid > 0) remGrid = pickFrom(gridCands, remGrid, fallbackSettings);
    if (modeMatchedCount < settings.proposalCount) {
      disclaimer = formatModeDisclaimer(modeMatchedCount);
    }
  } else if (settings.modePreference !== 'auto' && modeMatchedCount < settings.proposalCount) {
    disclaimer = formatModeDisclaimer(modeMatchedCount);
  }

  // Final cross-layout backfill if one layout ran slightly short
  const remaining = settings.proposalCount - chosen.length;
  if (remaining > 0) {
    const fallbackPool = [...nbhdCands, ...gridCands];
    pickFrom(fallbackPool, remaining, { ...settings, modePreference: 'auto' });
  }

  // Enforce at most 1 wild card just in case
  let seenWild = false;
  for (const s of chosen) {
    if (s.wildCard !== null) {
      if (seenWild) s.wildCard = null;
      else seenWild = true;
    }
  }

  return {
    seed,
    suggestions: chosen.slice(0, settings.proposalCount),
    modePreferred: settings.modePreference,
    modeMatchedCount,
    disclaimer,
    generatedAtDay: gameState.day,
  };
}

/**
 * Returns true if committed non-blueprint routes (regardless of mode) cover at least
 * 60% of the proto route's unbuilt corridor tiles within a 2-tile buffer.
 */
export function isProtoRouteCovered(
  proto: ProtoRouteSuggestion,
  activeRoutes: TransitRoute[]
): boolean {
  const targetTiles = proto.newCorridorTiles.length >= 4 ? proto.newCorridorTiles : proto.path;
  if (targetTiles.length < 4) return false;

  const eligibleRoutes = activeRoutes.filter((r) => {
    if (r.isBlueprint || r.path.length < 2) return false;
    if (proto.relatedRouteId && r.id === proto.relatedRouteId) {
      // Extensions/branches only replace when a different route or extended path covers them
      if (proto.kind === 'upgrade') return r.mode !== proto.mode;
      return false;
    }
    return true;
  });
  if (eligibleRoutes.length === 0) return false;

  let covered = 0;
  for (const pt of targetTiles) {
    let hit = false;
    for (const r of eligibleRoutes) {
      for (let i = 0; i < r.path.length; i++) {
        if (manhattan(pt.x, pt.y, r.path[i].x, r.path[i].y) <= 2) {
          hit = true;
          break;
        }
      }
      if (hit) break;
    }
    if (hit) covered++;
  }
  return covered / targetTiles.length >= COVERAGE_REPLACE_THRESHOLD;
}

/**
 * Removes any proto routes that are now >= 60% covered by newly built player routes
 * and replaces each removed entry with a fresh suggestion using a bumped seed.
 */
export function replaceCoveredProtoRoutes(
  gameState: GameState,
  batch: ProtoRouteBatch
): { nextBatch: ProtoRouteBatch; replacedIds: string[] } {
  const activeRoutes = gameState.routes.filter((r) => !r.isBlueprint && r.path.length >= 2);
  const replacedIds: string[] = [];
  const kept: ProtoRouteSuggestion[] = [];

  for (const s of batch.suggestions) {
    if (isProtoRouteCovered(s, activeRoutes)) {
      replacedIds.push(s.id);
    } else {
      kept.push(s);
    }
  }

  if (replacedIds.length === 0) return { nextBatch: batch, replacedIds };

  const freshSeed = batch.seed + 137 + replacedIds.length * 31;
  const candidateBatch = generateProtoRouteBatch(gameState, freshSeed);
  const nextSuggestions = [...kept];

  for (const cand of candidateBatch.suggestions) {
    if (nextSuggestions.length >= batch.suggestions.length) break;
    if (nextSuggestions.some((k) => shareSignificantOverlap(k.path, cand.path))) continue;
    nextSuggestions.push(cand);
  }

  return {
    nextBatch: {
      ...batch,
      seed: freshSeed,
      suggestions: nextSuggestions,
      modeMatchedCount:
        batch.modePreferred === 'auto'
          ? nextSuggestions.length
          : nextSuggestions.filter((s) => s.mode === batch.modePreferred).length,
    },
    replacedIds,
  };
}
