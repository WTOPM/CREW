import { describe, expect, it } from 'vitest';
import {
  etaPlansShareRouteKey,
  etaRouteIdentityHasUniqueKey,
  formatEtaRouteIdentity,
  normalizeEtaRouteIdentity,
  parseEtaRouteIdentityFromPath,
} from './eta-route-identity.util';

describe('eta-route-identity.util', () => {
  it('formats combined identity', () => {
    expect(
      formatEtaRouteIdentity({
        routeFolder: 'UF2025',
        routeNo: '0049',
        routeName: 'LVRIX - DEHAM',
      }),
    ).toBe('/UF2025 - 0049 - LVRIX - DEHAM');
  });

  it('skips empty parts', () => {
    expect(formatEtaRouteIdentity({ routeFolder: 'UF2025', routeNo: '', routeName: '' })).toBe(
      '/UF2025',
    );
    expect(formatEtaRouteIdentity({ routeFolder: '', routeNo: '0049', routeName: 'A - B' })).toBe(
      '0049 - A - B',
    );
  });

  it('normalizes folder slashes', () => {
    expect(normalizeEtaRouteIdentity({ routeFolder: '/UF2025/' }).routeFolder).toBe('UF2025');
  });

  it('parses folder from path and number-name from basename', () => {
    expect(parseEtaRouteIdentityFromPath('D:\\routes\\UF2025\\0049-LVRIX - DEHAM.csv')).toEqual({
      routeFolder: 'UF2025',
      routeNo: '0049',
      routeName: 'LVRIX - DEHAM',
    });
    expect(parseEtaRouteIdentityFromPath('2.csv')).toEqual({
      routeFolder: '',
      routeNo: '',
      routeName: '',
    });
  });

  it('treats folder + route no. as the unique key (name ignored)', () => {
    expect(etaRouteIdentityHasUniqueKey({ routeFolder: 'UF2025', routeNo: '0049' })).toBe(true);
    expect(etaRouteIdentityHasUniqueKey({ routeFolder: 'UF2025', routeNo: '' })).toBe(false);
    expect(
      etaPlansShareRouteKey(
        { routeFolder: 'UF2025', routeNo: '0049', routeName: 'A' },
        { routeFolder: '/uf2025', routeNo: '0049', routeName: 'B' },
      ),
    ).toBe(true);
    expect(
      etaPlansShareRouteKey(
        { routeFolder: 'UF2025', routeNo: '0049' },
        { routeFolder: 'UF2025', routeNo: '0050' },
      ),
    ).toBe(false);
  });
});
