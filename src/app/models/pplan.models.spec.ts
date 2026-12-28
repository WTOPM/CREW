import { describe, expect, it } from 'vitest';
import {
  createDefaultPplanLibrary,
  normalizePplanLibrary,
  PPLAN_PASSAGE_CAPS,
  PPLAN_UKC_DEFAULT_SPEED_ORDER,
} from './pplan.models';

describe('pplan.models', () => {
  it('defaults Dep/Arr to SLOW AHEAD and Sea to FULL AHEAD', () => {
    const lib = createDefaultPplanLibrary();
    expect(lib.draft.ukc.legs.dep.speedOrderId).toBe(PPLAN_UKC_DEFAULT_SPEED_ORDER.dep);
    expect(lib.draft.ukc.legs.sea.speedOrderId).toBe(PPLAN_UKC_DEFAULT_SPEED_ORDER.sea);
    expect(lib.draft.ukc.legs.arr.speedOrderId).toBe(PPLAN_UKC_DEFAULT_SPEED_ORDER.arr);
    expect(lib.draft.ukc.legs.dep.listAllowanceM).toBe('0');
    expect(lib.draft.ukc.legs.dep.overheadObstructionM).toBe('n/a');
    expect(lib.vessel.positionFixingOpenSeaMin).toBe('60');
  });

  it('defaults empty passage + catalogs', () => {
    const lib = createDefaultPplanLibrary();
    expect(lib.draft.passage.bridges).toEqual([]);
    expect(lib.draft.passage.minBridgeVerticalClearanceM).toBe('');
    expect(lib.catalogs.bridges).toEqual([]);
    expect(lib.catalogs.reporting).toEqual([]);
  });

  it('normalizePplanLibrary is additive for missing raw', () => {
    const n = normalizePplanLibrary({});
    expect(n.draft.ukc.legs.sea.speedOrderId).toBe('fullAhead');
    expect(n.draft.ukc.densitySea).toBe('1.025');
    expect(n.draft.passage.reporting).toEqual([]);
    expect(n.catalogs.traffic).toEqual([]);
    expect(n.draft.conditionSummarySourceName).toBe('');
    expect(n.draft.tideTablesSourceName).toBe('');
    expect(n.draft.tide.days).toEqual([]);
    expect(n.draft.tide.hourly).toEqual([]);
    expect(n.draft.tideDep.days).toEqual([]);
    expect(n.draft.depNoTideTable).toBe(false);
    expect(n.draft.arrNoTideTable).toBe(false);
    expect(n.draft.approvalSignatures).toEqual({
      prepared: true,
      master: true,
      chiefOfficer: true,
      secondOfficer: true,
      thirdOfficer: true,
    });
    expect(n.draft.ukcApprovalSignatures).toEqual(n.draft.approvalSignatures);
    expect(n.draft.approvalSignatureLayouts.prepared).toEqual({
      heightMm: 7,
      offsetXMm: 0,
      offsetYMm: 0,
    });
    expect(n.draft.approvalSignatureLayouts.master).toEqual(n.draft.approvalSignatureLayouts.prepared);
    expect(n.draft.bunkerReserve.activeFuel).toBe('ls');
    expect(n.draft.bunkerReserve.passageKind).toBe('ocean');
    expect(n.draft.bunkerReserve.robHs).toBe('');
    expect(n.draft.marsecLevel).toBe('1');
    expect(n.draft.libraryDepPortId).toBe('');
    expect(n.archives).toEqual([]);
    expect(n.plansRootPath).toBe('');
    expect(n.draft.planFolderName).toBe('');
    expect(n.draft.berthPrecautions.watch).toBe('N/A');
    expect(n.draft.berthPrecautions.others).toBe('N/A');
    expect(n.draft.berthPrecautions.extras[0]).toEqual({ label: '', value: '' });
    expect(n.draft.contingencyLines).toEqual(['', '', '', '']);
    expect(n.draft.contingencyManual).toBe(false);
    expect(n.draft.environmental.rows).toEqual([]);
    expect(n.draft.environmental.routeConsidersProtection).toBe(true);
    expect(n.environmentalZones.some((zone) => zone.id === 'sa-baltic')).toBe(true);
    expect(n.berthOptionLists.garbage).toEqual(['N/A']);
    expect(n.vessel.publications.pilotRouteingCharts).toBe('N/A');
    expect(n.pilotRouteingChartOptions).toEqual(['N/A']);
    expect(n.signatureLayoutsByCrewId).toEqual({});
  });

  it('replaces the old Pilot Charts placeholder and keeps a saved choice', () => {
    const placeholder = normalizePplanLibrary({
      vessel: { publications: { pilotRouteingCharts: 'Pilot Charts' } },
    });
    expect(placeholder.vessel.publications.pilotRouteingCharts).toBe('N/A');
    expect(placeholder.pilotRouteingChartOptions).toEqual(['N/A']);

    const saved = normalizePplanLibrary({
      vessel: { publications: { pilotRouteingCharts: 'ECDIS current overlay' } },
      pilotRouteingChartOptions: ['N/A', 'ECDIS current overlay'],
    });
    expect(saved.vessel.publications.pilotRouteingCharts).toBe('ECDIS current overlay');
    expect(saved.pilotRouteingChartOptions).toEqual(['N/A', 'ECDIS current overlay']);
  });

  it('keeps one P.PLAN archive per snapshot id', () => {
    const n = normalizePplanLibrary({
      archives: [
        { id: 'a1', snapshotId: 'snap-1', portName: 'Alger', voyageNumber: '99' },
        { id: 'a2', snapshotId: 'snap-1', portName: 'Alger', voyageNumber: '100' },
        { id: 'a3', snapshotId: 'snap-2', portName: 'Kiel', voyageNumber: '12' },
        { id: 'bad' },
      ],
    });
    expect(n.archives.map((a) => a.snapshotId)).toEqual(['snap-1', 'snap-2']);
    expect(n.archives[0]?.portName).toBe('Alger');
  });

  it('keeps an unchecked §1.24 signature flag', () => {
    const n = normalizePplanLibrary({
      draft: { approvalSignatures: { master: false } },
    });
    expect(n.draft.approvalSignatures.master).toBe(false);
    expect(n.draft.approvalSignatures.prepared).toBe(true);
    expect(n.draft.ukcApprovalSignatures.master).toBe(false);
    expect(n.draft.approvalCrewIds.chiefOfficer).toBe('');
  });

  it('keeps a UKC signature flag apart from the Voyage Plan line', () => {
    const n = normalizePplanLibrary({
      draft: {
        approvalSignatures: { prepared: false, secondOfficer: true },
        ukcApprovalSignatures: { prepared: true },
      },
    });
    expect(n.draft.approvalSignatures.prepared).toBe(false);
    expect(n.draft.approvalSignatures.secondOfficer).toBe(true);
    expect(n.draft.ukcApprovalSignatures.prepared).toBe(true);
  });

  it('keeps a chosen §1.24 crew id', () => {
    const n = normalizePplanLibrary({
      draft: { approvalCrewIds: { chiefOfficer: 'co-1' } },
    });
    expect(n.draft.approvalCrewIds.chiefOfficer).toBe('co-1');
    expect(n.draft.approvalCrewIds.master).toBe('');
  });

  it('clamps each signature size and offset, and keeps a shared layout for older voyages', () => {
    const shared = normalizePplanLibrary({
      draft: { approvalSignatureLayout: { heightMm: 40, offsetXMm: -80, offsetYMm: 1.26 } },
    });
    expect(shared.draft.approvalSignatureLayouts.master).toEqual({
      heightMm: 40,
      offsetXMm: -50,
      offsetYMm: 1.3,
    });
    expect(shared.draft.approvalSignatureLayouts.prepared).toEqual(shared.draft.approvalSignatureLayouts.master);

    const n = normalizePplanLibrary({
      draft: {
        approvalSignatureLayouts: {
          master: { heightMm: 9, offsetXMm: 1.26, offsetYMm: -2 },
          prepared: { heightMm: 40, offsetXMm: -80, offsetYMm: 0 },
        },
      },
    });
    expect(n.draft.approvalSignatureLayouts.master).toEqual({
      heightMm: 9,
      offsetXMm: 1.3,
      offsetYMm: -2,
    });
    expect(n.draft.approvalSignatureLayouts.prepared).toEqual({
      heightMm: 40,
      offsetXMm: -50,
      offsetYMm: 0,
    });
    expect(n.draft.approvalSignatureLayouts.chiefOfficer.heightMm).toBe(7);
    expect(n.draft.ukcApprovalSignatureLayouts.master).toEqual(n.draft.approvalSignatureLayouts.master);
  });

  it('keeps a UKC signature layout apart from the Voyage Plan line', () => {
    const n = normalizePplanLibrary({
      draft: {
        approvalSignatureLayouts: {
          master: { heightMm: 9, offsetXMm: 1, offsetYMm: 0 },
        },
        ukcApprovalSignatureLayouts: {
          master: { heightMm: 12, offsetXMm: -2, offsetYMm: 1.5 },
        },
      },
    });
    expect(n.draft.approvalSignatureLayouts.master.heightMm).toBe(9);
    expect(n.draft.ukcApprovalSignatureLayouts.master).toEqual({
      heightMm: 12,
      offsetXMm: -2,
      offsetYMm: 1.5,
    });
  });

  it('preserves filled UKC leg fields', () => {
    const n = normalizePplanLibrary({
      draft: {
        ukc: {
          draftFwdM: '8.00',
          legs: {
            dep: { chartDepthM: '11', catzoc: 'A2', csvPointIndex: '3' },
          },
        },
      },
    });
    expect(n.draft.ukc.draftFwdM).toBe('8.00');
    expect(n.draft.ukc.legs.dep.chartDepthM).toBe('11');
    expect(n.draft.ukc.legs.dep.catzoc).toBe('A2');
    expect(n.draft.ukc.legs.dep.csvPointIndex).toBe('3');
    expect(n.draft.ukc.legs.sea.speedOrderId).toBe('fullAhead');
  });

  it('normalizes passage rows and clamps to Word caps', () => {
    const tooMany = Array.from({ length: 8 }, (_, i) => ({
      name: `B${i}`,
      position: 'P',
      verticalClearance: '40',
      horizontalClearance: '100',
    }));
    const n = normalizePplanLibrary({
      draft: {
        passage: {
          bridges: tooMany,
          minBridgeVerticalClearanceM: '12.5',
        },
      },
      catalogs: {
        bridges: [
          {
            id: 'b1',
            nearPort: 'Hamburg',
            label: 'Köhlbrand',
            name: 'Köhlbrand Bridge',
            position: '53.5N',
            verticalClearance: '53',
            horizontalClearance: '200',
          },
        ],
      },
    });
    expect(n.draft.passage.bridges).toHaveLength(PPLAN_PASSAGE_CAPS.bridges);
    expect(n.draft.passage.bridges[0].name).toBe('B0');
    expect(n.draft.passage.minBridgeVerticalClearanceM).toBe('12.5');
    expect(n.catalogs.bridges).toHaveLength(1);
    expect(n.catalogs.bridges[0].nearPort).toBe('Hamburg');
    expect(n.catalogs.bridges[0].name).toBe('Köhlbrand Bridge');
  });
});
