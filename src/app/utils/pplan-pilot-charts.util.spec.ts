import { describe, expect, it } from 'vitest';
import {
  addPplanPilotChartOption,
  normalizePplanPilotChartOptions,
  pplanPilotChartChoices,
  pplanPilotChartValue,
  removePplanPilotChartOption,
} from './pplan-pilot-charts.util';

describe('pplan pilot charts', () => {
  it('uses N/A until a real choice is saved', () => {
    expect(pplanPilotChartValue('')).toBe('N/A');
    expect(pplanPilotChartValue('Pilot Charts')).toBe('N/A');
    expect(pplanPilotChartValue('ECDIS current overlay')).toBe('ECDIS current overlay');
  });

  it('keeps N/A and adds saved texts', () => {
    expect(normalizePplanPilotChartOptions(undefined)).toEqual(['N/A']);
    expect(addPplanPilotChartOption(['N/A'], 'ECDIS current overlay')).toEqual([
      'N/A',
      'ECDIS current overlay',
    ]);
    expect(removePplanPilotChartOption(['N/A', 'ECDIS current overlay'], 'N/A')).toEqual([
      'N/A',
      'ECDIS current overlay',
    ]);
    expect(pplanPilotChartChoices(['N/A'], 'Harbour chart note')).toEqual([
      'N/A',
      'Harbour chart note',
    ]);
  });
});
