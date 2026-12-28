import type { PplanPilotPort } from '../models/pplan-pilot-library.models';
import navtexCatalog from '../../../public/pilot-library/navtex-stations.json';
import { matchPilotPort } from './pplan-pilot-library.util';
import { pplanDistanceNm } from './pplan-route-features.util';
import { formatPplanUkcLatLon } from './pplan-ukc-format.util';

/** Word §1.10 station table has three rows. */
export const PPLAN_WEATHER_STATION_ROWS = 3;

const PORT_MATCH_NM = 20;
const NEAREST_PORT_NM = 12;

interface PplanNavtexStation {
  id: string;
  name: string;
  lat: number;
  lon: number;
  rangeNm: number;
  timesUtc?: string[];
}

export interface PplanWeatherPoint {
  lat: number;
  lon: number;
}

export interface PplanWeatherStationRow {
  name: string;
  frequency: string;
  timeUtc: string;
}

export interface PplanWeatherFill {
  lines: [string, string, string, string];
  stations: PplanWeatherStationRow[];
  summary: string;
}

const NAVTEX_STATIONS = (navtexCatalog.stations ?? []) as PplanNavtexStation[];
const NAVTEX_KHZ = Number(navtexCatalog.frequencyKhz) || 518;

const METAREA_INFO: Record<string, { title: string; issuer: string }> = {
  I: {
    title: 'METAREA I / NAVAREA I, North Sea and Baltic Sea',
    issuer: 'United Kingdom',
  },
  II: {
    title: 'METAREA II / NAVAREA II',
    issuer: 'France',
  },
  III: {
    title: 'METAREA III / NAVAREA III, Mediterranean and Black Seas',
    issuer: 'Greece',
  },
};

function finitePoint(point: { lat: number | null; lon: number | null }): point is PplanWeatherPoint {
  return (
    point.lat != null &&
    point.lon != null &&
    Number.isFinite(point.lat) &&
    Number.isFinite(point.lon)
  );
}

function formatPoint(point: PplanWeatherPoint): string {
  const coords = formatPplanUkcLatLon(point);
  return `${coords.lat} ${coords.lon}`.trim();
}

function formatUtcList(times: readonly string[] | undefined): string {
  if (!times?.length) return '';
  return times
    .map((raw) => {
      const digits = String(raw).replace(/\D/g, '').padStart(4, '0');
      return `${digits.slice(0, 2)}:${digits.slice(2, 4)}`;
    })
    .join(', ');
}

/**
 * METAREA from published GMDSS limits.
 * I: North Atlantic east of 35°W, 48°27'N to 75°N, including the North Sea and Baltic.
 * III: Mediterranean and Black Seas, east of the Strait of Gibraltar.
 * II: Atlantic east of 35°W, 7°N to 48°27'N, including the Strait of Gibraltar.
 */
export function pplanMetareaOf(point: PplanWeatherPoint): string {
  const { lat, lon } = point;
  if (lon >= -35 && lat >= 48.45 && lat <= 75) return 'I';
  const mediterranean = lat >= 30.2 && lat <= 45.9 && lon >= -5 && lon <= 36.3;
  const blackSea = lat >= 40.9 && lat <= 47.4 && lon >= 27.4 && lon <= 41.9;
  if (mediterranean || blackSea) return 'III';
  if (lat >= 7 && lat < 48.45 && lon >= -35) return 'II';
  return '';
}

function nearestPort(
  point: PplanWeatherPoint,
  ports: readonly PplanPilotPort[],
  maxNm: number,
): PplanPilotPort | null {
  let best: PplanPilotPort | null = null;
  let bestNm = maxNm;
  for (const port of ports) {
    if (port.lat == null || port.lon == null) continue;
    const nm = pplanDistanceNm(point, { lat: port.lat, lon: port.lon });
    if (nm > bestNm) continue;
    if (
      !best ||
      nm < bestNm - 0.05 ||
      (Math.abs(nm - bestNm) <= 0.05 && port.name.length < best.name.length)
    ) {
      best = port;
      bestNm = nm;
    }
  }
  return best;
}

function endName(input: {
  point: PplanWeatherPoint | null;
  homeName: string;
  overrideId: string;
  ports: readonly PplanPilotPort[];
}): string {
  if (!input.point) return input.homeName.trim();
  const matched = matchPilotPort(input.ports, input.homeName, input.overrideId);
  if (
    matched?.lat != null &&
    matched.lon != null &&
    pplanDistanceNm(input.point, { lat: matched.lat, lon: matched.lon }) <= PORT_MATCH_NM
  ) {
    return matched.name;
  }
  return nearestPort(input.point, input.ports, NEAREST_PORT_NM)?.name ?? '';
}

function voyagePoints(input: {
  route: readonly PplanWeatherPoint[];
  ports: readonly PplanPilotPort[];
  homeDep: string;
  homeArr: string;
  depPortId: string;
  arrPortId: string;
}): PplanWeatherPoint[] {
  const points = input.route.filter(finitePoint);
  if (points.length) return points;
  const out: PplanWeatherPoint[] = [];
  for (const [name, id] of [
    [input.homeDep, input.depPortId],
    [input.homeArr, input.arrPortId],
  ] as const) {
    const port = matchPilotPort(input.ports, name, id);
    if (port?.lat == null || port.lon == null) continue;
    out.push({ lat: port.lat, lon: port.lon });
  }
  return out;
}

interface CoveringStation {
  station: PplanNavtexStation;
  covered: Set<number>;
  minNm: number;
}

function coveringStations(points: readonly PplanWeatherPoint[]): CoveringStation[] {
  const out: CoveringStation[] = [];
  for (const station of NAVTEX_STATIONS) {
    const covered = new Set<number>();
    let minNm = Infinity;
    points.forEach((point, index) => {
      const nm = pplanDistanceNm(point, station);
      if (nm < minNm) minNm = nm;
      if (nm <= station.rangeNm) covered.add(index);
    });
    if (covered.size) out.push({ station, covered, minNm });
  }
  return out;
}

/** Three stations that together cover the most of the route, then the closest. */
export function pplanWeatherStationsForRoute(
  points: readonly PplanWeatherPoint[],
): PplanWeatherStationRow[] {
  const candidates = coveringStations(points);
  const picked: CoveringStation[] = [];
  const uncovered = new Set(points.map((_, index) => index));
  while (picked.length < PPLAN_WEATHER_STATION_ROWS && candidates.length) {
    candidates.sort((a, b) => {
      const aNew = [...a.covered].filter((index) => uncovered.has(index)).length;
      const bNew = [...b.covered].filter((index) => uncovered.has(index)).length;
      return (
        bNew - aNew ||
        b.covered.size - a.covered.size ||
        a.minNm - b.minNm ||
        a.station.id.localeCompare(b.station.id)
      );
    });
    const next = candidates.shift();
    if (!next) break;
    picked.push(next);
    for (const index of next.covered) uncovered.delete(index);
  }
  return picked.map((item) => ({
    name: `NAVTEX ${item.station.name} [${item.station.id}]`,
    frequency: `${NAVTEX_KHZ} kHz`,
    timeUtc: formatUtcList(item.station.timesUtc),
  }));
}

function metareaLine(points: readonly PplanWeatherPoint[]): { text: string; areas: string[] } {
  const areas: string[] = [];
  for (const point of points) {
    const area = pplanMetareaOf(point);
    if (area && !areas.includes(area)) areas.push(area);
  }
  if (!areas.length) return { text: '', areas };
  const titles = areas.map((area) => METAREA_INFO[area]?.title || `METAREA ${area}`);
  return { text: titles.join('. ') + '.', areas };
}

function sourceLine(areas: readonly string[], letters: readonly string[]): string {
  const navtex = letters.length
    ? `NAVTEX ${NAVTEX_KHZ} kHz, stations ${letters.join(', ')}`
    : '';
  const safety = areas
    .map((area) => {
      const issuer = METAREA_INFO[area]?.issuer;
      return issuer
        ? `METAREA ${area} SafetyNET, issuing service ${issuer}`
        : `METAREA ${area} SafetyNET`;
    })
    .join('; ');
  if (navtex && safety) return `Weather forecasts and warnings from ${navtex}; ${safety}.`;
  if (navtex) return `Weather forecasts and warnings from ${navtex}.`;
  if (safety) return `Weather forecasts and warnings from ${safety}.`;
  return '';
}

function radioLine(alrs: string, hasStations: boolean): string {
  const book = /3\s*\(1\)/.test(alrs) ? 'ALRS 3(1)' : 'ALRS Volume 3';
  if (hasStations) return `NAVTEX times are UTC in the table. Full broadcast details are in ${book}.`;
  return `Full broadcast details are in ${book}.`;
}

/** §1.10: where the voyage is, and where weather information is obtained. */
export function buildPplanWeatherFill(input: {
  homeDep?: string;
  homeArr?: string;
  depPortId?: string;
  arrPortId?: string;
  ports?: readonly PplanPilotPort[];
  route: readonly { lat: number | null; lon: number | null }[];
  alrs?: string;
}): PplanWeatherFill | null {
  const ports = input.ports ?? [];
  const route = input.route.filter(finitePoint);
  const points = voyagePoints({
    route,
    ports,
    homeDep: input.homeDep ?? '',
    homeArr: input.homeArr ?? '',
    depPortId: input.depPortId ?? '',
    arrPortId: input.arrPortId ?? '',
  });
  if (!points.length) return null;

  const start = points[0]!;
  const end = points[points.length - 1]!;
  const from = endName({
    point: start,
    homeName: input.homeDep ?? '',
    overrideId: input.depPortId ?? '',
    ports,
  });
  const to = endName({
    point: end,
    homeName: input.homeArr ?? '',
    overrideId: input.arrPortId ?? '',
    ports,
  });
  const passage =
    from && to
      ? `Passage ${from} to ${to}. ${formatPoint(start)} to ${formatPoint(end)}.`
      : `Passage ${formatPoint(start)} to ${formatPoint(end)}.`;

  const covering = coveringStations(points)
    .map((item) => item.station.id)
    .sort((a, b) => a.localeCompare(b));
  const stations = pplanWeatherStationsForRoute(points);
  const met = metareaLine(points);
  const lines: [string, string, string, string] = [
    passage,
    met.text,
    sourceLine(met.areas, covering),
    radioLine(input.alrs ?? '', stations.length > 0),
  ];
  const summary = stations.length
    ? `${from && to ? `${from} → ${to}` : 'Route'} · ${stations.map((row) => row.name.replace(/^NAVTEX /, '')).join(', ')}`
    : from && to
      ? `${from} → ${to}`
      : 'Route';
  return { lines, stations, summary };
}

/** Build §1.10 from the saved plan, route and pilot ports. */
export function buildPplanWeatherFillFromData(
  data: {
    ship: { portOfCall: string; nextPortOfCall: string };
    pplanLibrary: {
      draft: {
        libraryDepPortId: string;
        libraryArrPortId: string;
        waypointList?: { rows: Array<{ lat: number | null; lon: number | null; hidden?: boolean }> };
      };
      vessel: { publications: { admiraltyListOfRadioSignals: string } };
    };
    etaLibrary: { importedRoute?: { points: Array<{ lat: number | null; lon: number | null }> } | null };
  },
  ports: readonly PplanPilotPort[] = [],
): PplanWeatherFill | null {
  const working = data.pplanLibrary.draft.waypointList?.rows ?? [];
  const visible = working.filter((row) => !row.hidden && finitePoint(row));
  const route = visible.length
    ? visible
    : (data.etaLibrary.importedRoute?.points ?? []).filter(finitePoint);
  return buildPplanWeatherFill({
    homeDep: data.ship.portOfCall,
    homeArr: data.ship.nextPortOfCall,
    depPortId: data.pplanLibrary.draft.libraryDepPortId,
    arrPortId: data.pplanLibrary.draft.libraryArrPortId,
    ports,
    route,
    alrs: data.pplanLibrary.vessel.publications.admiraltyListOfRadioSignals,
  });
}
