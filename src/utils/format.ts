import {
  AgencySettings,
  DEFAULT_AGENCY_SETTINGS,
  DEFAULT_NEIGHBOURHOOD_PALETTE,
  DEFAULT_NEIGHBOURHOOD_SINGLE_COLOR,
  DEFAULT_ROUTE_COLORS,
  DEFAULT_SCHEDULE_DAY_COLORS,
  GameState,
  RouteServiceType,
  TransitMode,
} from '../types/game';

export function getAvgDailyRiders(gameState: GameState): number {
  const hist = gameState.ridershipHistory || [];
  if (hist.length === 0) return Math.round(gameState.dailyRidership || 0);
  const recent = hist.slice(-30);
  const sum = recent.reduce((acc, v) => acc + v, 0);
  return Math.round(sum / recent.length);
}

export function getDefaultColorForRoute(
  settings: AgencySettings | undefined,
  mode: TransitMode,
  serviceType: RouteServiceType
): string {
  const colors = settings?.defaultRouteColors || DEFAULT_ROUTE_COLORS;
  if (mode === 'bus') {
    if (serviceType === 'Night') return colors.busNight;
    if (serviceType === 'Express') return colors.busExpress;
    return colors.busLocal;
  }
  if (mode === 'streetcar') {
    if (serviceType === 'Night') return colors.streetcarNight;
    return colors.streetcar;
  }
  if (mode === 'lrt') return colors.lrt;
  if (mode === 'subway' && serviceType === 'Express') return colors.subwayExpress;
  return colors.subway;
}

export function isAnyDefaultRouteColor(color: string, settings?: AgencySettings): boolean {
  const c = color.toLowerCase();
  const active = settings?.defaultRouteColors || DEFAULT_ROUTE_COLORS;
  const candidates = [
    ...Object.values(DEFAULT_ROUTE_COLORS),
    ...Object.values(active),
  ];
  return candidates.some((d) => d.toLowerCase() === c);
}

export function formatDistanceKm(km: number, units: 'metric' | 'imperial' = 'metric'): string {
  if (units === 'imperial') {
    return `${(km * 0.621371).toFixed(1)} mi`;
  }
  return `${km.toFixed(1)} km`;
}

export function formatSpacingM(meters: number, units: 'metric' | 'imperial' = 'metric'): string {
  if (units === 'imperial') {
    return `${Math.round(meters * 3.28084)} ft`;
  }
  return `${Math.round(meters)} m`;
}


export function formatSimClock(
  day: number,
  hourFloat: number,
  clockFormat: '24h' | '12h' = '24h'
): string {
  const dayNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
  const dow = dayNames[((Math.max(1, Math.floor(day)) - 1) % 7 + 7) % 7];
  const year = Math.floor((day - 1) / 365) + 1;
  const dayInYear = ((day - 1) % 365) + 1;
  const month = Math.min(12, Math.floor((dayInYear - 1) / 30) + 1);
  const dom = ((dayInYear - 1) % 30) + 1;
  const hh24 = Math.floor(hourFloat) % 24;
  const mm = Math.floor((hourFloat - Math.floor(hourFloat)) * 60);

  if (clockFormat === '12h') {
    const ampm = hh24 >= 12 ? 'PM' : 'AM';
    const hh12 = hh24 % 12 === 0 ? 12 : hh24 % 12;
    return `${dow} · Y${year} M${month} D${dom} • ${hh12}:${String(mm).padStart(2, '0')} ${ampm}`;
  }
  return `${dow} · Y${year} M${month} D${dom} • ${String(hh24).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function mergeAgencySettings(raw?: Partial<AgencySettings>): AgencySettings {
  return {
    defaultRouteColors: {
      ...DEFAULT_ROUTE_COLORS,
      ...(raw?.defaultRouteColors || {}),
    },
    showRouteShields: raw?.showRouteShields ?? DEFAULT_AGENCY_SETTINGS.showRouteShields,
    units: raw?.units === 'imperial' ? 'imperial' : 'metric',
    clockFormat: raw?.clockFormat === '12h' ? '12h' : '24h',
    autoGenerateStops: raw?.autoGenerateStops ?? DEFAULT_AGENCY_SETTINGS.autoGenerateStops,
    autoCloseDrawerOnTool:
      raw?.autoCloseDrawerOnTool ?? DEFAULT_AGENCY_SETTINGS.autoCloseDrawerOnTool,
    showStreetLabels:
      raw?.showStreetLabels ?? DEFAULT_AGENCY_SETTINGS.showStreetLabels,
    enableRedevelopments:
      raw?.enableRedevelopments ?? DEFAULT_AGENCY_SETTINGS.enableRedevelopments,
    sandboxInstantBuild:
      raw?.sandboxInstantBuild ?? DEFAULT_AGENCY_SETTINGS.sandboxInstantBuild,
    neighbourhoodColorMode:
      raw?.neighbourhoodColorMode === 'single_color' ? 'single_color' : 'four_color',
    neighbourhoodSingleColor:
      typeof raw?.neighbourhoodSingleColor === 'string' && raw.neighbourhoodSingleColor.trim()
        ? raw.neighbourhoodSingleColor
        : DEFAULT_NEIGHBOURHOOD_SINGLE_COLOR,
    neighbourhoodPalette:
      Array.isArray(raw?.neighbourhoodPalette) && raw.neighbourhoodPalette.length === 4
        ? [
            raw.neighbourhoodPalette[0] || DEFAULT_NEIGHBOURHOOD_PALETTE[0],
            raw.neighbourhoodPalette[1] || DEFAULT_NEIGHBOURHOOD_PALETTE[1],
            raw.neighbourhoodPalette[2] || DEFAULT_NEIGHBOURHOOD_PALETTE[2],
            raw.neighbourhoodPalette[3] || DEFAULT_NEIGHBOURHOOD_PALETTE[3],
          ]
        : [...DEFAULT_NEIGHBOURHOOD_PALETTE],
    scheduleDayColors: {
      weekday:
        typeof raw?.scheduleDayColors?.weekday === 'string' &&
        raw.scheduleDayColors.weekday.trim()
          ? raw.scheduleDayColors.weekday
          : DEFAULT_SCHEDULE_DAY_COLORS.weekday,
      saturday:
        typeof raw?.scheduleDayColors?.saturday === 'string' &&
        raw.scheduleDayColors.saturday.trim()
          ? raw.scheduleDayColors.saturday
          : DEFAULT_SCHEDULE_DAY_COLORS.saturday,
      sunday:
        typeof raw?.scheduleDayColors?.sunday === 'string' &&
        raw.scheduleDayColors.sunday.trim()
          ? raw.scheduleDayColors.sunday
          : DEFAULT_SCHEDULE_DAY_COLORS.sunday,
    },
    routeAdvisorSettings: (() => {
      const ra = raw?.routeAdvisorSettings;
      const proposalCount = Math.max(
        3,
        Math.min(6, Math.round(Number(ra?.proposalCount) || 4))
      );
      const modePreference =
        ra?.modePreference === 'bus' ||
        ra?.modePreference === 'streetcar' ||
        ra?.modePreference === 'lrt' ||
        ra?.modePreference === 'subway'
          ? ra.modePreference
          : 'auto';
      const maxLengthUnit = ra?.maxLengthUnit === 'km' ? 'km' : 'min';
      const defaultLen = maxLengthUnit === 'km' ? 8 : 75;
      const rawLen = Number(ra?.maxLengthValue);
      const maxLengthValue =
        maxLengthUnit === 'km'
          ? Math.max(2, Math.min(22, Number.isFinite(rawLen) ? rawLen : defaultLen))
          : Math.max(20, Math.min(180, Number.isFinite(rawLen) ? Math.round(rawLen) : defaultLen));
      const layoutStyle =
        ra?.layoutStyle === 'neighbourhood' || ra?.layoutStyle === 'grid'
          ? ra.layoutStyle
          : 'either';
      return {
        proposalCount,
        modePreference,
        maxLengthUnit,
        maxLengthValue,
        layoutStyle,
      };
    })(),
  };
}

export function isLightHexColor(hex: string): boolean {
  const clean = (hex || '').replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  if (full.length !== 6) return true;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  if ([r, g, b].some((n) => Number.isNaN(n))) return true;
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum >= 0.56;
}

export function getModeBuildColor(
  settings: AgencySettings | undefined,
  mode: TransitMode
): string {
  const colors = settings?.defaultRouteColors || DEFAULT_ROUTE_COLORS;
  if (mode === 'bus') return colors.busLocal;
  if (mode === 'streetcar') return colors.streetcar;
  if (mode === 'lrt') return colors.lrt;
  return colors.subway;
}

export function hexToRgba(hex: string, alpha: number): string {
  const clean = (hex || '#38bdf8').replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  if (!Number.isFinite(num)) return `rgba(56, 189, 248, ${alpha})`;
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * Formats an operational Service Headway (in minutes):
 * - Under 60 min: M:SS or MM:SS (no leading zero on minutes, padded seconds)
 * - 60 min or greater: H:MM:SS (no leading zero on hours, padded minutes & seconds)
 */
export function formatServiceHeadway(minutes: number | null): string {
  if (minutes === null || !Number.isFinite(minutes) || minutes <= 0) {
    return '—';
  }
  const totalSeconds = Math.max(1, Math.round(minutes * 60));
  if (totalSeconds >= 3600) {
    const hrs = Math.floor(totalSeconds / 3600);
    const mins = Math.floor((totalSeconds % 3600) / 60);
    const secs = totalSeconds % 60;
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

/**
 * Text color class (no cell shading) comparing actual Service Headway vs Target Headway:
 * - Bright green: within +/- 30s of target, OR running exact `reqCount` integer rounding on the fast side
 * - Yellow: 31s-90s slower than target, OR over-assigned by 1-2 vehicles on the fast side
 * - Red: >90s slower than target, OR over-assigned by 3+ vehicles on the fast side
 */
export function getServiceHeadwayColorClass(
  actualMin: number | null,
  targetMin: number,
  assignedCount: number,
  reqCount: number
): string {
  if (actualMin === null || !Number.isFinite(actualMin) || actualMin <= 0 || assignedCount <= 0) {
    return 'text-slate-500';
  }
  const diffSec = Math.round((actualMin - targetMin) * 60);
  if (Math.abs(diffSec) <= 30) {
    return 'text-emerald-400';
  }
  if (diffSec < -30) {
    if (assignedCount <= reqCount) {
      return 'text-emerald-400';
    }
    if (assignedCount - reqCount <= 2) {
      return 'text-amber-300';
    }
    return 'text-rose-400';
  }
  if (diffSec <= 90) {
    return 'text-amber-300';
  }
  return 'text-rose-400';
}

export function compareRouteNumbers(aNum: string, bNum: string): number {
  const cleanA = (aNum || '').trim();
  const cleanB = (bNum || '').trim();
  const matchA = /^(\d+)(.*)$/.exec(cleanA);
  const matchB = /^(\d+)(.*)$/.exec(cleanB);

  if (matchA && matchB) {
    const intA = parseInt(matchA[1], 10);
    const intB = parseInt(matchB[1], 10);
    if (intA !== intB) return intA - intB;
    const sufCmp = matchA[2].localeCompare(matchB[2], undefined, {
      numeric: true,
      sensitivity: 'base',
    });
    if (sufCmp !== 0) return sufCmp;
  } else if (matchA && !matchB) {
    return -1;
  } else if (!matchA && matchB) {
    return 1;
  }

  return cleanA.localeCompare(cleanB, undefined, { numeric: true, sensitivity: 'base' });
}

export function compareRoutesByNumber(
  a: { num: string; branchLetter?: string; name?: string; id?: string },
  b: { num: string; branchLetter?: string; name?: string; id?: string }
): number {
  const numCmp = compareRouteNumbers(a.num, b.num);
  if (numCmp !== 0) return numCmp;
  const brCmp = (a.branchLetter || '').localeCompare(b.branchLetter || '', undefined, {
    sensitivity: 'base',
  });
  if (brCmp !== 0) return brCmp;
  const nameCmp = (a.name || '').localeCompare(b.name || '', undefined, { sensitivity: 'base' });
  if (nameCmp !== 0) return nameCmp;
  return (a.id || '').localeCompare(b.id || '');
}
