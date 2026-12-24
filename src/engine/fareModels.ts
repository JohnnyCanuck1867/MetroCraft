import {
  FareChangeLogEntry,
  FareModelId,
  FareModelPricing,
  FareNotebookSnapshot,
  FareTransitionNotice,
  GRID_H,
  GRID_W,
  GameState,
  LuxSubsidyMonthRecord,
  LuxSubsidyState,
  PassPolicy,
  PaymentMethodsPolicy,
  PendingFareChange,
} from '../types/game';

export type Batch1FareModelId = 'toronto' | 'sydney' | 'dc' | 'luxembourg' | 'london';

export interface FareModelPreset {
  id: Batch1FareModelId;
  tabLabel: string;
  shortName: string;
  title: string;
  subtitle: string;
  tabTint: string;
  summary: string;
  howItWorks: string[];
  pros: string[];
  cons: string[];
  defaultPricing: FareModelPricing;
  recommendedTransfer: 'timed2h' | 'per_board';
  recommendedCapMode: GameState['fareCapMode'];
}

export const DEFAULT_TRANSITION_NOTICE: FareTransitionNotice = '2m';

export const TRANSITION_NOTICE_OPTIONS: {
  id: FareTransitionNotice;
  label: string;
  shortLabel: string;
  hint: string;
  repPenalty: number;
}[] = [
  { id: 'instant', label: 'Instant (Sandbox)', shortLabel: 'Instant', hint: 'Immediate rollout · no notice penalty', repPenalty: 0 },
  { id: '2w', label: '2 Weeks', shortLabel: '2 wks', hint: 'Rushed rollout · −7.5% rep hit', repPenalty: 7.5 },
  { id: '1m', label: '1 Month', shortLabel: '1 mo', hint: 'Short notice · −4.0% rep hit', repPenalty: 4.0 },
  { id: '2m', label: '2 Months', shortLabel: '2 mos', hint: 'Standard notice · no penalty', repPenalty: 0 },
  { id: '3m', label: '3 Months', shortLabel: '3 mos', hint: 'Generous notice · smooth switch', repPenalty: 0 },
  { id: '6m', label: '6 Months', shortLabel: '6 mos', hint: 'Long transition · maximum stability', repPenalty: 0 },
];

export const FARE_MODEL_PRESETS: Record<Batch1FareModelId, FareModelPreset> = {
  toronto: {
    id: 'toronto',
    tabLabel: 'Toronto',
    shortName: 'TORONTO',
    title: 'Toronto – Flat Fares',
    subtitle: 'Single flat tariff across every mode with timed transfer window',
    tabTint: '#dbeafe',
    summary:
      'One fare lets riders travel anywhere on the network within the allotted time. Easy to understand for locals and visitors, though short trips get less value than longer commutes.',
    howItWorks: [
      'Every rider pays the same adult base fare regardless of trip length or vehicle mode.',
      'Pairs naturally with a 2-hour timed unlimited transfer window.',
      'Pass holders and capped riders still tap to validate, with no extra charge for zones or distance.',
    ],
    pros: [
      'Easiest system for riders to understand',
      'Fastest boarding & lowest dispute rate',
      'Predictable revenue per boarding',
    ],
    cons: [
      'Short hop riders pay the same as long trips',
      'Less revenue upside from express/subway speed',
      'Peak crowding is not price-managed',
    ],
    defaultPricing: {
      baseFare: 3.35,
      dayPassPrice: 13.5,
      weeklyPassPrice: 36.0,
      monthlyPassPrice: 148.0,
      fareCapValue: 40.0,
    },
    recommendedTransfer: 'timed2h',
    recommendedCapMode: 'none',
  },
  sydney: {
    id: 'sydney',
    tabLabel: 'Sydney',
    shortName: 'SYDNEY',
    title: 'Sydney – Tiered Rates',
    subtitle: 'Different base multipliers for Bus, Streetcar, Light Rail & Subway',
    tabTint: '#fef3c7',
    summary:
      'Prices each ride by transit mode. Local buses stay affordable, while rail and subway carry a premium to reflect higher operating costs.',
    howItWorks: [
      'Adult base fare applies to standard bus routes.',
      'Streetcar, Light Rail, and Subway fares scale with mode multipliers.',
      'Riders are charged for the highest-tier mode used during the transfer window.',
    ],
    pros: [
      'Matches pricing to infrastructure & operating cost',
      'Keeps local bus access affordable for equity',
      'Stronger farebox yield on high-speed corridors',
    ],
    cons: [
      'Can deter riders from transferring onto rail',
      'More pricing levers to keep balanced',
      'Slightly lower ridership on premium tiers',
    ],
    defaultPricing: {
      baseFare: 3.0,
      dayPassPrice: 15.0,
      weeklyPassPrice: 44.0,
      monthlyPassPrice: 162.0,
      fareCapValue: 45.0,
      busMultiplier: 1.0,
      streetcarMultiplier: 1.05,
      lrtMultiplier: 1.25,
      subwayMultiplier: 1.45,
    },
    recommendedTransfer: 'timed2h',
    recommendedCapMode: 'weekly_spend',
  },
  dc: {
    id: 'dc',
    tabLabel: 'DC',
    shortName: 'WASH. DC',
    title: 'DC – Distance & Peak Premiums',
    subtitle: 'Base boarding fare plus per-distance rate & peak/off-peak pricing',
    tabTint: '#e2e8f0',
    summary:
      'Modelled on Washington DC, this system prices trips by distance travelled and time of day. Combines a base entry fare with distance charges, rush-hour surcharges, and off-peak discounts to encourage balanced travel.',
    howItWorks: [
      'Fares are calculated when riders tap off at the end of their trip.',
      'AM/PM Peak trips add a Peak Surcharge % to manage crush loads.',
      'Off-Peak & Night trips apply a discount % to win discretionary riders.',
    ],
    pros: [
      'Fairer pricing for short 1–2 km hops',
      'Shifts flexible trips out of rush-hour peaks',
      'Captures high revenue from long suburban rides',
    ],
    cons: [
      'Harder for casual riders to guess exact trip cost',
      'Requires smartcard or contactless tap to feel smooth',
      'Steeper rush-hour prices can pinch commuters',
    ],
    defaultPricing: {
      baseFare: 2.25,
      dayPassPrice: 13.0,
      weeklyPassPrice: 40.0,
      monthlyPassPrice: 156.0,
      fareCapValue: 42.0,
      perTileRate: 0.08,
      peakSurchargePct: 20,
      offPeakDiscountPct: 15,
    },
    recommendedTransfer: 'per_board',
    recommendedCapMode: 'none',
  },
  luxembourg: {
    id: 'luxembourg',
    tabLabel: 'Luxembourg',
    shortName: 'LUXEMBOURG',
    title: 'Luxembourg – Free Transit',
    subtitle: 'Free boarding funded by a monthly council grant with 1-month audit lag',
    tabTint: '#dcfce7',
    summary:
      'Every ride is free when boarding, dropping direct farebox revenue to $0. City Council pays a lump-sum grant on the 1st of each month, based on ridership, growth, and reputation from two months prior.',
    howItWorks: [
      'Enforced 2-month minimum notice period.',
      'First grant cheque is deposited on Day 1 under the new system.',
      'Passes and fare caps are automatically nullified.',
    ],
    pros: [
      'Strong ridership, mode share & reputation lift',
      'Zero boarding friction or transfer disputes',
      'Rewards reliable, fast-growing networks',
    ],
    cons: [
      'No farebox lever during tight budgets',
      'Reputation dips shrink next audited cheque',
      'Locked 2-month transition before launch',
    ],
    defaultPricing: {
      baseFare: 0,
      dayPassPrice: 0,
      weeklyPassPrice: 0,
      monthlyPassPrice: 0,
      fareCapValue: 0,
    },
    recommendedTransfer: 'timed2h',
    recommendedCapMode: 'none',
  },
  london: {
    id: 'london',
    tabLabel: 'London',
    shortName: 'LONDON',
    title: 'London – Ring Zones',
    subtitle: 'Custom concentric rings radiating from downtown with optional flat bus fare',
    tabTint: '#fee2e2',
    summary:
      'Divides the city into concentric rings centred around downtown. Riders pay more when crossing rings, with an optional flat bus fare.',
    howItWorks: [
      "Drag ring boundaries on the Zone Map page to adjust each zone's size.",
      'Crossing each extra ring adds the Extra Zone Fee on rail & rapid modes.',
      'Enabling Flat Bus Fare lets local buses charge only the base fare across all rings.',
    ],
    pros: [
      'Matches fare yield to radial distance from downtown',
      'Flat bus option keeps local trips equitable',
      'Custom ring widths fit any city layout',
    ],
    cons: [
      'More complex for riders crossing ring edges',
      'Higher outer-ring fares can soften suburban demand',
      'Needs thoughtful ring placement around hubs',
    ],
    defaultPricing: {
      baseFare: 2.9,
      dayPassPrice: 14.5,
      weeklyPassPrice: 44.0,
      monthlyPassPrice: 170.0,
      fareCapValue: 44.0,
      londonZoneCount: 4,
      londonZoneRadii: [26, 54, 86],
      londonExtraZoneFee: 1.25,
      londonFlatBusFare: true,
    },
    recommendedTransfer: 'timed2h',
    recommendedCapMode: 'weekly_spend',
  },
};

export const BATCH1_CITY_IDS: Batch1FareModelId[] = [
  'toronto',
  'sydney',
  'dc',
  'luxembourg',
  'london',
];

export const LUX_BASE_GRANT_PER_RIDER = 2.65;
export const LONDON_MIN_RING_RADIUS = 12;
export const LONDON_MAX_RING_RADIUS = 180;
export const LONDON_MIN_RING_GAP = 10;

export function getDefaultLondonRadii(zoneCount: number): number[] {
  const zc = Math.max(3, Math.min(5, Math.round(zoneCount)));
  if (zc === 3) return [30, 68];
  if (zc === 5) return [22, 44, 68, 96];
  return [26, 54, 86];
}

export function normalizeLondonRadii(radii: number[] | undefined, zoneCount: number): number[] {
  const zc = Math.max(3, Math.min(5, Math.round(zoneCount)));
  const needed = zc - 1;
  const fallback = getDefaultLondonRadii(zc);
  const src = Array.isArray(radii) && radii.length === needed ? radii : fallback;
  const out: number[] = [];
  for (let i = 0; i < needed; i++) {
    const raw = Number.isFinite(src[i]) ? src[i] : fallback[i];
    const min = i === 0 ? LONDON_MIN_RING_RADIUS : out[i - 1] + LONDON_MIN_RING_GAP;
    const max = LONDON_MAX_RING_RADIUS - (needed - 1 - i) * LONDON_MIN_RING_GAP;
    out.push(Math.round(Math.max(min, Math.min(max, raw))));
  }
  return out;
}

export function getLondonZoneCenter(gs: Pick<GameState, 'pois'>): { x: number; y: number } {
  const hub = gs.pois?.find(
    (p) => p.type === 'union_hub' || p.type === 'city_hall' || p.type === 'train_station'
  );
  if (hub && Number.isFinite(hub.x) && Number.isFinite(hub.y)) {
    return { x: hub.x, y: hub.y };
  }
  return { x: Math.floor(GRID_W * 0.48), y: Math.floor(GRID_H * 0.62) };
}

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

export function roundToNickel(val: number): number {
  return Math.max(0.05, Math.round(val * 20) / 20);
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

export function getModelLabel(id?: FareModelId): string {
  if (id === 'sydney') return 'SYDNEY';
  if (id === 'dc') return 'WASH. DC';
  if (id === 'luxembourg') return 'LUXEMBOURG';
  if (id === 'london') return 'LONDON';
  if (id === 'zurich') return 'ZURICH';
  if (id === 'custom') return 'CUSTOM';
  return 'TORONTO';
}

export function getDefaultPricingForModel(id: FareModelId): FareModelPricing {
  if (id === 'sydney') return { ...FARE_MODEL_PRESETS.sydney.defaultPricing };
  if (id === 'dc') return { ...FARE_MODEL_PRESETS.dc.defaultPricing };
  if (id === 'luxembourg') return { ...FARE_MODEL_PRESETS.luxembourg.defaultPricing };
  if (id === 'london') {
    return {
      ...FARE_MODEL_PRESETS.london.defaultPricing,
      londonZoneRadii: [...(FARE_MODEL_PRESETS.london.defaultPricing.londonZoneRadii || [26, 54, 86])],
    };
  }
  return { ...FARE_MODEL_PRESETS.toronto.defaultPricing };
}

export function resolveModelPricing(
  snap: Pick<FareNotebookSnapshot, 'fareModelPricing' | 'baseFare' | 'dayPassPrice' | 'weeklyPassPrice' | 'monthlyPassPrice' | 'fareCapValue' | 'activeFareModel'>,
  id: Batch1FareModelId
): FareModelPricing {
  const base = getDefaultPricingForModel(id);
  const stored = snap.fareModelPricing?.[id] || {};
  const isActive = snap.activeFareModel === id;
  if (id === 'luxembourg') {
    return {
      ...base,
      baseFare: 0,
      dayPassPrice: 0,
      weeklyPassPrice: 0,
      monthlyPassPrice: 0,
      fareCapValue: 0,
    };
  }
  const zoneCount = id === 'london' ? Math.max(3, Math.min(5, Math.round(stored.londonZoneCount ?? base.londonZoneCount ?? 4))) : undefined;
  return {
    ...base,
    ...stored,
    baseFare: stored.baseFare ?? (isActive ? snap.baseFare : base.baseFare),
    dayPassPrice: stored.dayPassPrice ?? (isActive ? snap.dayPassPrice : base.dayPassPrice),
    weeklyPassPrice: stored.weeklyPassPrice ?? (isActive ? snap.weeklyPassPrice : base.weeklyPassPrice),
    monthlyPassPrice: stored.monthlyPassPrice ?? (isActive ? snap.monthlyPassPrice : base.monthlyPassPrice),
    fareCapValue: stored.fareCapValue ?? (isActive ? snap.fareCapValue : base.fareCapValue),
    ...(id === 'london' && zoneCount !== undefined
      ? {
          londonZoneCount: zoneCount,
          londonZoneRadii: normalizeLondonRadii(stored.londonZoneRadii, zoneCount),
          londonExtraZoneFee: stored.londonExtraZoneFee ?? base.londonExtraZoneFee ?? 1.25,
          londonFlatBusFare: stored.londonFlatBusFare ?? base.londonFlatBusFare ?? true,
        }
      : {}),
  };
}

export function snapshotFromGameState(gs: GameState): FareNotebookSnapshot {
  const activeFareModel: FareModelId =
    gs.activeFareModel === 'sydney' ||
    gs.activeFareModel === 'dc' ||
    gs.activeFareModel === 'luxembourg' ||
    gs.activeFareModel === 'london'
      ? gs.activeFareModel
      : 'toronto';
  const passPolicy: PassPolicy = gs.passPolicy || 'both';
  const paymentMethods: PaymentMethodsPolicy = {
    cash: gs.paymentMethods?.cash ?? true,
    smartcard: gs.paymentMethods?.smartcard ?? true,
    tapCard: gs.paymentMethods?.tapCard ?? true,
  };
  const londonDef = getDefaultPricingForModel('london');
  const londonStored = gs.fareModelPricing?.london || {};
  const londonZc = Math.max(3, Math.min(5, Math.round(londonStored.londonZoneCount ?? londonDef.londonZoneCount ?? 4)));
  const pricing: Partial<Record<FareModelId, Partial<FareModelPricing>>> = {
    toronto: { ...FARE_MODEL_PRESETS.toronto.defaultPricing, ...(gs.fareModelPricing?.toronto || {}) },
    sydney: { ...FARE_MODEL_PRESETS.sydney.defaultPricing, ...(gs.fareModelPricing?.sydney || {}) },
    dc: { ...FARE_MODEL_PRESETS.dc.defaultPricing, ...(gs.fareModelPricing?.dc || {}) },
    luxembourg: { ...FARE_MODEL_PRESETS.luxembourg.defaultPricing },
    london: {
      ...londonDef,
      ...londonStored,
      londonZoneCount: londonZc,
      londonZoneRadii: normalizeLondonRadii(londonStored.londonZoneRadii, londonZc),
    },
  };
  // Keep active model's live pricing aligned with top-level GameState fields
  pricing[activeFareModel] =
    activeFareModel === 'luxembourg'
      ? { ...FARE_MODEL_PRESETS.luxembourg.defaultPricing }
      : {
          ...pricing[activeFareModel],
          baseFare: gs.baseFare,
          dayPassPrice: gs.dayPassPrice ?? pricing[activeFareModel]?.dayPassPrice ?? 13.5,
          weeklyPassPrice: gs.weeklyPassPrice ?? pricing[activeFareModel]?.weeklyPassPrice ?? 36,
          monthlyPassPrice: gs.monthlyPassPrice ?? pricing[activeFareModel]?.monthlyPassPrice ?? 148,
          fareCapValue: gs.fareCapValue ?? pricing[activeFareModel]?.fareCapValue ?? 40,
        };

  return {
    activeFareModel,
    baseFare: activeFareModel === 'luxembourg' ? 0 : gs.baseFare,
    transferPolicy: gs.transferPolicy || 'timed2h',
    regionalCoFare: gs.regionalCoFare ?? true,
    paymentMethods,
    smartcardName: (gs.smartcardName || '').trim().slice(0, 18) || 'Smartcard',
    passPolicy,
    dayPassEnabled: gs.dayPassEnabled ?? false,
    dayPassPrice: gs.dayPassPrice ?? 13.5,
    weeklyPassPrice: gs.weeklyPassPrice ?? 36,
    monthlyPassPrice: gs.monthlyPassPrice ?? 148,
    fareCapMode: gs.fareCapMode || 'none',
    fareCapValue: gs.fareCapValue ?? 40,
    fareTransitionNotice: gs.fareTransitionNotice ?? DEFAULT_TRANSITION_NOTICE,
    fareModelPricing: pricing,
  };
}

export function cloneSnapshot(s: FareNotebookSnapshot): FareNotebookSnapshot {
  const cloneLondon = (lp?: Partial<FareModelPricing>) =>
    lp
      ? {
          ...lp,
          londonZoneRadii: lp.londonZoneRadii ? [...lp.londonZoneRadii] : undefined,
        }
      : undefined;
  return {
    ...s,
    paymentMethods: { ...s.paymentMethods },
    fareModelPricing: {
      toronto: s.fareModelPricing.toronto ? { ...s.fareModelPricing.toronto } : undefined,
      sydney: s.fareModelPricing.sydney ? { ...s.fareModelPricing.sydney } : undefined,
      dc: s.fareModelPricing.dc ? { ...s.fareModelPricing.dc } : undefined,
      luxembourg: s.fareModelPricing.luxembourg ? { ...s.fareModelPricing.luxembourg } : undefined,
      london: cloneLondon(s.fareModelPricing.london),
    },
  };
}

export function syncComparableFaresOnSave(snap: FareNotebookSnapshot): FareNotebookSnapshot {
  const next = cloneSnapshot(snap);
  if (next.activeFareModel === 'luxembourg') {
    next.baseFare = 0;
    next.fareModelPricing.luxembourg = { ...FARE_MODEL_PRESETS.luxembourg.defaultPricing };
    return next;
  }
  const ratio = Math.max(0.4, Math.min(2.6, next.baseFare / FARE_MODEL_PRESETS.toronto.defaultPricing.baseFare));
  for (const id of BATCH1_CITY_IDS) {
    if (id === next.activeFareModel || id === 'luxembourg') continue;
    const preset = getDefaultPricingForModel(id);
    const existing = next.fareModelPricing[id] || {};
    next.fareModelPricing[id] = {
      ...preset,
      ...existing,
      baseFare: roundToNickel(preset.baseFare * ratio),
      dayPassPrice: roundToNickel(preset.dayPassPrice * ratio),
      weeklyPassPrice: roundToNickel(preset.weeklyPassPrice * ratio * 2) / 2,
      monthlyPassPrice: Math.round(preset.monthlyPassPrice * ratio),
      fareCapValue: Math.round(preset.fareCapValue * ratio),
    };
  }
  return next;
}

export interface EffectiveFareMetrics {
  ridershipMult: number;
  effectiveFarePerRide: number;
  transferDiscount: number;
  cardFeeDrag: number;
  capYieldMult: number;
  passYieldMult: number;
  avgPassPerRide: number;
  modelLabel: string;
}

/**
 * Single source of truth used by both simEconomyAndReputation.ts and the
 * gunmetal "Staff Projects:" LCD so forecasted deltas match live simulation.
 */
export function computeEffectiveFareMetrics(
  src: Pick<
    GameState,
    | 'baseFare'
    | 'transferPolicy'
    | 'regionalCoFare'
    | 'paymentMethods'
    | 'passPolicy'
    | 'weeklyPassPrice'
    | 'monthlyPassPrice'
    | 'fareCapMode'
    | 'fareCapValue'
    | 'activeFareModel'
    | 'dayPassEnabled'
    | 'dayPassPrice'
    | 'fareModelPricing'
  >,
  opts?: { isSandbox?: boolean; routeMode?: 'bus' | 'streetcar' | 'lrt' | 'subway' }
): EffectiveFareMetrics {
  const paymentMethods = src.paymentMethods || {
    cash: true,
    smartcard: true,
    tapCard: true,
  };
  const passPolicy = src.passPolicy || 'both';
  const dayPassOn = Boolean(src.dayPassEnabled);
  const capMode = src.fareCapMode || 'none';
  const model: FareModelId = opts?.isSandbox === false ? 'toronto' : src.activeFareModel || 'toronto';

  // Payment & pass ridership multipliers match existing Budget formulas
  const paymentRidershipMult =
    (paymentMethods.tapCard ? 1.04 : 0.97) *
    (paymentMethods.smartcard ? 1.02 : 0.95) *
    (paymentMethods.cash ? 1.0 : 0.98);
  const passRidershipMult =
    (passPolicy === 'both' ? 1.05 : passPolicy === 'monthly' || passPolicy === 'weekly' ? 1.025 : 1.0) *
    (dayPassOn ? 1.018 : 1.0);
  const capRidershipMult = capMode === 'none' ? 1.0 : 1.03;

  const cardFeeDrag = paymentMethods.tapCard ? 0.978 : 1.0;
  const capYieldMult =
    capMode === 'weekly_rides' || capMode === 'weekly_spend'
      ? 0.94
      : capMode === 'monthly_spend' || capMode === 'monthly_rides'
      ? 0.92
      : 1.0;
  const passYieldMult =
    (passPolicy === 'both' ? 0.93 : passPolicy === 'none' ? 1.0 : 0.96) *
    (dayPassOn ? 0.978 : 1.0);

  const avgPassPerRide =
    (passPolicy === 'none'
      ? 0
      : (passPolicy === 'weekly' || passPolicy === 'both' ? 0.08 : 0) *
          ((src.weeklyPassPrice ?? 42) / 14) +
        (passPolicy === 'monthly' || passPolicy === 'both' ? 0.14 : 0) *
          ((src.monthlyPassPrice ?? 148) / 52)) +
    (dayPassOn ? 0.045 * ((src.dayPassPrice ?? 13.5) / 3.4) : 0);

  const transferDiscount = src.transferPolicy === 'timed2h' ? 0.78 : 1.0;
  const regionalBonus = src.regionalCoFare ? 1.012 : 1.0;

  // Base fare elasticity when player adjusts prices away from $3.35 baseline
  const priceDeltaRatio = (src.baseFare - 3.35) / 3.35;
  const priceElasticityMult =
    model === 'toronto' && Math.abs(priceDeltaRatio) < 0.005
      ? 1.0
      : Math.max(0.68, Math.min(1.26, 1 - priceDeltaRatio * 0.24));

  // Model-specific adjustments (active in Sandbox; Budget defaults cleanly to 'toronto')
  let modelFare = src.baseFare;
  let modelRidershipMult = 1.0;
  if (model === 'sydney') {
    const p = src.fareModelPricing?.sydney || FARE_MODEL_PRESETS.sydney.defaultPricing;
    const busM = p.busMultiplier ?? 1.0;
    const scM = p.streetcarMultiplier ?? 1.05;
    const lrtM = p.lrtMultiplier ?? 1.25;
    const subM = p.subwayMultiplier ?? 1.45;
    const modeMult =
      opts?.routeMode === 'subway'
        ? subM
        : opts?.routeMode === 'lrt'
        ? lrtM
        : opts?.routeMode === 'streetcar'
        ? scM
        : opts?.routeMode === 'bus'
        ? busM
        : busM * 0.42 + scM * 0.18 + lrtM * 0.18 + subM * 0.22;
    modelFare = src.baseFare * modeMult;
    modelRidershipMult = 1.03 - Math.max(0, modeMult - 1.15) * 0.11;
  } else if (model === 'dc') {
    const p = src.fareModelPricing?.dc || FARE_MODEL_PRESETS.dc.defaultPricing;
    const perTile = p.perTileRate ?? 0.08;
    const peakPct = p.peakSurchargePct ?? 20;
    const offPeakPct = p.offPeakDiscountPct ?? 15;
    // Assume average trip ~18 tiles (~1.5 km in game scale) with ~42% peak share
    const avgDist = 18 * perTile;
    const avgTodFactor = 0.42 * (1 + peakPct / 100) + 0.58 * (1 - offPeakPct / 100);
    modelFare = (src.baseFare + avgDist) * avgTodFactor;
    const tapPenalty = !paymentMethods.smartcard && !paymentMethods.tapCard ? 0.88 : 1.0;
    modelRidershipMult =
      tapPenalty * (1.02 + Math.min(0.08, offPeakPct * 0.0025) - Math.max(0, peakPct - 15) * 0.0025);
  } else if (model === 'luxembourg') {
    const luxRidershipMult =
      paymentRidershipMult * regionalBonus * 1.34;
    return {
      ridershipMult: luxRidershipMult,
      effectiveFarePerRide: 0,
      transferDiscount: 1.0,
      cardFeeDrag: 1.0,
      capYieldMult: 1.0,
      passYieldMult: 1.0,
      avgPassPerRide: 0,
      modelLabel: getModelLabel('luxembourg'),
    };
  } else if (model === 'london') {
    const p = src.fareModelPricing?.london || FARE_MODEL_PRESETS.london.defaultPricing;
    const zc = Math.max(3, Math.min(5, Math.round(p.londonZoneCount ?? 4)));
    const radii = normalizeLondonRadii(p.londonZoneRadii, zc);
    const extraFee = p.londonExtraZoneFee ?? 1.25;
    const flatBus = p.londonFlatBusFare ?? true;
    const avgRadius = radii.reduce((a, b) => a + b, 0) / Math.max(1, radii.length);
    // Tighter rings mean more average zone crossings per rail trip
    const avgCrossings = Math.max(0.25, Math.min(zc - 1, (zc - 1) * (48 / Math.max(20, avgRadius)) * 0.42));
    const isBus = opts?.routeMode === 'bus';
    if (isBus && flatBus) {
      modelFare = src.baseFare;
      modelRidershipMult = 1.04;
    } else {
      const busShare = !opts?.routeMode && flatBus ? 0.42 : 0;
      const effCrossings = avgCrossings * (1 - busShare);
      modelFare = src.baseFare + effCrossings * extraFee;
      modelRidershipMult = 1.01 - Math.max(0, effCrossings * extraFee - 0.9) * 0.04;
    }
  }

  const ridershipMult =
    paymentRidershipMult *
    passRidershipMult *
    capRidershipMult *
    regionalBonus *
    priceElasticityMult *
    modelRidershipMult;

  const fareboxPerRide =
    modelFare * transferDiscount * cardFeeDrag * capYieldMult * passYieldMult;
  const passPerRide = avgPassPerRide * cardFeeDrag;
  const effectiveFarePerRide = fareboxPerRide + passPerRide;

  return {
    ridershipMult,
    effectiveFarePerRide,
    transferDiscount,
    cardFeeDrag,
    capYieldMult,
    passYieldMult,
    avgPassPerRide,
    modelLabel: getModelLabel(model),
  };
}

export interface FareImpactProjection {
  revDeltaPct: number;
  paxDeltaPct: number;
  avgFareCurrent: number;
  avgFareDraft: number;
}

export function projectFareImpact(
  current: FareNotebookSnapshot,
  draft: FareNotebookSnapshot
): FareImpactProjection {
  const cur = computeEffectiveFareMetrics(current, { isSandbox: true });
  const nxt = computeEffectiveFareMetrics(draft, { isSandbox: true });
  const curRev = cur.ridershipMult * cur.effectiveFarePerRide;
  const nxtRev = nxt.ridershipMult * nxt.effectiveFarePerRide;
  const paxDeltaPct = ((nxt.ridershipMult - cur.ridershipMult) / Math.max(0.001, cur.ridershipMult)) * 100;
  const revDeltaPct =
    curRev < 0.001
      ? nxtRev < 0.001
        ? 0
        : 100
      : ((nxtRev - curRev) / curRev) * 100;
  return {
    revDeltaPct: Math.round(revDeltaPct * 10) / 10,
    paxDeltaPct: Math.round(paxDeltaPct * 10) / 10,
    avgFareCurrent: cur.effectiveFarePerRide,
    avgFareDraft: nxt.effectiveFarePerRide,
  };
}

export function applyFareSnapshotToGameState(
  gameState: GameState,
  snap: FareNotebookSnapshot,
  meta: { label: string; revDeltaPct: number; paxDeltaPct: number; rushed?: boolean; applyRepPenalty?: boolean }
): void {
  const synced = syncComparableFaresOnSave(snap);
  gameState.activeFareModel = synced.activeFareModel;
  gameState.baseFare = synced.baseFare;
  gameState.transferPolicy = synced.transferPolicy;
  gameState.regionalCoFare = synced.regionalCoFare;
  gameState.paymentMethods = { ...synced.paymentMethods };
  gameState.smartcardName = (synced.smartcardName || '').trim().slice(0, 18) || 'Smartcard';
  gameState.passPolicy = synced.passPolicy;
  gameState.dayPassEnabled = synced.dayPassEnabled;
  gameState.dayPassPrice = synced.dayPassPrice;
  gameState.weeklyPassPrice = synced.weeklyPassPrice;
  gameState.monthlyPassPrice = synced.monthlyPassPrice;
  gameState.fareCapMode = synced.fareCapMode;
  gameState.fareCapValue = synced.fareCapValue;
  gameState.fareTransitionNotice = synced.fareTransitionNotice;
  gameState.fareModelPricing = synced.fareModelPricing;
  gameState.pendingFareChange = null;

  if (meta.applyRepPenalty && meta.rushed) {
    const pen = synced.fareTransitionNotice === '2w' ? 7.5 : synced.fareTransitionNotice === '1m' ? 4.0 : 0;
    if (pen > 0) {
      gameState.reputation = Math.max(5, Math.round((gameState.reputation - pen) * 10) / 10);
    }
  }

  const entry: FareChangeLogEntry = {
    day: Math.max(1, Math.floor(gameState.day)),
    label: meta.label,
    modelId: synced.activeFareModel,
    revDeltaPct: meta.revDeltaPct,
    paxDeltaPct: meta.paxDeltaPct,
    rushed: meta.rushed,
  };
  gameState.fareChangeLog = [...(gameState.fareChangeLog || []), entry].slice(-30);
}

export function summarizeDraftChanges(
  orig: FareNotebookSnapshot,
  draft: FareNotebookSnapshot
): { changedKeys: string[]; tabDirty: Record<'general' | Batch1FareModelId, boolean>; label: string } {
  const keys: string[] = [];
  const general = new Set<string>();
  const cityDirty: Record<Batch1FareModelId, boolean> = {
    toronto: false,
    sydney: false,
    dc: false,
    luxembourg: false,
    london: false,
  };

  if (orig.paymentMethods.cash !== draft.paymentMethods.cash) {
    keys.push('pay_cash');
    general.add('pay_cash');
  }
  if (orig.paymentMethods.smartcard !== draft.paymentMethods.smartcard) {
    keys.push('pay_smartcard');
    general.add('pay_smartcard');
  }
  if ((orig.smartcardName || 'Smartcard').trim() !== (draft.smartcardName || 'Smartcard').trim()) {
    keys.push('smartcard_name');
    general.add('smartcard_name');
  }
  if (orig.paymentMethods.tapCard !== draft.paymentMethods.tapCard) {
    keys.push('pay_tap');
    general.add('pay_tap');
  }
  if (orig.regionalCoFare !== draft.regionalCoFare) {
    keys.push('regional_cofare');
    general.add('regional_cofare');
  }
  if (orig.transferPolicy !== draft.transferPolicy) {
    keys.push('transfer_policy');
    general.add('transfer_policy');
  }
  if (orig.dayPassEnabled !== draft.dayPassEnabled) {
    keys.push('pass_day');
    general.add('pass_day');
  }
  if (orig.passPolicy !== draft.passPolicy) {
    keys.push('pass_policy');
    general.add('pass_policy');
  }
  if (orig.fareCapMode !== draft.fareCapMode) {
    keys.push('cap_mode');
    general.add('cap_mode');
  }
  if (orig.fareTransitionNotice !== draft.fareTransitionNotice) {
    keys.push('notice_period');
    general.add('notice_period');
  }

  const activeId = (
    draft.activeFareModel === 'sydney' ||
    draft.activeFareModel === 'dc' ||
    draft.activeFareModel === 'luxembourg' ||
    draft.activeFareModel === 'london'
      ? draft.activeFareModel
      : 'toronto'
  ) as Batch1FareModelId;
  if (orig.activeFareModel !== draft.activeFareModel) {
    keys.push(`model_${activeId}`);
    cityDirty[activeId] = true;
  }

  if (activeId !== 'luxembourg') {
    const pricePairs: [string, number, number][] = [
      [`${activeId}_base`, orig.baseFare, draft.baseFare],
      [`${activeId}_day`, orig.dayPassPrice, draft.dayPassPrice],
      [`${activeId}_weekly`, orig.weeklyPassPrice, draft.weeklyPassPrice],
      [`${activeId}_monthly`, orig.monthlyPassPrice, draft.monthlyPassPrice],
      [`${activeId}_cap`, orig.fareCapValue, draft.fareCapValue],
    ];
    for (const [k, a, b] of pricePairs) {
      if (Math.abs(a - b) > 0.001) {
        keys.push(k);
        cityDirty[activeId] = true;
      }
    }
  }

  // City-specific multipliers / rates
  const os = orig.fareModelPricing.sydney || FARE_MODEL_PRESETS.sydney.defaultPricing;
  const ds = draft.fareModelPricing.sydney || FARE_MODEL_PRESETS.sydney.defaultPricing;
  for (const m of ['busMultiplier', 'streetcarMultiplier', 'lrtMultiplier', 'subwayMultiplier'] as const) {
    if (Math.abs((os[m] ?? 1) - (ds[m] ?? 1)) > 0.001) {
      keys.push(`sydney_${m}`);
      cityDirty.sydney = true;
    }
  }

  const odc = orig.fareModelPricing.dc || FARE_MODEL_PRESETS.dc.defaultPricing;
  const ddc = draft.fareModelPricing.dc || FARE_MODEL_PRESETS.dc.defaultPricing;
  for (const m of ['perTileRate', 'peakSurchargePct', 'offPeakDiscountPct'] as const) {
    if (Math.abs((odc[m] ?? 0) - (ddc[m] ?? 0)) > 0.001) {
      keys.push(`dc_${m}`);
      cityDirty.dc = true;
    }
  }

  const oln = resolveModelPricing(orig, 'london');
  const dln = resolveModelPricing(draft, 'london');
  if ((oln.londonZoneCount ?? 4) !== (dln.londonZoneCount ?? 4)) {
    keys.push('london_londonZoneCount');
    cityDirty.london = true;
  }
  const oRad = normalizeLondonRadii(oln.londonZoneRadii, oln.londonZoneCount ?? 4);
  const dRad = normalizeLondonRadii(dln.londonZoneRadii, dln.londonZoneCount ?? 4);
  if (oRad.length !== dRad.length || oRad.some((r, idx) => Math.abs(r - dRad[idx]) > 0)) {
    keys.push('london_londonZoneRadii');
    cityDirty.london = true;
  }
  if (Math.abs((oln.londonExtraZoneFee ?? 1.25) - (dln.londonExtraZoneFee ?? 1.25)) > 0.001) {
    keys.push('london_londonExtraZoneFee');
    cityDirty.london = true;
  }
  if (Boolean(oln.londonFlatBusFare ?? true) !== Boolean(dln.londonFlatBusFare ?? true)) {
    keys.push('london_londonFlatBusFare');
    cityDirty.london = true;
  }

  const label =
    orig.activeFareModel !== draft.activeFareModel
      ? `Switch to ${getModelLabel(draft.activeFareModel)}`
      : `${getModelLabel(draft.activeFareModel)} (${keys.length} edit${keys.length === 1 ? '' : 's'})`;

  return {
    changedKeys: keys,
    tabDirty: {
      general: general.size > 0,
      toronto: cityDirty.toronto,
      sydney: cityDirty.sydney,
      dc: cityDirty.dc,
      luxembourg: cityDirty.luxembourg,
      london: cityDirty.london,
    },
    label,
  };
}

export function buildPendingFareChange(
  currentDay: number,
  orig: FareNotebookSnapshot,
  draft: FareNotebookSnapshot
): PendingFareChange {
  const { effectiveDay, rushed } = computeEffectiveFareDay(currentDay, draft.fareTransitionNotice);
  const proj = projectFareImpact(orig, draft);
  const summary = summarizeDraftChanges(orig, draft);
  return {
    effectiveDay,
    scheduledOnDay: Math.max(1, Math.floor(currentDay)),
    noticePeriod: draft.fareTransitionNotice,
    patch: cloneSnapshot(draft),
    label: summary.label,
    projectedRevPct: proj.revDeltaPct,
    projectedPaxPct: proj.paxDeltaPct,
    rushed,
  };
}
