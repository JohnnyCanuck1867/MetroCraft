import {
  CustomFareConfig,
  FareModelPricing,
  FareNotebookSnapshot,
  GameState,
  RiderGroupId,
} from '../../types/game';
import {
  computeRiderGroupFare,
  getEnabledRiderGroups,
  getRiderGroupLabel,
  hasAnyConcessionEnabled,
  resolveConcessionRates,
  resolveConcessionSettings,
  validateConcessionAges,
} from './concessions';
import {
  clampZurichShortHopMinutes,
  clampZurichZoneCount,
  computeZurichTripZoneStats,
  countUnassignedZurichWards,
  formatShortHopHours,
  normalizeZurichPremiumZones,
} from './zurichZones';
import {
  normalizeLondonRadii,
} from './farePresets';
import { formatGameDateShort } from './fareHelpers';
import type { ReceiptLineItem, SampleReceiptData } from '../../components/governance/fares/FareSampleReceipt';

export const DEFAULT_CUSTOM_FARE_CONFIG: CustomFareConfig = {
  name: '',
  concessionsEnabled: false,
  passesEnabled: false,
  shortHopEnabled: false,
  shortHopPrice: 2.5,
  shortHopMinutes: 30,
  distanceEnabled: false,
  modeMultipliersEnabled: false,
  peakEnabled: false,
  zonesEnabled: false,
  activeZoneMode: 'none',
  zoneConnectionFee: 1.25,
  flatBusWhenNoMult: true,
  zoneAppliesToModes: {
    bus: false,
    streetcar: true,
    lrt: true,
    subway: true,
  },
  premiumZonesEnabled: false,
  premiumZoneSurchargeMode: 'extra_zone',
  premiumZoneFlatFee: 1.0,
  premiumPassEnabled: false,
  premiumPassAddonPrice: 18,
};

/** 26 letters × 3–4 sassy alliterative pairings (≥ 80 total). */
export const SASSY_ALLITERATIVE_NAMES: Record<string, string[]> = {
  A: ['Aggressive Arrivals', 'Awkward Avenues', 'Audacious Axles'],
  B: ['Bold Boardings', 'Breezy Bypasses', 'Brazen Buses'],
  C: ['Cheeky Commuters', 'Caffeinated Coaches', 'Chaotic Crossings'],
  D: ['Daring Departures', 'Dramatic Delays', 'Dazzling Depots'],
  E: ['Electric Errands', 'Extraordinary Express', 'Edgy Escalators'],
  F: ['Freaky Fares', 'Fierce Frequencies', 'Fabulous Feeders'],
  G: ['Gridlock Gambits', 'Groovy Guideways', 'Gutsy Gateways'],
  H: ['Hopping Headways', 'Hefty Hubs', 'Hustling Hoppers'],
  I: ['Impulsive Interchanges', 'Iconic Inbounds', 'Intrepid Intervals'],
  J: ['Jazzy Junctions', 'Jaunty Journeys', 'Jostling Jitneys'],
  K: ['Kinetic Kilometres', 'Kooky Kiosks', 'Keen Karts'],
  L: ['Lively Loops', 'Lofty Locals', 'Lucky Layovers'],
  M: ['Metro Mobility', 'Mischievous Metros', 'Mighty Midways'],
  N: ['Nimble Nightbuses', 'Noisy Networks', 'Nifty Nodes'],
  O: ['Outrageous Outbounds', 'Overachieving Overpasses', 'Offbeat Omnibuses'],
  P: ['Peppy Platforms', 'Punchy Passes', 'Priceless Parkways'],
  Q: ['Quirky Queues', 'Quick Quotas', 'Quizzical Quarters'],
  R: ['Rowdy Rails', 'Reckless Ridership', 'Rapid Roundabouts'],
  S: ['Sassy Subways', 'Saucy Streetcars', 'Speedy Shuttles'],
  T: ['Transit Tankers', 'Turbo Transfers', 'Toasty Tokens'],
  U: ['Unruly Upbounds', 'Upbeat Underpasses', 'Urban Uprisers'],
  V: ['Vivacious Viaducts', 'Verve Vehicles', 'Vaulting Vendors'],
  W: ['Wacky Waypoints', 'Wicked Weeklies', 'Wandering Wagons'],
  X: ['Xpress Xings', 'Xenial X-Routes', 'Xtra Xfers'],
  Y: ['Yodeling Yards', 'Yappy Yellowlines', 'Yielding Youthpass'],
  Z: ['Zany Zones', 'Zippy Zingers', 'Zealous Zephyrs'],
};

const ALL_SASSY_NAMES: string[] = Object.values(SASSY_ALLITERATIVE_NAMES).flat();

export function rollSassySchemeName(exclude?: string): string {
  const cleanEx = (exclude || '').trim().toLowerCase();
  const pool = ALL_SASSY_NAMES.filter((n) => n.toLowerCase() !== cleanEx);
  const src = pool.length > 0 ? pool : ALL_SASSY_NAMES;
  return src[Math.floor(Math.random() * src.length)];
}

export function resolveCustomFareConfig(mp?: Partial<FareModelPricing>): CustomFareConfig {
  const raw = mp?.customConfig;
  if (!raw) {
    return {
      ...DEFAULT_CUSTOM_FARE_CONFIG,
      zoneAppliesToModes: { ...DEFAULT_CUSTOM_FARE_CONFIG.zoneAppliesToModes },
    };
  }
  return {
    ...DEFAULT_CUSTOM_FARE_CONFIG,
    ...raw,
    name: typeof raw.name === 'string' ? raw.name.slice(0, 28) : '',
    shortHopMinutes: clampZurichShortHopMinutes(raw.shortHopMinutes ?? 30),
    shortHopPrice: Math.max(0.25, Math.min(15, Number((raw.shortHopPrice ?? 2.5).toFixed(2)))),
    zoneConnectionFee: Math.max(0, Math.min(10, Number((raw.zoneConnectionFee ?? 1.25).toFixed(2)))),
    premiumZoneFlatFee: Math.max(0, Math.min(10, Number((raw.premiumZoneFlatFee ?? 1.0).toFixed(2)))),
    premiumPassAddonPrice: Math.max(1, Math.min(120, Number((raw.premiumPassAddonPrice ?? 18).toFixed(2)))),
    zoneAppliesToModes: {
      bus: Boolean(raw.zoneAppliesToModes?.bus ?? false),
      streetcar: Boolean(raw.zoneAppliesToModes?.streetcar ?? true),
      lrt: Boolean(raw.zoneAppliesToModes?.lrt ?? true),
      subway: Boolean(raw.zoneAppliesToModes?.subway ?? true),
    },
    ringRadiiCache: raw.ringRadiiCache ? [...raw.ringRadiiCache] : undefined,
    ringPremiumZonesCache: raw.ringPremiumZonesCache ? [...raw.ringPremiumZonesCache] : undefined,
    gridAssignmentsCache: raw.gridAssignmentsCache ? { ...raw.gridAssignmentsCache } : undefined,
    gridPremiumZonesCache: raw.gridPremiumZonesCache ? [...raw.gridPremiumZonesCache] : undefined,
  };
}

/** Clears the discarded map cache upon final Stamp ("decisions have consequences"). */
export function collapseUnusedZoneCache(cfg: CustomFareConfig): CustomFareConfig {
  if (!cfg.zonesEnabled || cfg.activeZoneMode === 'none') {
    return {
      ...cfg,
      zonesEnabled: false,
      activeZoneMode: 'none',
      ringCountCache: undefined,
      ringRadiiCache: undefined,
      ringPremiumZonesCache: undefined,
      gridCountCache: undefined,
      gridAssignmentsCache: undefined,
      gridCoreWardIdCache: undefined,
      gridPremiumZonesCache: undefined,
      premiumZonesEnabled: false,
      premiumPassEnabled: false,
    };
  }
  if (cfg.activeZoneMode === 'rings') {
    return {
      ...cfg,
      gridCountCache: undefined,
      gridAssignmentsCache: undefined,
      gridCoreWardIdCache: undefined,
      gridPremiumZonesCache: undefined,
    };
  }
  return {
    ...cfg,
    ringCountCache: undefined,
    ringRadiiCache: undefined,
    ringPremiumZonesCache: undefined,
  };
}

export function areCustomConfigsEqual(a?: CustomFareConfig, b?: CustomFareConfig): boolean {
  const ca = resolveCustomFareConfig({ customConfig: a });
  const cb = resolveCustomFareConfig({ customConfig: b });
  return JSON.stringify(ca) === JSON.stringify(cb);
}

export function customHasOverflowPage(draft: FareNotebookSnapshot): boolean {
  const conc = resolveConcessionSettings(draft.concessionSettings);
  const hasPass =
    draft.dayPassEnabled ||
    Boolean(draft.annualPassEnabled) ||
    draft.passPolicy !== 'none' ||
    draft.fareCapMode !== 'none';
  return hasAnyConcessionEnabled(conc) || hasPass;
}

export interface CustomFareIssue {
  id: string;
  severity: 'error' | 'warning';
  message: string;
  fixLabel?: string;
  fixKey?:
    | 'fix_short_hop'
    | 'fix_day_pass'
    | 'fix_distance_halve'
    | 'fix_distance_off'
    | 'fix_timed_transfer'
    | 'fix_roll_name'
    | 'fix_disable_zones'
    | 'fix_zone_bus_on';
}

export function validateCustomFareScheme(
  draft: FareNotebookSnapshot,
  gs?: Pick<GameState, 'neighbourhoods'>
): { blockers: CustomFareIssue[]; warnings: CustomFareIssue[] } {
  const blockers: CustomFareIssue[] = [];
  const warnings: CustomFareIssue[] = [];
  const mp = draft.fareModelPricing.custom || {};
  const cfg = resolveCustomFareConfig(mp);
  const base = mp.baseFare ?? draft.baseFare ?? 3.35;

  if (!cfg.name.trim()) {
    blockers.push({
      id: 'missing_name',
      severity: 'error',
      message: 'Custom scheme must have a name before stamping.',
      fixLabel: 'Roll Name',
      fixKey: 'fix_roll_name',
    });
  }

  if (cfg.concessionsEnabled) {
    const cs = resolveConcessionSettings(draft.concessionSettings);
    const cr = resolveConcessionRates(mp, 'custom');
    const ageErr = validateConcessionAges(cs, cr);
    if (ageErr) {
      blockers.push({ id: 'age_order', severity: 'error', message: ageErr });
    }
  }

  if (cfg.shortHopEnabled && cfg.shortHopPrice >= base) {
    blockers.push({
      id: 'shorthop_price',
      severity: 'error',
      message: `Short-Hop ($${cfg.shortHopPrice.toFixed(2)}) should be cheaper than Base ($${base.toFixed(2)}).`,
      fixLabel: 'Set −20%',
      fixKey: 'fix_short_hop',
    });
  }

  if (cfg.passesEnabled && draft.dayPassEnabled) {
    const dayP = mp.dayPassPrice ?? draft.dayPassPrice ?? 13.5;
    if (dayP < base) {
      blockers.push({
        id: 'day_pass_low',
        severity: 'error',
        message: `Day Pass ($${dayP.toFixed(2)}) cannot be cheaper than a single Base fare.`,
        fixLabel: 'Set 3.5×',
        fixKey: 'fix_day_pass',
      });
    }
  }

  if (cfg.zonesEnabled && cfg.activeZoneMode === 'neighbourhoods' && cfg.gridAssignmentsCache) {
    const unassigned = countUnassignedZurichWards(cfg.gridAssignmentsCache, gs?.neighbourhoods || []);
    if (unassigned > 0) {
      blockers.push({
        id: 'unassigned_wards',
        severity: 'error',
        message: `${unassigned} neighbourhood${unassigned === 1 ? '' : 's'} still need a zone on the map.`,
      });
    }
  }

  if (cfg.zonesEnabled && cfg.activeZoneMode !== 'none' && cfg.distanceEnabled) {
    warnings.push({
      id: 'double_dip_dist_zone',
      severity: 'warning',
      message: 'Distance + Zones both active — long trips pay both charges.',
      fixLabel: 'Halve $/tile',
      fixKey: 'fix_distance_halve',
    });
  }

  if (
    cfg.zonesEnabled &&
    cfg.activeZoneMode !== 'none' &&
    (cfg.shortHopEnabled || draft.transferPolicy === 'per_board') &&
    draft.transferPolicy === 'per_board'
  ) {
    warnings.push({
      id: 'per_board_zone',
      severity: 'warning',
      message: 'Pay-per-board transfers charge zone riders twice when switching lines.',
      fixLabel: 'Use Timed Window',
      fixKey: 'fix_timed_transfer',
    });
  }

  if (cfg.zonesEnabled && cfg.activeZoneMode !== 'none' && cfg.modeMultipliersEnabled) {
    const anyMode = Object.values(cfg.zoneAppliesToModes).some(Boolean);
    if (!anyMode) {
      warnings.push({
        id: 'zone_no_modes',
        severity: 'warning',
        message: 'Zones are enabled, but no mode pays zone connection fees.',
        fixLabel: 'Enable Rail',
        fixKey: 'fix_zone_bus_on',
      });
    }
  }

  return { blockers, warnings };
}

export function summarizeCustomRecipeLine(draft: FareNotebookSnapshot): string {
  const cfg = resolveCustomFareConfig(draft.fareModelPricing.custom);
  const parts: string[] = [];
  if (cfg.zonesEnabled && cfg.activeZoneMode === 'rings') parts.push(`Rings (${cfg.ringCountCache ?? 4})`);
  else if (cfg.zonesEnabled && cfg.activeZoneMode === 'neighbourhoods') parts.push(`Neighbourhoods (${cfg.gridCountCache ?? 4})`);
  else parts.push('Flat');
  if (cfg.modeMultipliersEnabled) parts.push('Modes');
  if (cfg.distanceEnabled) parts.push('Dist');
  if (cfg.peakEnabled) parts.push('Peak');
  if (cfg.shortHopEnabled) parts.push('Short-Hop');
  if (cfg.premiumZonesEnabled && cfg.zonesEnabled) parts.push('★Prem');
  return parts.join(' · ');
}

export function computeCustomFareMetrics(
  src: Pick<
    GameState,
    | 'baseFare'
    | 'fareModelPricing'
    | 'concessionSettings'
    | 'paymentMethods'
  >,
  opts?: {
    routeMode?: 'bus' | 'streetcar' | 'lrt' | 'subway';
    zurichContext?: Pick<GameState, 'neighbourhoods' | 'neighbourhoodArr' | 'pois'>;
  }
): { avgFare: number; ridershipMult: number } {
  const mp = src.fareModelPricing?.custom || {};
  const cfg = resolveCustomFareConfig(mp);
  let fare = mp.baseFare ?? src.baseFare ?? 3.35;
  let rid = 1.0;

  if (cfg.modeMultipliersEnabled) {
    const busM = mp.busMultiplier ?? 1.0;
    const scM = mp.streetcarMultiplier ?? 1.05;
    const lrtM = mp.lrtMultiplier ?? 1.25;
    const subM = mp.subwayMultiplier ?? 1.45;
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
    fare *= modeMult;
    rid *= 1.02 - Math.max(0, modeMult - 1.15) * 0.09;
  }

  if (cfg.distanceEnabled) {
    const rate = mp.perTileRate ?? 0.08;
    fare += 16 * rate;
    const tapPenalty = src.paymentMethods && !src.paymentMethods.smartcard && !src.paymentMethods.tapCard ? 0.9 : 1.0;
    rid *= tapPenalty;
  }

  if (cfg.zonesEnabled && cfg.activeZoneMode !== 'none') {
    const extraFee = cfg.zoneConnectionFee ?? 1.25;
    const modePays = cfg.modeMultipliersEnabled
      ? opts?.routeMode
        ? cfg.zoneAppliesToModes[opts.routeMode]
        : 0.65
      : opts?.routeMode === 'bus' && cfg.flatBusWhenNoMult
      ? 0
      : 0.72;
    const payWeight = typeof modePays === 'boolean' ? (modePays ? 1 : 0) : modePays;
    let avgCrossings = 0.8;
    if (cfg.activeZoneMode === 'rings') {
      const zc = Math.max(3, Math.min(5, Math.round(cfg.ringCountCache ?? 4)));
      const radii = normalizeLondonRadii(cfg.ringRadiiCache, zc);
      const avgRad = radii.reduce((a, b) => a + b, 0) / Math.max(1, radii.length);
      avgCrossings = Math.max(0.25, Math.min(zc - 1, (zc - 1) * (48 / Math.max(20, avgRad)) * 0.42));
      if (cfg.premiumZonesEnabled && (cfg.ringPremiumZonesCache?.length ?? 0) > 0) {
        avgCrossings += cfg.premiumZoneSurchargeMode === 'extra_zone' ? 0.35 : 0;
      }
    } else {
      const zc = clampZurichZoneCount(cfg.gridCountCache ?? 4);
      const stats = computeZurichTripZoneStats({
        zoneCount: zc,
        doubleCore: cfg.premiumZonesEnabled && (cfg.gridPremiumZonesCache?.length ?? 0) > 0,
        premiumZones: cfg.premiumZonesEnabled ? cfg.gridPremiumZonesCache : [],
        assignments: cfg.gridAssignmentsCache,
        neighbourhoods: opts?.zurichContext?.neighbourhoods,
      });
      avgCrossings = stats.avgExtraZones;
    }
    const zoneCost = avgCrossings * extraFee * payWeight;
    fare += zoneCost;
    if (cfg.premiumZonesEnabled && cfg.premiumZoneSurchargeMode === 'flat_fee') {
      fare += cfg.premiumZoneFlatFee * 0.35 * payWeight;
    }
    rid *= 1.01 - Math.max(0, zoneCost - 1.0) * 0.032;
  }

  if (cfg.peakEnabled) {
    const peakPct = mp.peakSurchargePct ?? 20;
    const offPct = mp.offPeakDiscountPct ?? 15;
    fare *= 0.42 * (1 + peakPct / 100) + 0.58 * (1 - offPct / 100);
    rid *= 1.01 + Math.min(0.06, offPct * 0.002) - Math.max(0, peakPct - 15) * 0.002;
  }

  if (cfg.shortHopEnabled) {
    const shortShare = Math.max(0.08, Math.min(0.22, 0.06 + (cfg.shortHopMinutes / 60) * 0.14));
    const effShort = Math.min(fare, cfg.shortHopPrice);
    fare = fare * (1 - shortShare) + effShort * shortShare;
    rid *= 1.015;
  }

  return { avgFare: Math.max(0.05, fare), ridershipMult: Math.max(0.65, Math.min(1.25, rid)) };
}

/** Builds a curated 1–8 receipt deck reflecting only clauses enabled in the Custom scheme. */
export function buildCustomReceiptDeck(
  draft: FareNotebookSnapshot,
  gs: Pick<GameState, 'day' | 'agencyName'>,
  riderGroup: RiderGroupId = 'adult'
): SampleReceiptData[] {
  const mp = draft.fareModelPricing.custom || {};
  const cfg = resolveCustomFareConfig(mp);
  const base = mp.baseFare ?? draft.baseFare ?? 3.35;
  const displayName = cfg.name.trim() || 'CUSTOM';
  const concSettings = resolveConcessionSettings(draft.concessionSettings);
  const concRates = resolveConcessionRates(mp, 'custom');
  const availableRiderGroups = cfg.concessionsEnabled
    ? getEnabledRiderGroups(concSettings)
    : (['adult'] as RiderGroupId[]);
  const safeGroup: RiderGroupId = availableRiderGroups.includes(riderGroup) ? riderGroup : 'adult';
  const riderMeta = getRiderGroupLabel(safeGroup, concRates);

  const finalize = (
    idx: number,
    tabLabel: string,
    tripTitle: string,
    routeSummary: string,
    timeOnly: string,
    lines: ReceiptLineItem[]
  ): SampleReceiptData => {
    let total = Math.max(0, lines.reduce((s, l) => s + l.amount, 0));
    if (safeGroup !== 'adult' && total > 0) {
      const cr = computeRiderGroupFare(total, safeGroup, concSettings, concRates);
      if (cr.isDiscounted) {
        lines.push({ label: `${riderMeta.full} Concession`, sublabel: cr.note, amount: cr.fare - total });
        total = Math.max(0, cr.fare);
      }
    }
    return {
      tripId: idx,
      tripLabels: [],
      tabLabel,
      tripTitle,
      routeSummary,
      sampleTime: `${formatGameDateShort(gs.day)} · ${timeOnly}`,
      modelLabel: displayName.toUpperCase(),
      riderGroup: safeGroup,
      riderLabel: riderMeta.full,
      availableRiderGroups,
      lines,
      total,
      footerNote: summarizeCustomRecipeLine(draft),
    };
  };

  const slips: SampleReceiptData[] = [];

  // 1. Always: Local Baseline
  slips.push(
    finalize(0, 'Local', 'Local Single Leg', 'Elm St → Market Sq (4 stops)', '11:15 AM', [
      { label: 'Adult Base Fare', amount: base },
    ])
  );

  // 2. Short-Hop
  if (cfg.shortHopEnabled) {
    slips.push(
      finalize(
        slips.length,
        'Short-Hop',
        'Short-Hop Errand',
        `Nearby stops (${formatShortHopHours(cfg.shortHopMinutes)} limit)`,
        '10:40 AM',
        [{ label: `Short-Hop Ticket (${formatShortHopHours(cfg.shortHopMinutes)})`, amount: cfg.shortHopPrice }]
      )
    );
  }

  // 3. Mode Multipliers
  if (cfg.modeMultipliersEnabled) {
    const subM = mp.subwayMultiplier ?? 1.45;
    slips.push(
      finalize(
        slips.length,
        'Rail Tier',
        'Subway Upgrade Trip',
        'Oakwood → Central Hub (Subway)',
        '01:20 PM',
        [{ label: `Base × Subway (${subM.toFixed(2)}×)`, amount: base * subM }]
      )
    );
  }

  // 4. Distance
  if (cfg.distanceEnabled) {
    const rate = mp.perTileRate ?? 0.08;
    const tiles = 18;
    slips.push(
      finalize(
        slips.length,
        'Distance',
        'Tap-Off Distance Trip',
        `Westwood → Harbour (${tiles} tiles)`,
        '02:05 PM',
        [
          { label: 'Boarding Base', amount: base },
          { label: `Distance (${tiles} × $${rate.toFixed(2)})`, amount: tiles * rate },
        ]
      )
    );
  }

  // 5. Peak / Off-Peak
  if (cfg.peakEnabled) {
    const peakPct = mp.peakSurchargePct ?? 20;
    const sub = cfg.modeMultipliersEnabled ? base * (mp.lrtMultiplier ?? 1.25) : base;
    slips.push(
      finalize(
        slips.length,
        'Peak',
        'Rush-Hour Commute',
        'Northgate → Downtown Core',
        '08:22 AM (Peak)',
        [
          { label: cfg.modeMultipliersEnabled ? 'LRT Base Fare' : 'Base Fare', amount: sub },
          { label: `Peak Surcharge (+${peakPct}%)`, amount: sub * (peakPct / 100) },
        ]
      )
    );
  }

  // 6. Cross-Zone (+ Premium if active)
  if (cfg.zonesEnabled && cfg.activeZoneMode !== 'none') {
    const lines: ReceiptLineItem[] = [{ label: 'Zone 1 Base', amount: base }];
    const extraFee = cfg.zoneConnectionFee ?? 1.25;
    lines.push({ label: 'Extra Zone Crossing (+2)', amount: extraFee * 2 });
    if (cfg.premiumZonesEnabled) {
      const premAmt =
        cfg.premiumZoneSurchargeMode === 'extra_zone' ? extraFee : cfg.premiumZoneFlatFee;
      lines.push({
        label:
          cfg.premiumZoneSurchargeMode === 'extra_zone'
            ? '★ Premium Zone (+1 zone)'
            : '★ Premium Zone Surcharge',
        amount: premAmt,
      });
    }
    if (cfg.peakEnabled) {
      const offPct = mp.offPeakDiscountPct ?? 15;
      const run = lines.reduce((s, l) => s + l.amount, 0);
      lines.push({ label: `Off-Peak (−${offPct}%)`, amount: -(run * (offPct / 100)) });
    }
    slips.push(
      finalize(
        slips.length,
        cfg.premiumZonesEnabled ? 'Zone ★' : 'Cross-Zone',
        `${cfg.activeZoneMode === 'rings' ? 'Ring' : 'Neighbourhood'} Cross-Zone Trip`,
        'Outer Suburb → Central Core',
        '05:40 PM',
        lines
      )
    );
  }

  // 7. Pass / Cap coverage
  if (cfg.passesEnabled && (draft.dayPassEnabled || draft.passPolicy !== 'none' || draft.fareCapMode !== 'none')) {
    const lines: ReceiptLineItem[] = [
      {
        label: draft.dayPassEnabled
          ? 'Covered by Day Pass'
          : draft.fareCapMode !== 'none'
          ? 'Covered by Fare Cap'
          : 'Covered by Monthly Pass',
        sublabel: cfg.premiumPassEnabled && cfg.zonesEnabled
          ? `Add-on: +$${cfg.premiumPassAddonPrice.toFixed(2)} Prem. Pass`
          : 'Tap validated — $0.00 charged',
        amount: 0,
      },
    ];
    slips.push(
      finalize(
        slips.length,
        'Pass / Cap',
        'Passholder / Capped Ride',
        'Any Network Line (Validated Tap)',
        '06:15 PM',
        lines
      )
    );
  }

  // Cap total stack at 8 (2 Ideal paperclips × 4 slips max)
  const capped = slips.slice(0, 8);
  const labels = capped.map((s) => s.tabLabel || 'Slip');
  return capped.map((s, i) => ({ ...s, tripId: i, tripLabels: labels }));
}
