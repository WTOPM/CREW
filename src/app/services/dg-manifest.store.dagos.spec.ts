import { TestBed } from '@angular/core/testing';
import { AppStateStore } from './app-state.store';
import { DgManifestStore } from './dg-manifest.store';
import { createEmptyAppData } from '../data/empty-app-data';
import { createDgUnifeederRow } from '../models/dg-unifeeder.models';
import { normalizeDgLibrary } from '../models/dg-manifest.models';
import type { UnifeederDagosLineRow } from '../utils/dg-unifeeder-dagos-pdf.util';

function dagosLine(
  partial: Pick<UnifeederDagosLineRow, 'containerNo' | 'position'> &
    Partial<UnifeederDagosLineRow>,
): UnifeederDagosLineRow {
  return {
    loadPort: '',
    dischargePort: '',
    unNo: '',
    goodsDescription: '',
    dgClass: '',
    subRisk: '',
    packingGroup: '',
    netWeightKg: '',
    flashPoint: '',
    marinePollutant: '',
    fire: '',
    spillage: '',
    ...partial,
  };
}

describe('DgManifestStore.applyUnifeederDagosPositions', () => {
  let store: DgManifestStore;
  let state: AppStateStore;

  beforeEach(() => {
    state = TestBed.inject(AppStateStore);
    state.data.set(createEmptyAppData());
    store = TestBed.inject(DgManifestStore);
  });

  function seedOnboard(
    rows: { containerNo: string; stow: string; status?: 'onboard' | 'discharged' }[],
  ): void {
    const empty = createEmptyAppData();
    const dgLibrary = normalizeDgLibrary(empty.dgLibrary);
    state.data.set({
      ...empty,
      dgLibrary: {
        ...dgLibrary,
        unifeeder: {
          ...dgLibrary.unifeeder,
          onboard: rows.map((r) =>
            createDgUnifeederRow({
              containerNo: r.containerNo,
              stow: r.stow,
              status: r.status ?? 'onboard',
            }),
          ),
        },
      },
    });
  }

  it('overwrites stow on matching onboard rows and skips equals / discharged', () => {
    seedOnboard([
      { containerNo: 'BGBU4706312', stow: '000000' },
      { containerNo: 'BGBU4706312', stow: '000000' }, // second line same ctr
      { containerNo: 'MRKU9861852', stow: '090284' }, // already final
      { containerNo: 'HASU1202445', stow: '111111', status: 'discharged' },
    ]);

    const result = store.applyUnifeederDagosPositions([
      dagosLine({ containerNo: 'BGBU4706312', position: '071082' }),
      dagosLine({ containerNo: 'MRKU9861852', position: '090284' }),
      dagosLine({ containerNo: 'HASU1202445', position: '110404' }),
      dagosLine({ containerNo: 'ZZZZ1234567', position: '999999', unNo: '1170' }),
    ]);

    expect(result.updatedLines).toBe(2);
    expect(result.checked).toBe(2);
    expect(result.replaced).toBe(1);
    expect(result.replacedContainers).toEqual(['BGBU4706312']);
    expect(result.unchanged).toBe(1);
    expect(result.discharged).toBe(0);
    expect(result.added).toBe(1);
    expect(result.addedRowIds).toHaveLength(1);
    expect(result.unmatched).toEqual([]);

    const onboard = state.data().dgLibrary.unifeeder.onboard;
    expect(onboard.filter((r) => r.containerNo === 'BGBU4706312').map((r) => r.stow)).toEqual([
      '071082',
      '071082',
    ]);
    expect(onboard.find((r) => r.containerNo === 'MRKU9861852')?.stow).toBe('090284');
    expect(onboard.find((r) => r.containerNo === 'HASU1202445')?.stow).toBe('111111');
    expect(onboard.find((r) => r.containerNo === 'ZZZZ1234567')).toMatchObject({
      stow: '999999',
      unNo: '1170',
      status: 'onboard',
      sourceManifestId: '',
    });
  });

  it('marks onboard containers missing from Dagos as discharged', () => {
    seedOnboard([
      { containerNo: 'TRHU1197969', stow: '030182' },
      { containerNo: 'OLDCTR1111111', stow: '010101' },
      { containerNo: 'OLDCTR1111111', stow: '010101' }, // multi-line same ctr
      { containerNo: 'ALREADYOUT2222', stow: '020202', status: 'discharged' },
    ]);

    const result = store.applyUnifeederDagosPositions([
      dagosLine({ containerNo: 'TRHU1197969', position: '030199' }),
    ]);

    expect(result.checked).toBe(1);
    expect(result.replaced).toBe(1);
    expect(result.unchanged).toBe(0);
    expect(result.discharged).toBe(1);
    expect(result.dischargedContainers).toEqual(['OLDCTR1111111']);
    expect(result.added).toBe(0);

    const onboard = state.data().dgLibrary.unifeeder.onboard;
    expect(onboard.find((r) => r.containerNo === 'TRHU1197969')).toMatchObject({
      stow: '030199',
      status: 'onboard',
    });
    expect(
      onboard.filter((r) => r.containerNo === 'OLDCTR1111111').every((r) => r.status === 'discharged'),
    ).toBe(true);
    expect(onboard.find((r) => r.containerNo === 'ALREADYOUT2222')?.status).toBe('discharged');
  });

  it('inserts Dagos-only containers with cargo fields filled', () => {
    seedOnboard([{ containerNo: 'AAAA1111111', stow: '010101' }]);

    const result = store.applyUnifeederDagosPositions([
      dagosLine({ containerNo: 'AAAA1111111', position: '010101' }),
      dagosLine({
        containerNo: 'SEKU9191004',
        position: '020484',
        loadPort: 'FIHEL',
        dischargePort: 'DEEGB',
        unNo: '1170',
        goodsDescription: 'ETHANOL',
        dgClass: '3',
        packingGroup: 'II',
        netWeightKg: '18000',
        flashPoint: '+23°C',
        fire: 'F-E',
        spillage: 'S-D',
      }),
      dagosLine({
        containerNo: 'SEKU9191004',
        position: '020484',
        loadPort: 'FIHEL',
        dischargePort: 'DEEGB',
        unNo: '1170',
        goodsDescription: 'ETHANOL SOLUTION',
        dgClass: '3',
        packingGroup: 'II',
        netWeightKg: '500',
        fire: 'F-E',
        spillage: 'S-D',
      }),
    ]);

    expect(result.added).toBe(1);
    expect(result.addedRowIds).toHaveLength(2);
    expect(result.checked).toBe(1);
    expect(result.unchanged).toBe(1);

    const added = state.data().dgLibrary.unifeeder.onboard.filter((r) => r.containerNo === 'SEKU9191004');
    expect(added).toHaveLength(2);
    expect(added[0]).toMatchObject({
      stow: '020484',
      loadPort: 'FIHEL',
      dischargePort: 'DEEGB',
      unNo: '1170',
      goodsDescription: 'ETHANOL',
      dgClass: '3',
      packingGroup: 'II',
      fire: 'F-E',
      spillage: 'S-D',
      status: 'onboard',
      sourceManifestId: '',
    });
    expect(added[0]?.netWeightKg).toBeTruthy();
    expect(added[1]?.goodsDescription).toBe('ETHANOL SOLUTION');
  });
});
