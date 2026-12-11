import {
  GameState,
  RouteFleetAllocation,
  RouteServiceType,
  TransitMode,
  TransitRoute,
} from '../../../types/game';
import { getRouteAllocations } from '../../../engine/fleetMix';

export interface RouteDraft {
  num: string;
  name: string;
  color: string;
  peakHeadway: number;
  offPeakHeadway: number;
  nightHeadway: number;
  divisionId: string | null;
  serviceType: RouteServiceType;
  atc: boolean;
  fleetAllocations: RouteFleetAllocation[];
}

export const MODE_LABELS: { mode: TransitMode; label: string }[] = [
  { mode: 'bus', label: '+ Bus' },
  { mode: 'streetcar', label: '+ Streetcar' },
  { mode: 'lrt', label: '+ LRT' },
  { mode: 'subway', label: '+ Subway' },
];

export function formatDurationHMM(totalMinutes: number): string {
  const rounded = Math.max(0, Math.round(totalMinutes));
  const hours = Math.floor(rounded / 60);
  const mins = rounded % 60;
  return `${hours}:${String(mins).padStart(2, '0')}`;
}

export function buildDraftFromRoute(gameState: GameState, route: TransitRoute): RouteDraft {
  const normalizedAllocs = getRouteAllocations(gameState, route)
    .map((a) => ({
      depotId: a.depotId,
      specId: a.specId,
      peak: Math.max(0, Math.floor(a.peak || 0)),
      offPeak: Math.max(0, Math.floor(a.offPeak || 0)),
      night: Math.max(0, Math.floor(a.night || 0)),
    }))
    .filter((a) => a.peak > 0 || a.offPeak > 0 || a.night > 0)
    .sort((a, b) =>
      `${a.depotId}::${a.specId}`.localeCompare(`${b.depotId}::${b.specId}`)
    );

  return {
    num: route.num,
    name: route.name,
    color: route.color,
    peakHeadway: route.peakHeadway,
    offPeakHeadway: route.offPeakHeadway,
    nightHeadway: route.nightHeadway ?? gameState.defaultNightHeadway ?? 30,
    divisionId: route.divisionId || null,
    serviceType: route.serviceType || 'Local',
    atc: Boolean(route.atc),
    fleetAllocations: normalizedAllocs,
  };
}

export function serializeDraft(d: RouteDraft | null): string {
  if (!d) return '';
  const sorted = [...d.fleetAllocations]
    .filter((a) => a.peak > 0 || a.offPeak > 0 || a.night > 0)
    .sort((a, b) =>
      `${a.depotId}::${a.specId}`.localeCompare(`${b.depotId}::${b.specId}`)
    );
  return JSON.stringify({
    num: d.num,
    name: d.name,
    color: d.color.toLowerCase(),
    peakHeadway: d.peakHeadway,
    offPeakHeadway: d.offPeakHeadway,
    nightHeadway: d.nightHeadway,
    divisionId: d.divisionId || null,
    serviceType: d.serviceType,
    atc: d.atc,
    fleetAllocations: sorted,
  });
}
