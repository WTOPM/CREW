import type { AppData, CrewMember } from '../models/crew.models';
import { filterActiveCrewListFromData } from '../models/crew.models';
import type { PplanApprovalCrewIds, PplanApprovalSignatureKey } from '../models/pplan.models';

export type PplanApprovalRole = 'master' | 'chiefOfficer' | 'secondOfficer' | 'thirdOfficer';
export type { PplanApprovalSignatureKey };

function rankKey(rank: string): string {
  return rank
    .trim()
    .toLowerCase()
    .replace(/[./_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function matchesRole(rank: string, role: PplanApprovalRole): boolean {
  const r = rankKey(rank);
  if (!r) return false;
  if (role === 'master') return r === 'master' || r.includes('master');
  if (role === 'chiefOfficer') {
    return (
      r === 'ch off' ||
      r === 'chief off' ||
      r === 'chief officer' ||
      r === 'chief mate' ||
      r === 'c o' ||
      r === 'co' ||
      r === '1st off' ||
      r === '1st officer' ||
      r === 'first officer' ||
      r === '1 o' ||
      r.includes('chief officer') ||
      r.includes('chief mate')
    );
  }
  if (role === 'secondOfficer') {
    return (
      r === '2nd off' ||
      r === '2nd officer' ||
      r === 'second officer' ||
      r === '2nd mate' ||
      r === '2 o' ||
      r.includes('2nd officer') ||
      r.includes('second officer')
    );
  }
  return (
    r === '3rd off' ||
    r === '3rd officer' ||
    r === 'third officer' ||
    r === '3rd mate' ||
    r === '3 o' ||
    r.includes('3rd officer') ||
    r.includes('third officer')
  );
}

/** Home sailing list: departure crew, or arrival when departure is empty. */
export function pplanApprovalCrewList(data: AppData): CrewMember[] {
  const departure = filterActiveCrewListFromData(data, 'departure');
  if (departure.length) return departure;
  return filterActiveCrewListFromData(data, 'arrival');
}

export function findPplanApprovalCrew(
  crew: readonly CrewMember[],
  role: PplanApprovalRole,
): CrewMember | undefined {
  if (role === 'master') {
    const exact = crew.find((m) => rankKey(m.rank) === 'master');
    if (exact) return exact;
  }
  return crew.find((m) => matchesRole(m.rank, role));
}

function autoRoleForKey(key: PplanApprovalSignatureKey): PplanApprovalRole {
  return key === 'prepared' ? 'secondOfficer' : key;
}

/** Chosen crew id wins. A missing or stale id falls back to the rank match. */
export function resolvePplanApprovalCrew(
  crew: readonly CrewMember[],
  key: PplanApprovalSignatureKey,
  ids?: Partial<PplanApprovalCrewIds> | null,
): CrewMember | undefined {
  const picked = String(ids?.[key] ?? '').trim();
  if (picked) {
    const member = crew.find((item) => item.id === picked);
    if (member) return member;
  }
  return findPplanApprovalCrew(crew, autoRoleForKey(key));
}

export function formatPplanApprovalName(
  member: Pick<CrewMember, 'familyName' | 'givenNames'> | undefined,
): string {
  if (!member) return '';
  return [member.familyName, member.givenNames]
    .map((part) => part.trim())
    .filter(Boolean)
    .join(' ');
}

export function formatPplanApprovalNameRank(
  member: Pick<CrewMember, 'familyName' | 'givenNames' | 'rank'> | undefined,
): string {
  const name = formatPplanApprovalName(member);
  if (!name || !member) return '';
  const rank = member.rank.trim();
  return rank ? `${name} / ${rank}` : name;
}

export type PplanApprovalSlot = {
  key: PplanApprovalSignatureKey;
  field: string;
  occ: number;
  crewId: string;
  name: string;
};

function approvalSlots(data: AppData): PplanApprovalSlot[] {
  const crew = pplanApprovalCrewList(data);
  const ids = data.pplanLibrary?.draft?.approvalCrewIds;
  const second = resolvePplanApprovalCrew(crew, 'secondOfficer', ids);
  const master = resolvePplanApprovalCrew(crew, 'master', ids);
  const chief = resolvePplanApprovalCrew(crew, 'chiefOfficer', ids);
  const third = resolvePplanApprovalCrew(crew, 'thirdOfficer', ids);
  const prepared = resolvePplanApprovalCrew(crew, 'prepared', ids);
  const slots: Array<PplanApprovalSlot | null> = [
    prepared
      ? {
          key: 'prepared',
          field: 'Text126',
          occ: 0,
          crewId: prepared.id,
          name: formatPplanApprovalNameRank(prepared),
        }
      : null,
    master
      ? {
          key: 'master',
          field: 'Text127',
          occ: 0,
          crewId: master.id,
          name: formatPplanApprovalName(master),
        }
      : null,
    chief
      ? {
          key: 'chiefOfficer',
          field: 'Text128',
          occ: 0,
          crewId: chief.id,
          name: formatPplanApprovalName(chief),
        }
      : null,
    second
      ? {
          key: 'secondOfficer',
          field: 'Text130',
          occ: 0,
          crewId: second.id,
          name: formatPplanApprovalName(second),
        }
      : null,
    third
      ? {
          key: 'thirdOfficer',
          field: 'Text131',
          occ: 0,
          crewId: third.id,
          name: formatPplanApprovalName(third),
        }
      : null,
  ];
  return slots.filter((slot): slot is PplanApprovalSlot => !!slot?.name);
}

/** §1.24 FORMTEXT values. Template already prints Master / 1st–3rd Officer. */
export function buildPplanApprovalWrites(data: AppData): Array<{
  name: string;
  occ: number;
  value: string;
}> {
  return approvalSlots(data).map((slot) => ({
    name: slot.field,
    occ: slot.occ,
    value: slot.name,
  }));
}

/** Crew ids whose stored signature belongs on the matching §1.24 line. */
export function pplanApprovalSignatureSlots(data: AppData): PplanApprovalSlot[] {
  return approvalSlots(data);
}
