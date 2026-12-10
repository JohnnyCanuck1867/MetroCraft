export const GRID_W = 256;
export const GRID_H = 192;
export const TOTAL_TILES = GRID_W * GRID_H; // 49,152 tiles
export const TILE_SIZE = 28;
export const KM_PER_TILE = 0.085; // ~85m per tile => 21.76 km x 16.32 km metro region

export type GameMode = 'budget' | 'sandbox';
export type TransitMode = 'bus' | 'streetcar' | 'lrt' | 'subway';
export type ElevationKey = 'all' | '1' | '0' | '-1' | '-2' | '-3';
export type OverlayMode = 'none' | 'demand' | 'congestion' | 'tod';
export type DrawerKey = 'routes' | 'infra' | 'depots' | 'sysmap' | null;
export type SysMapFilter = 'all' | 'day' | 'express' | 'night' | 'streetcar' | 'rapid';
export type LedgerRange = '1m' | '3m' | '6m' | '1y' | '3y' | 'all';
export type RouteServiceType = 'Local' | 'Express' | 'Night';

export interface DefaultRouteColors {
  busLocal: string;
  busExpress: string;
  busNight: string;
  streetcar: string;
  streetcarNight: string;
  lrt: string;
  subway: string;
  subwayExpress: string;
  regionalRail: string;
}

export interface AgencySettings {
  defaultRouteColors: DefaultRouteColors;
  showRouteShields: boolean;
  units: 'metric' | 'imperial';
  clockFormat: '24h' | '12h';
  autoGenerateStops: boolean;
  autoCloseDrawerOnTool: boolean;
  showStreetLabels?: boolean;
}

export const DEFAULT_ROUTE_COLORS: DefaultRouteColors = {
  busLocal: '#dc2626',
  busExpress: '#16a34a',
  busNight: '#2563eb',
  streetcar: '#d97706',
  streetcarNight: '#0284c7',
  lrt: '#ea580c',
  subway: '#e11d48',
  subwayExpress: '#db2777',
  regionalRail: '#a855f7',
};

export const DEFAULT_AGENCY_SETTINGS: AgencySettings = {
  defaultRouteColors: { ...DEFAULT_ROUTE_COLORS },
  showRouteShields: true,
  units: 'metric',
  clockFormat: '24h',
  autoGenerateStops: true,
  autoCloseDrawerOnTool: true,
  showStreetLabels: true,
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
// 5 = Canadian Highway / Expressway (3-tile, 100 km/h)
// 6 = 2x2 Highway Interchange Ramp Block (65 km/h)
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
}

export const ROAD_TIERS: Record<number, RoadTierSpec> = {
  0: { id: 0, name: 'Land Parcel', speed: 0, widthTiles: 0 },
  1: { id: 1, name: 'Local Street (1-Tile)', speed: 30, widthTiles: 1, noArtic: true, noStreetcar: true },
  2: { id: 2, name: 'Collector Road (1-Tile)', speed: 40, widthTiles: 1 },
  3: { id: 3, name: '4-Lane Arterial (2-Tile)', speed: 50, widthTiles: 2 },
  4: { id: 4, name: '6-Lane Major Arterial (2-Tile)', speed: 60, widthTiles: 2, safetyIslands: true },
  5: { id: 5, name: 'Canadian Highway (3-Tile)', speed: 100, widthTiles: 3, highway: true },
  6: { id: 6, name: 'Highway Interchange Ramp (2×2)', speed: 65, widthTiles: 2, ramp: true },
};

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
  bus_sm: { id: 'bus_sm', name: 'Small Bus Division', category: 'bus', size: 'sml', sizeLabel: 'Sml', cap: 60, cost: 8.5, maintDaily: 0.016, w: 2, h: 2 },
  bus_md: { id: 'bus_md', name: 'Medium Bus Division', category: 'bus', size: 'med', sizeLabel: 'Med', cap: 90, cost: 13.0, maintDaily: 0.025, w: 3, h: 2 },
  bus_lg: { id: 'bus_lg', name: 'Large Bus Division', category: 'bus', size: 'lrg', sizeLabel: 'Lrg', cap: 125, cost: 19.0, maintDaily: 0.036, w: 4, h: 3 },

  sc_sm: { id: 'sc_sm', name: 'Small Streetcar Carhouse', category: 'streetcar', size: 'sml', sizeLabel: 'Sml', cap: 20, cost: 15.0, maintDaily: 0.026, w: 2, h: 2 },
  sc_md: { id: 'sc_md', name: 'Medium Streetcar Carhouse', category: 'streetcar', size: 'med', sizeLabel: 'Med', cap: 40, cost: 25.0, maintDaily: 0.042, w: 3, h: 2 },
  sc_lg: { id: 'sc_lg', name: 'Large Streetcar Carhouse', category: 'streetcar', size: 'lrg', sizeLabel: 'Lrg', cap: 70, cost: 39.0, maintDaily: 0.062, w: 4, h: 3 },

  lrt_sm: { id: 'lrt_sm', name: 'Small Light Rail Yard', category: 'lrt', size: 'sml', sizeLabel: 'Sml', cap: 18, cost: 18.0, maintDaily: 0.030, w: 2, h: 2 },
  lrt_md: { id: 'lrt_md', name: 'Medium Light Rail Yard', category: 'lrt', size: 'med', sizeLabel: 'Med', cap: 36, cost: 31.0, maintDaily: 0.048, w: 3, h: 2 },
  lrt_lg: { id: 'lrt_lg', name: 'Large Light Rail Yard', category: 'lrt', size: 'lrg', sizeLabel: 'Lrg', cap: 64, cost: 48.0, maintDaily: 0.072, w: 4, h: 3 },

  sub_sm: { id: 'sub_sm', name: 'Small Subway Yard', category: 'subway', size: 'sml', sizeLabel: 'Sml', cap: 12, cost: 32.0, maintDaily: 0.052, w: 2, h: 2 },
  sub_md: { id: 'sub_md', name: 'Medium Subway Yard', category: 'subway', size: 'med', sizeLabel: 'Med', cap: 24, cost: 54.0, maintDaily: 0.082, w: 3, h: 2 },
  sub_lg: { id: 'sub_lg', name: 'Large Subway Yard', category: 'subway', size: 'lrg', sizeLabel: 'Lrg', cap: 40, cost: 82.0, maintDaily: 0.120, w: 4, h: 3 },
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

export interface TileCoord {
  x: number;
  y: number;
  tier?: number;
}

export type CardinalEdge = 'N' | 'S' | 'E' | 'W';

export interface TerminalThreshold {
  x: number;
  y: number;
  edgeDir: CardinalEdge;
}

export type ProjectConstructionState = 'draft' | 'under_construction' | 'complete';

export function isInfraOperational(
  item: { isBlueprint?: boolean; constructionState?: ProjectConstructionState } | null | undefined
): boolean {
  if (!item) return false;
  if (item.isBlueprint) return false;
  return !item.constructionState || item.constructionState === 'complete';
}

export interface ProjectPhase {
  id: string;
  name: string;
  remainingHours: number;
  totalHours: number;
  status: 'queued' | 'building' | 'complete';
}

export interface CapitalProject {
  id: string;
  name: string;
  mode: TransitMode;
  status: 'drafting' | 'active' | 'complete';
  estimatedCost: number;
  phases: ProjectPhase[];
  createdDay: number;
}

export const RETAIL_PAX_THRESHOLDS = [
  2000, 3000, 5000, 8000, 12000, 17500, 24000, 30000, 35000,
] as const;

export const RETAIL_OPEN_STREAK_DAYS = 30;
export const RETAIL_CLOSE_STREAK_DAYS = 7;
export const RETAIL_DAILY_RENT_M = 0.00045; // ~$450/day modest non-fare lease income per active bay
export const WASHROOM_DAILY_CLEANING_M = 0.00045; // ~$450/day baseline upkeep per public washroom

export const DEFAULT_STOP_SPACING = {
  localMinM: 400,
  localMaxM: 765,
  expressMinM: 700,
  expressMaxM: 1600,
} as const;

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

export interface RetailSpace {
  id: string;
  tier: number; // 0, -1, -2, -3
  slotKey: string;
  x: number;
  y: number;
  status: 'vacant' | 'active';
  aboveStreakDays: number;
  belowStreakDays: number;
  openedDay?: number;
  isSameLevelTransfer?: boolean;
  isBlueprint?: boolean;
  projectId?: string;
  phaseIdx?: number;
  constructionState?: ProjectConstructionState;
}

export interface StationWashroom {
  id: string;
  tier: number;
  x: number;
  y: number;
  isBlueprint?: boolean;
  projectId?: string;
  phaseIdx?: number;
  constructionState?: ProjectConstructionState;
}

export interface BusTerminal {
  id: string;
  name: string;
  mode?: 'bus' | 'streetcar';
  tiles: TileCoord[];
  stationTiles: TileCoord[];
  kissAndRideTiles?: TileCoord[];
  entrance?: TerminalThreshold;
  exit?: TerminalThreshold;
  speedLimitKmh?: number;
  hasWashroom?: boolean;
  washroomTile?: TileCoord;
  retailSpace?: RetailSpace | null;
  dailyPaxToday?: number;
  lastDailyPax?: number;
  incomplete?: boolean;
  isBlueprint?: boolean;
  projectId?: string;
  phaseIdx?: number;
  constructionState?: ProjectConstructionState;
}

export interface KissAndRide {
  x: number;
  y: number;
  isBlueprint?: boolean;
  projectId?: string;
  phaseIdx?: number;
  constructionState?: ProjectConstructionState;
}

export interface POI {
  x: number;
  y: number;
  rect?: { x: number; y: number; w: number; h: number };
  type: string;
  name: string;
  icon: string;
  weight: number;
  shiftPattern: string;
  hiddenIcon?: boolean;
}

export interface TrackSubLeg {
  id: string;
  kind: 'tangent' | 'arc';
  p0: { x: number; y: number }; // continuous tile-space coordinates (tile center = x + 0.5, y + 0.5)
  p1: { x: number; y: number };
  cx?: number;
  cy?: number;
  radiusTiles?: number;
  radiusM?: number; // exact real-world radius in meters (null/undefined for straight tangent)
  startAngle?: number;
  endAngle?: number;
  ccw?: boolean;
  lengthM: number;
  civilMaxSpeed: number; // km/h civil curve/grade speed limit
  tiles: TileCoord[];
  isViaductBridge?: boolean;
}

export type RegionalCrossingType = 'at_grade' | 'road_overpass' | 'rail_overpass';
export type RrGuidewayCrossingMode = 'overpass' | 'underpass';

export interface CorridorCostBreakdown {
  trackBoring: number;
  demolition: number;
  structures: number;
  total: number;
  demolishedTiles: TileCoord[];
  bridgeTiles: TileCoord[];
  rrUnderpassTiles?: TileCoord[];
}

export interface TrackCorridor {
  id: string;
  specId: string;
  mode: TransitMode;
  tier: number;
  trackCount: 2 | 3 | 4;
  builtDay: number;
  waypoints: { x: number; y: number }[];
  subLegs: TrackSubLeg[];
  tiles: TileCoord[];
  totalLengthM: number;
  minRadiusM: number | null; // tightest curve radius in m, null if straight
  civilMaxSpeed: number;
  costBreakdown: CorridorCostBreakdown;
  hasStationStartBell?: boolean;
  hasStationEndBell?: boolean;
  rrCrossingMode?: RrGuidewayCrossingMode;
  rrCrossingTiles?: TileCoord[];
  isBlueprint?: boolean;
  projectId?: string;
  phaseIdx?: number;
  constructionState?: ProjectConstructionState;
}

export interface ArchivedInfraProject {
  id: string;
  name: string;
  mode: TransitMode;
  completedDay: number;
  description: string;
  costBreakdown: {
    trackBoring: number;
    demolition: number;
    structures: number;
    stationsAndTerminals: number;
    total: number;
  };
  miniPathPoints: { x: number; y: number }[];
  stationCount?: number;
  trackCount?: number;
  minRadiusM?: number | null;
  lengthKm?: number;
}

export interface TrackSegment {
  x: number;
  y: number;
  mode: TransitMode;
  tier: number;
  speed: number;
  id: string;
  trackCount?: 2 | 3 | 4;
  corridorId?: string;
  subLegId?: string;
  curveRadiusM?: number;
  curveSpeedLimit?: number;
  builtDay?: number;
  isViaductBridge?: boolean;
  isRrUnderpass?: boolean;
  hasCrossover?: boolean;
  isTailTrack?: boolean;
  isBlueprint?: boolean;
  crossoverBlueprint?: boolean;
  tailBlueprint?: boolean;
  upgradedTrackCountBlueprint?: 3 | 4;
  upgradeBlueprintCost?: number;
  projectId?: string;
  phaseIdx?: number;
  constructionState?: ProjectConstructionState;
  upgradeProjectId?: string;
  upgradePhaseIdx?: number;
  upgradeConstructionState?: ProjectConstructionState;
}

export interface PortalStructure {
  x: number;
  y: number;
  x2: number;
  y2: number;
  dir: string;
  fromTier: number;
  toTier: number;
  kind: 'portal' | 'ramp';
  isBlueprint?: boolean;
  projectId?: string;
  phaseIdx?: number;
  constructionState?: ProjectConstructionState;
}

export interface AirportComplex {
  name: string;
  runwayRect: { x: number; y: number; w: number; h: number };
  terminalRect: { x: number; y: number; w: number; h: number };
  tiles: TileCoord[];
}

export interface UniversityComplex {
  name: string;
  bounds: { x: number; y: number; w: number; h: number };
  quadRect: { x: number; y: number; w: number; h: number };
  rects: {
    x: number;
    y: number;
    w: number;
    h: number;
    role: 'quad' | 'academic' | 'library' | 'athletics';
  }[];
  tiles: TileCoord[];
}

export interface SchoolComplex {
  id: string;
  name: string;
  kind: 'high_school' | 'grade_school';
  rect: { x: number; y: number; w: number; h: number };
}

export interface PortComplex {
  name: string;
  placement: 'lakefront' | 'riverfront';
  anchor: TileCoord;
  anchors: TileCoord[];
  tiles: TileCoord[];
  arterialTiles: TileCoord[];
  berthEdgeDir: 'S' | 'E' | 'W';
}

export type UndergroundTier = -1 | -2 | -3;

export const STATION_TIER_COSTS: Record<
  UndergroundTier,
  {
    label: string;
    firstPlatformCost: number;
    secondPlatformCost: number;
    shaftCost: number;
    upgradeShaftCost: number; // 60% of second-platform cost
  }
> = {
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

export type RailSystemType = 'light_rail' | 'subway';
export type PlatformLayoutType = 'island' | 'side';

export interface SurfaceElevPlatform {
  id: string;
  tier: 0 | 1;
  railSystem: RailSystemType;
  layout?: PlatformLayoutType;
  isBlueprint?: boolean;
  projectId?: string;
  phaseIdx?: number;
  constructionState?: ProjectConstructionState;
}

export interface StationPlatform {
  id: string;
  tier: UndergroundTier;
  railSystem?: RailSystemType;
  anchorX: number;
  anchorY: number;
  orientation: 'H' | 'V';
  slide: -1 | 0 | 1;
  tiles: TileCoord[];
  isBlueprint?: boolean;
  projectId?: string;
  phaseIdx?: number;
  constructionState?: ProjectConstructionState;
}

export interface Station {
  id: string;
  x: number;
  y: number;
  name: string;
  mode?: TransitMode; // legacy compatibility
  tiers: number[];
  shaftTiers?: (-1 | -2)[];
  platforms?: StationPlatform[];
  aboveGroundPlatforms?: SurfaceElevPlatform[];
  retailSpaces?: RetailSpace[];
  washrooms?: StationWashroom[];
  buskerUnlocked?: boolean;
  buskerEligibleDays?: number;
  buskerEnabled?: boolean;
  hasBikeRacks?: boolean;
  bikeHubTile?: TileCoord | null;
  dailyPaxToday?: number;
  lastDailyPax?: number;
  isUnion?: boolean;
  isBlueprint?: boolean;
  projectId?: string;
  phaseIdx?: number;
  constructionState?: ProjectConstructionState;
}

export interface OwnedVehicle {
  id: string;
  specId: string;
  status: 'ready' | 'in_service' | 'servicing';
  servicingHoursLeft: number;
  assignedRouteId: string | null;
}

export interface Depot {
  id: string;
  specId: string;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  vehicles: OwnedVehicle[];
  isBlueprint?: boolean;
}

export interface RouteStop {
  id: string;
  x: number;
  y: number;
  tier?: number;
  name: string;
  manual?: boolean;
  dirX?: number;
  dirY?: number;
  pathIdx?: number;
}

export type DayType = 'weekday' | 'saturday' | 'sunday';

export interface DayScheduleBlock {
  peakHeadway: number;
  offPeakHeadway: number;
  runsPeak: boolean;
  runsOffPeak: boolean;
  nightStartHour?: number;
  nightEndHour?: number;
}

export interface RouteScheduleByDay {
  weekday: DayScheduleBlock;
  saturday: DayScheduleBlock;
  sunday: DayScheduleBlock;
}

export type PassPolicy = 'none' | 'weekly' | 'monthly' | 'both';
export type FareCapMode = 'none' | 'weekly_rides' | 'weekly_spend' | 'monthly_spend';

export interface PaymentMethodsPolicy {
  cash: boolean;
  smartcard: boolean;
  tapCard: boolean;
}

export interface RouteFleetAllocation {
  depotId: string;
  specId: string;
  peak: number;
  offPeak: number;
  night: number;
}

export interface TransitRoute {
  id: string;
  num: string;
  branchLetter: string;
  parentId: string | null;
  name: string;
  mode: TransitMode;
  serviceType: RouteServiceType;
  color: string;
  divisionId: string | null;
  vehSpecId: string;
  fleetAllocations?: RouteFleetAllocation[];
  peakHeadway: number;
  offPeakHeadway: number;
  nightHeadway?: number;
  schedule?: RouteScheduleByDay;
  blueNight?: boolean;
  atc: boolean;
  path: TileCoord[];
  stops: RouteStop[];
  minStopSpacingM?: number;
  maxStopSpacingM?: number;
  isBlueprint?: boolean;
  lastHourlyRiders?: number;
  lastLoadFactor?: number;
  lastHourlyRev?: number;
  lastHourlyCost?: number;
  dailyPaxToday?: number;
  dailyRevToday?: number;
  lastDailyPax?: number;
  lastDailyRev?: number;
  hourlyPaxToday?: number[];
  hourlyPaxYesterday?: number[];
}

export interface ActiveVehicle {
  routeId: string;
  specId?: string;
  color: string;
  mode: TransitMode;
  label: string;
  progress: number;
  dir: 1 | -1;
  dwellTimer: number;
  loadPct: number;
}

export interface LedgerEntry {
  day: number;
  category: 'infra' | 'vehicles' | 'maintenance' | 'staffing' | 'fares' | 'bonus';
  label: string;
  amount: number;
}

export interface RegionalLine {
  id: string;
  name: string;
  topology: 'edge-to-edge' | 'union-stub' | 'spur' | 'radial-branch';
  path: TileCoord[];
  stations: { x: number; y: number; name: string; isUnion?: boolean }[];
}

export interface FerryRoute {
  id: string;
  name: string;
  isSightseeingLoop: boolean;
  terminals: { x: number; y: number; name: string }[];
  waterPath: TileCoord[];
}

export interface GameState {
  version: string;
  gridW: number;
  gridH: number;
  cityName: string;
  agencyName: string;
  unionHubName: string;
  gameMode: GameMode;
  seed: number;
  treasury: number;
  day: number;
  hour: number;
  lastPopUpdateYear: number;
  cityPopulation: number;
  baseFare: number;
  transferPolicy: 'timed2h' | 'per_board';
  regionalCoFare: boolean;
  paymentMethods: PaymentMethodsPolicy;
  passPolicy: PassPolicy;
  weeklyPassPrice: number;
  monthlyPassPrice: number;
  fareCapMode: FareCapMode;
  fareCapValue: number;
  serviceDayStartHour: number;
  serviceDayEndHour: number;
  amPeakStartHour: number;
  amPeakEndHour: number;
  pmPeakStartHour: number;
  pmPeakEndHour: number;
  maintenanceSpendPct: number;
  layoverMinutes: number;
  systemCrowdingIndex: number;
  minStopSpacingM: number;
  maxStopSpacingM: number;
  expressMinStopSpacingM: number;
  expressMaxStopSpacingM: number;
  defaultPeakHeadway: number;
  defaultOffPeakHeadway: number;
  defaultNightHeadway: number;
  busTerminalSpeedLimit: number;
  washroomFee: number; // 0 = Free, 0.5, 1.0
  buskerPermitFee?: 0 | 75 | 250; // Monthly permit fee ($ CAD) for Licensed Busking Zones
  reputation: number;
  dailyRidership: number;
  dailyBoardingsToday: number;
  dailyRevToday?: number;
  lastDailyRev?: number;
  hourlyBoardingsToday?: number[];
  hourlyBoardingsYesterday?: number[];
  hourlyRevToday?: number[];
  hourlyRevYesterday?: number[];
  ridershipHistory: number[];
  totalPotentialTrips: number;
  settings: AgencySettings;
  hStreetNames: string[];
  vStreetNames: string[];
  highwayNames: Record<string, string>; // key e.g. "H:36" or "V:44"
  zoneArr: number[];
  densityArr: number[];
  roadTierArr: number[];
  roadGradeArr: number[]; // 0 = normal, 1 = H surface overpass, 2 = V surface overpass
  roadAxisArr: string[]; // 'H' | 'V' | 'X' | 'RAMP'
  regionalRowArr: number[]; // 0 = none, 1 = dedicated ballasted regional rail ROW, 2 = rail/road crossing
  regionalCrossings?: Record<string, RegionalCrossingType>;
  elevArr: number[];
  demandArr: number[];
  congArr: number[];
  accArr: number[];
  todArr: number[];
  bridges: { x: number; y: number; axis: string; tier: number }[];
  safetyIslands: {
    x: number;
    y: number;
    tier?: number;
    islandType?: 'side_pills' | 'centre_island';
    isBlueprint?: boolean;
    projectId?: string;
    phaseIdx?: number;
    constructionState?: ProjectConstructionState;
  }[];
  loops: {
    x: number;
    y: number;
    tier?: number;
    shape?: '1x1' | '1x2';
    orientation?: 'H' | 'V';
    tiles?: TileCoord[];
    isBlueprint?: boolean;
    projectId?: string;
    phaseIdx?: number;
    constructionState?: ProjectConstructionState;
  }[];
  parkRides: {
    x: number;
    y: number;
    isBlueprint?: boolean;
    projectId?: string;
    phaseIdx?: number;
    constructionState?: ProjectConstructionState;
  }[];
  kissRides: KissAndRide[];
  busTerminals: BusTerminal[];
  projects: CapitalProject[];
  activeDraftProjectId: string | null;
  pois: POI[];
  majorParks?: { name: string; rect: { x: number; y: number; w: number; h: number } }[];
  airportComplex?: AirportComplex;
  universityComplex?: UniversityComplex;
  portComplex?: PortComplex;
  schools?: SchoolComplex[];
  regionalLines: RegionalLine[];
  regionalPath: TileCoord[];
  regionalStations: { x: number; y: number; name: string; isUnion?: boolean }[];
  regionalFreqPerHr: number;
  ferryRoute: FerryRoute;
  ferryTerminals: { x: number; y: number; name: string }[];
  ferryWaterPath: TileCoord[];
  tracks: TrackSegment[];
  trackCorridors: TrackCorridor[];
  archivedProjects: ArchivedInfraProject[];
  portals: PortalStructure[];
  stations: Station[];
  depots: Depot[];
  routes: TransitRoute[];
  activeVehicles: ActiveVehicle[];
  ledgerEntries: LedgerEntry[];
  nextRouteNum: number;
}

export type ActiveTool =
  | {
      kind: 'build_track';
      specId: string;
      waypoints?: { x: number; y: number }[];
      rrCrossingMode?: RrGuidewayCrossingMode;
      stretchMode?: boolean;
      stretchStart?: TileCoord | null;
      undoStack?: {
        tiles: { x: number; y: number; tier: number; mode: TransitMode }[];
        costPaid: number;
      }[];
    }
  | { kind: 'build_portal'; specId: string }
  | { kind: 'build_ramp'; specId: string }
  | { kind: 'build_island'; islandType?: 'side_pills' | 'centre_island'; tier?: 0 | 1 }
  | { kind: 'build_station_shell' }
  | {
      kind: 'build_station';
      tier: number;
      railSystem?: 'lrt_sc' | 'subway';
      platformLayout?: PlatformLayoutType;
    }
  | { kind: 'build_underground_station'; railSystem?: 'lrt_sc' | 'subway' }
  | { kind: 'build_bike_hub'; stationId: string }
  | {
      kind: 'suggest_row_stops';
      tier: 0 | 1;
      mode: 'streetcar' | 'lrt';
      spacingMinM: number;
      spacingMaxM: number;
      candidates: {
        id: string;
        x: number;
        y: number;
        tier: 0 | 1;
        layout: PlatformLayoutType;
        score: number;
        reason: string;
      }[];
      selectedCandidateId?: string | null;
    }
  | {
      kind: 'edit_station_box';
      stationId: string | null;
      railSystem?: 'lrt_sc' | 'subway';
      selectedPlatId?: string | null;
      sx: number;
      sy: number;
      activeTier: UndergroundTier;
      anchorX: number;
      anchorY: number;
      orientation: 'H' | 'V';
      slide: -1 | 0 | 1;
      draftPlatforms: StationPlatform[];
      draftShafts: (-1 | -2)[];
      draftRetail?: RetailSpace[];
      draftWashrooms?: StationWashroom[];
      addedCost: number;
    }
  | {
      kind: 'build_depot';
      specId: string;
      ghostX: number;
      ghostY: number;
      w: number;
      h: number;
      rotated: boolean;
    }
  | { kind: 'build_loop'; tier?: number; shape?: '1x1' | '1x2'; orientation?: 'H' | 'V' }
  | { kind: 'build_parkride' }
  | { kind: 'build_kiss_ride' }
  | {
      kind: 'build_bus_terminal';
      terminalMode?: 'bus' | 'streetcar';
      step: 'draw_tiles' | 'pick_entrance' | 'pick_exit';
      expandTerminalId: string | null;
      draftTiles: TileCoord[];
      draftStationTiles: TileCoord[];
      draftKissRideTiles: TileCoord[];
      draftEntrance?: TerminalThreshold;
      draftExit?: TerminalThreshold;
      drawPaintMode: 'bay' | 'kiss_ride';
    }
  | {
      kind: 'upgrade_track';
      specId: 'upgrade_crossover' | 'upgrade_tail_track' | 'upgrade_3track' | 'upgrade_4track';
      spanStart?: TileCoord;
      spanEnd?: TileCoord;
    }
  | { kind: 'demolish' }
  | { kind: 'place_stops'; routeId: string; lastDragTile: TileCoord | null }
  | {
      kind: 'draw_route';
      mode: TransitMode;
      serviceType: RouteServiceType;
      waypoints: TileCoord[];
      previewPath: TileCoord[];
      closingPreviewLeg?: TileCoord[];
    }
  | { kind: 'branch_pick_end'; trunkId: string; mode: TransitMode; keepStart: boolean; waypoints: TileCoord[]; previewPath: TileCoord[] }
  | { kind: 'branch_pick_diverge'; trunkId: string; mode: TransitMode; keepStart: boolean; waypoints: TileCoord[]; previewPath: TileCoord[] }
  | {
      kind: 'branch_draw';
      trunkId: string;
      mode: TransitMode;
      keepStart: boolean;
      waypoints: TileCoord[];
      previewPath: TileCoord[];
      closingPreviewLeg?: TileCoord[];
    }
  | null;
