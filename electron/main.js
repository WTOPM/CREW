const {
  app,
  BrowserWindow,
  ipcMain,
  dialog,
  protocol,
  net,
  shell,
  Tray,
  Menu,
  nativeImage,
  screen,
  globalShortcut,
} = require('electron');
const path = require('path');
const fs = require('fs');
const fsp = fs.promises;
const os = require('os');
const crypto = require('crypto');
const { pathToFileURL } = require('url');
const { execFile } = require('child_process');
const { promisify } = require('util');
const execFileAsync = promisify(execFile);

/** One CREW window per machine — second launch focuses the existing instance. */
const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
}

/**
 * In the packaged app the renderer is served over a custom privileged scheme
 * (app://) instead of file://. This is REQUIRED because the document templates
 * are loaded with fetch('/xxx.pdf'), and Chromium does not allow fetch() over
 * file://. The custom scheme behaves like http for the renderer.
 */
const APP_SCHEME = 'app';
const APP_ORIGIN = `${APP_SCHEME}://local`;

protocol.registerSchemesAsPrivileged([
  {
    scheme: APP_SCHEME,
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true },
  },
]);

function getRendererDir() {
  return path.join(__dirname, '..', 'dist', 'crew', 'browser');
}

function registerAppProtocol() {
  const root = path.normalize(getRendererDir());
  const rootWithSep = root.endsWith(path.sep) ? root : `${root}${path.sep}`;

  protocol.handle(APP_SCHEME, (request) => {
    const url = new URL(request.url);
    let rel = decodeURIComponent(url.pathname);
    if (!rel || rel === '/') {
      rel = 'index.html';
    } else {
      rel = rel.replace(/^\/+/, '');
      if (rel.endsWith('/')) rel += 'index.html';
    }

    let filePath = path.normalize(path.join(root, rel));
    const underRoot = filePath === root || filePath.startsWith(rootWithSep);
    if (!underRoot) {
      return new Response('Not found', { status: 404 });
    }

    if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
      filePath = path.join(filePath, 'index.html');
    }

    if (!fs.existsSync(filePath)) {
      // Do not SPA-fallback for static HTML forms or missing assets — only Angular routes.
      if (rel.startsWith('forms/') || /\.[a-z0-9]+$/i.test(rel)) {
        return new Response('Not found', { status: 404 });
      }
      return net.fetch(pathToFileURL(path.join(root, 'index.html')).toString());
    }

    return net.fetch(pathToFileURL(filePath).toString()).then(async (res) => {
      // HTML forms + their CSS/JS must not stick in Chromium cache across portable updates.
      if (!rel.startsWith('forms/')) return res;
      const headers = new Headers(res.headers);
      headers.set('Cache-Control', 'no-store, max-age=0');
      return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
    });
  });
}

const DATA_FILE = 'crew-data.json';
/** Local JSON copies kept only on full app quit (last N). */
const MAX_ON_CLOSE_BACKUPS = 5;
/** Rare safety copies (restore / shrink guard) — not routine autosaves. */
const MAX_SAFETY_BACKUPS = 5;
/**
 * Quit flush / on-close backup budgets.
 * Sync SMB I/O used to block the Electron main process so the timer never
 * fired and the exe stayed locked (could not replace after “close”).
 * Writes are async now; these caps still force a clean exit on a hung share.
 */
const QUIT_FLUSH_TIMEOUT_MS = 15_000;
const QUIT_BACKUP_TIMEOUT_MS = 8_000;
/** Absolute ceiling — always unload even if flush/backup never settles. */
const QUIT_HARD_EXIT_MS = 22_000;

/** Resolve with { timedOut } so hung network I/O cannot block forever. */
function raceTimeout(promise, ms) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };
    const timer = setTimeout(() => finish({ timedOut: true, value: undefined }), ms);
    Promise.resolve(promise).then(
      (value) => {
        clearTimeout(timer);
        finish({ timedOut: false, value });
      },
      (error) => {
        clearTimeout(timer);
        finish({ timedOut: false, value: undefined, error });
      },
    );
  });
}

/**
 * The folder that holds the .exe at runtime.
 * For a portable build, the exe is unpacked to a temp dir, so process.execPath
 * points there — PORTABLE_EXECUTABLE_DIR is the real folder the user double-clicked.
 */
function getExeDir() {
  const portableDir = process.env.PORTABLE_EXECUTABLE_DIR;
  if (portableDir) return portableDir;
  const portableFile = process.env.PORTABLE_EXECUTABLE_FILE;
  if (portableFile) return path.dirname(portableFile);
  return path.dirname(process.execPath);
}

function logDataPathDiagnostics(reason) {
  if (!app.isPackaged) return;
  try {
    const filePath = getDataFilePath();
    const lines = [
      `[${new Date().toISOString()}] ${reason}`,
      `execPath=${process.execPath}`,
      `PORTABLE_EXECUTABLE_DIR=${process.env.PORTABLE_EXECUTABLE_DIR || ''}`,
      `PORTABLE_EXECUTABLE_FILE=${process.env.PORTABLE_EXECUTABLE_FILE || ''}`,
      `exeDir=${getExeDir()}`,
      `dataDir=${getDataDir()}`,
      `dataFile=${filePath}`,
      `dataFileExists=${fs.existsSync(filePath)}`,
      '---',
    ];
    fs.appendFileSync(path.join(getExeDir(), 'crew-startup.log'), `${lines.join('\n')}\n`);
  } catch {
    /* ignore */
  }
}

/**
 * Where all app data lives. Resolution order (first match wins):
 *  1. CREW_DATA_DIR environment variable.
 *  2. A `data-path.txt` next to the exe whose first non-empty line is a folder
 *     path (may be a shared network path like \\\\SERVER\\share\\crew). This lets
 *     several PCs on the LAN point at one shared data folder without rebuilding.
 *  3. Default: a `data` folder next to the exe.
 */
function getDataDir() {
  if (!app.isPackaged) {
    return path.join(__dirname, '..', 'data');
  }
  if (process.env.CREW_DATA_DIR) {
    return process.env.CREW_DATA_DIR;
  }
  try {
    const cfg = path.join(getExeDir(), 'data-path.txt');
    if (fs.existsSync(cfg)) {
      const line = fs
        .readFileSync(cfg, 'utf-8')
        .split(/\r?\n/)
        .map((l) => l.trim())
        .find((l) => l && !l.startsWith('#'));
      if (line) return line;
    }
  } catch {
    /* fall through to default */
  }
  return path.join(getExeDir(), 'data');
}

function getDataPathConfigFile() {
  return path.join(getExeDir(), 'data-path.txt');
}

function getDefaultDataDir() {
  return path.join(getExeDir(), 'data');
}

function writeDataPathConfig(dataDir) {
  const dir = String(dataDir || '').trim();
  if (!dir) throw new Error('Empty data directory');
  invalidateDataFileCache();
  fs.writeFileSync(getDataPathConfigFile(), `${dir}\n`, 'utf-8');
}

function removeDataPathConfig() {
  const cfg = getDataPathConfigFile();
  invalidateDataFileCache();
  if (fs.existsSync(cfg)) {
    fs.unlinkSync(cfg);
  }
}

function validateDataFile(filePath) {
  if (!fs.existsSync(filePath)) {
    return { ok: false, error: `crew-data.json not found:\n${filePath}` };
  }
  try {
    JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    return { ok: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, error: `crew-data.json is invalid:\n${filePath}\n\n${msg}` };
  }
}

function getDataFilePath() {
  return path.join(getDataDir(), DATA_FILE);
}

function getDocumentsDir() {
  return path.join(getDataDir(), 'documents');
}

/** Local DEP REP workbook under the data folder (survives reopen; not the network share). */
function getDepRepLocalDir() {
  return path.join(getDataDir(), 'dep-rep');
}

function getDepRepLocalWorkbookPath() {
  return path.join(getDepRepLocalDir(), 'DEP REP.xlsx');
}

function getSignaturesDir() {
  return path.join(getDataDir(), 'signatures');
}

const CREW_SIGNATURE_EXTS = ['.png', '.jpg', '.jpeg', '.pdf'];

function findCrewSignaturePath(crewId) {
  const dir = getSignaturesDir();
  if (!fs.existsSync(dir)) return null;
  for (const ext of CREW_SIGNATURE_EXTS) {
    const p = path.join(dir, `${crewId}${ext}`);
    if (fs.existsSync(p)) return p;
  }
  return null;
}

function removeCrewSignatureFiles(crewId) {
  const dir = getSignaturesDir();
  if (!fs.existsSync(dir)) return;
  for (const ext of CREW_SIGNATURE_EXTS) {
    const p = path.join(dir, `${crewId}${ext}`);
    if (fs.existsSync(p)) fs.unlinkSync(p);
  }
}

function saveCrewSignatureFromPath(crewId, sourcePath) {
  ensureDataDir();
  const ext = path.extname(sourcePath).toLowerCase() || '.png';
  if (!CREW_SIGNATURE_EXTS.includes(ext)) {
    throw new Error('Unsupported file type');
  }
  const dir = getSignaturesDir();
  fs.mkdirSync(dir, { recursive: true });
  removeCrewSignatureFiles(crewId);
  const dest = path.join(dir, `${crewId}${ext}`);
  fs.copyFileSync(sourcePath, dest);
  return { fileName: path.basename(dest) };
}

function getAssetsDir() {
  return path.join(getDataDir(), 'assets');
}

const SHIP_ASSET_EXTS = ['.png', '.jpg', '.jpeg', '.pdf'];

function findShipAssetPath(kind) {
  const dir = getAssetsDir();
  if (!fs.existsSync(dir)) return null;
  for (const ext of SHIP_ASSET_EXTS) {
    const p = path.join(dir, `${kind}${ext}`);
    if (fs.existsSync(p)) return p;
  }
  return null;
}

function removeShipAssetFiles(kind) {
  const dir = getAssetsDir();
  if (!fs.existsSync(dir)) return;
  for (const ext of SHIP_ASSET_EXTS) {
    const p = path.join(dir, `${kind}${ext}`);
    if (fs.existsSync(p)) fs.unlinkSync(p);
  }
}

function saveShipAssetFromPath(kind, sourcePath) {
  ensureDataDir();
  const ext = path.extname(sourcePath).toLowerCase() || '.png';
  if (!SHIP_ASSET_EXTS.includes(ext)) {
    throw new Error('Unsupported file type');
  }
  const dir = getAssetsDir();
  fs.mkdirSync(dir, { recursive: true });
  removeShipAssetFiles(kind);
  const dest = path.join(dir, `${kind}${ext}`);
  fs.copyFileSync(sourcePath, dest);
  return { fileName: path.basename(dest) };
}

function crewDocPath(crewId, docType) {
  return path.join(getDocumentsDir(), crewId, `${docType}.pdf`);
}

function ensureDataDir() {
  const dir = getDataDir();
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

/**
 * In-memory snapshot of crew-data.json.
 * Avoids re-reading a multi‑MB file from a network share when mtime/size unchanged
 * (typical after our own write, or rapid save coalescing). Not a second thread —
 * I/O latency is the bottleneck, not CPU.
 */
let dataFileCache = {
  filePath: null,
  mtimeMs: 0,
  size: 0,
  data: null,
};

function invalidateDataFileCache() {
  dataFileCache = { filePath: null, mtimeMs: 0, size: 0, data: null };
}

function dataFileFingerprint(filePath) {
  if (!fs.existsSync(filePath)) return null;
  const st = fs.statSync(filePath);
  return { mtimeMs: st.mtimeMs, size: st.size };
}

/**
 * First complete top-level JSON value in `text` (string-aware brace match).
 * Used to recover when a shorter write left a stale tail on Windows/SMB.
 */
function extractFirstJsonValue(text) {
  const s = String(text ?? '');
  let depth = 0;
  let inStr = false;
  let esc = false;
  let end = -1;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (inStr) {
      if (esc) {
        esc = false;
        continue;
      }
      if (c === '\\') {
        esc = true;
        continue;
      }
      if (c === '"') {
        inStr = false;
        continue;
      }
      continue;
    }
    if (c === '"') {
      inStr = true;
      continue;
    }
    if (c === '{' || c === '[') depth += 1;
    else if (c === '}' || c === ']') {
      depth -= 1;
      if (depth === 0) {
        end = i;
        break;
      }
    }
  }
  if (end < 0) return null;
  return s.slice(0, end + 1);
}

function parseCrewDataJson(raw, filePath) {
  const text = String(raw ?? '');
  try {
    return { data: JSON.parse(text), repaired: false };
  } catch (err) {
    const prefix = extractFirstJsonValue(text);
    if (!prefix || prefix.length >= text.length) throw err;
    let data;
    try {
      data = JSON.parse(prefix);
    } catch {
      throw err;
    }
    // Persist the repaired blob so the next launch is clean.
    try {
      const bak = `${filePath}.corrupt-${Date.now()}.bak`;
      fs.copyFileSync(filePath, bak);
      fs.writeFileSync(filePath, prefix, 'utf-8');
      console.warn(
        `crew-data.json had trailing garbage after JSON; repaired (${text.length - prefix.length} bytes trimmed). Backup: ${bak}`,
      );
    } catch (writeErr) {
      console.warn('Could not rewrite repaired crew-data.json', writeErr);
    }
    return { data, repaired: true };
  }
}

function readDataFileCached() {
  ensureDataDir();
  const filePath = getDataFilePath();
  if (!fs.existsSync(filePath)) {
    invalidateDataFileCache();
    return null;
  }
  const fp = dataFileFingerprint(filePath);
  if (
    fp &&
    dataFileCache.filePath === filePath &&
    dataFileCache.data != null &&
    dataFileCache.mtimeMs === fp.mtimeMs &&
    dataFileCache.size === fp.size
  ) {
    return dataFileCache.data;
  }
  const raw = fs.readFileSync(filePath, 'utf-8');
  const { data: parsed, repaired } = parseCrewDataJson(raw, filePath);
  const nextFp = repaired ? dataFileFingerprint(filePath) : fp;
  dataFileCache = {
    filePath,
    mtimeMs: nextFp ? nextFp.mtimeMs : 0,
    size: nextFp ? nextFp.size : 0,
    data: parsed,
  };
  return parsed;
}

/** Serialize crew-data.json writers — overlapping Save/Quit/tray flushes must not race. */
let dataFileWriteLock = Promise.resolve();

/**
 * Async write so a hung SMB share cannot freeze the Electron main process
 * (sync writeFileSync blocked quit timers → zombie process locking the exe).
 */
async function writeDataFile(data) {
  const filePath = getDataFilePath();
  // Compact JSON — shared/network folders: pretty-print made multi‑MB saves much slower.
  const json = JSON.stringify(data);
  const expectedSize = Buffer.byteLength(json, 'utf-8');
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  await fsp.writeFile(tmp, json, 'utf-8');
  // Prefer rename (atomic on local NTFS). On Windows/SMB, rename-replace can leave a
  // longer stale tail — verify size and fall back to truncating overwrite.
  let replaced = false;
  try {
    await fsp.rename(tmp, filePath);
    replaced = true;
  } catch {
    /* fall through */
  }
  if (!replaced) {
    await fsp.writeFile(filePath, json, 'utf-8');
    try {
      await fsp.unlink(tmp);
    } catch {
      /* ignore */
    }
  } else {
    try {
      const st = await fsp.stat(filePath);
      if (st.size !== expectedSize) {
        // Stale tail after rename-replace (seen on some network shares).
        await fsp.writeFile(filePath, json, 'utf-8');
      }
    } catch {
      await fsp.writeFile(filePath, json, 'utf-8');
    }
  }
  const fp = dataFileFingerprint(filePath);
  dataFileCache = {
    filePath,
    mtimeMs: fp ? fp.mtimeMs : 0,
    size: fp ? fp.size : 0,
    data,
  };
}

function writeDataFileQueued(data) {
  const run = dataFileWriteLock.then(() => writeDataFile(data));
  dataFileWriteLock = run.catch(() => {});
  return run;
}

/** Per-computer JSON backups keyed by the active shared data folder path. */
function getMachineBackupsDir() {
  const key = crypto.createHash('sha256').update(getDataDir()).digest('hex').slice(0, 16);
  const dir = path.join(app.getPath('userData'), 'json-backups', key);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function backupTimestamp() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}-${pad(d.getMinutes())}-${pad(d.getSeconds())}`;
}

function listBackupFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.startsWith('crew-data-') && f.endsWith('.json'))
    .map((f) => {
      const fp = path.join(dir, f);
      const st = fs.statSync(fp);
      return { fileName: f, path: fp, size: st.size, modifiedAt: st.mtimeMs };
    });
}

function backupCategory(fileName) {
  if (fileName.endsWith('-on-close.json') || fileName.endsWith('-on-quit.json')) {
    return 'on-close';
  }
  if (fileName.endsWith('-on-tray.json')) {
    return 'on-tray';
  }
  if (fileName.includes('-pre-restore') || fileName.includes('-blocked-shrink')) {
    return 'safety';
  }
  if (
    fileName.includes('-pre-write') ||
    fileName === 'crew-data-pre-write-current-hour.json' ||
    fileName === 'crew-data-pre-write-previous-hour.json'
  ) {
    return 'pre-write';
  }
  return 'other';
}

function unlinkQuiet(filePath) {
  try {
    fs.unlinkSync(filePath);
  } catch {
    /* ignore */
  }
}

function pruneBackupsBySuffix(dir, suffix, maxCount) {
  const files = listBackupFiles(dir)
    .filter((f) => f.fileName.endsWith(suffix))
    .sort((a, b) => b.modifiedAt - a.modifiedAt);
  for (const file of files.slice(maxCount)) {
    unlinkQuiet(file.path);
  }
}

/** Drop legacy pre-write / tray autosaves; keep only the newest on-close copies. */
function pruneRoutineBackups(dir) {
  for (const file of listBackupFiles(dir)) {
    const cat = backupCategory(file.fileName);
    if (cat === 'pre-write' || cat === 'on-tray') {
      unlinkQuiet(file.path);
    }
  }
  unlinkQuiet(path.join(dir, '.pre-write-meta.json'));
  pruneBackupsBySuffix(dir, '-on-close.json', MAX_ON_CLOSE_BACKUPS);
  // Old -on-quit.json renamed to on-close; drop leftovers beyond the limit.
  const quitLegacy = listBackupFiles(dir)
    .filter((f) => f.fileName.endsWith('-on-quit.json'))
    .sort((a, b) => b.modifiedAt - a.modifiedAt);
  for (const file of quitLegacy) {
    unlinkQuiet(file.path);
  }
}

async function createTimedMachineJsonBackup(tag, maxCount) {
  const source = getDataFilePath();
  try {
    await fsp.access(source);
  } catch {
    return null;
  }
  const stat = await fsp.stat(source);
  if (stat.size < 4) return null;

  const dir = getMachineBackupsDir();
  const safeTag = String(tag || 'backup').replace(/[^a-z0-9-]/gi, '-');
  const dest = path.join(dir, `crew-data-${backupTimestamp()}-${safeTag}.json`);
  // Copy to local userData — source may be a slow network share.
  await fsp.copyFile(source, dest);
  pruneBackupsBySuffix(dir, `-${safeTag}.json`, maxCount);
  logDataPathDiagnostics(`backup:${safeTag} -> ${dest}`);
  return dest;
}

/**
 * Routine backup: only on full quit (`on-close`).
 * Safety tags still used for restore / shrink guard.
 */
async function createMachineJsonBackup(tag) {
  const source = getDataFilePath();
  try {
    await fsp.access(source);
  } catch {
    return null;
  }
  const stat = await fsp.stat(source);
  if (stat.size < 4) return null;

  if (tag === 'on-close' || tag === 'on-quit') {
    const dest = await createTimedMachineJsonBackup('on-close', MAX_ON_CLOSE_BACKUPS);
    pruneRoutineBackups(getMachineBackupsDir());
    return dest;
  }
  if (tag === 'pre-restore' || tag === 'blocked-shrink') {
    return createTimedMachineJsonBackup(tag, MAX_SAFETY_BACKUPS);
  }
  // Ignore pre-write / on-tray / unknown routine tags.
  return null;
}

function guardShrinkBeforeWrite(data) {
  const filePath = getDataFilePath();
  if (!fs.existsSync(filePath)) return;
  const oldStat = fs.statSync(filePath);
  const newJson = JSON.stringify(data);
  const newSize = Buffer.byteLength(newJson, 'utf-8');
  if (oldStat.size > 8192 && newSize < oldStat.size * 0.15) {
    void createMachineJsonBackup('blocked-shrink').catch((err) => {
      console.error('blocked-shrink backup failed', err);
    });
    throw new Error(
      `Refusing to save: new database (${newSize} bytes) is much smaller than the existing file (${oldStat.size} bytes). ` +
        'A safety backup was saved on this computer — open Settings → Data file → Backups to restore.',
    );
  }
}

/** Shared-folder signal: close every running CREW instance (for exe replace). */
const FORCE_QUIT_FILE = 'force-quit.json';
const FORCE_QUIT_TTL_MS = 120_000;

function getForceQuitPath() {
  return path.join(getDataDir(), FORCE_QUIT_FILE);
}

function readForceQuitSignal() {
  const filePath = getForceQuitPath();
  if (!fs.existsSync(filePath)) return null;
  try {
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    if (!raw || typeof raw.id !== 'string' || typeof raw.at !== 'number') return null;
    if (Date.now() - raw.at > FORCE_QUIT_TTL_MS) {
      try {
        fs.unlinkSync(filePath);
      } catch {
        /* ignore */
      }
      return null;
    }
    return {
      id: raw.id,
      at: raw.at,
      by: typeof raw.by === 'string' ? raw.by : '',
    };
  } catch {
    return null;
  }
}

function writeForceQuitSignal(by) {
  ensureDataDir();
  const signal = {
    id: crypto.randomUUID(),
    at: Date.now(),
    by: String(by || '').trim() || 'unknown',
  };
  fs.writeFileSync(getForceQuitPath(), JSON.stringify(signal, null, 2), 'utf-8');
  return signal;
}

/** Per-PC preferences (not in shared crew-data.json). */
const LOCAL_PREFS_FILE = 'local-prefs.json';

function getLocalPrefsPath() {
  return path.join(app.getPath('userData'), LOCAL_PREFS_FILE);
}

function readLocalPrefs() {
  try {
    const raw = fs.readFileSync(getLocalPrefsPath(), 'utf-8');
    const parsed = JSON.parse(raw);
    return {
      minimizeToTray: !!parsed.minimizeToTray,
      fuelVisibleColumns: Array.isArray(parsed.fuelVisibleColumns)
        ? parsed.fuelVisibleColumns.filter((c) => typeof c === 'string')
        : undefined,
      fuelHoursAsHm: parsed.fuelHoursAsHm === true,
      fuelShowUtc: parsed.fuelShowUtc === true,
      fuelUtcOffsetHours:
        typeof parsed.fuelUtcOffsetHours === 'number' && Number.isFinite(parsed.fuelUtcOffsetHours)
          ? parsed.fuelUtcOffsetHours
          : undefined,
      fuelActiveTab:
        parsed.fuelActiveTab === 'edit'
          ? 'edit'
          : parsed.fuelActiveTab === 'view' || parsed.fuelActiveTab === 'cyl'
            ? 'view'
            : undefined,
      fuelTabPrefs:
        parsed.fuelTabPrefs && typeof parsed.fuelTabPrefs === 'object'
          ? parsed.fuelTabPrefs
          : undefined,
      fuelDisplayPresets: Array.isArray(parsed.fuelDisplayPresets)
        ? parsed.fuelDisplayPresets
        : undefined,
    };
  } catch {
    return { minimizeToTray: false };
  }
}

function writeLocalPrefs(prefs) {
  const dir = path.dirname(getLocalPrefsPath());
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(getLocalPrefsPath(), JSON.stringify(prefs, null, 2), 'utf-8');
}

let mainWindow = null;
let tray = null;
let appIsQuitting = false;
let quitBackupDone = false;
let quitBackupInFlight = false;
let minimizeToTrayEnabled = false;

/**
 * Ask the Angular app to flush pending RAM edits to crew-data.json before we
 * copy the on-close backup. Window may already be hidden (tray Quit).
 */
function requestRendererFlushForQuit() {
  return new Promise((resolve) => {
    const win = mainWindow;
    if (!win || win.isDestroyed() || !win.webContents || win.webContents.isDestroyed()) {
      resolve();
      return;
    }
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      ipcMain.removeListener('app-prepare-quit-done', onDone);
      resolve();
    };
    const onDone = () => finish();
    const timer = setTimeout(finish, QUIT_FLUSH_TIMEOUT_MS);
    ipcMain.once('app-prepare-quit-done', onDone);
    try {
      win.webContents.send('app-prepare-quit');
    } catch {
      finish();
    }
  });
}
/** Independent always-on-top GPS editor (not parented to main). */
let gpsFloatWindow = null;
let gpsFloatOwnerWebContentsId = null;
let gpsFloatPendingInit = null;

function getTrayIcon() {
  const iconPath = path.join(__dirname, 'icon.ico');
  if (fs.existsSync(iconPath)) {
    return nativeImage.createFromPath(iconPath);
  }
  const pngPath = path.join(__dirname, 'icon.png');
  if (fs.existsSync(pngPath)) {
    return nativeImage.createFromPath(pngPath);
  }
  return nativeImage.createEmpty();
}

function ensureTray() {
  if (tray) return;
  const icon = getTrayIcon();
  tray = new Tray(icon);
  tray.setToolTip('CREW Documents');
  const menu = Menu.buildFromTemplate([
    {
      label: 'Show CREW Documents',
      click: () => showMainWindowFromTray(),
    },
    { type: 'separator' },
    {
      label: 'Quit',
      click: () => {
        appIsQuitting = true;
        app.quit();
      },
    },
  ]);
  tray.setContextMenu(menu);
  tray.on('double-click', () => showMainWindowFromTray());
  if (process.platform === 'win32') {
    tray.on('click', () => showMainWindowFromTray());
  }
}

function destroyTray() {
  if (!tray) return;
  tray.destroy();
  tray = null;
}

function applyMinimizeToTrayPref(enabled) {
  minimizeToTrayEnabled = !!enabled;
  if (minimizeToTrayEnabled) {
    ensureTray();
  } else {
    destroyTray();
  }
}

function hideMainWindowToTray() {
  if (!mainWindow || !minimizeToTrayEnabled) return;
  // Flush RAM → crew-data.json so Settings drafts / ship edits are not lost
  // when the window is only hidden (no on-close JSON backup here — Quit only).
  const win = mainWindow;
  void requestRendererFlushForQuit()
    .catch(() => {})
    .finally(() => {
      if (!win || win.isDestroyed()) return;
      win.hide();
      notifyMainWindowActive(win);
    });
}

function showMainWindowFromTray() {
  if (!mainWindow) return;
  const wasHidden = !mainWindow.isVisible();
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
  if (wasHidden) {
    mainWindow.webContents.send('app-restored-from-tray');
  }
}

function notifyMainWindowActive(win = mainWindow) {
  if (!win || win.isDestroyed()) return;
  const active = win.isVisible() && !win.isMinimized() && win.isFocused();
  win.webContents.send('app-window-active', active);
}

function attachTrayWindowHandlers(win) {
  // Minimize (-) stays a normal taskbar minimize. Only Close (X) hides to tray.
  win.on('minimize', () => notifyMainWindowActive(win));

  win.on('close', (event) => {
    if (!minimizeToTrayEnabled || appIsQuitting) return;
    event.preventDefault();
    hideMainWindowToTray();
  });

  win.on('restore', () => notifyMainWindowActive(win));
  win.on('show', () => notifyMainWindowActive(win));
  win.on('hide', () => notifyMainWindowActive(win));
  win.on('focus', () => notifyMainWindowActive(win));
  win.on('blur', () => notifyMainWindowActive(win));
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 900,
    minHeight: 600,
    icon: path.join(__dirname, 'icon.ico'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  // No File/Edit/View/Window bar — app uses its own UI (dev + packaged).
  win.setMenu(null);
  win.setMenuBarVisibility(false);

  mainWindow = win;
  attachTrayWindowHandlers(win);
  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null;
  });

  // Launch maximized (fills the screen, keeps the taskbar).
  win.maximize();

  // Open the generated-document preview windows maximized too.
  win.webContents.setWindowOpenHandler(() => ({ action: 'allow' }));
  win.webContents.on('did-create-window', (childWindow) => {
    childWindow.maximize();
    childWindow.setMenu(null);
    childWindow.setMenuBarVisibility(false);
    childWindow.autoHideMenuBar = true;
  });

  if (app.isPackaged) {
    win.loadURL(`${APP_ORIGIN}/index.html`);
  } else {
    win.loadURL('http://localhost:4200');
  }
}

function getAppOrigin() {
  return app.isPackaged ? APP_ORIGIN : 'http://localhost:4200';
}

/** Poll hidden capture window until the HTML form sets window.__pdfReady. */
async function waitForHtmlFormPdfReady(webContents, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const ready = await webContents.executeJavaScript('Boolean(window.__pdfReady)');
      if (ready) return;
    } catch {
      /* page still loading */
    }
    await new Promise((resolve) => setTimeout(resolve, 80));
  }
  throw new Error('HTML form failed to render for PDF export');
}

/** A4 at 96 CSS dpi — matches mm page roots in form CSS. */
const HTML_FORM_PDF_A4_PX = { width: 794, height: 1123 };

/**
 * Chromium printToPDF — vector text/lines (not html2canvas raster).
 * Snapshot is injected via sessionStorage on the app origin before loading the form.
 */
ipcMain.handle('capture-html-form-pdf', async (_event, relativeUrl, snapshot, captureOpts = {}) => {
  const landscape = !!captureOpts.landscape;
  const origin = getAppOrigin();
  const urlObj = new URL(relativeUrl.startsWith('/') ? relativeUrl : `/${relativeUrl}`, `${origin}/`);
  urlObj.searchParams.set('pdfExport', '1');
  urlObj.searchParams.set('pdfData', '1');
  const formUrl = urlObj.toString();
  const snapshotJson = JSON.stringify(snapshot ?? {});
  const storageKey = 'crew-html-form-pdf-snapshot';
  const winWidth = landscape ? HTML_FORM_PDF_A4_PX.height : HTML_FORM_PDF_A4_PX.width;
  const winHeight = landscape ? HTML_FORM_PDF_A4_PX.width : HTML_FORM_PDF_A4_PX.height;

  const win = new BrowserWindow({
    show: false,
    width: winWidth,
    height: winHeight,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  try {
    await win.loadURL(`${origin}/`);
    await win.webContents.executeJavaScript(
      `sessionStorage.setItem(${JSON.stringify(storageKey)}, ${JSON.stringify(snapshotJson)});`,
    );

    await win.loadURL(formUrl);
    await waitForHtmlFormPdfReady(win.webContents);

    const wc = win.webContents;
    await wc.executeJavaScript(`
      if (window.CrewHtmlFormPdfSnapshot?.prepForPrint) {
        window.CrewHtmlFormPdfSnapshot.prepForPrint();
      }
    `);
    await new Promise((resolve) => setTimeout(resolve, 150));
    // Second pass after layout settles — clamp stamp/sig to the signature footer.
    await wc.executeJavaScript(`
      if (window.CrewHtmlFormPdfSnapshot?.pullOverlaysToFooter) {
        window.CrewHtmlFormPdfSnapshot.pullOverlaysToFooter();
      }
    `);
    await new Promise((resolve) => setTimeout(resolve, 50));

    const pageCount = await wc.executeJavaScript(`
      window.CrewHtmlFormPdfSnapshot?.countPdfPages
        ? window.CrewHtmlFormPdfSnapshot.countPdfPages()
        : 1
    `);

    const pdfBuffer = await wc.printToPDF({
      printBackground: true,
      preferCSSPageSize: true,
      margins: { marginType: 'none' },
      pageSize: 'A4',
      landscape,
      pageRanges: `1-${pageCount}`,
    });

    return pdfBuffer.toString('base64');
  } finally {
    if (!win.isDestroyed()) win.destroy();
  }
});

ipcMain.handle('read-data', () => {
  const filePath = getDataFilePath();
  try {
    const data = readDataFileCached();
    if (data == null) {
      logDataPathDiagnostics('read-data: missing crew-data.json');
      return null;
    }
    return data;
  } catch (err) {
    invalidateDataFileCache();
    const msg = err instanceof Error ? err.message : String(err);
    logDataPathDiagnostics(`read-data: parse error (${msg})`);
    throw new Error(`Cannot read data file (${filePath}): ${msg}`);
  }
});

ipcMain.handle('write-data', async (_event, data) => {
  ensureDataDir();
  guardShrinkBeforeWrite(data);
  await writeDataFileQueued(data);
});

ipcMain.handle('get-data-path', () => getDataFilePath());

ipcMain.handle('get-data-path-debug', () => ({
  execPath: process.execPath,
  exeDir: getExeDir(),
  dataDir: getDataDir(),
  dataFile: getDataFilePath(),
  dataFileExists: fs.existsSync(getDataFilePath()),
  dataPathConfigFile: getDataPathConfigFile(),
  dataPathConfigExists: fs.existsSync(getDataPathConfigFile()),
  defaultDataDir: getDefaultDataDir(),
  portableExecutableDir: process.env.PORTABLE_EXECUTABLE_DIR || null,
  portableExecutableFile: process.env.PORTABLE_EXECUTABLE_FILE || null,
}));

ipcMain.handle('pick-data-directory', async () => {
  const win = BrowserWindow.getFocusedWindow();
  const { canceled, filePaths } = await dialog.showOpenDialog(win ?? undefined, {
    title: 'Select folder containing crew-data.json',
    properties: ['openDirectory'],
  });
  if (canceled || !filePaths?.[0]) return null;
  return filePaths[0];
});

ipcMain.handle('set-data-directory', (_event, dirPath) => {
  try {
    const dir = String(dirPath || '').trim();
    if (!dir) return { ok: false, error: 'No folder selected' };
    if (!fs.existsSync(dir)) {
      return { ok: false, error: `Folder not found:\n${dir}` };
    }
    const filePath = path.join(dir, DATA_FILE);
    const check = validateDataFile(filePath);
    if (!check.ok) return check;
    writeDataPathConfig(dir);
    logDataPathDiagnostics('set-data-directory');
    return { ok: true, dataDir: dir, dataFile: filePath };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, error: msg };
  }
});

ipcMain.handle('create-new-data-store', () => {
  try {
    removeDataPathConfig();
    const dir = getDefaultDataDir();
    fs.mkdirSync(dir, { recursive: true });
    const filePath = path.join(dir, DATA_FILE);
    if (fs.existsSync(filePath)) {
      return {
        ok: false,
        error:
          `crew-data.json already exists:\n${filePath}\n\n` +
          'Use "Open existing folder" to use it, or delete/rename the file first.',
      };
    }
    logDataPathDiagnostics('create-new-data-store');
    return { ok: true, dataDir: dir, dataFile: filePath };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, error: msg };
  }
});

ipcMain.handle('list-json-backups', () => {
  const dir = getMachineBackupsDir();
  if (!fs.existsSync(dir)) {
    return { backupsDir: dir, dataFile: getDataFilePath(), backups: [] };
  }
  pruneRoutineBackups(dir);
  const backups = listBackupFiles(dir)
    .map((f) => ({
      fileName: f.fileName,
      size: f.size,
      modifiedAt: f.modifiedAt,
      category: backupCategory(f.fileName),
    }))
    .sort((a, b) => b.modifiedAt - a.modifiedAt);
  return { backupsDir: dir, dataFile: getDataFilePath(), backups };
});

ipcMain.handle('restore-json-backup', async (_event, fileName) => {
  try {
    const dir = getMachineBackupsDir();
    const safe = path.basename(String(fileName || ''));
    const src = path.join(dir, safe);
    if (!safe.startsWith('crew-data-') || !safe.endsWith('.json')) {
      return { ok: false, error: 'Invalid backup file name' };
    }
    if (!fs.existsSync(src)) {
      return { ok: false, error: 'Backup not found on this computer' };
    }
    let parsed;
    try {
      parsed = JSON.parse(fs.readFileSync(src, 'utf-8'));
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return { ok: false, error: `Backup is not valid JSON: ${msg}` };
    }
    if (!parsed || typeof parsed !== 'object') {
      return { ok: false, error: 'Backup is empty or invalid' };
    }
    ensureDataDir();
    await createMachineJsonBackup('pre-restore');
    await writeDataFile(parsed);
    return { ok: true, dataFile: getDataFilePath(), restoredFrom: safe };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, error: msg };
  }
});

ipcMain.handle('open-json-backups-folder', async () => {
  const dir = getMachineBackupsDir();
  const err = await shell.openPath(dir);
  return err ? { ok: false, error: err } : { ok: true, path: dir };
});

ipcMain.handle('pick-directory', async (_event, defaultPath) => {
  const win = BrowserWindow.getFocusedWindow();
  const opts = {
    title: 'Select output folder',
    properties: ['openDirectory', 'createDirectory'],
  };
  const start = String(defaultPath || '').trim();
  if (start && fs.existsSync(start)) {
    opts.defaultPath = start;
  }
  const { canceled, filePaths } = await dialog.showOpenDialog(win ?? undefined, opts);
  if (canceled || !filePaths?.[0]) return null;
  return filePaths[0];
});

ipcMain.handle('open-directory', async (_event, dirPath) => {
  const p = String(dirPath || '').trim();
  if (!p) return { ok: false, error: 'empty path' };
  if (!fs.existsSync(p)) return { ok: false, error: 'path not found' };
  const err = await shell.openPath(p);
  return err ? { ok: false, error: err } : { ok: true };
});

ipcMain.handle('open-temp-file', async (_event, fileName, base64) => {
  const safeName = path.basename(String(fileName || 'export.xlsx'));
  const p = path.join(app.getPath('temp'), safeName);
  try {
    fs.writeFileSync(p, Buffer.from(String(base64 || ''), 'base64'));
    const err = await shell.openPath(p);
    return err ? { ok: false, error: err } : { ok: true, path: p };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
});

/**
 * Put a real file on the Windows clipboard (CF_HDROP) so Explorer paste drops the file.
 * Electron's clipboard.writeBuffer cannot register standard CF_HDROP — use PowerShell.
 */
async function copyFilePathToOsClipboard(filePath) {
  const p = path.resolve(String(filePath || '').trim());
  if (!p) return { ok: false, error: 'Empty path' };
  if (!fs.existsSync(p)) return { ok: false, error: 'File not found' };
  if (process.platform !== 'win32') {
    return { ok: false, error: 'File clipboard copy is only supported on Windows' };
  }
  const escaped = p.replace(/'/g, "''");
  try {
    await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', `Set-Clipboard -LiteralPath '${escaped}'`],
      { windowsHide: true, timeout: 20000 },
    );
    return { ok: true, path: p };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

/** Write bytes under a chosen file name in temp, then put that file on the OS clipboard. */
ipcMain.handle('copy-bytes-to-clipboard-as', async (_event, fileName, base64) => {
  const safeName = path
    .basename(String(fileName || 'file.xlsx'))
    .replace(/[<>:"/\\|?*\x00-\x1f]+/g, '_')
    .trim();
  if (!safeName) return { ok: false, error: 'Invalid file name' };
  const dir = path.join(app.getPath('temp'), 'crew-clipboard');
  try {
    await fsp.mkdir(dir, { recursive: true });
    const dest = path.join(dir, safeName);
    await fsp.writeFile(dest, Buffer.from(String(base64 || ''), 'base64'));
    return copyFilePathToOsClipboard(dest);
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
});

ipcMain.handle('copy-file-to-clipboard', async (_event, filePath) => {
  return copyFilePathToOsClipboard(filePath);
});

ipcMain.handle('list-directories', (_event, input) => {
  try {
    const raw = String(input || '').trim();
    if (raw.length < 2) return [];
    let baseDir;
    let prefix;
    if (raw.endsWith('\\') || raw.endsWith('/')) {
      baseDir = raw;
      prefix = '';
    } else {
      baseDir = path.dirname(raw);
      prefix = path.basename(raw).toLowerCase();
    }
    const entries = fs.readdirSync(baseDir, { withFileTypes: true });
    return entries
      .filter((e) => e.isDirectory() && e.name.toLowerCase().startsWith(prefix))
      .slice(0, 20)
      .map((e) => path.join(baseDir, e.name));
  } catch {
    return [];
  }
});

ipcMain.handle('list-printers', async () => {
  const win = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0];
  if (!win) return [];
  try {
    const printers = await win.webContents.getPrintersAsync();
    return printers.map((p) => ({
      name: p.name,
      displayName: p.displayName || p.name,
      isDefault: !!p.isDefault,
    }));
  } catch {
    return [];
  }
});

ipcMain.handle('print-pdf', (_event, base64, copies, deviceName) => {
  return new Promise((resolve) => {
    const os = require('os');
    const tmpFile = path.join(os.tmpdir(), `crew-print-${Date.now()}-${Math.random().toString(36).slice(2)}.pdf`);
    try {
      fs.writeFileSync(tmpFile, Buffer.from(base64, 'base64'));
    } catch (err) {
      resolve({ ok: false, error: String(err) });
      return;
    }

    const printWin = new BrowserWindow({ show: false, webPreferences: { sandbox: true } });
    let settled = false;
    const cleanup = () => {
      try { if (!printWin.isDestroyed()) printWin.destroy(); } catch {}
      try { fs.unlinkSync(tmpFile); } catch {}
    };
    const finish = (result) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(result);
    };

    printWin.webContents.on('did-finish-load', () => {
      // Give the embedded PDF viewer a moment to lay out before printing.
      setTimeout(() => {
        const options = {
          silent: true,
          printBackground: true,
          copies: Math.max(1, Number(copies) || 1),
        };
        if (deviceName) options.deviceName = deviceName;
        try {
          printWin.webContents.print(options, (success, failureReason) => {
            finish({ ok: success, error: success ? undefined : failureReason });
          });
        } catch (err) {
          finish({ ok: false, error: String(err) });
        }
      }, 600);
    });
    printWin.webContents.on('did-fail-load', (_e, _code, desc) => finish({ ok: false, error: desc }));
    setTimeout(() => finish({ ok: false, error: 'Print timed out' }), 20000);

    printWin.loadURL(pathToFileURL(tmpFile).toString());
  });
});

ipcMain.handle('pdf-exists', (_event, dirPath, fileName) => {
  try {
    const safeName = path.basename(String(fileName || ''));
    return fs.existsSync(path.join(String(dirPath || ''), safeName));
  } catch {
    return false;
  }
});

ipcMain.handle('save-pdf-to-path', (_event, dirPath, fileName, base64) => {
  if (!dirPath) throw new Error('No output folder selected');
  const safeName = path.basename(String(fileName || 'document.pdf'));
  fs.mkdirSync(dirPath, { recursive: true });
  const fullPath = path.join(dirPath, safeName);
  fs.writeFileSync(fullPath, Buffer.from(base64, 'base64'));
  return { fullPath };
});

ipcMain.handle('pick-pdf-file', async (_event, defaultPath) => {
  const win = BrowserWindow.getFocusedWindow();
  const opts = {
    title: 'Select PDF document',
    filters: [{ name: 'PDF', extensions: ['pdf'] }],
    properties: ['openFile'],
  };
  const hint = String(defaultPath || '').trim();
  if (hint) {
    try {
      if (fs.existsSync(hint)) {
        opts.defaultPath = hint;
      } else {
        const dir = path.dirname(hint);
        if (dir && dir !== '.' && fs.existsSync(dir)) opts.defaultPath = dir;
        else opts.defaultPath = hint;
      }
    } catch {
      opts.defaultPath = hint;
    }
  }
  const { canceled, filePaths } = await dialog.showOpenDialog(win ?? undefined, opts);
  if (canceled || !filePaths?.[0]) return null;
  return filePaths[0];
});

ipcMain.handle('path-exists', (_event, filePath) => {
  const p = String(filePath || '').trim();
  if (!p || !path.isAbsolute(p)) return false;
  try {
    return fs.existsSync(p);
  } catch {
    return false;
  }
});

ipcMain.handle('open-file-path', async (_event, filePath) => {
  const p = String(filePath || '').trim();
  if (!p) return { ok: false, error: 'Empty path' };
  if (!path.isAbsolute(p)) return { ok: false, error: 'Path must be absolute' };
  if (!fs.existsSync(p)) return { ok: false, error: 'File not found' };
  const err = await shell.openPath(p);
  return err ? { ok: false, error: err } : { ok: true };
});

/** Rename a file/folder path (same-volume). Returns { ok, error? }. */
ipcMain.handle('rename-path', async (_event, fromPath, toPath) => {
  try {
    const from = normalizeFsPath(fromPath);
    const to = normalizeFsPath(toPath);
    if (!from || !to) return { ok: false, error: 'Missing path' };
    if (from === to) return { ok: true };
    if (!fs.existsSync(from)) return { ok: false, error: 'Source not found' };
    if (fs.existsSync(to)) return { ok: false, error: 'Target already exists' };
    await fsp.rename(from, to);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
});

/** List Excel workbook names in a folder (.xlsx / .xlsm only; skip Excel lock ~$ files). */
ipcMain.handle('list-subdirectories', (_event, dirPath) => {
  try {
    const dir = String(dirPath || '').trim();
    if (!dir || !fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) return [];
    return fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((e) => e.isDirectory() && !e.name.startsWith('.'))
      .map((e) => e.name)
      .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
  } catch {
    return [];
  }
});

ipcMain.handle('list-folder-files', (_event, dirPath) => {
  try {
    const dir = String(dirPath || '').trim();
    if (!dir || !fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) return [];
    return fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((e) => e.isFile() && !e.name.startsWith('.') && !e.name.startsWith('~$'))
      .map((e) => e.name)
      .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
  } catch {
    return [];
  }
});

ipcMain.handle('ensure-directory', (_event, dirPath) => {
  try {
    const dir = String(dirPath || '').trim();
    if (!dir) return { ok: false, error: 'Empty folder' };
    fs.mkdirSync(dir, { recursive: true });
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
});

ipcMain.handle('list-excel-files', (_event, dirPath) => {
  try {
    const dir = String(dirPath || '').trim();
    if (!dir || !fs.existsSync(dir)) return [];
    const st = fs.statSync(dir);
    if (!st.isDirectory()) return [];
    return fs
      .readdirSync(dir, { withFileTypes: true })
      .filter(
        (e) =>
          e.isFile() &&
          /\.(xlsx|xlsm)$/i.test(e.name) &&
          !e.name.startsWith('~$') &&
          !e.name.startsWith('.'),
      )
      .map((e) => e.name)
      .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
  } catch {
    return [];
  }
});

ipcMain.handle('pick-excel-file', async (_event, defaultPath) => {
  const win = BrowserWindow.getFocusedWindow();
  const opts = {
    title: 'Select Excel file',
    filters: [{ name: 'Excel', extensions: ['xlsx', 'xlsm'] }],
    properties: ['openFile'],
  };
  const hint = String(defaultPath || '').trim();
  if (hint) {
    // Open the dialog in the folder of the last known file (critical for network shares).
    try {
      if (fs.existsSync(hint)) {
        opts.defaultPath = hint;
      } else {
        const dir = path.dirname(hint);
        if (dir && dir !== '.' && fs.existsSync(dir)) opts.defaultPath = dir;
        else opts.defaultPath = hint;
      }
    } catch {
      opts.defaultPath = hint;
    }
  }
  const { canceled, filePaths } = await dialog.showOpenDialog(win ?? undefined, opts);
  if (canceled || !filePaths?.[0]) return null;
  return filePaths[0];
});

ipcMain.handle('pick-save-excel-file', async (_event, defaultPath) => {
  const win = BrowserWindow.getFocusedWindow();
  const opts = {
    title: 'Save Excel file',
    filters: [{ name: 'Excel', extensions: ['xlsx'] }],
  };
  const hint = String(defaultPath || '').trim();
  if (hint) {
    try {
      opts.defaultPath = hint.toLowerCase().endsWith('.xlsx') ? hint : `${hint}.xlsx`;
    } catch {
      opts.defaultPath = hint;
    }
  }
  const { canceled, filePath } = await dialog.showSaveDialog(win ?? undefined, opts);
  if (canceled || !filePath) return null;
  return filePath.toLowerCase().endsWith('.xlsx') ? filePath : `${filePath}.xlsx`;
});

ipcMain.handle('pick-save-docx-file', async (_event, defaultPath) => {
  const win = BrowserWindow.getFocusedWindow();
  const opts = {
    title: 'Save Word document',
    filters: [{ name: 'Word', extensions: ['docx'] }],
  };
  const hint = String(defaultPath || '').trim();
  if (hint) {
    try {
      opts.defaultPath = hint.toLowerCase().endsWith('.docx') ? hint : `${hint}.docx`;
    } catch {
      opts.defaultPath = hint;
    }
  }
  const { canceled, filePath } = await dialog.showSaveDialog(win ?? undefined, opts);
  if (canceled || !filePath) return null;
  return filePath.toLowerCase().endsWith('.docx') ? filePath : `${filePath}.docx`;
});

function normalizeFsPath(filePath) {
  const raw = String(filePath || '').trim();
  if (!raw) return '';
  try {
    return path.normalize(raw);
  } catch {
    return raw;
  }
}

function isUncPath(p) {
  return p.startsWith('\\\\') || p.startsWith('//');
}

function fsRetryCount(p) {
  if (isUncPath(p)) return 3;
  // Mapped drives (Z:\) often look local but drop after sleep/VPN.
  if (/^[A-Za-z]:[\\/]/.test(p)) return 2;
  return 1;
}

function sleepMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function formatFsReadError(p, errMsg) {
  const base = errMsg || 'Could not read file';
  if (isUncPath(p)) {
    return `${base} — network share may be offline. Reconnect or use Browse.`;
  }
  if (/^[A-Za-z]:[\\/]/.test(p)) {
    return `${base} — if this is a mapped network drive, reconnect it or use Browse.`;
  }
  return base;
}

ipcMain.handle('read-file-base64', async (_event, filePath) => {
  const p = normalizeFsPath(filePath);
  if (!p) return { ok: false, error: 'Empty path' };

  const attempts = fsRetryCount(p);
  let lastError = 'Could not read file';
  for (let i = 0; i < attempts; i++) {
    try {
      if (!fs.existsSync(p)) {
        lastError = 'File not found';
        if (i < attempts - 1) {
          await sleepMs(350 * (i + 1));
          continue;
        }
        return { ok: false, error: formatFsReadError(p, lastError) };
      }
      const base64 = fs.readFileSync(p).toString('base64');
      return { ok: true, base64 };
    } catch (err) {
      lastError = err?.message || 'Could not read file';
      const code = err?.code || '';
      const retryable =
        code === 'ENOENT' ||
        code === 'EACCES' ||
        code === 'EPERM' ||
        code === 'UNKNOWN' ||
        code === 'EBUSY';
      if (retryable && i < attempts - 1) {
        await sleepMs(350 * (i + 1));
        continue;
      }
      return { ok: false, error: formatFsReadError(p, lastError) };
    }
  }
  return { ok: false, error: formatFsReadError(p, lastError) };
});

ipcMain.handle('write-file-base64', async (_event, filePath, base64) => {
  const p = normalizeFsPath(filePath);
  if (!p) return { ok: false, error: 'Empty path' };
  if (!path.isAbsolute(p)) return { ok: false, error: 'Path must be absolute' };

  const attempts = fsRetryCount(p);
  let lastError = 'Could not write file';
  for (let i = 0; i < attempts; i++) {
    try {
      const dir = path.dirname(p);
      if (!fs.existsSync(dir)) {
        lastError = 'Folder not found';
        if (i < attempts - 1) {
          await sleepMs(350 * (i + 1));
          continue;
        }
        return { ok: false, error: formatFsReadError(p, lastError) };
      }
      fs.writeFileSync(p, Buffer.from(String(base64 || ''), 'base64'));
      return { ok: true };
    } catch (err) {
      lastError = err?.message || 'Could not write file';
      const code = err?.code || '';
      const retryable =
        code === 'ENOENT' ||
        code === 'EACCES' ||
        code === 'EPERM' ||
        code === 'UNKNOWN' ||
        code === 'EBUSY';
      if (retryable && i < attempts - 1) {
        await sleepMs(350 * (i + 1));
        continue;
      }
      return { ok: false, error: formatFsReadError(p, lastError) };
    }
  }
  return { ok: false, error: formatFsReadError(p, lastError) };
});

/**
 * Ensure data/dep-rep/DEP REP.xlsx exists.
 * If sourcePath is given and readable, copy it into the local data folder
 * (Load from file / pick → always work against the local copy afterwards).
 */
ipcMain.handle('ensure-dep-rep-local', async (_event, sourcePath) => {
  try {
    ensureDataDir();
    const dir = getDepRepLocalDir();
    fs.mkdirSync(dir, { recursive: true });
    const local = getDepRepLocalWorkbookPath();
    const src = String(sourcePath || '').trim();
    const srcAbs = src && path.isAbsolute(src) ? path.normalize(src) : '';
    const localAbs = path.normalize(local);

    if (srcAbs && fs.existsSync(srcAbs) && srcAbs.toLowerCase() !== localAbs.toLowerCase()) {
      await fsp.copyFile(srcAbs, local);
    } else if (!fs.existsSync(local) && srcAbs && fs.existsSync(srcAbs)) {
      await fsp.copyFile(srcAbs, local);
    }

    if (!fs.existsSync(local)) {
      return {
        ok: false,
        error:
          'No local DEP REP.xlsx yet. Use Load from file / choose an Excel workbook once — it will be copied into the data folder.',
        path: local,
      };
    }
    return { ok: true, path: local };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, error: msg || 'Could not prepare local DEP REP.xlsx' };
  }
});

ipcMain.handle('get-dep-rep-local-path', () => getDepRepLocalWorkbookPath());

/**
 * DEP REP.xlsx: identical Worksheet.Copy via Excel COM (keeps Tables + ship drawing),
 * then fill data cells only. Never touch density K:L. Requires desktop Excel.
 */
ipcMain.handle('write-dep-rep-sheet', async (_event, filePath, payload) => {
  const { spawnSync } = require('child_process');
  try {
    const p = String(filePath || '').trim();
    if (!p) return { ok: false, error: 'Empty path' };
    if (!path.isAbsolute(p)) return { ok: false, error: 'Path must be absolute' };
    if (!fs.existsSync(p)) return { ok: false, error: 'File not found' };
    if (!payload || typeof payload !== 'object') {
      return { ok: false, error: 'Missing write payload' };
    }
    const sheetName = String(payload.sheetName || '').trim();
    if (!sheetName) return { ok: false, error: 'Sheet name is empty' };
    const updates = Array.isArray(payload.updates) ? payload.updates : [];

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'crew-dep-rep-'));
    const payloadPath = path.join(tmpDir, 'payload.json');
    const scriptPath = path.join(tmpDir, 'write-dep-rep.ps1');
    fs.writeFileSync(
      payloadPath,
      JSON.stringify({ sheetName, updates }),
      'utf8',
    );
    fs.writeFileSync(
      scriptPath,
      [
        'param([string]$WorkbookPath, [string]$PayloadPath)',
        "$ErrorActionPreference = 'Stop'",
        '$raw = Get-Content -LiteralPath $PayloadPath -Raw -Encoding UTF8',
        '$payload = $raw | ConvertFrom-Json',
        '$sheetName = [string]$payload.sheetName',
        '$excel = $null',
        '$wb = $null',
        'try {',
        '  $excel = New-Object -ComObject Excel.Application',
        '  $excel.Visible = $false',
        '  $excel.DisplayAlerts = $false',
        '  $excel.ScreenUpdating = $false',
        '  $wb = $excel.Workbooks.Open($WorkbookPath, 0, $false)',
        '  $existing = $null',
        '  foreach ($s in @($wb.Worksheets)) {',
        '    if ($s.Name -eq $sheetName) { $existing = $s; break }',
        '  }',
        '  $created = $false',
        '  if ($null -ne $existing) {',
        '    $ws = $existing',
        '  } else {',
        '    $template = $wb.Worksheets.Item(1)',
        '    # Identical clone: cells, Excel Tables (density), pictures (ship drawing)',
        '    $template.Copy($template) | Out-Null',
        '    $ws = $wb.Worksheets.Item(1)',
        '    $ws.Name = $sheetName',
        '    $created = $true',
        '  }',
        '  if ($ws.Index -ne 1) { $ws.Move($wb.Worksheets.Item(1)) | Out-Null }',
        '  foreach ($u in @($payload.updates)) {',
        '    $addr = [string]$u.address',
        '    if (-not $addr) { continue }',
        '    $cell = $ws.Range($addr)',
        '    if ($cell.MergeCells) { $cell = $cell.MergeArea.Cells.Item(1, 1) }',
        "    $kind = [string]$u.kind",
        "    if ($kind -eq 'clear') { $cell.ClearContents() | Out-Null; continue }",
        "    if ($kind -eq 'text') { $cell.Value2 = [string]$u.value; continue }",
        "    if ($kind -eq 'number') {",
        '      $cell.Value2 = [double]$u.value',
        "      # TOTAL CARGO F9:G9 often shows \"14719 t\"",
        "      if ($addr -eq 'F9' -or $addr -eq 'G9' -or $addr -eq 'H9') {",
        "        if (-not $cell.NumberFormat -or $cell.NumberFormat -eq 'General') {",
        '          $cell.NumberFormat = \'0" t"\'',
        '        }',
        '      }',
        '      continue',
        '    }',
        "    if ($kind -eq 'formula') { $cell.Formula = '=' + ([string]$u.formula).TrimStart('='); continue }",
        "    if ($kind -eq 'date') {",
        '      $iso = [string]$u.iso',
        "      if ($iso -match '^(\\d{4})-(\\d{2})-(\\d{2})') {",
        '        $cell.Value2 = [datetime]::new([int]$Matches[1], [int]$Matches[2], [int]$Matches[3])',
        '      }',
        '      continue',
        '    }',
        '  }',
        '  $wb.Save() | Out-Null',
        '  $wb.Close($false) | Out-Null',
        '  $wb = $null',
        "  Write-Output ((@{ ok = $true; created = $created; sheetName = $sheetName } | ConvertTo-Json -Compress))",
        '} catch {',
        "  $msg = $_.Exception.Message",
        '  if ($msg -match \'locked|in use|Sharing|Permission\') {',
        "    $msg = 'Close DEP REP.xlsx in Excel, then try again. ' + $msg",
        '  }',
        "  Write-Output ((@{ ok = $false; error = $msg } | ConvertTo-Json -Compress))",
        '  exit 1',
        '} finally {',
        '  if ($null -ne $wb) { try { $wb.Close($false) | Out-Null } catch {} }',
        '  if ($null -ne $excel) {',
        '    try { $excel.Quit() | Out-Null } catch {}',
        '    try { [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($excel) } catch {}',
        '  }',
        '  [GC]::Collect()',
        '}',
      ].join('\r\n'),
      'utf8',
    );

    const result = spawnSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-ExecutionPolicy',
        'Bypass',
        '-File',
        scriptPath,
        '-WorkbookPath',
        p,
        '-PayloadPath',
        payloadPath,
      ],
      { encoding: 'utf8', windowsHide: true, timeout: 120000 },
    );

    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      /* ignore tmp cleanup */
    }

    const stdout = String(result.stdout || '').trim();
    const stderr = String(result.stderr || '').trim();
    let parsed = null;
    if (stdout) {
      try {
        const lines = stdout.split(/\r?\n/).filter(Boolean);
        parsed = JSON.parse(lines[lines.length - 1]);
      } catch {
        parsed = null;
      }
    }
    if (parsed && typeof parsed === 'object') {
      if (parsed.ok) {
        return {
          ok: true,
          created: !!parsed.created,
          sheetName: String(parsed.sheetName || sheetName),
        };
      }
      return { ok: false, error: String(parsed.error || 'Excel write failed') };
    }
    if (result.error) {
      return {
        ok: false,
        error:
          result.error.code === 'ENOENT'
            ? 'PowerShell not found — Excel COM write requires Windows'
            : result.error.message || 'Could not run Excel write',
      };
    }
    if (result.status !== 0) {
      return {
        ok: false,
        error:
          stderr ||
          stdout ||
          'Excel write failed (is Microsoft Excel installed? Close the file if it is open).',
      };
    }
    return { ok: false, error: stderr || 'Excel write returned no result' };
  } catch (err) {
    return { ok: false, error: err?.message || 'Could not write DEP REP sheet' };
  }
});

/**
 * Delete one DEP REP worksheet (COM). Cannot delete the last sheet in the workbook.
 * Returns the new leftmost sheet name after deletion.
 */
ipcMain.handle('delete-dep-rep-sheet', async (_event, filePath, sheetName) => {
  const { spawnSync } = require('child_process');
  try {
    const p = String(filePath || '').trim();
    const name = String(sheetName || '').trim();
    if (!p) return { ok: false, error: 'Empty path' };
    if (!path.isAbsolute(p)) return { ok: false, error: 'Path must be absolute' };
    if (!fs.existsSync(p)) return { ok: false, error: 'File not found' };
    if (!name) return { ok: false, error: 'Sheet name is empty' };

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'crew-dep-rep-del-'));
    const scriptPath = path.join(tmpDir, 'delete-dep-rep.ps1');
    fs.writeFileSync(
      scriptPath,
      [
        'param([string]$WorkbookPath, [string]$SheetName)',
        "$ErrorActionPreference = 'Stop'",
        '$excel = $null',
        '$wb = $null',
        'try {',
        '  $excel = New-Object -ComObject Excel.Application',
        '  $excel.Visible = $false',
        '  $excel.DisplayAlerts = $false',
        '  $excel.ScreenUpdating = $false',
        '  $wb = $excel.Workbooks.Open($WorkbookPath, 0, $false)',
        '  $count = @($wb.Worksheets).Count',
        '  if ($count -le 1) {',
        "    Write-Output ((@{ ok = $false; error = 'Cannot delete the last sheet in the workbook' } | ConvertTo-Json -Compress))",
        '    exit 1',
        '  }',
        '  $target = $null',
        '  foreach ($s in @($wb.Worksheets)) {',
        '    if ($s.Name -eq $SheetName) { $target = $s; break }',
        '  }',
        '  if ($null -eq $target) {',
        "    Write-Output ((@{ ok = $false; error = ('Sheet not found: ' + $SheetName) } | ConvertTo-Json -Compress))",
        '    exit 1',
        '  }',
        '  $target.Delete() | Out-Null',
        '  $latest = [string]$wb.Worksheets.Item(1).Name',
        '  $wb.Save() | Out-Null',
        '  $wb.Close($false) | Out-Null',
        '  $wb = $null',
        "  Write-Output ((@{ ok = $true; deleted = $SheetName; latestSheetName = $latest } | ConvertTo-Json -Compress))",
        '} catch {',
        "  $msg = $_.Exception.Message",
        '  if ($msg -match \'locked|in use|Sharing|Permission\') {',
        "    $msg = 'Close DEP REP.xlsx in Excel, then try again. ' + $msg",
        '  }',
        "  Write-Output ((@{ ok = $false; error = $msg } | ConvertTo-Json -Compress))",
        '  exit 1',
        '} finally {',
        '  if ($null -ne $wb) { try { $wb.Close($false) | Out-Null } catch {} }',
        '  if ($null -ne $excel) {',
        '    try { $excel.Quit() | Out-Null } catch {}',
        '    try { [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($excel) } catch {}',
        '  }',
        '  [GC]::Collect()',
        '}',
      ].join('\r\n'),
      'utf8',
    );

    const result = spawnSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-ExecutionPolicy',
        'Bypass',
        '-File',
        scriptPath,
        '-WorkbookPath',
        p,
        '-SheetName',
        name,
      ],
      { encoding: 'utf8', windowsHide: true, timeout: 120000 },
    );

    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      /* ignore tmp cleanup */
    }

    const stdout = String(result.stdout || '').trim();
    const stderr = String(result.stderr || '').trim();
    let parsed = null;
    if (stdout) {
      try {
        const lines = stdout.split(/\r?\n/).filter(Boolean);
        parsed = JSON.parse(lines[lines.length - 1]);
      } catch {
        parsed = null;
      }
    }
    if (parsed && typeof parsed === 'object') {
      if (parsed.ok) {
        return {
          ok: true,
          deleted: String(parsed.deleted || name),
          latestSheetName: String(parsed.latestSheetName || ''),
        };
      }
      return { ok: false, error: String(parsed.error || 'Excel delete failed') };
    }
    if (result.error) {
      return {
        ok: false,
        error:
          result.error.code === 'ENOENT'
            ? 'PowerShell not found — Excel COM delete requires Windows'
            : result.error.message || 'Could not run Excel delete',
      };
    }
    if (result.status !== 0) {
      return {
        ok: false,
        error:
          stderr ||
          stdout ||
          'Excel delete failed (is Microsoft Excel installed? Close the file if it is open).',
      };
    }
    return { ok: false, error: stderr || 'Excel delete returned no result' };
  } catch (err) {
    return { ok: false, error: err?.message || 'Could not delete DEP REP sheet' };
  }
});

/**
 * Export DEP REP PDF from the *current page* (form cell updates).
 * Copies the workbook to a temp file, clones sheet 1 as layout template, fills cells,
 * ExportAsFixedFormat — never opens/writes the user's DEP REP.xlsx.
 * Independent of whether the voyage sheet exists in the file.
 */
ipcMain.handle('export-dep-rep-pdf', async (_event, filePath, payload) => {
  const { spawnSync } = require('child_process');
  try {
    const p = String(filePath || '').trim();
    // Accept object payload (preferred) or legacy string sheetName.
    let sheetName = '';
    let updates = [];
    if (typeof payload === 'string') {
      sheetName = payload.trim();
    } else if (payload && typeof payload === 'object') {
      sheetName = String(payload.sheetName || '').trim();
      updates = Array.isArray(payload.updates) ? payload.updates : [];
    }
    if (!p) return { ok: false, error: 'Empty path' };
    if (!path.isAbsolute(p)) return { ok: false, error: 'Path must be absolute' };
    if (!fs.existsSync(p)) return { ok: false, error: 'File not found' };
    if (!sheetName) return { ok: false, error: 'Sheet name is empty' };

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'crew-dep-rep-pdf-'));
    const workPath = path.join(tmpDir, 'work.xlsx');
    const pdfPath = path.join(tmpDir, 'dep-rep.pdf');
    const payloadPath = path.join(tmpDir, 'payload.json');
    const scriptPath = path.join(tmpDir, 'export-dep-rep-pdf.ps1');
    fs.copyFileSync(p, workPath);
    fs.writeFileSync(
      payloadPath,
      // Fixed working tab name — avoids collisions with sheets already in the file.
      JSON.stringify({ sheetName: '__CREW_PDF__', label: sheetName, updates }),
      'utf8',
    );
    fs.writeFileSync(
      scriptPath,
      [
        'param([string]$WorkbookPath, [string]$PayloadPath, [string]$PdfPath)',
        "$ErrorActionPreference = 'Stop'",
        '$raw = Get-Content -LiteralPath $PayloadPath -Raw -Encoding UTF8',
        '$payload = $raw | ConvertFrom-Json',
        '$workName = [string]$payload.sheetName',
        'if (-not $workName) { $workName = \'__CREW_PDF__\' }',
        '$excel = $null',
        '$wb = $null',
        'try {',
        '  $excel = New-Object -ComObject Excel.Application',
        '  $excel.Visible = $false',
        '  $excel.DisplayAlerts = $false',
        '  $excel.ScreenUpdating = $false',
        '  $wb = $excel.Workbooks.Open($WorkbookPath, 0, $false)',
        '  # Always clone leftmost sheet (layout + pictures) — ignore existing voyage tabs',
        '  $template = $wb.Worksheets.Item(1)',
        '  $template.Copy($template) | Out-Null',
        '  $ws = $wb.Worksheets.Item(1)',
        '  try { $ws.Name = $workName } catch {',
        '    # Name taken — keep default copy name',
        '  }',
        '  foreach ($u in @($payload.updates)) {',
        '    $addr = [string]$u.address',
        '    if (-not $addr) { continue }',
        '    $cell = $ws.Range($addr)',
        '    if ($cell.MergeCells) { $cell = $cell.MergeArea.Cells.Item(1, 1) }',
        "    $kind = [string]$u.kind",
        "    if ($kind -eq 'clear') { $cell.ClearContents() | Out-Null; continue }",
        "    if ($kind -eq 'text') { $cell.Value2 = [string]$u.value; continue }",
        "    if ($kind -eq 'number') {",
        '      $cell.Value2 = [double]$u.value',
        "      if ($addr -eq 'F9' -or $addr -eq 'G9' -or $addr -eq 'H9') {",
        "        if (-not $cell.NumberFormat -or $cell.NumberFormat -eq 'General') {",
        '          $cell.NumberFormat = \'0" t"\'',
        '        }',
        '      }',
        '      continue',
        '    }',
        "    if ($kind -eq 'formula') { $cell.Formula = '=' + ([string]$u.formula).TrimStart('='); continue }",
        "    if ($kind -eq 'date') {",
        '      $iso = [string]$u.iso',
        "      if ($iso -match '^(\\d{4})-(\\d{2})-(\\d{2})') {",
        '        $cell.Value2 = [datetime]::new([int]$Matches[1], [int]$Matches[2], [int]$Matches[3])',
        '      }',
        '      continue',
        '    }',
        '  }',
        '  $ws.Activate() | Out-Null',
        '  $ws.ExportAsFixedFormat(0, $PdfPath, 0, $true, $false) | Out-Null',
        '  $wb.Close($false) | Out-Null',
        '  $wb = $null',
        '  if (-not (Test-Path -LiteralPath $PdfPath)) { throw \'PDF was not created\' }',
        "  Write-Output ((@{ ok = $true; pdfPath = $PdfPath } | ConvertTo-Json -Compress))",
        '} catch {',
        "  $msg = $_.Exception.Message",
        '  if ($msg -match \'locked|in use|Sharing|Permission\') {',
        "    $msg = 'Close DEP REP.xlsx in Excel, then try again. ' + $msg",
        '  }',
        "  Write-Output ((@{ ok = $false; error = $msg } | ConvertTo-Json -Compress))",
        '  exit 1',
        '} finally {',
        '  if ($null -ne $wb) { try { $wb.Close($false) | Out-Null } catch {} }',
        '  if ($null -ne $excel) {',
        '    try { $excel.Quit() | Out-Null } catch {}',
        '    try { [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($excel) } catch {}',
        '  }',
        '  [GC]::Collect()',
        '}',
      ].join('\r\n'),
      'utf8',
    );

    const result = spawnSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-ExecutionPolicy',
        'Bypass',
        '-File',
        scriptPath,
        '-WorkbookPath',
        workPath,
        '-PayloadPath',
        payloadPath,
        '-PdfPath',
        pdfPath,
      ],
      { encoding: 'utf8', windowsHide: true, timeout: 180000 },
    );

    const stdout = String(result.stdout || '').trim();
    const stderr = String(result.stderr || '').trim();
    let parsed = null;
    if (stdout) {
      try {
        const lines = stdout.split(/\r?\n/).filter(Boolean);
        parsed = JSON.parse(lines[lines.length - 1]);
      } catch {
        parsed = null;
      }
    }

    if (parsed && parsed.ok && fs.existsSync(pdfPath)) {
      const base64 = fs.readFileSync(pdfPath).toString('base64');
      try {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      } catch {
        /* ignore */
      }
      return { ok: true, base64, sheetName };
    }

    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      /* ignore */
    }

    if (parsed && typeof parsed === 'object' && !parsed.ok) {
      return { ok: false, error: String(parsed.error || 'Excel PDF export failed') };
    }
    if (result.error) {
      return {
        ok: false,
        error:
          result.error.code === 'ENOENT'
            ? 'PowerShell not found — Excel PDF export requires Windows'
            : result.error.message || 'Could not run Excel PDF export',
      };
    }
    return {
      ok: false,
      error:
        stderr ||
        stdout ||
        'Excel PDF export failed (is Microsoft Excel installed? Close the file if it is open).',
    };
  } catch (err) {
    return { ok: false, error: err?.message || 'Could not export DEP REP PDF' };
  }
});

ipcMain.handle('save-crew-pdf', (_event, crewId, docType, sourcePath) => {
  ensureDataDir();
  const dir = path.join(getDocumentsDir(), crewId);
  fs.mkdirSync(dir, { recursive: true });
  const dest = crewDocPath(crewId, docType);
  fs.copyFileSync(sourcePath, dest);
  return true;
});

ipcMain.handle('save-crew-pdf-bytes', (_event, crewId, docType, base64) => {
  ensureDataDir();
  const dir = path.join(getDocumentsDir(), crewId);
  fs.mkdirSync(dir, { recursive: true });
  const dest = crewDocPath(crewId, docType);
  fs.writeFileSync(dest, Buffer.from(base64, 'base64'));
  return true;
});

ipcMain.handle('read-crew-pdf', (_event, crewId, docType) => {
  const file = crewDocPath(crewId, docType);
  if (!fs.existsSync(file)) return null;
  return fs.readFileSync(file).toString('base64');
});

ipcMain.handle('crew-pdf-exists', (_event, crewId, docType) => {
  return fs.existsSync(crewDocPath(crewId, docType));
});

ipcMain.handle('delete-crew-pdf', (_event, crewId, docType) => {
  const file = crewDocPath(crewId, docType);
  if (fs.existsSync(file)) fs.unlinkSync(file);
  return true;
});

ipcMain.handle('delete-crew-documents', (_event, crewId) => {
  const dir = path.join(getDocumentsDir(), crewId);
  if (fs.existsSync(dir)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  removeCrewSignatureFiles(crewId);
  return true;
});

ipcMain.handle('pick-crew-signature-file', async () => {
  const win = BrowserWindow.getFocusedWindow();
  const { canceled, filePaths } = await dialog.showOpenDialog(win ?? undefined, {
    title: 'Select crew signature',
    filters: [{ name: 'Image or PDF', extensions: ['png', 'jpg', 'jpeg', 'pdf'] }],
    properties: ['openFile'],
  });
  if (canceled || !filePaths?.[0]) return null;
  return filePaths[0];
});

ipcMain.handle('save-crew-signature-from-path', (_event, crewId, sourcePath) =>
  saveCrewSignatureFromPath(crewId, sourcePath),
);

ipcMain.handle('save-crew-signature-bytes', (_event, crewId, base64, fileName) => {
  ensureDataDir();
  const ext = path.extname(fileName).toLowerCase() || '.png';
  if (!CREW_SIGNATURE_EXTS.includes(ext)) {
    throw new Error('Unsupported file type');
  }
  const dir = getSignaturesDir();
  fs.mkdirSync(dir, { recursive: true });
  removeCrewSignatureFiles(crewId);
  const dest = path.join(dir, `${crewId}${ext}`);
  fs.writeFileSync(dest, Buffer.from(base64, 'base64'));
  return { fileName: path.basename(dest) };
});

ipcMain.handle('read-crew-signature', (_event, crewId) => {
  const file = findCrewSignaturePath(crewId);
  if (!file) return null;
  return fs.readFileSync(file).toString('base64');
});

ipcMain.handle('crew-signature-exists', (_event, crewId) => {
  return !!findCrewSignaturePath(crewId);
});

ipcMain.handle('delete-crew-signature', (_event, crewId) => {
  removeCrewSignatureFiles(crewId);
  return true;
});

ipcMain.handle('pick-ship-asset-file', async () => {
  const win = BrowserWindow.getFocusedWindow();
  const { canceled, filePaths } = await dialog.showOpenDialog(win ?? undefined, {
    title: 'Select stamp or signature',
    filters: [{ name: 'Image or PDF', extensions: ['png', 'jpg', 'jpeg', 'pdf'] }],
    properties: ['openFile'],
  });
  if (canceled || !filePaths?.[0]) return null;
  return filePaths[0];
});

ipcMain.handle('save-ship-asset-from-path', (_event, kind, sourcePath) =>
  saveShipAssetFromPath(kind, sourcePath),
);

ipcMain.handle('save-ship-asset-bytes', (_event, kind, base64, fileName) => {
  ensureDataDir();
  const ext = path.extname(fileName).toLowerCase() || '.png';
  if (!SHIP_ASSET_EXTS.includes(ext)) {
    throw new Error('Unsupported file type');
  }
  const dir = getAssetsDir();
  fs.mkdirSync(dir, { recursive: true });
  removeShipAssetFiles(kind);
  const dest = path.join(dir, `${kind}${ext}`);
  fs.writeFileSync(dest, Buffer.from(base64, 'base64'));
  return { fileName: path.basename(dest) };
});

ipcMain.handle('read-ship-asset', (_event, kind) => {
  const file = findShipAssetPath(kind);
  if (!file) return null;
  return fs.readFileSync(file).toString('base64');
});

ipcMain.handle('delete-ship-asset', (_event, kind) => {
  removeShipAssetFiles(kind);
  return true;
});

ipcMain.handle('request-force-quit-all', () => {
  let by = '';
  try {
    by = `${os.userInfo().username || ''}@${os.hostname()}`;
  } catch {
    by = os.hostname() || '';
  }
  return writeForceQuitSignal(by);
});

ipcMain.handle('read-force-quit', () => readForceQuitSignal());

ipcMain.handle('quit-app', () => {
  appIsQuitting = true;
  destroyTray();
  destroyGpsFloatWindow();
  // Keep the main BrowserWindow alive so before-quit can flush RAM → disk
  // and write the on-close JSON backup before the process exits.
  app.quit();
  return { ok: true };
});

function positionGpsFloatWindow(win) {
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const area = display.workArea;
  const bounds = win.getBounds();
  const x = Math.round(area.x + area.width - bounds.width - 24);
  const y = Math.round(area.y + area.height - bounds.height - 24);
  win.setPosition(x, y, false);
}

function applyGpsFloatAlwaysOnTop(win) {
  if (!win || win.isDestroyed()) return;
  // Highest practical level on Windows so the panel stays above other apps.
  try {
    win.setAlwaysOnTop(true, 'screen-saver', 1);
  } catch {
    win.setAlwaysOnTop(true, 'screen-saver');
  }
  try {
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  } catch {
    /* macOS / older Electron */
  }
  if (process.platform === 'win32') {
    try {
      win.moveTop();
    } catch {
      /* ignore */
    }
  }
}

function destroyGpsFloatWindow() {
  if (!gpsFloatWindow || gpsFloatWindow.isDestroyed()) {
    gpsFloatWindow = null;
    gpsFloatPendingInit = null;
    return;
  }
  const win = gpsFloatWindow;
  gpsFloatWindow = null;
  gpsFloatPendingInit = null;
  win.destroy();
}

function notifyGpsFloatOwner(channel, payload) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (
    gpsFloatOwnerWebContentsId != null &&
    mainWindow.webContents.id !== gpsFloatOwnerWebContentsId
  ) {
    /* still send to main renderer — only one CREW window */
  }
  mainWindow.webContents.send(channel, payload);
}

function openGpsFloatWindow(ownerEvent, payload) {
  gpsFloatOwnerWebContentsId = ownerEvent.sender.id;
  gpsFloatPendingInit = payload ?? null;

  if (gpsFloatWindow && !gpsFloatWindow.isDestroyed()) {
    gpsFloatWindow.setContentSize(390, 252);
    applyGpsFloatAlwaysOnTop(gpsFloatWindow);
    positionGpsFloatWindow(gpsFloatWindow);
    gpsFloatWindow.show();
    gpsFloatWindow.focus();
    gpsFloatWindow.webContents.send('gps-float-init', gpsFloatPendingInit);
    return { ok: true };
  }

  const win = new BrowserWindow({
    width: 390,
    height: 252,
    useContentSize: true,
    frame: false,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    show: false,
    alwaysOnTop: true,
  backgroundColor: '#f8fbff',
  hasShadow: true,
    webPreferences: {
      preload: path.join(__dirname, 'gps-float-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  gpsFloatWindow = win;
  applyGpsFloatAlwaysOnTop(win);
  positionGpsFloatWindow(win);

  win.once('ready-to-show', () => {
    if (win.isDestroyed()) return;
    positionGpsFloatWindow(win);
    applyGpsFloatAlwaysOnTop(win);
    win.show();
    win.focus();
  });

  win.on('closed', () => {
    if (gpsFloatWindow === win) gpsFloatWindow = null;
    gpsFloatPendingInit = null;
  });

  // Keep re-asserting topmost if another app tries to cover it while open.
  const bump = () => applyGpsFloatAlwaysOnTop(win);
  win.on('blur', bump);
  win.on('show', bump);

  win.loadFile(path.join(__dirname, 'gps-float.html'));
  return { ok: true };
}

ipcMain.handle('gps-float-open', (event, payload) => openGpsFloatWindow(event, payload));

ipcMain.handle('gps-float-close', () => {
  notifyGpsFloatOwner('gps-float-closed', { save: false });
  destroyGpsFloatWindow();
  return { ok: true };
});

ipcMain.handle('gps-float-is-open', () => !!(gpsFloatWindow && !gpsFloatWindow.isDestroyed()));

ipcMain.on('gps-float-ready', (event) => {
  if (!gpsFloatWindow || event.sender !== gpsFloatWindow.webContents) return;
  if (gpsFloatPendingInit) {
    event.sender.send('gps-float-init', gpsFloatPendingInit);
  }
  applyGpsFloatAlwaysOnTop(gpsFloatWindow);
  gpsFloatWindow.focus();
});

ipcMain.on('gps-float-commit', (event, payload) => {
  if (!gpsFloatWindow || event.sender !== gpsFloatWindow.webContents) return;
  notifyGpsFloatOwner('gps-float-commit', payload);
});

ipcMain.on('gps-float-close', (event, payload) => {
  if (!gpsFloatWindow || event.sender !== gpsFloatWindow.webContents) return;
  // Single event with final payload — avoids race where "closed" cleared UI before commit applied.
  notifyGpsFloatOwner('gps-float-closed', payload ?? { save: false });
  destroyGpsFloatWindow();
});

/** @deprecated kept for compatibility — GPS uses a separate float window now. */
ipcMain.handle('set-window-always-on-top', (_event, enabled) => {
  if (!mainWindow || mainWindow.isDestroyed()) return { ok: false };
  if (!enabled) mainWindow.setAlwaysOnTop(false);
  return { ok: true, enabled: false };
});

/**
 * FUEL ghost fill: mild always-on-top above the browser. While dragging we hide
 * the window so the drop can hit the app underneath.
 *
 * Do NOT use:
 * - setIgnoreMouseEvents during HTML5 drag (Chromium aborts the drag)
 * - always-on-top level 'screen-saver' (breaks Alt+Tab / focus on Windows)
 */
let ghostFillModeEnabled = false;
let ghostDragSafetyTimer = null;
let ghostWindowHiddenForDrag = false;

function notifyGhostFillModeEnded() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  try {
    mainWindow.webContents.send('ghost-fill-mode-ended');
  } catch {
    /* ignore */
  }
}

function unregisterGhostEscapeShortcut() {
  try {
    globalShortcut.unregister('Escape');
  } catch {
    /* ignore */
  }
}

/** Esc exits Ghost entirely (not only the in-progress drag). */
function registerGhostEscapeShortcut() {
  unregisterGhostEscapeShortcut();
  try {
    globalShortcut.register('Escape', () => {
      forceDisableGhostFillMode();
    });
  } catch {
    /* ignore */
  }
}

function applyGhostFillAlwaysOnTop(enabled) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (enabled) {
    // 'floating' stays above a normal browser window without locking the desktop.
    try {
      mainWindow.setAlwaysOnTop(true, 'floating');
    } catch {
      mainWindow.setAlwaysOnTop(true);
    }
  } else {
    mainWindow.setAlwaysOnTop(false);
  }
}

/** Restore visibility after a drag — keep focus on the browser field. */
function restoreGhostWindowAfterDrag() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  try {
    mainWindow.setIgnoreMouseEvents(false);
  } catch {
    /* ignore */
  }
  try {
    mainWindow.setOpacity(1);
  } catch {
    /* ignore */
  }
  if (!(ghostWindowHiddenForDrag || !mainWindow.isVisible())) return;
  ghostWindowHiddenForDrag = false;
  try {
    mainWindow.showInactive();
  } catch {
    try {
      mainWindow.show();
    } catch {
      /* ignore */
    }
  }
  // Always-on-top can still activate us on show — drop focus again.
  try {
    mainWindow.blur();
  } catch {
    /* ignore */
  }
}

function clearGhostDragVisualState() {
  if (ghostDragSafetyTimer) {
    clearTimeout(ghostDragSafetyTimer);
    ghostDragSafetyTimer = null;
  }
  restoreGhostWindowAfterDrag();
  if (ghostFillModeEnabled) {
    // Drop then re-apply mild topmost — clears a stuck 'screen-saver' lock from older builds.
    applyGhostFillAlwaysOnTop(false);
    applyGhostFillAlwaysOnTop(true);
  }
}

function forceDisableGhostFillMode() {
  ghostFillModeEnabled = false;
  if (ghostDragSafetyTimer) {
    clearTimeout(ghostDragSafetyTimer);
    ghostDragSafetyTimer = null;
  }
  unregisterGhostEscapeShortcut();
  restoreGhostWindowAfterDrag();
  applyGhostFillAlwaysOnTop(false);
  notifyGhostFillModeEnded();
}

ipcMain.handle('set-ghost-fill-mode', (_event, enabled) => {
  if (!mainWindow || mainWindow.isDestroyed()) return { ok: false };
  ghostFillModeEnabled = !!enabled;
  if (!ghostFillModeEnabled) {
    if (ghostDragSafetyTimer) {
      clearTimeout(ghostDragSafetyTimer);
      ghostDragSafetyTimer = null;
    }
    unregisterGhostEscapeShortcut();
    restoreGhostWindowAfterDrag();
    applyGhostFillAlwaysOnTop(false);
    return { ok: true, enabled: false };
  }
  applyGhostFillAlwaysOnTop(true);
  registerGhostEscapeShortcut();
  return { ok: true, enabled: true };
});

ipcMain.handle('set-ghost-drag-active', (_event, active) => {
  if (!mainWindow || mainWindow.isDestroyed()) return { ok: false };
  if (active && !ghostFillModeEnabled) {
    return { ok: false, error: 'ghost-fill-off' };
  }
  if (ghostDragSafetyTimer) {
    clearTimeout(ghostDragSafetyTimer);
    ghostDragSafetyTimer = null;
  }
  if (!active) {
    clearGhostDragVisualState();
    return { ok: true, active: false };
  }
  if (!ghostWindowHiddenForDrag && mainWindow.isVisible()) {
    ghostWindowHiddenForDrag = true;
    try {
      mainWindow.hide();
    } catch {
      ghostWindowHiddenForDrag = false;
      return { ok: false, error: 'hide-failed' };
    }
  }
  // Escape already registered for full Ghost exit while mode is on.
  ghostDragSafetyTimer = setTimeout(() => {
    clearGhostDragVisualState();
  }, 45000);
  return { ok: true, active: true };
});

ipcMain.handle('get-window-active', () => {
  if (!mainWindow || mainWindow.isDestroyed()) return false;
  return mainWindow.isVisible() && !mainWindow.isMinimized() && mainWindow.isFocused();
});

ipcMain.handle('get-local-prefs', () => readLocalPrefs());

ipcMain.handle('set-local-prefs', (_event, patch) => {
  const current = readLocalPrefs();
  const next = { ...current, ...patch };
  if (typeof patch?.minimizeToTray === 'boolean') {
    next.minimizeToTray = patch.minimizeToTray;
    applyMinimizeToTrayPref(next.minimizeToTray);
    if (!next.minimizeToTray && mainWindow && !mainWindow.isVisible()) {
      mainWindow.show();
      mainWindow.focus();
    }
  }
  if (Array.isArray(patch?.fuelVisibleColumns)) {
    next.fuelVisibleColumns = patch.fuelVisibleColumns.filter((c) => typeof c === 'string');
  }
  if (typeof patch?.fuelHoursAsHm === 'boolean') {
    next.fuelHoursAsHm = patch.fuelHoursAsHm;
  }
  if (typeof patch?.fuelShowUtc === 'boolean') {
    next.fuelShowUtc = patch.fuelShowUtc;
  }
  if (typeof patch?.fuelUtcOffsetHours === 'number' && Number.isFinite(patch.fuelUtcOffsetHours)) {
    next.fuelUtcOffsetHours = patch.fuelUtcOffsetHours;
  }
  if (patch?.fuelActiveTab === 'view' || patch?.fuelActiveTab === 'edit') {
    next.fuelActiveTab = patch.fuelActiveTab;
  }
  if (patch?.fuelTabPrefs && typeof patch.fuelTabPrefs === 'object') {
    next.fuelTabPrefs = patch.fuelTabPrefs;
  }
  if (Array.isArray(patch?.fuelDisplayPresets)) {
    next.fuelDisplayPresets = patch.fuelDisplayPresets;
  }
  writeLocalPrefs(next);
  return next;
});

if (gotSingleInstanceLock) {
  app.on('second-instance', () => {
    showMainWindowFromTray();
  });

  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    if (app.isPackaged) {
      registerAppProtocol();
      logDataPathDiagnostics('app-ready');
    }
    const prefs = readLocalPrefs();
    applyMinimizeToTrayPref(prefs.minimizeToTray);
    createWindow();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (minimizeToTrayEnabled && mainWindow && !appIsQuitting) return;
    if (process.platform !== 'darwin') app.quit();
  });

  app.on('before-quit', (event) => {
    appIsQuitting = true;
    if (quitBackupDone) return;
    event.preventDefault();
    if (quitBackupInFlight) return;
    quitBackupInFlight = true;

    // Never leave a zombie holding the portable exe (update replace fails).
    const hardExitTimer = setTimeout(() => {
      console.error('Quit hard deadline — forcing process exit');
      quitBackupDone = true;
      quitBackupInFlight = false;
      try {
        destroyTray();
        destroyGpsFloatWindow();
      } catch {
        /* ignore */
      }
      app.exit(0);
    }, QUIT_HARD_EXIT_MS);

    void (async () => {
      try {
        // Let the renderer flush RAM → crew-data.json first, then copy locally.
        await requestRendererFlushForQuit();
        const backup = await raceTimeout(
          createMachineJsonBackup('on-close'),
          QUIT_BACKUP_TIMEOUT_MS,
        );
        if (backup.timedOut) {
          console.error('On-close backup timed out — continuing quit');
        } else if (backup.error) {
          console.error('Quit backup failed', backup.error);
        }
      } catch (err) {
        console.error('Quit backup failed', err);
      } finally {
        clearTimeout(hardExitTimer);
        quitBackupDone = true;
        quitBackupInFlight = false;
        try {
          destroyTray();
          destroyGpsFloatWindow();
        } catch {
          /* ignore */
        }
        // Hard exit — app.quit() can re-enter before-quit; exit unloads for sure.
        app.exit(0);
      }
    })();
  });
}
