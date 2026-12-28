import { describe, expect, it } from 'vitest';
import {
  pplanCurrentPlanFolderName,
  pplanFolderHasFile,
  pplanPathInside,
  pplanPlanFolderMatches,
  pplanPlanFolderName,
  pplanSafeName,
  pplanSubfolderNames,
} from './pplan-plan-folder.util';

describe('pplan plan folder', () => {
  it('names one folder per voyage and strips path characters', () => {
    expect(pplanPlanFolderName('111', 'HELSINKI', 'HAMBURG')).toBe('111 HELSINKI-HAMBURG');
    expect(pplanCurrentPlanFolderName('99', 'Alger', 'La Spezia')).toBe('99 Alger-La Spezia');
    expect(pplanCurrentPlanFolderName('', 'Alger', 'La Spezia')).toBe('');
    expect(pplanPlanFolderMatches('', '99 Alger-La Spezia')).toBe(false);
    expect(pplanPlanFolderMatches('98 Alger-La Spezia', '99 Alger-La Spezia')).toBe(false);
    expect(pplanPlanFolderMatches('99 alger-la spezia', '99 Alger-La Spezia')).toBe(true);
    expect(pplanSafeName('A/B:C')).toBe('A_B_C');
  });

  it('detects a source file that is already stored in the plan folder', () => {
    expect(pplanFolderHasFile(['20261222 DEHAM.pdf', 'route.csv'], '20261222 deham.pdf')).toBe(true);
    expect(pplanFolderHasFile(['route.csv'], '20261222 DEHAM.pdf')).toBe(false);
    expect(
      pplanPathInside(
        'C:\\Users\\wtopm\\Desktop\\PPLAN\\111 HELSINKI-HAMBURG',
        'C:\\Users\\wtopm\\Desktop\\PPLAN\\111 HELSINKI-HAMBURG\\20261222 DEHAM.pdf',
      ),
    ).toBe(true);
    expect(
      pplanPathInside(
        'C:\\Users\\wtopm\\Desktop\\PPLAN\\111 HELSINKI-HAMBURG',
        'C:\\Users\\wtopm\\Downloads\\20261222 DEHAM.pdf',
      ),
    ).toBe(false);
  });

  it('reads plan folder names from a parent listing', () => {
    expect(
      pplanSubfolderNames('C:\\Users\\wtopm\\Downloads\\PPlan\\Новая папка', [
        'C:\\Users\\wtopm\\Downloads\\PPlan\\Новая папка\\1 plan',
        'C:\\Users\\wtopm\\Downloads\\PPlan\\other',
      ]),
    ).toEqual(['1 plan']);
  });
});
