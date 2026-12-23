import type { PplanPassageSectionId } from './pplan.models';

export interface PplanPilotReportingPick {
  stationName: string;
  vhfChannel: string;
  position: string;
  remarks: string;
  cite: string;
}

export interface PplanPilotBridgePick {
  name: string;
  position: string;
  verticalClearance: string;
  horizontalClearance: string;
  cite: string;
}

export interface PplanPilotTrafficPick {
  area: string;
  description: string;
  cite: string;
}

export interface PplanPilotNoGoPick {
  area: string;
  description: string;
  cite: string;
}

export interface PplanPilotPilotagePick {
  fromTo: string;
  stationName: string;
  vhfChannel: string;
  positionOrTime: string;
  cite: string;
}

export interface PplanPilotAnchoragePick {
  name: string;
  position: string;
  cite: string;
}

export interface PplanPilotPortPicks {
  reporting: PplanPilotReportingPick[];
  bridges: PplanPilotBridgePick[];
  traffic: PplanPilotTrafficPick[];
  noGo: PplanPilotNoGoPick[];
  pilotage: PplanPilotPilotagePick[];
  anchorages: PplanPilotAnchoragePick[];
}

export interface PplanPilotPort {
  id: string;
  name: string;
  search: string;
  book: string;
  paragraph: string;
  page: number;
  position: string;
  lat: number | null;
  lon: number | null;
  depthNote: string;
  picks: PplanPilotPortPicks;
}

export interface PplanPilotCatalog {
  version: number;
  portCount: number;
  ports: PplanPilotPort[];
}

export type PplanPilotPickRow = PplanPilotPortPicks[PplanPassageSectionId][number];

export interface PplanPilotPickChoice {
  id: string;
  portId: string;
  portName: string;
  side: 'dep' | 'arr';
  section: PplanPassageSectionId;
  summary: string;
  detail: string;
  cite: string;
  fields: Record<string, string>;
}
