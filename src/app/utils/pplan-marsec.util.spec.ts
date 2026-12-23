import { describe, expect, it } from 'vitest';
import {
  formatPplanMarsecWordText,
  normalizePplanMarsecLevel,
} from './pplan-marsec.util';

describe('pplan marsec', () => {
  it('defaults missing or unknown levels to 1', () => {
    expect(normalizePplanMarsecLevel('')).toBe('1');
    expect(normalizePplanMarsecLevel('9')).toBe('1');
    expect(normalizePplanMarsecLevel('2')).toBe('2');
  });

  it('writes the level with a short ISPS description', () => {
    expect(formatPplanMarsecWordText('1')).toBe(
      'MARSEC 1 — normal security, routine protective measures',
    );
    expect(formatPplanMarsecWordText('3')).toContain('exceptional security');
  });
});
