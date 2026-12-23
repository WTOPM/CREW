import {
  PPLAN_PASSAGE_CAPS,
  type PplanPassageSectionId,
} from './pplan.models';

export interface PplanPassageColumnMeta {
  key: string;
  label: string;
}

export interface PplanPassageSectionMeta {
  id: PplanPassageSectionId;
  title: string;
  lead: string;
  maxRows: number;
  columns: PplanPassageColumnMeta[];
}

export const PPLAN_PASSAGE_SECTION_META: readonly PplanPassageSectionMeta[] = [
  {
    id: 'reporting',
    title: '1.13 Reporting',
    lead: 'Reports must be given to following stations:',
    maxRows: PPLAN_PASSAGE_CAPS.reporting,
    columns: [
      { key: 'stationName', label: 'Station name' },
      { key: 'vhfChannel', label: 'VHF Channel' },
      { key: 'position', label: 'Position' },
      { key: 'remarks', label: 'Remarks' },
    ],
  },
  {
    id: 'bridges',
    title: '1.14 Bridges',
    lead: 'Vessel will be passing under following bridges:',
    maxRows: PPLAN_PASSAGE_CAPS.bridges,
    columns: [
      { key: 'name', label: 'Name' },
      { key: 'position', label: 'Position' },
      { key: 'verticalClearance', label: 'Vertical Clearance' },
      { key: 'horizontalClearance', label: 'Horizontal Clearance' },
    ],
  },
  {
    id: 'traffic',
    title: '1.15 Traffic',
    lead: 'Areas with heavy traffic are expected:',
    maxRows: PPLAN_PASSAGE_CAPS.traffic,
    columns: [
      { key: 'area', label: 'Area' },
      { key: 'description', label: 'Description of Traffic' },
    ],
  },
  {
    id: 'noGo',
    title: '1.16 No-Go Areas',
    lead: 'No-Go Areas and dangerous points are to be avoided:',
    maxRows: PPLAN_PASSAGE_CAPS.noGo,
    columns: [
      { key: 'area', label: 'Area' },
      {
        key: 'description',
        label: 'Description of Dangerous Points and Areas / Precautions',
      },
    ],
  },
  {
    id: 'pilotage',
    title: '1.17 Pilotage',
    lead: 'Pilot stations shall be contacted as follows:',
    maxRows: PPLAN_PASSAGE_CAPS.pilotage,
    columns: [
      { key: 'fromTo', label: 'Pilotage from – to' },
      { key: 'stationName', label: 'Name of Station' },
      { key: 'vhfChannel', label: 'VHF Channel' },
      { key: 'positionOrTime', label: 'Position / time to be called' },
    ],
  },
  {
    id: 'anchorages',
    title: '1.18 (Emergency-) Anchorages',
    lead: 'Safe anchorages exist:',
    maxRows: PPLAN_PASSAGE_CAPS.anchorages,
    columns: [
      { key: 'name', label: 'Name' },
      { key: 'position', label: 'Position' },
    ],
  },
] as const;

export function pplanPassageMetaById(
  id: PplanPassageSectionId,
): PplanPassageSectionMeta {
  const found = PPLAN_PASSAGE_SECTION_META.find((m) => m.id === id);
  if (!found) throw new Error(`Unknown passage section: ${id}`);
  return found;
}
