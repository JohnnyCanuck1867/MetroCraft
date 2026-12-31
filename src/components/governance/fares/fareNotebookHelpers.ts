import { FareNotebookSnapshot, GameState } from '../../../types/game';
import {
  Batch1FareModelId,
  FARE_MODEL_PRESETS,
  clampZurichZoneCount,
  cloneSnapshot,
  getZurichCoreWardId,
  hasAnyConcessionEnabled,
  isLuxNoticeLocked,
  normalizeLondonRadii,
  normalizeZurichAssignments,
  normalizeZurichPremiumZones,
  resolveConcessionSettings,
  resolveCustomFareConfig,
  resolveModelPricing,
} from '../../../engine/fareModels';

export type NotebookTabId = 'guide' | 'general' | Batch1FareModelId | 'custom' | 'history';

export interface DragToolState {
  tool: 'eraser' | 'stamp';
  x: number;
  y: number;
  dx: number;
  dy: number;
  overStampTarget: boolean;
  overCancelZone: boolean;
}

export type CustomPageSection =
  | 'checklist'
  | 'pricing'
  | 'concessions'
  | 'zones_map'
  | 'zones_rules'
  | 'receipts';

export interface BookPageSlot {
  tab: NotebookTabId;
  subPage: number;
  nextLabel: string;
  customSection?: CustomPageSection;
}

/** Ordered list of checked Custom worksheet sections shared by mini-booklet & post-approval chapter. */
export function getCustomWorksheetSections(draft?: FareNotebookSnapshot): CustomPageSection[] {
  if (!draft) return [];
  const cfg = resolveCustomFareConfig(draft.fareModelPricing.custom);
  const concOn = hasAnyConcessionEnabled(resolveConcessionSettings(draft.concessionSettings));
  const hasWeekly = draft.passPolicy === 'weekly' || draft.passPolicy === 'both';
  const hasMonthly = draft.passPolicy === 'monthly' || draft.passPolicy === 'both';
  const anyPassOrCap =
    draft.dayPassEnabled ||
    hasWeekly ||
    hasMonthly ||
    Boolean(draft.annualPassEnabled) ||
    draft.fareCapMode !== 'none';
  const hasPricing =
    cfg.shortHopEnabled ||
    (anyPassOrCap && cfg.passesEnabled) ||
    cfg.distanceEnabled ||
    cfg.modeMultipliersEnabled ||
    cfg.peakEnabled;

  const sections: CustomPageSection[] = [];
  if (hasPricing) sections.push('pricing');
  if (concOn && cfg.concessionsEnabled) sections.push('concessions');
  if (cfg.zonesEnabled) {
    sections.push('zones_map');
    sections.push('zones_rules');
  }
  return sections;
}

/**
 * Dynamic page array adapting paid city Concessions pages to General options.
 * Custom stays a tidy 2-page chapter (Checklist -> Examples) until approved,
 * then formally binds its saved worksheet pages into the coiled notebook.
 */
export function buildBookPages(
  draft?: FareNotebookSnapshot,
  approvedActiveModel?: string
): BookPageSlot[] {
  const concOn = draft ? hasAnyConcessionEnabled(resolveConcessionSettings(draft.concessionSettings)) : false;
  const pushCity = (
    pages: BookPageSlot[],
    tab: Batch1FareModelId,
    hasMap: boolean,
    nextLabel: string
  ) => {
    pages.push({ tab, subPage: 1, nextLabel: 'Cont.' });
    if (hasMap) {
      pages.push({ tab, subPage: 2, nextLabel: 'Cont.' });
      pages.push({ tab, subPage: 3, nextLabel: concOn ? 'Reduced' : 'Examples' });
      if (concOn) pages.push({ tab, subPage: 4, nextLabel: 'Examples' });
      pages.push({ tab, subPage: concOn ? 5 : 4, nextLabel });
    } else {
      pages.push({ tab, subPage: 2, nextLabel: concOn ? 'Reduced' : 'Examples' });
      if (concOn) pages.push({ tab, subPage: 3, nextLabel: 'Examples' });
      pages.push({ tab, subPage: concOn ? 4 : 3, nextLabel });
    }
  };
  const pages: BookPageSlot[] = [
    { tab: 'guide', subPage: 1, nextLabel: 'Cont.' },
    { tab: 'guide', subPage: 2, nextLabel: 'Next – General' },
    { tab: 'general', subPage: 1, nextLabel: 'Cont.' },
    { tab: 'general', subPage: 2, nextLabel: 'Cont.' },
    { tab: 'general', subPage: 3, nextLabel: 'Next – Toronto' },
  ];
  pushCity(pages, 'toronto', false, 'Next – Sydney');
  pushCity(pages, 'sydney', false, 'Next – DC');
  pushCity(pages, 'dc', false, 'Next – Lux.');
  pages.push(
    { tab: 'luxembourg', subPage: 1, nextLabel: 'Cont.' },
    { tab: 'luxembourg', subPage: 2, nextLabel: 'Next – London' }
  );
  pushCity(pages, 'london', true, 'Next – Zurich');
  pushCity(pages, 'zurich', true, 'Next – Custom');
  const customApproved = approvedActiveModel === 'custom';
  const customSections: CustomPageSection[] = customApproved
    ? ['checklist', ...getCustomWorksheetSections(draft), 'receipts']
    : ['checklist', 'receipts'];

  customSections.forEach((sec, idx) => {
    const nextSec = customSections[idx + 1];
    const nextLabel =
      sec === 'receipts'
        ? 'Next – History'
        : nextSec === 'receipts'
        ? 'Examples'
        : nextSec === 'concessions'
        ? 'Reduced'
        : 'Cont.';
    pages.push({ tab: 'custom', subPage: idx + 1, nextLabel, customSection: sec });
  });

  pages.push({ tab: 'history', subPage: 1, nextLabel: 'End' });
  return pages;
}

export const BOOK_PAGES: BookPageSlot[] = buildBookPages();
export const MAX_BOOK_PAGE = BOOK_PAGES.length;

export function getBookPageForTab(
  tab: NotebookTabId,
  subPage = 1,
  pages: BookPageSlot[] = BOOK_PAGES
): number {
  const idx = pages.findIndex((p) => p.tab === tab && p.subPage === subPage);
  return idx >= 0 ? idx + 1 : 1;
}

export function getBookPageForCustomSection(
  section: CustomPageSection,
  pages: BookPageSlot[] = BOOK_PAGES
): number {
  const idx = pages.findIndex((p) => p.tab === 'custom' && p.customSection === section);
  return idx >= 0 ? idx + 1 : getBookPageForTab('custom', 1, pages);
}

// Help & History = permanent cream bookends (#ece4d2); General = charcoal grey (#3f3f46) w/ cream ink; 7 models = pastel ROYGBIV
export const NOTEBOOK_TABS: { id: NotebookTabId; label: string; shortLabel: string; tint: string; textColor?: string }[] = [
  { id: 'general', label: 'General', shortLabel: 'Gen', tint: '#3f3f46', textColor: '#faf6ed' },
  { id: 'toronto', label: FARE_MODEL_PRESETS.toronto.tabLabel, shortLabel: 'TOR', tint: '#EAC4C9' },
  { id: 'sydney', label: FARE_MODEL_PRESETS.sydney.tabLabel, shortLabel: 'SYD', tint: '#f3d4bd' },
  { id: 'dc', label: FARE_MODEL_PRESETS.dc.tabLabel, shortLabel: 'DC', tint: '#f5e9bd' },
  { id: 'luxembourg', label: FARE_MODEL_PRESETS.luxembourg.tabLabel, shortLabel: 'LUX', tint: '#cde5c8' },
  { id: 'london', label: FARE_MODEL_PRESETS.london.tabLabel, shortLabel: 'LDN', tint: '#c8def2' },
  { id: 'zurich', label: FARE_MODEL_PRESETS.zurich.tabLabel, shortLabel: 'ZRH', tint: '#d1d1ef' },
  { id: 'custom', label: 'Custom', shortLabel: 'CST', tint: '#e3d0ed' },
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
  else if (fieldKey === 'transfer_count_expiry') {
    next.transferCountExpiryMode = orig.transferCountExpiryMode;
    next.transferCountExpiryHours = orig.transferCountExpiryHours;
  }
  else if (fieldKey === 'pass_day') next.dayPassEnabled = orig.dayPassEnabled;
  else if (fieldKey === 'pass_annual') next.annualPassEnabled = orig.annualPassEnabled;
  else if (fieldKey === 'pass_policy') next.passPolicy = orig.passPolicy;
  else if (fieldKey === 'cap_mode') next.fareCapMode = orig.fareCapMode;
  else if (fieldKey === 'notice_period') next.fareTransitionNotice = orig.fareTransitionNotice;
  else if (fieldKey === 'concession_settings') {
    next.concessionSettings = orig.concessionSettings ? { ...orig.concessionSettings } : undefined;
  } else if (fieldKey.endsWith('_concessions')) {
    const id = fieldKey.replace('_concessions', '') as Batch1FareModelId | 'custom';
    next.fareModelPricing[id] = {
      ...(next.fareModelPricing[id] || {}),
      concessions: orig.fareModelPricing[id]?.concessions
        ? { ...orig.fareModelPricing[id]!.concessions }
        : undefined,
    };
  } else if (fieldKey.startsWith('model_')) {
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
