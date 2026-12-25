import {
  FareModelId,
  FareModelPricing,
  FareTransitionNotice,
  GRID_H,
  GRID_W,
  GameState,
} from '../../types/game';

export type Batch1FareModelId = 'toronto' | 'sydney' | 'dc' | 'luxembourg' | 'london' | 'zurich';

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
      annualPassPrice: 1480.0,
      fareCapValue: 40.0,
      tier1SpendThreshold: 100,
      tier1DiscountPct: 20,
      tier2SpendThreshold: 150,
      tier2DiscountPct: 50,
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
      annualPassPrice: 1620.0,
      fareCapValue: 45.0,
      tier1SpendThreshold: 110,
      tier1DiscountPct: 20,
      tier2SpendThreshold: 165,
      tier2DiscountPct: 50,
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
      annualPassPrice: 1560.0,
      fareCapValue: 42.0,
      tier1SpendThreshold: 105,
      tier1DiscountPct: 20,
      tier2SpendThreshold: 160,
      tier2DiscountPct: 50,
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
      annualPassPrice: 0,
      fareCapValue: 0,
      tier1SpendThreshold: 0,
      tier1DiscountPct: 0,
      tier2SpendThreshold: 0,
      tier2DiscountPct: 0,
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
      annualPassPrice: 1700.0,
      fareCapValue: 44.0,
      tier1SpendThreshold: 115,
      tier1DiscountPct: 20,
      tier2SpendThreshold: 175,
      tier2DiscountPct: 50,
      londonZoneCount: 4,
      londonZoneRadii: [26, 54, 86],
      londonExtraZoneFee: 1.25,
      londonFlatBusFare: true,
    },
    recommendedTransfer: 'timed2h',
    recommendedCapMode: 'weekly_spend',
  },
  zurich: {
    id: 'zurich',
    tabLabel: 'Zurich',
    shortName: 'ZURICH',
    title: 'Zurich – Zone Grid',
    subtitle: 'Unified municipal zone grid with City Centre 2-zone rule & short timed ticket',
    tabTint: '#ccfbf1',
    summary:
      'Groups neighbourhoods into 4 or 5 interlocking regional zones with one unified ticket across rail, tram, and bus. Regional Rail Co-Fare is automatically locked ON.',
    howItWorks: [
      'Tap neighbourhoods on the Zone Grid Map to regroup them into custom zones.',
      'City Centre counts as 2 zones (+1 zone) on trips entering, leaving, or staying downtown.',
      'Optional Short-Hop offers a discounted timed ticket for quick local errands.',
    ],
    pros: [
      'Seamless transfers across city & regional rail',
      'Custom neighbourhood zone blocks fit any map',
      'Short-hop timed ticket keeps quick trips affordable',
    ],
    cons: [
      'City Centre +1 zone adds cost to downtown commutes',
      'Extra setup to balance zone edges fairly',
      'Short-hop revenue can dip on short hops',
    ],
    defaultPricing: {
      baseFare: 3.1,
      dayPassPrice: 15.5,
      weeklyPassPrice: 46.0,
      monthlyPassPrice: 175.0,
      annualPassPrice: 1750.0,
      fareCapValue: 46.0,
      tier1SpendThreshold: 115,
      tier1DiscountPct: 20,
      tier2SpendThreshold: 175,
      tier2DiscountPct: 50,
      zurichZoneCount: 4,
      zurichDoubleCore: true,
      zurichPremiumZones: [1],
      zurichExtraZoneFee: 1.2,
      zurichShortHopEnabled: true,
      zurichShortHopPrice: 2.6,
      zurichShortHopMinutes: 30,
    },
    recommendedTransfer: 'timed2h',
    recommendedCapMode: 'none',
  },
};

export const BATCH1_CITY_IDS: Batch1FareModelId[] = [
  'toronto',
  'sydney',
  'dc',
  'luxembourg',
  'london',
  'zurich',
];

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
  if (id === 'zurich') {
    return {
      ...FARE_MODEL_PRESETS.zurich.defaultPricing,
      zurichPremiumZones: [
        ...(FARE_MODEL_PRESETS.zurich.defaultPricing.zurichPremiumZones || [1]),
      ],
      zurichZoneAssignments: FARE_MODEL_PRESETS.zurich.defaultPricing.zurichZoneAssignments
        ? { ...FARE_MODEL_PRESETS.zurich.defaultPricing.zurichZoneAssignments }
        : undefined,
    };
  }
  return { ...FARE_MODEL_PRESETS.toronto.defaultPricing };
}
