import { describe, expect, it } from 'vitest';
import {
  computePplanVisibleWaypoints,
  pplanWaypointListTotals,
  setPplanWaypointHidden,
  syncPplanWaypointRowsFromCsv,
  type PplanWaypointRow,
} from './pplan-waypoint-list.util';

function row(
  partial: Partial<PplanWaypointRow> & { sourceIndex: number; baseDistanceNm: number },
): PplanWaypointRow {
  return {
    id: `id-${partial.sourceIndex}`,
    name: `WP${partial.sourceIndex}`,
    lat: 56,
    lon: 10,
    course: 90,
    hidden: false,
    distanceOverrideNm: null,
    ukc: '',
    fixingMethod: '',
    fixIntervalMin: '',
    ...partial,
  };
}

describe('pplan-waypoint-list.util', () => {
  it('syncs from CSV with base distances', () => {
    const list = syncPplanWaypointRowsFromCsv({
      sourceName: '2.csv',
      points: [
        {
          index: 1,
          name: 'berth',
          lat: 56.1,
          lon: 10.2,
          course: 0,
          distanceNm: 0,
          ttlDistNm: 0,
        },
        {
          index: 2,
          name: 'BUGHT',
          lat: 56.2,
          lon: 10.3,
          course: 45,
          distanceNm: 1.5,
          ttlDistNm: 1.5,
        },
      ],
    });
    expect(list.sourceName).toBe('2.csv');
    expect(list.rows).toHaveLength(2);
    expect(list.rows[1]!.baseDistanceNm).toBe(1.5);
    expect(list.rows[1]!.hidden).toBe(false);
  });

  it('hiding a middle WP merges distance so total is unchanged', () => {
    const rows = [
      row({ sourceIndex: 1, baseDistanceNm: 0 }),
      row({ sourceIndex: 2, baseDistanceNm: 2 }),
      row({ sourceIndex: 3, baseDistanceNm: 3 }),
      row({ sourceIndex: 4, baseDistanceNm: 5 }),
    ];
    const before = pplanWaypointListTotals(rows);
    expect(before.totalNm).toBe(10);

    const hidden = setPplanWaypointHidden(rows, 'id-2', true);
    const after = computePplanVisibleWaypoints(hidden);
    expect(after).toHaveLength(3);
    expect(after[1]!.distanceNm).toBe(5); // 2+3 merged into WP3
    expect(after[2]!.distanceNm).toBe(5);
    expect(pplanWaypointListTotals(hidden).totalNm).toBe(10);
    expect(after[0]!.distanceToGoNm).toBe(10);
    expect(after[2]!.distanceToGoNm).toBe(0);
  });

  it('unhiding restores split base distances', () => {
    let rows = [
      row({ sourceIndex: 1, baseDistanceNm: 0 }),
      row({ sourceIndex: 2, baseDistanceNm: 4 }),
      row({ sourceIndex: 3, baseDistanceNm: 6 }),
    ];
    rows = setPplanWaypointHidden(rows, 'id-2', true);
    expect(pplanWaypointListTotals(rows).totalNm).toBe(10);
    rows = setPplanWaypointHidden(rows, 'id-2', false);
    const vis = computePplanVisibleWaypoints(rows);
    expect(vis).toHaveLength(3);
    expect(vis[1]!.distanceNm).toBe(4);
    expect(vis[2]!.distanceNm).toBe(6);
    expect(pplanWaypointListTotals(rows).totalNm).toBe(10);
  });
});
