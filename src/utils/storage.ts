import {
  DEPOT_SPECS,
  GameState,
  GRID_H,
  GRID_W,
  RouteServiceType,
  TOTAL_TILES,
  VEHICLE_SPECS,
} from '../types/game';
import { computeCityPopulation, computeWaterFerryPath } from '../engine/cityGenerator';
import { classifyRegionalCrossings } from '../engine/city/roadAndCrossingHelpers';
import { generateCityNeighbourhoods } from '../engine/city/neighbourhoodGen';
import { buildSyncedDepotsForSimTime, getRouteAllocations } from '../engine/fleetMix';
import { recomputeAccessibilityAndDemand } from '../engine/simulation';
import { createDefaultServiceScheduleByDay, ensureRouteSchedule } from '../engine/schedule';
import { buildRouteStopsList } from '../engine/stopPlacement';
import { mergeAgencySettings } from './format';
import { APP_VERSION } from '../version';

const SAVE_KEY_1_13 = 'metrocraft_saves_v1_13';
const SAVE_KEY_1_12 = 'metrocraft_saves_v1_12';
const SAVE_KEY_1_11 = 'metrocraft_saves_v1_11';

export interface SaveSlotSummary {
  key: string;
  slotLabel?: string;
  cityName: string;
  agencyName: string;
  gameMode: string;
  day: number;
  treasury: number;
  dailyRidership: number;
  savedAt: string;
  sizeKb?: number;
  state: GameState;
}

export interface SaveSlotResult {
  ok: boolean;
  summary?: SaveSlotSummary;
  error?: string;
  sizeKb?: number;
}

function mapLegacyVehicleSpec(specId: string): string {
  const legacyMap: Record<string, string> = {
    minibus: 'vicinity30',
    std_bus: 'lfs40',
    hybrid_bus: 'lfs40hev',
    artic_bus: 'lfs_artic',
    heritage_sc: 'pcc',
    modern_sc: 'flexity_outlook',
    lrt_car: 'flexity_freedom',
    lrt_consist: 'citadis_spirit',
    sub_4car: 'tr_4car',
    sub_6car: 'tr_6car',
  };
  if (VEHICLE_SPECS[specId]) return specId;
  return legacyMap[specId] || 'lfs40';
}

export function serializeGameState(state: GameState): string {
  return JSON.stringify(state);
}

export function normalizeLoadedState(raw: Partial<GameState>): GameState {
  const zoneArr = Array.isArray(raw.zoneArr) ? raw.zoneArr : new Array(TOTAL_TILES).fill(1);
  const densityArr = Array.isArray(raw.densityArr) ? raw.densityArr : new Array(TOTAL_TILES).fill(1);
  const roadTierArr = Array.isArray(raw.roadTierArr) ? raw.roadTierArr : new Array(TOTAL_TILES).fill(0);
  const roadGradeArr = Array.isArray(raw.roadGradeArr) ? raw.roadGradeArr : new Array(TOTAL_TILES).fill(0);
  const roadAxisArr = Array.isArray(raw.roadAxisArr) ? raw.roadAxisArr : new Array(TOTAL_TILES).fill('');

  const depots = (raw.depots || []).map((d) => {
    const spec = DEPOT_SPECS[d.specId] || DEPOT_SPECS.bus_md;
    return {
      ...d,
      w: d.w || spec.w,
      h: d.h || spec.h,
      vehicles: (d.vehicles || []).map((v) => ({
        ...v,
        specId: mapLegacyVehicleSpec(v.specId),
      })),
    };
  });

  const routes = (raw.routes || []).map((r) => {
    const serviceType: RouteServiceType =
      r.serviceType === 'Express'
        ? 'Express'
        : r.serviceType === 'Night'
        ? 'Night'
        : 'Local';
    const mappedSpec = mapLegacyVehicleSpec(r.vehSpecId);
    const rawAllocs = Array.isArray(r.fleetAllocations)
      ? r.fleetAllocations
          .map((a) => ({
            depotId: a.depotId,
            specId: mapLegacyVehicleSpec(a.specId),
            peak: Math.max(0, Math.floor(a.peak || 0)),
            offPeak: Math.max(0, Math.floor(a.offPeak || 0)),
            night: Math.max(0, Math.floor(a.night || 0)),
          }))
          .filter((a) => a.peak > 0 || a.offPeak > 0 || a.night > 0)
      : getRouteAllocations(
          { depots },
          { id: r.id, serviceType, fleetAllocations: undefined }
        );
    return {
      ...r,
      serviceType,
      nightHeadway: typeof r.nightHeadway === 'number' ? r.nightHeadway : undefined,
      schedule: ensureRouteSchedule(
        {
          ...r,
          serviceType,
          vehSpecId: mappedSpec,
        },
        raw
      ),
      vehSpecId: mappedSpec,
      fleetAllocations: rawAllocs,
      dailyPaxToday: typeof r.dailyPaxToday === 'number' ? r.dailyPaxToday : 0,
      dailyRevToday: typeof r.dailyRevToday === 'number' ? r.dailyRevToday : 0,
      lastDailyPax: typeof r.lastDailyPax === 'number' ? r.lastDailyPax : 0,
      lastDailyRev: typeof r.lastDailyRev === 'number' ? r.lastDailyRev : 0,
      hourlyPaxToday:
        Array.isArray(r.hourlyPaxToday) && r.hourlyPaxToday.length === 24
          ? r.hourlyPaxToday
          : new Array(24).fill(0),
      hourlyPaxYesterday:
        Array.isArray(r.hourlyPaxYesterday) && r.hourlyPaxYesterday.length === 24
          ? r.hourlyPaxYesterday
          : new Array(24).fill(0),
    };
  });

  const ferryTerminals = raw.ferryTerminals || [];
  let ferryWaterPath = raw.ferryWaterPath || [];
  let ferryRoute = raw.ferryRoute;
  if (!ferryRoute) {
    if (ferryTerminals.length >= 2 && ferryWaterPath.length < 2) {
      const res = computeWaterFerryPath(zoneArr, ferryTerminals[0], ferryTerminals[1]);
      ferryWaterPath = res.path;
      ferryRoute = {
        id: 'ferry_1',
        name: 'Harbour Island Ferry',
        isSightseeingLoop: res.isSightseeingLoop,
        terminals: ferryTerminals,
        waterPath: ferryWaterPath,
      };
    } else {
      ferryRoute = {
        id: 'ferry_1',
        name: 'Harbour Island Ferry',
        isSightseeingLoop: ferryTerminals.length < 2,
        terminals: ferryTerminals,
        waterPath: ferryWaterPath,
      };
    }
  }

  const regionalLines = raw.regionalLines?.length
    ? raw.regionalLines
    : [
        {
          id: 'reg_main',
          name: 'Lakeshore Corridor',
          topology: 'edge-to-edge' as const,
          path: raw.regionalPath || [],
          stations: raw.regionalStations || [],
        },
      ];

  const cityPopulation =
    typeof raw.cityPopulation === 'number' && raw.cityPopulation > 0
      ? raw.cityPopulation
      : computeCityPopulation(zoneArr, densityArr);

  const hasDerivedArrays =
    Array.isArray(raw.demandArr) &&
    raw.demandArr.length === TOTAL_TILES &&
    Array.isArray(raw.congArr) &&
    raw.congArr.length === TOTAL_TILES &&
    Array.isArray(raw.accArr) &&
    raw.accArr.length === TOTAL_TILES;

  const normalized: GameState = {
    version: APP_VERSION,
    gridW: raw.gridW || GRID_W,
    gridH: raw.gridH || GRID_H,
    cityName: raw.cityName || 'Port Elgin',
    agencyName: raw.agencyName || `${raw.cityName || 'Port Elgin'} Transit Commission`,
    unionHubName: raw.unionHubName || 'Dominion Union',
    gameMode: raw.gameMode === 'sandbox' ? 'sandbox' : 'budget',
    seed: typeof raw.seed === 'number' ? raw.seed : 42019,
    treasury: typeof raw.treasury === 'number' ? raw.treasury : 400,
    day: raw.day || 1,
    hour: typeof raw.hour === 'number' ? raw.hour : 7.0,
    lastPopUpdateYear: raw.lastPopUpdateYear || Math.floor(((raw.day || 1) - 1) / 365) + 1,
    cityPopulation,
    baseFare: raw.baseFare || 3.35,
    transferPolicy: raw.transferPolicy || 'timed2h',
    regionalCoFare: raw.regionalCoFare ?? true,
    paymentMethods: {
      cash: raw.paymentMethods?.cash ?? true,
      smartcard: raw.paymentMethods?.smartcard ?? true,
      tapCard: raw.paymentMethods?.tapCard ?? true,
    },
    passPolicy: raw.passPolicy || 'both',
    weeklyPassPrice: typeof raw.weeklyPassPrice === 'number' ? raw.weeklyPassPrice : 36,
    monthlyPassPrice: typeof raw.monthlyPassPrice === 'number' ? raw.monthlyPassPrice : 148,
    fareCapMode: raw.fareCapMode || 'none',
    fareCapValue: typeof raw.fareCapValue === 'number' ? raw.fareCapValue : 40,
    activeFareModel: raw.activeFareModel || 'toronto',
    smartcardName:
      typeof raw.smartcardName === 'string' && raw.smartcardName.trim()
        ? raw.smartcardName.trim().slice(0, 18)
        : 'Smartcard',
    transferWindowMinutes:
      typeof raw.transferWindowMinutes === 'number' && Number.isFinite(raw.transferWindowMinutes)
        ? Math.max(30, Math.min(240, Math.round(raw.transferWindowMinutes)))
        : 120,
    maxFreeTransfers:
      typeof raw.maxFreeTransfers === 'number' && Number.isFinite(raw.maxFreeTransfers)
        ? Math.max(0, Math.min(5, Math.round(raw.maxFreeTransfers)))
        : 0,
    dayPassEnabled: typeof raw.dayPassEnabled === 'boolean' ? raw.dayPassEnabled : false,
    annualPassEnabled: typeof raw.annualPassEnabled === 'boolean' ? raw.annualPassEnabled : false,
    dayPassPrice: typeof raw.dayPassPrice === 'number' ? raw.dayPassPrice : 13.5,
    annualPassPrice: typeof raw.annualPassPrice === 'number' ? raw.annualPassPrice : 1480,
    tier1SpendThreshold:
      typeof raw.tier1SpendThreshold === 'number' ? raw.tier1SpendThreshold : 100,
    tier1DiscountPct: typeof raw.tier1DiscountPct === 'number' ? raw.tier1DiscountPct : 20,
    tier2SpendThreshold:
      typeof raw.tier2SpendThreshold === 'number' ? raw.tier2SpendThreshold : 150,
    tier2DiscountPct: typeof raw.tier2DiscountPct === 'number' ? raw.tier2DiscountPct : 50,
    fareTransitionNotice: raw.fareTransitionNotice || '2m',
    fareModelPricing:
      raw.fareModelPricing && typeof raw.fareModelPricing === 'object' ? raw.fareModelPricing : undefined,
    pendingFareChange:
      raw.pendingFareChange && typeof raw.pendingFareChange === 'object' ? raw.pendingFareChange : null,
    fareChangeLog: Array.isArray(raw.fareChangeLog) ? raw.fareChangeLog.slice(-30) : [],
    luxSubsidy:
      raw.luxSubsidy && typeof raw.luxSubsidy === 'object'
        ? {
            inProgressMonthKey:
              typeof raw.luxSubsidy.inProgressMonthKey === 'number'
                ? raw.luxSubsidy.inProgressMonthKey
                : 0,
            inProgressRiders:
              typeof raw.luxSubsidy.inProgressRiders === 'number'
                ? raw.luxSubsidy.inProgressRiders
                : 0,
            inProgressRepSum:
              typeof raw.luxSubsidy.inProgressRepSum === 'number'
                ? raw.luxSubsidy.inProgressRepSum
                : 0,
            inProgressDays:
              typeof raw.luxSubsidy.inProgressDays === 'number'
                ? raw.luxSubsidy.inProgressDays
                : 0,
            history: Array.isArray(raw.luxSubsidy.history)
              ? raw.luxSubsidy.history.slice(-6)
              : [],
            lastPayoutMonthKey:
              typeof raw.luxSubsidy.lastPayoutMonthKey === 'number'
                ? raw.luxSubsidy.lastPayoutMonthKey
                : undefined,
            lastPayoutAmount:
              typeof raw.luxSubsidy.lastPayoutAmount === 'number'
                ? raw.luxSubsidy.lastPayoutAmount
                : undefined,
          }
        : undefined,
    serviceDayStartHour:
      typeof raw.serviceDayStartHour === 'number' ? raw.serviceDayStartHour : 5.5,
    serviceDayEndHour:
      typeof raw.serviceDayEndHour === 'number' ? raw.serviceDayEndHour : 1.5,
    amPeakStartHour:
      typeof raw.amPeakStartHour === 'number' ? raw.amPeakStartHour : 7.0,
    amPeakEndHour:
      typeof raw.amPeakEndHour === 'number' ? raw.amPeakEndHour : 9.5,
    pmPeakStartHour:
      typeof raw.pmPeakStartHour === 'number' ? raw.pmPeakStartHour : 15.5,
    pmPeakEndHour:
      typeof raw.pmPeakEndHour === 'number' ? raw.pmPeakEndHour : 18.5,
    serviceScheduleByDay: (() => {
      const legacyStart =
        typeof raw.serviceDayStartHour === 'number' ? raw.serviceDayStartHour : 5.5;
      const legacyEnd =
        typeof raw.serviceDayEndHour === 'number' ? raw.serviceDayEndHour : 1.5;
      const legacyAmStart =
        typeof raw.amPeakStartHour === 'number' ? raw.amPeakStartHour : 7.0;
      const legacyAmEnd =
        typeof raw.amPeakEndHour === 'number' ? raw.amPeakEndHour : 9.5;
      const legacyPmStart =
        typeof raw.pmPeakStartHour === 'number' ? raw.pmPeakStartHour : 15.5;
      const legacyPmEnd =
        typeof raw.pmPeakEndHour === 'number' ? raw.pmPeakEndHour : 18.5;
      const defaults = createDefaultServiceScheduleByDay({
        dayStartHour: legacyStart,
        dayEndHour: legacyEnd,
        amPeakStartHour: legacyAmStart,
        amPeakEndHour: legacyAmEnd,
        pmPeakStartHour: legacyPmStart,
        pmPeakEndHour: legacyPmEnd,
        nightStartHour: legacyEnd,
        nightEndHour: legacyStart,
      });
      const rbd = raw.serviceScheduleByDay;
      if (!rbd) return defaults;
      const normDay = (d: 'weekday' | 'saturday' | 'sunday') => {
        const src = rbd[d];
        const base = defaults[d];
        return {
          dayStartHour:
            typeof src?.dayStartHour === 'number' ? src.dayStartHour : base.dayStartHour,
          dayEndHour: typeof src?.dayEndHour === 'number' ? src.dayEndHour : base.dayEndHour,
          amPeakStartHour:
            typeof src?.amPeakStartHour === 'number'
              ? src.amPeakStartHour
              : base.amPeakStartHour,
          amPeakEndHour:
            typeof src?.amPeakEndHour === 'number' ? src.amPeakEndHour : base.amPeakEndHour,
          pmPeakStartHour:
            typeof src?.pmPeakStartHour === 'number'
              ? src.pmPeakStartHour
              : base.pmPeakStartHour,
          pmPeakEndHour:
            typeof src?.pmPeakEndHour === 'number' ? src.pmPeakEndHour : base.pmPeakEndHour,
          nightStartHour:
            typeof src?.nightStartHour === 'number'
              ? src.nightStartHour
              : base.nightStartHour,
          nightEndHour:
            typeof src?.nightEndHour === 'number' ? src.nightEndHour : base.nightEndHour,
        };
      };
      return {
        weekday: normDay('weekday'),
        saturday: normDay('saturday'),
        sunday: normDay('sunday'),
      };
    })(),
    masterSyncDayService:
      typeof raw.masterSyncDayService === 'boolean' ? raw.masterSyncDayService : true,
    masterSyncPeaks: typeof raw.masterSyncPeaks === 'boolean' ? raw.masterSyncPeaks : true,
    masterSyncNightService:
      typeof raw.masterSyncNightService === 'boolean' ? raw.masterSyncNightService : true,
    maintenanceSpendPct:
      typeof raw.maintenanceSpendPct === 'number' ? raw.maintenanceSpendPct : 100,
    layoverMinutes:
      typeof raw.layoverMinutes === 'number' ? raw.layoverMinutes : 6,
    busTerminalSpeedLimit:
      typeof raw.busTerminalSpeedLimit === 'number' ? raw.busTerminalSpeedLimit : 15,
    washroomFee: typeof raw.washroomFee === 'number' ? raw.washroomFee : 0,
    buskerPermitFee:
      raw.buskerPermitFee === 0 || raw.buskerPermitFee === 75 || raw.buskerPermitFee === 250
        ? raw.buskerPermitFee
        : 75,
    systemCrowdingIndex:
      typeof raw.systemCrowdingIndex === 'number' ? raw.systemCrowdingIndex : 0,
    minStopSpacingM:
      typeof raw.minStopSpacingM === 'number'
        ? raw.minStopSpacingM === 300 && raw.maxStopSpacingM === 600
          ? 400
          : raw.minStopSpacingM
        : 400,
    maxStopSpacingM:
      typeof raw.maxStopSpacingM === 'number'
        ? raw.minStopSpacingM === 300 && raw.maxStopSpacingM === 600
          ? 765
          : raw.maxStopSpacingM
        : 765,
    expressMinStopSpacingM:
      typeof raw.expressMinStopSpacingM === 'number'
        ? raw.expressMinStopSpacingM === 850 && raw.expressMaxStopSpacingM === 1700
          ? 700
          : raw.expressMinStopSpacingM
        : 700,
    expressMaxStopSpacingM:
      typeof raw.expressMaxStopSpacingM === 'number'
        ? raw.expressMinStopSpacingM === 850 && raw.expressMaxStopSpacingM === 1700
          ? 1600
          : raw.expressMaxStopSpacingM
        : 1600,
    defaultPeakHeadway:
      typeof raw.defaultPeakHeadway === 'number' ? raw.defaultPeakHeadway : 10,
    defaultOffPeakHeadway:
      typeof raw.defaultOffPeakHeadway === 'number' ? raw.defaultOffPeakHeadway : 20,
    defaultNightHeadway:
      typeof raw.defaultNightHeadway === 'number' ? raw.defaultNightHeadway : 30,
    reputation: raw.reputation ?? 50,
    dailyRidership: raw.dailyRidership || 0,
    dailyBoardingsToday: typeof raw.dailyBoardingsToday === 'number' ? raw.dailyBoardingsToday : 0,
    dailyRevToday: typeof raw.dailyRevToday === 'number' ? raw.dailyRevToday : 0,
    lastDailyRev: typeof raw.lastDailyRev === 'number' ? raw.lastDailyRev : 0,
    hourlyBoardingsToday:
      Array.isArray(raw.hourlyBoardingsToday) && raw.hourlyBoardingsToday.length === 24
        ? raw.hourlyBoardingsToday
        : new Array(24).fill(0),
    hourlyBoardingsYesterday:
      Array.isArray(raw.hourlyBoardingsYesterday) && raw.hourlyBoardingsYesterday.length === 24
        ? raw.hourlyBoardingsYesterday
        : new Array(24).fill(0),
    hourlyRevToday:
      Array.isArray(raw.hourlyRevToday) && raw.hourlyRevToday.length === 24
        ? raw.hourlyRevToday
        : new Array(24).fill(0),
    hourlyRevYesterday:
      Array.isArray(raw.hourlyRevYesterday) && raw.hourlyRevYesterday.length === 24
        ? raw.hourlyRevYesterday
        : new Array(24).fill(0),
    ridershipHistory: Array.isArray(raw.ridershipHistory)
      ? raw.ridershipHistory.slice(-30)
      : [],
    totalPotentialTrips: raw.totalPotentialTrips || Math.round(cityPopulation * 0.45),
    settings: mergeAgencySettings(raw.settings),
    hStreetNames: raw.hStreetNames || new Array(GRID_H).fill('Main St'),
    vStreetNames: raw.vStreetNames || new Array(GRID_W).fill('Centre Ave'),
    highwayNames: raw.highwayNames || {},
    zoneArr,
    densityArr,
    roadTierArr,
    roadGradeArr,
    roadAxisArr,
    regionalRowArr: Array.isArray(raw.regionalRowArr)
      ? raw.regionalRowArr
      : new Array(TOTAL_TILES).fill(0),
    regionalCrossings:
      raw.regionalCrossings && typeof raw.regionalCrossings === 'object'
        ? raw.regionalCrossings
        : classifyRegionalCrossings({
            zoneArr,
            densityArr,
            roadTierArr,
            regionalRowArr: Array.isArray(raw.regionalRowArr)
              ? raw.regionalRowArr
              : new Array(TOTAL_TILES).fill(0),
          }),
    elevArr: raw.elevArr || new Array(TOTAL_TILES).fill(0),
    demandArr: hasDerivedArrays ? raw.demandArr! : new Array(TOTAL_TILES).fill(10),
    congArr: hasDerivedArrays ? raw.congArr! : new Array(TOTAL_TILES).fill(0.15),
    accArr: hasDerivedArrays ? raw.accArr! : new Array(TOTAL_TILES).fill(0),
    todArr: raw.todArr || new Array(TOTAL_TILES).fill(0),
    bridges: raw.bridges || [],
    safetyIslands: (raw.safetyIslands || []).map((si) => ({
      ...si,
      islandType: si.islandType || 'side_pills',
      name: typeof si.name === 'string' && si.name.trim() ? si.name.trim() : undefined,
    })),
    loops: (raw.loops || []).map((l) => ({
      ...l,
      tier: l.tier ?? 0,
      shape: l.shape || (l.tiles && l.tiles.length > 1 ? '1x2' : '1x1'),
      name: typeof l.name === 'string' && l.name.trim() ? l.name.trim() : undefined,
    })),
    parkRides: raw.parkRides || [],
    kissRides: raw.kissRides || [],
    busTerminals: (raw.busTerminals || []).map((bt) => ({
      ...bt,
      mode: bt.mode || 'bus',
      stationTiles: bt.stationTiles || [],
      kissAndRideTiles: bt.kissAndRideTiles || [],
      hasWashroom: Boolean(bt.hasWashroom),
      retailSpace: bt.retailSpace ?? null,
      dailyPaxToday: typeof bt.dailyPaxToday === 'number' ? bt.dailyPaxToday : 0,
      lastDailyPax: typeof bt.lastDailyPax === 'number' ? bt.lastDailyPax : 0,
      incomplete: Boolean(bt.incomplete || !bt.entrance || !bt.exit),
    })),
    projects: Array.isArray(raw.projects) ? raw.projects : [],
    activeDraftProjectId: raw.activeDraftProjectId ?? null,
    pois: raw.pois || [],
    majorParks: Array.isArray(raw.majorParks)
      ? raw.majorParks
      : (raw.pois || [])
          .filter((p) => p.type === 'major_park')
          .map((p) => {
            let minX = p.x;
            let maxX = p.x;
            let minY = p.y;
            let maxY = p.y;
            const seen = new Set<number>([p.y * GRID_W + p.x]);
            const q: [number, number][] = [[p.x, p.y]];
            while (q.length > 0 && seen.size < 64) {
              const [cx, cy] = q.shift()!;
              minX = Math.min(minX, cx);
              maxX = Math.max(maxX, cx);
              minY = Math.min(minY, cy);
              maxY = Math.max(maxY, cy);
              for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                const nx = cx + dx;
                const ny = cy + dy;
                if (nx < 0 || nx >= GRID_W || ny < 0 || ny >= GRID_H) continue;
                const ni = ny * GRID_W + nx;
                if (!seen.has(ni) && zoneArr[ni] === 5) {
                  seen.add(ni);
                  q.push([nx, ny]);
                }
              }
            }
            return {
              name: p.name,
              rect: { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 },
            };
          }),
    airportComplex: raw.airportComplex,
    universityComplex: raw.universityComplex,
    portComplex: raw.portComplex,
    schools: Array.isArray(raw.schools) ? raw.schools : [],
    regionalLines,
    regionalPath: raw.regionalPath || regionalLines[0]?.path || [],
    regionalStations: raw.regionalStations || regionalLines[0]?.stations || [],
    regionalFreqPerHr: raw.regionalFreqPerHr || 2,
    ferryRoute,
    ferryRoutes: Array.isArray(raw.ferryRoutes) ? raw.ferryRoutes : undefined,
    ferryTerminals,
    ferryWaterPath,
    beachTiles: Array.isArray(raw.beachTiles) ? raw.beachTiles : [],
    islandTiles: Array.isArray(raw.islandTiles) ? raw.islandTiles : [],
    footpathPolylines: Array.isArray(raw.footpathPolylines) ? raw.footpathPolylines : [],
    tracks: (raw.tracks || []).map((t) => ({
      ...t,
      trackCount: t.trackCount ?? 2,
    })),
    trackCorridors: Array.isArray(raw.trackCorridors) ? raw.trackCorridors : [],
    portals: raw.portals || [],
    stations: (raw.stations || []).map((s) => {
      const legacyAbove =
        Array.isArray(s.aboveGroundPlatforms) && s.aboveGroundPlatforms.length > 0
          ? s.aboveGroundPlatforms
          : (s.tiers || [])
              .filter((t): t is 0 | 1 => t === 0 || t === 1)
              .map((t) => {
                const touchingSub = (raw.tracks || []).some(
                  (tr) => tr.tier === t && tr.mode === 'subway' && Math.abs(tr.x - s.x) + Math.abs(tr.y - s.y) <= 1
                );
                return {
                  id: `ag_${s.id}_${t}`,
                  tier: t,
                  railSystem: (touchingSub ? 'subway' : 'light_rail') as 'light_rail' | 'subway',
                  layout: 'island' as const,
                  constructionState: s.constructionState,
                };
              });
      return {
        ...s,
        shaftTiers: s.shaftTiers || [],
        platforms: (s.platforms || []).map((p) => {
          if (p.railSystem) return p;
          const touchingSub = (raw.tracks || []).some(
            (tr) =>
              tr.tier === p.tier &&
              tr.mode === 'subway' &&
              p.tiles.some((pt) => Math.abs(tr.x - pt.x) + Math.abs(tr.y - pt.y) <= 1)
          );
          const touchingLight = (raw.tracks || []).some(
            (tr) =>
              tr.tier === p.tier &&
              (tr.mode === 'lrt' || tr.mode === 'streetcar') &&
              p.tiles.some((pt) => Math.abs(tr.x - pt.x) + Math.abs(tr.y - pt.y) <= 1)
          );
          return {
            ...p,
            railSystem: (touchingLight && !touchingSub ? 'light_rail' : 'subway') as
              | 'light_rail'
              | 'subway',
          };
        }),
        aboveGroundPlatforms: legacyAbove,
        corridors: Array.isArray(s.corridors) ? s.corridors : [],
        nameIsAuto: typeof s.nameIsAuto === 'boolean' ? s.nameIsAuto : undefined,
        retailSpaces: Array.isArray(s.retailSpaces) ? s.retailSpaces : [],
        washrooms: Array.isArray(s.washrooms) ? s.washrooms : [],
        buskerUnlocked: Boolean(s.buskerUnlocked),
        buskerEligibleDays: typeof s.buskerEligibleDays === 'number' ? s.buskerEligibleDays : 0,
        buskerEnabled: Boolean(s.buskerEnabled),
        hasBikeRacks: Boolean(s.hasBikeRacks),
        bikeHubTile: s.bikeHubTile ?? null,
        dailyPaxToday: typeof s.dailyPaxToday === 'number' ? s.dailyPaxToday : 0,
        lastDailyPax: typeof s.lastDailyPax === 'number' ? s.lastDailyPax : 0,
      };
    }),
    depots,
    routes,
    activeVehicles: raw.activeVehicles || [],
    archivedProjects: Array.isArray(raw.archivedProjects) ? raw.archivedProjects : [],
    ledgerEntries: raw.ledgerEntries || [],
    nextRouteNum: raw.nextRouteNum || 10,
    reputationModifiers: Array.isArray(raw.reputationModifiers) ? raw.reputationModifiers : [],
    activeRedevelopment: raw.activeRedevelopment ?? null,
    nextRedevelopmentDay:
      typeof raw.nextRedevelopmentDay === 'number' ? raw.nextRedevelopmentDay : undefined,
    redevelopmentHistory: Array.isArray(raw.redevelopmentHistory) ? raw.redevelopmentHistory : [],
    redevelopmentCount: typeof raw.redevelopmentCount === 'number' ? raw.redevelopmentCount : 0,
    redevelopmentDemandRamps: Array.isArray(raw.redevelopmentDemandRamps)
      ? raw.redevelopmentDemandRamps
      : [],
    recentTrackDiscount: raw.recentTrackDiscount ?? null,
    neighbourhoods: Array.isArray(raw.neighbourhoods) ? raw.neighbourhoods : [],
    neighbourhoodArr:
      Array.isArray(raw.neighbourhoodArr) && raw.neighbourhoodArr.length === TOTAL_TILES
        ? raw.neighbourhoodArr
        : undefined,
    districtScale:
      raw.districtScale === 'low' ||
      raw.districtScale === 'standard' ||
      raw.districtScale === 'high'
        ? raw.districtScale
        : 'standard',
    lastWardRedrawYear:
      typeof raw.lastWardRedrawYear === 'number'
        ? raw.lastWardRedrawYear
        : Math.floor(((raw.day || 1) - 1) / 365) + 1,
    lastWardRedrawRedevCount:
      typeof raw.lastWardRedrawRedevCount === 'number' ? raw.lastWardRedrawRedevCount : 0,
    pendingWardRedraw: Boolean(raw.pendingWardRedraw),
  };

  // Upgrade saved surface routes still on legacy spacing defaults (300-600m Local / 850-1700m Express)
  const needsLegacyStopUpgrade = (rt: GameState['routes'][number]): boolean => {
    if (rt.mode !== 'bus' && rt.mode !== 'streetcar') return false;
    if (rt.isBlueprint || !rt.path || rt.path.length < 2) return false;
    if (rt.minStopSpacingM === undefined || rt.maxStopSpacingM === undefined) return true;
    if (rt.serviceType === 'Express') {
      return rt.minStopSpacingM === 850 && rt.maxStopSpacingM === 1700;
    }
    return rt.minStopSpacingM === 300 && rt.maxStopSpacingM === 600;
  };
  // Pass 1: Local & Overnight routes so Express can snap to updated Local stops
  for (const rt of normalized.routes) {
    if (rt.serviceType === 'Express' || !needsLegacyStopUpgrade(rt)) continue;
    rt.minStopSpacingM = normalized.minStopSpacingM;
    rt.maxStopSpacingM = normalized.maxStopSpacingM;
    rt.stops = buildRouteStopsList(
      normalized,
      rt.path,
      rt.stops || [],
      rt.mode,
      rt.minStopSpacingM,
      rt.maxStopSpacingM
    );
  }
  // Pass 2: Express routes
  for (const rt of normalized.routes) {
    if (rt.serviceType !== 'Express' || !needsLegacyStopUpgrade(rt)) continue;
    rt.minStopSpacingM = normalized.expressMinStopSpacingM;
    rt.maxStopSpacingM = normalized.expressMaxStopSpacingM;
    const localPreferred = normalized.routes
      .filter((r) => r.id !== rt.id && r.mode === rt.mode && (r.serviceType || 'Local') === 'Local')
      .flatMap((r) => r.stops || []);
    rt.stops = buildRouteStopsList(
      normalized,
      rt.path,
      rt.stops || [],
      rt.mode,
      rt.minStopSpacingM,
      rt.maxStopSpacingM,
      localPreferred
    );
  }

  // Sync depot vehicle states to active sim period & recompute catchment/demand on load
  normalized.depots = buildSyncedDepotsForSimTime(normalized);
  recomputeAccessibilityAndDemand(normalized);

  if (
    !normalized.neighbourhoods ||
    normalized.neighbourhoods.length === 0 ||
    !normalized.neighbourhoodArr ||
    normalized.neighbourhoodArr.length !== TOTAL_TILES
  ) {
    const dtPoi = normalized.pois.find((p) => p.type === 'city_hall' || p.type === 'union_hub');
    const dtX = dtPoi ? dtPoi.x : Math.floor(GRID_W * 0.48);
    const dtY = dtPoi ? dtPoi.y : Math.floor(GRID_H * 0.62);
    const wardData = generateCityNeighbourhoods({
      seed: normalized.seed || 1001,
      dtX,
      dtY,
      zoneArr: normalized.zoneArr,
      densityArr: normalized.densityArr,
      roadTierArr: normalized.roadTierArr,
      roadAxisArr: normalized.roadAxisArr,
      regionalRowArr: normalized.regionalRowArr,
      regionalLines: normalized.regionalLines?.length
        ? normalized.regionalLines
        : normalized.regionalPath?.length >= 2
        ? [{ path: normalized.regionalPath, stations: normalized.regionalStations || [] }]
        : undefined,
      portComplex: normalized.portComplex,
      ferryTerminals: normalized.ferryTerminals,
      pois: normalized.pois,
      majorParks: normalized.majorParks,
      universityComplex: normalized.universityComplex,
      scale: normalized.districtScale ?? 'standard',
    });
    normalized.neighbourhoods = wardData.neighbourhoods;
    normalized.neighbourhoodArr = wardData.neighbourhoodArr;
  }

  return normalized;
}

export function getSavedCities(): SaveSlotSummary[] {
  try {
    const raw13 = localStorage.getItem(SAVE_KEY_1_13);
    const parsed13 = raw13 ? (JSON.parse(raw13) as Record<string, SaveSlotSummary>) : {};

    const raw12 = localStorage.getItem(SAVE_KEY_1_12);
    const parsed12 = raw12 ? (JSON.parse(raw12) as Record<string, SaveSlotSummary>) : {};

    // Also include Beta 1.11 saves seamlessly if present and not yet migrated
    const raw11 = localStorage.getItem(SAVE_KEY_1_11);
    const parsed11 = raw11 ? (JSON.parse(raw11) as Record<string, SaveSlotSummary>) : {};

    const combined: Record<string, SaveSlotSummary> = { ...parsed11, ...parsed12, ...parsed13 };
    return Object.values(combined).sort(
      (a, b) => new Date(b.savedAt).getTime() - new Date(a.savedAt).getTime()
    );
  } catch {
    return [];
  }
}

export function getDefaultSaveSlotKey(
  state: Pick<GameState, 'cityName' | 'agencyName'>
): string {
  return `${state.cityName}__${state.agencyName}`.replace(/[^a-zA-Z0-9_-]/g, '_');
}

export function saveCityToLocalStorage(
  state: GameState,
  options?: { slotKey?: string; slotLabel?: string }
): SaveSlotResult {
  const baseKey = getDefaultSaveSlotKey(state);
  const cleanLabel = options?.slotLabel?.trim();
  const slugLabel = cleanLabel ? cleanLabel.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') : '';
  const key = options?.slotKey || (slugLabel ? `${baseKey}__${slugLabel}` : baseKey);

  // Strip recomputable derived arrays for compact localStorage persistence
  const compactState: GameState = {
    ...state,
    demandArr: [],
    congArr: [],
    accArr: [],
  };

  const summaryBase: SaveSlotSummary = {
    key,
    slotLabel: cleanLabel || undefined,
    cityName: state.cityName,
    agencyName: state.agencyName,
    gameMode: state.gameMode,
    day: state.day,
    treasury: state.treasury,
    dailyRidership: state.dailyRidership,
    savedAt: new Date().toISOString(),
    state: compactState,
  };

  try {
    const raw = localStorage.getItem(SAVE_KEY_1_13);
    const map = raw ? (JSON.parse(raw) as Record<string, SaveSlotSummary>) : {};
    const slotBytes = JSON.stringify(summaryBase).length;
    const sizeKb = Math.max(1, Math.round(slotBytes / 1024));
    const summary: SaveSlotSummary = { ...summaryBase, sizeKb };
    map[key] = summary;
    localStorage.setItem(SAVE_KEY_1_13, JSON.stringify(map));
    return { ok: true, summary, sizeKb };
  } catch (err) {
    const msg =
      err instanceof DOMException &&
      (err.name === 'QuotaExceededError' || err.code === 22)
        ? 'Browser storage quota is full. Delete an older slot or export a .JSON file instead.'
        : err instanceof Error
        ? err.message
        : 'Browser storage blocked this save.';
    console.warn('Failed to save city to localStorage', err);
    return { ok: false, error: msg };
  }
}

export function deleteSavedCity(key: string): void {
  try {
    for (const storageKey of [SAVE_KEY_1_13, SAVE_KEY_1_12, SAVE_KEY_1_11]) {
      const raw = localStorage.getItem(storageKey);
      if (!raw) continue;
      const map = JSON.parse(raw) as Record<string, SaveSlotSummary>;
      if (map[key]) {
        delete map[key];
        localStorage.setItem(storageKey, JSON.stringify(map));
      }
    }
  } catch {
    // ignore storage errors
  }
}

export function exportCityAsJsonFile(state: GameState): void {
  const blob = new Blob([serializeGameState(state)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${state.cityName.toLowerCase().replace(/\s+/g, '_')}_beta1_13.json`;
  a.click();
  URL.revokeObjectURL(url);
}
