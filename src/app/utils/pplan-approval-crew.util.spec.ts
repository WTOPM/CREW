import { describe, expect, it } from 'vitest';
import { createEmptyAppData } from '../data/empty-app-data';
import { createEmptyCrewMember } from '../models/crew.models';
import {
  buildPplanApprovalWrites,
  findPplanApprovalCrew,
  pplanApprovalCrewList,
  pplanApprovalSignatureSlots,
  resolvePplanApprovalCrew,
} from './pplan-approval-crew.util';

function member(
  partial: Partial<ReturnType<typeof createEmptyCrewMember>> & { id: string },
) {
  return { ...createEmptyCrewMember(), ...partial };
}

describe('pplan approval crew', () => {
  it('takes the departure Home list and matches Master, Ch.Off and 2nd Off', () => {
    const data = createEmptyAppData();
    data.crew = [
      member({
        id: 'arr-master',
        familyName: 'ARRIVAL',
        givenNames: 'Captain',
        rank: 'Master',
        onArrivalList: true,
      }),
      member({
        id: 'dep-master',
        familyName: 'SAILING',
        givenNames: 'Master',
        rank: 'Master',
        onDepartureList: true,
      }),
      member({
        id: 'co',
        familyName: 'CHIEF',
        givenNames: 'Officer',
        rank: 'Ch.Off',
        onArrivalList: true,
        onDepartureList: true,
      }),
      member({
        id: '2o',
        familyName: 'SECOND',
        givenNames: 'Officer',
        rank: '2nd Off',
        onArrivalList: true,
        onDepartureList: true,
      }),
    ];

    const list = pplanApprovalCrewList(data);
    expect(list.map((m) => m.id)).toEqual(['dep-master', 'co', '2o']);
    expect(findPplanApprovalCrew(list, 'master')?.familyName).toBe('SAILING');
    expect(buildPplanApprovalWrites(data)).toEqual([
      { name: 'Text126', occ: 0, value: 'SECOND Officer / 2nd Off' },
      { name: 'Text127', occ: 0, value: 'SAILING Master' },
      { name: 'Text128', occ: 0, value: 'CHIEF Officer' },
      { name: 'Text130', occ: 0, value: 'SECOND Officer' },
    ]);
    expect(pplanApprovalSignatureSlots(data).map((slot) => slot.field)).toEqual([
      'Text126',
      'Text127',
      'Text128',
      'Text130',
    ]);
  });

  it('falls back to the arrival list when departure is empty', () => {
    const data = createEmptyAppData();
    data.crew = [
      member({
        id: 'arr-master',
        familyName: 'ARRIVAL',
        givenNames: 'Captain',
        rank: 'Master',
        onArrivalList: true,
      }),
    ];
    expect(pplanApprovalCrewList(data).map((m) => m.id)).toEqual(['arr-master']);
    expect(buildPplanApprovalWrites(data)[0]?.value).toBe('ARRIVAL Captain');
  });

  it('leaves a role blank when that rank is not on the Home list', () => {
    const data = createEmptyAppData();
    data.crew = [
      member({
        id: 'co',
        familyName: 'CHIEF',
        givenNames: 'Officer',
        rank: 'Ch.Off',
        onDepartureList: true,
      }),
    ];
    const writes = buildPplanApprovalWrites(data);
    expect(writes.find((w) => w.name === 'Text127')).toBeUndefined();
    expect(writes.find((w) => w.name === 'Text131')).toBeUndefined();
    expect(writes.find((w) => w.name === 'Text128')?.value).toBe('CHIEF Officer');
  });

  it('matches the crew-list rank Chief Officer', () => {
    const data = createEmptyAppData();
    data.crew = [
      member({
        id: 'co',
        familyName: 'LAURENTE',
        givenNames: 'Artemio',
        rank: 'Chief Officer',
        onDepartureList: true,
      }),
    ];
    expect(findPplanApprovalCrew(pplanApprovalCrewList(data), 'chiefOfficer')?.id).toBe('co');
    expect(buildPplanApprovalWrites(data).find((w) => w.name === 'Text128')?.value).toBe(
      'LAURENTE Artemio',
    );
  });

  it('uses the crew member chosen for a printed approval line', () => {
    const data = createEmptyAppData();
    data.crew = [
      member({
        id: 'relief',
        familyName: 'RELIEF',
        givenNames: 'Mate',
        rank: 'A/B',
        onDepartureList: true,
      }),
    ];
    data.pplanLibrary.draft.approvalCrewIds.chiefOfficer = 'relief';
    expect(
      resolvePplanApprovalCrew(pplanApprovalCrewList(data), 'chiefOfficer', data.pplanLibrary.draft.approvalCrewIds)
        ?.id,
    ).toBe('relief');
    expect(buildPplanApprovalWrites(data).find((w) => w.name === 'Text128')?.value).toBe('RELIEF Mate');
  });
});
