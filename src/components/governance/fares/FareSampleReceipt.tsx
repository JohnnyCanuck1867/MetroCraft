import React from 'react';
import { FareNotebookSnapshot, GameState, RiderGroupId } from '../../../types/game';
import {
  Batch1FareModelId,
  clampZurichZoneCount,
  computeRiderGroupFare,
  formatGameDateShort,
  formatShortHopHours,
  getEnabledRiderGroups,
  getModelLabel,
  getRiderGroupLabel,
  normalizeZurichPremiumZones,
  resolveConcessionRates,
  resolveConcessionSettings,
  resolveModelPricing,
} from '../../../engine/fareModels';
import { X } from 'lucide-react';

export interface ReceiptLineItem {
  label: string;
  sublabel?: string;
  amount: number;
}

export interface SampleReceiptData {
  tripId: number;
  tripLabels: string[];
  tripTitle: string;
  routeSummary: string;
  sampleTime: string;
  modelLabel: string;
  riderGroup?: RiderGroupId;
  riderLabel?: string;
  availableRiderGroups?: RiderGroupId[];
  lines: ReceiptLineItem[];
  total: number;
  footerNote: string;
  tabLabel?: string;
}

/** Fixed 8-digit zero-padded serial number for thermal transit tickets. */
export function generateReceiptSerial(): string {
  const n = Math.floor(Math.random() * 100_000_000);
  return String(n).padStart(8, '0');
}

const fmtMoney = (v: number) => `$${Math.max(0, v).toFixed(2)}`;

export function computeSampleReceipt(
  draft: FareNotebookSnapshot,
  gameState: Pick<GameState, 'day' | 'agencyName'>,
  tripIndex: number,
  modelOverride?: Batch1FareModelId,
  riderGroup: RiderGroupId = 'adult'
): SampleReceiptData {
  const idx = ((tripIndex % 3) + 3) % 3;
  const model: Batch1FareModelId =
    modelOverride ?? (draft.activeFareModel === 'custom' ? 'toronto' : draft.activeFareModel);
  const mp = resolveModelPricing(draft, model);
  const modelLabel = getModelLabel(model);
  const cardName = (draft.smartcardName || 'Smartcard').trim() || 'Smartcard';
  const concSettings = resolveConcessionSettings(draft.concessionSettings);
  const concRates = resolveConcessionRates(mp, model);
  const availableRiderGroups = model === 'luxembourg' ? (['adult'] as RiderGroupId[]) : getEnabledRiderGroups(concSettings);
  const safeRiderGroup: RiderGroupId = availableRiderGroups.includes(riderGroup) ? riderGroup : 'adult';

  const lines: ReceiptLineItem[] = [];
  let tripLabels: [string, string, string] = ['Local', 'Transfer', 'Regional'];
  let tripTitle = '';
  let routeSummary = '';
  let sampleTimeOnly = '11:15 AM';

  if (model === 'luxembourg') {
    tripLabels = ['Local Bus', 'Subway', 'Regional'];
    if (idx === 0) {
      tripTitle = 'Local Bus · Network Ride';
      routeSummary = 'Elm St → Market Sq (4 stops)';
      sampleTimeOnly = '11:15 AM';
      lines.push({ label: 'Local Bus Boarding', sublabel: 'Zero-fare network', amount: 0 });
    } else if (idx === 1) {
      tripTitle = 'Subway · Core Corridor';
      routeSummary = 'Oakwood → Central Hub (9 stops)';
      sampleTimeOnly = '08:22 AM (Peak)';
      lines.push({ label: 'Subway Boarding', sublabel: 'Zero-fare network', amount: 0 });
    } else {
      tripTitle = 'Regional Rail · Cross-City';
      routeSummary = 'Downtown → Airport Terminal (26 tiles)';
      sampleTimeOnly = '05:40 PM (Peak)';
      lines.push({ label: 'Regional Rail + Express', sublabel: 'Zero-fare network', amount: 0 });
    }
    return {
      tripId: idx,
      tripLabels,
      tripTitle,
      routeSummary,
      sampleTime: `${formatGameDateShort(gameState.day)} · ${sampleTimeOnly}`,
      modelLabel,
      lines,
      total: 0,
      footerNote: 'Funded via municipal tax levy · No tap required.',
    };
  }

  const base = mp.baseFare;

  if (model === 'toronto') {
    tripLabels = ['Local', 'Transfer', 'Regional'];
    if (idx === 0) {
      tripTitle = 'Local Ride · Single Leg';
      routeSummary = 'Elm St → Market Sq (3 stops · 4 tiles)';
      sampleTimeOnly = '11:15 AM';
      lines.push({ label: 'Base Adult Fare', amount: base });
    } else if (idx === 1) {
      tripTitle = 'Transfer Trip · Bus + Rail';
      routeSummary = 'Oakwood → Central → Wharf (14 tiles)';
      sampleTimeOnly = '08:22 AM (Peak)';
      lines.push({ label: 'Base Adult Fare', amount: base });
      if (draft.transferPolicy === 'timed2h') {
        lines.push({
          label: `Transfer (${draft.transferWindowMinutes} min window)`,
          sublabel: draft.maxFreeTransfers === 0 ? 'Included' : `Up to ${draft.maxFreeTransfers} free`,
          amount: 0,
        });
      } else if ((draft.maxFreeTransfers ?? 0) > 0) {
        const expMode = draft.transferCountExpiryMode ?? 'hours';
        const expHrs = draft.transferCountExpiryHours ?? 3;
        const expNote = expMode === 'never' ? 'No time limit' : `Valid up to ${expHrs}h`;
        lines.push({
          label: `Transfer (1 of ${draft.maxFreeTransfers} free)`,
          sublabel: expNote,
          amount: 0,
        });
      } else {
        lines.push({ label: '2nd Leg Boarding (Pay Per Board)', amount: base });
      }
    } else {
      tripTitle = 'Regional Link · Rail + Local';
      routeSummary = 'Union → Regional Rail → Airport (28 tiles)';
      sampleTimeOnly = '05:40 PM (Peak)';
      lines.push({ label: 'Base Adult Fare', amount: base });
      if (!draft.regionalCoFare) {
        lines.push({ label: 'Regional Rail Separate Fare', amount: base });
      } else {
        lines.push({ label: 'Regional Rail Co-Fare', sublabel: 'Integrated transfer', amount: 0 });
      }
    }
  } else if (model === 'sydney') {
    tripLabels = ['Bus', 'Light Rail', 'Subway'];
    const busMult = mp.busMultiplier ?? 1;
    const lrtMult = mp.lrtMultiplier ?? 1.25;
    const subMult = mp.subwayMultiplier ?? 1.45;
    if (idx === 0) {
      tripTitle = 'Local Bus · Surface Tier';
      routeSummary = 'Elm St → Market Sq (5 stops)';
      sampleTimeOnly = '11:15 AM';
      lines.push({ label: `Bus Fare (×${busMult.toFixed(2)})`, amount: base * busMult });
    } else if (idx === 1) {
      tripTitle = 'Light Rail · Corridor Tier';
      routeSummary = 'Civic Plaza → Harbourfront (8 stops)';
      sampleTimeOnly = '01:40 PM';
      lines.push({ label: `Light Rail (×${lrtMult.toFixed(2)})`, amount: base * lrtMult });
      if (draft.transferPolicy === 'per_board') {
        lines.push({ label: `Feeder Bus (×${busMult.toFixed(2)})`, amount: base * busMult });
      } else {
        lines.push({
          label: 'Feeder Bus Transfer',
          sublabel: `Included (${draft.transferWindowMinutes} min)`,
          amount: 0,
        });
      }
    } else {
      tripTitle = 'Subway · Rapid Tier';
      routeSummary = 'Northside → Central → Eastgate (16 tiles)';
      sampleTimeOnly = '08:22 AM (Peak)';
      lines.push({ label: `Subway Fare (×${subMult.toFixed(2)})`, amount: base * subMult });
      if (!draft.regionalCoFare) {
        lines.push({ label: 'Regional Rail Separate Leg', amount: base });
      } else {
        lines.push({ label: 'Regional Rail Co-Fare', sublabel: 'Integrated', amount: 0 });
      }
    }
  } else if (model === 'dc') {
    tripLabels = ['Off-Peak', 'Peak Rail', 'Long Haul'];
    const rate = mp.perTileRate ?? 0.14;
    const peakPct = mp.peakSurchargePct ?? 20;
    const offPct = mp.offPeakDiscountPct ?? 15;
    const tiles = idx === 0 ? 6 : idx === 1 ? 14 : 28;
    const distCharge = tiles * rate;
    const sub = base + distCharge;

    if (idx === 0) {
      tripTitle = 'Off-Peak · Short Distance';
      routeSummary = `Market Sq → Museum Row (${tiles} tiles)`;
      sampleTimeOnly = '11:30 AM (Off-Peak)';
      lines.push({ label: 'Boarding Flagfall', amount: base });
      lines.push({ label: `Distance (${tiles} tiles × $${rate.toFixed(2)})`, amount: distCharge });
      lines.push({ label: `Off-Peak Discount (−${offPct}%)`, amount: -(sub * (offPct / 100)) });
    } else if (idx === 1) {
      tripTitle = 'Peak Rail · Metro Commute';
      routeSummary = `Oakwood → Downtown Core (${tiles} tiles)`;
      sampleTimeOnly = '08:22 AM (Peak)';
      lines.push({ label: 'Boarding Flagfall', amount: base });
      lines.push({ label: `Distance (${tiles} tiles × $${rate.toFixed(2)})`, amount: distCharge });
      lines.push({ label: `Peak Surcharge (+${peakPct}%)`, amount: sub * (peakPct / 100) });
    } else {
      tripTitle = 'Long Haul · Cross-Metro';
      routeSummary = `West Hills → Airport Terminal (${tiles} tiles)`;
      sampleTimeOnly = '05:40 PM (Peak)';
      lines.push({ label: 'Boarding Flagfall', amount: base });
      lines.push({ label: `Distance (${tiles} tiles × $${rate.toFixed(2)})`, amount: distCharge });
      lines.push({ label: `Peak Surcharge (+${peakPct}%)`, amount: sub * (peakPct / 100) });
      if (!draft.regionalCoFare) {
        lines.push({ label: 'Regional Rail Separate Fare', amount: base });
      }
    }
  } else if (model === 'london') {
    const zCount = Math.max(3, mp.londonZoneCount ?? 4);
    const extraFee = mp.londonExtraZoneFee ?? 1.25;
    const flatBus = mp.londonFlatBusFare ?? true;
    tripLabels = [flatBus ? 'Bus Hopper' : 'Zone 1', 'Zone 1–2', 'Outer Ring'];
    if (idx === 0 && flatBus) {
      tripTitle = 'Flat Bus Hopper · Zone-Free';
      routeSummary = 'Inner Loop → Market Sq (local bus)';
      sampleTimeOnly = '11:15 AM';
      lines.push({ label: 'Flat Bus Hopper Fare', sublabel: 'Zone-free bus ride', amount: base });
    } else if (idx === 0) {
      tripTitle = 'Zone 1 · Core Single';
      routeSummary = 'Central → Wharf (within Ring 1)';
      sampleTimeOnly = '11:15 AM';
      lines.push({ label: 'Zone 1 Single Fare', amount: base });
    } else if (idx === 1) {
      tripTitle = 'Zone 1–2 · Radial Commute';
      routeSummary = 'Ring 2 → Downtown Core (1 crossing)';
      sampleTimeOnly = '08:22 AM (Peak)';
      lines.push({ label: 'Base Zone 1 Fare', amount: base });
      lines.push({ label: 'Extra Zone (Z2→Z1)', amount: extraFee });
    } else {
      const extraZones = Math.max(1, zCount - 1);
      tripTitle = `Outer Ring · Zone ${zCount} → 1`;
      routeSummary = `Suburban Ring ${zCount} → Central (${extraZones} crossings)`;
      sampleTimeOnly = '05:40 PM (Peak)';
      lines.push({ label: 'Base Zone 1 Fare', amount: base });
      lines.push({
        label: `Cross-Zone (Z${zCount}→Z1, +${extraZones}×)`,
        amount: extraZones * extraFee,
      });
      if (!draft.regionalCoFare) {
        lines.push({ label: 'Regional Rail Separate Fare', amount: base });
      }
    }
  } else {
    // Zurich municipal zone grid
    const zCount = clampZurichZoneCount(mp.zurichZoneCount ?? 4);
    const extraFee = mp.zurichExtraZoneFee ?? 1.2;
    const prem = normalizeZurichPremiumZones(mp.zurichPremiumZones, mp.zurichDoubleCore, zCount);
    const shortHopOn = mp.zurichShortHopEnabled ?? true;
    const shortHopPrice = mp.zurichShortHopPrice ?? 2.6;
    const shortHopMin = mp.zurichShortHopMinutes ?? 30;
    const premZ = prem[0] ?? null;

    tripLabels = [shortHopOn ? 'Short-Hop' : '1 Zone', '2 Zones', 'Cross-Zone'];

    if (idx === 0 && shortHopOn) {
      tripTitle = 'Short-Hop · Local Stops';
      routeSummary = `Within nearby stops (${formatShortHopHours(shortHopMin)} validity)`;
      sampleTimeOnly = '11:15 AM';
      lines.push({
        label: `Short-Hop Ticket (${formatShortHopHours(shortHopMin)})`,
        sublabel: 'Local stop hop',
        amount: shortHopPrice,
      });
    } else if (idx === 0) {
      const coreIsPrem = prem.includes(1);
      tripTitle = coreIsPrem ? '1 Zone · ★Z1 Core' : '1 Zone · Local Ward';
      routeSummary = 'Within Zone 1 municipal grid';
      sampleTimeOnly = '11:15 AM';
      lines.push({ label: 'Single Zone Base (Z1)', amount: base });
      if (coreIsPrem) {
        lines.push({ label: '★ Premium Zone Z1 (+1 zone)', amount: extraFee });
      }
    } else if (idx === 1) {
      if (premZ !== null) {
        const otherZ = premZ === 1 ? 2 : premZ - 1;
        tripTitle = `2 Zones · Z${otherZ} → ★Z${premZ}`;
        routeSummary = `Crosses into starred premium Zone ${premZ}`;
        sampleTimeOnly = '08:22 AM (Peak)';
        lines.push({ label: 'Base Zone Fare', amount: base });
        lines.push({ label: `Additional Zone (Z${otherZ}→Z${premZ})`, amount: extraFee });
        lines.push({
          label: `★Z${premZ} Premium (+1 zone)`,
          sublabel: 'Double-counted premium zone',
          amount: extraFee,
        });
      } else {
        tripTitle = '2 Zones · Z2 → Z1';
        routeSummary = 'Two adjacent municipal zones';
        sampleTimeOnly = '08:22 AM (Peak)';
        lines.push({ label: 'Base Zone Fare', amount: base });
        lines.push({ label: 'Additional Zone (Z2→Z1)', amount: extraFee });
      }
    } else {
      const crossed = Math.max(1, Math.min(zCount - 1, 3));
      tripTitle = `Cross-Zone · ${crossed + 1} Municipal Zones`;
      routeSummary = `Outer ward → Central across ${crossed + 1} zones`;
      sampleTimeOnly = '05:40 PM (Peak)';
      lines.push({ label: 'Base Zone Fare', amount: base });
      lines.push({ label: `Additional Zones (+${crossed}×)`, amount: crossed * extraFee });
      if (prem.length > 0) {
        const premHits = Math.min(prem.length, 2);
        const premTags = prem.slice(0, premHits).map((z) => `★Z${z}`).join(', ');
        lines.push({
          label: `${premTags} Premium (+${premHits} zone${premHits > 1 ? 's' : ''})`,
          sublabel: 'Starred zone surcharge',
          amount: premHits * extraFee,
        });
      }
      lines.push({ label: 'Regional Rail Co-Fare', sublabel: 'Included (Zurich)', amount: 0 });
    }
  }

  let total = Math.max(0, lines.reduce((sum, l) => sum + l.amount, 0));
  const riderMeta = getRiderGroupLabel(safeRiderGroup, concRates);
  if (safeRiderGroup !== 'adult' && total > 0) {
    const concResult = computeRiderGroupFare(total, safeRiderGroup, concSettings, concRates);
    if (concResult.isDiscounted) {
      const diff = concResult.fare - total;
      lines.push({
        label: `${riderMeta.full} Reduced Fare`,
        sublabel: concResult.note,
        amount: diff,
      });
      total = Math.max(0, concResult.fare);
    }
  }

  let footerNote = `Accepted: ${
    [
      draft.paymentMethods.cash ? 'Cash' : null,
      draft.paymentMethods.smartcard ? cardName : null,
      draft.paymentMethods.tapCard ? 'Tap' : null,
    ]
      .filter(Boolean)
      .join(' · ') || 'None'
  }`;
  if (draft.fareCapMode !== 'none') {
    if (draft.fareCapMode === 'monthly_tiered') {
      footerNote += ` · Tiered off after ${fmtMoney(draft.tier1SpendThreshold ?? 100)}`;
    } else if (draft.fareCapMode.endsWith('_spend')) {
      footerNote += ` · Cap ${fmtMoney(draft.fareCapValue)}`;
    } else {
      footerNote += ` · Cap ${Math.round(draft.fareCapValue)} rides`;
    }
  }

  return {
    tripId: idx,
    tripLabels,
    tripTitle,
    routeSummary,
    sampleTime: `${formatGameDateShort(gameState.day)} · ${sampleTimeOnly}`,
    modelLabel,
    riderGroup: safeRiderGroup,
    riderLabel: riderMeta.full,
    availableRiderGroups,
    lines,
    total,
    footerNote,
    tabLabel: tripLabels[idx],
  };
}

/** Serrated torn thermal paper edge SVG strip. */
const TornEdgeSvg: React.FC<{ flip?: boolean; fill?: string }> = ({
  flip = false,
  fill = '#faf8f2',
}) => {
  const pts: string[] = [];
  const teeth = 18;
  const w = 280;
  const h = 10;
  if (!flip) {
    pts.push(`0,${h}`);
    for (let i = 0; i <= teeth; i++) {
      const x = (i / teeth) * w;
      const y = i % 2 === 0 ? 1.5 : 8.5;
      pts.push(`${x.toFixed(1)},${y}`);
    }
    pts.push(`${w},${h}`);
  } else {
    pts.push(`0,0`);
    for (let i = 0; i <= teeth; i++) {
      const x = (i / teeth) * w;
      const y = i % 2 === 0 ? 8.5 : 1.5;
      pts.push(`${x.toFixed(1)},${y}`);
    }
    pts.push(`${w},0`);
  }
  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="none"
      className="w-full h-[9px] block shrink-0"
      aria-hidden="true"
    >
      <polygon points={pts.join(' ')} fill={fill} />
    </svg>
  );
};

/** Procedural thermal-paper crinkles, soft pocket creases, roll-curl shading & coated sheen. */
const ThermalPaperTexture: React.FC<{ serial: string }> = ({ serial }) => {
  const seed = (parseInt(serial, 10) || 17) % 97;
  const filterId = `mc-thermal-crinkle-${seed}`;
  const sheenShift = 18 + (seed % 28); // % offset for glossy sweep
  const creaseA = 24 + (seed % 22);
  const creaseB = 56 + ((seed * 3) % 24);
  const angleA = -16 + (seed % 14);
  const angleB = 9 + (seed % 13);

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      {/* Procedural subtle paper crumple relief */}
      <svg className="absolute inset-0 w-full h-full opacity-[0.22] mix-blend-multiply">
        <defs>
          <filter id={filterId} x="0%" y="0%" width="100%" height="100%">
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.018 0.024"
              numOctaves="3"
              seed={seed}
              result="noise"
            />
            <feDiffuseLighting
              in="noise"
              lightingColor="#fdfcf8"
              surfaceScale="1.35"
              diffuseConstant="0.92"
              result="relief"
            >
              <feDistantLight azimuth={42 + (seed % 30)} elevation={54} />
            </feDiffuseLighting>
          </filter>
        </defs>
        <rect width="100%" height="100%" filter={`url(#${filterId})`} />
      </svg>

      {/* Two faint pocket-fold ridge/valley creases */}
      <div
        className="absolute inset-0"
        style={{
          backgroundImage: `linear-gradient(${angleA}deg, transparent ${creaseA - 5}%, rgba(92,83,70,0.085) ${creaseA - 0.8}%, rgba(255,255,255,0.42) ${creaseA + 0.6}%, transparent ${creaseA + 6}%), linear-gradient(${angleB}deg, transparent ${creaseB - 6}%, rgba(92,83,70,0.06) ${creaseB - 0.9}%, rgba(255,255,255,0.34) ${creaseB + 0.7}%, transparent ${creaseB + 6}%)`,
        }}
      />

      {/* Coated thermal-paper diagonal specular sheen */}
      <div
        className="absolute inset-0"
        style={{
          backgroundImage: `linear-gradient(122deg, transparent ${sheenShift - 18}%, rgba(255,255,255,0.48) ${sheenShift}%, rgba(255,255,255,0.16) ${sheenShift + 10}%, transparent ${sheenShift + 26}%)`,
        }}
      />

      {/* Subtle top/bottom spindle roll curl + side edge warmth */}
      <div
        className="absolute inset-0"
        style={{
          backgroundImage:
            'linear-gradient(180deg, rgba(255,255,255,0.32) 0%, rgba(120,113,108,0.06) 9%, transparent 24%, transparent 78%, rgba(120,113,108,0.09) 93%, rgba(87,83,78,0.14) 100%), linear-gradient(90deg, rgba(120,113,108,0.06) 0%, transparent 7%, transparent 93%, rgba(120,113,108,0.07) 100%)',
        }}
      />
    </div>
  );
};

interface FareSampleReceiptProps {
  data: SampleReceiptData;
  agencyName: string;
  serial: string;
  onSelectTrip: (tripIdx: number) => void;
  onSelectRiderGroup?: (group: RiderGroupId) => void;
  onClose: () => void;
}

export const FareSampleReceiptOverlay: React.FC<FareSampleReceiptProps> = ({
  data,
  agencyName,
  serial,
  onSelectTrip,
  onSelectRiderGroup,
  onClose,
}) => (
  <div
    className="fixed inset-0 z-[110] bg-stone-950/60 backdrop-blur-[1.5px] flex items-center justify-center p-4"
    onClick={onClose}
  >
    <div
      className="relative w-full max-w-[274px] -rotate-[1.4deg] drop-shadow-[0_22px_32px_rgba(0,0,0,0.68)] transition-transform select-text"
      onClick={(e) => e.stopPropagation()}
    >
      <TornEdgeSvg fill="#faf8f2" />
      <div
        className="relative px-4 py-3 text-stone-900 font-mono-num text-[10px] leading-snug overflow-hidden"
        style={{
          background:
            'repeating-linear-gradient(0deg, rgba(120,113,108,0.03) 0px, rgba(120,113,108,0.03) 1px, transparent 1px, transparent 3px), linear-gradient(180deg, #faf8f2 0%, #f3f0e7 52%, #f4f1e8 100%)',
        }}
      >
        <ThermalPaperTexture serial={serial} />

        <div className="relative z-10">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sample receipt"
            className="absolute -top-1.5 -right-2 p-0.5 rounded text-stone-500 hover:text-stone-950 hover:bg-stone-900/10 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>

          {/* Receipt Header */}
          <div className="text-center border-b border-dashed border-stone-500/80 pb-2 mb-2 pr-3">
            <div className="text-[11.5px] font-black uppercase tracking-[0.12em] text-stone-950">
              {agencyName || 'MetroCraft Transit'}
            </div>
            <div className="text-[8.5px] uppercase tracking-[0.14em] text-stone-600 mt-0.5">
              Draft Fare Preview · {data.modelLabel}
            </div>
            <div className="text-[8.5px] text-stone-600 mt-1 flex items-center justify-center gap-2">
              <span>{data.sampleTime}</span>
            </div>
            <div className="text-[8.5px] font-bold tracking-[0.16em] text-stone-700 mt-0.5">
              SERIAL #{serial}
            </div>
            {data.riderLabel && data.riderGroup && data.riderGroup !== 'adult' && (
              <div className="inline-block mt-1 px-1.5 py-[1px] border border-stone-800 text-[7.5px] font-extrabold uppercase tracking-[0.1em] text-stone-900">
                Rider: {data.riderLabel}
              </div>
            )}
          </div>

          {/* Trip Header */}
          <div className="mb-2">
            <div className="text-[9.5px] font-extrabold uppercase text-stone-950 tracking-wide">
              {data.tripTitle}
            </div>
            <div className="text-[8.5px] text-stone-600 leading-tight">{data.routeSummary}</div>
          </div>

          {/* Itemized Lines */}
          <div className="border-y border-dashed border-stone-500/80 py-1.5 space-y-1">
            {data.lines.map((line, i) => (
              <div key={i} className="flex items-start justify-between gap-2 text-[9.5px]">
                <div className="min-w-0">
                  <div className="text-stone-900 font-semibold leading-tight">{line.label}</div>
                  {line.sublabel && (
                    <div className="text-[7.5px] text-stone-500 leading-tight">{line.sublabel}</div>
                  )}
                </div>
                <span className="shrink-0 font-bold text-stone-950 tabular-nums">
                  {line.amount < 0 ? `−$${Math.abs(line.amount).toFixed(2)}` : fmtMoney(line.amount)}
                </span>
              </div>
            ))}
          </div>

          {/* Total */}
          <div className="flex items-baseline justify-between pt-2 pb-1.5">
            <span className="text-[10.5px] font-black uppercase tracking-[0.14em]">Total Due</span>
            <span className="text-[15px] font-black text-stone-950 tabular-nums">
              {fmtMoney(data.total)}
            </span>
          </div>

          {/* Faint Barcode */}
          <div
            className="h-6 w-full my-1 opacity-75"
            style={{
              background:
                'repeating-linear-gradient(90deg, #1c1917 0px, #1c1917 1.5px, transparent 1.5px, transparent 3px, #1c1917 3px, #1c1917 5px, transparent 5px, transparent 6.5px, #1c1917 6.5px, #1c1917 7.5px, transparent 7.5px, transparent 10px)',
            }}
            aria-hidden="true"
          />
          <div className="text-center text-[7.5px] text-stone-500 leading-tight mt-1">
            {data.footerNote}
          </div>

          {/* Optional Rider Age/Student concession filter */}
          {data.availableRiderGroups && data.availableRiderGroups.length > 1 && onSelectRiderGroup && (
            <div className="flex flex-wrap justify-center gap-1 mt-2 pt-1.5 border-t border-dashed border-stone-400/70">
              {data.availableRiderGroups.map((g) => {
                const active = (data.riderGroup || 'adult') === g;
                return (
                  <button
                    key={g}
                    type="button"
                    onClick={() => onSelectRiderGroup(g)}
                    className={`px-1.5 py-[2px] rounded-[2px] border text-[7px] font-extrabold uppercase tracking-wide whitespace-nowrap cursor-pointer transition-colors ${
                      active
                        ? 'border-stone-900 bg-stone-900 text-[#faf8f2]'
                        : 'border-stone-400 bg-white/75 text-stone-700 hover:bg-white'
                    }`}
                  >
                    {getRiderGroupLabel(g).short}
                  </button>
                );
              })}
            </div>
          )}

          {/* Tap-to-cycle sample trips tailored to the viewed fare model */}
          {data.tripLabels.length > 1 && (
            <div
              className={`grid gap-1 mt-2 pt-2 border-t border-dashed border-stone-400/80 ${
                data.tripLabels.length >= 4 ? 'grid-cols-4' : 'grid-cols-3'
              }`}
            >
              {data.tripLabels.map((lbl, i) => {
                const active = data.tripId === i;
                return (
                  <button
                    key={`${lbl}-${i}`}
                    type="button"
                    onClick={() => onSelectTrip(i)}
                    className={`py-1 px-0.5 rounded-[2px] border text-[7px] font-extrabold uppercase tracking-wide truncate cursor-pointer transition-colors ${
                      active
                        ? 'border-stone-900 bg-stone-900 text-[#faf8f2]'
                        : 'border-stone-400 bg-white/70 text-stone-700 hover:bg-white'
                    }`}
                  >
                    {lbl}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
      <TornEdgeSvg flip fill="#ebe7dc" />
    </div>
  </div>
);
