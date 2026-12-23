import type { Port } from '../models/crew.models';
import type { PplanPassageSectionId } from '../models/pplan.models';
import type {
  PplanPilotCatalog,
  PplanPilotPickChoice,
  PplanPilotPort,
} from '../models/pplan-pilot-library.models';

const PORT_NOISE =
  /\b(port of|harbour|harbor|havn|hamn|sadam|hafen|port)\b/g;

/** Fold a port name for matching Home / ETA names to the pilot catalog. */
export function normalizePilotPortName(name: string): string {
  return String(name || '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(PORT_NOISE, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function pickScore(port: PplanPilotPort): number {
  const p = port.picks;
  return (
    p.reporting.length +
    p.bridges.length +
    p.pilotage.length +
    p.anchorages.length +
    p.noGo.length +
    p.traffic.length +
    (port.depthNote ? 1 : 0)
  );
}

/** UN/LOCODE from the Home port list, when the pilot name matches a saved port. */
export function pilotPortHomeCode(
  port: Pick<PplanPilotPort, 'name' | 'search'>,
  homePorts: readonly Pick<Port, 'name' | 'code'>[],
): string {
  const keys = new Set(
    [port.name, port.search].map((v) => normalizePilotPortName(v)).filter(Boolean),
  );
  if (!keys.size) return '';
  const hit = homePorts.find((home) => {
    const name = normalizePilotPortName(home.name);
    const code = normalizePilotPortName(home.code);
    return (!!name && keys.has(name)) || (!!code && keys.has(code));
  });
  return hit?.code?.trim().toUpperCase() ?? '';
}

/** Best catalog port for a typed or Home port name. */
export function matchPilotPort(
  ports: readonly PplanPilotPort[],
  query: string,
  overrideId = '',
): PplanPilotPort | null {
  if (overrideId) {
    const forced = ports.find((p) => p.id === overrideId);
    if (forced) return forced;
  }
  const q = normalizePilotPortName(query);
  if (!q) return null;

  const exact = ports.filter(
    (p) => normalizePilotPortName(p.name) === q || normalizePilotPortName(p.search) === q,
  );
  if (exact.length) {
    return [...exact].sort((a, b) => pickScore(b) - pickScore(a))[0] ?? null;
  }

  const loose = ports.filter((p) => {
    const n = normalizePilotPortName(p.name);
    return n.length >= 4 && (n.startsWith(q) || q.startsWith(n));
  });
  if (!loose.length) return null;
  return [...loose].sort((a, b) => pickScore(b) - pickScore(a))[0] ?? null;
}

export function pplanSailingDirectionsFromPorts(
  ports: Array<PplanPilotPort | null | undefined>,
): string {
  const books = [
    ...new Set(ports.filter((p): p is PplanPilotPort => !!p).map((p) => p.book)),
  ].sort();
  return books.map((b) => `e-${b}`).join(', ');
}

function summaryFor(section: PplanPassageSectionId, fields: Record<string, string>): string {
  switch (section) {
    case 'reporting':
      return [fields['stationName'], fields['position']].filter(Boolean).join(' · ');
    case 'bridges':
      return [fields['name'], fields['verticalClearance'] && `${fields['verticalClearance']} m`]
        .filter(Boolean)
        .join(' · ');
    case 'traffic':
    case 'noGo':
      return [fields['area'], fields['description']].filter(Boolean).join(' · ');
    case 'pilotage':
      return [fields['stationName'], fields['positionOrTime']].filter(Boolean).join(' · ');
    case 'anchorages':
      return [fields['name'], fields['position']].filter(Boolean).join(' · ');
    default: {
      const _exhaustive: never = section;
      return _exhaustive;
    }
  }
}

/** Pick rows for one passage section, departure port first. */
export function pilotPicksForSection(
  section: PplanPassageSectionId,
  dep: PplanPilotPort | null,
  arr: PplanPilotPort | null,
): PplanPilotPickChoice[] {
  const out: PplanPilotPickChoice[] = [];
  const sides: Array<{ side: 'dep' | 'arr'; port: PplanPilotPort | null }> = [
    { side: 'dep', port: dep },
    { side: 'arr', port: arr },
  ];
  for (const { side, port } of sides) {
    if (!port) continue;
    if (side === 'arr' && dep && arr && dep.id === arr.id) continue;
    const rows = port.picks[section] ?? [];
    rows.forEach((row, index) => {
      const fields: Record<string, string> = {};
      for (const [key, value] of Object.entries(row)) {
        if (key === 'cite') continue;
        fields[key] = String(value ?? '');
      }
      out.push({
        id: `${port.id}:${section}:${index}`,
        portId: port.id,
        portName: port.name,
        side,
        section,
        summary: summaryFor(section, fields),
        detail: fields['remarks'] || fields['description'] || fields['positionOrTime'] || '',
        cite: row.cite,
        fields,
      });
    });
  }
  return out;
}

export function parsePilotCatalog(raw: unknown): PplanPilotCatalog | null {
  if (!raw || typeof raw !== 'object') return null;
  const ports = (raw as { ports?: unknown }).ports;
  if (!Array.isArray(ports)) return null;
  return raw as PplanPilotCatalog;
}

/** Lowest metre figure in a clearance cell, for the bridges footnote. */
export function lowestBridgeClearanceM(values: string[]): string {
  const nums: number[] = [];
  for (const value of values) {
    for (const m of String(value || '').matchAll(/(\d+(?:\.\d+)?)/g)) {
      const n = Number(m[1]);
      if (Number.isFinite(n)) nums.push(n);
    }
  }
  if (!nums.length) return '';
  const min = Math.min(...nums);
  return Number.isInteger(min) ? String(min) : String(min);
}
