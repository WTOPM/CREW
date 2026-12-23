import { describe, expect, it } from 'vitest';
import { createEmptyAppData } from '../data/empty-app-data';
import {
  appSnapshotListTitle,
  appSnapshotMatchesSearch,
  appSnapshotVoyageKey,
  appSnapshotVoyageKeyIsComplete,
  extractMainAppSnapshot,
  findAppSnapshotByVoyageKey,
  mergeMainAppSnapshotIntoLive,
} from './app-snapshot.util';

describe('app snapshot list title', () => {
  it('drops the vessel name and matches search on port / voyage / date', () => {
    const entry = {
      label: 'HANNA · Alger · Voy 99 · 30 May 2026',
      portName: 'Alger',
      voyageNumber: '99',
      arrivalDate: '2026-05-30',
      data: { ship: { name: 'HANNA' } },
    };
    expect(appSnapshotListTitle(entry)).toBe('Alger · Voy 99 · 30 May 2026');
    expect(appSnapshotMatchesSearch(entry, 'voy 99')).toBe(true);
    expect(appSnapshotMatchesSearch(entry, 'hanna')).toBe(false);
    expect(appSnapshotMatchesSearch(entry, 'alger')).toBe(true);
  });
});

describe('app snapshot voyage key', () => {
  it('matches port + voyage + arrival date case-insensitively', () => {
    const entries = [
      { id: '1', portName: 'Alger', voyageNumber: '99', arrivalDate: '2026-05-30' },
      { id: '2', portName: 'Oran', voyageNumber: '99', arrivalDate: '2026-05-30' },
    ];
    const hit = findAppSnapshotByVoyageKey(entries, {
      portName: 'alger',
      voyageNumber: '99',
      arrivalDate: '2026-05-30',
    });
    expect(hit?.id).toBe('1');
  });

  it('does not match when any key part is missing', () => {
    expect(
      appSnapshotVoyageKeyIsComplete({
        portName: 'Alger',
        voyageNumber: '99',
        arrivalDate: '',
      }),
    ).toBe(false);
    expect(
      findAppSnapshotByVoyageKey(
        [{ id: '1', portName: 'Alger', voyageNumber: '99', arrivalDate: '2026-05-30' }],
        { portName: 'Alger', voyageNumber: '99', arrivalDate: '' },
      ),
    ).toBeUndefined();
  });

  it('builds a stable key', () => {
    expect(
      appSnapshotVoyageKey({
        portName: ' Alger ',
        voyageNumber: '99',
        arrivalDate: '2026-05-30',
      }),
    ).toBe(appSnapshotVoyageKey({ portName: 'alger', voyageNumber: '99', arrivalDate: '2026-05-30' }));
  });
});

describe('app snapshot excludes ETA library, P.PLAN and ship speeds', () => {
  it('extractMainAppSnapshot omits etaLibrary, pplanLibrary and shipSpeeds', () => {
    const data = createEmptyAppData();
    data.etaLibrary = {
      ...data.etaLibrary,
      draft: { ...data.etaLibrary.draft, name: 'Keep me' },
      plans: [
        {
          ...data.etaLibrary.draft,
          id: 'p1',
          name: 'Saved voyage',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      ],
    };
    data.pplanLibrary = {
      ...data.pplanLibrary,
      draft: { ...data.pplanLibrary.draft, name: 'Keep P.PLAN' },
    };
    data.shipSpeeds = data.shipSpeeds.map((row) =>
      row.id === 'seaSpeed' ? { ...row, rpm: '90', speedKn: '18' } : row,
    );
    const snap = extractMainAppSnapshot(data) as Record<string, unknown>;
    expect(snap['etaLibrary']).toBeUndefined();
    expect(snap['pplanLibrary']).toBeUndefined();
    expect(snap['shipSpeeds']).toBeUndefined();
    expect(snap['shipFoCurve']).toBeUndefined();
    expect(snap['dgLibrary']).toBeUndefined();
    expect(snap['reeferLibrary']).toBeUndefined();
  });

  it('mergeMainAppSnapshotIntoLive does not require etaLibrary on the snapshot', () => {
    const live = createEmptyAppData();
    live.etaLibrary = {
      ...live.etaLibrary,
      draft: { ...live.etaLibrary.draft, name: 'Live ETA' },
    };
    const snap = extractMainAppSnapshot(createEmptyAppData());
    const merged = mergeMainAppSnapshotIntoLive(live, snap) as Record<string, unknown>;
    // Snapshot payload itself has no eta; StorageService overlays live.etaLibrary on apply.
    expect(merged['etaLibrary']).toBeUndefined();
    expect(merged['pplanLibrary']).toBeUndefined();
    expect(merged['shipSpeeds']).toBeUndefined();
    expect(merged['shipFoCurve']).toBeUndefined();
  });
});
