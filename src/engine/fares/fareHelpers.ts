import {
  FareModelId,
  FareTransitionNotice,
  GameState,
  LuxSubsidyMonthRecord,
  LuxSubsidyState,
} from '../../types/game';

export const LUX_BASE_GRANT_PER_RIDER = 2.65;

export function getMonthKeyFromDay(day: number): number {
  const safeDay = Math.max(1, Math.floor(day));
  const yearIdx = Math.floor((safeDay - 1) / 365);
  const dayInYear = (safeDay - 1) % 365;
  const monthIdx = Math.min(11, Math.floor(dayInYear / 30));
  return yearIdx * 12 + monthIdx;
}

export function formatMonthKeyLabel(monthKey: number): string {
  const safe = Math.max(0, Math.floor(monthKey));
  const year = Math.floor(safe / 12) + 1;
  const month = (safe % 12) + 1;
  return `Y${year} M${month}`;
}

export function computeLuxembourgMonthlyGrant(
  riders: number,
  avgRep: number,
  prevRiders: number
): { grantAmount: number; repMultiplier: number; growthFactor: number } {
  const clampedRep = Math.max(0, Math.min(100, avgRep));
  const repMultiplier = Math.round(Math.max(0.65, Math.min(1.3, 0.65 + (clampedRep / 100) * 0.65)) * 100) / 100;
  const growthRatio = prevRiders > 0 ? riders / prevRiders : 1.0;
  const growthFactor = Math.round(Math.max(0.9, Math.min(1.2, 1 + (growthRatio - 1) * 0.35)) * 100) / 100;
  const grantAmount = Math.round(Math.max(0, riders) * LUX_BASE_GRANT_PER_RIDER * repMultiplier * growthFactor);
  return { grantAmount, repMultiplier, growthFactor };
}

export function ensureLuxSubsidyState(gs: GameState): LuxSubsidyState {
  if (!gs.luxSubsidy) {
    gs.luxSubsidy = {
      inProgressMonthKey: getMonthKeyFromDay(gs.day),
      inProgressRiders: 0,
      inProgressRepSum: 0,
      inProgressDays: 0,
      history: [],
    };
  }
  return gs.luxSubsidy;
}

export function recordDailyLuxMetrics(gs: GameState, ridersToday: number, reputation: number): void {
  const lux = ensureLuxSubsidyState(gs);
  const currKey = getMonthKeyFromDay(gs.day);
  if (currKey !== lux.inProgressMonthKey) {
    closeAndRollLuxMonth(gs, currKey);
  }
  lux.inProgressRiders += Math.max(0, Math.round(ridersToday));
  lux.inProgressRepSum += Math.max(0, Math.min(100, reputation));
  lux.inProgressDays += 1;
}

export function closeAndRollLuxMonth(gs: GameState, nextMonthKey: number): string | null {
  const lux = ensureLuxSubsidyState(gs);
  if (nextMonthKey <= lux.inProgressMonthKey) return null;

  const avgRep =
    lux.inProgressDays > 0 ? lux.inProgressRepSum / lux.inProgressDays : gs.reputation || 50;
  const prevClosed = lux.history.length > 0 ? lux.history[lux.history.length - 1] : undefined;
  const { grantAmount, repMultiplier, growthFactor } = computeLuxembourgMonthlyGrant(
    lux.inProgressRiders,
    avgRep,
    prevClosed?.riders ?? lux.inProgressRiders
  );
  const closed: LuxSubsidyMonthRecord = {
    monthKey: lux.inProgressMonthKey,
    label: formatMonthKeyLabel(lux.inProgressMonthKey),
    riders: lux.inProgressRiders,
    avgRep: Math.round(avgRep * 10) / 10,
    grantAmount,
    growthFactor,
    repMultiplier,
  };
  lux.history = [...lux.history.filter((r) => r.monthKey !== closed.monthKey), closed]
    .sort((a, b) => a.monthKey - b.monthKey)
    .slice(-6);
  lux.inProgressMonthKey = nextMonthKey;
  lux.inProgressRiders = 0;
  lux.inProgressRepSum = 0;
  lux.inProgressDays = 0;

  if (gs.gameMode === 'sandbox' && gs.activeFareModel === 'luxembourg') {
    return payoutLuxMonthGrant(gs, nextMonthKey);
  }
  return null;
}

/**
 * Pays out the audited monthly Luxembourg council grant with a strict 1-month audit lag:
 * - On Day 1 of Month N, pays the certified record from Month N - 2.
 */
export function payoutLuxMonthGrant(gs: GameState, currentMonthKey: number): string | null {
  const lux = ensureLuxSubsidyState(gs);
  if (lux.lastPayoutMonthKey === currentMonthKey) return null;
  const targetKey = currentMonthKey - 2;
  const rec =
    lux.history.find((r) => r.monthKey === targetKey) ||
    lux.history.filter((r) => r.monthKey < currentMonthKey).slice(-1)[0];
  if (!rec || rec.grantAmount <= 0) {
    lux.lastPayoutMonthKey = currentMonthKey;
    lux.lastPayoutAmount = 0;
    return null;
  }
  gs.treasury += rec.grantAmount;
  lux.lastPayoutMonthKey = currentMonthKey;
  lux.lastPayoutAmount = rec.grantAmount;
  return `Municipal Transit Grant (${formatMonthKeyLabel(currentMonthKey)}): +$${rec.grantAmount.toLocaleString()} (audited from ${rec.label}).`;
}

export function isLuxNoticeLocked(notice: FareTransitionNotice): boolean {
  return notice === 'instant' || notice === '2w' || notice === '1m';
}

export function isZurichCoFareLocked(activeModel?: FareModelId): boolean {
  return activeModel === 'zurich';
}

export function roundToNickel(val: number): number {
  return Math.max(0.05, Math.round(val * 20) / 20);
}

export const TRANSFER_WINDOW_MIN_MINUTES = 30;
export const TRANSFER_WINDOW_MAX_MINUTES = 240;

export function formatTransferWindow(minutes: number): string {
  const clamped = Math.max(
    TRANSFER_WINDOW_MIN_MINUTES,
    Math.min(TRANSFER_WINDOW_MAX_MINUTES, Math.round(Number.isFinite(minutes) ? minutes : 120))
  );
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${h}:${String(m).padStart(2, '0')}`;
}

export function parseTransferWindow(raw: string): number | null {
  const trimmed = raw.trim().toLowerCase().replace(/\s+/g, '');
  if (!trimmed) return null;
  // Support H:MM (e.g. 1:30, 0:45, 4:00)
  const colonMatch = trimmed.match(/^(\d+):(\d{1,2})$/);
  if (colonMatch) {
    const h = parseInt(colonMatch[1], 10);
    const m = parseInt(colonMatch[2], 10);
    if (!Number.isFinite(h) || !Number.isFinite(m) || m >= 60) return null;
    return Math.max(TRANSFER_WINDOW_MIN_MINUTES, Math.min(TRANSFER_WINDOW_MAX_MINUTES, h * 60 + m));
  }
  // Support raw decimal hours (<= 4) or raw minutes (>= 30)
  const numMatch = trimmed.match(/^(\d+(?:\.\d+)?)$/);
  if (numMatch) {
    const v = parseFloat(numMatch[1]);
    if (!Number.isFinite(v)) return null;
    const mins = v <= 6 ? Math.round(v * 60) : Math.round(v);
    return Math.max(TRANSFER_WINDOW_MIN_MINUTES, Math.min(TRANSFER_WINDOW_MAX_MINUTES, mins));
  }
  return null;
}

export function formatGameDateShort(day: number): string {
  const safeDay = Math.max(1, Math.floor(day));
  const year = Math.floor((safeDay - 1) / 365) + 1;
  const dayInYear = ((safeDay - 1) % 365) + 1;
  const month = Math.min(12, Math.floor((dayInYear - 1) / 30) + 1);
  const dom = ((dayInYear - 1) % 30) + 1;
  return `Y${year} M${month} D${dom}`;
}

export function getNextFirstOfMonthDay(currentDay: number, monthsAhead: number): number {
  const safeDay = Math.max(1, Math.floor(currentDay));
  const yearIdx = Math.floor((safeDay - 1) / 365);
  const dayInYear = (safeDay - 1) % 365;
  const currentMonthIdx = Math.min(11, Math.floor(dayInYear / 30));
  const totalMonths = yearIdx * 12 + currentMonthIdx + Math.max(1, monthsAhead);
  const targetYearIdx = Math.floor(totalMonths / 12);
  const targetMonthIdx = totalMonths % 12;
  return targetYearIdx * 365 + targetMonthIdx * 30 + 1;
}

export function computeEffectiveFareDay(
  currentDay: number,
  notice: FareTransitionNotice
): { effectiveDay: number; rushed: boolean; repPenalty: number } {
  if (notice === 'instant') {
    return { effectiveDay: Math.max(1, Math.floor(currentDay)), rushed: false, repPenalty: 0 };
  }
  if (notice === '2w') {
    return { effectiveDay: Math.max(1, Math.floor(currentDay) + 14), rushed: true, repPenalty: 7.5 };
  }
  const months = notice === '1m' ? 1 : notice === '2m' ? 2 : notice === '3m' ? 3 : 6;
  const target = getNextFirstOfMonthDay(currentDay, months);
  const rushed = notice === '1m';
  return {
    effectiveDay: target,
    rushed,
    repPenalty: rushed ? 4.0 : 0,
  };
}
