import type { EtaImportedRoute, EtaPlan } from '../models/eta.models';
import { normalizeEtaRouteIdentity } from './eta-route-identity.util';

/**
 * §1.22 ECDIS route storage name: folder / route number, e.g. UF2025/0049.
 * GPS is left empty — routes are not entered on GPS.
 */
export function pplanEcdisRouteStorageName(input: {
  importedRoute?: Pick<EtaImportedRoute, 'routeFolder' | 'routeNo'> | null;
  draft?: Pick<EtaPlan, 'routeFolder' | 'routeNo'> | null;
}): string {
  const fromRoute = normalizeEtaRouteIdentity(input.importedRoute ?? undefined);
  const fromDraft = normalizeEtaRouteIdentity(input.draft ?? undefined);
  const folder = fromRoute.routeFolder || fromDraft.routeFolder;
  const routeNo = fromRoute.routeNo || fromDraft.routeNo;
  if (!folder || !routeNo) return '';
  return `${folder}/${routeNo}`;
}
