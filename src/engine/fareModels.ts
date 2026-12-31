import {
  FareChangeLogEntry,
  FareModelId,
  FareModelPricing,
  FareNotebookSnapshot,
  GameState,
  PassPolicy,
  PaymentMethodsPolicy,
  PendingFareChange,
} from '../types/game';
import {
  BATCH1_CITY_IDS,
  Batch1FareModelId,
  DEFAULT_TRANSITION_NOTICE,
  FARE_MODEL_PRESETS,
  getDefaultPricingForModel,
  getModelLabel,
  normalizeLondonRadii,
} from './fares/farePresets';
import {
  TRANSFER_WINDOW_MAX_MINUTES,
  TRANSFER_WINDOW_MIN_MINUTES,
  computeEffectiveFareDay,
  isZurichCoFareLocked,
  roundToNickel,
} from './fares/fareHelpers';
import {
  areZurichAssignmentsEqual,
  areZurichPremiumZonesEqual,
  clampZurichShortHopMinutes,
  clampZurichZoneCount,
  computeZurichTripZoneStats,
  getZurichCoreWardId,
  normalizeZurichAssignments,
  normalizeZurichPremiumZones,
} from './fares/zurichZones';
import {
  areConcessionRatesEqual,
  areConcessionSettingsEqual,
  computeConcessionSimFactors,
  resolveConcessionRates,
  resolveConcessionSettings,
} from './fares/concessions';
import {
  areCustomConfigsEqual,
  collapseUnusedZoneCache,
  computeCustomFareMetrics,
  resolveCustomFareConfig,
} from './fares/customFare';

export * from './fares/farePresets';
export * from './fares/fareHelpers';
export * from './fares/zurichZones';
export * from './fares/concessions';
export * from './fares/customFare';

export function resolveModelPricing(
  snap: Pick<
    FareNotebookSnapshot,
    | 'fareModelPricing'
    | 'baseFare'
    | 'dayPassPrice'
    | 'weeklyPassPrice'
    | 'monthlyPassPrice'
    | 'annualPassPrice'
    | 'fareCapValue'
    | 'tier1SpendThreshold'
    | 'tier1DiscountPct'
    | 'tier2SpendThreshold'
    | 'tier2DiscountPct'
    | 'activeFareModel'
  >,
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
      annualPassPrice: 0,
      fareCapValue: 0,
      tier1SpendThreshold: 0,
      tier1DiscountPct: 0,
      tier2SpendThreshold: 0,
      tier2DiscountPct: 0,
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
    annualPassPrice: stored.annualPassPrice ?? (isActive ? snap.annualPassPrice : base.annualPassPrice) ?? base.annualPassPrice,
    fareCapValue: stored.fareCapValue ?? (isActive ? snap.fareCapValue : base.fareCapValue),
    tier1SpendThreshold:
      stored.tier1SpendThreshold ??
      (isActive ? snap.tier1SpendThreshold : base.tier1SpendThreshold) ??
      base.tier1SpendThreshold,
    tier1DiscountPct:
      stored.tier1DiscountPct ??
      (isActive ? snap.tier1DiscountPct : base.tier1DiscountPct) ??
      base.tier1DiscountPct,
    tier2SpendThreshold:
      stored.tier2SpendThreshold ??
      (isActive ? snap.tier2SpendThreshold : base.tier2SpendThreshold) ??
      base.tier2SpendThreshold,
    tier2DiscountPct:
      stored.tier2DiscountPct ??
      (isActive ? snap.tier2DiscountPct : base.tier2DiscountPct) ??
      base.tier2DiscountPct,
    ...(id === 'london' && zoneCount !== undefined
      ? {
          londonZoneCount: zoneCount,
          londonZoneRadii: normalizeLondonRadii(stored.londonZoneRadii, zoneCount),
          londonExtraZoneFee: stored.londonExtraZoneFee ?? base.londonExtraZoneFee ?? 1.25,
          londonFlatBusFare: stored.londonFlatBusFare ?? base.londonFlatBusFare ?? true,
        }
      : {}),
    ...(id === 'zurich'
      ? (() => {
          const zc = clampZurichZoneCount(stored.zurichZoneCount ?? base.zurichZoneCount ?? 4);
          const prem = normalizeZurichPremiumZones(
            stored.zurichPremiumZones,
            stored.zurichDoubleCore ?? base.zurichDoubleCore ?? true,
            zc
          );
          return {
            zurichZoneCount: zc,
            zurichZoneAssignments: stored.zurichZoneAssignments
              ? { ...stored.zurichZoneAssignments }
              : undefined,
            zurichCoreWardId: stored.zurichCoreWardId,
            zurichDoubleCore: prem.length > 0,
            zurichPremiumZones: prem,
            zurichExtraZoneFee: stored.zurichExtraZoneFee ?? base.zurichExtraZoneFee ?? 1.2,
            zurichShortHopEnabled: stored.zurichShortHopEnabled ?? base.zurichShortHopEnabled ?? true,
            zurichShortHopPrice: stored.zurichShortHopPrice ?? base.zurichShortHopPrice ?? 2.6,
            zurichShortHopMinutes: clampZurichShortHopMinutes(
              stored.zurichShortHopMinutes ?? base.zurichShortHopMinutes ?? 30
            ),
          };
        })()
      : {}),
  };
}

export function snapshotFromGameState(gs: GameState): FareNotebookSnapshot {
  const activeFareModel: FareModelId =
    gs.activeFareModel === 'sydney' ||
    gs.activeFareModel === 'dc' ||
    gs.activeFareModel === 'luxembourg' ||
    gs.activeFareModel === 'london' ||
    gs.activeFareModel === 'zurich' ||
    gs.activeFareModel === 'custom'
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
  const zurichDef = getDefaultPricingForModel('zurich');
  const zurichStored = gs.fareModelPricing?.zurich || {};
  const zurichZc = clampZurichZoneCount(zurichStored.zurichZoneCount ?? zurichDef.zurichZoneCount ?? 4);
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
    zurich: (() => {
      const prem = normalizeZurichPremiumZones(
        zurichStored.zurichPremiumZones,
        zurichStored.zurichDoubleCore ?? zurichDef.zurichDoubleCore ?? true,
        zurichZc
      );
      return {
        ...zurichDef,
        ...zurichStored,
        zurichZoneCount: zurichZc,
        zurichCoreWardId: zurichStored.zurichCoreWardId || getZurichCoreWardId(gs),
        zurichZoneAssignments: normalizeZurichAssignments(zurichStored.zurichZoneAssignments, gs, zurichZc),
        zurichDoubleCore: prem.length > 0,
        zurichPremiumZones: prem,
        zurichExtraZoneFee: zurichStored.zurichExtraZoneFee ?? zurichDef.zurichExtraZoneFee ?? 1.2,
        zurichShortHopEnabled: zurichStored.zurichShortHopEnabled ?? zurichDef.zurichShortHopEnabled ?? true,
        zurichShortHopPrice: zurichStored.zurichShortHopPrice ?? zurichDef.zurichShortHopPrice ?? 2.6,
        zurichShortHopMinutes: clampZurichShortHopMinutes(
          zurichStored.zurichShortHopMinutes ?? zurichDef.zurichShortHopMinutes ?? 30
        ),
      };
    })(),
    custom: {
      ...FARE_MODEL_PRESETS.toronto.defaultPricing,
      ...(gs.fareModelPricing?.custom || {}),
      customConfig: resolveCustomFareConfig(gs.fareModelPricing?.custom),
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
          annualPassPrice: gs.annualPassPrice ?? pricing[activeFareModel]?.annualPassPrice ?? 1480,
          fareCapValue: gs.fareCapValue ?? pricing[activeFareModel]?.fareCapValue ?? 40,
          tier1SpendThreshold:
            gs.tier1SpendThreshold ?? pricing[activeFareModel]?.tier1SpendThreshold ?? 100,
          tier1DiscountPct:
            gs.tier1DiscountPct ?? pricing[activeFareModel]?.tier1DiscountPct ?? 20,
          tier2SpendThreshold:
            gs.tier2SpendThreshold ?? pricing[activeFareModel]?.tier2SpendThreshold ?? 150,
          tier2DiscountPct:
            gs.tier2DiscountPct ?? pricing[activeFareModel]?.tier2DiscountPct ?? 50,
        };

  return {
    activeFareModel,
    baseFare: activeFareModel === 'luxembourg' ? 0 : gs.baseFare,
    transferPolicy: gs.transferPolicy || 'timed2h',
    transferWindowMinutes: Math.max(
      TRANSFER_WINDOW_MIN_MINUTES,
      Math.min(TRANSFER_WINDOW_MAX_MINUTES, Math.round(gs.transferWindowMinutes ?? 120))
    ),
    maxFreeTransfers: Math.max(0, Math.min(5, Math.round(gs.maxFreeTransfers ?? 0))),
    transferCountExpiryMode: gs.transferCountExpiryMode === 'never' ? 'never' : 'hours',
    transferCountExpiryHours: Math.max(0.5, Math.min(24, Number((gs.transferCountExpiryHours ?? 3).toFixed(1)))),
    regionalCoFare: isZurichCoFareLocked(activeFareModel) ? true : gs.regionalCoFare ?? true,
    paymentMethods,
    smartcardName: (gs.smartcardName || '').trim().slice(0, 18) || 'Smartcard',
    passPolicy,
    dayPassEnabled: gs.dayPassEnabled ?? false,
    annualPassEnabled: gs.annualPassEnabled ?? false,
    dayPassPrice: gs.dayPassPrice ?? 13.5,
    weeklyPassPrice: gs.weeklyPassPrice ?? 36,
    monthlyPassPrice: gs.monthlyPassPrice ?? 148,
    annualPassPrice: gs.annualPassPrice ?? 1480,
    fareCapMode: gs.fareCapMode || 'none',
    fareCapValue: gs.fareCapValue ?? 40,
    tier1SpendThreshold: gs.tier1SpendThreshold ?? 100,
    tier1DiscountPct: gs.tier1DiscountPct ?? 20,
    tier2SpendThreshold: gs.tier2SpendThreshold ?? 150,
    tier2DiscountPct: gs.tier2DiscountPct ?? 50,
    fareTransitionNotice: gs.fareTransitionNotice ?? DEFAULT_TRANSITION_NOTICE,
    concessionSettings: resolveConcessionSettings(gs.concessionSettings),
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
  const cloneZurich = (zp?: Partial<FareModelPricing>) =>
    zp
      ? {
          ...zp,
          zurichZoneAssignments: zp.zurichZoneAssignments
            ? { ...zp.zurichZoneAssignments }
            : undefined,
          zurichPremiumZones: zp.zurichPremiumZones
            ? [...zp.zurichPremiumZones]
            : undefined,
        }
      : undefined;
  const cloneModel = (mp?: Partial<FareModelPricing>) =>
    mp
      ? {
          ...mp,
          concessions: mp.concessions ? { ...mp.concessions } : undefined,
        }
      : undefined;
  return {
    ...s,
    paymentMethods: { ...s.paymentMethods },
    concessionSettings: s.concessionSettings ? { ...s.concessionSettings } : undefined,
    fareModelPricing: {
      toronto: cloneModel(s.fareModelPricing.toronto),
      sydney: cloneModel(s.fareModelPricing.sydney),
      dc: cloneModel(s.fareModelPricing.dc),
      luxembourg: cloneModel(s.fareModelPricing.luxembourg),
      london: cloneLondon(s.fareModelPricing.london)
        ? {
            ...cloneLondon(s.fareModelPricing.london),
            concessions: s.fareModelPricing.london?.concessions
              ? { ...s.fareModelPricing.london.concessions }
              : undefined,
          }
        : undefined,
      zurich: cloneZurich(s.fareModelPricing.zurich)
        ? {
            ...cloneZurich(s.fareModelPricing.zurich),
            concessions: s.fareModelPricing.zurich?.concessions
              ? { ...s.fareModelPricing.zurich.concessions }
              : undefined,
          }
        : undefined,
      custom: s.fareModelPricing.custom
        ? {
            ...s.fareModelPricing.custom,
            concessions: s.fareModelPricing.custom.concessions
              ? { ...s.fareModelPricing.custom.concessions }
              : undefined,
            customConfig: s.fareModelPricing.custom.customConfig
              ? {
                  ...s.fareModelPricing.custom.customConfig,
                  zoneAppliesToModes: {
                    ...s.fareModelPricing.custom.customConfig.zoneAppliesToModes,
                  },
                  ringRadiiCache: s.fareModelPricing.custom.customConfig.ringRadiiCache
                    ? [...s.fareModelPricing.custom.customConfig.ringRadiiCache]
                    : undefined,
                  ringPremiumZonesCache: s.fareModelPricing.custom.customConfig.ringPremiumZonesCache
                    ? [...s.fareModelPricing.custom.customConfig.ringPremiumZonesCache]
                    : undefined,
                  gridAssignmentsCache: s.fareModelPricing.custom.customConfig.gridAssignmentsCache
                    ? { ...s.fareModelPricing.custom.customConfig.gridAssignmentsCache }
                    : undefined,
                  gridPremiumZonesCache: s.fareModelPricing.custom.customConfig.gridPremiumZonesCache
                    ? [...s.fareModelPricing.custom.customConfig.gridPremiumZonesCache]
                    : undefined,
                }
              : undefined,
          }
        : undefined,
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
      annualPassPrice: Math.round((preset.annualPassPrice ?? preset.monthlyPassPrice * 10) * ratio),
      fareCapValue: Math.round(preset.fareCapValue * ratio),
      tier1SpendThreshold: Math.round((preset.tier1SpendThreshold ?? 100) * ratio),
      tier2SpendThreshold: Math.round((preset.tier2SpendThreshold ?? 150) * ratio),
      ...(id === 'zurich'
        ? {
            zurichExtraZoneFee: roundToNickel((preset.zurichExtraZoneFee ?? 1.2) * ratio),
            zurichShortHopPrice: roundToNickel((preset.zurichShortHopPrice ?? 2.6) * ratio),
            zurichZoneAssignments: existing.zurichZoneAssignments
              ? { ...existing.zurichZoneAssignments }
              : undefined,
            zurichPremiumZones: existing.zurichPremiumZones
              ? [...existing.zurichPremiumZones]
              : undefined,
          }
        : {}),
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
    | 'transferWindowMinutes'
    | 'maxFreeTransfers'
    | 'transferCountExpiryMode'
    | 'transferCountExpiryHours'
    | 'regionalCoFare'
    | 'paymentMethods'
    | 'passPolicy'
    | 'weeklyPassPrice'
    | 'monthlyPassPrice'
    | 'annualPassPrice'
    | 'fareCapMode'
    | 'fareCapValue'
    | 'tier1SpendThreshold'
    | 'tier1DiscountPct'
    | 'tier2SpendThreshold'
    | 'tier2DiscountPct'
    | 'activeFareModel'
    | 'dayPassEnabled'
    | 'annualPassEnabled'
    | 'dayPassPrice'
    | 'fareModelPricing'
    | 'concessionSettings'
  >,
  opts?: {
    isSandbox?: boolean;
    routeMode?: 'bus' | 'streetcar' | 'lrt' | 'subway';
    zurichContext?: Pick<GameState, 'neighbourhoods' | 'neighbourhoodArr' | 'pois'>;
  }
): EffectiveFareMetrics {
  const paymentMethods = src.paymentMethods || {
    cash: true,
    smartcard: true,
    tapCard: true,
  };
  const passPolicy = src.passPolicy || 'both';
  const dayPassOn = Boolean(src.dayPassEnabled);
  const annualPassOn = Boolean(src.annualPassEnabled);
  const capMode = src.fareCapMode || 'none';
  const model: FareModelId = opts?.isSandbox === false ? 'toronto' : src.activeFareModel || 'toronto';

  // Payment & pass ridership multipliers match existing Budget formulas
  const paymentRidershipMult =
    (paymentMethods.tapCard ? 1.04 : 0.97) *
    (paymentMethods.smartcard ? 1.02 : 0.95) *
    (paymentMethods.cash ? 1.0 : 0.98);
  const passRidershipMult =
    (passPolicy === 'both' ? 1.05 : passPolicy === 'monthly' || passPolicy === 'weekly' ? 1.025 : 1.0) *
    (dayPassOn ? 1.018 : 1.0) *
    (annualPassOn && model !== 'luxembourg' ? 1.015 : 1.0);
  const capRidershipMult =
    capMode === 'none'
      ? 1.0
      : capMode === 'monthly_tiered'
      ? 1.035
      : 1.03;

  const cardFeeDrag = paymentMethods.tapCard ? 0.978 : 1.0;

  let capYieldMult = 1.0;
  if (capMode === 'weekly_rides' || capMode === 'weekly_spend') {
    capYieldMult = 0.94;
  } else if (capMode === 'monthly_spend' || capMode === 'monthly_rides') {
    capYieldMult = 0.92;
  } else if (capMode === 'monthly_tiered' && model !== 'luxembourg') {
    const mp = src.fareModelPricing?.[model];
    const t1Spend = Math.max(20, src.tier1SpendThreshold ?? mp?.tier1SpendThreshold ?? 100);
    const t1Pct = Math.max(0, Math.min(90, src.tier1DiscountPct ?? mp?.tier1DiscountPct ?? 20)) / 100;
    const t2Spend = Math.max(t1Spend + 10, src.tier2SpendThreshold ?? mp?.tier2SpendThreshold ?? 150);
    const t2Pct = Math.max(t1Pct * 100, Math.min(100, src.tier2DiscountPct ?? mp?.tier2DiscountPct ?? 50)) / 100;
    const refBase = Math.max(0.5, src.baseFare || 3.35);
    const t1Reach = Math.max(0.1, Math.min(1.4, (refBase * 30) / t1Spend));
    const t2Reach = Math.max(0.05, Math.min(1.3, (refBase * 45) / t2Spend));
    const weightedDisc = Math.min(0.2, 0.24 * t1Reach * t1Pct + 0.1 * t2Reach * Math.max(0, t2Pct - t1Pct));
    capYieldMult = Math.max(0.8, Math.min(0.99, 1 - weightedDisc));
  }

  const passYieldMult =
    (passPolicy === 'both' ? 0.93 : passPolicy === 'none' ? 1.0 : 0.96) *
    (dayPassOn ? 0.978 : 1.0) *
    (annualPassOn && model !== 'luxembourg' ? 0.97 : 1.0);

  const avgPassPerRide =
    (passPolicy === 'none'
      ? 0
      : (passPolicy === 'weekly' || passPolicy === 'both' ? 0.08 : 0) *
          ((src.weeklyPassPrice ?? 42) / 14) +
        (passPolicy === 'monthly' || passPolicy === 'both' ? 0.14 : 0) *
          ((src.monthlyPassPrice ?? 148) / 52)) +
    (dayPassOn ? 0.045 * ((src.dayPassPrice ?? 13.5) / 3.4) : 0) +
    (annualPassOn && model !== 'luxembourg'
      ? 0.055 * ((src.annualPassPrice ?? 1480) / 560)
      : 0);

  let transferDiscount = 1.0;
  let transferRidershipMult = 1.0;
  if (src.transferPolicy === 'timed2h') {
    const winMin = Math.max(
      TRANSFER_WINDOW_MIN_MINUTES,
      Math.min(TRANSFER_WINDOW_MAX_MINUTES, src.transferWindowMinutes ?? 120)
    );
    const winDelta = (winMin - 120) / 120;
    transferDiscount = Math.max(0.68, Math.min(0.92, 0.78 - winDelta * 0.1));
    transferRidershipMult = Math.max(0.96, Math.min(1.04, 1 + winDelta * 0.025));
  } else {
    const maxFree = Math.max(0, Math.min(5, Math.round(src.maxFreeTransfers ?? 0)));
    const expiryMode = src.transferCountExpiryMode ?? 'hours';
    const expiryHours = Math.max(0.5, Math.min(24, src.transferCountExpiryHours ?? 3));
    const expiryLeak =
      maxFree === 0
        ? 0
        : expiryMode === 'never'
        ? 0.032
        : Math.max(0, (expiryHours - 3) * 0.0025);
    transferDiscount = maxFree === 0 ? 1.0 : Math.max(0.72, 1.0 - maxFree * 0.052 - expiryLeak);
    transferRidershipMult = 1 + maxFree * 0.012 + (expiryMode === 'never' && maxFree > 0 ? 0.01 : 0);
  }

  const regionalBonus = isZurichCoFareLocked(model) || src.regionalCoFare ? 1.012 : 1.0;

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
  } else if (model === 'zurich') {
    const p = src.fareModelPricing?.zurich || FARE_MODEL_PRESETS.zurich.defaultPricing;
    const zc = clampZurichZoneCount(p.zurichZoneCount ?? 4);
    const doubleCore = p.zurichDoubleCore ?? true;
    const extraFee = Math.max(0, p.zurichExtraZoneFee ?? 1.2);
    const shortHopOn = p.zurichShortHopEnabled ?? true;
    const shortHopPrice = Math.max(0.5, p.zurichShortHopPrice ?? 2.6);
    const shortHopMins = clampZurichShortHopMinutes(p.zurichShortHopMinutes ?? 30);
    const stats = computeZurichTripZoneStats({
      zoneCount: zc,
      doubleCore,
      premiumZones: p.zurichPremiumZones,
      assignments: p.zurichZoneAssignments,
      neighbourhoods: opts?.zurichContext?.neighbourhoods,
    });
    const fullFare = src.baseFare + stats.avgExtraZones * extraFee;
    if (shortHopOn) {
      const shortShare = Math.max(0.08, Math.min(0.24, 0.06 + (shortHopMins / 60) * 0.16));
      const effShortFare = Math.min(fullFare, shortHopPrice);
      const savingsRatio = Math.max(0, (fullFare - effShortFare) / Math.max(0.5, fullFare));
      modelFare = fullFare * (1 - shortShare) + effShortFare * shortShare;
      modelRidershipMult =
        1.015 +
        shortShare * savingsRatio * 0.18 -
        Math.max(0, stats.avgExtraZones * extraFee - 1.15) * 0.032;
    } else {
      modelFare = fullFare;
      modelRidershipMult = 1.01 - Math.max(0, stats.avgExtraZones * extraFee - 1.15) * 0.034;
    }
  } else if (model === 'custom') {
    const cm = computeCustomFareMetrics(src, {
      routeMode: opts?.routeMode,
      zurichContext: opts?.zurichContext,
    });
    modelFare = cm.avgFare;
    modelRidershipMult = cm.ridershipMult;
  }

  const concFactors = computeConcessionSimFactors(
    modelFare,
    src.concessionSettings,
    resolveConcessionRates(src.fareModelPricing?.[model], model)
  );

  const ridershipMult =
    paymentRidershipMult *
    passRidershipMult *
    capRidershipMult *
    transferRidershipMult *
    regionalBonus *
    priceElasticityMult *
    modelRidershipMult *
    concFactors.ridershipMult;

  const fareboxPerRide =
    modelFare *
    concFactors.avgFareMult *
    transferDiscount *
    cardFeeDrag *
    capYieldMult *
    passYieldMult;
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
  draft: FareNotebookSnapshot,
  zurichContext?: Pick<GameState, 'neighbourhoods' | 'neighbourhoodArr' | 'pois'>
): FareImpactProjection {
  const cur = computeEffectiveFareMetrics(current, { isSandbox: true, zurichContext });
  const nxt = computeEffectiveFareMetrics(draft, { isSandbox: true, zurichContext });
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
  // On final Stamp, collapse Schrödinger's map: discard unselected zone cache permanently
  if (synced.fareModelPricing.custom?.customConfig) {
    synced.fareModelPricing.custom = {
      ...synced.fareModelPricing.custom,
      customConfig: collapseUnusedZoneCache(synced.fareModelPricing.custom.customConfig),
    };
  }
  gameState.activeFareModel = synced.activeFareModel;
  gameState.baseFare = synced.baseFare;
  gameState.transferPolicy = synced.transferPolicy;
  gameState.transferWindowMinutes = synced.transferWindowMinutes ?? 120;
  gameState.maxFreeTransfers = synced.maxFreeTransfers ?? 0;
  gameState.transferCountExpiryMode = synced.transferCountExpiryMode ?? 'hours';
  gameState.transferCountExpiryHours = Math.max(0.5, Math.min(24, Number((synced.transferCountExpiryHours ?? 3).toFixed(1))));
  gameState.regionalCoFare = isZurichCoFareLocked(synced.activeFareModel)
    ? true
    : synced.regionalCoFare;
  gameState.paymentMethods = { ...synced.paymentMethods };
  gameState.smartcardName = (synced.smartcardName || '').trim().slice(0, 18) || 'Smartcard';
  gameState.passPolicy = synced.passPolicy;
  gameState.dayPassEnabled = synced.dayPassEnabled;
  gameState.annualPassEnabled = synced.annualPassEnabled ?? false;
  gameState.dayPassPrice = synced.dayPassPrice;
  gameState.weeklyPassPrice = synced.weeklyPassPrice;
  gameState.monthlyPassPrice = synced.monthlyPassPrice;
  gameState.annualPassPrice = synced.annualPassPrice ?? 1480;
  gameState.fareCapMode = synced.fareCapMode;
  gameState.fareCapValue = synced.fareCapValue;
  gameState.tier1SpendThreshold = synced.tier1SpendThreshold ?? 100;
  gameState.tier1DiscountPct = synced.tier1DiscountPct ?? 20;
  gameState.tier2SpendThreshold = synced.tier2SpendThreshold ?? 150;
  gameState.tier2DiscountPct = synced.tier2DiscountPct ?? 50;
  gameState.fareTransitionNotice = synced.fareTransitionNotice;
  gameState.concessionSettings = resolveConcessionSettings(synced.concessionSettings);
  gameState.fareModelPricing = synced.fareModelPricing;
  gameState.pendingFareChange = null;

  if (meta.applyRepPenalty && meta.rushed) {
    const pen = synced.fareTransitionNotice === '2w' ? 7.5 : synced.fareTransitionNotice === '1m' ? 4.0 : 0;
    if (pen > 0) {
      gameState.reputation = Math.max(5, Math.round((gameState.reputation - pen) * 10) / 10);
    }
  }

  const customName =
    synced.activeFareModel === 'custom'
      ? (synced.fareModelPricing.custom?.customConfig?.name || '').trim() || undefined
      : undefined;

  const entry: FareChangeLogEntry = {
    day: Math.max(1, Math.floor(gameState.day)),
    label: customName ? customName : meta.label,
    modelId: synced.activeFareModel,
    customName,
    revDeltaPct: meta.revDeltaPct,
    paxDeltaPct: meta.paxDeltaPct,
    rushed: meta.rushed,
    snapshot: cloneSnapshot(synced),
  };
  gameState.fareChangeLog = [...(gameState.fareChangeLog || []), entry].slice(-30);
}

export function summarizeDraftChanges(
  orig: FareNotebookSnapshot,
  draft: FareNotebookSnapshot
): { changedKeys: string[]; tabDirty: Record<'general' | Batch1FareModelId | 'custom', boolean>; label: string } {
  const keys: string[] = [];
  const general = new Set<string>();
  const cityDirty: Record<Batch1FareModelId | 'custom', boolean> = {
    toronto: false,
    sydney: false,
    dc: false,
    luxembourg: false,
    london: false,
    zurich: false,
    custom: false,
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
  if ((orig.transferWindowMinutes ?? 120) !== (draft.transferWindowMinutes ?? 120)) {
    keys.push('transfer_window');
    general.add('transfer_window');
  }
  if ((orig.maxFreeTransfers ?? 0) !== (draft.maxFreeTransfers ?? 0)) {
    keys.push('max_free_transfers');
    general.add('max_free_transfers');
  }
  if ((orig.transferCountExpiryMode ?? 'hours') !== (draft.transferCountExpiryMode ?? 'hours')) {
    keys.push('transfer_count_expiry');
    general.add('transfer_count_expiry');
  }
  if (Math.abs((orig.transferCountExpiryHours ?? 3) - (draft.transferCountExpiryHours ?? 3)) > 0.04) {
    keys.push('transfer_count_expiry');
    general.add('transfer_count_expiry');
  }
  if (orig.dayPassEnabled !== draft.dayPassEnabled) {
    keys.push('pass_day');
    general.add('pass_day');
  }
  if (Boolean(orig.annualPassEnabled) !== Boolean(draft.annualPassEnabled)) {
    keys.push('pass_annual');
    general.add('pass_annual');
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
  if (!areConcessionSettingsEqual(orig.concessionSettings, draft.concessionSettings)) {
    keys.push('concession_settings');
    general.add('concession_settings');
  }

  const activeId = (
    draft.activeFareModel === 'sydney' ||
    draft.activeFareModel === 'dc' ||
    draft.activeFareModel === 'luxembourg' ||
    draft.activeFareModel === 'london' ||
    draft.activeFareModel === 'zurich' ||
    draft.activeFareModel === 'custom'
      ? draft.activeFareModel
      : 'toronto'
  ) as Batch1FareModelId | 'custom';
  if (orig.activeFareModel !== draft.activeFareModel) {
    keys.push(`model_${activeId}`);
    cityDirty[activeId] = true;
  }

  if (activeId !== 'luxembourg' && activeId !== 'custom') {
    const pricePairs: [string, number, number][] = [
      [`${activeId}_base`, orig.baseFare, draft.baseFare],
      [`${activeId}_day`, orig.dayPassPrice, draft.dayPassPrice],
      [`${activeId}_weekly`, orig.weeklyPassPrice, draft.weeklyPassPrice],
      [`${activeId}_monthly`, orig.monthlyPassPrice, draft.monthlyPassPrice],
      [`${activeId}_annual`, orig.annualPassPrice ?? resolveModelPricing(orig, activeId).annualPassPrice ?? 1480, draft.annualPassPrice ?? resolveModelPricing(draft, activeId).annualPassPrice ?? 1480],
      [`${activeId}_cap`, orig.fareCapValue, draft.fareCapValue],
      [`${activeId}_t1_spend`, orig.tier1SpendThreshold ?? 100, draft.tier1SpendThreshold ?? 100],
      [`${activeId}_t1_pct`, orig.tier1DiscountPct ?? 20, draft.tier1DiscountPct ?? 20],
      [`${activeId}_t2_spend`, orig.tier2SpendThreshold ?? 150, draft.tier2SpendThreshold ?? 150],
      [`${activeId}_t2_pct`, orig.tier2DiscountPct ?? 50, draft.tier2DiscountPct ?? 50],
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

  const ozh = resolveModelPricing(orig, 'zurich');
  const dzh = resolveModelPricing(draft, 'zurich');
  if (clampZurichZoneCount(ozh.zurichZoneCount) !== clampZurichZoneCount(dzh.zurichZoneCount)) {
    keys.push('zurich_zurichZoneCount');
    cityDirty.zurich = true;
  }
  if (!areZurichAssignmentsEqual(ozh.zurichZoneAssignments, dzh.zurichZoneAssignments)) {
    keys.push('zurich_zurichZoneAssignments');
    cityDirty.zurich = true;
  }
  const oPrem = normalizeZurichPremiumZones(
    ozh.zurichPremiumZones,
    ozh.zurichDoubleCore ?? true,
    clampZurichZoneCount(ozh.zurichZoneCount)
  );
  const dPrem = normalizeZurichPremiumZones(
    dzh.zurichPremiumZones,
    dzh.zurichDoubleCore ?? true,
    clampZurichZoneCount(dzh.zurichZoneCount)
  );
  if (!areZurichPremiumZonesEqual(oPrem, dPrem)) {
    keys.push('zurich_zurichPremiumZones');
    cityDirty.zurich = true;
  }
  if (Math.abs((ozh.zurichExtraZoneFee ?? 1.2) - (dzh.zurichExtraZoneFee ?? 1.2)) > 0.001) {
    keys.push('zurich_zurichExtraZoneFee');
    cityDirty.zurich = true;
  }
  if (Boolean(ozh.zurichShortHopEnabled ?? true) !== Boolean(dzh.zurichShortHopEnabled ?? true)) {
    keys.push('zurich_zurichShortHopEnabled');
    cityDirty.zurich = true;
  }
  if (Math.abs((ozh.zurichShortHopPrice ?? 2.6) - (dzh.zurichShortHopPrice ?? 2.6)) > 0.001) {
    keys.push('zurich_zurichShortHopPrice');
    cityDirty.zurich = true;
  }
  if (clampZurichShortHopMinutes(ozh.zurichShortHopMinutes) !== clampZurichShortHopMinutes(dzh.zurichShortHopMinutes)) {
    keys.push('zurich_zurichShortHopMinutes');
    cityDirty.zurich = true;
  }

  for (const cid of BATCH1_CITY_IDS) {
    if (cid === 'luxembourg') continue;
    if (!areConcessionRatesEqual(orig.fareModelPricing[cid]?.concessions, draft.fareModelPricing[cid]?.concessions, cid)) {
      keys.push(`${cid}_concessions`);
      cityDirty[cid] = true;
    }
  }

  const ocmp = orig.fareModelPricing.custom;
  const dcmp = draft.fareModelPricing.custom;
  if (!areCustomConfigsEqual(ocmp?.customConfig, dcmp?.customConfig)) {
    keys.push('custom_config');
    cityDirty.custom = true;
  }
  if (!areConcessionRatesEqual(ocmp?.concessions, dcmp?.concessions, 'custom')) {
    keys.push('custom_concessions');
    cityDirty.custom = true;
  }
  for (const k of [
    'baseFare',
    'dayPassPrice',
    'weeklyPassPrice',
    'monthlyPassPrice',
    'annualPassPrice',
    'fareCapValue',
    'busMultiplier',
    'streetcarMultiplier',
    'lrtMultiplier',
    'subwayMultiplier',
    'perTileRate',
    'peakSurchargePct',
    'offPeakDiscountPct',
  ] as const) {
    if (Math.abs((ocmp?.[k] ?? 0) - (dcmp?.[k] ?? 0)) > 0.001) {
      keys.push(`custom_${k}`);
      cityDirty.custom = true;
    }
  }

  const customLabel = (dcmp?.customConfig?.name || '').trim();
  const label =
    draft.activeFareModel === 'custom' && customLabel
      ? customLabel
      : orig.activeFareModel !== draft.activeFareModel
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
      zurich: cityDirty.zurich,
      custom: cityDirty.custom,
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
