import type { CrewMember } from '../models/crew.models';
import type { EtaImportedRoute, EtaPlan } from '../models/eta.models';
import { etaPlanArrivalLocal } from './eta-calculator.util';
import type { PplanPilotPort } from '../models/pplan-pilot-library.models';
import { pplanTideTableHasData, type PplanTideTable } from '../models/pplan-tide.models';
import {
  PPLAN_PASSAGE_SECTIONS,
  PPLAN_UKC_LEGS,
  type PplanBunkerReserve,
  type PplanLoadingCondition,
  type PplanPassageBlock,
  type PplanPublicationsSettings,
  type PplanUkcLeg,
  type PplanUkcVoyageBlock,
  type PplanVesselSettings,
  type PplanVoyageDraft,
} from '../models/pplan.models';
import type { ShipInfo } from '../models/crew.models';
import type { ShipSpeedTable } from '../models/ship-speeds.models';
import {
  formatPplanApprovalName,
  resolvePplanApprovalCrew,
} from './pplan-approval-crew.util';
import { pplanTideStationMatchesPort } from './pplan-totaltide.util';
import { pplanShipLengthUsable } from './pplan-hull-length.util';
import { pplanSquatDraftM } from './pplan-squat.util';
import { pplanEnvironmentalGaps } from './pplan-environmental.util';

export type PplanFillStepStatus = 'done' | 'missing' | 'mismatch' | 'review';

export type PplanFillStepAction =
  | 'home'
  | 'eta'
  | 'condition'
  | 'tideDep'
  | 'tideArr'
  | 'settings'
  | 'ports'
  | 'publications'
  | 'bunkers'
  | 'ukc'
  | 'passage'
  | 'waypoints'
  | 'environmental'
  | 'crew';

export interface PplanFillStep {
  id: string;
  n: number;
  title: string;
  detail: string;
  status: PplanFillStepStatus;
  /** Required steps make the percentage. Review steps are listed by Check. */
  required: boolean;
  action: PplanFillStepAction;
  /** What to load or fill when the step is not done. */
  todo: string;
}

export interface PplanFillCheck {
  steps: PplanFillStep[];
  percent: number;
  doneRequired: number;
  requiredCount: number;
  issues: string[];
  ready: boolean;
}

export interface PplanFillCheckInput {
  ship: Pick<
    ShipInfo,
    | 'name'
    | 'voyageNumber'
    | 'portOfCall'
    | 'nextPortOfCall'
    | 'dateOfDeparture'
    | 'dateOfArrival'
    | 'heightKeelToMastTop'
  >;
  eta: EtaPlan;
  route: EtaImportedRoute | null;
  draft: PplanVoyageDraft;
  vessel: PplanVesselSettings;
  speeds: ShipSpeedTable;
  matchedDep: PplanPilotPort | null;
  matchedArr: PplanPilotPort | null;
  crew: readonly CrewMember[];
}

const PASSAGE_TITLES: Record<(typeof PPLAN_PASSAGE_SECTIONS)[number], string> = {
  reporting: 'Reporting',
  bridges: 'Bridges',
  traffic: 'Traffic',
  noGo: 'No-go areas',
  pilotage: 'Pilotage',
  anchorages: 'Anchorages',
};

const LEG_TITLES: Record<PplanUkcLeg, string> = {
  dep: 'Departure',
  sea: 'Sea',
  arr: 'Arrival',
};

function text(value: unknown): string {
  return String(value ?? '').trim();
}

function samePort(a: string, b: string): boolean {
  return text(a).toLowerCase() === text(b).toLowerCase();
}

function tideLoaded(table: PplanTideTable): boolean {
  return pplanTideTableHasData(table) || !!table.station.trim();
}

function speedKn(leg: PplanUkcVoyageBlock['legs'][PplanUkcLeg], speeds: ShipSpeedTable): string {
  if (leg.maxTransitSpeedKn.trim()) return leg.maxTransitSpeedKn.trim();
  return speeds.find((row) => row.id === leg.speedOrderId)?.speedKn?.trim() || '';
}

function publicationGaps(publications: PplanPublicationsSettings): string[] {
  const fields: Array<[keyof PplanPublicationsSettings, string]> = [
    ['admiraltySailingDirections', 'sailing directions'],
    ['admiraltyListOfLights', 'list of lights'],
    ['admiraltyListOfRadioSignals', 'radio signals'],
    ['navtexAreas', 'NAVTEX'],
    ['admiraltyTideTables', 'tide tables'],
    ['weatherRouteing', 'weather routeing'],
  ];
  return fields.filter(([key]) => !text(publications[key])).map(([, label]) => label);
}

function conditionGaps(ukc: PplanUkcVoyageBlock, loading: PplanLoadingCondition): string[] {
  const gaps: string[] = [];
  if (!text(ukc.draftFwdM)) gaps.push('forward draft');
  if (!text(ukc.draftAftM)) gaps.push('aft draft');
  if (!text(loading.draftMidM)) gaps.push('mid draft');
  if (!text(ukc.displacementT)) gaps.push('displacement');
  if (!text(ukc.densityDep)) gaps.push('departure density');
  if (!text(ukc.densitySea)) gaps.push('sea density');
  if (!text(ukc.densityArr)) gaps.push('arrival density');
  if (!text(loading.bunkersMt)) gaps.push('bunkers');
  if (!text(loading.gmCorrectedM)) gaps.push('GM');
  if (!text(loading.rollingPeriodS)) gaps.push('roll period');
  if (!text(loading.rollingAmplitudeDeg)) gaps.push('roll angle');
  return gaps;
}

function vesselGaps(
  vessel: PplanVesselSettings,
  heightKeelToMastTop: string,
  draftM: string,
): string[] {
  const gaps: string[] = [];
  if (!text(vessel.loaM)) gaps.push('length');
  if (!text(vessel.breadthM)) gaps.push('breadth');
  if (!text(vessel.lbpM)) gaps.push('LBP');
  else if (!pplanShipLengthUsable(vessel.lbpM, vessel.loaM, vessel.breadthM, draftM)) {
    gaps.push('LBP');
  }
  if (!text(heightKeelToMastTop)) gaps.push('mast height');
  if (!text(vessel.aftDraftToHighestM)) gaps.push('stern to mast');
  if (!text(vessel.fwAllowanceMm)) gaps.push('fresh water allowance');
  return gaps;
}

function ukcGaps(
  ukc: PplanUkcVoyageBlock,
  speeds: ShipSpeedTable,
  routeCount: number,
): string[] {
  const gaps: string[] = [];
  if (!routeCount) gaps.push('route');
  for (const leg of PPLAN_UKC_LEGS) {
    const row = ukc.legs[leg];
    const name = LEG_TITLES[leg].toLowerCase();
    const missing: string[] = [];
    if (!speedKn(row, speeds)) missing.push('speed');
    if (!text(row.csvPointIndex)) missing.push('waypoint');
    if (!text(row.chartDepthM)) missing.push('chart depth');
    if (missing.length) gaps.push(`${name}: ${missing.join(', ')}`);
  }
  return gaps;
}

function bunkerGaps(bunker: PplanBunkerReserve): string[] {
  const ls = bunker.activeFuel !== 'hs';
  const rob = ls ? bunker.robLs : bunker.robHs;
  const required = ls ? bunker.requiredLs : bunker.requiredHs;
  const gaps: string[] = [];
  if (!text(rob)) gaps.push('fuel on board');
  if (!text(required)) gaps.push('required fuel');
  return gaps;
}

function crewGaps(crew: readonly CrewMember[], draft: PplanVoyageDraft): string[] {
  const ids = draft.approvalCrewIds;
  const gaps: string[] = [];
  if (!formatPplanApprovalName(resolvePplanApprovalCrew(crew, 'master', ids))) gaps.push('Master');
  if (!formatPplanApprovalName(resolvePplanApprovalCrew(crew, 'chiefOfficer', ids))) {
    gaps.push('Chief Officer');
  }
  if (!formatPplanApprovalName(resolvePplanApprovalCrew(crew, 'secondOfficer', ids))) {
    gaps.push('2nd Officer');
  }
  return gaps;
}

function emptyPassage(passage: PplanPassageBlock): string[] {
  return PPLAN_PASSAGE_SECTIONS.filter((id) => !passage[id].length).map(
    (id) => PASSAGE_TITLES[id],
  );
}

function step(
  n: number,
  partial: Omit<PplanFillStep, 'n'>,
): PplanFillStep {
  return { n, ...partial };
}

/** Fill order, load status and the Check report for the current P.PLAN. */
export function buildPplanFillCheck(input: PplanFillCheckInput): PplanFillCheck {
  const ship = input.ship;
  const eta = input.eta;
  const draft = input.draft;
  const depPort = text(ship.portOfCall);
  const arrPort = text(ship.nextPortOfCall);
  const depDate = text(eta.departureDate) || text(ship.dateOfDeparture);
  const arrDate = etaPlanArrivalLocal(eta)?.dateIso || text(eta.arrivalDate);
  const etaFrom = text(eta.fromPort);
  const etaTo = text(eta.toPort);
  const routeCount = input.route?.points?.length ?? 0;

  const voyageMissing = !text(ship.voyageNumber);
  const homeMissing: string[] = [];
  if (!depPort) homeMissing.push('departure port');
  if (!arrPort) homeMissing.push('arrival port');
  if (!depDate) homeMissing.push('departure date');
  if (!arrDate) homeMissing.push('arrival date');
  const voyageHomeMissing = [
    ...(voyageMissing ? ['voyage number'] : []),
    ...homeMissing,
  ];

  let etaStatus: PplanFillStepStatus = 'done';
  let etaDetail = `${etaFrom} → ${etaTo}`;
  let etaTodo = '';
  if (!etaFrom || !etaTo) {
    etaStatus = 'missing';
    etaDetail = 'ETA departure or arrival port is empty';
    etaTodo = 'Enter the departure and arrival ports in ETA';
  } else if ((depPort && !samePort(etaFrom, depPort)) || (arrPort && !samePort(etaTo, arrPort))) {
    etaStatus = 'mismatch';
    etaDetail = `Home ${depPort || '—'} → ${arrPort || '—'} · ETA ${etaFrom} → ${etaTo}`;
    etaTodo = 'Make the Home ports the same as ETA';
  } else if (!depPort || !arrPort) {
    etaStatus = 'missing';
    etaDetail = `ETA ${etaFrom} → ${etaTo}`;
    etaTodo = 'Enter the departure and arrival ports on Home';
  }

  const conditionLoaded = !!text(draft.conditionSummarySourceName);
  const figures = conditionGaps(draft.ukc, draft.loading);

  const depTide = tideStep(draft.tideDep, draft.depNoTideTable, depPort, 'Departure');
  const arrTide = tideStep(draft.tide, draft.arrNoTideTable, arrPort, 'Arrival');

  const draftM = pplanSquatDraftM(draft.ukc.draftFwdM, draft.ukc.draftAftM, draft.loading.draftMidM);
  const vesselMissing = vesselGaps(
    input.vessel,
    ship.heightKeelToMastTop,
    draftM != null ? String(draftM) : '',
  );
  const libraryMissing: string[] = [];
  if (!input.matchedDep) libraryMissing.push(depPort || 'departure port');
  if (!input.matchedArr) libraryMissing.push(arrPort || 'arrival port');
  const pubGaps = publicationGaps(input.vessel.publications);
  const bunkerMissing = bunkerGaps(draft.bunkerReserve);
  const ukcMissing = ukcGaps(draft.ukc, input.speeds, routeCount);
  const passageEmpty = emptyPassage(draft.passage);
  const environmentalGaps = pplanEnvironmentalGaps(draft.environmental);
  const waypointCount = draft.waypointList.rows.length;
  const crewMissing = crewGaps(input.crew, draft);
  const thirdMissing = !formatPplanApprovalName(
    resolvePplanApprovalCrew(input.crew, 'thirdOfficer', draft.approvalCrewIds),
  );

  const steps: PplanFillStep[] = [
    step(1, {
      id: 'home',
      title: 'Home voyage',
      detail: voyageHomeMissing.length
        ? `Missing ${voyageHomeMissing.join(', ')}`
        : `${text(ship.voyageNumber)} · ${depPort} → ${arrPort}`,
      status: voyageHomeMissing.length ? 'missing' : 'done',
      required: true,
      action: 'home',
      todo: [
        voyageMissing ? 'Enter the voyage number on P.PLAN' : '',
        homeMissing.length ? `Enter on Home: ${homeMissing.join(', ')}` : '',
      ]
        .filter(Boolean)
        .join('. '),
    }),
    step(2, {
      id: 'etaPorts',
      title: 'ETA ports',
      detail: etaDetail,
      status: etaStatus,
      required: true,
      action: 'eta',
      todo: etaTodo,
    }),
    step(3, {
      id: 'route',
      title: 'Route CSV',
      detail: routeCount ? `${routeCount} waypoints in ETA` : 'Import the ECDIS route in ETA',
      status: routeCount ? 'done' : 'missing',
      required: true,
      action: 'eta',
      todo: routeCount ? '' : 'Load the route file in ETA',
    }),
    step(4, {
      id: 'condition',
      title: 'Condition Summary',
      detail: conditionLoaded ? draft.conditionSummarySourceName : 'Drop the MACS3 PDF',
      status: conditionLoaded ? 'done' : 'missing',
      required: true,
      action: 'condition',
      todo: conditionLoaded ? '' : 'Load the Condition Summary',
    }),
    step(5, {
      id: 'conditionFigures',
      title: 'Condition figures',
      detail: figures.length ? `Missing ${figures.join(', ')}` : 'Draught, displacement, density, bunkers, GM′',
      status: figures.length ? 'missing' : 'done',
      required: true,
      action: 'condition',
      todo: figures.length ? `Fill ${figures.join(', ')}` : '',
    }),
    step(6, {
      id: 'tideDep',
      title: `Departure tide · ${depPort || 'port'}`,
      detail: depTide.detail,
      status: depTide.status,
      required: true,
      action: 'tideDep',
      todo: depTide.todo,
    }),
    step(7, {
      id: 'tideArr',
      title: `Arrival tide · ${arrPort || 'port'}`,
      detail: arrTide.detail,
      status: arrTide.status,
      required: true,
      action: 'tideArr',
      todo: arrTide.todo,
    }),
    step(8, {
      id: 'vessel',
      title: 'Vessel particulars',
      detail: vesselMissing.length ? `Missing ${vesselMissing.join(', ')}` : 'LOA, breadth, LBP, stern to mast',
      status: vesselMissing.length ? 'missing' : 'done',
      required: true,
      action: 'settings',
      todo: vesselMissing.length ? `Fill ship size in Settings: ${vesselMissing.join(', ')}` : '',
    }),
    step(9, {
      id: 'library',
      title: 'Port library',
      detail: libraryMissing.length
        ? `No match for ${libraryMissing.join(' and ')}`
        : `${input.matchedDep?.name} → ${input.matchedArr?.name}`,
      status: libraryMissing.length ? 'missing' : 'done',
      required: true,
      action: 'ports',
      todo: libraryMissing.length ? 'Match both ports in the port library' : '',
    }),
    step(10, {
      id: 'publications',
      title: 'Publications',
      detail: pubGaps.length ? `Missing ${pubGaps.join(', ')}` : text(input.vessel.publications.admiraltySailingDirections),
      status: pubGaps.length ? 'missing' : 'done',
      required: true,
      action: 'publications',
      todo: pubGaps.length ? `Fill ${pubGaps.join(', ')}` : '',
    }),
    step(11, {
      id: 'bunkers',
      title: 'Bunker reserve',
      detail: bunkerMissing.length ? `Missing ${bunkerMissing.join(', ')}` : 'ROB and required quantity',
      status: bunkerMissing.length ? 'missing' : 'done',
      required: true,
      action: 'bunkers',
      todo: bunkerMissing.length ? `Fill ${bunkerMissing.join(' and ')}` : '',
    }),
    step(12, {
      id: 'ukc',
      title: 'UKC',
      detail: ukcMissing.length ? `Missing ${ukcMissing.join(', ')}` : 'Speed, waypoint and chart depth for Dep, Sea, Arr',
      status: ukcMissing.length ? 'missing' : 'done',
      required: true,
      action: 'ukc',
      todo: ukcMissing.length ? `Fill UKC ${ukcMissing.join('; ')}` : '',
    }),
    step(13, {
      id: 'environmental',
      title: 'Environmental considerations',
      detail: environmentalGaps.length ? environmentalGaps.join('; ') : 'Selected zones have enter and leave times',
      status: environmentalGaps.length ? 'review' : 'done',
      required: false,
      action: 'environmental',
      todo: environmentalGaps.length ? `Fill §1.12: ${environmentalGaps.join('; ')}` : '',
    }),
    step(14, {
      id: 'passage',
      title: 'Passage tables',
      detail: passageEmpty.length ? `Empty: ${passageEmpty.join(', ')}` : 'Reporting to anchorages filled',
      status: passageEmpty.length ? 'review' : 'done',
      required: false,
      action: 'passage',
      todo: passageEmpty.length
        ? `Add ${passageEmpty.join(', ').toLowerCase()} if this voyage has them`
        : '',
    }),
    step(15, {
      id: 'waypoints',
      title: 'Waypoint list',
      detail: waypointCount
        ? `${waypointCount} waypoints`
        : routeCount
          ? `${routeCount} in ETA, list not synced`
          : 'Needs the Route CSV',
      status: waypointCount ? 'done' : 'missing',
      required: true,
      action: 'waypoints',
      todo: waypointCount ? '' : 'Load the waypoint list from the route',
    }),
    step(16, {
      id: 'crew',
      title: 'Approval crew',
      detail: crewMissing.length
        ? `Missing ${crewMissing.join(', ')}`
        : thirdMissing
          ? 'Master, Chief Officer, 2nd Officer · no 3rd Officer'
          : 'Master, Chief Officer, 2nd and 3rd Officer',
      status: crewMissing.length ? 'missing' : 'done',
      required: true,
      action: 'crew',
      todo: crewMissing.length
        ? `Choose ${crewMissing.join(', ')} from the crew list`
        : thirdMissing
          ? 'Add 3rd Officer if the ship has one'
          : '',
    }),
  ];

  const required = steps.filter((item) => item.required);
  const doneRequired = required.filter((item) => item.status === 'done').length;
  const percent = required.length ? Math.round((doneRequired / required.length) * 100) : 0;
  const issues = steps.map((item) => (item.status === 'done' && item.id !== 'crew' ? '' : item.todo)).filter(Boolean);

  return {
    steps,
    percent,
    doneRequired,
    requiredCount: required.length,
    issues,
    ready: doneRequired === required.length,
  };
}

function tideStep(
  table: PplanTideTable,
  noTable: boolean,
  port: string,
  side: string,
): { status: PplanFillStepStatus; detail: string; todo: string } {
  if (tideLoaded(table)) {
    if (port && table.station.trim() && !pplanTideStationMatchesPort(table.station, port)) {
      return {
        status: 'mismatch',
        detail: `${table.station} does not match ${port}`,
        todo: `Load the ${side.toLowerCase()} tide table for ${port}`,
      };
    }
    const station = table.station.replace(/^\d+\s+/, '') || 'Table loaded';
    if (!table.hourly.length) {
      return {
        status: 'missing',
        detail: `${station} · Tide Tables Heights not loaded`,
        todo: `Load Tide Tables Heights for ${side.toLowerCase()}`,
      };
    }
    return { status: 'done', detail: `${station} · Tide Tables Heights loaded`, todo: '' };
  }
  if (noTable) {
    return {
      status: 'done',
      detail: 'No tide table · UKC 0. Drop TotalTide if this port has one.',
      todo: '',
    };
  }
  return {
    status: 'missing',
    detail: 'Drop TotalTide, or leave UKC at 0 if this port has no table',
    todo: `Load the ${side.toLowerCase()} tide table, or leave it empty if ${port || 'the port'} has none`,
  };
}
