import { AppData } from './app/models/crew.models';
import type { CrewDocumentType } from './app/models/crew.models';
import type { ShipAssetKind } from './app/models/document-overlay.models';
import type {
  DataPathDebugInfo,
  DataStoreActionResult,
  JsonBackupsListResult,
} from './app/services/app-state.store';

export interface ElectronLocalPrefs {
  minimizeToTray: boolean;
  /** Per-machine FUEL table column layout (not shared via data folder). */
  fuelVisibleColumns?: string[];
  /** Show FUEL hour fields as H:MM instead of decimal. */
  fuelHoursAsHm?: boolean;
  /** Show FUEL date/time as UTC (local − fuelUtcOffsetHours). */
  fuelShowUtc?: boolean;
  /** Ship local = UTC+N (hours). */
  fuelUtcOffsetHours?: number;
  /** Last FUEL tab on this PC. Legacy `'edit'` (Edit tab removed) is read as `'view'`. */
  fuelActiveTab?: 'view' | 'edit';
  /**
   * Events / Columns / filters on this PC. Only `view` is used; `edit` is legacy.
   * `fuelVisibleColumns` remains a View-tab mirror for older builds.
   */
  fuelTabPrefs?: {
    view?: {
      visibleKinds?: string[];
      newestFirst?: boolean;
      dateFrom?: string;
      dateTo?: string;
      search?: string;
      limitCount?: number;
      visibleColumns?: string[];
    };
    edit?: {
      visibleKinds?: string[];
      newestFirst?: boolean;
      dateFrom?: string;
      dateTo?: string;
      search?: string;
      limitCount?: number;
      visibleColumns?: string[];
    };
    tabsReady?: boolean;
  };
  /**
   * @deprecated Migrated into shared fuelLibrary.displayPresets.
   * Still read once for migration, then cleared.
   */
  fuelDisplayPresets?: Array<{
    id: string;
    name: string;
    savedAt: string;
    visibleColumns: string[];
    hoursAsHm: boolean;
  }>;
}

export {};

declare global {
  interface Window {
    electronAPI?: {
      readData: () => Promise<AppData | null>;
      writeData: (data: AppData) => Promise<void>;
      getDataPath: () => Promise<string>;
      getDataPathDebug: () => Promise<DataPathDebugInfo>;
      pickDataDirectory: () => Promise<string | null>;
      setDataDirectory: (dirPath: string) => Promise<DataStoreActionResult>;
      createNewDataStore: () => Promise<DataStoreActionResult>;
      listJsonBackups: () => Promise<JsonBackupsListResult>;
      restoreJsonBackup: (fileName: string) => Promise<DataStoreActionResult>;
      openJsonBackupsFolder: () => Promise<{ ok: boolean; error?: string; path?: string }>;
      /** Write shared-folder signal so every CREW instance using this data folder quits. */
      requestForceQuitAll: () => Promise<{ id: string; at: number; by: string }>;
      readForceQuit: () => Promise<{ id: string; at: number; by: string } | null>;
      /** Fully quit (not minimize to tray). */
      quitApp: () => Promise<{ ok: boolean }>;
      getLocalPrefs: () => Promise<ElectronLocalPrefs>;
      setLocalPrefs: (patch: Partial<ElectronLocalPrefs>) => Promise<ElectronLocalPrefs>;
      onAppRestoredFromTray: (callback: () => void) => () => void;
      /** Float the main window above other apps (legacy; GPS uses openGpsFloat). */
      setWindowAlwaysOnTop: (enabled: boolean) => Promise<{ ok: boolean; enabled?: boolean }>;
      /**
       * FUEL ghost fill mode: window stays above the browser.
       * While dragging a cell value, pair with setGhostDragActive(true).
       */
      setGhostFillMode: (enabled: boolean) => Promise<{ ok: boolean; enabled?: boolean }>;
      /**
       * During an active value drag: temporarily hide the window so the HTML5
       * text drop can hit the app underneath (click-through aborts Chromium drag).
       * Restored with showInactive so the browser field keeps focus.
       */
      setGhostDragActive: (active: boolean) => Promise<{ ok: boolean; active?: boolean; error?: string }>;
      /** Esc (or main safety) forced Ghost off — update the FUEL toggle. */
      onGhostFillModeEnded: (callback: () => void) => () => void;
      getWindowActive: () => Promise<boolean>;
      onAppWindowActive: (callback: (active: boolean) => void) => () => void;
      /** Fired on full Quit — flush pending writes, then main writes the on-close backup. */
      onPrepareQuit: (callback: () => void | Promise<void>) => () => void;
      openGpsFloat: (payload: {
        targetKey: string;
        legId?: string;
        label: string;
        lat: { deg: string; min: string; sec: string; hemi: string };
        lon: { deg: string; min: string; sec: string; hemi: string };
      }) => Promise<{ ok: boolean }>;
      closeGpsFloat: () => Promise<{ ok: boolean }>;
      isGpsFloatOpen: () => Promise<boolean>;
      onGpsFloatCommit: (
        callback: (payload: {
          targetKey: string;
          legId?: string;
          lat: { deg: string; min: string; sec: string; hemi: string };
          lon: { deg: string; min: string; sec: string; hemi: string };
          dirty?: boolean;
          clear?: boolean;
        }) => void,
      ) => () => void;
      onGpsFloatClosed: (
        callback: (
          payload: {
            save?: boolean;
            clear?: boolean;
            targetKey?: string;
            legId?: string;
            lat?: { deg: string; min: string; sec: string; hemi: string };
            lon?: { deg: string; min: string; sec: string; hemi: string };
            dirty?: boolean;
          } | null,
        ) => void,
      ) => () => void;
      /** Absolute path for a File from input/drag-drop (replaces removed File.path). */
      getPathForFile: (file: File) => string;
      pickPdfFile: (defaultPath?: string) => Promise<string | null>;
      pickExcelFile: (defaultPath?: string) => Promise<string | null>;
      /** Save-as dialog for .xlsx — returns absolute path or null if cancelled. */
      pickSaveExcelFile: (defaultPath?: string) => Promise<string | null>;
      /** Save-as dialog for .docx — returns absolute path or null if cancelled. */
      pickSaveDocxFile: (defaultPath?: string) => Promise<string | null>;
      /** File names (.xlsx/.xlsm) in a folder — not full paths. */
      listExcelFiles: (dirPath: string) => Promise<string[]>;
      listSubdirectories: (dirPath: string) => Promise<string[]>;
      listFolderFiles: (dirPath: string) => Promise<string[]>;
      ensureDirectory: (dirPath: string) => Promise<{ ok: boolean; error?: string }>;
      /** Rename a path on disk (same volume). */
      renamePath: (
        fromPath: string,
        toPath: string,
      ) => Promise<{ ok: boolean; error?: string }>;
      pathExists: (filePath: string) => Promise<boolean>;
      openFilePath: (filePath: string) => Promise<{ ok: boolean; error?: string }>;
      readFileBase64: (
        filePath: string,
      ) => Promise<{ ok: boolean; base64?: string; error?: string }>;
      writeFileBase64: (
        filePath: string,
        base64: string,
      ) => Promise<{ ok: boolean; error?: string }>;
      /**
       * Copy a picked/network DEP REP.xlsx into data/dep-rep/DEP REP.xlsx
       * (or return the existing local copy). Save/Load then use that path.
       */
      ensureDepRepLocal: (
        sourcePath?: string,
      ) => Promise<{ ok: boolean; path?: string; error?: string }>;
      getDepRepLocalPath: () => Promise<string>;
      /**
       * Identical Excel Worksheet.Copy + data fill for DEP REP.xlsx (COM).
       * Preserves density Tables and ship drawings; never rewrites K:L.
       */
      writeDepRepSheet: (
        filePath: string,
        payload: {
          sheetName: string;
          updates: Array<{
            address: string;
            kind: string;
            value?: string | number;
            formula?: string;
            iso?: string;
          }>;
        },
      ) => Promise<{ ok: boolean; created?: boolean; sheetName?: string; error?: string }>;
      /** Delete one DEP REP worksheet; returns the new leftmost sheet name when any remain. */
      deleteDepRepSheet: (
        filePath: string,
        sheetName: string,
      ) => Promise<{ ok: boolean; deleted?: string; latestSheetName?: string; error?: string }>;
      /**
       * Excel ExportAsFixedFormat from current form cells (applied in memory, workbook not saved).
       * Pass `{ sheetName, updates }` — same payload shape as writeDepRepSheet.
       */
      exportDepRepPdf: (
        filePath: string,
        payload: {
          sheetName: string;
          updates: Array<{
            address: string;
            kind: string;
            value?: string | number;
            formula?: string;
            iso?: string;
          }>;
        },
      ) => Promise<{ ok: boolean; base64?: string; sheetName?: string; error?: string }>;
      pickDirectory: (defaultPath?: string) => Promise<string | null>;
      openDirectory: (dirPath: string) => Promise<{ ok: boolean; error?: string }>;
      openTempFile: (
        fileName: string,
        base64: string,
      ) => Promise<{ ok: boolean; error?: string; path?: string }>;
      /**
       * Write `base64` under `fileName` in a temp folder, then put that file on the
       * OS clipboard (Windows Explorer paste).
       */
      copyBytesToClipboardAs: (
        fileName: string,
        base64: string,
      ) => Promise<{ ok: boolean; error?: string; path?: string }>;
      /** Put an existing disk file on the OS clipboard (Windows). */
      copyFileToClipboard: (
        filePath: string,
      ) => Promise<{ ok: boolean; error?: string; path?: string }>;
      listDirectories: (input: string) => Promise<string[]>;
      savePdfToPath: (
        dirPath: string,
        fileName: string,
        base64: string,
      ) => Promise<{ fullPath: string }>;
      pdfExists: (dirPath: string, fileName: string) => Promise<boolean>;
      listPrinters: () => Promise<{ name: string; displayName: string; isDefault: boolean }[]>;
      printPdf: (
        base64: string,
        copies: number,
        deviceName: string,
      ) => Promise<{ ok: boolean; error?: string }>;
      /** Vector PDF from HTML form (Electron printToPDF). */
      captureHtmlFormPdf: (
        relativeUrl: string,
        snapshot: unknown,
        options?: { landscape?: boolean },
      ) => Promise<string>;
      saveCrewPdf: (
        crewId: string,
        docType: CrewDocumentType,
        sourcePath: string,
      ) => Promise<boolean>;
      saveCrewPdfBytes: (
        crewId: string,
        docType: CrewDocumentType,
        base64: string,
      ) => Promise<boolean>;
      readCrewPdf: (crewId: string, docType: CrewDocumentType) => Promise<string | null>;
      crewPdfExists: (crewId: string, docType: CrewDocumentType) => Promise<boolean>;
      deleteCrewPdf: (crewId: string, docType: CrewDocumentType) => Promise<boolean>;
      deleteCrewDocuments: (crewId: string) => Promise<boolean>;
      pickCrewSignatureFile: () => Promise<string | null>;
      saveCrewSignatureFromPath: (
        crewId: string,
        sourcePath: string,
      ) => Promise<{ fileName: string }>;
      saveCrewSignatureBytes: (
        crewId: string,
        base64: string,
        fileName: string,
      ) => Promise<{ fileName: string }>;
      readCrewSignature: (crewId: string) => Promise<string | null>;
      crewSignatureExists: (crewId: string) => Promise<boolean>;
      deleteCrewSignature: (crewId: string) => Promise<boolean>;
      pickShipAssetFile: () => Promise<string | null>;
      saveShipAssetFromPath: (
        kind: ShipAssetKind,
        sourcePath: string,
      ) => Promise<{ fileName: string }>;
      saveShipAssetBytes: (
        kind: ShipAssetKind,
        base64: string,
        fileName: string,
      ) => Promise<{ fileName: string }>;
      readShipAsset: (kind: ShipAssetKind) => Promise<string | null>;
      deleteShipAsset: (kind: ShipAssetKind) => Promise<boolean>;
    };
  }
}
