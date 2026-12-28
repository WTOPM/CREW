export interface PplanEcpDocument {
  document: string;
  title: string;
  revision: string;
  reference: string;
  filing: string;
}

/**
 * Company SMS set from the ECP binder.
 * Document number and title are the header printed at the top right of each page.
 * Revision 11 on every controlled page checked.
 */
export const PPLAN_ECP_DOCUMENTS: readonly PplanEcpDocument[] = [
  {
    document: 'ECP',
    title: 'Emergency Contingency Plan',
    revision: '11',
    reference: 'ISM 8',
    filing: '',
  },
  {
    document: 'ECP-AP',
    title: 'ECP Action Plans',
    revision: '11',
    reference: 'ECP',
    filing: '',
  },
  { document: 'ECP-01', title: 'Fire', revision: '11', reference: 'ECP', filing: 'BRIDGE' },
  { document: 'ECP-02', title: 'Explosion', revision: '11', reference: 'ECP', filing: 'BRIDGE' },
  { document: 'ECP-03', title: 'Collision', revision: '11', reference: 'ECP', filing: 'BRIDGE' },
  {
    document: 'ECP-04',
    title: 'Grounding & Stranding',
    revision: '11',
    reference: 'ECP',
    filing: 'BRIDGE',
  },
  { document: 'ECP-05', title: 'Man Overboard', revision: '11', reference: 'ECP', filing: 'BRIDGE' },
  { document: 'ECP-06', title: 'Missing Person', revision: '11', reference: 'ECP', filing: 'BRIDGE' },
  { document: 'ECP-07', title: 'SAR Operations', revision: '11', reference: 'ECP', filing: 'BRIDGE' },
  {
    document: 'ECP-08',
    title: 'Serious Injury (incl. Rescue from Enclosed Spaces)',
    revision: '11',
    reference: 'ECP',
    filing: 'BRIDGE',
  },
  {
    document: 'ECP-09',
    title: 'Hazardous Substance Spill (Casualty / Operational)',
    revision: '11',
    reference: 'ECP',
    filing: 'BRIDGE',
  },
  {
    document: 'ECP-10',
    title: 'Severe Stevedore Damage',
    revision: '11',
    reference: 'ECP',
    filing: 'BRIDGE',
  },
  {
    document: 'ECP-11',
    title: 'Structural Failure (incl. hull opening failure)',
    revision: '11',
    reference: 'ECP',
    filing: 'BRIDGE',
  },
  {
    document: 'ECP-12',
    title: 'Heavy WX Damage',
    revision: '11',
    reference: 'ECP',
    filing: 'BRIDGE',
  },
  {
    document: 'ECP-13',
    title: 'Shifting of Cargo / Excessive List',
    revision: '11',
    reference: 'ECP',
    filing: 'BRIDGE',
  },
  { document: 'ECP-14', title: 'Towage', revision: '11', reference: 'ECP', filing: 'BRIDGE' },
  {
    document: 'ECP-15',
    title: 'Helicopter Operations',
    revision: '11',
    reference: 'ECP',
    filing: 'BRIDGE',
  },
  {
    document: 'ECP-16',
    title: 'Main- and Emergency Electrical Power Failure',
    revision: '11',
    reference: 'ECP',
    filing: 'BRIDGE',
  },
  { document: 'ECP-17', title: 'Gyro Failure', revision: '11', reference: 'ECP', filing: 'BRIDGE' },
  { document: 'ECP-18', title: 'ECDIS Failure', revision: '11', reference: 'ECP', filing: 'BRIDGE' },
  {
    document: 'ECP-19',
    title: 'Failure of Main Propulsion',
    revision: '11',
    reference: 'ECP',
    filing: 'BRIDGE',
  },
  {
    document: 'ECP-20',
    title: 'Steering Gear Failure',
    revision: '11',
    reference: 'ECP',
    filing: 'BRIDGE',
  },
  { document: 'ECP-21', title: 'Flooding', revision: '11', reference: 'ECP', filing: 'BRIDGE' },
  { document: 'ECP-22', title: 'Stowaway(s)', revision: '11', reference: 'ECP', filing: 'BRIDGE' },
  {
    document: 'ECP-23',
    title: 'Abandoning Ship',
    revision: '11',
    reference: 'ECP',
    filing: 'BRIDGE',
  },
  {
    document: 'ECP-24',
    title: 'Extended Checklist for Grounding',
    revision: '11',
    reference: 'ECP',
    filing: 'BRIDGE',
  },
  {
    document: 'ECP-SOF',
    title: 'Statement of Facts (Log of events / notes)',
    revision: '11',
    reference: 'ECP',
    filing: 'BRIDGE',
  },
];

/** Four Voyage Plan §1.11 lines. They point at the company SMS set. */
export function buildPplanEcpContingencyLines(): [string, string, string, string] {
  return [
    'Company SMS: ECP Emergency Contingency Plan, Rev. 11, Reference ISM 8',
    'ECP Action Plans ECP-AP, Rev. 11. Checklists ECP-01 to ECP-24 on the bridge',
    'Use the ECP checklist that matches the emergency',
    'Complete ECP-SOF Statement of Facts (Log of events / notes)',
  ];
}
