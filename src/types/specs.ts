import type {
  AgencySettings,
  DefaultRouteColors,
  PlatformTier,
  ScheduleDayColors,
  TransitMode,
} from './game';

export const GRID_W = 256;
export const GRID_H = 192;
export const TOTAL_TILES = GRID_W * GRID_H; // 49,152 tiles
export const TILE_SIZE = 28;
export const KM_PER_TILE = 0.085; // ~85m per tile => 21.76 km x 16.32 km metro region

export const DEFAULT_ROUTE_COLORS: DefaultRouteColors = {
  busLocal: '#dc2626',
  busExpress: '#16a34a',
  busNight: '#2563eb',
  streetcar: '#d97706',
  streetcarNight: '#0284c7',
  lrt: '#22d3ee',
  subway: '#facc15',
  subwayExpress: '#db2777',
  regionalRail: '#a855f7',
};

export const DEFAULT_NEIGHBOURHOOD_SINGLE_COLOR = '#FEF08A';
export const DEFAULT_NEIGHBOURHOOD_PALETTE: [string, string, string, string] = [
  '#FEF08A',
  '#6EE7B7',
  '#93C5FD',
  '#FDBA74',
];

export const DEFAULT_SCHEDULE_DAY_COLORS: ScheduleDayColors = {
  weekday: '#e6e2d6',
  saturday: '#d1ded0',
  sunday: '#ebe1bf',
};

export const DEFAULT_ROUTE_ADVISOR_SETTINGS = {
  proposalCount: 4,
  modePreference: 'auto' as const,
  maxLengthUnit: 'min' as const,
  maxLengthValue: 75,
  layoutStyle: 'either' as const,
};

export const DEFAULT_AGENCY_SETTINGS: AgencySettings = {
  defaultRouteColors: { ...DEFAULT_ROUTE_COLORS },
  showRouteShields: true,
  units: 'metric',
  clockFormat: '24h',
  autoGenerateStops: true,
  autoCloseDrawerOnTool: true,
  showStreetLabels: true,
  enableRedevelopments: true,
  sandboxInstantBuild: true,
  neighbourhoodColorMode: 'four_color',
  neighbourhoodSingleColor: DEFAULT_NEIGHBOURHOOD_SINGLE_COLOR,
  neighbourhoodPalette: [...DEFAULT_NEIGHBOURHOOD_PALETTE],
  scheduleDayColors: { ...DEFAULT_SCHEDULE_DAY_COLORS },
  routeAdvisorSettings: { ...DEFAULT_ROUTE_ADVISOR_SETTINGS },
};

// Zone Codes:
// 0 = Water, 1 = Undeveloped Land, 2 = Residential, 3 = Commercial,
// 4 = Industrial, 5 = Parkland, 6 = Civic / Institutional
export const ZONE_PALETTE = {
  water: '#38BDF8',
  undeveloped: '#9C8A6E',
  residential: '#DC2626',
  commercial: '#1D4ED8',
  industrial: '#EAB308',
  parkland: '#16A34A',
  civic: '#7E22CE',
} as const;

export const ZONE_NAMES: Record<number, string> = {
  0: 'Water / Lake',
  1: 'Undeveloped Land',
  2: 'Residential',
  3: 'Commercial',
  4: 'Industrial',
  5: 'Parkland',
  6: 'Civic / Institutional',
};

export const CANADIAN_CITIES = [
  // Fictional & classic region names (kept)
  'New Albion', 'Kingsway', 'Grandview', 'Dundas Valley', 'Simcoe Bay',
  'Welcome', 'Kennabi', 'Drag Lake',
  // Real Canadian cities & towns (<250k pop across provinces & territories)
  'Port Elgin', 'Yorkton', 'Strathcona', 'Sydenham', 'Frontenac',
  'Lansdowne', 'Belleville', 'Collingwood', 'Goderich', 'Wellington',
  'St. Clair', 'Halton Hills', 'Algoma', 'Haliburton', 'Kawartha Lakes',
  'Newmarket', 'Guelph', 'Bobcaygeon', 'Gravenhurst', 'Dashwood',
  'Lucknow', 'Meaford', 'Bracebridge', 'Kinmount', 'Port Severn',
  'Timmins', 'Antigonish', 'Baddeck', 'Caraquet', 'Summerside',
  'Corner Brook', 'Tadoussac', 'Gaspé', "Val-d'Or", 'Rimouski',
  'Baie-Comeau', 'Flin Flon', 'Moose Jaw', 'Drumheller', 'Medicine Hat',
  'Revelstoke', 'Prince Rupert', 'Whitehorse', 'Yellowknife',
];

export const CANADIAN_STREETS = [
  'Bloor', 'Yonge', 'Dundas', 'Spadina', 'Eglinton', 'Laurier', 'Wellington', 'Rideau',
  'Maisonneuve', 'Portage', 'Jasper', 'Burrard', 'Trillium', 'Algonquin', 'Simcoe', 'Banting',
  'Front', 'Queen', 'King', 'College', 'Carlton', 'Gerrard', 'St. Clair', 'Lawrence',
  'Sheppard', 'Finch', 'Steeles', 'Bathurst', 'Ossington', 'Dufferin', 'Lansdowne', 'Keele',
  'Runnymede', 'Jane', 'Islington', 'Kipling', 'Bayview', 'Leslie', 'Don Mills', 'Victoria Park',
  'Warden', 'Birchmount', 'Kennedy', 'Midland', 'Brimley', 'McCowan', 'Markham', 'Morningside',
  "O'Connor", 'Broadview', 'Pape', 'Greenwood', 'Coxwell', 'Woodbine', 'Main', 'Parliament',
  'Jarvis', 'Sherbourne', 'Church', 'University', 'Avenue', 'Christie', 'Oakwood', 'Wolfe',
  'Brock', 'Secord', 'Frontenac', 'Tecumseth', 'Fleming', 'Mowat', 'Macdonald', 'Borden',
  'Stanfield', 'Mackenzie King', 'Lakeshore', 'Kingston', 'Danforth', 'Adelaide', 'Richmond', 'Jarvis',
];

export const CANADIAN_HIGHWAY_TEMPLATES = [
  (n: number) => `Highway ${n}`,
  (_: number, name: string) => `${name} Expressway`,
  (_: number, name: string) => `${name} Way`,
  (_: number, name: string) => `${name} Parkway`,
  (n: number, name: string) => (n % 2 === 0 ? `Autoroute ${n}` : `Autoroute ${name}`),
  (_: number, name: string) => `${name} Bypass`,
];

export const UNION_HUB_NAMES = [
  'Dominion Union', 'Confederation Terminal', 'Harbourfront Central',
  "Queen's Quay Hub", 'Civic Centre Union', "King's Cross Terminal",
  'Grand Trunk Station', 'Commonwealth Hub',
];

export const ROUTE_PALETTE = [
  '#DC2626', '#2563EB', '#059669', '#D97706', '#7C3AED', '#DB2777',
  '#0891B2', '#4F46E5', '#65A30D', '#EA580C', '#0D9488', '#9333EA',
  '#E11D48', '#0284C7', '#16A34A', '#CA8A04',
];

// Physical Road Tile Types (City-Owned Network)
// 0 = Non-road parcel
// 1 = Local Street (1-tile, 30 km/h)
// 2 = Collector Road (1-tile, 40 km/h)
// 3 = 4-Lane Arterial (2-tile, 50 km/h)
// 4 = 6-Lane Arterial (2-tile, 60 km/h)
// 5 = Major Highway / Expressway (3-tile, 100 km/h)
// 6 = 2x2 Highway Interchange Ramp Block (65 km/h)
// 7 = County Road (2-tile, 70 km/h, 1+1 rural/outer corridor with 0.25t outer gravel shoulders)
// 8 = County Highway (2-tile, 80 km/h, 2+2 divided outer corridor with 0.25t outer gravel shoulders)
export interface RoadTierSpec {
  id: number;
  name: string;
  speed: number;
  widthTiles: number;
  noArtic?: boolean;
  noStreetcar?: boolean;
  safetyIslands?: boolean;
  highway?: boolean;
  ramp?: boolean;
  concession?: boolean;
}

export const ROAD_TIERS: Record<number, RoadTierSpec> = {
  0: { id: 0, name: 'Land Parcel', speed: 0, widthTiles: 0 },
  1: { id: 1, name: 'Local Street (1-Tile)', speed: 30, widthTiles: 1, noArtic: true, noStreetcar: true },
  2: { id: 2, name: 'Collector Road (1-Tile)', speed: 40, widthTiles: 1 },
  3: { id: 3, name: '4-Lane Arterial (2-Tile)', speed: 50, widthTiles: 2 },
  4: { id: 4, name: '6-Lane Major Arterial (2-Tile)', speed: 60, widthTiles: 2, safetyIslands: true },
  5: { id: 5, name: 'Major Highway (3-Tile)', speed: 100, widthTiles: 3, highway: true, noStreetcar: true },
  6: { id: 6, name: 'Highway Interchange Ramp (2×2)', speed: 65, widthTiles: 2, ramp: true, noStreetcar: true },
  7: { id: 7, name: 'County Road (2-Tile)', speed: 70, widthTiles: 2, noStreetcar: true, concession: true },
  8: { id: 8, name: 'County Highway (2-Tile)', speed: 80, widthTiles: 2, noStreetcar: true, safetyIslands: true, concession: true },
};

export function isSurfaceRoadTier(tier: number): boolean {
  return (tier >= 1 && tier <= 4) || tier === 7 || tier === 8;
}

export function isDividedTwoTileRoadTier(tier: number): boolean {
  return tier === 3 || tier === 4 || tier === 7 || tier === 8;
}

export function isConcessionRoadTier(tier: number): boolean {
  return tier === 7 || tier === 8;
}

export function isStreetcarForbiddenRoadTier(tier: number): boolean {
  if (tier <= 0) return false;
  if (tier === 5 || tier === 6 || tier === 7 || tier === 8) return true;
  const spec = ROAD_TIERS[tier];
  return Boolean(spec && (spec.speed >= 70 || (tier !== 1 && spec.noStreetcar)));
}

export interface VehicleSpec {
  id: string;
  name: string;
  shortName?: string;
  byline: string;
  mode: TransitMode;
  subtype?: 'icts';
  gradeSeparatedOnly?: boolean;
  doorSides: 'right' | 'both';
  slots: number;
  cap: number;
  cost: number; // $M
  opCostPer100Km: number; // $ CAD/USD per 100 km operated
  maxSpeed: number; // km/h
  accel: number;
  doorTime: number; // sec
  paxTime: number; // sec per pax
  minCurveRadiusM?: number; // minimum operational turning radius in meters (rail)
  comfortCurveRadiusM?: number; // comfort/full-speed curve radius in meters (rail)
}

export const VEHICLE_SPECS: Record<string, VehicleSpec> = {
  vicinity30: {
    id: 'vicinity30',
    name: 'Grande West Vicinity 30ft',
    shortName: 'Vicinity 30ft',
    byline: '30ft Heavy-Duty Bus',
    mode: 'bus',
    doorSides: 'right',
    slots: 0.75,
    cap: 32,
    cost: 0.36,
    opCostPer100Km: 118,
    maxSpeed: 75,
    accel: 1.2,
    doorTime: 3.5,
    paxTime: 3.1,
  },
  lfs40: {
    id: 'lfs40',
    name: 'Nova Bus LFS40',
    shortName: 'LFS40',
    byline: '40ft Clean-Diesel Bus',
    mode: 'bus',
    doorSides: 'right',
    slots: 1.0,
    cap: 62,
    cost: 0.58,
    opCostPer100Km: 165,
    maxSpeed: 85,
    accel: 1.05,
    doorTime: 4.0,
    paxTime: 3.6,
  },
  lfs40hev: {
    id: 'lfs40hev',
    name: 'Nova Bus LFS40 HEV',
    shortName: 'LFS40 HEV',
    byline: '40ft Diesel-Electric Hybrid Bus',
    mode: 'bus',
    doorSides: 'right',
    slots: 1.0,
    cap: 60,
    cost: 0.76,
    opCostPer100Km: 132, // ~20% lower than LFS40 ($165 -> $132)
    maxSpeed: 85,
    accel: 1.12,
    doorTime: 4.0,
    paxTime: 3.6,
  },
  lfs_artic: {
    id: 'lfs_artic',
    name: 'Nova Bus LFS Artic',
    shortName: 'LFS Artic',
    byline: '60ft Articulated Bus',
    mode: 'bus',
    doorSides: 'right',
    slots: 1.5,
    cap: 104,
    cost: 0.96,
    opCostPer100Km: 228,
    maxSpeed: 80,
    accel: 0.92,
    doorTime: 3.0,
    paxTime: 1.4,
  },
  pcc: {
    id: 'pcc',
    name: 'PCC Streetcar',
    shortName: 'PCC',
    byline: '46ft Heritage Single-Unit',
    mode: 'streetcar',
    doorSides: 'right',
    slots: 1.0,
    cap: 110,
    cost: 2.1,
    opCostPer100Km: 215,
    maxSpeed: 64,
    accel: 1.15,
    doorTime: 3.5,
    paxTime: 2.2,
    minCurveRadiusM: 11,
    comfortCurveRadiusM: 120,
  },
  clrv: {
    id: 'clrv',
    name: 'CLRV',
    shortName: 'CLRV',
    byline: '51ft Canadian Light Rail Vehicle',
    mode: 'streetcar',
    doorSides: 'right',
    slots: 1.0,
    cap: 132,
    cost: 2.6,
    opCostPer100Km: 240,
    maxSpeed: 68,
    accel: 1.18,
    doorTime: 3.5,
    paxTime: 1.9,
    minCurveRadiusM: 11,
    comfortCurveRadiusM: 130,
  },
  alrv: {
    id: 'alrv',
    name: 'ALRV',
    shortName: 'ALRV',
    byline: '76ft Articulated Streetcar',
    mode: 'streetcar',
    doorSides: 'right',
    slots: 1.5,
    cap: 185,
    cost: 3.4,
    opCostPer100Km: 295,
    maxSpeed: 68,
    accel: 1.08,
    doorTime: 3.2,
    paxTime: 1.5,
    minCurveRadiusM: 11,
    comfortCurveRadiusM: 135,
  },
  flexity_outlook: {
    id: 'flexity_outlook',
    name: 'Bombardier Flexity Outlook',
    shortName: 'Flexity',
    byline: '99ft Low-Floor Articulated Streetcar',
    mode: 'streetcar',
    doorSides: 'right',
    slots: 1.75,
    cap: 251,
    cost: 5.2,
    opCostPer100Km: 345,
    maxSpeed: 70,
    accel: 1.2,
    doorTime: 2.8,
    paxTime: 1.0,
    minCurveRadiusM: 11,
    comfortCurveRadiusM: 140,
  },
  flexity_freedom: {
    id: 'flexity_freedom',
    name: 'Bombardier Flexity Freedom',
    shortName: 'Flexity Freedom',
    byline: '1-Car · 101ft Light Rail Vehicle',
    mode: 'lrt',
    doorSides: 'both',
    slots: 1.5,
    cap: 260,
    cost: 5.8,
    opCostPer100Km: 360,
    maxSpeed: 80,
    accel: 1.25,
    doorTime: 3.2,
    paxTime: 0.9,
    minCurveRadiusM: 25,
    comfortCurveRadiusM: 165,
  },
  citadis_spirit: {
    id: 'citadis_spirit',
    name: 'Alstom Citadis Spirit',
    shortName: 'Citadis Spirit',
    byline: '2-Car Consist · 318ft Light Rail',
    mode: 'lrt',
    doorSides: 'both',
    slots: 2.5,
    cap: 540,
    cost: 10.4,
    opCostPer100Km: 520,
    maxSpeed: 85,
    accel: 1.25,
    doorTime: 3.4,
    paxTime: 0.78,
    minCurveRadiusM: 25,
    comfortCurveRadiusM: 180,
  },
  icts_mk1: {
    id: 'icts_mk1',
    name: 'UTDC ICTS Mark I (2-Car)',
    shortName: 'ICTS Mk I',
    byline: 'Scarborough RT / SkyTrain Mk I · Automated Grade-Sep LRT',
    mode: 'lrt',
    subtype: 'icts',
    gradeSeparatedOnly: true,
    doorSides: 'both',
    slots: 1.4,
    cap: 210,
    cost: 5.0,
    opCostPer100Km: 290,
    maxSpeed: 80,
    accel: 1.45,
    doorTime: 2.6,
    paxTime: 0.85,
    minCurveRadiusM: 20,
    comfortCurveRadiusM: 120,
  },
  icts_mk3: {
    id: 'icts_mk3',
    name: 'Bombardier Innovia ART 300 (4-Car)',
    shortName: 'Innovia ART 300',
    byline: 'ICTS Mark III · Automated Grade-Sep Light Metro',
    mode: 'lrt',
    subtype: 'icts',
    gradeSeparatedOnly: true,
    doorSides: 'both',
    slots: 2.2,
    cap: 440,
    cost: 9.2,
    opCostPer100Km: 440,
    maxSpeed: 90,
    accel: 1.4,
    doorTime: 2.8,
    paxTime: 0.78,
    minCurveRadiusM: 22,
    comfortCurveRadiusM: 140,
  },
  gloucester_g: {
    id: 'gloucester_g',
    name: 'Gloucester G-Series',
    shortName: 'Gloucester G',
    byline: 'Heritage 4-Car · 228ft Heavy Metro',
    mode: 'subway',
    doorSides: 'both',
    slots: 0.8,
    cap: 640,
    cost: 9.5,
    opCostPer100Km: 680,
    maxSpeed: 76,
    accel: 1.15,
    doorTime: 4.0,
    paxTime: 0.75,
    minCurveRadiusM: 75,
    comfortCurveRadiusM: 250,
  },
  tr_4car: {
    id: 'tr_4car',
    name: 'Bombardier Toronto Rocket (4-Car)',
    shortName: 'TR 4-Car',
    byline: '300ft Sheppard-Style Consist',
    mode: 'subway',
    doorSides: 'both',
    slots: 1.0,
    cap: 740,
    cost: 13.2,
    opCostPer100Km: 790,
    maxSpeed: 88,
    accel: 1.35,
    doorTime: 3.8,
    paxTime: 0.6,
    minCurveRadiusM: 75,
    comfortCurveRadiusM: 270,
  },
  tr_6car: {
    id: 'tr_6car',
    name: 'Bombardier Toronto Rocket (6-Car)',
    shortName: 'TR 6-Car',
    byline: '450ft Open-Gangway Heavy Metro',
    mode: 'subway',
    doorSides: 'both',
    slots: 1.5,
    cap: 1100,
    cost: 18.5,
    opCostPer100Km: 1020,
    maxSpeed: 88,
    accel: 1.32,
    doorTime: 3.8,
    paxTime: 0.52,
    minCurveRadiusM: 75,
    comfortCurveRadiusM: 270,
  },
};

export type DepotCategory = 'bus' | 'streetcar' | 'lrt' | 'subway';
export type DepotSize = 'sml' | 'med' | 'lrg';

export interface DepotSpec {
  id: string;
  name: string;
  category: DepotCategory;
  size: DepotSize;
  sizeLabel: string;
  cap: number;
  cost: number; // $M
  maintDaily: number; // $M/day
  w: number;
  h: number;
}

export const DEPOT_SPECS: Record<string, DepotSpec> = {
  bus_sm: { id: 'bus_sm', name: 'Small Bus Division', category: 'bus', size: 'sml', sizeLabel: 'Sml', cap: 80, cost: 8.5, maintDaily: 0.016, w: 2, h: 2 },
  bus_md: { id: 'bus_md', name: 'Medium Bus Division', category: 'bus', size: 'med', sizeLabel: 'Med', cap: 150, cost: 13.0, maintDaily: 0.025, w: 3, h: 2 },
  bus_lg: { id: 'bus_lg', name: 'Large Bus Division', category: 'bus', size: 'lrg', sizeLabel: 'Lrg', cap: 250, cost: 19.0, maintDaily: 0.036, w: 4, h: 3 },

  sc_sm: { id: 'sc_sm', name: 'Small Streetcar Carhouse', category: 'streetcar', size: 'sml', sizeLabel: 'Sml', cap: 30, cost: 15.0, maintDaily: 0.026, w: 2, h: 2 },
  sc_md: { id: 'sc_md', name: 'Medium Streetcar Carhouse', category: 'streetcar', size: 'med', sizeLabel: 'Med', cap: 65, cost: 25.0, maintDaily: 0.042, w: 3, h: 2 },
  sc_lg: { id: 'sc_lg', name: 'Large Streetcar Carhouse', category: 'streetcar', size: 'lrg', sizeLabel: 'Lrg', cap: 100, cost: 39.0, maintDaily: 0.062, w: 4, h: 3 },

  lrt_sm: { id: 'lrt_sm', name: 'Small Light Rail Yard', category: 'lrt', size: 'sml', sizeLabel: 'Sml', cap: 25, cost: 18.0, maintDaily: 0.030, w: 2, h: 2 },
  lrt_md: { id: 'lrt_md', name: 'Medium Light Rail Yard', category: 'lrt', size: 'med', sizeLabel: 'Med', cap: 50, cost: 31.0, maintDaily: 0.048, w: 3, h: 2 },
  lrt_lg: { id: 'lrt_lg', name: 'Large Light Rail Yard', category: 'lrt', size: 'lrg', sizeLabel: 'Lrg', cap: 80, cost: 48.0, maintDaily: 0.072, w: 4, h: 3 },

  sub_sm: { id: 'sub_sm', name: 'Small Subway Yard', category: 'subway', size: 'sml', sizeLabel: 'Sml', cap: 20, cost: 32.0, maintDaily: 0.052, w: 2, h: 2 },
  sub_md: { id: 'sub_md', name: 'Medium Subway Yard', category: 'subway', size: 'med', sizeLabel: 'Med', cap: 45, cost: 54.0, maintDaily: 0.082, w: 3, h: 2 },
  sub_lg: { id: 'sub_lg', name: 'Large Subway Yard', category: 'subway', size: 'lrg', sizeLabel: 'Lrg', cap: 60, cost: 82.0, maintDaily: 0.120, w: 4, h: 3 },
};

export const DEPOT_MATRIX_ROWS: { category: DepotCategory; title: string; subtitle: string; ids: [string, string, string] }[] = [
  { category: 'bus', title: 'Bus', subtitle: 'Division', ids: ['bus_sm', 'bus_md', 'bus_lg'] },
  { category: 'streetcar', title: 'Streetcar', subtitle: 'Carhouse', ids: ['sc_sm', 'sc_md', 'sc_lg'] },
  { category: 'lrt', title: 'Light Rail', subtitle: 'Yard', ids: ['lrt_sm', 'lrt_md', 'lrt_lg'] },
  { category: 'subway', title: 'Subway', subtitle: 'Yard', ids: ['sub_sm', 'sub_md', 'sub_lg'] },
];

export interface InfraSpec {
  id: string;
  name: string;
  mode?: TransitMode;
  tier?: number;
  costPerTile?: number;
  cost?: number;
  speed?: number;
  kind?: 'portal' | 'ramp' | 'island';
  fromTier?: number;
  toTier?: number;
  length?: number;
}

export const INFRA_SPECS: Record<string, InfraSpec> = {
  track_sc_mixed: { id: 'track_sc_mixed', name: 'Mixed-Traffic Streetcar Track', mode: 'streetcar', tier: 0, costPerTile: 0.15, speed: 55 },
  track_sc_row: { id: 'track_sc_row', name: 'At-Grade Dedicated ROW Track', mode: 'streetcar', tier: 0, costPerTile: 0.35, speed: 65 },
  track_lrt_grade_row: { id: 'track_lrt_grade_row', name: 'Closed-ROW Surface LRT / ICTS (0)', mode: 'lrt', tier: 0, costPerTile: 0.75, speed: 78 },
  track_lrt_elev: { id: 'track_lrt_elev', name: 'Elevated LRT Guideway (+1)', mode: 'lrt', tier: 1, costPerTile: 1.6, speed: 78 },
  track_lrt_sub: { id: 'track_lrt_sub', name: 'Underground LRT Tunnel (-1)', mode: 'lrt', tier: -1, costPerTile: 3.2, speed: 80 },
  track_lrt_sub2: { id: 'track_lrt_sub2', name: 'Medium LRT Tunnel (-2)', mode: 'lrt', tier: -2, costPerTile: 4.4, speed: 82 },
  track_sub_grade: { id: 'track_sub_grade', name: 'Closed-ROW At-Grade Metro (0)', mode: 'subway', tier: 0, costPerTile: 1.4, speed: 85 },
  track_sub_elev: { id: 'track_sub_elev', name: 'Elevated Metro Viaduct (+1)', mode: 'subway', tier: 1, costPerTile: 2.6, speed: 85 },
  track_sub_1: { id: 'track_sub_1', name: 'Shallow Subway Tunnel (-1)', mode: 'subway', tier: -1, costPerTile: 4.6, speed: 88 },
  track_sub_2: { id: 'track_sub_2', name: 'Medium Subway Tunnel (-2)', mode: 'subway', tier: -2, costPerTile: 6.0, speed: 88 },
  track_sub_3: { id: 'track_sub_3', name: 'Deep-Bore Subway Tunnel (-3)', mode: 'subway', tier: -3, costPerTile: 7.6, speed: 88 },
  portal_0_m1: { id: 'portal_0_m1', name: 'Tunnel Portal (0 ↔ -1)', kind: 'portal', fromTier: 0, toTier: -1, length: 2, cost: 4.5 },
  portal_m1_m2: { id: 'portal_m1_m2', name: 'Subsurface Ramp (-1 ↔ -2)', kind: 'portal', fromTier: -1, toTier: -2, length: 2, cost: 5.5 },
  portal_m2_m3: { id: 'portal_m2_m3', name: 'Deep-Bore Ramp (-2 ↔ -3)', kind: 'portal', fromTier: -2, toTier: -3, length: 2, cost: 6.5 },
  ramp_0_p1: { id: 'ramp_0_p1', name: 'Elevated Viaduct Ramp (0 ↔ +1)', kind: 'ramp', fromTier: 0, toTier: 1, length: 2, cost: 3.8 },
  streetcar_island: { id: 'streetcar_island', name: 'ROW Stop / Safety Island', kind: 'island', cost: 0.35 },
  station_hub: { id: 'station_hub', name: 'Station Entrance Shell', cost: 2.0 },
  bus_terminal: { id: 'bus_terminal', name: 'Surface Bus Terminal', costPerTile: 1.35 },
  streetcar_terminal: { id: 'streetcar_terminal', name: 'Surface Streetcar Terminal', costPerTile: 1.85 },
  kiss_ride: { id: 'kiss_ride', name: 'Kiss-and-Ride Drop-Off Square', cost: 0.75 },
  loop_turn: { id: 'loop_turn', name: 'Turnaround Loop / Terminal', cost: 0.85 },
  park_ride: { id: 'park_ride', name: 'Suburban Park-and-Ride Lot', cost: 1.9 },
  public_washroom: { id: 'public_washroom', name: 'Public Washroom (WC)', cost: 0.45 },
  retail_bay: { id: 'retail_bay', name: 'Leasable Commercial Retail Bay', cost: 1.25 },
  bike_racks: { id: 'bike_racks', name: 'Entrance Bike Racks (+1t)', cost: 0.08 },
  bike_hub: { id: 'bike_hub', name: '1×1 Bike Locker Hub (+2t)', cost: 0.45 },
  upgrade_crossover: { id: 'upgrade_crossover', name: 'Crossover Switch (✕)', cost: 0.95 },
  upgrade_tail_track: { id: 'upgrade_tail_track', name: 'Tail / Pocket Track Stub (Auto-✕)', cost: 1.65 },
  upgrade_3track: { id: 'upgrade_3track', name: '3-Track Peak Express Upgrade', costPerTile: 1.8 },
  upgrade_4track: { id: 'upgrade_4track', name: '4-Track Full Express Upgrade', costPerTile: 3.4 },
  demolish: { id: 'demolish', name: 'Demolish', cost: 0 },
};

export const DIRS_4 = [
  { key: 'E', dx: 1, dy: 0, label: 'East →' },
  { key: 'S', dx: 0, dy: 1, label: 'South ↓' },
  { key: 'W', dx: -1, dy: 0, label: 'West ←' },
  { key: 'N', dx: 0, dy: -1, label: 'North ↑' },
] as const;

export const RETAIL_PAX_THRESHOLDS = [
  2000, 3000, 5000, 8000, 12000, 17500, 24000, 30000, 35000,
] as const;

export function getRetailThreshold(activeCount: number): number {
  const idx = Math.max(0, Math.min(RETAIL_PAX_THRESHOLDS.length - 1, Math.floor(activeCount)));
  return RETAIL_PAX_THRESHOLDS[idx];
}

export const RETAIL_OPEN_STREAK_DAYS = 30;
export const RETAIL_CLOSE_STREAK_DAYS = 7;
export const RETAIL_DAILY_RENT_M = 0.00045; // ~$450/day modest non-fare lease income per active bay
export const WASHROOM_DAILY_CLEANING_M = 0.00045; // ~$450/day baseline upkeep per public washroom


export const WALK_CATCHMENT_TILES = {
  dayLocalBus: 4, // ~340 m
  dayExpressBus: 5, // ~425 m
  daySurfaceRail: 5, // ~425 m (streetcar & surface LRT stops/stations)
  overnight: 7, // ~595 m (sparser overnight network)
  gradeSeparatedLrt: 7, // ~595 m (elevated/underground LRT)
  subway: 9, // ~765 m (heavy-rail metro)
  regionalRail: 9, // ~765 m (regional rail)
  terminal: 5, // ~425 m standalone terminal
  stationLinkedTerminal: 6, // ~510 m station-linked terminal
  kissAndRide: 4, // ~340 m drop-off feeder
  parkAndRide: 10, // ~850 m park-and-ride feeder shed
} as const;

export const STATION_TIER_COSTS: Record<
  PlatformTier,
  {
    label: string;
    firstPlatformCost: number;
    secondPlatformCost: number;
    shaftCost: number;
    upgradeShaftCost: number; // 60% of second-platform cost
  }
> = {
  [1]: {
    label: 'Elevated (+1)',
    firstPlatformCost: 1.8,
    secondPlatformCost: 1.5,
    shaftCost: 0,
    upgradeShaftCost: 0,
  },
  [0]: {
    label: 'Surface (0)',
    firstPlatformCost: 1.1,
    secondPlatformCost: 0.9,
    shaftCost: 0,
    upgradeShaftCost: 0,
  },
  [-1]: {
    label: 'Shallow (-1)',
    firstPlatformCost: 6.5,
    secondPlatformCost: 5.5,
    shaftCost: 2.5,
    upgradeShaftCost: +(5.5 * 0.6).toFixed(2), // $3.30M
  },
  [-2]: {
    label: 'Medium (-2)',
    firstPlatformCost: 9.0,
    secondPlatformCost: 7.5,
    shaftCost: 3.4,
    upgradeShaftCost: +(7.5 * 0.6).toFixed(2), // $4.50M
  },
  [-3]: {
    label: 'Deep (-3)',
    firstPlatformCost: 12.0,
    secondPlatformCost: 9.5,
    shaftCost: 0,
    upgradeShaftCost: 0,
  },
};
