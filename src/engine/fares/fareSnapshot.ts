import {
  FareModelId,
  FareModelPricing,
  FareNotebookSnapshot,
  GameState,
  PassPolicy,
  PaymentMethodsPolicy,
} from '../../types/game';
import {
  BATCH1_CITY_IDS,
  Batch1FareModelId,
  DEFAULT_TRANSITION_NOTICE,
  FARE_MODEL_PRESETS,
  getDefaultPricingForModel,
  getModelLabel,
  normalizeLondonRadii,
} from './farePresets';
import {
  TRANSFER_WINDOW_MAX_MINUTES,
  TRANSFER_WINDOW_MIN_MINUTES,
  isZurichCoFareLocked,
  roundToNickel,
} from './fareHelpers';
import {
  areZurichAssignmentsEqual,
  areZurichPremiumZonesEqual,
  clampZurichShortHopMinutes,
  clampZurichZoneCount,
  getZurichCoreWardId,
  normalizeZurichAssignments,
  normalizeZurichPremiumZones,
} from './zurichZones';
import {
  areConcessionRatesEqual,
  areConcessionSettingsEqual,
  resolveConcessionSettings,
} from './concessions';
import {
  areCustomConfigsEqual,
  resolveCustomFareConfig,
} from './customFare';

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
