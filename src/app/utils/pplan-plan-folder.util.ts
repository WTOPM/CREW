/** Folder and file names kept for one P.PLAN voyage. */

export function pplanSafeName(raw: string, fallback = 'plan'): string {
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '_')
    .replace(/\s+/g, ' ')
    .replace(/[. ]+$/g, '');
  return cleaned || fallback;
}

/** One folder per voyage: `111 HELSINKI-HAMBURG`. */
export function pplanPlanFolderName(voyage: string, depPort: string, arrPort: string): string {
  const voy = pplanSafeName(voyage, 'voyage');
  const from = pplanSafeName(depPort, 'from');
  const to = pplanSafeName(arrPort, 'to');
  return `${voy} ${from}-${to}`;
}

/** Folder name for the current voyage. Empty until voyage number and both ports are filled. */
export function pplanCurrentPlanFolderName(voyage: string, depPort: string, arrPort: string): string {
  if (!String(voyage ?? '').trim() || !String(depPort ?? '').trim() || !String(arrPort ?? '').trim()) {
    return '';
  }
  return pplanPlanFolderName(voyage, depPort, arrPort);
}

/** True when the selected files folder is already the current plan folder. */
export function pplanPlanFolderMatches(selected: string, current: string): boolean {
  const have = String(selected ?? '').trim().toLowerCase();
  const want = String(current ?? '').trim().toLowerCase();
  return !!have && !!want && have === want;
}

export function pplanJoinPath(root: string, name: string): string {
  const base = String(root ?? '').trim().replace(/[\\/]+$/, '');
  const leaf = String(name ?? '').trim().replace(/^[\\/]+/, '');
  if (!base) return leaf;
  if (!leaf) return base;
  const sep = base.includes('/') && !base.includes('\\') ? '/' : '\\';
  return `${base}${sep}${leaf}`;
}

export function pplanPathInside(folder: string, filePath: string): boolean {
  const dir = String(folder ?? '')
    .trim()
    .replace(/[\\/]+$/, '')
    .toLowerCase();
  const file = String(filePath ?? '')
    .trim()
    .toLowerCase();
  if (!dir || !file) return false;
  return file === dir || file.startsWith(`${dir}\\`) || file.startsWith(`${dir}/`);
}

export function pplanFolderHasFile(fileNames: readonly string[], fileName: string): boolean {
  const want = String(fileName ?? '')
    .trim()
    .toLowerCase();
  if (!want) return false;
  return fileNames.some((name) => name.trim().toLowerCase() === want);
}

/** Child folder names from full paths returned by a directory listing. */
export function pplanSubfolderNames(root: string, paths: readonly string[]): string[] {
  const base = String(root ?? '')
    .trim()
    .replace(/[\\/]+$/, '')
    .toLowerCase();
  if (!base) return [];
  const names: string[] = [];
  for (const raw of paths) {
    const full = String(raw ?? '')
      .trim()
      .replace(/[\\/]+$/, '');
    if (!full) continue;
    const cut = Math.max(full.lastIndexOf('\\'), full.lastIndexOf('/'));
    if (cut < 0) continue;
    const parent = full.slice(0, cut).toLowerCase();
    const name = full.slice(cut + 1).trim();
    if (parent !== base || !name || name.startsWith('.')) continue;
    if (!names.some((item) => item.toLowerCase() === name.toLowerCase())) names.push(name);
  }
  return names.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
}

export interface PplanFolderCrumb {
  label: string;
  openPath: string;
  isRoot: boolean;
}

/** Windows and POSIX folder crumbs for the plans root. */
export function pplanFolderCrumbs(raw: string): PplanFolderCrumb[] {
  const p = String(raw ?? '').trim();
  if (!p) return [];
  const sep = p.includes('\\') ? '\\' : '/';
  const segs: PplanFolderCrumb[] = [];
  let rest = p;
  let acc = '';

  if (/^[A-Za-z]:[\\/]?/.test(p)) {
    const root = p.slice(0, 2);
    acc = root + sep;
    segs.push({ label: root, openPath: acc, isRoot: true });
    rest = p.slice(2).replace(/^[\\/]+/, '');
  } else if (p.startsWith('\\\\') || p.startsWith('//')) {
    const bits = p.replace(/^[/\\]+/, '').split(/[/\\]/).filter(Boolean);
    if (!bits.length) return [];
    acc = sep + sep + bits[0];
    segs.push({ label: '\\\\' + bits[0], openPath: acc, isRoot: true });
    rest = bits.slice(1).join(sep);
  }

  for (const part of rest.split(/[/\\]/).filter(Boolean)) {
    acc = acc ? (acc.endsWith('\\') || acc.endsWith('/') ? acc + part : acc + sep + part) : part;
    segs.push({ label: part, openPath: acc, isRoot: false });
  }
  return segs;
}
