import { TestBed } from '@angular/core/testing';
import { createEmptyAppData } from '../data/empty-app-data';
import { AppStateStore } from './app-state.store';
import { AppSnapshotArchiveService } from './app-snapshot-archive.service';

describe('AppSnapshotArchiveService ETA', () => {
  let state: AppStateStore;
  let archive: AppSnapshotArchiveService;

  beforeEach(() => {
    state = TestBed.inject(AppStateStore);
    state.data.set(createEmptyAppData());
    archive = TestBed.inject(AppSnapshotArchiveService);
  });

  it('saves and restores the working ETA with the program state', async () => {
    state.data.update((d) => ({
      ...d,
      ship: { ...d.ship, portOfCall: 'Alger', voyageNumber: '99', dateOfArrival: '2026-05-30' },
      etaLibrary: {
        ...d.etaLibrary,
        draft: { ...d.etaLibrary.draft, fromPort: 'Alger', toPort: 'La Spezia', name: 'Alger ETA' },
      },
    }));
    const saved = await archive.save('Alger · Voy 99');
    expect(saved?.eta?.draft.toPort).toBe('La Spezia');

    state.data.update((d) => ({
      ...d,
      etaLibrary: {
        ...d.etaLibrary,
        draft: { ...d.etaLibrary.draft, fromPort: 'Hamburg', toPort: 'Kiel', name: 'Later ETA' },
      },
    }));

    expect(archive.load(saved!.id)).toBe(true);
    expect(state.data().etaLibrary.draft.toPort).toBe('La Spezia');
    expect(state.data().etaLibrary.draft.name).toBe('Alger ETA');

    archive.reset();
    expect(state.data().etaLibrary.draft.toPort).toBe('Kiel');
  });

  it('restores ETA from the bound P.PLAN when an older snapshot has none', async () => {
    const data = createEmptyAppData();
    state.data.set({
      ...data,
      appSnapshots: [
        {
          id: 'snap-old',
          label: 'Alger',
          savedAt: '2026-05-01T00:00:00.000Z',
          portName: 'Alger',
          voyageNumber: '99',
          arrivalDate: '2026-05-30',
          data: archiveData(),
        },
      ],
      pplanLibrary: {
        ...data.pplanLibrary,
        archives: [
          {
            id: 'plan-1',
            savedAt: '2026-05-01T00:00:00.000Z',
            snapshotId: 'snap-old',
            snapshotTitle: 'Alger',
            portName: 'Alger',
            voyageNumber: '99',
            arrivalDate: '2026-05-30',
            draft: data.pplanLibrary.draft,
            etaDraft: { ...data.etaLibrary.draft, fromPort: 'Alger', toPort: 'La Spezia' },
            etaImportedRoute: null,
          },
        ],
      },
      etaLibrary: {
        ...data.etaLibrary,
        draft: { ...data.etaLibrary.draft, toPort: 'Kiel' },
      },
    });

    expect(archive.load('snap-old')).toBe(true);
    expect(state.data().etaLibrary.draft.toPort).toBe('La Spezia');
  });
});

function archiveData() {
  const data = createEmptyAppData();
  const {
    dgLibrary: _dg,
    reeferLibrary: _rf,
    etaLibrary: _eta,
    pplanLibrary: _pplan,
    shipSpeeds: _ss,
    shipFoCurve: _fo,
    seedVersion: _sv,
    appSnapshots: _as,
    dgPageArchives: _da,
    reeferPageArchives: _ra,
    ...main
  } = data;
  return main;
}
