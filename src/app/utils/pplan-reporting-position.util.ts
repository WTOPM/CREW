import { formatPplanUkcLatLon } from './pplan-ukc-format.util';

/** Position cell on 2M-0101 §1.13 is narrow; keep WP number only when it still fits. */
export const PPLAN_REPORTING_POSITION_MAX = 32;

export interface PplanReportingWaypointChoice {
  index: number;
  name: string;
  coords: string;
  /** Text stored on the reporting row and written to Word. */
  position: string;
  search: string;
}

export function formatPplanReportingCoords(
  lat: number | null | undefined,
  lon: number | null | undefined,
): string {
  if (lat == null || lon == null || !Number.isFinite(lat) || !Number.isFinite(lon)) return '';
  const formatted = formatPplanUkcLatLon({ lat, lon });
  if (!formatted.lat || !formatted.lon) return '';
  return `${formatted.lat} ${formatted.lon}`;
}

/** Coordinates always; waypoint number only when the combined text still fits the cell. */
export function formatPplanReportingPosition(index: number, coords: string): string {
  const point = coords.trim();
  if (!point) return '';
  const withWp = Number.isFinite(index) && index > 0 ? `WP ${Math.trunc(index)} ${point}` : point;
  return withWp.length <= PPLAN_REPORTING_POSITION_MAX ? withWp : point;
}

export function buildPplanReportingWaypointChoices(
  points: ReadonlyArray<{
    index: number;
    name?: string;
    lat: number | null;
    lon: number | null;
  }>,
): PplanReportingWaypointChoice[] {
  const out: PplanReportingWaypointChoice[] = [];
  for (const point of points) {
    const coords = formatPplanReportingCoords(point.lat, point.lon);
    if (!coords) continue;
    const name = String(point.name ?? '').trim();
    const position = formatPplanReportingPosition(point.index, coords);
    out.push({
      index: point.index,
      name,
      coords,
      position,
      search: `${point.index} wp ${point.index} ${name} ${coords} ${position}`.toLowerCase(),
    });
  }
  return out;
}
