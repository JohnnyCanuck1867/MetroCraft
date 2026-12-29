import {
  GRID_H,
  GRID_W,
  GameState,
  isSurfaceRoadTier,
} from '../../types/game';
import { idxOf, inBounds } from '../cityGenerator';
import { getOverpassCrossingRoadTier } from '../routing/roadLanesAndStreetcar';

const FACILITY_NEIGHBOURHOODS = [
  'Weston Commons',
  'Rosedale Terrace',
  'Mimico Village',
  'Leslieville Junction',
  'Kensington Quarter',
  'St. Lawrence North',
  'Mount Pleasant',
  'Liberty Crossing',
  'Danforth Heights',
  'Junction Triangle',
  'Swansea Park',
  'Caledonia South',
  'Runnymede Gardens',
  'Cabbagetown North',
  'Davenport Ridge',
  'Harbourfront East',
  'Riverdale Flats',
  'Yorkville Green',
  'High Park Gate',
  'Spadina Crest',
  'Bloor West',
  'Queen East',
  'Don Valley',
  'Eglinton Midtown',
] as const;

export interface RankedSurfaceStreet {
  streetName: string;
  tier: number;
  priority: number;
  dist: number;
}

export interface FacilityNamingOptions {
  radius?: number;
  extraUsedNames?: Iterable<string>;
}

interface TakenFacilityEntry {
  key: string;
  x: number;
  y: number;
}

/**
 * Tier priority per MetroCraft Transit Authority naming spec:
 * Tier 8 (2-tile County Hwy) > Tier 7 (1-tile County Rd) > Tier 4 (6-lane Arterial)
 * > Tier 3 (4-lane Arterial) > Tier 2 (Collector) > Tier 1 (Local Street).
 * Tier 5 (Major Highway) and Tier 6 (Highway Ramp) are strictly excluded.
 */
export function getSurfaceNamingTierPriority(roadTier: number): number {
  switch (roadTier) {
    case 8:
      return 6;
    case 7:
      return 5;
    case 4:
      return 4;
    case 3:
      return 3;
    case 2:
      return 2;
    case 1:
      return 1;
    default:
      return 0;
  }
}

export function getRankedNearbySurfaceStreets(
  gameState: Pick<
    GameState,
    'roadTierArr' | 'roadGradeArr' | 'roadAxisArr' | 'hStreetNames' | 'vStreetNames'
  >,
  tx: number,
  ty: number,
  radius = 5
): RankedSurfaceStreet[] {
  const bestByStreet = new Map<string, RankedSurfaceStreet>();
  const rCeil = Math.ceil(radius);

  for (let dy = -rCeil; dy <= rCeil; dy++) {
    for (let dx = -rCeil; dx <= rCeil; dx++) {
      const dist = Math.hypot(dx, dy);
      if (dist > radius) continue;
      const rx = tx + dx;
      const ry = ty + dy;
      if (!inBounds(rx, ry)) continue;

      const ti = idxOf(rx, ry);
      const rawTier = gameState.roadTierArr[ti] ?? 0;
      if (rawTier === 0 || rawTier === 6) continue;

      const grade = gameState.roadGradeArr?.[ti] ?? 0;
      let effTier = rawTier;
      let axis = gameState.roadAxisArr?.[ti] || '';

      if (rawTier === 5) {
        // Ignore Tier 5 major highway lanes; only read surface street deck if this is a street overpass.
        if (grade !== 1 && grade !== 2) continue;
        effTier = getOverpassCrossingRoadTier(gameState as GameState, rx, ry);
        axis = grade === 1 ? 'H' : 'V';
      } else if (!isSurfaceRoadTier(rawTier)) {
        continue;
      }

      const priority = getSurfaceNamingTierPriority(effTier);
      if (priority <= 0) continue;

      const rawCandidates: string[] = [];
      if (axis === 'H') {
        if (gameState.hStreetNames?.[ry]) rawCandidates.push(gameState.hStreetNames[ry]);
      } else if (axis === 'V') {
        if (gameState.vStreetNames?.[rx]) rawCandidates.push(gameState.vStreetNames[rx]);
      } else {
        if (gameState.hStreetNames?.[ry]) rawCandidates.push(gameState.hStreetNames[ry]);
        if (gameState.vStreetNames?.[rx]) rawCandidates.push(gameState.vStreetNames[rx]);
      }

      for (const rawName of rawCandidates) {
        const streetName = rawName.trim();
        if (!streetName) continue;
        const prev = bestByStreet.get(streetName);
        if (
          !prev ||
          priority > prev.priority ||
          (priority === prev.priority && dist < prev.dist)
        ) {
          bestByStreet.set(streetName, {
            streetName,
            tier: effTier,
            priority,
            dist,
          });
        }
      }
    }
  }

  return Array.from(bestByStreet.values()).sort((a, b) => {
    if (b.priority !== a.priority) return b.priority - a.priority;
    if (Math.abs(a.dist - b.dist) > 1e-6) return a.dist - b.dist;
    return a.streetName.localeCompare(b.streetName);
  });
}

function normalizeNameKey(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

const DIRECTION_FULL: Record<string, string> = {
  n: 'North',
  s: 'South',
  e: 'East',
  w: 'West',
  north: 'North',
  south: 'South',
  east: 'East',
  west: 'West',
};

const ROAD_SUFFIX_RE =
  /\s+(St|Street|Ave|Avenue|Rd|Road|Blvd|Boulevard|Dr|Drive|Pkwy|Parkway|Cres|Crescent|Ln|Lane|Ct|Court|Way|Pl|Place|Terr|Terrace|Cir|Circle)\.?$/i;

const DIR_SUFFIX_RE = /\s+(N|S|E|W|North|South|East|West)\.?$/i;

/**
 * Strips trailing road-type suffixes (St, Ave, Rd, etc.) and expands directional suffixes
 * in full (e.g. "Dufferin St S" -> "Dufferin South", "Warden St" -> "Warden").
 */
export function stripRoadSuffixForStation(rawName: string): string {
  let clean = rawName.trim().replace(/\s+/g, ' ');
  if (!clean) return clean;
  let dirLabel = '';
  const dirMatch = clean.match(DIR_SUFFIX_RE);
  if (dirMatch) {
    dirLabel = DIRECTION_FULL[dirMatch[1].toLowerCase()] || '';
    clean = clean.slice(0, dirMatch.index).trim();
  }
  clean = clean.replace(ROAD_SUFFIX_RE, '').trim();
  if (!clean) clean = rawName.trim();
  return dirLabel ? `${clean} ${dirLabel}` : clean;
}

/** Formats a station name cleanly for list/map/toast display (keeps "Stn"). */
export function formatStationListName(rawName: string): string {
  const trimmed = rawName.trim().replace(/\s+/g, ' ');
  if (!trimmed) return 'Station';
  if (/\b(Union|Terminal|Hub)$/i.test(trimmed)) return trimmed;
  const withoutTag = trimmed.replace(/\s+(Stn|Station)\.?$/i, '').trim();
  const base = stripRoadSuffixForStation(withoutTag);
  return `${base} Stn`;
}

/** Strips trailing "Stn" / "Station" and road suffixes for the compact cutaway LCD field. */
export function formatStationLcdName(rawName: string): string {
  const trimmed = rawName.trim().replace(/\s+/g, ' ');
  if (!trimmed) return '';
  if (/\b(Union|Terminal|Hub)$/i.test(trimmed)) return trimmed;
  const withoutTag = trimmed.replace(/\s+(Stn|Station)\.?$/i, '').trim();
  return stripRoadSuffixForStation(withoutTag);
}

function formatWithSuffix(base: string, suffix: string): string {
  const cleanSuffix = suffix.trim();
  const isStation = /^(station|stn)$/i.test(cleanSuffix);
  const stripRoad =
    isStation || /^(yard|carhouse|garage|division|depot|terminal)$/i.test(cleanSuffix);
  const cleanBase = stripRoad ? stripRoadSuffixForStation(base) : base.trim();
  const effSuffix = isStation ? 'Stn' : cleanSuffix;
  if (!effSuffix) return cleanBase;
  if (cleanBase.toLowerCase().endsWith(effSuffix.toLowerCase())) {
    return cleanBase;
  }
  return `${cleanBase} ${effSuffix}`;
}

function collectTakenFacilityNames(
  gameState: GameState,
  extraUsedNames?: Iterable<string>
): { takenKeys: Set<string>; entries: TakenFacilityEntry[] } {
  const takenKeys = new Set<string>();
  const entries: TakenFacilityEntry[] = [];

  const add = (name: string | undefined, x: number, y: number) => {
    if (!name) return;
    const trimmed = name.trim();
    if (!trimmed) return;
    const key = normalizeNameKey(trimmed);
    takenKeys.add(key);
    entries.push({ key, x, y });
  };

  for (const s of gameState.stations || []) add(s.name, s.x, s.y);
  for (const bt of gameState.busTerminals || []) {
    const pt = bt.tiles?.[0] || { x: Math.floor(GRID_W / 2), y: Math.floor(GRID_H / 2) };
    add(bt.name, pt.x, pt.y);
  }
  for (const d of gameState.depots || []) add(d.name, d.x, d.y);
  for (const si of gameState.safetyIslands || []) add(si.name, si.x, si.y);
  for (const lp of gameState.loops || []) add(lp.name, lp.x, lp.y);

  for (const rt of gameState.routes || []) {
    if (rt.mode === 'bus') continue;
    for (const stp of rt.stops || []) {
      add(stp.name, stp.x, stp.y);
    }
  }

  if (extraUsedNames) {
    const cx = Math.floor(GRID_W / 2);
    const cy = Math.floor(GRID_H / 2);
    for (const name of extraUsedNames) add(name, cx, cy);
  }

  return { takenKeys, entries };
}

function getPreferredDirectionLabel(
  entries: TakenFacilityEntry[],
  streetBase: string,
  tx: number,
  ty: number
): 'North' | 'South' | 'East' | 'West' {
  const baseKey = normalizeNameKey(streetBase);
  let refX = GRID_W / 2;
  let refY = GRID_H / 2;
  let bestDist = Infinity;

  for (const e of entries) {
    if (!e.key.includes(baseKey)) continue;
    const d = Math.hypot(tx - e.x, ty - e.y);
    if (d < bestDist) {
      bestDist = d;
      refX = e.x;
      refY = e.y;
    }
  }

  const dx = tx - refX;
  const dy = ty - refY;
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0 ? 'East' : 'West';
  }
  return dy >= 0 ? 'South' : 'North';
}

function resolveNeighbourhoodFallback(
  gameState: GameState,
  tx: number,
  ty: number,
  suffix: string,
  takenKeys: Set<string>
): string {
  const pool: string[] = [];

  if (gameState.neighbourhoods?.length && gameState.neighbourhoodArr?.length) {
    const seenIds = new Set<number>();
    if (inBounds(tx, ty)) {
      const centerIdx = gameState.neighbourhoodArr[idxOf(tx, ty)];
      const centerWard =
        centerIdx !== undefined && centerIdx >= 0
          ? gameState.neighbourhoods[centerIdx]
          : undefined;
      if (centerWard?.name) {
        seenIds.add(centerIdx);
        pool.push(centerWard.name);
      }
    }
    for (const [dx, dy] of [
      [4, 0],
      [-4, 0],
      [0, 4],
      [0, -4],
      [8, 0],
      [-8, 0],
      [0, 8],
      [0, -8],
    ]) {
      const nx = tx + dx;
      const ny = ty + dy;
      if (!inBounds(nx, ny)) continue;
      const wIdx = gameState.neighbourhoodArr[idxOf(nx, ny)];
      if (wIdx !== undefined && wIdx >= 0 && !seenIds.has(wIdx)) {
        const w = gameState.neighbourhoods[wIdx];
        if (w?.name) {
          seenIds.add(wIdx);
          pool.push(w.name);
        }
      }
    }
  }

  const redev = gameState.activeRedevelopment;
  if (
    redev?.neighborhoodName &&
    Math.hypot(tx - (redev.x + redev.w / 2), ty - (redev.y + redev.h / 2)) <= 14
  ) {
    pool.push(redev.neighborhoodName);
  }

  const seedHash = Math.abs(
    ((gameState.seed || 1954) * 2654435761 + tx * 374761393 + ty * 668265263) | 0
  );
  const startIdx = seedHash % FACILITY_NEIGHBOURHOODS.length;
  for (let i = 0; i < FACILITY_NEIGHBOURHOODS.length; i++) {
    pool.push(FACILITY_NEIGHBOURHOODS[(startIdx + i) % FACILITY_NEIGHBOURHOODS.length]);
  }

  for (const hood of pool) {
    const candidate = formatWithSuffix(hood, suffix);
    if (!takenKeys.has(normalizeNameKey(candidate))) {
      return candidate;
    }
  }

  const fallbackBase = pool[0] || 'Civic Commons';
  for (let idx = 2; idx <= 99; idx++) {
    const candidate = formatWithSuffix(`${fallbackBase} ${idx}`, suffix);
    if (!takenKeys.has(normalizeNameKey(candidate))) {
      return candidate;
    }
  }
  return formatWithSuffix(fallbackBase, suffix);
}

/**
 * Resolves a new transit facility's name from the highest-tier non-highway surface road
 * within a 5-tile radius, following the deterministic collision fallback chain:
 * 1st Highest-Tier Street -> 2nd Highest-Tier Street -> Directional Suffix (N/S/E/W) -> Neighbourhood Name.
 */
export function resolveStreetTierFacilityName(
  gameState: GameState,
  tx: number,
  ty: number,
  suffix = '',
  options?: FacilityNamingOptions
): string {
  const radius = options?.radius ?? 5;
  const ranked = getRankedNearbySurfaceStreets(gameState, tx, ty, radius);
  const { takenKeys, entries } = collectTakenFacilityNames(gameState, options?.extraUsedNames);

  if (ranked.length > 0) {
    const primary = formatWithSuffix(ranked[0].streetName, suffix);
    if (!takenKeys.has(normalizeNameKey(primary))) {
      return primary;
    }

    if (ranked.length > 1) {
      const secondary = formatWithSuffix(ranked[1].streetName, suffix);
      if (!takenKeys.has(normalizeNameKey(secondary))) {
        return secondary;
      }
    }

    const dir = getPreferredDirectionLabel(entries, ranked[0].streetName, tx, ty);
    const directional = formatWithSuffix(`${ranked[0].streetName} ${dir}`, suffix);
    if (!takenKeys.has(normalizeNameKey(directional))) {
      return directional;
    }
  }

  return resolveNeighbourhoodFallback(gameState, tx, ty, suffix, takenKeys);
}
