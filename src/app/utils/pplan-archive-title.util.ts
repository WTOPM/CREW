import type { EtaPlan } from '../models/eta.models';
import type { PplanArchiveEntry } from '../models/pplan.models';
import { etaPlanArrivalLocal } from './eta-calculator.util';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export interface PplanPlanTitleParts {
  voyageNumber?: string | null;
  fromPort?: string | null;
  toPort?: string | null;
  departureDate?: string | null;
  arrivalDate?: string | null;
}

/** `21 Dec 2026` from an ISO or `21.12.2026` date. */
export function pplanPlanDateLabel(raw: string | null | undefined): string {
  const value = String(raw ?? '').trim();
  const iso = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
  const dmy = value.match(/^(\d{2})\.(\d{2})\.(\d{4})$/);
  const year = iso?.[1] ?? dmy?.[3] ?? '';
  const month = iso?.[2] ?? dmy?.[2] ?? '';
  const day = iso?.[3] ?? dmy?.[1] ?? '';
  if (!year || !month || !day) return value;
  const mon = MONTHS[Number(month) - 1] ?? month;
  return `${day} ${mon} ${year}`;
}

/** Next-port arrival from the ETA calculator, then the ETA arrival date. */
export function pplanPlanArrivalDate(
  eta: Pick<
    EtaPlan,
    | 'departureDate'
    | 'departureTime'
    | 'departureUtcOffsetHours'
    | 'arrivalUtcOffsetHours'
    | 'fromPort'
    | 'toPort'
    | 'legs'
    | 'intermediatePorts'
    | 'scenario'
    | 'arrivalDate'
  >,
): string {
  return (etaPlanArrivalLocal(eta)?.dateIso || String(eta.arrivalDate ?? '').trim()).trim();
}

/** Voyage, both ports and both dates, for Save plan and the Plans list. */
export function pplanPlanTitle(parts: PplanPlanTitleParts): string {
  const voyage = String(parts.voyageNumber ?? '').trim();
  const from = String(parts.fromPort ?? '').trim();
  const to = String(parts.toPort ?? '').trim();
  const departure = pplanPlanDateLabel(parts.departureDate);
  const arrival = pplanPlanDateLabel(parts.arrivalDate);
  const route = from && to ? `${from} → ${to}` : from || to;
  const dates = departure && arrival ? `${departure} → ${arrival}` : departure || arrival;
  return [voyage ? `Voy ${voyage}` : '', route, dates].filter(Boolean).join(' · ') || 'P.PLAN';
}

/** Display name for a saved plan. Older saves still carry the ETA ports and dates. */
export function pplanArchiveTitle(plan: PplanArchiveEntry): string {
  const eta = plan.etaDraft;
  return pplanPlanTitle({
    voyageNumber: plan.voyageNumber,
    fromPort: eta?.fromPort || plan.portName,
    toPort: eta?.toPort || '',
    departureDate: eta?.departureDate || '',
    arrivalDate: (eta ? pplanPlanArrivalDate(eta) : '') || plan.arrivalDate || '',
  });
}

export function pplanArchiveSavedLabel(savedAt: string): string {
  const date = pplanPlanDateLabel(savedAt);
  return date && date !== savedAt.trim() ? `Saved ${date}` : 'Saved';
}

/**
 * Same port rule as the P.PLAN Home ↔ ETA check.
 * Empty ETA ports are not a mismatch. A filled ETA port must equal Home.
 */
export function pplanHomeEtaPortsMatch(
  homeFrom: string,
  homeTo: string,
  etaFrom: string,
  etaTo: string,
): boolean {
  const dep = homeFrom.trim().toLowerCase();
  const arr = homeTo.trim().toLowerCase();
  const from = etaFrom.trim().toLowerCase();
  const to = etaTo.trim().toLowerCase();
  if (!from && !to) return true;
  return (!from || from === dep) && (!to || to === arr);
}
