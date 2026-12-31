import {
  FareChangeLogEntry,
  FareModelId,
  FareNotebookSnapshot,
  GameState,
  PendingFareChange,
} from '../types/game';
import {
  FARE_MODEL_PRESETS,
  getModelLabel,
  normalizeLondonRadii,
} from './fares/farePresets';
import {
  TRANSFER_WINDOW_MAX_MINUTES,
  TRANSFER_WINDOW_MIN_MINUTES,
  computeEffectiveFareDay,
  isZurichCoFareLocked,
} from './fares/fareHelpers';
import {
  clampZurichShortHopMinutes,
  clampZurichZoneCount,
  computeZurichTripZoneStats,
} from './fares/zurichZones';
import {
  computeConcessionSimFactors,
  resolveConcessionRates,
  resolveConcessionSettings,
} from './fares/concessions';
import {
  collapseUnusedZoneCache,
  computeCustomFareMetrics,
} from './fares/customFare';
import {
  cloneSnapshot,
  summarizeDraftChanges,
  syncComparableFaresOnSave,
} from './fares/fareSnapshot';

export * from './fares/farePresets';
export * from './fares/fareHelpers';
export * from './fares/zurichZones';
export * from './fares/concessions';
export * from './fares/customFare';
export * from './fares/fareSnapshot';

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
