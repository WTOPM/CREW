import { describe, expect, it } from 'vitest';
import {
  formatPplanCatzocAllowance,
  normalizePplanCatzocCode,
  parsePplanChartDepthM,
  pplanCatzocAllowanceM,
} from './pplan-catzoc.util';

describe('pplan-catzoc.util', () => {
  it('parses chart depth', () => {
    expect(parsePplanChartDepthM('11.0')).toBe(11);
    expect(parsePplanChartDepthM('11,5')).toBe(11.5);
    expect(parsePplanChartDepthM('')).toBeNull();
    expect(parsePplanChartDepthM(-1)).toBeNull();
  });

  it('computes IHO allowances as negative metres', () => {
    expect(pplanCatzocAllowanceM('A1', 11)).toBeCloseTo(-(0.5 + 0.11), 6);
    expect(pplanCatzocAllowanceM('A2', 23)).toBeCloseTo(-(1.0 + 0.46), 6);
    expect(pplanCatzocAllowanceM('B', 15)).toBeCloseTo(-(1.0 + 0.3), 6);
    expect(pplanCatzocAllowanceM('C', 20)).toBeCloseTo(-(2.0 + 1.0), 6);
    expect(pplanCatzocAllowanceM('D', 10)).toBeNull();
    expect(pplanCatzocAllowanceM('U', 10)).toBeNull();
  });

  it('formats allowance for Excel', () => {
    expect(formatPplanCatzocAllowance(-(0.5 + 0.11))).toBe('-0.61');
    expect(formatPplanCatzocAllowance(null)).toBe('');
  });

  it('normalizes CATZOC codes', () => {
    expect(normalizePplanCatzocCode('a1')).toBe('A1');
    expect(normalizePplanCatzocCode('bogus')).toBe('A1');
  });
});
