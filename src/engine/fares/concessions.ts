import {
  ConcessionModelRates,
  ConcessionUniversalSettings,
  FareModelId,
  FareModelPricing,
  RiderGroupId,
} from '../../types/game';

export const DEFAULT_CONCESSION_SETTINGS: ConcessionUniversalSettings = {
  childEnabled: false,
  youthEnabled: false,
  postSecondaryEnabled: false,
  seniorEnabled: false,
  pricingMode: 'pct',
  passesEnabled: false,
};

export const BASE_CONCESSION_RATES: ConcessionModelRates = {
  childMaxAge: 12,
  childFree: true,
  childPctOff: 50,
  childFlatFare: 1.0,
  youthMaxAge: 18,
  youthFree: false,
  youthPctOff: 35,
  youthFlatFare: 2.25,
  postSecFree: false,
  postSecPctOff: 25,
  postSecFlatFare: 2.5,
  seniorMinAge: 65,
  seniorFree: false,
  seniorPctOff: 35,
  seniorFlatFare: 2.25,
  passDiscountPct: 30,
};

export const DEFAULT_CONCESSION_RATES_BY_MODEL: Record<FareModelId, ConcessionModelRates> = {
  toronto: { ...BASE_CONCESSION_RATES, youthMaxAge: 19, youthPctOff: 30, youthFlatFare: 2.35, seniorPctOff: 30, seniorFlatFare: 2.3 },
  sydney: { ...BASE_CONCESSION_RATES, childFree: false, childPctOff: 50, childFlatFare: 1.5, youthPctOff: 50, youthFlatFare: 1.5, postSecPctOff: 50, postSecFlatFare: 1.5, seniorPctOff: 50, seniorFlatFare: 1.5, passDiscountPct: 50 },
  dc: { ...BASE_CONCESSION_RATES, childMaxAge: 4, childFree: true, youthPctOff: 25, seniorPctOff: 50, seniorFlatFare: 1.1 },
  luxembourg: { ...BASE_CONCESSION_RATES, childFree: true, youthFree: true, postSecFree: true, seniorFree: true, passDiscountPct: 100 },
  london: { ...BASE_CONCESSION_RATES, childMaxAge: 10, childFree: true, youthPctOff: 50, youthFlatFare: 1.45, postSecPctOff: 30, seniorPctOff: 50, seniorFlatFare: 1.45 },
  zurich: { ...BASE_CONCESSION_RATES, childMaxAge: 5, childFree: true, youthMaxAge: 24, youthPctOff: 30, postSecPctOff: 20, seniorPctOff: 25 },
  custom: { ...BASE_CONCESSION_RATES },
};

export function resolveConcessionSettings(
  src?: Partial<ConcessionUniversalSettings> | null
): ConcessionUniversalSettings {
  return {
    childEnabled: Boolean(src?.childEnabled),
    youthEnabled: Boolean(src?.youthEnabled),
    postSecondaryEnabled: Boolean(src?.postSecondaryEnabled),
    seniorEnabled: Boolean(src?.seniorEnabled),
    pricingMode: src?.pricingMode === 'flat' ? 'flat' : 'pct',
    passesEnabled: Boolean(src?.passesEnabled),
  };
}

export function resolveConcessionRates(
  mp: Partial<FareModelPricing> | undefined,
  modelId: FareModelId
): ConcessionModelRates {
  const def = DEFAULT_CONCESSION_RATES_BY_MODEL[modelId] || BASE_CONCESSION_RATES;
  const s = mp?.concessions || {};
  return {
    childMaxAge: Math.max(1, Math.min(16, Math.round(s.childMaxAge ?? def.childMaxAge))),
    childFree: Boolean(s.childFree ?? def.childFree),
    childPctOff: Math.max(0, Math.min(100, Math.round(s.childPctOff ?? def.childPctOff))),
    childFlatFare: Math.max(0, Math.min(20, Number((s.childFlatFare ?? def.childFlatFare).toFixed(2)))),
    youthMaxAge: Math.max(6, Math.min(25, Math.round(s.youthMaxAge ?? def.youthMaxAge))),
    youthFree: Boolean(s.youthFree ?? def.youthFree),
    youthPctOff: Math.max(0, Math.min(100, Math.round(s.youthPctOff ?? def.youthPctOff))),
    youthFlatFare: Math.max(0, Math.min(20, Number((s.youthFlatFare ?? def.youthFlatFare).toFixed(2)))),
    postSecFree: Boolean(s.postSecFree ?? def.postSecFree),
    postSecPctOff: Math.max(0, Math.min(100, Math.round(s.postSecPctOff ?? def.postSecPctOff))),
    postSecFlatFare: Math.max(0, Math.min(20, Number((s.postSecFlatFare ?? def.postSecFlatFare).toFixed(2)))),
    seniorMinAge: Math.max(50, Math.min(80, Math.round(s.seniorMinAge ?? def.seniorMinAge))),
    seniorFree: Boolean(s.seniorFree ?? def.seniorFree),
    seniorPctOff: Math.max(0, Math.min(100, Math.round(s.seniorPctOff ?? def.seniorPctOff))),
    seniorFlatFare: Math.max(0, Math.min(20, Number((s.seniorFlatFare ?? def.seniorFlatFare).toFixed(2)))),
    passDiscountPct: Math.max(0, Math.min(90, Math.round(s.passDiscountPct ?? def.passDiscountPct))),
  };
}

export function hasAnyConcessionEnabled(settings?: ConcessionUniversalSettings | null): boolean {
  if (!settings) return false;
  return Boolean(
    settings.childEnabled ||
      settings.youthEnabled ||
      settings.postSecondaryEnabled ||
      settings.seniorEnabled
  );
}

export function getEnabledRiderGroups(settings?: ConcessionUniversalSettings | null): RiderGroupId[] {
  const out: RiderGroupId[] = ['adult'];
  if (!settings) return out;
  if (settings.childEnabled) out.push('child');
  if (settings.youthEnabled) out.push('youth');
  if (settings.postSecondaryEnabled) out.push('post_secondary');
  if (settings.seniorEnabled) out.push('senior');
  return out;
}

export function getRiderGroupLabel(
  group: RiderGroupId,
  rates?: ConcessionModelRates
): { short: string; full: string; rangeNote: string } {
  if (group === 'child') {
    const c = rates?.childMaxAge ?? 12;
    return { short: 'Child', full: `Child (0–${c})`, rangeNote: `0–${c}` };
  }
  if (group === 'youth') {
    const c = (rates?.childMaxAge ?? 12) + 1;
    const y = rates?.youthMaxAge ?? 18;
    return { short: 'Youth', full: `Youth (${c}–${y})`, rangeNote: `${c}–${y}` };
  }
  if (group === 'post_secondary') {
    return { short: 'Post-Sec', full: 'Post-Secondary (ID)', rangeNote: 'Valid ID' };
  }
  if (group === 'senior') {
    const s = rates?.seniorMinAge ?? 65;
    return { short: 'Senior', full: `Senior (${s}+)`, rangeNote: `${s}+` };
  }
  return { short: 'Adult', full: 'Adult', rangeNote: 'Full Fare' };
}

export function areConcessionSettingsEqual(
  a?: ConcessionUniversalSettings,
  b?: ConcessionUniversalSettings
): boolean {
  const sa = resolveConcessionSettings(a);
  const sb = resolveConcessionSettings(b);
  return (
    sa.childEnabled === sb.childEnabled &&
    sa.youthEnabled === sb.youthEnabled &&
    sa.postSecondaryEnabled === sb.postSecondaryEnabled &&
    sa.seniorEnabled === sb.seniorEnabled &&
    sa.pricingMode === sb.pricingMode &&
    sa.passesEnabled === sb.passesEnabled
  );
}

export function areConcessionRatesEqual(
  a: Partial<ConcessionModelRates> | undefined,
  b: Partial<ConcessionModelRates> | undefined,
  modelId: FareModelId
): boolean {
  const ra = resolveConcessionRates({ concessions: a }, modelId);
  const rb = resolveConcessionRates({ concessions: b }, modelId);
  return (Object.keys(ra) as (keyof ConcessionModelRates)[]).every((k) => ra[k] === rb[k]);
}

export function validateConcessionAges(
  settings: ConcessionUniversalSettings,
  rates: ConcessionModelRates
): string | null {
  if (settings.childEnabled && settings.youthEnabled && rates.childMaxAge >= rates.youthMaxAge) {
    return `Child max age (${rates.childMaxAge}) must be lower than Youth max age (${rates.youthMaxAge}).`;
  }
  if (settings.youthEnabled && settings.seniorEnabled && rates.youthMaxAge >= rates.seniorMinAge - 1) {
    return `Youth max age (${rates.youthMaxAge}) must leave room before Senior min age (${rates.seniorMinAge}).`;
  }
  if (settings.childEnabled && settings.seniorEnabled && rates.childMaxAge >= rates.seniorMinAge - 1) {
    return `Child max age (${rates.childMaxAge}) must be lower than Senior min age (${rates.seniorMinAge}).`;
  }
  return null;
}

export function computeRiderGroupFare(
  adultFare: number,
  group: RiderGroupId,
  settings: ConcessionUniversalSettings,
  rates: ConcessionModelRates
): { fare: number; note: string; isDiscounted: boolean } {
  if (group === 'adult' || adultFare <= 0) {
    return { fare: Math.max(0, adultFare), note: 'Full fare', isDiscounted: false };
  }
  const flatMode = settings.pricingMode === 'flat';
  if (group === 'child' && settings.childEnabled) {
    if (rates.childFree) return { fare: 0, note: 'Free child fare', isDiscounted: true };
    if (flatMode) return { fare: rates.childFlatFare, note: `Flat child fare`, isDiscounted: true };
    const fare = Math.max(0, adultFare * (1 - rates.childPctOff / 100));
    return { fare, note: `${rates.childPctOff}% off adult`, isDiscounted: true };
  }
  if (group === 'youth' && settings.youthEnabled) {
    if (rates.youthFree) return { fare: 0, note: 'Free youth fare', isDiscounted: true };
    if (flatMode) return { fare: rates.youthFlatFare, note: 'Flat youth fare', isDiscounted: true };
    const fare = Math.max(0, adultFare * (1 - rates.youthPctOff / 100));
    return { fare, note: `${rates.youthPctOff}% off adult`, isDiscounted: true };
  }
  if (group === 'post_secondary' && settings.postSecondaryEnabled) {
    if (rates.postSecFree) return { fare: 0, note: 'Free w/ student ID', isDiscounted: true };
    if (flatMode) return { fare: rates.postSecFlatFare, note: 'Flat student ID fare', isDiscounted: true };
    const fare = Math.max(0, adultFare * (1 - rates.postSecPctOff / 100));
    return { fare, note: `${rates.postSecPctOff}% off (ID)`, isDiscounted: true };
  }
  if (group === 'senior' && settings.seniorEnabled) {
    if (rates.seniorFree) return { fare: 0, note: 'Free senior fare', isDiscounted: true };
    if (flatMode) return { fare: rates.seniorFlatFare, note: 'Flat senior fare', isDiscounted: true };
    const fare = Math.max(0, adultFare * (1 - rates.seniorPctOff / 100));
    return { fare, note: `${rates.seniorPctOff}% off adult`, isDiscounted: true };
  }
  return { fare: Math.max(0, adultFare), note: 'Full fare', isDiscounted: false };
}

/** Lightweight rider-mix weighting so enabled concessions nudge revenue & ridership cleanly. */
export function computeConcessionSimFactors(
  adultBaseFare: number,
  settings?: ConcessionUniversalSettings,
  rates?: ConcessionModelRates
): { avgFareMult: number; ridershipMult: number } {
  const s = resolveConcessionSettings(settings);
  if (!hasAnyConcessionEnabled(s) || adultBaseFare <= 0 || !rates) {
    return { avgFareMult: 1.0, ridershipMult: 1.0 };
  }
  const weights: { group: RiderGroupId; share: number; enabled: boolean }[] = [
    { group: 'child', share: 0.055, enabled: s.childEnabled },
    { group: 'youth', share: 0.1, enabled: s.youthEnabled },
    { group: 'post_secondary', share: 0.075, enabled: s.postSecondaryEnabled },
    { group: 'senior', share: 0.125, enabled: s.seniorEnabled },
  ];
  let totalRatio = 1.0;
  let paxLift = 1.0;
  for (const w of weights) {
    if (!w.enabled) continue;
    const { fare } = computeRiderGroupFare(adultBaseFare, w.group, s, rates);
    const ratio = Math.max(0, Math.min(1.15, fare / Math.max(0.25, adultBaseFare)));
    const disc = Math.max(0, 1 - ratio);
    totalRatio -= w.share * disc;
    paxLift += w.share * disc * 0.48;
  }
  return {
    avgFareMult: Math.max(0.65, Math.min(1.05, totalRatio)),
    ridershipMult: Math.max(1.0, Math.min(1.14, paxLift)),
  };
}

export function summarizeConcessionsLine(
  settings: ConcessionUniversalSettings,
  rates: ConcessionModelRates
): string {
  const parts: string[] = [];
  const fmt = (free: boolean, pct: number, flat: number) =>
    free ? 'Free' : settings.pricingMode === 'flat' ? `$${flat.toFixed(2)}` : `−${pct}%`;
  if (settings.childEnabled) parts.push(`Child ${fmt(rates.childFree, rates.childPctOff, rates.childFlatFare)}`);
  if (settings.youthEnabled) parts.push(`Youth ${fmt(rates.youthFree, rates.youthPctOff, rates.youthFlatFare)}`);
  if (settings.postSecondaryEnabled) parts.push(`ID ${fmt(rates.postSecFree, rates.postSecPctOff, rates.postSecFlatFare)}`);
  if (settings.seniorEnabled) parts.push(`Sr ${fmt(rates.seniorFree, rates.seniorPctOff, rates.seniorFlatFare)}`);
  if (parts.length === 0) return 'None enabled in General';
  return parts.join(' · ');
}
