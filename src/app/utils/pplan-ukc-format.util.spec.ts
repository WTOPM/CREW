import { describe, expect, it } from 'vitest';
import {
  formatPplanUkcAxis,
  pplanMidDraftFromFa,
  pplanStaticDraftFromFa,
} from './pplan-ukc-format.util';

describe('pplan-ukc-format.util', () => {
  it('formats UKC Excel-style lat/lon', () => {
    // 6°57.8′ N ≈ 6 + 57.8/60
    const lat = 6 + 57.8 / 60;
    expect(formatPplanUkcAxis(lat, 'lat')).toMatch(/^06-57,\d N$/);
    const lon = 79 + 50.9 / 60;
    expect(formatPplanUkcAxis(lon, 'lon')).toMatch(/^079-50,\d E$/);
  });

  it('static draft = max(FWD, AFT)', () => {
    expect(pplanStaticDraftFromFa('8.00', '8.20')).toBe('8.20');
    expect(pplanStaticDraftFromFa('8.10', '8.00')).toBe('8.10');
    expect(pplanStaticDraftFromFa('', '')).toBe('');
  });

  it('mid draft follows FWD and AFT', () => {
    expect(pplanMidDraftFromFa('8.5', '8.8')).toBe('8.65');
    expect(pplanMidDraftFromFa('8.4', '8.8')).toBe('8.6');
    expect(pplanMidDraftFromFa('8.5', '')).toBe('');
  });
});
