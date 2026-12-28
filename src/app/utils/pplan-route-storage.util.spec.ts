import { describe, expect, it } from 'vitest';
import { pplanEcdisRouteStorageName } from './pplan-route-storage.util';

describe('pplan ECDIS route storage name', () => {
  it('writes folder and route number from the ETA route', () => {
    expect(
      pplanEcdisRouteStorageName({
        importedRoute: { routeFolder: 'UF2025', routeNo: '0049' },
        draft: { routeFolder: '', routeNo: '' },
      }),
    ).toBe('UF2025/0049');
  });

  it('falls back to the ETA draft identity', () => {
    expect(
      pplanEcdisRouteStorageName({
        importedRoute: { routeFolder: '', routeNo: '' },
        draft: { routeFolder: '/UF2025/', routeNo: '0001' },
      }),
    ).toBe('UF2025/0001');
  });

  it('stays empty until both folder and route number are known', () => {
    expect(
      pplanEcdisRouteStorageName({
        importedRoute: { routeFolder: 'UF2025', routeNo: '' },
      }),
    ).toBe('');
  });
});
