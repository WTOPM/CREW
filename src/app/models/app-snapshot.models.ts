import type { AppData } from './crew.models';

/**
 * Voyage/home payload inside a snapshot — excludes inventories, ETA library,
 * ship speed table, and the snapshot lists themselves (those live on live
 * AppData / shared crew-data.json).
 * ETA plans and vessel speed table stay global: loading a Home voyage must not
 * rewind or wipe them.
 */
export type AppMainSnapshot = Omit<
  AppData,
  | 'dgLibrary'
  | 'reeferLibrary'
  | 'etaLibrary'
  | 'pplanLibrary'
  | 'shipSpeeds'
  | 'shipFoCurve'
  | 'seedVersion'
  | 'appSnapshots'
  | 'dgPageArchives'
  | 'reeferPageArchives'
>;

export interface AppSnapshotEntry {
  id: string;
  label: string;
  savedAt: string;
  portName: string;
  voyageNumber: string;
  arrivalDate: string;
  data: AppMainSnapshot;
}

export interface AppSnapshotSession {
  loadedId: string;
  liveBackup: AppMainSnapshot;
}

export const APP_SNAPSHOT_STORAGE_KEY = 'crew-app-snapshots';
export const APP_SNAPSHOT_SESSION_KEY = 'crew-app-snapshot-session';
