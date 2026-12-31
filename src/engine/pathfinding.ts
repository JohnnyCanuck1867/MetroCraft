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
} from './routing/loopClosure';
export { mirrorReturnRouteLoop } from './routing/mirrorReturnLoop';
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
