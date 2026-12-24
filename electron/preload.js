const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  /** Absolute path for a File from input / drag-drop (Electron 32+; File.path is gone). */
  getPathForFile: (file) => {
    try {
      if (!file) return '';
      return String(webUtils.getPathForFile(file) || '').trim();
    } catch {
      return '';
    }
  },
  readData: () => ipcRenderer.invoke('read-data'),
  writeData: (data) => ipcRenderer.invoke('write-data', data),
  getDataPath: () => ipcRenderer.invoke('get-data-path'),
  getDataPathDebug: () => ipcRenderer.invoke('get-data-path-debug'),
  pickDataDirectory: () => ipcRenderer.invoke('pick-data-directory'),
  setDataDirectory: (dirPath) => ipcRenderer.invoke('set-data-directory', dirPath),
  createNewDataStore: () => ipcRenderer.invoke('create-new-data-store'),
  listJsonBackups: () => ipcRenderer.invoke('list-json-backups'),
  restoreJsonBackup: (fileName) => ipcRenderer.invoke('restore-json-backup', fileName),
  openJsonBackupsFolder: () => ipcRenderer.invoke('open-json-backups-folder'),
  requestForceQuitAll: () => ipcRenderer.invoke('request-force-quit-all'),
  readForceQuit: () => ipcRenderer.invoke('read-force-quit'),
  quitApp: () => ipcRenderer.invoke('quit-app'),
  getLocalPrefs: () => ipcRenderer.invoke('get-local-prefs'),
  setLocalPrefs: (patch) => ipcRenderer.invoke('set-local-prefs', patch),
  onAppRestoredFromTray: (callback) => {
    const listener = () => callback();
    ipcRenderer.on('app-restored-from-tray', listener);
    return () => ipcRenderer.removeListener('app-restored-from-tray', listener);
  },
  setWindowAlwaysOnTop: (enabled) => ipcRenderer.invoke('set-window-always-on-top', !!enabled),
  /** FUEL ghost fill: keep window above other apps while transferring values. */
  setGhostFillMode: (enabled) => ipcRenderer.invoke('set-ghost-fill-mode', !!enabled),
  /** While dragging a value: hide window so the drop can hit the app below (then showInactive). */
  setGhostDragActive: (active) => ipcRenderer.invoke('set-ghost-drag-active', !!active),
  /** Main forced Ghost off (Esc / safety) — sync UI toggle. */
  onGhostFillModeEnded: (callback) => {
    const listener = () => callback();
    ipcRenderer.on('ghost-fill-mode-ended', listener);
    return () => ipcRenderer.removeListener('ghost-fill-mode-ended', listener);
  },
  getWindowActive: () => ipcRenderer.invoke('get-window-active'),
  onAppWindowActive: (callback) => {
    const listener = (_event, active) => callback(!!active);
    ipcRenderer.on('app-window-active', listener);
    return () => ipcRenderer.removeListener('app-window-active', listener);
  },
  /** Full Quit: flush RAM to crew-data.json, then ack so main can copy the backup. */
  onPrepareQuit: (callback) => {
    const listener = () => {
      Promise.resolve()
        .then(() => callback())
        .catch(() => undefined)
        .finally(() => {
          ipcRenderer.send('app-prepare-quit-done');
        });
    };
    ipcRenderer.on('app-prepare-quit', listener);
    return () => ipcRenderer.removeListener('app-prepare-quit', listener);
  },
  openGpsFloat: (payload) => ipcRenderer.invoke('gps-float-open', payload),
  closeGpsFloat: () => ipcRenderer.invoke('gps-float-close'),
  isGpsFloatOpen: () => ipcRenderer.invoke('gps-float-is-open'),
  onGpsFloatCommit: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('gps-float-commit', listener);
    return () => ipcRenderer.removeListener('gps-float-commit', listener);
  },
  onGpsFloatClosed: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('gps-float-closed', listener);
    return () => ipcRenderer.removeListener('gps-float-closed', listener);
  },
  pickPdfFile: (defaultPath) => ipcRenderer.invoke('pick-pdf-file', defaultPath ?? ''),
  pickExcelFile: (defaultPath) => ipcRenderer.invoke('pick-excel-file', defaultPath ?? ''),
  pickSaveExcelFile: (defaultPath) =>
    ipcRenderer.invoke('pick-save-excel-file', defaultPath ?? ''),
  pickSaveDocxFile: (defaultPath) =>
    ipcRenderer.invoke('pick-save-docx-file', defaultPath ?? ''),
  listExcelFiles: (dirPath) => ipcRenderer.invoke('list-excel-files', dirPath ?? ''),
  listSubdirectories: (dirPath) => ipcRenderer.invoke('list-subdirectories', dirPath ?? ''),
  listFolderFiles: (dirPath) => ipcRenderer.invoke('list-folder-files', dirPath ?? ''),
  ensureDirectory: (dirPath) => ipcRenderer.invoke('ensure-directory', dirPath ?? ''),
  renamePath: (fromPath, toPath) => ipcRenderer.invoke('rename-path', fromPath, toPath),
  pathExists: (filePath) => ipcRenderer.invoke('path-exists', filePath),
  openFilePath: (filePath) => ipcRenderer.invoke('open-file-path', filePath),
  readFileBase64: (filePath) => ipcRenderer.invoke('read-file-base64', filePath),
  writeFileBase64: (filePath, base64) => ipcRenderer.invoke('write-file-base64', filePath, base64),
  ensureDepRepLocal: (sourcePath) =>
    ipcRenderer.invoke('ensure-dep-rep-local', sourcePath ?? ''),
  getDepRepLocalPath: () => ipcRenderer.invoke('get-dep-rep-local-path'),
  writeDepRepSheet: (filePath, payload) =>
    ipcRenderer.invoke('write-dep-rep-sheet', filePath, payload),
  deleteDepRepSheet: (filePath, sheetName) =>
    ipcRenderer.invoke('delete-dep-rep-sheet', filePath, sheetName),
  exportDepRepPdf: (filePath, payload) =>
    ipcRenderer.invoke('export-dep-rep-pdf', filePath, payload),
  pickDirectory: (defaultPath) => ipcRenderer.invoke('pick-directory', defaultPath),
  openDirectory: (dirPath) => ipcRenderer.invoke('open-directory', dirPath),
  openTempFile: (fileName, base64) => ipcRenderer.invoke('open-temp-file', fileName, base64),
  /** Write bytes as `fileName` in temp and put that file on the OS clipboard (Windows). */
  copyBytesToClipboardAs: (fileName, base64) =>
    ipcRenderer.invoke('copy-bytes-to-clipboard-as', fileName, base64),
  /** Put an existing disk file on the OS clipboard (Windows). */
  copyFileToClipboard: (filePath) => ipcRenderer.invoke('copy-file-to-clipboard', filePath),
  listDirectories: (input) => ipcRenderer.invoke('list-directories', input),
  savePdfToPath: (dirPath, fileName, base64) =>
    ipcRenderer.invoke('save-pdf-to-path', dirPath, fileName, base64),
  pdfExists: (dirPath, fileName) => ipcRenderer.invoke('pdf-exists', dirPath, fileName),
  listPrinters: () => ipcRenderer.invoke('list-printers'),
  printPdf: (base64, copies, deviceName) =>
    ipcRenderer.invoke('print-pdf', base64, copies, deviceName),
  captureHtmlFormPdf: (relativeUrl, snapshot, options) =>
    ipcRenderer.invoke('capture-html-form-pdf', relativeUrl, snapshot, options ?? {}),
  saveCrewPdf: (crewId, docType, sourcePath) =>
    ipcRenderer.invoke('save-crew-pdf', crewId, docType, sourcePath),
  saveCrewPdfBytes: (crewId, docType, base64) =>
    ipcRenderer.invoke('save-crew-pdf-bytes', crewId, docType, base64),
  readCrewPdf: (crewId, docType) => ipcRenderer.invoke('read-crew-pdf', crewId, docType),
  crewPdfExists: (crewId, docType) => ipcRenderer.invoke('crew-pdf-exists', crewId, docType),
  deleteCrewPdf: (crewId, docType) => ipcRenderer.invoke('delete-crew-pdf', crewId, docType),
  deleteCrewDocuments: (crewId) => ipcRenderer.invoke('delete-crew-documents', crewId),
  pickCrewSignatureFile: () => ipcRenderer.invoke('pick-crew-signature-file'),
  saveCrewSignatureFromPath: (crewId, sourcePath) =>
    ipcRenderer.invoke('save-crew-signature-from-path', crewId, sourcePath),
  saveCrewSignatureBytes: (crewId, base64, fileName) =>
    ipcRenderer.invoke('save-crew-signature-bytes', crewId, base64, fileName),
  readCrewSignature: (crewId) => ipcRenderer.invoke('read-crew-signature', crewId),
  crewSignatureExists: (crewId) => ipcRenderer.invoke('crew-signature-exists', crewId),
  deleteCrewSignature: (crewId) => ipcRenderer.invoke('delete-crew-signature', crewId),
  pickShipAssetFile: () => ipcRenderer.invoke('pick-ship-asset-file'),
  saveShipAssetFromPath: (kind, sourcePath) =>
    ipcRenderer.invoke('save-ship-asset-from-path', kind, sourcePath),
  saveShipAssetBytes: (kind, base64, fileName) =>
    ipcRenderer.invoke('save-ship-asset-bytes', kind, base64, fileName),
  readShipAsset: (kind) => ipcRenderer.invoke('read-ship-asset', kind),
  deleteShipAsset: (kind) => ipcRenderer.invoke('delete-ship-asset', kind),
});
