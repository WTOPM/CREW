import type { PplanPublicationsSettings } from '../models/pplan.models';
import { PPLAN_PILOT_CHARTS_NA, pplanPilotChartNeedsFill } from './pplan-pilot-charts.util';
import type { PplanPilotPort } from '../models/pplan-pilot-library.models';
import navtexCatalog from '../../../public/pilot-library/navtex-stations.json';
import { pplanDistanceNm } from './pplan-route-features.util';

interface PplanNavtexStation {
  id: string;
  name: string;
  lat: number;
  lon: number;
  rangeNm: number;
}

const NAVTEX_STATIONS = (navtexCatalog.stations ?? []) as PplanNavtexStation[];

const LIBRARY_BOOKS = new Set(['NP18', 'NP19', 'NP20', 'NP55']);
const ROUTE_BOOK_NM = 30;

export interface PplanRouteLatLon {
  lat: number;
  lon: number;
}

/** ISO week / year used on §1.19, e.g. 52/2026. */
export function pplanIsoWeekEdition(date = new Date()): string {
  const utc = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const day = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((utc.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${week}/${utc.getUTCFullYear()}`;
}

/** Empty or the leftover test value can be replaced by voyage auto-fill. */
export function pplanPublicationNeedsFill(value: string): boolean {
  const text = String(value ?? '').trim();
  return !text || text === '12';
}

function bookNumber(book: string): number {
  const n = Number(String(book).replace(/\D/g, ''));
  return Number.isFinite(n) ? n : 999;
}

function addBook(books: Set<string>, book: string | undefined): void {
  const id = String(book ?? '').trim().toUpperCase();
  if (LIBRARY_BOOKS.has(id)) books.add(id);
}

function booksAlongRoute(
  ports: readonly PplanPilotPort[],
  points: readonly PplanRouteLatLon[],
): Set<string> {
  const books = new Set<string>();
  for (const point of points) {
    if (!Number.isFinite(point.lat) || !Number.isFinite(point.lon)) continue;
    let best: PplanPilotPort | null = null;
    let bestNm = Infinity;
    for (const port of ports) {
      if (port.lat == null || port.lon == null) continue;
      const nm = pplanDistanceNm(point, { lat: port.lat, lon: port.lon });
      if (nm < bestNm) {
        bestNm = nm;
        best = port;
      }
    }
    if (best && bestNm <= ROUTE_BOOK_NM) addBook(books, best.book);
  }
  return books;
}

/** Sailing Directions crossed by this voyage, from port books and the route. */
export function pplanVoyageSailingBooks(input: {
  dep: PplanPilotPort | null;
  arr: PplanPilotPort | null;
  ports: readonly PplanPilotPort[];
  route: readonly PplanRouteLatLon[];
}): string[] {
  const books = new Set<string>();
  addBook(books, input.dep?.book);
  addBook(books, input.arr?.book);
  for (const book of booksAlongRoute(input.ports, input.route)) books.add(book);
  // North Sea (NP55) to the eastern or northern Baltic crosses western Baltic NP18.
  if (books.has('NP55') && (books.has('NP19') || books.has('NP20'))) books.add('NP18');
  if (books.has('NP55') && books.has('NP20')) books.add('NP19');
  return [...books].sort((a, b) => bookNumber(a) - bookNumber(b));
}

/** ALRS parts for this region. Volume 6 part 1 is North Sea Europe; part 2 is the Baltic. */
export function pplanAlrsVolumesForBooks(books: readonly string[]): string {
  if (!books.length) return '';
  const parts = ['1(1)', '2(1)', '3(1)', '4', '5'];
  if (books.includes('NP55')) parts.push('6(1)');
  if (books.some((book) => book === 'NP18' || book === 'NP19' || book === 'NP20')) {
    parts.push('6(2)');
  }
  return `ALRS ${parts.join(', ')}`;
}

function voyagePoints(input: {
  dep: PplanPilotPort | null;
  arr: PplanPilotPort | null;
  route: readonly PplanRouteLatLon[];
}): PplanRouteLatLon[] {
  const points = input.route.filter(
    (point) => Number.isFinite(point.lat) && Number.isFinite(point.lon),
  );
  for (const port of [input.dep, input.arr]) {
    if (port?.lat == null || port.lon == null) continue;
    points.push({ lat: port.lat, lon: port.lon });
  }
  return points;
}

/** 518 kHz NAVTEX letters whose published range covers the route or the ports. */
export function pplanNavtexStationsForVoyage(input: {
  dep: PplanPilotPort | null;
  arr: PplanPilotPort | null;
  route: readonly PplanRouteLatLon[];
}): string {
  const points = voyagePoints(input);
  if (!points.length) return '';
  const ids = new Set<string>();
  for (const station of NAVTEX_STATIONS) {
    const hit = points.some(
      (point) => pplanDistanceNm(point, station) <= station.rangeNm,
    );
    if (hit) ids.add(station.id);
  }
  if (!ids.size) return '';
  return `Selected stations: ${[...ids].sort().join(', ')}`;
}

function listOfLights(books: readonly string[]): string {
  const vols: string[] = [];
  if (books.includes('NP55')) vols.push('NP75 Vol. B');
  if (books.some((book) => book === 'NP18' || book === 'NP19' || book === 'NP20')) {
    vols.push('NP76 Vol. C');
  }
  return vols.join(', ');
}

/** Publication names needed for this voyage. Empty when no port book is known. */
export function pplanPublicationsForVoyage(input: {
  dep: PplanPilotPort | null;
  arr: PplanPilotPort | null;
  ports: readonly PplanPilotPort[];
  route: readonly PplanRouteLatLon[];
}): Partial<PplanPublicationsSettings> | null {
  const books = pplanVoyageSailingBooks(input);
  if (!books.length) return null;
  return {
    admiraltySailingDirections: books.map((book) => `e-${book}`).join(', '),
    admiraltyListOfLights: listOfLights(books),
    admiraltyListOfRadioSignals: pplanAlrsVolumesForBooks(books),
    navtexAreas: pplanNavtexStationsForVoyage(input),
    admiraltyTideTables: 'Admiralty TotalTide',
    pilotRouteingCharts: PPLAN_PILOT_CHARTS_NA,
    others: 'NP100 Mariner’s Handbook',
    navareaNote: 'NAVAREA I',
  };
}

/** Fill only blank or leftover test fields. */
export function pplanPublicationsFillPatch(
  current: PplanPublicationsSettings,
  voyage: Partial<PplanPublicationsSettings>,
): Partial<PplanPublicationsSettings> {
  const patch: Partial<PplanPublicationsSettings> = {};
  const keys = [
    'admiraltySailingDirections',
    'admiraltyListOfLights',
    'admiraltyListOfRadioSignals',
    'navtexAreas',
    'admiraltyTideTables',
    'pilotRouteingCharts',
    'others',
    'navareaNote',
  ] as const;
  for (const key of keys) {
    const value = voyage[key];
    const previousAuto =
      key === 'admiraltyListOfRadioSignals' &&
      current[key].trim() === 'Admiralty List of Radio Signals';
    const needsFill =
      key === 'pilotRouteingCharts'
        ? pplanPilotChartNeedsFill(current[key])
        : pplanPublicationNeedsFill(current[key]);
    if (!value || (!needsFill && !previousAuto)) continue;
    patch[key] = value;
  }
  return patch;
}
