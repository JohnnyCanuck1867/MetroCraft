import { FareNotebookSnapshot, GameState } from '../../../types/game';
import {
  Batch1FareModelId,
  FARE_MODEL_PRESETS,
  clampZurichZoneCount,
  cloneSnapshot,
  getZurichCoreWardId,
  isLuxNoticeLocked,
  normalizeLondonRadii,
  normalizeZurichAssignments,
  normalizeZurichPremiumZones,
  resolveModelPricing,
} from '../../../engine/fareModels';

export type NotebookTabId = 'guide' | 'general' | Batch1FareModelId | 'history';

export interface DragToolState {
  tool: 'eraser' | 'stamp';
  x: number;
  y: number;
  dx: number;
  dy: number;
  overStampTarget: boolean;
  overCancelZone: boolean;
}

export const BOOK_PAGES: { tab: NotebookTabId; subPage: number; nextLabel: string }[] = [
  { tab: 'guide', subPage: 1, nextLabel: 'Cont.' },              // Page 01
  { tab: 'guide', subPage: 2, nextLabel: 'Next – General' },     // Page 02
  { tab: 'general', subPage: 1, nextLabel: 'Cont.' },            // Page 03
  { tab: 'general', subPage: 2, nextLabel: 'Next – Toronto' },   // Page 04
  { tab: 'toronto', subPage: 1, nextLabel: 'Cont.' },            // Page 05
  { tab: 'toronto', subPage: 2, nextLabel: 'Next – Sydney' },    // Page 06
  { tab: 'sydney', subPage: 1, nextLabel: 'Cont.' },             // Page 07
  { tab: 'sydney', subPage: 2, nextLabel: 'Next – DC' },         // Page 08
  { tab: 'dc', subPage: 1, nextLabel: 'Cont.' },                 // Page 09
  { tab: 'dc', subPage: 2, nextLabel: 'Next – Luxembourg' },     // Page 10
  { tab: 'luxembourg', subPage: 1, nextLabel: 'Cont.' },         // Page 11
  { tab: 'luxembourg', subPage: 2, nextLabel: 'Next – London' }, // Page 12
  { tab: 'london', subPage: 1, nextLabel: 'Cont.' },             // Page 13
  { tab: 'london', subPage: 2, nextLabel: 'Cont.' },             // Page 14
  { tab: 'london', subPage: 3, nextLabel: 'Next – Zurich' },     // Page 15
  { tab: 'zurich', subPage: 1, nextLabel: 'Cont.' },             // Page 16
  { tab: 'zurich', subPage: 2, nextLabel: 'Cont.' },             // Page 17
  { tab: 'zurich', subPage: 3, nextLabel: 'Next – History' },    // Page 18
  { tab: 'history', subPage: 1, nextLabel: 'End' },              // Page 19
];

export const MAX_BOOK_PAGE = BOOK_PAGES.length;

export function getBookPageForTab(tab: NotebookTabId, subPage = 1): number {
  const idx = BOOK_PAGES.findIndex((p) => p.tab === tab && p.subPage === subPage);
  return idx >= 0 ? idx + 1 : 1;
}

export const NOTEBOOK_TABS: { id: NotebookTabId; label: string; shortLabel: string; tint: string }[] = [
  { id: 'general', label: 'General', shortLabel: 'Gen', tint: '#f1eee4' },
  { id: 'toronto', label: FARE_MODEL_PRESETS.toronto.tabLabel, shortLabel: 'TOR', tint: FARE_MODEL_PRESETS.toronto.tabTint },
  { id: 'sydney', label: FARE_MODEL_PRESETS.sydney.tabLabel, shortLabel: 'SYD', tint: FARE_MODEL_PRESETS.sydney.tabTint },
  { id: 'dc', label: FARE_MODEL_PRESETS.dc.tabLabel, shortLabel: 'DC', tint: FARE_MODEL_PRESETS.dc.tabTint },
  { id: 'luxembourg', label: FARE_MODEL_PRESETS.luxembourg.tabLabel, shortLabel: 'LUX', tint: FARE_MODEL_PRESETS.luxembourg.tabTint },
  { id: 'london', label: FARE_MODEL_PRESETS.london.tabLabel, shortLabel: 'LDN', tint: FARE_MODEL_PRESETS.london.tabTint },
  { id: 'zurich', label: FARE_MODEL_PRESETS.zurich.tabLabel, shortLabel: 'ZRH', tint: FARE_MODEL_PRESETS.zurich.tabTint },
];

export function getTabOrderIndex(tab: NotebookTabId): number {
  if (tab === 'guide') return -1;
  if (tab === 'history') return NOTEBOOK_TABS.length;
  return NOTEBOOK_TABS.findIndex((t) => t.id === tab);
}

export function revertFareSnapshotField(
  prev: FareNotebookSnapshot,
  orig: FareNotebookSnapshot,
  fieldKey: string
): FareNotebookSnapshot {
  const next = cloneSnapshot(prev);
  if (fieldKey === 'pay_cash') next.paymentMethods.cash = orig.paymentMethods.cash;
  else if (fieldKey === 'pay_smartcard') next.paymentMethods.smartcard = orig.paymentMethods.smartcard;
  else if (fieldKey === 'smartcard_name') next.smartcardName = orig.smartcardName;
  else if (fieldKey === 'pay_tap') next.paymentMethods.tapCard = orig.paymentMethods.tapCard;
  else if (fieldKey === 'regional_cofare') next.regionalCoFare = orig.regionalCoFare;
  else if (fieldKey === 'transfer_policy') next.transferPolicy = orig.transferPolicy;
  else if (fieldKey === 'transfer_window') next.transferWindowMinutes = orig.transferWindowMinutes;
  else if (fieldKey === 'max_free_transfers') next.maxFreeTransfers = orig.maxFreeTransfers;
  else if (fieldKey === 'pass_day') next.dayPassEnabled = orig.dayPassEnabled;
  else if (fieldKey === 'pass_annual') next.annualPassEnabled = orig.annualPassEnabled;
  else if (fieldKey === 'pass_policy') next.passPolicy = orig.passPolicy;
  else if (fieldKey === 'cap_mode') next.fareCapMode = orig.fareCapMode;
  else if (fieldKey === 'notice_period') next.fareTransitionNotice = orig.fareTransitionNotice;
  else if (fieldKey.startsWith('model_')) {
    next.activeFareModel = orig.activeFareModel;
  } else if (fieldKey.endsWith('_base')) {
    next.baseFare = orig.baseFare;
    const id = fieldKey.replace('_base', '') as Batch1FareModelId;
    if (next.fareModelPricing[id]) next.fareModelPricing[id]!.baseFare = resolveModelPricing(orig, id).baseFare;
  } else if (fieldKey.endsWith('_day')) {
    next.dayPassPrice = orig.dayPassPrice;
    const id = fieldKey.replace('_day', '') as Batch1FareModelId;
    if (next.fareModelPricing[id]) next.fareModelPricing[id]!.dayPassPrice = resolveModelPricing(orig, id).dayPassPrice;
  } else if (fieldKey.endsWith('_weekly')) {
    next.weeklyPassPrice = orig.weeklyPassPrice;
    const id = fieldKey.replace('_weekly', '') as Batch1FareModelId;
    if (next.fareModelPricing[id]) next.fareModelPricing[id]!.weeklyPassPrice = resolveModelPricing(orig, id).weeklyPassPrice;
  } else if (fieldKey.endsWith('_monthly')) {
    next.monthlyPassPrice = orig.monthlyPassPrice;
    const id = fieldKey.replace('_monthly', '') as Batch1FareModelId;
    if (next.fareModelPricing[id]) next.fareModelPricing[id]!.monthlyPassPrice = resolveModelPricing(orig, id).monthlyPassPrice;
  } else if (fieldKey.endsWith('_annual')) {
    const id = fieldKey.replace('_annual', '') as Batch1FareModelId;
    const origVal = resolveModelPricing(orig, id).annualPassPrice;
    next.annualPassPrice = origVal;
    if (next.fareModelPricing[id]) next.fareModelPricing[id]!.annualPassPrice = origVal;
  } else if (fieldKey.endsWith('_cap')) {
    next.fareCapValue = orig.fareCapValue;
    const id = fieldKey.replace('_cap', '') as Batch1FareModelId;
    if (next.fareModelPricing[id]) next.fareModelPricing[id]!.fareCapValue = resolveModelPricing(orig, id).fareCapValue;
  } else if (fieldKey.endsWith('_t1_spend')) {
    const id = fieldKey.replace('_t1_spend', '') as Batch1FareModelId;
    const origVal = resolveModelPricing(orig, id).tier1SpendThreshold;
    next.tier1SpendThreshold = origVal;
    if (next.fareModelPricing[id]) next.fareModelPricing[id]!.tier1SpendThreshold = origVal;
  } else if (fieldKey.endsWith('_t1_pct')) {
    const id = fieldKey.replace('_t1_pct', '') as Batch1FareModelId;
    const origVal = resolveModelPricing(orig, id).tier1DiscountPct;
    next.tier1DiscountPct = origVal;
    if (next.fareModelPricing[id]) next.fareModelPricing[id]!.tier1DiscountPct = origVal;
  } else if (fieldKey.endsWith('_t2_spend')) {
    const id = fieldKey.replace('_t2_spend', '') as Batch1FareModelId;
    const origVal = resolveModelPricing(orig, id).tier2SpendThreshold;
    next.tier2SpendThreshold = origVal;
    if (next.fareModelPricing[id]) next.fareModelPricing[id]!.tier2SpendThreshold = origVal;
  } else if (fieldKey.endsWith('_t2_pct')) {
    const id = fieldKey.replace('_t2_pct', '') as Batch1FareModelId;
    const origVal = resolveModelPricing(orig, id).tier2DiscountPct;
    next.tier2DiscountPct = origVal;
    if (next.fareModelPricing[id]) next.fareModelPricing[id]!.tier2DiscountPct = origVal;
  } else if (fieldKey.startsWith('sydney_')) {
    const k = fieldKey.replace('sydney_', '') as 'busMultiplier' | 'streetcarMultiplier' | 'lrtMultiplier' | 'subwayMultiplier';
    next.fareModelPricing.sydney = {
      ...resolveModelPricing(next, 'sydney'),
      [k]: resolveModelPricing(orig, 'sydney')[k],
    };
  } else if (fieldKey.startsWith('dc_')) {
    const k = fieldKey.replace('dc_', '') as 'perTileRate' | 'peakSurchargePct' | 'offPeakDiscountPct';
    next.fareModelPricing.dc = {
      ...resolveModelPricing(next, 'dc'),
      [k]: resolveModelPricing(orig, 'dc')[k],
    };
  } else if (fieldKey === 'london_londonZoneCount' || fieldKey === 'london_londonZoneRadii') {
    const origLon = resolveModelPricing(orig, 'london');
    next.fareModelPricing.london = {
      ...resolveModelPricing(next, 'london'),
      londonZoneCount: origLon.londonZoneCount,
      londonZoneRadii: origLon.londonZoneRadii ? [...origLon.londonZoneRadii] : undefined,
    };
  } else if (fieldKey === 'london_londonExtraZoneFee') {
    next.fareModelPricing.london = {
      ...resolveModelPricing(next, 'london'),
      londonExtraZoneFee: resolveModelPricing(orig, 'london').londonExtraZoneFee,
    };
  } else if (fieldKey === 'london_londonFlatBusFare') {
    next.fareModelPricing.london = {
      ...resolveModelPricing(next, 'london'),
      londonFlatBusFare: resolveModelPricing(orig, 'london').londonFlatBusFare,
    };
  } else if (fieldKey === 'zurich_zurichZoneCount' || fieldKey === 'zurich_zurichZoneAssignments') {
    const origZh = resolveModelPricing(orig, 'zurich');
    const origPrem = normalizeZurichPremiumZones(
      origZh.zurichPremiumZones,
      origZh.zurichDoubleCore,
      clampZurichZoneCount(origZh.zurichZoneCount ?? 4)
    );
    next.fareModelPricing.zurich = {
      ...resolveModelPricing(next, 'zurich'),
      zurichZoneCount: origZh.zurichZoneCount,
      zurichCoreWardId: origZh.zurichCoreWardId,
      zurichZoneAssignments: origZh.zurichZoneAssignments
        ? { ...origZh.zurichZoneAssignments }
        : undefined,
      zurichPremiumZones: origPrem,
      zurichDoubleCore: origPrem.length > 0,
    };
  } else if (fieldKey === 'zurich_zurichPremiumZones' || fieldKey === 'zurich_zurichDoubleCore') {
    const origZh = resolveModelPricing(orig, 'zurich');
    const nextZh = resolveModelPricing(next, 'zurich');
    const origPrem = normalizeZurichPremiumZones(
      origZh.zurichPremiumZones,
      origZh.zurichDoubleCore,
      clampZurichZoneCount(nextZh.zurichZoneCount ?? 4)
    );
    next.fareModelPricing.zurich = {
      ...nextZh,
      zurichPremiumZones: origPrem,
      zurichDoubleCore: origPrem.length > 0,
    };
  } else if (fieldKey.startsWith('zurich_')) {
    const k = fieldKey.replace('zurich_', '') as
      | 'zurichExtraZoneFee'
      | 'zurichShortHopEnabled'
      | 'zurichShortHopPrice'
      | 'zurichShortHopMinutes';
    next.fareModelPricing.zurich = {
      ...resolveModelPricing(next, 'zurich'),
      [k]: resolveModelPricing(orig, 'zurich')[k],
    };
  }
  return next;
}

export function activateCityModelOnDraft(
  prev: FareNotebookSnapshot,
  orig: FareNotebookSnapshot,
  id: Batch1FareModelId,
  gameState: GameState
): FareNotebookSnapshot {
  if (prev.activeFareModel === id) {
    return { ...prev, activeFareModel: orig.activeFareModel };
  }
  const mp = resolveModelPricing(prev, id);
  const bumpNotice =
    id === 'luxembourg' &&
    orig.activeFareModel !== 'luxembourg' &&
    isLuxNoticeLocked(prev.fareTransitionNotice);
  return {
    ...prev,
    activeFareModel: id,
    baseFare: id === 'luxembourg' ? 0 : mp.baseFare,
    dayPassPrice: id === 'luxembourg' ? 0 : mp.dayPassPrice,
    weeklyPassPrice: id === 'luxembourg' ? 0 : mp.weeklyPassPrice,
    monthlyPassPrice: id === 'luxembourg' ? 0 : mp.monthlyPassPrice,
    annualPassPrice: id === 'luxembourg' ? 0 : mp.annualPassPrice,
    fareCapValue: id === 'luxembourg' ? 0 : mp.fareCapValue,
    tier1SpendThreshold: id === 'luxembourg' ? 0 : mp.tier1SpendThreshold,
    tier1DiscountPct: id === 'luxembourg' ? 0 : mp.tier1DiscountPct,
    tier2SpendThreshold: id === 'luxembourg' ? 0 : mp.tier2SpendThreshold,
    tier2DiscountPct: id === 'luxembourg' ? 0 : mp.tier2DiscountPct,
    ...(bumpNotice ? { fareTransitionNotice: '2m' as const } : {}),
    ...(id === 'london'
      ? {
          fareModelPricing: {
            ...prev.fareModelPricing,
            london: {
              ...mp,
              londonZoneCount: mp.londonZoneCount ?? 4,
              londonZoneRadii: normalizeLondonRadii(mp.londonZoneRadii, mp.londonZoneCount ?? 4),
              londonExtraZoneFee: mp.londonExtraZoneFee ?? 1.25,
              londonFlatBusFare: mp.londonFlatBusFare ?? true,
            },
          },
        }
      : {}),
    ...(id === 'zurich'
      ? (() => {
          const zc = clampZurichZoneCount(mp.zurichZoneCount ?? 4);
          const prem = normalizeZurichPremiumZones(mp.zurichPremiumZones, mp.zurichDoubleCore, zc);
          return {
            regionalCoFare: true,
            fareModelPricing: {
              ...prev.fareModelPricing,
              zurich: {
                ...mp,
                zurichZoneCount: zc,
                zurichCoreWardId: mp.zurichCoreWardId || getZurichCoreWardId(gameState),
                zurichZoneAssignments: normalizeZurichAssignments(
                  mp.zurichZoneAssignments,
                  gameState,
                  zc
                ),
                zurichPremiumZones: prem,
                zurichDoubleCore: prem.length > 0,
                zurichExtraZoneFee: mp.zurichExtraZoneFee ?? 1.2,
                zurichShortHopEnabled: mp.zurichShortHopEnabled ?? true,
                zurichShortHopPrice: mp.zurichShortHopPrice ?? 2.6,
                zurichShortHopMinutes: mp.zurichShortHopMinutes ?? 30,
              },
            },
          };
        })()
      : {}),
  };
}
