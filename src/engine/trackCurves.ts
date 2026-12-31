export {
  TILE_METERS,
  type TangentVec,
  type AnchorConstraint,
  computeCivilCurveSpeed,
  getVehicleCurveCompatibility,
  getAnchorConstraint,
  sampleSubLegPolyline,
} from './tracks/trackCurveGeometry';

export { snapCurvedWaypointTile } from './tracks/trackWaypointChaining';

export {
  type CorridorPlanResult,
  type WideningSpanResult,
  type TrackTechSpecsInfo,
  isFreeformCurvedSpec,
  planCurvedCorridor,
} from './tracks/trackCorridorPlanning';

export {
  sampleCorridorPointAtDistance,
  commitCurvedCorridor,
  findTrackWideningSpan,
  inspectTrackAtTile,
} from './tracks/trackWideningAndInspect';

export {
  archiveMajorCorridorProject,
  archiveMajorCapitalProject,
  archiveCompletedBusTerminal,
  archiveCompletedStation,
} from './tracks/projectArchiving';
