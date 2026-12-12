import {
  DayType,
  GameState,
  ROAD_TIERS,
  TrackSegment,
  TransitMode,
  isConcessionRoadTier,
  isSurfaceRoadTier,
} from '../types/game';
import { idxOf, inBounds } from './cityGenerator';

/**
 * 30-minute (48-slot) normalized traffic congestion curve averaged across
 * Toronto (GTA), Metro Vancouver, and Greater Montreal empirical profiles.
 * Index 0 = 00:00, Index 1 = 00:30, ..., Index 16 = 08:00, Index 34 = 17:00.
 *
 * Weekday shows a sharp AM commuter spike (08:00-08:30), an elevated midday
 * commercial plateau, and a broader, heavier PM peak (16:30-17:30).
 */
export const TRAFFIC_CURVE_30MIN: Record<DayType, readonly number[]> = {
  weekday: [
    0.16, 0.14, 0.12, 0.10, 0.10, 0.11, 0.12, 0.14, // 00:00 - 03:30
    0.16, 0.20, 0.28, 0.40, 0.56, 0.74, 0.92, 1.06, // 04:00 - 07:30
    1.12, 1.10, 1.00, 0.88, 0.78, 0.74, 0.72, 0.74, // 08:00 - 11:30
    0.78, 0.80, 0.79, 0.82, 0.88, 0.98, 1.08, 1.16, // 12:00 - 15:30
    1.22, 1.24, 1.22, 1.14, 1.02, 0.88, 0.74, 0.62, // 16:00 - 19:30
    0.52, 0.44, 0.36, 0.30, 0.25, 0.22, 0.19, 0.17, // 20:00 - 23:30
  ],
  saturday: [
    0.18, 0.16, 0.14, 0.12, 0.11, 0.11, 0.12, 0.14, // 00:00 - 03:30
    0.16, 0.19, 0.24, 0.30, 0.38, 0.46, 0.54, 0.62, // 04:00 - 07:30
    0.68, 0.74, 0.78, 0.82, 0.84, 0.86, 0.86, 0.85, // 08:00 - 11:30
    0.84, 0.84, 0.82, 0.80, 0.78, 0.76, 0.74, 0.70, // 12:00 - 15:30
    0.66, 0.62, 0.58, 0.54, 0.48, 0.44, 0.40, 0.36, // 16:00 - 19:30
    0.34, 0.32, 0.30, 0.28, 0.26, 0.24, 0.22, 0.20, // 20:00 - 23:30
  ],
  sunday: [
    0.15, 0.13, 0.11, 0.10, 0.09, 0.09, 0.10, 0.11, // 00:00 - 03:30
    0.12, 0.14, 0.17, 0.21, 0.26, 0.32, 0.38, 0.44, // 04:00 - 07:30
    0.50, 0.54, 0.58, 0.61, 0.64, 0.65, 0.65, 0.64, // 08:00 - 11:30
    0.62, 0.60, 0.58, 0.56, 0.54, 0.52, 0.50, 0.47, // 12:00 - 15:30
    0.44, 0.41, 0.38, 0.35, 0.32, 0.29, 0.26, 0.24, // 16:00 - 19:30
    0.22, 0.20, 0.19, 0.17, 0.16, 0.15, 0.15, 0.15, // 20:00 - 23:30
  ],
};

/**
 * Linearly interpolated 30-minute traffic demand multiplier for any hour [0, 24).
 */
export function getTrafficTimeFactor(hour: number, dayType: DayType = 'weekday'): number {
  const curve = TRAFFIC_CURVE_30MIN[dayType] || TRAFFIC_CURVE_30MIN.weekday;
  const normHour = ((hour % 24) + 24) % 24;
  const slotPos = normHour * 2; // 0 .. 48
  const idx0 = Math.floor(slotPos) % 48;
  const idx1 = (idx0 + 1) % 48;
  const frac = slotPos - Math.floor(slotPos);
  return curve[idx0] * (1 - frac) + curve[idx1] * frac;
}

/**
 * Transit mode-shift relief: strong regional ridership meaningfully pulls cars
 * off the road, reducing corridor congestion across collectors/arterials/highways.
 * Returns a multiplier in [0.72, 1.0] (1.0 = no relief, 0.72 = 28% congestion relief).
 */
export function getTransitModeShiftRelief(gameState: GameState): number {
  const potential = Math.max(1, gameState.totalPotentialTrips || gameState.cityPopulation * 0.45 || 1);
  const modeShare = Math.max(0, Math.min(0.65, (gameState.dailyRidership || 0) / potential));
  return Math.max(0.72, 1 - modeShare * 0.56);
}

function getRoadTierSafe(gameState: GameState, x: number, y: number): number {
  if (!inBounds(x, y)) return 0;
  return gameState.roadTierArr[idxOf(x, y)] || 0;
}

/**
 * Detects whether a surface tile intersects a perpendicular collector/arterial
 * cross-street (tiers 2-4), avoiding false positives from 2-tile parallel lanes.
 */
export function isSurfaceCrossIntersection(
  gameState: GameState,
  x: number,
  y: number,
  stepDx: number,
  stepDy: number
): boolean {
  const selfTier = getRoadTierSafe(gameState, x, y);
  if (selfTier < 2 || !isSurfaceRoadTier(selfTier)) return false;

  const n1 = getRoadTierSafe(gameState, x, y - 1);
  const n2 = getRoadTierSafe(gameState, x, y - 2);
  const s1 = getRoadTierSafe(gameState, x, y + 1);
  const s2 = getRoadTierSafe(gameState, x, y + 2);

  const w1 = getRoadTierSafe(gameState, x - 1, y);
  const w2 = getRoadTierSafe(gameState, x - 2, y);
  const e1 = getRoadTierSafe(gameState, x + 1, y);
  const e2 = getRoadTierSafe(gameState, x + 2, y);

  const hasPerpNS = (n1 >= 2 && n2 >= 2) || (s1 >= 2 && s2 >= 2) || (n1 >= 2 && s1 >= 2 && (n2 >= 1 || s2 >= 1));
  const hasPerpEW = (w1 >= 2 && w2 >= 2) || (e1 >= 2 && e2 >= 2) || (w1 >= 2 && e1 >= 2 && (w2 >= 1 || e2 >= 1));

  if (Math.abs(stepDx) > Math.abs(stepDy)) {
    return hasPerpNS;
  }
  if (Math.abs(stepDy) > Math.abs(stepDx)) {
    return hasPerpEW;
  }
  return hasPerpNS && hasPerpEW;
}

/**
 * Computes effective speed multiplier (0.38 .. 1.0) on a route tile at a given hour/dayType.
 * - Tier 1 basic neighborhood streets omit the time-based congestion curve.
 * - Tiers 2-6 scale dynamically with downtown/spatial congArr, 30-min ToD curve, and transit relief.
 * - Dedicated at-grade ROWs (track_sc_row / surface LRT) are exempt mid-block and only incur
 *   moderated rush-hour cross-traffic delay at Tier 2-4 surface intersections.
 * - Grade-separated tracks (elevated/tunnel) and closed-ROW metro are 100% exempt.
 */
export function computeTrafficSpeedMultiplier(
  gameState: GameState,
  x: number,
  y: number,
  mode: TransitMode,
  track: TrackSegment | undefined,
  hour: number,
  dayType: DayType,
  stepDx = 0,
  stepDy = 0,
  reliefOverride?: number
): number {
  const ti = idxOf(x, y);
  const rTier = gameState.roadTierArr[ti] || 0;
  const cong = gameState.congArr[ti] ?? 0.15;
  const todFactor = getTrafficTimeFactor(hour, dayType);
  const relief = reliefOverride ?? getTransitModeShiftRelief(gameState);

  if (mode === 'bus') {
    if (rTier <= 1) {
      // Basic neighborhood streets omit the time-based congestion surge
      return Math.max(0.86, 1 - cong * 0.18);
    }
    if (rTier === 5) {
      // Highways flow rapidly off-peak, but peak commuter surges bottleneck near/into downtown
      const peakLoad = todFactor * (0.20 + cong * 0.62) * relief;
      return Math.max(0.46, Math.min(0.98, 1 - peakLoad));
    }
    // Collectors (2), Arterials (3-4), Ramps (6), and Concessions (7-8)
    const tierWeight = isConcessionRoadTier(rTier)
      ? 0.52
      : rTier === 2
      ? 0.72
      : rTier === 6
      ? 0.85
      : 1.0;
    const roadLoad = (0.04 + cong * 0.86 * todFactor * tierWeight) * relief;
    return Math.max(0.38, Math.min(0.98, 1 - roadLoad));
  }

  // Rail modes
  const trackTier = track?.tier ?? 0;
  if (mode === 'subway' || trackTier !== 0 || track?.id === 'track_sub_grade') {
    return 1.0;
  }

  if (track?.id === 'track_sc_mixed') {
    if (rTier <= 1) {
      return Math.max(0.86, 1 - cong * 0.18);
    }
    const tierWeight = rTier === 2 ? 0.75 : 1.0;
    const roadLoad = (0.05 + cong * 0.90 * todFactor * tierWeight) * relief;
    return Math.max(0.38, Math.min(0.98, 1 - roadLoad));
  }

  // Dedicated surface ROW (track_sc_row or at-grade LRT)
  // Exempt from mid-block congestion; only affected at at-grade Tier 2-4 cross intersections
  if (isSurfaceCrossIntersection(gameState, x, y, stepDx, stepDy)) {
    const crossDelay = todFactor * (0.07 + cong * 0.18) * relief;
    return Math.max(0.75, Math.min(0.98, 1 - crossDelay));
  }

  return 1.0;
}

export function getEffectiveSurfaceRoadSpeed(
  gameState: GameState,
  x: number,
  y: number,
  mode: TransitMode,
  track: TrackSegment | undefined,
  hour: number,
  dayType: DayType,
  stepDx = 0,
  stepDy = 0,
  reliefOverride?: number
): number {
  const ti = idxOf(x, y);
  const rTier = gameState.roadTierArr[ti] || 0;
  const baseRoad = ROAD_TIERS[rTier]?.speed || 45;
  const mult = computeTrafficSpeedMultiplier(
    gameState,
    x,
    y,
    mode,
    track,
    hour,
    dayType,
    stepDx,
    stepDy,
    reliefOverride
  );
  return baseRoad * mult;
}
