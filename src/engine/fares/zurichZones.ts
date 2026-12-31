import { GRID_W, GameState, Neighbourhood } from '../../types/game';
import { getLondonZoneCenter } from './farePresets';

export const ZURICH_AUTO_MIN_ZONES = 4;
export const ZURICH_AUTO_MAX_ZONES = 5;
export const ZURICH_MIN_ZONES = 1;
export const ZURICH_MAX_ZONES = 50;
export const ZURICH_SHORT_HOP_MIN_MINUTES = 15;
export const ZURICH_SHORT_HOP_MAX_MINUTES = 90;

export interface ZurichZoneSwatch {
  fill: string;
  hoverFill: string;
  fillRgba: [number, number, number, number];
  mapFillRgba: [number, number, number, number];
  stroke: string;
  badgeText: string;
}

/**
 * Hand-tuned muted cartographic palette for Zones 1..12 so adjacent custom zones
 * (especially Z5 violet vs Z7 rose/magenta) never clash visually.
 * Zones 13+ fall back to deterministic hue-spaced HSL hues.
 */
export const ZURICH_ZONE_SWATCHES: Record<number, ZurichZoneSwatch> = {
  1: {
    fill: 'rgba(13, 148, 136, 0.28)',
    hoverFill: 'rgba(13, 148, 136, 0.56)',
    fillRgba: [13, 148, 136, 72],
    mapFillRgba: [15, 118, 110, 88],
    stroke: '#0f766e',
    badgeText: '#115e59',
  },
  2: {
    fill: 'rgba(217, 119, 6, 0.24)',
    hoverFill: 'rgba(217, 119, 6, 0.54)',
    fillRgba: [217, 119, 6, 62],
    mapFillRgba: [180, 83, 9, 76],
    stroke: '#b45309',
    badgeText: '#92400e',
  },
  3: {
    fill: 'rgba(59, 130, 246, 0.22)',
    hoverFill: 'rgba(59, 130, 246, 0.52)',
    fillRgba: [59, 130, 246, 56],
    mapFillRgba: [29, 78, 216, 74],
    stroke: '#1d4ed8',
    badgeText: '#1e40af',
  },
  4: {
    fill: 'rgba(101, 163, 13, 0.23)',
    hoverFill: 'rgba(101, 163, 13, 0.52)',
    fillRgba: [101, 163, 13, 58],
    mapFillRgba: [77, 124, 15, 76],
    stroke: '#4d7c0f',
    badgeText: '#3f6212',
  },
  5: {
    fill: 'rgba(124, 58, 237, 0.22)',
    hoverFill: 'rgba(124, 58, 237, 0.52)',
    fillRgba: [124, 58, 237, 56],
    mapFillRgba: [109, 40, 217, 74],
    stroke: '#6d28d9',
    badgeText: '#5b21b6',
  },
  6: {
    fill: 'rgba(220, 38, 38, 0.20)',
    hoverFill: 'rgba(220, 38, 38, 0.48)',
    fillRgba: [220, 38, 38, 52],
    mapFillRgba: [185, 28, 28, 72],
    stroke: '#b91c1c',
    badgeText: '#991b1b',
  },
  7: {
    fill: 'rgba(219, 39, 119, 0.22)',
    hoverFill: 'rgba(219, 39, 119, 0.50)',
    fillRgba: [219, 39, 119, 56],
    mapFillRgba: [190, 24, 93, 74],
    stroke: '#be185d',
    badgeText: '#9d174d',
  },
  8: {
    fill: 'rgba(8, 145, 178, 0.22)',
    hoverFill: 'rgba(8, 145, 178, 0.50)',
    fillRgba: [8, 145, 178, 56],
    mapFillRgba: [14, 116, 144, 74],
    stroke: '#0e7490',
    badgeText: '#155e75',
  },
  9: {
    fill: 'rgba(202, 138, 4, 0.24)',
    hoverFill: 'rgba(202, 138, 4, 0.52)',
    fillRgba: [202, 138, 4, 62],
    mapFillRgba: [161, 98, 7, 76],
    stroke: '#a16207',
    badgeText: '#854d0e',
  },
  10: {
    fill: 'rgba(5, 150, 105, 0.22)',
    hoverFill: 'rgba(5, 150, 105, 0.50)',
    fillRgba: [5, 150, 105, 56],
    mapFillRgba: [4, 120, 87, 74],
    stroke: '#047857',
    badgeText: '#065f46',
  },
  11: {
    fill: 'rgba(194, 65, 12, 0.22)',
    hoverFill: 'rgba(194, 65, 12, 0.50)',
    fillRgba: [194, 65, 12, 56],
    mapFillRgba: [154, 52, 18, 74],
    stroke: '#c2410c',
    badgeText: '#9a3412',
  },
  12: {
    fill: 'rgba(79, 70, 229, 0.21)',
    hoverFill: 'rgba(79, 70, 229, 0.50)',
    fillRgba: [79, 70, 229, 54],
    mapFillRgba: [67, 56, 202, 74],
    stroke: '#4338ca',
    badgeText: '#3730a3',
  },
};

function hslToRgb(hDeg: number, s: number, l: number): [number, number, number] {
  const h = ((hDeg % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r1 = 0, g1 = 0, b1 = 0;
  if (h < 60) [r1, g1, b1] = [c, x, 0];
  else if (h < 120) [r1, g1, b1] = [x, c, 0];
  else if (h < 180) [r1, g1, b1] = [0, c, x];
  else if (h < 240) [r1, g1, b1] = [0, x, c];
  else if (h < 300) [r1, g1, b1] = [x, 0, c];
  else [r1, g1, b1] = [c, 0, x];
  return [
    Math.round((r1 + m) * 255),
    Math.round((g1 + m) * 255),
    Math.round((b1 + m) * 255),
  ];
}

const dynamicSwatchCache = new Map<number, ZurichZoneSwatch>();

export function getZurichZoneSwatch(zoneNum: number): ZurichZoneSwatch {
  const z = Math.max(1, Math.round(zoneNum || 1));
  const base = ZURICH_ZONE_SWATCHES[z];
  if (base) return base;
  const cached = dynamicSwatchCache.get(z);
  if (cached) return cached;

  // Offset golden-angle sweep for zones 13..50 to stay distinct and muted
  const hue = ((z - 12) * 137.508 + 51) % 360;
  const [r, g, b] = hslToRgb(hue, 0.52, 0.44);
  const [dr, dg, db] = hslToRgb(hue, 0.58, 0.30);
  const [br, bg, bb] = hslToRgb(hue, 0.62, 0.22);
  const sw: ZurichZoneSwatch = {
    fill: `rgba(${r}, ${g}, ${b}, 0.23)`,
    hoverFill: `rgba(${r}, ${g}, ${b}, 0.52)`,
    fillRgba: [r, g, b, 58],
    mapFillRgba: [r, g, b, 76],
    stroke: `rgb(${dr}, ${dg}, ${db})`,
    badgeText: `rgb(${br}, ${bg}, ${bb})`,
  };
  dynamicSwatchCache.set(z, sw);
  return sw;
}

export function clampZurichZoneCount(count?: number): number {
  const n = Math.round(Number.isFinite(count) ? (count as number) : 4);
  return Math.max(ZURICH_MIN_ZONES, Math.min(ZURICH_MAX_ZONES, n));
}

export function clampZurichShortHopMinutes(mins?: number): number {
  const n = Math.round(Number.isFinite(mins) ? (mins as number) : 30);
  return Math.max(ZURICH_SHORT_HOP_MIN_MINUTES, Math.min(ZURICH_SHORT_HOP_MAX_MINUTES, n));
}

export function minutesToDecimalHours(mins?: number): number {
  return Math.round((clampZurichShortHopMinutes(mins) / 60) * 100) / 100;
}

export function decimalHoursToShortHopMinutes(hours: number): number {
  const safeH = Number.isFinite(hours) ? hours : 0.5;
  return clampZurichShortHopMinutes(Math.round(safeH * 60));
}

export function formatShortHopHours(mins?: number): string {
  const hrs = minutesToDecimalHours(mins);
  return `${Number(hrs.toFixed(2))} hr`;
}

export function normalizeZurichPremiumZones(
  raw: number[] | undefined,
  doubleCoreFallback: boolean | undefined,
  zoneCount: number
): number[] {
  const zc = clampZurichZoneCount(zoneCount);
  if (Array.isArray(raw)) {
    const uniq = new Set<number>();
    for (const v of raw) {
      if (Number.isFinite(v)) {
        const z = Math.round(v);
        if (z >= 1 && z <= zc) uniq.add(z);
      }
    }
    return Array.from(uniq).sort((a, b) => a - b);
  }
  return doubleCoreFallback === false ? [] : [1];
}

export function areZurichPremiumZonesEqual(a?: number[], b?: number[]): boolean {
  const na = Array.isArray(a) ? Array.from(new Set(a)).sort((x, y) => x - y) : [];
  const nb = Array.isArray(b) ? Array.from(new Set(b)).sort((x, y) => x - y) : [];
  if (na.length !== nb.length) return false;
  return na.every((v, i) => v === nb[i]);
}

/**
 * Splits zone IDs 1..zoneCount into balanced, centred rows with fewer-rows bias.
 * Example (maxPerRow = 5):
 *   6 -> [[1,2,3], [4,5,6]]
 *   7 -> [[1,2,3,4], [5,6,7]]
 *   8 -> [[1,2,3,4], [5,6,7,8]]
 *   9 -> [[1,2,3,4,5], [6,7,8,9]]
 *  11 -> [[1,2,3,4], [5,6,7,8], [9,10,11]]
 */
export function buildBalancedZoneRows(zoneCount: number, maxPerRow = 5): number[][] {
  const total = Math.max(0, Math.round(zoneCount));
  if (total === 0) return [];
  const perRow = Math.max(1, Math.round(maxPerRow));
  const numRows = Math.ceil(total / perRow);
  const base = Math.floor(total / numRows);
  const remainder = total % numRows;
  const rows: number[][] = [];
  let cursor = 1;
  for (let r = 0; r < numRows; r++) {
    const len = base + (r < remainder ? 1 : 0);
    const row: number[] = [];
    for (let i = 0; i < len && cursor <= total; i++) {
      row.push(cursor++);
    }
    rows.push(row);
  }
  return rows;
}

export function getZurichCoreWardId(
  gs: Pick<GameState, 'neighbourhoods' | 'neighbourhoodArr' | 'pois'>
): string | undefined {
  const wards = gs.neighbourhoods;
  if (!wards || wards.length === 0) return undefined;

  const center = getLondonZoneCenter(gs);
  const cx = Math.max(0, Math.min(GRID_W - 1, Math.round(center.x)));
  const cy = Math.max(0, Math.round(center.y));
  if (gs.neighbourhoodArr && gs.neighbourhoodArr.length > cy * GRID_W + cx) {
    const idx = gs.neighbourhoodArr[cy * GRID_W + cx];
    if (idx >= 0 && idx < wards.length) {
      return wards[idx].id;
    }
  }

  let best = wards[0];
  let bestDist = Infinity;
  for (const w of wards) {
    const d = Math.hypot(w.labelX - center.x, w.labelY - center.y);
    if (d < bestDist) {
      bestDist = d;
      best = w;
    }
  }
  return best?.id;
}

/**
 * Deterministically groups neighbourhoods into 4 or 5 interlocking regional blocks:
 * - Zone 1 anchors the city centre core (plus closest inner urban ward if map has many wards).
 * - Zones 2..N split surrounding mainland neighbourhoods into balanced angular wedges radiating
 *   from the downtown core, giving compact regional blocks rather than plain concentric rings.
 * - Island neighbourhoods adopt their closest coastal/outer neighbour's zone.
 */
export function autoSeedZurichZones(
  gs: Pick<GameState, 'neighbourhoods' | 'neighbourhoodArr' | 'pois'>,
  zoneCount = 4
): Record<string, number> {
  const zc = Math.max(ZURICH_AUTO_MIN_ZONES, Math.min(ZURICH_AUTO_MAX_ZONES, Math.round(zoneCount)));
  const wards = gs.neighbourhoods || [];
  if (wards.length === 0) return {};

  const out: Record<string, number> = {};
  const coreId = getZurichCoreWardId(gs);
  const center = getLondonZoneCenter(gs);

  const byDist = [...wards]
    .filter((w) => w.kind !== 'island')
    .sort((a, b) => {
      const da = Math.hypot(a.labelX - center.x, a.labelY - center.y);
      const db = Math.hypot(b.labelX - center.x, b.labelY - center.y);
      return da - db;
    });

  if (coreId) out[coreId] = 1;

  const targetCoreCount = Math.max(1, Math.min(3, Math.round(wards.length * 0.14)));
  for (const w of byDist) {
    if (Object.keys(out).length >= targetCoreCount) break;
    if (out[w.id]) continue;
    const dist = Math.hypot(w.labelX - center.x, w.labelY - center.y);
    if (w.kind === 'urban' || dist < 34) {
      out[w.id] = 1;
    }
  }

  const outer = byDist
    .filter((w) => !out[w.id])
    .sort((a, b) => {
      const angA = Math.atan2(a.labelY - center.y, a.labelX - center.x);
      const angB = Math.atan2(b.labelY - center.y, b.labelX - center.x);
      return angA - angB;
    });

  const outerZoneCount = zc - 1;
  if (outer.length > 0 && outerZoneCount > 0) {
    outer.forEach((w, idx) => {
      const bucket = Math.min(outerZoneCount - 1, Math.floor((idx * outerZoneCount) / outer.length));
      out[w.id] = 2 + bucket;
    });
  }

  const assignedList = wards.filter((w) => out[w.id] !== undefined);
  for (const w of wards) {
    if (out[w.id] !== undefined) continue;
    let nearestZone = zc;
    let bestD = Infinity;
    for (const ref of assignedList) {
      const d = Math.hypot(w.labelX - ref.labelX, w.labelY - ref.labelY);
      if (d < bestD) {
        bestD = d;
        nearestZone = out[ref.id];
      }
    }
    out[w.id] = nearestZone;
  }

  return out;
}

export function createBlankZurichAssignments(wards: Neighbourhood[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const w of wards) out[w.id] = 0;
  return out;
}

export function countUnassignedZurichWards(
  assignments: Record<string, number> | undefined,
  wards: Neighbourhood[]
): number {
  let count = 0;
  for (const w of wards) {
    if (!assignments || !assignments[w.id] || assignments[w.id] <= 0) count++;
  }
  return count;
}

/**
 * Groups all remaining unassigned (0/missing) neighbourhoods into a final new zone
 * (or the active empty zone if no wards are assigned to it yet).
 */
export function finalizeUnassignedZurichZones(
  assignments: Record<string, number>,
  wards: Neighbourhood[],
  currentZoneCount: number
): { assignments: Record<string, number>; zoneCount: number; sweptZone: number | null } {
  const next: Record<string, number> = {};
  const used = new Set<number>();
  for (const w of wards) {
    const v = assignments[w.id] ?? 0;
    next[w.id] = v;
    if (v > 0) used.add(v);
  }
  const unassigned = wards.filter((w) => (next[w.id] ?? 0) <= 0);
  if (unassigned.length === 0) {
    const maxUsed = Math.max(1, currentZoneCount, ...Array.from(used));
    return { assignments: next, zoneCount: clampZurichZoneCount(maxUsed), sweptZone: null };
  }
  // If current highest zone number has no wards yet, fill it; otherwise open the next zone
  const maxUsed = used.size > 0 ? Math.max(...Array.from(used)) : 0;
  const targetZone =
    currentZoneCount > maxUsed
      ? currentZoneCount
      : clampZurichZoneCount(maxUsed + 1);
  for (const w of unassigned) {
    next[w.id] = targetZone;
  }
  return {
    assignments: next,
    zoneCount: Math.max(targetZone, maxUsed),
    sweptZone: targetZone,
  };
}

export function normalizeZurichAssignments(
  raw: Record<string, number> | undefined,
  gs: Pick<GameState, 'neighbourhoods' | 'neighbourhoodArr' | 'pois'> | undefined,
  zoneCount = 4,
  allowUnassigned = false
): Record<string, number> {
  const zc = clampZurichZoneCount(zoneCount);
  const seeded = !allowUnassigned && gs ? autoSeedZurichZones(gs, Math.min(5, Math.max(4, zc))) : {};
  const wards = gs?.neighbourhoods || [];
  const out: Record<string, number> = {};

  if (wards.length > 0) {
    for (const w of wards) {
      const v = raw?.[w.id];
      if (allowUnassigned) {
        out[w.id] =
          Number.isFinite(v) && (v as number) > 0
            ? Math.max(1, Math.min(zc, Math.round(v as number)))
            : 0;
      } else {
        const fallback = seeded[w.id] ?? 1;
        out[w.id] =
          Number.isFinite(v) && (v as number) > 0
            ? Math.max(1, Math.min(zc, Math.round(v as number)))
            : Math.max(1, Math.min(zc, Math.round(fallback)));
      }
    }
    return out;
  }

  if (raw) {
    for (const [k, v] of Object.entries(raw)) {
      if (Number.isFinite(v)) {
        out[k] = allowUnassigned
          ? Math.max(0, Math.min(zc, Math.round(v)))
          : Math.max(1, Math.min(zc, Math.round(v)));
      }
    }
  }
  return out;
}

export function areZurichAssignmentsEqual(
  a: Record<string, number> | undefined,
  b: Record<string, number> | undefined,
  neighbourhoods?: Neighbourhood[]
): boolean {
  if (neighbourhoods && neighbourhoods.length > 0) {
    for (const w of neighbourhoods) {
      if ((a?.[w.id] ?? 0) !== (b?.[w.id] ?? 0)) return false;
    }
    return true;
  }
  const keys = new Set([...Object.keys(a || {}), ...Object.keys(b || {})]);
  for (const k of keys) {
    if ((a?.[k] ?? 0) !== (b?.[k] ?? 0)) return false;
  }
  return true;
}

/**
 * Estimates average paid zones per trip (1-based zone count, minus 1 = extra zones beyond base).
 *
 * Zurich City Centre (Zone 110 / Winterthur Zone 120) rule:
 * Each starred premium zone is ONE single map zone that counts as 2 zones (+1 extra zone)
 * whenever a trip enters, leaves, or stays inside it — it does NOT split into two polygons
 * and does NOT double the entire fare.
 */
export function computeZurichTripZoneStats(opts: {
  zoneCount: number;
  doubleCore?: boolean;
  premiumZones?: number[];
  assignments?: Record<string, number>;
  neighbourhoods?: Neighbourhood[];
}): { avgPaidZones: number; avgExtraZones: number } {
  const zc = clampZurichZoneCount(opts.zoneCount);
  const premSet = new Set(
    normalizeZurichPremiumZones(opts.premiumZones, opts.doubleCore, zc)
  );
  const wards = opts.neighbourhoods || [];
  let premTouchBonus = 0;
  let crossOuterShare = 0.36;

  if (wards.length >= 2 && opts.assignments) {
    let totalPop = 0;
    const zonePops = new Map<number, number>();
    for (const w of wards) {
      const pop = Math.max(10, w.population || w.tileCount || 10);
      const rawZ = opts.assignments[w.id] ?? 0;
      const z = rawZ > 0 ? Math.max(1, Math.min(zc, Math.round(rawZ))) : 1;
      totalPop += pop;
      zonePops.set(z, (zonePops.get(z) ?? 0) + pop);
    }
    if (totalPop > 0) {
      // Expected +1 bonuses per trip across all starred premium zones (capped gently)
      for (const pz of premSet) {
        const pShare = (zonePops.get(pz) ?? 0) / totalPop;
        if (pShare <= 0) continue;
        const touchProb = Math.max(0.14, Math.min(0.88, 1 - (1 - pShare) * (1 - pShare) * 0.72));
        premTouchBonus += touchProb;
      }
      const distinctZones = Math.max(1, zonePops.size);
      const spreadFactor = Math.min(1.4, (distinctZones - 1) / 3);
      crossOuterShare = Math.max(0.0, Math.min(1.15, zc <= 1 ? 0 : 0.18 + spreadFactor * 0.3 + Math.min(0.45, Math.max(0, zc - 4) * 0.055)));
    }
  } else {
    crossOuterShare = zc <= 1 ? 0 : Math.min(1.15, 0.36 + (zc - 4) * 0.08);
    if (premSet.size > 0) {
      premTouchBonus = Math.min(1.5, premSet.size * 0.56);
    }
  }

  const baseGeoZones = 1 + crossOuterShare;
  const avgPaidZones = baseGeoZones + premTouchBonus;
  const avgExtraZones = Math.max(0, avgPaidZones - 1);
  return { avgPaidZones, avgExtraZones };
}

export function getZurichZoneLabelCentroid(
  zoneNum: number,
  neighbourhoods: Neighbourhood[],
  assignments: Record<string, number>
): { x: number; y: number } | null {
  let sumX = 0;
  let sumY = 0;
  let weight = 0;
  for (const w of neighbourhoods) {
    if (assignments[w.id] !== zoneNum) continue;
    const wt = Math.max(1, w.tileCount || 1);
    sumX += w.labelX * wt;
    sumY += w.labelY * wt;
    weight += wt;
  }
  if (weight <= 0) return null;
  return { x: sumX / weight, y: sumY / weight };
}
