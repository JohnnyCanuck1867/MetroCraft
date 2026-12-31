export * from './specs';

export type GameMode = 'budget' | 'sandbox';
export type TransitMode = 'bus' | 'streetcar' | 'lrt' | 'subway';
export type ElevationKey = 'all' | '1' | '0' | '-1' | '-2' | '-3';
export type OverlayMode = 'none' | 'demand' | 'congestion' | 'tod';
export type DrawerKey = 'routes' | 'infra' | 'depots' | 'sysmap' | null;
export type SysMapFilter = 'all' | 'day' | 'express' | 'night' | 'streetcar' | 'rapid';
export type LedgerRange = '1m' | '3m' | '6m' | '1y' | '3y' | 'all';
export type RouteServiceType = 'Local' | 'Express' | 'Night';
export type NeighbourhoodColorMode = 'four_color' | 'single_color';
export type NeighbourhoodKind = 'urban' | 'suburban' | 'rural' | 'port' | 'island';
export type DistrictScaleMode = 'low' | 'standard' | 'high';

export interface NeighbourhoodBoundarySegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  inX: number;
  inY: number;
}

export interface Neighbourhood {
  id: string;
  name: string;
  kind: NeighbourhoodKind;
  colorIndex: 0 | 1 | 2 | 3;
  fareZone: number;
  population: number;
  tileCount: number;
  labelX: number;
  labelY: number;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  boundarySegments: NeighbourhoodBoundarySegment[];
}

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

export interface ScheduleDayColors {
  weekday: string;
  saturday: string;
  sunday: string;
}

export type RouteAdvisorModePref = 'auto' | 'bus' | 'streetcar' | 'lrt' | 'subway';
export type RouteAdvisorLengthUnit = 'km' | 'min';
export type RouteAdvisorLayoutStyle = 'neighbourhood' | 'grid' | 'either';

export interface RouteAdvisorSettings {
  proposalCount: number; // 3..6
  modePreference: RouteAdvisorModePref;
  maxLengthUnit: RouteAdvisorLengthUnit; // 'km' = one-way corridor km, 'min' = round-trip minutes
  maxLengthValue: number;
  layoutStyle: RouteAdvisorLayoutStyle;
}

export interface AgencySettings {
  defaultRouteColors: DefaultRouteColors;
  showRouteShields: boolean;
  units: 'metric' | 'imperial';
  clockFormat: '24h' | '12h';
  autoGenerateStops: boolean;
  autoCloseDrawerOnTool: boolean;
  showStreetLabels?: boolean;
  enableRedevelopments?: boolean;
  sandboxInstantBuild?: boolean;
  neighbourhoodColorMode?: NeighbourhoodColorMode;
  neighbourhoodSingleColor?: string;
  neighbourhoodPalette?: [string, string, string, string];
  scheduleDayColors?: ScheduleDayColors;
  routeAdvisorSettings?: RouteAdvisorSettings;
}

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
  secondaryRect?: { x: number; y: number; w: number; h: number };
  bisectAxis?: 'H' | 'V';
  waterRect?: { x: number; y: number; w: number; h: number };
  tiles?: TileCoord[];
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

export interface TileRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface AirportFenceEdge {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  axis: 'H' | 'V';
}

export interface AirportComplex {
  name: string;
  secondaryName?: string;
  secondaryAnchor?: TileCoord;
  runwayRect: TileRect;
  terminalRect: TileRect;
  tiles: TileCoord[];
  orientation?: 'H' | 'V';
  archetype?: 'midfield_parkway' | 'outer_edge';
  layoutKind?: 'single' | 'midfield_unified' | 'midfield_pair' | 'separate_pair';
  runwayRects?: TileRect[];
  terminalRects?: TileRect[];
  parkwayTiles?: TileCoord[];
  curbLoopTiles?: TileCoord[];
  midfieldLoopCells?: TileCoord[];
  midfieldStemTiles?: TileCoord[];
  passengerAnchors?: TileCoord[];
  expanded?: boolean;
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
export type PlatformTier = 1 | 0 | -1 | -2 | -3;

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
  tier: PlatformTier;
  railSystem?: RailSystemType;
  layout?: PlatformLayoutType;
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

export interface StationCorridor {
  id: string;
  tier: PlatformTier;
  x: number;
  y: number;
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
  nameIsAuto?: boolean;
  mode?: TransitMode; // legacy compatibility
  tiers: number[];
  shaftTiers?: (-1 | -2)[];
  platforms?: StationPlatform[];
  corridors?: StationCorridor[];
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
  isTerminus?: boolean;
  dirX?: number;
  dirY?: number;
  pathIdx?: number;
}

export type DayType = 'weekday' | 'saturday' | 'sunday';

export interface ServiceDayWindow {
  dayStartHour: number;
  dayEndHour: number;
  amPeakStartHour: number;
  amPeakEndHour: number;
  pmPeakStartHour: number;
  pmPeakEndHour: number;
  nightStartHour: number;
  nightEndHour: number;
}

export type ServiceScheduleByDay = Record<DayType, ServiceDayWindow>;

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
export type FareCapMode =
  | 'none'
  | 'weekly_rides'
  | 'weekly_spend'
  | 'monthly_rides'
  | 'monthly_spend'
  | 'monthly_tiered';

export interface PaymentMethodsPolicy {
  cash: boolean;
  smartcard: boolean;
  tapCard: boolean;
}

export type FareModelId =
  | 'toronto'
  | 'sydney'
  | 'dc'
  | 'luxembourg'
  | 'london'
  | 'zurich'
  | 'custom';
export type FareTransitionNotice = 'instant' | '2w' | '1m' | '2m' | '3m' | '6m';

export type RiderGroupId = 'adult' | 'child' | 'youth' | 'post_secondary' | 'senior';
export type ConcessionPricingMode = 'pct' | 'flat';

export interface ConcessionUniversalSettings {
  childEnabled: boolean;
  youthEnabled: boolean;
  postSecondaryEnabled: boolean;
  seniorEnabled: boolean;
  pricingMode: ConcessionPricingMode;
  passesEnabled: boolean;
}

export interface ConcessionModelRates {
  childMaxAge: number;
  childFree: boolean;
  childPctOff: number;
  childFlatFare: number;
  youthMaxAge: number;
  youthFree: boolean;
  youthPctOff: number;
  youthFlatFare: number;
  postSecFree: boolean;
  postSecPctOff: number;
  postSecFlatFare: number;
  seniorMinAge: number;
  seniorFree: boolean;
  seniorPctOff: number;
  seniorFlatFare: number;
  passDiscountPct: number;
}

export type CustomZoneMode = 'none' | 'rings' | 'neighbourhoods';
export type CustomModeKey = 'bus' | 'streetcar' | 'lrt' | 'subway';

export interface CustomZoneModeApplies {
  bus: boolean;
  streetcar: boolean;
  lrt: boolean;
  subway: boolean;
}

export interface CustomFareConfig {
  name: string;
  // Page 1 collapsible clause toggles
  concessionsEnabled: boolean;
  passesEnabled: boolean;
  shortHopEnabled: boolean;
  shortHopPrice: number;
  shortHopMinutes: number;
  // Page 2 modifier clause toggles
  distanceEnabled: boolean;
  modeMultipliersEnabled: boolean;
  peakEnabled: boolean;
  // Page 3 Schrödinger's map zone state
  zonesEnabled: boolean;
  activeZoneMode: CustomZoneMode;
  // Cached drafts during editing — unselected mode is cleared on final stamp
  ringCountCache?: number;
  ringRadiiCache?: number[];
  ringPremiumZonesCache?: number[];
  gridCountCache?: number;
  gridAssignmentsCache?: Record<string, number>;
  gridCoreWardIdCache?: string;
  gridPremiumZonesCache?: number[];
  zoneConnectionFee: number;
  flatBusWhenNoMult: boolean;
  zoneAppliesToModes: CustomZoneModeApplies;
  premiumZonesEnabled: boolean;
  premiumZoneSurchargeMode: 'extra_zone' | 'flat_fee';
  premiumZoneFlatFee: number;
  premiumPassEnabled: boolean;
  premiumPassAddonPrice: number;
}

export interface FareModelPricing {
  baseFare: number;
  dayPassPrice: number;
  weeklyPassPrice: number;
  monthlyPassPrice: number;
  annualPassPrice?: number;
  fareCapValue: number;
  // 2-tier monthly spend discounts (Beijing / Shanghai style)
  tier1SpendThreshold?: number;
  tier1DiscountPct?: number;
  tier2SpendThreshold?: number;
  tier2DiscountPct?: number;
  // Sydney mode-tiered multipliers relative to baseFare
  busMultiplier?: number;
  streetcarMultiplier?: number;
  lrtMultiplier?: number;
  subwayMultiplier?: number;
  // Washington DC distance + peak/off-peak modifiers
  perTileRate?: number;
  peakSurchargePct?: number;
  offPeakDiscountPct?: number;
  // London concentric fare zones
  londonZoneCount?: number;
  londonZoneRadii?: number[];
  londonExtraZoneFee?: number;
  londonFlatBusFare?: boolean;
  // Zurich municipal zone-grid (ZVV-style unified ticket)
  zurichZoneCount?: number;
  zurichZoneAssignments?: Record<string, number>;
  zurichCoreWardId?: string;
  zurichDoubleCore?: boolean;
  zurichPremiumZones?: number[];
  zurichExtraZoneFee?: number;
  zurichShortHopEnabled?: boolean;
  zurichShortHopPrice?: number;
  zurichShortHopMinutes?: number;
  // Age/student concession rates per model
  concessions?: Partial<ConcessionModelRates>;
  // Custom fare builder configuration
  customConfig?: CustomFareConfig;
}

export interface LuxSubsidyMonthRecord {
  monthKey: number;
  label: string;
  riders: number;
  avgRep: number;
  grantAmount: number;
  growthFactor: number;
  repMultiplier: number;
}

export interface LuxSubsidyState {
  inProgressMonthKey: number;
  inProgressRiders: number;
  inProgressRepSum: number;
  inProgressDays: number;
  history: LuxSubsidyMonthRecord[];
  lastPayoutMonthKey?: number;
  lastPayoutAmount?: number;
}

export interface LondonRingPreview {
  liveRadii: number[];
  draftRadii: number[];
  zoneCount: number;
  centerX: number;
  centerY: number;
}

export interface ZurichZonePreview {
  liveAssignments: Record<string, number>;
  draftAssignments: Record<string, number>;
  zoneCount: number;
  coreWardId?: string;
  doubleCore: boolean;
  premiumZones: number[];
}

export interface FareNotebookSnapshot {
  activeFareModel: FareModelId;
  baseFare: number;
  transferPolicy: 'timed2h' | 'per_board';
  transferWindowMinutes?: number;
  maxFreeTransfers?: number;
  transferCountExpiryMode?: 'hours' | 'never';
  transferCountExpiryHours?: number;
  regionalCoFare: boolean;
  paymentMethods: PaymentMethodsPolicy;
  smartcardName?: string;
  passPolicy: PassPolicy;
  dayPassEnabled: boolean;
  annualPassEnabled?: boolean;
  dayPassPrice: number;
  weeklyPassPrice: number;
  monthlyPassPrice: number;
  annualPassPrice?: number;
  fareCapMode: FareCapMode;
  fareCapValue: number;
  tier1SpendThreshold?: number;
  tier1DiscountPct?: number;
  tier2SpendThreshold?: number;
  tier2DiscountPct?: number;
  fareTransitionNotice: FareTransitionNotice;
  concessionSettings?: ConcessionUniversalSettings;
  fareModelPricing: Partial<Record<FareModelId, Partial<FareModelPricing>>>;
}

export interface PendingFareChange {
  effectiveDay: number;
  scheduledOnDay: number;
  noticePeriod: FareTransitionNotice;
  patch: FareNotebookSnapshot;
  label: string;
  projectedRevPct: number;
  projectedPaxPct: number;
  rushed?: boolean;
}

export interface FareChangeLogEntry {
  day: number;
  label: string;
  modelId: FareModelId;
  customName?: string;
  revDeltaPct: number;
  paxDeltaPct: number;
  rushed?: boolean;
  snapshot?: FareNotebookSnapshot;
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
  paused?: boolean;
  cityMandatePaused?: boolean;
  cityMandateReason?: string;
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
  retiring?: boolean;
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

export interface ReputationModifier {
  id: string;
  label: string;
  initialDelta: number; // +/- up to 5.0
  startDay: number;
  durationDays: number; // 270..365 (9..12 months)
}

export interface RedevelopmentRoadPatch {
  x: number;
  y: number;
  prevTier: number;
  prevAxis: string;
  prevGrade: number;
  nextTier: number;
  nextAxis: string;
  nextGrade: number;
}

export type RedevelopmentStatus = 'notice' | 'phase1' | 'phase2';

export interface AirportExpansionPlan {
  newRunwayRect: TileRect;
  newTerminalRect?: TileRect;
  newTiles: TileCoord[];
  newAnchor?: TileCoord;
}

export interface RedevelopmentLandmarkPlan {
  type: 'arena' | 'amusement_park';
  name: string;
  icon: string;
  rect: TileRect;
  weight: number;
  shiftPattern: string;
  zoneVal: number;
  densityVal: number;
}

export interface RedevelopmentZone {
  id: string;
  kind?: 'neighbourhood' | 'airport_expansion' | 'arena_district' | 'amusement_park';
  neighborhoodName: string;
  x: number;
  y: number;
  w: number;
  h: number;
  status: RedevelopmentStatus;
  announcedDay: number;
  phase1StartDay: number;
  phase1EndDay: number;
  phase2EndDay: number;
  moveInRampEndDay: number;
  phase1ExtendedDays?: number;
  urbanizedConcession?: boolean;
  hadMixedTrackAtNotice?: boolean;
  mixedTrackTilesAtNotice?: number;
  mixedTrackSalvagedEarly?: boolean;
  discountPct?: number; // 10..15
  discountExpiresDay?: number;
  reputationRollApplied?: boolean;
  summaryBullets: string[];
  roadPatches: RedevelopmentRoadPatch[];
  airportExpansion?: AirportExpansionPlan;
  landmarkPlan?: RedevelopmentLandmarkPlan;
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
  activeFareModel?: FareModelId;
  smartcardName?: string;
  transferWindowMinutes?: number;
  maxFreeTransfers?: number;
  transferCountExpiryMode?: 'hours' | 'never';
  transferCountExpiryHours?: number;
  dayPassEnabled?: boolean;
  annualPassEnabled?: boolean;
  dayPassPrice?: number;
  annualPassPrice?: number;
  tier1SpendThreshold?: number;
  tier1DiscountPct?: number;
  tier2SpendThreshold?: number;
  tier2DiscountPct?: number;
  fareTransitionNotice?: FareTransitionNotice;
  concessionSettings?: ConcessionUniversalSettings;
  fareModelPricing?: Partial<Record<FareModelId, Partial<FareModelPricing>>>;
  pendingFareChange?: PendingFareChange | null;
  fareChangeLog?: FareChangeLogEntry[];
  luxSubsidy?: LuxSubsidyState;
  serviceDayStartHour: number;
  serviceDayEndHour: number;
  amPeakStartHour: number;
  amPeakEndHour: number;
  pmPeakStartHour: number;
  pmPeakEndHour: number;
  serviceScheduleByDay?: ServiceScheduleByDay;
  masterSyncDayService?: boolean;
  masterSyncPeaks?: boolean;
  masterSyncNightService?: boolean;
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
  highwayPolylines?: { axis: 'H' | 'V'; points: { x: number; y: number }[] }[];
  oneWayRoadDirs?: Record<string, 'N' | 'S' | 'E' | 'W'>;
  airportFenceEdges?: AirportFenceEdge[];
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
    name?: string;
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
    name?: string;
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
  ferryRoutes?: FerryRoute[];
  ferryTerminals: { x: number; y: number; name: string }[];
  ferryWaterPath: TileCoord[];
  beachTiles?: TileCoord[];
  islandTiles?: TileCoord[];
  footpathPolylines?: TileCoord[][];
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
  reputationModifiers?: ReputationModifier[];
  activeRedevelopment?: RedevelopmentZone | null;
  nextRedevelopmentDay?: number;
  redevelopmentHistory?: { id: string; neighborhoodName: string; completedDay: number }[];
  redevelopmentCount?: number;
  redevelopmentDemandRamps?: { x: number; y: number; w: number; h: number; startDay: number; endDay: number }[];
  recentTrackDiscount?: { x: number; y: number; w: number; h: number; pct: number; expiresDay: number } | null;
  neighbourhoods?: Neighbourhood[];
  neighbourhoodArr?: number[];
  districtScale?: DistrictScaleMode;
  lastWardRedrawYear?: number;
  lastWardRedrawRedevCount?: number;
  pendingWardRedraw?: boolean;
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
  | { kind: 'build_portal'; specId: string; ghostX?: number; ghostY?: number }
  | { kind: 'build_ramp'; specId: string; ghostX?: number; ghostY?: number }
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
      stationName?: string;
      nameIsAuto?: boolean;
      railSystem?: 'lrt_sc' | 'subway';
      selectedPlatId?: string | null;
      sx: number;
      sy: number;
      activeTier: PlatformTier;
      anchorX: number;
      anchorY: number;
      orientation: 'H' | 'V';
      slide: -1 | 0 | 1;
      draftPlatforms: StationPlatform[];
      draftCorridors?: StationCorridor[];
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
