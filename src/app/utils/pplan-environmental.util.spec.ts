import { describe, expect, it } from 'vitest';
import {
  addPplanEnvironmentalZone,
  applyPplanEnvironmentalZone,
  buildPplanEnvironmentalMeasures,
  buildPplanEnvironmentalWrites,
  createDefaultPplanEnvironmental,
  createDefaultPplanEnvironmentalZones,
  normalizePplanEnvironmental,
  normalizePplanEnvironmentalZones,
  pplanEnvironmentalGaps,
  removePplanEnvironmentalZone,
} from './pplan-environmental.util';

describe('pplan environmental §1.12', () => {
  it('seeds NP100 Special Areas and PSSAs and leaves voyage rows empty', () => {
    const zones = createDefaultPplanEnvironmentalZones();
    const baltic = zones.find((zone) => zone.id === 'sa-baltic');
    const northSea = zones.find((zone) => zone.id === 'sa-northsea');
    const wadden = zones.find((zone) => zone.id === 'pssa-wadden');
    expect(baltic).toMatchObject({ annexI: true, annexV: true, annexVI: true, kind: 'special' });
    expect(northSea).toMatchObject({ annexI: false, annexV: true, annexVI: true });
    expect(wadden).toMatchObject({ annexI: false, annexV: false, annexVI: false, kind: 'pssa' });
    expect(createDefaultPplanEnvironmental().rows).toEqual([]);
    expect(createDefaultPplanEnvironmental().measures).toEqual(buildPplanEnvironmentalMeasures());
    expect(createDefaultPplanEnvironmental().routeConsidersProtection).toBe(true);
    expect(createDefaultPplanEnvironmental().chEngAdvised).toBe(false);
  });

  it('keeps a saved custom zone and restores a missing builtin', () => {
    const zones = normalizePplanEnvironmentalZones([
      { id: 'zone-local', name: 'Port approach', annexI: true, annexV: false, annexVI: true },
    ]);
    expect(zones.some((zone) => zone.id === 'sa-baltic')).toBe(true);
    expect(zones.find((zone) => zone.id === 'zone-local')).toMatchObject({
      name: 'Port approach',
      annexI: true,
      annexVI: true,
      builtin: false,
    });
  });

  it('copies annex ticks when a Special Area is selected and does not invent times', () => {
    const zone = createDefaultPplanEnvironmentalZones().find((item) => item.id === 'sa-baltic');
    const row = applyPplanEnvironmentalZone(
      { zoneId: '', name: '', enterAt: '', leaveAt: '', annexI: false, annexV: false, annexVI: false },
      zone,
    );
    expect(row).toMatchObject({
      zoneId: 'sa-baltic',
      name: 'The Baltic Sea area',
      annexI: true,
      annexV: true,
      annexVI: true,
      enterAt: '',
      leaveAt: '',
    });
  });

  it('writes the selected row, statements and standard measures to the Word fields', () => {
    const block = normalizePplanEnvironmental({
      rows: [
        {
          zoneId: 'sa-baltic',
          name: 'The Baltic Sea area',
          enterAt: '27.12.2026 08:00',
          leaveAt: '',
          annexI: true,
          annexV: true,
          annexVI: true,
        },
      ],
      chEngAdvised: true,
    });
    const writes = buildPplanEnvironmentalWrites(block);
    expect(writes.texts).toContainEqual({ name: 'Text2', occ: 8, value: 'The Baltic Sea area' });
    expect(writes.texts).toContainEqual({ name: 'Text151', occ: 0, value: '27.12.2026 08:00' });
    expect(writes.texts).toContainEqual({ name: 'Text33', occ: 1, value: buildPplanEnvironmentalMeasures()[0] });
    expect(writes.checks).toContainEqual({ name: 'Kontrollkästchen12', occ: 0, checked: true });
    expect(writes.checks).toContainEqual({ name: 'Kontrollkästchen9', occ: 0, checked: true });
    expect(writes.checks).toContainEqual({ name: 'Kontrollkästchen11', occ: 0, checked: true });
  });

  it('asks for a zone and the missing times without filling them', () => {
    expect(pplanEnvironmentalGaps(createDefaultPplanEnvironmental())).toEqual([
      'select a Special Area or PSSA if the route transits one',
    ]);
    const block = normalizePplanEnvironmental({
      rows: [{ name: 'The Baltic Sea area', annexI: true, annexVI: true }],
    });
    expect(pplanEnvironmentalGaps(block)).toEqual([
      'The Baltic Sea area enter time',
      'The Baltic Sea area leave time',
      'Ch. Eng. advised',
    ]);
  });

  it('adds a custom zone and refuses to remove a builtin', () => {
    const added = addPplanEnvironmentalZone(createDefaultPplanEnvironmentalZones(), {
      name: 'Local PSSA',
      annexI: false,
      annexV: false,
      annexVI: false,
    });
    const custom = added.find((zone) => zone.name === 'Local PSSA');
    expect(custom?.builtin).toBe(false);
    expect(removePplanEnvironmentalZone(added, 'sa-baltic').some((zone) => zone.id === 'sa-baltic')).toBe(true);
    expect(removePplanEnvironmentalZone(added, custom!.id).some((zone) => zone.id === custom!.id)).toBe(false);
  });
});
