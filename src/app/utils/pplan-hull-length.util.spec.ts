import { describe, expect, it } from 'vitest';
import { pplanShipLengthUsable } from './pplan-hull-length.util';

describe('pplan ship length', () => {
  it('accepts LBP and LOA as ship lengths', () => {
    expect(pplanShipLengthUsable('160.70', '170.15', '25.19', '8.62')).toBe(true);
    expect(pplanShipLengthUsable('170.15', '170.15', '25.19', '8.62')).toBe(true);
  });

  it('rejects a stern-to-mast distance entered as LBP', () => {
    expect(pplanShipLengthUsable('13.65', '170.15', '25.19', '8.62')).toBe(false);
  });
});
