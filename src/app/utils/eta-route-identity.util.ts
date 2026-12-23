/** ECDIS / voyage route identity: folder · number · name. */

export interface EtaRouteIdentity {
  routeFolder: string;
  routeNo: string;
  routeName: string;
}

export function emptyEtaRouteIdentity(): EtaRouteIdentity {
  return { routeFolder: '', routeNo: '', routeName: '' };
}

/** Store folder without forcing slash; trim noise. */
export function normalizeEtaRouteFolder(raw: string): string {
  return String(raw ?? '')
    .trim()
    .replace(/^[\\/]+/, '')
    .replace(/[\\/]+$/, '');
}

export function normalizeEtaRouteNo(raw: string): string {
  return String(raw ?? '').trim();
}

export function normalizeEtaRouteName(raw: string): string {
  return String(raw ?? '')
    .trim()
    .replace(/\s+/g, ' ');
}

export function normalizeEtaRouteIdentity(
  partial: Partial<EtaRouteIdentity> | null | undefined,
): EtaRouteIdentity {
  return {
    routeFolder: normalizeEtaRouteFolder(partial?.routeFolder ?? ''),
    routeNo: normalizeEtaRouteNo(partial?.routeNo ?? ''),
    routeName: normalizeEtaRouteName(partial?.routeName ?? ''),
  };
}

/** True when folder + route no. are both set (unique save key). */
export function etaRouteIdentityHasUniqueKey(
  partial: Partial<EtaRouteIdentity> | null | undefined,
): boolean {
  const id = normalizeEtaRouteIdentity(partial);
  return !!(id.routeFolder && id.routeNo);
}

/**
 * Folder + route number is unique within the library.
 * Comparison is case-insensitive; empty folder or no. never matches.
 */
export function etaPlansShareRouteKey(
  a: Partial<EtaRouteIdentity> | null | undefined,
  b: Partial<EtaRouteIdentity> | null | undefined,
): boolean {
  const left = normalizeEtaRouteIdentity(a);
  const right = normalizeEtaRouteIdentity(b);
  if (!left.routeFolder || !left.routeNo || !right.routeFolder || !right.routeNo) {
    return false;
  }
  return (
    left.routeFolder.toLowerCase() === right.routeFolder.toLowerCase() &&
    left.routeNo.toLowerCase() === right.routeNo.toLowerCase()
  );
}

/**
 * Display line: `/UF2025 - 0049 - LVRIX - DEHAM`
 * Skips empty parts; folder shown with a leading `/` when present.
 */
export function formatEtaRouteIdentity(parts: Partial<EtaRouteIdentity> | null | undefined): string {
  const id = normalizeEtaRouteIdentity(parts);
  const chunks: string[] = [];
  if (id.routeFolder) chunks.push(`/${id.routeFolder}`);
  if (id.routeNo) chunks.push(id.routeNo);
  if (id.routeName) chunks.push(id.routeName);
  return chunks.join(' - ');
}

export function etaRouteIdentityHasValues(parts: Partial<EtaRouteIdentity> | null | undefined): boolean {
  const id = normalizeEtaRouteIdentity(parts);
  return !!(id.routeFolder || id.routeNo || id.routeName);
}

/**
 * Best-effort parse from a filesystem path / file name.
 * - Parent folder → routeFolder (e.g. .../UF2025/2.csv)
 * - Basename `0049-LVRIX - DEHAM.csv` → routeNo + routeName
 */
export function parseEtaRouteIdentityFromPath(filePathOrName: string): EtaRouteIdentity {
  const raw = String(filePathOrName ?? '').trim();
  if (!raw) return emptyEtaRouteIdentity();

  const normalized = raw.replace(/\//g, '\\');
  const parts = normalized.split('\\').filter(Boolean);
  const file = parts[parts.length - 1] ?? raw;
  const parent = parts.length >= 2 ? parts[parts.length - 2]! : '';

  const base = file.replace(/\.csv$/i, '').trim();
  let routeNo = '';
  let routeName = '';
  const m = /^(\d+)\s*[-–—]\s*(.+)$/.exec(base);
  if (m) {
    routeNo = m[1]!.trim();
    routeName = m[2]!.trim();
  }

  // Ignore generic parent names that are not voyage folders.
  const folder = parent && !/^(downloads|desktop|documents|tmp|temp)$/i.test(parent) ? parent : '';

  return normalizeEtaRouteIdentity({
    routeFolder: folder,
    routeNo,
    routeName,
  });
}
