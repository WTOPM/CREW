import { describe, expect, it } from 'vitest';
import { buildPplanEcpContingencyLines, PPLAN_ECP_DOCUMENTS } from './pplan-ecp.util';

describe('company ECP documents', () => {
  it('lists the SMS header number and title of each controlled document', () => {
    expect(PPLAN_ECP_DOCUMENTS.map((row) => `${row.document} ${row.title}`)).toEqual([
      'ECP Emergency Contingency Plan',
      'ECP-AP ECP Action Plans',
      'ECP-01 Fire',
      'ECP-02 Explosion',
      'ECP-03 Collision',
      'ECP-04 Grounding & Stranding',
      'ECP-05 Man Overboard',
      'ECP-06 Missing Person',
      'ECP-07 SAR Operations',
      'ECP-08 Serious Injury (incl. Rescue from Enclosed Spaces)',
      'ECP-09 Hazardous Substance Spill (Casualty / Operational)',
      'ECP-10 Severe Stevedore Damage',
      'ECP-11 Structural Failure (incl. hull opening failure)',
      'ECP-12 Heavy WX Damage',
      'ECP-13 Shifting of Cargo / Excessive List',
      'ECP-14 Towage',
      'ECP-15 Helicopter Operations',
      'ECP-16 Main- and Emergency Electrical Power Failure',
      'ECP-17 Gyro Failure',
      'ECP-18 ECDIS Failure',
      'ECP-19 Failure of Main Propulsion',
      'ECP-20 Steering Gear Failure',
      'ECP-21 Flooding',
      'ECP-22 Stowaway(s)',
      'ECP-23 Abandoning Ship',
      'ECP-24 Extended Checklist for Grounding',
      'ECP-SOF Statement of Facts (Log of events / notes)',
    ]);
    expect(PPLAN_ECP_DOCUMENTS.every((row) => row.revision === '11')).toBe(true);
    expect(PPLAN_ECP_DOCUMENTS[0]?.reference).toBe('ISM 8');
    expect(PPLAN_ECP_DOCUMENTS.find((row) => row.document === 'ECP-24')?.filing).toBe('BRIDGE');
  });

  it('builds §1.11 lines that refer to those SMS documents', () => {
    expect(buildPplanEcpContingencyLines()).toEqual([
      'Company SMS: ECP Emergency Contingency Plan, Rev. 11, Reference ISM 8',
      'ECP Action Plans ECP-AP, Rev. 11. Checklists ECP-01 to ECP-24 on the bridge',
      'Use the ECP checklist that matches the emergency',
      'Complete ECP-SOF Statement of Facts (Log of events / notes)',
    ]);
  });
});
