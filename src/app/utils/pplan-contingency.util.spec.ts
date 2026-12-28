import { describe, expect, it } from 'vitest';
import {
  applyPplanContingencyAuto,
  buildPplanContingencyLines,
  buildPplanContingencyWrites,
} from './pplan-contingency.util';

describe('pplan contingency lines', () => {
  it('fills §1.11 with references to the company ECP documents', () => {
    expect(buildPplanContingencyLines()).toEqual([
      'Company SMS: ECP Emergency Contingency Plan, Rev. 11, Reference ISM 8',
      'ECP Action Plans ECP-AP, Rev. 11. Checklists ECP-01 to ECP-24 on the bridge',
      'Use the ECP checklist that matches the emergency',
      'Complete ECP-SOF Statement of Facts (Log of events / notes)',
    ]);
  });

  it('keeps officer text after a manual edit', () => {
    const auto = buildPplanContingencyLines();
    expect(applyPplanContingencyAuto(['Abort before the lock', '', '', ''], auto, true)).toEqual([
      'Abort before the lock',
      '',
      '',
      '',
    ]);
    expect(applyPplanContingencyAuto(['', '', '', ''], auto, false)[0]).toBe(auto[0]);
  });

  it('writes the four Word fields, including the second Text34 line', () => {
    expect(buildPplanContingencyWrites(['One', 'Two', 'Three', 'Four'])).toEqual([
      { name: 'Text33', occ: 0, value: 'One' },
      { name: 'Text34', occ: 0, value: 'Two' },
      { name: 'Text34', occ: 1, value: 'Three' },
      { name: 'Text35', occ: 0, value: 'Four' },
    ]);
  });
});
