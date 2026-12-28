import { describe, expect, it } from 'vitest';
import { createEmptyAppData } from '../data/empty-app-data';
import { pplanShipAirDraftFromData, pplanShipAirDraftM } from './pplan-air-draft.util';

const base = {
  heightKeelToMastTop: '46.7',
  draftFwdM: '8.0',
  draftAftM: '8.0',
  shipDraftFore: '',
  shipDraftAft: '',
  lbpM: '',
  aftDraftToHighestM: '',
  fwAllowanceMm: '',
  densities: [] as string[],
};

describe('pplan ship air draft', () => {
  it('falls back to keel–mast minus the deeper draft', () => {
    expect(pplanShipAirDraftM({ ...base, draftAftM: '8.2' })).toBe('38.5');
  });

  it('uses the UKC trim formula when LBP and aft-to-highest are set', () => {
    expect(
      pplanShipAirDraftM({
        ...base,
        draftFwdM: '8.0',
        draftAftM: '9.0',
        lbpM: '180',
        aftDraftToHighestM: '3.75',
        densities: ['1.025'],
      }),
    ).toBe('37.7');
  });

  it('keeps the greatest air draft across voyage densities', () => {
    const sea = pplanShipAirDraftM({
      ...base,
      lbpM: '180',
      aftDraftToHighestM: '3.75',
      fwAllowanceMm: '150',
      densities: ['1.000', '1.025'],
    });
    const fresh = pplanShipAirDraftM({
      ...base,
      lbpM: '180',
      aftDraftToHighestM: '3.75',
      fwAllowanceMm: '150',
      densities: ['1.000'],
    });
    expect(Number(sea)).toBeGreaterThan(Number(fresh));
    expect(sea).toBe('38.7');
  });

  it('reads voyage drafts before ship drafts', () => {
    const data = createEmptyAppData();
    data.ship.heightKeelToMastTop = '40.0';
    data.ship.draftFore = '6.0';
    data.ship.draftAft = '6.0';
    data.pplanLibrary.draft.ukc.draftFwdM = '8.0';
    data.pplanLibrary.draft.ukc.draftAftM = '8.0';
    expect(pplanShipAirDraftFromData(data)).toBe('32.0');
  });

  it('does not use LOA in the air-draft trim formula', () => {
    expect(
      pplanShipAirDraftM({
        ...base,
        draftFwdM: '8.0',
        draftAftM: '9.0',
        lbpM: '13.65',
        loaM: '170.15',
        breadthM: '25.19',
        aftDraftToHighestM: '13.65',
        densities: ['1.025'],
      }),
    ).toBe('37.7');
  });

  it('stays empty without keel height or draft', () => {
    expect(pplanShipAirDraftM({ ...base, heightKeelToMastTop: '' })).toBe('');
    expect(pplanShipAirDraftM({ ...base, draftFwdM: '', draftAftM: '' })).toBe('');
  });
});
