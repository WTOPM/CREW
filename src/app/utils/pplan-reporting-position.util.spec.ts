import { describe, expect, it } from 'vitest';
import {
  buildPplanReportingWaypointChoices,
  formatPplanReportingPosition,
} from './pplan-reporting-position.util';

describe('pplan reporting position', () => {
  it('writes coordinates and the waypoint number when they fit', () => {
    const coords = '55-39,4 N 021-08,0 E';
    expect(formatPplanReportingPosition(12, coords)).toBe(`WP 12 ${coords}`);
  });

  it('keeps coordinates only when the waypoint number would overflow the cell', () => {
    const coords = '55-39,35 N 021-07,99 E plus extra text';
    expect(formatPplanReportingPosition(12, coords)).toBe(coords);
  });

  it('builds searchable choices and skips points without coordinates', () => {
    const choices = buildPplanReportingWaypointChoices([
      { index: 1, name: 'GOFREP', lat: 59.5, lon: 24.7 },
      { index: 2, name: '', lat: null, lon: null },
    ]);
    expect(choices).toHaveLength(1);
    expect(choices[0]?.name).toBe('GOFREP');
    expect(choices[0]?.position.startsWith('WP 1 ')).toBe(true);
    expect(choices[0]?.search).toContain('gofrep');
  });
});
