import { describe, expect, it } from 'vitest';
import {
  addPplanBerthOption,
  buildPplanBerthPrecautionWrites,
  createDefaultPplanBerthPrecautions,
  normalizePplanBerthOptionLists,
  normalizePplanBerthPrecautions,
  pplanBerthChoices,
  removePplanBerthOption,
} from './pplan-berth-precautions.util';

describe('pplan berth precautions', () => {
  it('defaults named §1.20 lines to N/A and leaves extra Other lines blank', () => {
    const d = createDefaultPplanBerthPrecautions();
    expect(d.watch).toBe('N/A');
    expect(d.others).toBe('N/A');
    expect(d.extras).toEqual([
      { label: '', value: '' },
      { label: '', value: '' },
      { label: '', value: '' },
    ]);
  });

  it('fills missing saved data with N/A and keeps a typed line', () => {
    const n = normalizePplanBerthPrecautions({ watch: '  ISPS watch  ' });
    expect(n.watch).toBe('ISPS watch');
    expect(n.security).toBe('N/A');
    expect(n.others).toBe('N/A');
    expect(n.extras[2]).toEqual({ label: '', value: '' });
  });

  it('clears the old N/A placeholder on extra Other lines', () => {
    const n = normalizePplanBerthPrecautions({
      extras: [
        { label: 'N/A', value: 'N/A' },
        { label: 'Slops', value: 'Ashore' },
        { label: 'N/A', value: 'N/A' },
      ],
    });
    expect(n.extras).toEqual([
      { label: '', value: '' },
      { label: 'Slops', value: 'Ashore' },
      { label: '', value: '' },
    ]);
  });

  it('keeps N/A first in each saved list and drops duplicates', () => {
    const lists = normalizePplanBerthOptionLists({
      garbage: ['n/a', 'Port reception', 'Port reception', ''],
    });
    expect(lists.garbage).toEqual(['N/A', 'Port reception']);
    expect(lists.watch).toEqual(['N/A']);
  });

  it('adds and removes a saved choice, and keeps N/A', () => {
    expect(addPplanBerthOption(['N/A'], 'Shore leave')).toEqual(['N/A', 'Shore leave']);
    expect(removePplanBerthOption(['N/A', 'Shore leave'], 'N/A')).toEqual(['N/A', 'Shore leave']);
    expect(removePplanBerthOption(['N/A', 'Shore leave'], 'Shore leave')).toEqual(['N/A']);
  });

  it('offers the current unsaved value in the dropdown', () => {
    expect(pplanBerthChoices(['N/A'], 'One-off note')).toEqual(['N/A', 'One-off note']);
  });

  it('writes blank named §1.20 cells as N/A and leaves extra Other lines blank', () => {
    const writes = buildPplanBerthPrecautionWrites({
      ...createDefaultPplanBerthPrecautions(),
      watch: '',
      extras: [
        { label: '', value: 'Slops ashore' },
        { label: '', value: '' },
        { label: '', value: '' },
      ],
    });
    expect(writes.find((w) => w.name === 'Text85' && w.occ === 0)?.value).toBe('N/A');
    expect(writes.find((w) => w.name === 'Text89' && w.occ === 0)?.value).toBe('N/A');
    expect(writes.find((w) => w.name === 'Text149' && w.occ === 0)?.value).toBe('');
    expect(writes.find((w) => w.name === 'Text89' && w.occ === 1)?.value).toBe('Slops ashore');
    expect(writes.find((w) => w.name === 'Text149' && w.occ === 1)?.value).toBe('');
  });
});
