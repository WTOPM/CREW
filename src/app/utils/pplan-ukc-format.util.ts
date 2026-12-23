import {
  decimalToEtaGpsDmsDraft,
  type EtaGpsCoords,
  isValidEtaGpsCoords,
} from './eta-gps.util';

/**
 * UKC Excel sample style: `06-57.8 N` / `079-50.9 E`
 * (degrees-hyphen-minutes.tenths + hemisphere).
 */
export function formatPplanUkcAxis(value: number, kind: 'lat' | 'lon'): string {
  const draft = decimalToEtaGpsDmsDraft(value, kind, 'ddm');
  const degPad = kind === 'lon' ? 3 : 2;
  const deg = String(Number(draft.deg)).padStart(degPad, '0');
  const tenths = draft.sec.slice(0, 1) || '0';
  // Template sample uses comma decimal minutes: `06-57,8 N`
  return `${deg}-${draft.min},${tenths} ${draft.hemi}`;
}

export function formatPplanUkcLatLon(coords: EtaGpsCoords | null | undefined): {
  lat: string;
  lon: string;
} {
  if (!isValidEtaGpsCoords(coords)) return { lat: '', lon: '' };
  return {
    lat: formatPplanUkcAxis(coords.lat, 'lat'),
    lon: formatPplanUkcAxis(coords.lon, 'lon'),
  };
}

/** Mid draft = (FWD + AFT) / 2. Empty until both ends parse. */
export function pplanMidDraftFromFa(fwd: string, aft: string): string {
  const f = parseDraftM(fwd);
  const a = parseDraftM(aft);
  if (f == null || a == null) return '';
  const mid = Math.round(((f + a) / 2) * 100) / 100;
  return Number.isInteger(mid * 10) ? mid.toFixed(1) : mid.toFixed(2);
}

/** max(FWD, AFT) as static draft string, or '' if neither parses. */
export function pplanStaticDraftFromFa(fwd: string, aft: string): string {
  const f = parseDraftM(fwd);
  const a = parseDraftM(aft);
  if (f == null && a == null) return '';
  if (f == null) return formatDraftM(a!);
  if (a == null) return formatDraftM(f);
  return formatDraftM(Math.max(f, a));
}

function parseDraftM(raw: string): number | null {
  const n = Number(String(raw ?? '').trim().replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : null;
}

function formatDraftM(n: number): string {
  return (Math.round(n * 100) / 100).toFixed(2);
}
