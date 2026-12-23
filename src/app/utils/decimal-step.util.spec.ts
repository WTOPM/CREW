import { describe, expect, it } from 'vitest';
import { parseDecimalInput, stepClockTime, stepDecimalValue } from './decimal-step.util';

describe('decimal-step.util', () => {
  it('parses comma and dot decimals', () => {
    expect(parseDecimalInput('8,5')).toBe(8.5);
    expect(parseDecimalInput('8.47')).toBe(8.47);
    expect(parseDecimalInput('')).toBeNull();
    expect(parseDecimalInput('VHF 16')).toBeNull();
  });

  it('steps draft by 0.1 and keeps extra decimals', () => {
    expect(stepDecimalValue('8.5', 0.1, 1, 0)).toBe('8.6');
    expect(stepDecimalValue('8.5', 0.1, -1, 0)).toBe('8.4');
    expect(stepDecimalValue('8.47', 0.1, 1, 0)).toBe('8.57');
    expect(stepDecimalValue('8,5', 0.1, 1, 0)).toBe('8.6');
    expect(stepDecimalValue('', 0.1, 1, 0)).toBe('0.1');
    expect(stepDecimalValue('0', 0.1, -1, 0)).toBe('0');
  });

  it('steps density by 0.001 and signed CATZOC by 0.01', () => {
    expect(stepDecimalValue('1.025', 0.001, 1, 0)).toBe('1.026');
    expect(stepDecimalValue('-0.61', 0.01, -1)).toBe('-0.62');
  });

  it('steps tide time by one minute', () => {
    expect(stepClockTime('05:12', 1)).toBe('05:13');
    expect(stepClockTime('23:59', 1)).toBe('00:00');
    expect(stepClockTime('bad', 1)).toBeNull();
  });
});
