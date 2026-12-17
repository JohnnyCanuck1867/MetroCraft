export {
  canPlaceMixedStreetcarAt,
  computeStreetcarStretchPath,
  getArterialCarriagewayDirs,
  getArterialTwinTile,
  getEffectiveSurfaceRoadTierAt,
  getOverpassCrossingRoadTier,
  getRoadDisplayName,
  getStreetIntersectionName,
  isOverpassSurfaceTraversal,
  isSurfaceIntersectionTile,
  isTerminalDrivewayRoadTile,
} from './routing/roadLanesAndStreetcar';
export {
  findCorridorPath,
  getAvailableRailTiersAtTile,
  type CorridorPathOptions,
} from './routing/corridorAStar';
export {
  autoCloseRouteLoop,
  isRouteClosedLoop,
  mirrorReturnRouteLoop,
} from './routing/loopClosure';
export * from './stopPlacement';
export * from './routeMetrics';
export * from './railConnectivity';
export {
  getRankedNearbySurfaceStreets,
  getSurfaceNamingTierPriority,
  resolveStreetTierFacilityName,
  type FacilityNamingOptions,
  type RankedSurfaceStreet,
} from './naming/facilityNaming';
