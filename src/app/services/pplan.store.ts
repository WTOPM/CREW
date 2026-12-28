import { Injectable, inject } from '@angular/core';
import {
  createDefaultPplanLibrary,
  createDefaultPplanVoyageDraft,
  createEmptyPassageRow,
  normalizePplanLibrary,
  passageRowFromCatalogItem,
  PPLAN_PASSAGE_CAPS,
  type PplanCatalogItem,
  type PplanLibrarySettings,
  type PplanBunkerReserve,
  type PplanLoadingCondition,
  type PplanPassageRowBySection,
  type PplanPassageSectionId,
  type PplanPublicationsSettings,
  type PplanUkcLeg,
  type PplanUkcLegInputs,
  type PplanUkcVoyageBlock,
  type PplanVesselSettings,
  type PplanArchiveEntry,
  type PplanVoyageDraft,
} from '../models/pplan.models';
import {
  addPplanBerthOption,
  normalizePplanBerthPrecautions,
  removePplanBerthOption,
  type PplanBerthListId,
  type PplanBerthValueKey,
} from '../utils/pplan-berth-precautions.util';
import {
  PPLAN_PILOT_CHARTS_NA,
  addPplanPilotChartOption,
  pplanPilotChartValue,
  removePplanPilotChartOption,
} from '../utils/pplan-pilot-charts.util';
import {
  applyPplanContingencyAuto,
  buildPplanContingencyLines,
  normalizePplanContingencyLines,
} from '../utils/pplan-contingency.util';
import {
  clearPplanCrewSignatureLayout,
  writePplanCrewSignatureLayout,
} from '../utils/pplan-signature-layout.util';
import {
  addPplanEnvironmentalZone,
  applyPplanEnvironmentalZone,
  buildPplanEnvironmentalMeasures,
  createEmptyPplanEnvironmentalRow,
  normalizePplanEnvironmental,
  PPLAN_ENVIRONMENTAL_ROW_CAP,
  removePplanEnvironmentalZone,
  type PplanEnvironmentalRow,
} from '../utils/pplan-environmental.util';
import { appSnapshotListTitle } from '../utils/app-snapshot.util';
import { etaPlanArrivalLocal } from '../utils/eta-calculator.util';
import { EtaStore } from './eta.store';
import type { Macs3ConditionSummary } from '../utils/pplan-macs3-condition.util';
import { pplanMidDraftFromFa } from '../utils/pplan-ukc-format.util';
import {
  estimatePplanRollPeriod,
  formatPplanRollPeriodS,
} from '../utils/pplan-roll-period.util';
import {
  estimatePplanRollAmplitude,
  formatPplanRollAmplitudeDeg,
} from '../utils/pplan-roll-amplitude.util';
import {
  calcPplanBunkerReserve,
  pplanBunkerRobFromHeavyFuel,
} from '../utils/pplan-bunker-reserve.util';
import {
  createEmptyPplanTideTable,
  pplanTideTableHasData,
  type PplanTideDay,
  type PplanTideTable,
} from '../models/pplan-tide.models';
import {
  mergePplanTideTables,
  pplanTideHeightAt,
  pplanTideSourceLabel,
  pplanTideStationMatchesPort,
  type TotalTideKind,
} from '../utils/pplan-totaltide.util';
import {
  patchPplanWaypointRow,
  setPplanWaypointHidden,
  syncPplanWaypointRowsFromCsv,
  type PplanWaypointListState,
  type PplanWaypointRow,
} from '../utils/pplan-waypoint-list.util';
import type { EtaImportedRoute } from '../models/eta.models';
import { AppStateStore } from './app-state.store';
import type { PersistNotify } from './app-state.store';

function newCatalogId(): string {
  return `pcat-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Write the IS Code roll period and the moderate-weather roll amplitude,
 * unless the officer typed a value.
 */
function withEstimatedRoll(
  lib: PplanLibrarySettings,
  force: boolean,
): PplanLibrarySettings {
  const loading = lib.draft.loading;
  const estimate = estimatePplanRollPeriod({
    gmM: loading.gmCorrectedM,
    breadthM: lib.vessel.breadthM,
    lbpM: lib.vessel.lbpM,
    loaM: lib.vessel.loaM,
    draftMidM: loading.draftMidM,
    draftFwdM: lib.draft.ukc.draftFwdM,
    draftAftM: lib.draft.ukc.draftAftM,
  });
  const periodText = estimate.periodS == null ? '' : formatPplanRollPeriodS(estimate.periodS);
  const currentPeriod = loading.rollingPeriodS.trim();
  const periodAuto = force || loading.rollingPeriodAuto || !currentPeriod;
  const nextPeriod = periodAuto ? periodText : currentPeriod;
  const nextPeriodAuto = periodAuto ? !!periodText : loading.rollingPeriodAuto;

  const amplitudeEstimate = estimatePplanRollAmplitude(nextPeriod);
  const amplitudeText =
    amplitudeEstimate.amplitudeDeg == null
      ? ''
      : formatPplanRollAmplitudeDeg(amplitudeEstimate.amplitudeDeg);
  const currentAmplitude = loading.rollingAmplitudeDeg.trim();
  const amplitudeAuto = force || loading.rollingAmplitudeAuto || !currentAmplitude;
  const nextAmplitude = amplitudeAuto ? amplitudeText : currentAmplitude;
  const nextAmplitudeAuto = amplitudeAuto ? !!amplitudeText : loading.rollingAmplitudeAuto;

  if (
    currentPeriod === nextPeriod &&
    loading.rollingPeriodAuto === nextPeriodAuto &&
    currentAmplitude === nextAmplitude &&
    loading.rollingAmplitudeAuto === nextAmplitudeAuto
  ) {
    return lib;
  }

  return {
    ...lib,
    draft: {
      ...lib.draft,
      loading: {
        ...loading,
        rollingPeriodS: nextPeriod,
        rollingPeriodAuto: nextPeriodAuto,
        rollingAmplitudeDeg: nextAmplitude,
        rollingAmplitudeAuto: nextAmplitudeAuto,
      },
    },
  };
}

@Injectable({ providedIn: 'root' })
export class PplanStore {
  private readonly state = inject(AppStateStore);
  private readonly data = this.state.data;
  private readonly etaStore = inject(EtaStore);

  private patchLibrary(
    mutator: (prev: PplanLibrarySettings) => PplanLibrarySettings,
    notify: PersistNotify = 'memory',
  ): void {
    this.data.update((d) => ({
      ...d,
      pplanLibrary: normalizePplanLibrary(mutator(d.pplanLibrary ?? createDefaultPplanLibrary())),
    }));
    void this.state.persist(notify);
  }

  updateVessel(partial: Partial<PplanVesselSettings>, notify: PersistNotify = 'memory'): void {
    this.patchLibrary((prev) => withEstimatedRoll({
      ...prev,
      vessel: { ...prev.vessel, ...partial },
    }, false), notify);
  }

  /** Fill an empty or previously estimated §1.5 roll period and amplitude. */
  syncEstimatedRollPeriod(notify: PersistNotify = 'memory'): void {
    const prev = this.data().pplanLibrary ?? createDefaultPplanLibrary();
    const next = withEstimatedRoll(prev, false);
    if (next === prev) return;
    this.patchLibrary(() => next, notify);
  }

  updatePublications(
    partial: Partial<PplanPublicationsSettings>,
    notify: PersistNotify = 'memory',
  ): void {
    this.patchLibrary((prev) => ({
      ...prev,
      vessel: {
        ...prev.vessel,
        publications: { ...prev.vessel.publications, ...partial },
      },
    }), notify);
  }

  updateBerthValue(key: PplanBerthValueKey, value: string, notify: PersistNotify = 'memory'): void {
    this.patchLibrary((prev) => ({
      ...prev,
      draft: {
        ...prev.draft,
        berthPrecautions: normalizePplanBerthPrecautions({
          ...prev.draft.berthPrecautions,
          [key]: value,
        }),
        updatedAt: new Date().toISOString(),
      },
    }), notify);
  }

  updateBerthExtra(
    index: number,
    key: 'label' | 'value',
    value: string,
    notify: PersistNotify = 'memory',
  ): void {
    this.patchLibrary((prev) => {
      const extras = prev.draft.berthPrecautions.extras.map((row, i) =>
        i === index ? { ...row, [key]: value } : row,
      );
      return {
        ...prev,
        draft: {
          ...prev.draft,
          berthPrecautions: normalizePplanBerthPrecautions({
            ...prev.draft.berthPrecautions,
            extras,
          }),
          updatedAt: new Date().toISOString(),
        },
      };
    }, notify);
  }

  saveBerthOption(listId: PplanBerthListId, value: string, notify: PersistNotify = 'memory'): void {
    this.patchLibrary((prev) => ({
      ...prev,
      berthOptionLists: {
        ...prev.berthOptionLists,
        [listId]: addPplanBerthOption(prev.berthOptionLists[listId], value),
      },
    }), notify);
  }

  savePilotChartOption(value: string, notify: PersistNotify = 'memory'): void {
    const next = pplanPilotChartValue(value);
    this.patchLibrary((prev) => ({
      ...prev,
      pilotRouteingChartOptions: addPplanPilotChartOption(prev.pilotRouteingChartOptions, next),
      vessel: {
        ...prev.vessel,
        publications: { ...prev.vessel.publications, pilotRouteingCharts: next },
      },
    }), notify);
  }

  removePilotChartOption(value: string, notify: PersistNotify = 'memory'): void {
    const trimmed = value.trim();
    this.patchLibrary((prev) => {
      const options = removePplanPilotChartOption(prev.pilotRouteingChartOptions, trimmed);
      const current = prev.vessel.publications.pilotRouteingCharts.trim();
      const removedCurrent = current.toLowerCase() === trimmed.toLowerCase();
      return {
        ...prev,
        pilotRouteingChartOptions: options,
        vessel: removedCurrent
          ? {
              ...prev.vessel,
              publications: { ...prev.vessel.publications, pilotRouteingCharts: PPLAN_PILOT_CHARTS_NA },
            }
          : prev.vessel,
      };
    }, notify);
  }

  removeBerthOption(listId: PplanBerthListId, value: string, notify: PersistNotify = 'memory'): void {
    this.patchLibrary((prev) => ({
      ...prev,
      berthOptionLists: {
        ...prev.berthOptionLists,
        [listId]: removePplanBerthOption(prev.berthOptionLists[listId], value),
      },
    }), notify);
  }

  archives(): PplanArchiveEntry[] {
    return this.data().pplanLibrary?.archives ?? [];
  }

  archiveForSnapshot(snapshotId: string): PplanArchiveEntry | undefined {
    const id = snapshotId.trim();
    if (!id) return undefined;
    return this.archives().find((a) => a.snapshotId === id);
  }

  /** Save current plan bound to one Home snapshot. Same snapshot overwrites. */
  saveArchiveForSnapshot(snapshotId: string, notify: PersistNotify = 'saved'): PplanArchiveEntry | null {
    const id = snapshotId.trim();
    if (!id) return null;
    const data = this.data();
    const snap = data.appSnapshots.find((e) => e.id === id);
    if (!snap) return null;
    const lib = data.pplanLibrary ?? createDefaultPplanLibrary();
    const eta = data.etaLibrary;
    const ship = data.ship;
    const entry: PplanArchiveEntry = {
      id: this.archiveForSnapshot(id)?.id ?? `pplan-arc-${Date.now().toString(36)}`,
      savedAt: new Date().toISOString(),
      snapshotId: id,
      snapshotTitle: appSnapshotListTitle(snap),
      portName: (ship.portOfCall || eta.draft.toPort || '').trim(),
      voyageNumber: (ship.voyageNumber || '').trim(),
      arrivalDate: (
        etaPlanArrivalLocal(eta.draft)?.dateIso ||
        eta.draft.arrivalDate ||
        ''
      ).trim(),
      draft: structuredClone(lib.draft),
      etaDraft: structuredClone(eta.draft),
      etaImportedRoute: eta.importedRoute ? structuredClone(eta.importedRoute) : null,
    };
    this.patchLibrary((prev) => ({
      ...prev,
      archives: [entry, ...prev.archives.filter((a) => a.snapshotId !== id)],
    }), notify);
    return entry;
  }

  /**
   * Load saved plan data. Does not touch Home program state.
   * Caller loads the bound snapshot separately when the user agrees.
   */
  loadArchive(archiveId: string, notify: PersistNotify = 'saved'): boolean {
    const entry = this.archives().find((a) => a.id === archiveId);
    if (!entry) return false;
    this.etaStore.restoreWorkingVoyage(entry.etaDraft, entry.etaImportedRoute, 'silent');
    this.patchLibrary((prev) => ({
      ...prev,
      draft: {
        ...structuredClone(entry.draft),
        updatedAt: new Date().toISOString(),
      },
    }), notify);
    return true;
  }

  /**
   * Start a new working plan from a saved one.
   * Passage, waypoints and UKC route inputs stay. Condition and tide tables are cleared.
   * Current Home and ETA stay, so the new voyage keeps its own dates.
   */
  copyArchiveAsNew(archiveId: string, notify: PersistNotify = 'saved'): boolean {
    const entry = this.archives().find((a) => a.id === archiveId);
    if (!entry) return false;
    const source = structuredClone(entry.draft);
    const fresh = createDefaultPplanVoyageDraft();
    const legs = { ...fresh.ukc.legs };
    for (const leg of ['dep', 'sea', 'arr'] as const) {
      legs[leg] = { ...source.ukc.legs[leg], tideHeightM: '' };
    }
    this.patchLibrary((prev) => ({
      ...prev,
      draft: {
        ...fresh,
        marsecLevel: source.marsecLevel,
        libraryDepPortId: source.libraryDepPortId,
        libraryArrPortId: source.libraryArrPortId,
        densityFrom: source.densityFrom,
        densityTo: source.densityTo,
        ukc: {
          ...fresh.ukc,
          densityDep: source.ukc.densityDep,
          densitySea: source.ukc.densitySea,
          densityArr: source.ukc.densityArr,
          legs,
        },
        bunkerReserve: {
          ...fresh.bunkerReserve,
          passageKind: source.bunkerReserve.passageKind,
        },
        waypointList: source.waypointList,
        passage: source.passage,
        berthPrecautions: source.berthPrecautions,
        approvalSignatures: source.approvalSignatures,
        ukcApprovalSignatures: source.ukcApprovalSignatures,
        approvalSignatureLayouts: source.approvalSignatureLayouts,
        ukcApprovalSignatureLayouts: source.ukcApprovalSignatureLayouts,
        approvalCrewIds: source.approvalCrewIds,
        outputFolderPath: prev.draft.outputFolderPath,
        planFolderName: prev.draft.planFolderName,
      },
    }), notify);
    return true;
  }

  deleteArchive(archiveId: string, notify: PersistNotify = 'saved'): void {
    this.patchLibrary((prev) => ({
      ...prev,
      archives: prev.archives.filter((a) => a.id !== archiveId),
    }), notify);
  }

  updatePlansRoot(plansRootPath: string, notify: PersistNotify = 'memory'): void {
    this.patchLibrary((prev) => ({
      ...prev,
      plansRootPath: plansRootPath.trim(),
    }), notify);
  }

  updateContingencyLine(index: number, value: string, notify: PersistNotify = 'memory'): void {
    this.patchLibrary((prev) => {
      const lines = normalizePplanContingencyLines(prev.draft.contingencyLines);
      if (index < 0 || index > 3) return prev;
      lines[index] = value;
      return {
        ...prev,
        draft: {
          ...prev.draft,
          contingencyLines: lines,
          contingencyManual: true,
          updatedAt: new Date().toISOString(),
        },
      };
    }, notify);
  }

  /** Fill §1.11 with references to the company SMS ECP documents. */
  fillContingencyFromPlan(notify: PersistNotify = 'memory'): void {
    this.patchLibrary((prev) => {
      const auto = buildPplanContingencyLines();
      return {
        ...prev,
        draft: {
          ...prev.draft,
          contingencyLines: auto,
          contingencyManual: false,
          updatedAt: new Date().toISOString(),
        },
      };
    }, notify);
  }

  addEnvironmentalRow(notify: PersistNotify = 'memory'): boolean {
    const lib = this.data().pplanLibrary ?? createDefaultPplanLibrary();
    if (lib.draft.environmental.rows.length >= PPLAN_ENVIRONMENTAL_ROW_CAP) return false;
    this.patchLibrary((prev) => {
      const environmental = normalizePplanEnvironmental(prev.draft.environmental);
      if (environmental.rows.length >= PPLAN_ENVIRONMENTAL_ROW_CAP) return prev;
      return {
        ...prev,
        draft: {
          ...prev.draft,
          environmental: { ...environmental, rows: [...environmental.rows, createEmptyPplanEnvironmentalRow()] },
          updatedAt: new Date().toISOString(),
        },
      };
    }, notify);
    return true;
  }

  removeEnvironmentalRow(index: number, notify: PersistNotify = 'memory'): void {
    this.patchLibrary((prev) => {
      const environmental = normalizePplanEnvironmental(prev.draft.environmental);
      return {
        ...prev,
        draft: {
          ...prev.draft,
          environmental: {
            ...environmental,
            rows: environmental.rows.filter((_, i) => i !== index),
          },
          updatedAt: new Date().toISOString(),
        },
      };
    }, notify);
  }

  selectEnvironmentalZone(index: number, zoneId: string, notify: PersistNotify = 'memory'): void {
    this.patchLibrary((prev) => {
      const environmental = normalizePplanEnvironmental(prev.draft.environmental);
      const zone = prev.environmentalZones.find((item) => item.id === zoneId);
      const rows = environmental.rows.map((row, i) =>
        i === index ? applyPplanEnvironmentalZone(row, zoneId ? zone : undefined) : row,
      );
      if (!zoneId && rows[index]) rows[index] = { ...rows[index]!, zoneId: '' };
      return {
        ...prev,
        draft: {
          ...prev.draft,
          environmental: { ...environmental, rows },
          updatedAt: new Date().toISOString(),
        },
      };
    }, notify);
  }

  updateEnvironmentalRow(
    index: number,
    patch: Partial<PplanEnvironmentalRow>,
    notify: PersistNotify = 'memory',
  ): void {
    this.patchLibrary((prev) => {
      const environmental = normalizePplanEnvironmental(prev.draft.environmental);
      const rows = environmental.rows.map((row, i) => (i === index ? { ...row, ...patch } : row));
      return {
        ...prev,
        draft: {
          ...prev.draft,
          environmental: normalizePplanEnvironmental({ ...environmental, rows }),
          updatedAt: new Date().toISOString(),
        },
      };
    }, notify);
  }

  updateEnvironmentalFlag(
    key: 'chEngAdvised' | 'routeConsidersProtection',
    value: boolean,
    notify: PersistNotify = 'memory',
  ): void {
    this.patchLibrary((prev) => {
      const environmental = normalizePplanEnvironmental(prev.draft.environmental);
      return {
        ...prev,
        draft: {
          ...prev.draft,
          environmental: { ...environmental, [key]: value },
          updatedAt: new Date().toISOString(),
        },
      };
    }, notify);
  }

  updateEnvironmentalMeasure(index: number, value: string, notify: PersistNotify = 'memory'): void {
    this.patchLibrary((prev) => {
      const environmental = normalizePplanEnvironmental(prev.draft.environmental);
      if (index < 0 || index > 2) return prev;
      const measures = [...environmental.measures] as [string, string, string];
      measures[index] = value;
      return {
        ...prev,
        draft: {
          ...prev.draft,
          environmental: { ...environmental, measures, measuresManual: true },
          updatedAt: new Date().toISOString(),
        },
      };
    }, notify);
  }

  fillEnvironmentalMeasures(notify: PersistNotify = 'memory'): void {
    this.patchLibrary((prev) => ({
      ...prev,
      draft: {
        ...prev.draft,
        environmental: {
          ...normalizePplanEnvironmental(prev.draft.environmental),
          measures: buildPplanEnvironmentalMeasures(),
          measuresManual: false,
        },
        updatedAt: new Date().toISOString(),
      },
    }), notify);
  }

  saveEnvironmentalZone(
    input: { name: string; annexI: boolean; annexV: boolean; annexVI: boolean },
    notify: PersistNotify = 'memory',
  ): void {
    this.patchLibrary((prev) => ({
      ...prev,
      environmentalZones: addPplanEnvironmentalZone(prev.environmentalZones, input),
    }), notify);
  }

  removeEnvironmentalZone(id: string, notify: PersistNotify = 'memory'): void {
    this.patchLibrary((prev) => ({
      ...prev,
      environmentalZones: removePplanEnvironmentalZone(prev.environmentalZones, id),
    }), notify);
  }

  saveCrewSignatureLayout(
    crewId: string,
    doc: 'plan' | 'ukc',
    key: import('../models/pplan.models').PplanApprovalSignatureKey,
    layout: import('../models/pplan.models').PplanApprovalSignatureLayout,
    notify: PersistNotify = 'memory',
  ): void {
    this.patchLibrary((prev) => ({
      ...prev,
      signatureLayoutsByCrewId: writePplanCrewSignatureLayout(
        prev.signatureLayoutsByCrewId,
        crewId,
        doc,
        key,
        layout,
      ),
    }), notify);
  }

  clearCrewSignatureLayout(
    crewId: string,
    doc: 'plan' | 'ukc',
    key: import('../models/pplan.models').PplanApprovalSignatureKey,
    notify: PersistNotify = 'memory',
  ): void {
    this.patchLibrary((prev) => ({
      ...prev,
      signatureLayoutsByCrewId: clearPplanCrewSignatureLayout(
        prev.signatureLayoutsByCrewId,
        crewId,
        doc,
        key,
      ),
    }), notify);
  }

  /** Keep §1.11 on the SMS references until the officer edits a line. */
  syncContingencyFromPlan(notify: PersistNotify = 'memory'): void {
    this.patchLibrary((prev) => {
      if (prev.draft.contingencyManual) return prev;
      const auto = buildPplanContingencyLines();
      const next = applyPplanContingencyAuto(prev.draft.contingencyLines, auto, false);
      if (next.every((line, i) => line === prev.draft.contingencyLines[i])) return prev;
      return {
        ...prev,
        draft: {
          ...prev.draft,
          contingencyLines: next,
          updatedAt: new Date().toISOString(),
        },
      };
    }, notify);
  }

  updateDraft(partial: Partial<PplanVoyageDraft>, notify: PersistNotify = 'memory'): void {
    this.patchLibrary((prev) => ({
      ...prev,
      draft: {
        ...prev.draft,
        ...partial,
        updatedAt: new Date().toISOString(),
      },
    }), notify);
  }

  /** Update FWD or AFT and keep Mid = (FWD + AFT) / 2. */
  updateDraftEnds(
    partial: { draftFwdM?: string; draftAftM?: string },
    notify: PersistNotify = 'memory',
  ): void {
    this.patchLibrary((prev) => {
      const draftFwdM = partial.draftFwdM ?? prev.draft.ukc.draftFwdM;
      const draftAftM = partial.draftAftM ?? prev.draft.ukc.draftAftM;
      const mid = pplanMidDraftFromFa(draftFwdM, draftAftM);
      return withEstimatedRoll({
        ...prev,
        draft: {
          ...prev.draft,
          ukc: { ...prev.draft.ukc, draftFwdM, draftAftM },
          loading: {
            ...prev.draft.loading,
            draftMidM: mid || prev.draft.loading.draftMidM,
          },
          updatedAt: new Date().toISOString(),
        },
      }, false);
    }, notify);
  }

  updateUkc(partial: Partial<PplanUkcVoyageBlock>, notify: PersistNotify = 'memory'): void {
    this.patchLibrary((prev) => ({
      ...prev,
      draft: {
        ...prev.draft,
        ukc: { ...prev.draft.ukc, ...partial },
        updatedAt: new Date().toISOString(),
      },
    }), notify);
  }

  updateUkcLeg(
    leg: PplanUkcLeg,
    partial: Partial<PplanUkcLegInputs>,
    notify: PersistNotify = 'memory',
  ): void {
    this.patchLibrary((prev) => ({
      ...prev,
      draft: {
        ...prev.draft,
        ukc: {
          ...prev.draft.ukc,
          legs: {
            ...prev.draft.ukc.legs,
            [leg]: { ...prev.draft.ukc.legs[leg], ...partial },
          },
        },
        updatedAt: new Date().toISOString(),
      },
    }), notify);
  }

  updateMinBridgeClearance(value: string, notify: PersistNotify = 'memory'): void {
    this.patchLibrary((prev) => ({
      ...prev,
      draft: {
        ...prev.draft,
        passage: {
          ...prev.draft.passage,
          minBridgeVerticalClearanceM: value,
        },
        updatedAt: new Date().toISOString(),
      },
    }), notify);
  }

  updateLoading(
    partial: Partial<PplanLoadingCondition>,
    notify: PersistNotify = 'memory',
  ): void {
    this.patchLibrary((prev) => {
      const typedPeriod = Object.prototype.hasOwnProperty.call(partial, 'rollingPeriodS');
      const typedAmplitude = Object.prototype.hasOwnProperty.call(partial, 'rollingAmplitudeDeg');
      return withEstimatedRoll({
        ...prev,
        draft: {
          ...prev.draft,
          loading: {
            ...prev.draft.loading,
            ...partial,
            rollingPeriodAuto: typedPeriod ? false : prev.draft.loading.rollingPeriodAuto,
            rollingAmplitudeAuto: typedAmplitude ? false : prev.draft.loading.rollingAmplitudeAuto,
          },
          updatedAt: new Date().toISOString(),
        },
      }, false);
    }, notify);
  }

  updateBunkerReserve(
    partial: Partial<PplanBunkerReserve>,
    notify: PersistNotify = 'memory',
  ): void {
    this.patchLibrary((prev) => {
      const previousFuel = prev.draft.bunkerReserve.activeFuel;
      const bunker = { ...prev.draft.bunkerReserve, ...partial };
      const columnChanged =
        partial.activeFuel != null && partial.activeFuel !== previousFuel;
      return {
        ...prev,
        draft: {
          ...prev.draft,
          bunkerReserve: columnChanged
            ? pplanBunkerRobFromHeavyFuel(
                bunker,
                prev.draft.loading.heavyFuelT,
                'move-to-active',
                previousFuel,
              )
            : bunker,
          updatedAt: new Date().toISOString(),
        },
      };
    }, notify);
  }

  /**
   * A bunker table that was never filled still carries the old High Sulphur default.
   * Switch that empty table to Low Sulphur. A column the officer already used stays.
   */
  adoptLowSulphurDefaultIfBunkerEmpty(notify: PersistNotify = 'memory'): void {
    const bunker = (this.data().pplanLibrary ?? createDefaultPplanLibrary()).draft.bunkerReserve;
    const unused =
      !bunker.requiredHs.trim() &&
      !bunker.requiredLs.trim() &&
      !bunker.reserveHs.trim() &&
      !bunker.reserveLs.trim() &&
      !bunker.robHs.trim() &&
      !bunker.robLs.trim();
    if (!unused || bunker.activeFuel === 'ls') return;
    this.updateBunkerReserve({ activeFuel: 'ls' }, notify);
  }

  /** Fill an empty departure ROB from Heavy Fuel already read from the Condition Summary. */
  syncBunkerRobFromCondition(notify: PersistNotify = 'memory'): void {
    const prev = this.data().pplanLibrary ?? createDefaultPplanLibrary();
    const bunker = pplanBunkerRobFromHeavyFuel(
      prev.draft.bunkerReserve,
      prev.draft.loading.heavyFuelT,
      'fill-empty',
    );
    if (bunker === prev.draft.bunkerReserve) return;
    this.updateBunkerReserve(bunker, notify);
  }

  /** Recalc writes required + reserve into the active HS/LS column. */
  recalcBunkerReserve(notify: PersistNotify = 'memory'): boolean {
    const data = this.data();
    const lib = data.pplanLibrary ?? createDefaultPplanLibrary();
    const calc = calcPplanBunkerReserve({
      eta: data.etaLibrary.draft,
      speeds: data.shipSpeeds,
      curve: data.shipFoCurve ?? [],
      ukc: lib.draft.ukc,
      bunker: lib.draft.bunkerReserve,
    });
    if (!calc) return false;
    const ls = lib.draft.bunkerReserve.activeFuel === 'ls';
    this.updateBunkerReserve(
      ls
        ? { requiredLs: calc.requiredLabel, reserveLs: calc.reserveLabel }
        : { requiredHs: calc.requiredLabel, reserveHs: calc.reserveLabel },
      notify,
    );
    return true;
  }

  setWaypointList(list: PplanWaypointListState, notify: PersistNotify = 'memory'): void {
    this.patchLibrary((prev) => ({
      ...prev,
      draft: {
        ...prev.draft,
        waypointList: list,
        updatedAt: new Date().toISOString(),
      },
    }), notify);
  }

  /** Replace working WP list from ETA Route CSV (all visible). */
  syncWaypointListFromEtaCsv(
    route: Pick<EtaImportedRoute, 'points' | 'sourceName'> | null | undefined,
    notify: PersistNotify = 'memory',
  ): number {
    const list = syncPplanWaypointRowsFromCsv(route);
    this.setWaypointList(list, notify);
    return list.rows.length;
  }

  setWaypointHidden(id: string, hidden: boolean, notify: PersistNotify = 'memory'): void {
    this.patchLibrary((prev) => ({
      ...prev,
      draft: {
        ...prev.draft,
        waypointList: {
          ...prev.draft.waypointList,
          rows: setPplanWaypointHidden(prev.draft.waypointList.rows, id, hidden),
        },
        updatedAt: new Date().toISOString(),
      },
    }), notify);
  }

  updateWaypointRow(
    id: string,
    partial: Partial<
      Pick<
        PplanWaypointRow,
        | 'name'
        | 'lat'
        | 'lon'
        | 'course'
        | 'ukc'
        | 'fixingMethod'
        | 'fixIntervalMin'
        | 'distanceOverrideNm'
      >
    >,
    notify: PersistNotify = 'memory',
  ): void {
    this.patchLibrary((prev) => ({
      ...prev,
      draft: {
        ...prev.draft,
        waypointList: {
          ...prev.draft.waypointList,
          rows: patchPplanWaypointRow(prev.draft.waypointList.rows, id, partial),
        },
        updatedAt: new Date().toISOString(),
      },
    }), notify);
  }

  /**
   * Merge a parsed TotalTide PDF into the matching departure or arrival table.
   * Sea UKC tide stays 0. An unmatched station is not guessed onto arrival.
   */
  applyTotalTide(
    parsed: PplanTideTable,
    kind: TotalTideKind,
    notify: PersistNotify = 'memory',
    side?: 'dep' | 'arr',
  ): {
    tide: PplanTideTable;
    depM: string;
    arrM: string;
    applied: 'dep' | 'arr' | 'both' | 'none';
    station: string;
    matchedOther: boolean;
  } {
    const data = this.data();
    const eta = data.etaLibrary.draft;
    const ship = data.ship;
    const depPort = (ship.portOfCall || eta.fromPort || '').trim();
    const arrPort = (ship.nextPortOfCall || eta.toPort || '').trim();
    const station = parsed.station.trim();
    const matchDep = pplanTideStationMatchesPort(station, depPort);
    const matchArr = pplanTideStationMatchesPort(station, arrPort);
    const samePort =
      !!depPort && !!arrPort && depPort.trim().toLowerCase() === arrPort.trim().toLowerCase();
    const useDep = matchDep && (side !== 'arr' || samePort);
    const useArr = matchArr && (side !== 'dep' || samePort);
    const matchedOther =
      (side === 'dep' && matchArr && !matchDep) || (side === 'arr' && matchDep && !matchArr);
    if (!useDep && !useArr) {
      const lib = this.data().pplanLibrary;
      return {
        tide: lib.draft.tide,
        depM: lib.draft.ukc.legs.dep.tideHeightM,
        arrM: lib.draft.ukc.legs.arr.tideHeightM,
        applied: 'none',
        station,
        matchedOther,
      };
    }
    this.patchLibrary((prev) => {
      const depDate = eta.departureDate || ship.dateOfDeparture || '';
      const arrival = etaPlanArrivalLocal(eta);
      const arrDate = arrival?.dateIso || eta.arrivalDate || ship.dateOfArrival || '';
      const arrTime = arrival?.time || eta.arrivalTime;
      let tide = prev.draft.tide;
      let tideDep = prev.draft.tideDep;
      let depNoTideTable = prev.draft.depNoTideTable;
      let arrNoTideTable = prev.draft.arrNoTideTable;
      const legs = { ...prev.draft.ukc.legs };
      if (useDep) {
        tideDep = mergePplanTideTables(tideDep, parsed, kind);
        depNoTideTable = false;
        const depM = pplanTideHeightAt(tideDep, depDate, eta.departureTime);
        if (depM) legs.dep = { ...legs.dep, tideHeightM: depM };
      }
      if (useArr) {
        tide = mergePplanTideTables(tide, parsed, kind);
        arrNoTideTable = false;
        const arrM = pplanTideHeightAt(tide, arrDate, arrTime);
        if (arrM) legs.arr = { ...legs.arr, tideHeightM: arrM };
      }
      if (!legs.sea.tideHeightM.trim()) {
        legs.sea = { ...legs.sea, tideHeightM: '0' };
      }
      const draft = {
        ...prev.draft,
        tide,
        tideDep,
        depNoTideTable,
        arrNoTideTable,
        ukc: { ...prev.draft.ukc, legs },
        updatedAt: new Date().toISOString(),
      };
      return {
        ...prev,
        draft: { ...draft, tideTablesSourceName: pplanTideTablesSourceLabel(draft) },
      };
    }, notify);
    const lib = this.data().pplanLibrary;
    return {
      tide: lib.draft.tide,
      depM: lib.draft.ukc.legs.dep.tideHeightM,
      arrM: lib.draft.ukc.legs.arr.tideHeightM,
      applied: useDep && useArr ? 'both' : useDep ? 'dep' : 'arr',
      station,
      matchedOther: false,
    };
  }

  /**
   * A port with no loaded TotalTide table has no tide table.
   * UKC tide for that side stays 0 until a matching PDF is dropped.
   */
  markMissingTideTables(notify: PersistNotify = 'memory'): void {
    const draft = this.data().pplanLibrary?.draft;
    if (!draft) return;
    const depMissing = !pplanTideTableHasData(draft.tideDep) && !draft.tideDep.station.trim();
    const arrMissing = !pplanTideTableHasData(draft.tide) && !draft.tide.station.trim();
    const depNeeds =
      depMissing && (!draft.depNoTideTable || !draft.ukc.legs.dep.tideHeightM.trim());
    const arrNeeds =
      arrMissing && (!draft.arrNoTideTable || !draft.ukc.legs.arr.tideHeightM.trim());
    const seaNeeds = !draft.ukc.legs.sea.tideHeightM.trim();
    if (!depNeeds && !arrNeeds && !seaNeeds) return;
    this.patchLibrary((prev) => {
      const legs = { ...prev.draft.ukc.legs };
      const next = { ...prev.draft };
      if (depMissing) {
        next.depNoTideTable = true;
        if (!legs.dep.tideHeightM.trim()) legs.dep = { ...legs.dep, tideHeightM: '0' };
      }
      if (arrMissing) {
        next.arrNoTideTable = true;
        if (!legs.arr.tideHeightM.trim()) legs.arr = { ...legs.arr, tideHeightM: '0' };
      }
      if (!legs.sea.tideHeightM.trim()) legs.sea = { ...legs.sea, tideHeightM: '0' };
      next.ukc = { ...prev.draft.ukc, legs };
      next.tideTablesSourceName = pplanTideTablesSourceLabel(next);
      next.updatedAt = new Date().toISOString();
      return { ...prev, draft: next };
    }, notify);
  }

  /** Mark a port that has no tide table. UKC tide height for that side becomes 0. */
  setNoTideTable(
    side: 'dep' | 'arr',
    none: boolean,
    notify: PersistNotify = 'memory',
  ): void {
    this.patchLibrary((prev) => {
      const legs = { ...prev.draft.ukc.legs };
      const draft = { ...prev.draft };
      if (side === 'dep') {
        draft.depNoTideTable = none;
        if (none) {
          draft.tideDep = createEmptyPplanTideTable();
          legs.dep = { ...legs.dep, tideHeightM: '0' };
        } else if (legs.dep.tideHeightM.trim() === '0' && !pplanTideTableHasData(draft.tideDep)) {
          legs.dep = { ...legs.dep, tideHeightM: '' };
        }
      } else {
        draft.arrNoTideTable = none;
        if (none) {
          draft.tide = createEmptyPplanTideTable();
          legs.arr = { ...legs.arr, tideHeightM: '0' };
        } else if (legs.arr.tideHeightM.trim() === '0' && !pplanTideTableHasData(draft.tide)) {
          legs.arr = { ...legs.arr, tideHeightM: '' };
        }
      }
      if (!legs.sea.tideHeightM.trim()) {
        legs.sea = { ...legs.sea, tideHeightM: '0' };
      }
      draft.ukc = { ...prev.draft.ukc, legs };
      draft.tideTablesSourceName = pplanTideTablesSourceLabel(draft);
      draft.updatedAt = new Date().toISOString();
      return { ...prev, draft };
    }, notify);
  }

  /**
   * Older plans stored one table. If that station is the departure port only,
   * move it to the departure table so §1.21 stays the arrival schedule.
   */
  alignTideTablesToPorts(notify: PersistNotify = 'memory'): void {
    const data = this.data();
    const draft = data.pplanLibrary?.draft;
    if (!draft) return;
    const eta = data.etaLibrary.draft;
    const ship = data.ship;
    const depPort = (ship.portOfCall || eta.fromPort || '').trim();
    const arrPort = (ship.nextPortOfCall || eta.toPort || '').trim();
    const tideHas = pplanTideTableHasData(draft.tide);
    const depHas = pplanTideTableHasData(draft.tideDep);
    const tideIsDepOnly =
      tideHas &&
      !depHas &&
      pplanTideStationMatchesPort(draft.tide.station, depPort) &&
      !pplanTideStationMatchesPort(draft.tide.station, arrPort);
    const depIsArrOnly =
      depHas &&
      !tideHas &&
      pplanTideStationMatchesPort(draft.tideDep.station, arrPort) &&
      !pplanTideStationMatchesPort(draft.tideDep.station, depPort);
    if (!tideIsDepOnly && !depIsArrOnly) return;
    this.patchLibrary((prev) => {
      const next = { ...prev.draft };
      if (tideIsDepOnly) {
        next.tideDep = prev.draft.tide;
        next.tide = createEmptyPplanTideTable();
      } else {
        next.tide = prev.draft.tideDep;
        next.tideDep = createEmptyPplanTideTable();
      }
      next.tideTablesSourceName = pplanTideTablesSourceLabel(next);
      next.updatedAt = new Date().toISOString();
      return { ...prev, draft: next };
    }, notify);
  }

  updateTideDayEvent(
    date: string,
    index: number,
    partial: Partial<PplanTideDay['events'][number]>,
    notify: PersistNotify = 'memory',
  ): void {
    this.patchLibrary((prev) => ({
      ...prev,
      draft: {
        ...prev.draft,
        tide: {
          ...prev.draft.tide,
          days: prev.draft.tide.days.map((day) => {
            if (day.date !== date) return day;
            const events = day.events.map((ev, i) => (i === index ? { ...ev, ...partial } : ev));
            return { ...day, events };
          }),
        },
        updatedAt: new Date().toISOString(),
      },
    }), notify);
  }

  /** Apply MACS3 Condition Summary into UKC + loading (§1.5 / Bunkers). */
  applyMacs3ConditionSummary(
    summary: Macs3ConditionSummary,
    notify: PersistNotify = 'memory',
    options?: { keepDrafts?: boolean },
  ): void {
    this.patchLibrary((prev) => {
      const density = summary.densitySeawater.trim();
      const keepDrafts = !!options?.keepDrafts;
      const draftFwd = keepDrafts
        ? prev.draft.ukc.draftFwdM
        : summary.draftForeM || prev.draft.ukc.draftFwdM;
      const draftAft = keepDrafts
        ? prev.draft.ukc.draftAftM
        : summary.draftAftM || prev.draft.ukc.draftAftM;
      const draftMid = keepDrafts
        ? prev.draft.loading.draftMidM
        : summary.draftMidM || prev.draft.loading.draftMidM;
      return withEstimatedRoll({
        ...prev,
        draft: {
          ...prev.draft,
          densityFrom: density || prev.draft.densityFrom,
          ukc: {
            ...prev.draft.ukc,
            draftFwdM: draftFwd,
            draftAftM: draftAft,
            displacementT: summary.displacementT || prev.draft.ukc.displacementT,
            densityDep: density || prev.draft.ukc.densityDep,
          },
          loading: {
            ...prev.draft.loading,
            bunkersMt: summary.bunkersMt || prev.draft.loading.bunkersMt,
            heavyFuelT: summary.heavyFuelT || prev.draft.loading.heavyFuelT,
            marineDieselT: summary.marineDieselT || prev.draft.loading.marineDieselT,
            lubricOilT: summary.lubricOilT || prev.draft.loading.lubricOilT,
            gmCorrectedM: summary.gmCorrectedM || prev.draft.loading.gmCorrectedM,
            cargoMt: summary.containerMt || prev.draft.loading.cargoMt,
            ballastWaterT: summary.ballastWaterT || prev.draft.loading.ballastWaterT,
            freshWaterT: summary.freshWaterT || prev.draft.loading.freshWaterT,
            draftMidM: draftMid,
          },
          bunkerReserve: pplanBunkerRobFromHeavyFuel(
            prev.draft.bunkerReserve,
            summary.heavyFuelT || prev.draft.loading.heavyFuelT,
            'overwrite-active',
          ),
          updatedAt: new Date().toISOString(),
        },
      }, true);
    }, notify);
  }

  /**
   * Start the next voyage plan.
   * Clears condition, UKC voyage figures, tide and waypoints.
   * Keeps §§1.13–1.18 passage rows, catalogs, vessel settings and publications.
   */
  startNewVoyagePlan(notify: PersistNotify = 'memory'): void {
    this.patchLibrary((prev) => {
      const fresh = createDefaultPplanVoyageDraft();
      return {
        ...prev,
        draft: {
          ...fresh,
          passage: prev.draft.passage,
          outputFolderPath: prev.draft.outputFolderPath,
          planFolderName: prev.draft.planFolderName,
          marsecLevel: prev.draft.marsecLevel,
        },
      };
    }, notify);
  }

  addPassageFields<K extends PplanPassageSectionId>(
    section: K,
    fields: Partial<PplanPassageRowBySection[K]>,
    notify: PersistNotify = 'memory',
  ): boolean {
    const cap = PPLAN_PASSAGE_CAPS[section];
    const lib = this.data().pplanLibrary ?? createDefaultPplanLibrary();
    if (lib.draft.passage[section].length >= cap) return false;

    this.patchLibrary((prev) => {
      const rows = prev.draft.passage[section];
      if (rows.length >= cap) return prev;
      const row = { ...createEmptyPassageRow(section), ...fields };
      return {
        ...prev,
        draft: {
          ...prev.draft,
          passage: {
            ...prev.draft.passage,
            [section]: [...rows, row],
          },
          updatedAt: new Date().toISOString(),
        },
      };
    }, notify);
    return true;
  }

  addPassageRow(section: PplanPassageSectionId, notify: PersistNotify = 'memory'): boolean {
    const cap = PPLAN_PASSAGE_CAPS[section];
    const lib = this.data().pplanLibrary ?? createDefaultPplanLibrary();
    if (lib.draft.passage[section].length >= cap) return false;

    this.patchLibrary((prev) => {
      const rows = prev.draft.passage[section];
      if (rows.length >= cap) return prev;
      return {
        ...prev,
        draft: {
          ...prev.draft,
          passage: {
            ...prev.draft.passage,
            [section]: [...rows, createEmptyPassageRow(section)],
          },
          updatedAt: new Date().toISOString(),
        },
      };
    }, notify);
    return true;
  }

  updatePassageRow<K extends PplanPassageSectionId>(
    section: K,
    index: number,
    partial: Partial<PplanPassageRowBySection[K]>,
    notify: PersistNotify = 'memory',
  ): void {
    this.patchLibrary((prev) => {
      const rows = [...prev.draft.passage[section]];
      if (index < 0 || index >= rows.length) return prev;
      rows[index] = { ...rows[index], ...partial };
      return {
        ...prev,
        draft: {
          ...prev.draft,
          passage: {
            ...prev.draft.passage,
            [section]: rows,
          },
          updatedAt: new Date().toISOString(),
        },
      };
    }, notify);
  }

  removePassageRow(
    section: PplanPassageSectionId,
    index: number,
    notify: PersistNotify = 'memory',
  ): void {
    this.patchLibrary((prev) => {
      const rows = prev.draft.passage[section];
      if (index < 0 || index >= rows.length) return prev;
      return {
        ...prev,
        draft: {
          ...prev.draft,
          passage: {
            ...prev.draft.passage,
            [section]: rows.filter((_, i) => i !== index),
          },
          updatedAt: new Date().toISOString(),
        },
      };
    }, notify);
  }

  addCatalogItem<K extends PplanPassageSectionId>(
    section: K,
    item: Partial<PplanPassageRowBySection[K]> & { nearPort?: string; label?: string },
    notify: PersistNotify = 'memory',
  ): PplanCatalogItem<PplanPassageRowBySection[K]> {
    const created: PplanCatalogItem<PplanPassageRowBySection[K]> = {
      ...createEmptyPassageRow(section),
      ...item,
      id: newCatalogId(),
      nearPort: String(item.nearPort ?? '').trim(),
      label: String(item.label ?? '').trim(),
    };

    this.patchLibrary((prev) => ({
      ...prev,
      catalogs: {
        ...prev.catalogs,
        [section]: [...prev.catalogs[section], created],
      },
    }), notify);

    return created;
  }

  updateCatalogItem<K extends PplanPassageSectionId>(
    section: K,
    id: string,
    partial: Partial<PplanCatalogItem<PplanPassageRowBySection[K]>>,
    notify: PersistNotify = 'memory',
  ): void {
    this.patchLibrary((prev) => ({
      ...prev,
      catalogs: {
        ...prev.catalogs,
        [section]: prev.catalogs[section].map((row) =>
          row.id === id ? { ...row, ...partial, id: row.id } : row,
        ),
      },
    }), notify);
  }

  removeCatalogItem(
    section: PplanPassageSectionId,
    id: string,
    notify: PersistNotify = 'memory',
  ): void {
    this.patchLibrary((prev) => ({
      ...prev,
      catalogs: {
        ...prev.catalogs,
        [section]: prev.catalogs[section].filter((row) => row.id !== id),
      },
    }), notify);
  }

  /**
   * Append a catalog preset into the next free voyage row.
   * @returns false when section is already at Word cap or item missing.
   */
  applyCatalogItemToPassage(
    section: PplanPassageSectionId,
    catalogId: string,
    notify: PersistNotify = 'memory',
  ): boolean {
    const lib = this.data().pplanLibrary ?? createDefaultPplanLibrary();
    const cap = PPLAN_PASSAGE_CAPS[section];
    if (lib.draft.passage[section].length >= cap) return false;
    const item = lib.catalogs[section].find((r) => r.id === catalogId);
    if (!item) return false;

    this.patchLibrary((prev) => {
      const rows = prev.draft.passage[section];
      if (rows.length >= cap) return prev;
      const found = prev.catalogs[section].find((r) => r.id === catalogId);
      if (!found) return prev;
      const voyageRow = passageRowFromCatalogItem(section, found);
      return {
        ...prev,
        draft: {
          ...prev.draft,
          passage: {
            ...prev.draft.passage,
            [section]: [...rows, voyageRow],
          },
          updatedAt: new Date().toISOString(),
        },
      };
    }, notify);
    return true;
  }

  /**
   * Copy a voyage row into the reusable catalog (with near-port tag).
   * @returns null when row index is out of range.
   */
  savePassageRowToCatalog(
    section: PplanPassageSectionId,
    rowIndex: number,
    nearPort: string,
    notify: PersistNotify = 'memory',
  ): PplanCatalogItem<PplanPassageRowBySection[typeof section]> | null {
    const lib = this.data().pplanLibrary ?? createDefaultPplanLibrary();
    const row = lib.draft.passage[section][rowIndex];
    if (!row) return null;

    const created: PplanCatalogItem<PplanPassageRowBySection[typeof section]> = {
      ...createEmptyPassageRow(section),
      ...row,
      id: newCatalogId(),
      nearPort: String(nearPort ?? '').trim(),
      label: '',
    };

    this.patchLibrary((prev) => {
      const current = prev.draft.passage[section][rowIndex];
      if (!current) return prev;
      const item: PplanCatalogItem<PplanPassageRowBySection[typeof section]> = {
        ...createEmptyPassageRow(section),
        ...current,
        id: created.id,
        nearPort: String(nearPort ?? '').trim(),
        label: '',
      };
      return {
        ...prev,
        catalogs: {
          ...prev.catalogs,
          [section]: [...prev.catalogs[section], item],
        },
      };
    }, notify);

    return created;
  }
}

function pplanTideTablesSourceLabel(draft: {
  tide: PplanTideTable;
  tideDep: PplanTideTable;
  depNoTideTable: boolean;
  arrNoTideTable: boolean;
}): string {
  const side = (name: string, table: PplanTideTable, none: boolean): string => {
    if (none) return `${name}: no tide table`;
    const src = pplanTideSourceLabel(table);
    if (src) return `${name}: ${src}`;
    if (table.station.trim()) return `${name}: ${table.station.trim()}`;
    return '';
  };
  return [side('Dep', draft.tideDep, draft.depNoTideTable), side('Arr', draft.tide, draft.arrNoTideTable)]
    .filter(Boolean)
    .join(' · ');
}
