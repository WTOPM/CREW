import { describe, expect, it } from 'vitest';
import { createDefaultEtaPlan } from '../models/eta.models';
import type { PplanArchiveEntry } from '../models/pplan.models';
import { createDefaultPplanLibrary } from '../models/pplan.models';
import {
  pplanArchiveTitle,
  pplanHomeEtaPortsMatch,
  pplanPlanTitle,
} from './pplan-archive-title.util';

describe('pplan archive title', () => {
  it('builds a voyage name from ports and dates', () => {
    expect(
      pplanPlanTitle({
        voyageNumber: '111',
        fromPort: 'HELSINKI',
        toPort: 'HAMBURG',
        departureDate: '2026-12-21',
        arrivalDate: '2026-12-24',
      }),
    ).toBe('Voy 111 · HELSINKI → HAMBURG · 21 Dec 2026 → 24 Dec 2026');
  });

  it('reads an older saved plan from its ETA voyage', () => {
    const eta = createDefaultEtaPlan();
    eta.fromPort = 'HELSINKI';
    eta.toPort = 'HAMBURG';
    eta.departureDate = '2026-09-21';
    eta.arrivalDate = '2026-09-30';
    const plan = {
      id: 'a1',
      savedAt: '2026-12-24T01:52:55.759Z',
      snapshotId: 'snap-1',
      snapshotTitle: 'Alger · Voy 99 · 30 May 2026',
      portName: 'HELSINKI',
      voyageNumber: '111',
      arrivalDate: '2026-09-30',
      draft: createDefaultPplanLibrary().draft,
      etaDraft: eta,
      etaImportedRoute: null,
    } satisfies PplanArchiveEntry;
    expect(pplanArchiveTitle(plan)).toBe(
      'Voy 111 · HELSINKI → HAMBURG · 21 Sep 2026 → 30 Sep 2026',
    );
  });

  it('treats empty ETA ports as no mismatch, and rejects a different filled port', () => {
    expect(pplanHomeEtaPortsMatch('Helsinki', 'Hamburg', 'HELSINKI', 'HAMBURG')).toBe(true);
    expect(pplanHomeEtaPortsMatch('Helsinki', 'Hamburg', 'BREMERHAVEN', 'HAMBURG')).toBe(false);
    expect(pplanHomeEtaPortsMatch('Helsinki', 'Hamburg', '', '')).toBe(true);
  });
});
