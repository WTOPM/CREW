/** Compact route features shipped under public/pilot-library/. */

export interface PplanLatLon {
  lat: number;
  lon: number;
}

export interface PplanReportingPolygon {
  id: string;
  stationName: string;
  remarks: string;
  kind: 'polygon';
  ring: Array<[number, number]>;
}

export interface PplanReportingLine {
  a: [number, number];
  b: [number, number];
  enter: 'eastbound' | 'westbound' | 'northbound' | 'southbound';
}

export interface PplanReportingLines {
  id: string;
  stationName: string;
  remarks: string;
  kind: 'lines';
  lines: PplanReportingLine[];
}

export type PplanReportingFeature = PplanReportingPolygon | PplanReportingLines;

export interface PplanBridgeFeature {
  id: string;
  name: string;
  lat: number;
  lon: number;
  position: string;
  verticalClearance: string;
  horizontalClearance: string;
  cite: string;
  reachNm: number;
}

export interface PplanRouteFeatureCatalog {
  version: number;
  reporting: PplanReportingFeature[];
  bridges: PplanBridgeFeature[];
}

export interface PplanRouteMatchPoint {
  index: number;
  lat: number;
  lon: number;
}

export interface PplanRouteReportingHit {
  stationName: string;
  vhfChannel: string;
  position: string;
  remarks: string;
  alongNm: number;
}

export interface PplanRouteBridgeHit {
  name: string;
  position: string;
  verticalClearance: string;
  horizontalClearance: string;
  alongNm: number;
  clearanceM: number | null;
}
