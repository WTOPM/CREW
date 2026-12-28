import { describe, expect, it } from 'vitest';
import { createEmptyAppData } from '../data/empty-app-data';
import { createEmptyCrewMember } from '../models/crew.models';
import { normalizePplanLibrary } from '../models/pplan.models';
import {
  normalizePplanSignatureLayoutsByCrewId,
  pplanSignatureLayoutForCrew,
  seedPplanSignatureLayoutsFromDraft,
  writePplanCrewSignatureLayout,
} from './pplan-signature-layout.util';
import { pplanSignatureExtent, mmToEmu } from './pplan-voyage-signature.util';

describe('pplan signature layout by person', () => {
  it('keeps a new person on the default until that person is tuned', () => {
    expect(pplanSignatureLayoutForCrew({}, 'new-1', 'plan', 'prepared')).toEqual({
      heightMm: 7,
      offsetXMm: 0,
      offsetYMm: 0,
    });
    const saved = writePplanCrewSignatureLayout({}, 'co-1', 'plan', 'prepared', {
      heightMm: 22,
      offsetXMm: 1.5,
      offsetYMm: -2,
    });
    expect(pplanSignatureLayoutForCrew(saved, 'co-1', 'plan', 'prepared').heightMm).toBe(22);
    expect(pplanSignatureLayoutForCrew(saved, 'co-1', 'plan', 'secondOfficer').heightMm).toBe(7);
    expect(pplanSignatureLayoutForCrew(saved, 'co-1', 'ukc', 'prepared').heightMm).toBe(7);
    expect(pplanSignatureLayoutForCrew(saved, 'other', 'plan', 'prepared').heightMm).toBe(7);
  });

  it('copies a tuned voyage line onto the person who signed it', () => {
    const data = createEmptyAppData();
    data.crew = [
      {
        ...createEmptyCrewMember(),
        id: 'master-1',
        familyName: 'MASTER',
        givenNames: 'A',
        rank: 'Master',
        onDepartureList: true,
      },
    ];
    const lib = normalizePplanLibrary({
      draft: {
        approvalSignatureLayouts: {
          master: { heightMm: 16, offsetXMm: 2, offsetYMm: -1 },
        },
      },
    });
    const seeded = seedPplanSignatureLayoutsFromDraft(lib, data);
    expect(seeded.signatureLayoutsByCrewId['master-1']?.plan.master).toEqual({
      heightMm: 16,
      offsetXMm: 2,
      offsetYMm: -1,
    });
    expect(seeded.signatureLayoutsByCrewId['master-1']?.plan.prepared).toBeUndefined();
  });

  it('copies a saved person layout onto each line until that line is edited', () => {
    const saved = normalizePplanSignatureLayoutsByCrewId({
      '2o': {
        plan: { heightMm: 16, offsetXMm: 1, offsetYMm: 0 },
        ukc: { heightMm: 11, offsetXMm: 0, offsetYMm: 1 },
      },
    });
    expect(pplanSignatureLayoutForCrew(saved, '2o', 'plan', 'prepared').heightMm).toBe(16);
    expect(pplanSignatureLayoutForCrew(saved, '2o', 'plan', 'secondOfficer').heightMm).toBe(16);
    expect(pplanSignatureLayoutForCrew(saved, '2o', 'ukc', 'prepared').heightMm).toBe(11);
  });

  it('keeps Prepared by and 2nd Officer layouts apart for the same person', () => {
    let saved = writePplanCrewSignatureLayout({}, '2o', 'plan', 'prepared', {
      heightMm: 12,
      offsetXMm: 0,
      offsetYMm: 1,
    });
    saved = writePplanCrewSignatureLayout(saved, '2o', 'plan', 'secondOfficer', {
      heightMm: 18,
      offsetXMm: -2,
      offsetYMm: 0,
    });
    expect(pplanSignatureLayoutForCrew(saved, '2o', 'plan', 'prepared').heightMm).toBe(12);
    expect(pplanSignatureLayoutForCrew(saved, '2o', 'plan', 'secondOfficer').heightMm).toBe(18);
  });

  it('keeps the requested Voyage Plan height when the signature is not wider than the name cell', () => {
    const extent = pplanSignatureExtent(300, 100, 24);
    expect(extent.cy).toBe(mmToEmu(24));
  });
});
