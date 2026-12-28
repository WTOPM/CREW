import type {
  CrewMember,
  PortAuthority,
  PortPackage,
  PortPackageItem,
} from '../models/crew.models';
import type { AppData } from '../models/crew.models';
import type { AppMainSnapshot } from '../models/app-snapshot.models';
import type { PassengerMember } from '../models/passenger.models';

export function extractMainAppSnapshot(data: AppData): AppMainSnapshot {
  const {
    dgLibrary: _dg,
    reeferLibrary: _rf,
    etaLibrary: _eta,
    pplanLibrary: _pplan,
    shipSpeeds: _ss,
    shipFoCurve: _fo,
    seedVersion: _sv,
    appSnapshots: _as,
    dgPageArchives: _da,
    reeferPageArchives: _ra,
    ...main
  } = structuredClone(data);
  return main;
}

export function cloneMainAppSnapshot(snapshot: AppMainSnapshot): AppMainSnapshot {
  return structuredClone(snapshot);
}

/** Normalize port + voyage + arrival date for snapshot identity matching. */
/** Load-list title without the vessel name. */
export function appSnapshotListTitle(entry: {
  label?: string | null;
  portName?: string | null;
  voyageNumber?: string | null;
  arrivalDate?: string | null;
  data?: { ship?: { name?: string | null } | null } | null;
}): string {
  const parts: string[] = [];
  const port = String(entry.portName ?? '').trim();
  const voy = String(entry.voyageNumber ?? '').trim();
  const date = formatSnapshotDateLabel(String(entry.arrivalDate ?? '').trim());
  if (port) parts.push(port);
  if (voy) parts.push(`Voy ${voy}`);
  if (date) parts.push(date);
  if (parts.length) return parts.join(' · ');
  return stripSnapshotShipName(String(entry.label ?? ''), String(entry.data?.ship?.name ?? ''));
}

export function appSnapshotMatchesSearch(
  entry: {
    label?: string | null;
    portName?: string | null;
    voyageNumber?: string | null;
    arrivalDate?: string | null;
    savedAt?: string | null;
    data?: { ship?: { name?: string | null } | null } | null;
  },
  query: string,
): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const hay = [
    appSnapshotListTitle(entry),
    entry.portName,
    entry.voyageNumber,
    entry.arrivalDate,
    entry.savedAt,
    stripSnapshotShipName(String(entry.label ?? ''), String(entry.data?.ship?.name ?? '')),
  ]
    .map((v) => String(v ?? '').toLowerCase())
    .join(' ');
  return hay.includes(q);
}

function stripSnapshotShipName(label: string, shipName: string): string {
  const name = shipName.trim();
  const raw = label.trim();
  if (!name || !raw) return raw || 'Snapshot';
  if (raw.toLowerCase().startsWith(name.toLowerCase())) {
    const rest = raw.slice(name.length).replace(/^\s*·\s*/, '').trim();
    return rest || raw;
  }
  return raw;
}

function formatSnapshotDateLabel(iso: string): string {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return iso;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const mon = months[parseInt(m[2]!, 10) - 1] ?? m[2];
  return `${m[3]} ${mon} ${m[1]}`;
}

export function appSnapshotVoyageKey(parts: {
  portName?: string | null;
  voyageNumber?: string | null;
  arrivalDate?: string | null;
}): string {
  return [
    String(parts.portName ?? '').trim().toLowerCase(),
    String(parts.voyageNumber ?? '').trim().toLowerCase(),
    String(parts.arrivalDate ?? '').trim(),
  ].join('\u0001');
}

/** True when port, voyage and arrival date are all set (enough to overwrite safely). */
export function appSnapshotVoyageKeyIsComplete(parts: {
  portName?: string | null;
  voyageNumber?: string | null;
  arrivalDate?: string | null;
}): boolean {
  return (
    !!String(parts.portName ?? '').trim() &&
    !!String(parts.voyageNumber ?? '').trim() &&
    !!String(parts.arrivalDate ?? '').trim()
  );
}

export function findAppSnapshotByVoyageKey<
  T extends {
    portName?: string | null;
    voyageNumber?: string | null;
    arrivalDate?: string | null;
  },
>(entries: readonly T[], parts: {
  portName?: string | null;
  voyageNumber?: string | null;
  arrivalDate?: string | null;
}): T | undefined {
  if (!appSnapshotVoyageKeyIsComplete(parts)) return undefined;
  const key = appSnapshotVoyageKey(parts);
  return entries.find((e) => appSnapshotVoyageKey(e) === key);
}

/**
 * Apply a saved snapshot onto live data while preserving reference lists,
 * the fullest document packages, and crew/passenger archives.
 * Working ETA is restored separately from the snapshot entry.
 */
export function mergeMainAppSnapshotIntoLive(
  live: AppData,
  snapshot: AppMainSnapshot,
): AppMainSnapshot {
  const snap = structuredClone(snapshot);
  return {
    ...snap,
    ports: structuredClone(live.ports),
    ranks: [...live.ranks],
    nationalities: [...live.nationalities],
    printPackages: mergePrintPackagesMaxFilled(live.printPackages, snap.printPackages),
    crew: mergeCrewMembersForSnapshotApply(live.crew, snap.crew),
    passengers: mergePassengersForSnapshotApply(live.passengers, snap.passengers),
  };
}

function mergeCrewMembersForSnapshotApply(
  live: CrewMember[],
  snapshot: CrewMember[],
): CrewMember[] {
  return mergeRosterForSnapshotApply(live, snapshot);
}

function mergePassengersForSnapshotApply(
  live: PassengerMember[],
  snapshot: PassengerMember[],
): PassengerMember[] {
  return mergeRosterForSnapshotApply(live, snapshot);
}

/** Snapshot defines active lists; live-only members stay archived, never deleted. */
function mergeRosterForSnapshotApply<T extends CrewMember | PassengerMember>(
  live: T[],
  snapshot: T[],
): T[] {
  const snapshotIds = new Set(snapshot.map((m) => m.id));
  const result: T[] = snapshot.map((m) => structuredClone(m));

  for (const member of live) {
    if (snapshotIds.has(member.id)) continue;
    if (member.archived || member.archivedFromDeparture) {
      result.push(structuredClone(member));
      continue;
    }
    result.push({
      ...structuredClone(member),
      archived: true,
      onArrivalList: false,
      onDepartureList: false,
      archivedFromDeparture: false,
    });
  }

  return result;
}

export function mergePrintPackagesMaxFilled(
  live: PortPackage[],
  snapshot: PortPackage[],
): PortPackage[] {
  const byPort = new Map<string, PortPackage>();

  for (const pkg of [...live, ...snapshot]) {
    const port = pkg.port?.trim();
    if (!port) continue;
    const key = port.toLowerCase();
    const prev = byPort.get(key);
    if (!prev) {
      byPort.set(key, structuredClone(pkg));
      continue;
    }
    byPort.set(key, {
      port: prev.port || port,
      authorities: mergePortAuthorities(prev.authorities, pkg.authorities),
    });
  }

  return [...byPort.values()].sort((a, b) => a.port.localeCompare(b.port));
}

function mergePortAuthorities(a: PortAuthority[], b: PortAuthority[]): PortAuthority[] {
  const byName = new Map<string, PortAuthority>();

  for (const auth of [...a, ...b]) {
    const label = auth.name?.trim() || '(unnamed)';
    const key = label.toLowerCase();
    const prev = byName.get(key);
    if (!prev) {
      byName.set(key, {
        name: auth.name?.trim() || label,
        items: auth.items.map((it) => ({ ...it })),
        includeInPrint: auth.includeInPrint !== false,
      });
      continue;
    }
    byName.set(key, {
      name: prev.name || auth.name?.trim() || label,
      items: mergePortPackageItems(prev.items, auth.items),
      includeInPrint: prev.includeInPrint !== false && auth.includeInPrint !== false,
    });
  }

  return [...byName.values()];
}

function mergePortPackageItems(a: PortPackageItem[], b: PortPackageItem[]): PortPackageItem[] {
  const byDoc = new Map<string, PortPackageItem>();
  const order: string[] = [];

  for (const item of [...a, ...b]) {
    const documentId = item.documentId?.trim();
    if (!documentId) continue;
    if (!byDoc.has(documentId)) order.push(documentId);
    const prev = byDoc.get(documentId);
    byDoc.set(documentId, {
      documentId,
      copies: Math.max(prev?.copies ?? 1, item.copies ?? 1),
    });
  }

  return order.map((id) => byDoc.get(id)!);
}
