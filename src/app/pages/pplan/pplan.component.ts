import {
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  DecimalStepDirective,
  TimeStepDirective,
} from '../../directives/decimal-step.directive';
import {
  PplanPassageSectionComponent,
  type PplanPassageCatalogView,
  type PplanPassageRowView,
} from '../../components/pplan-passage-section/pplan-passage-section.component';
import { PplanPresetModalComponent } from '../../components/pplan-preset-modal/pplan-preset-modal.component';
import { PplanSettingsModalComponent } from '../../components/pplan-settings-modal/pplan-settings-modal.component';
import { PplanSignatureModalComponent } from '../../components/pplan-signature-modal/pplan-signature-modal.component';
import { PplanSquatModalComponent } from '../../components/pplan-squat-modal/pplan-squat-modal.component';
import { PplanWaypointListComponent } from '../../components/pplan-waypoint-list/pplan-waypoint-list.component';
import { PplanBunkerReserveComponent } from '../../components/pplan-bunker-reserve/pplan-bunker-reserve.component';
import { PplanArchiveModalsComponent } from '../../components/pplan-archive-modals/pplan-archive-modals.component';
import { PplanPortLibraryComponent } from '../../components/pplan-port-library/pplan-port-library.component';
import { PplanLibraryPickModalComponent } from '../../components/pplan-library-pick-modal/pplan-library-pick-modal.component';
import { PplanFillOrderComponent } from '../../components/pplan-fill-order/pplan-fill-order.component';
import { PplanBerthPrecautionsComponent } from '../../components/pplan-berth-precautions/pplan-berth-precautions.component';
import { PplanEnvironmentalComponent } from '../../components/pplan-environmental/pplan-environmental.component';
import {
  pplanEnvironmentalSummary,
  type PplanEnvironmentalRow,
} from '../../utils/pplan-environmental.util';
import { PPLAN_ECP_DOCUMENTS } from '../../utils/pplan-ecp.util';
import { PPLAN_PASSAGE_SECTION_META, pplanPassageMetaById } from '../../models/pplan-passage.meta';
import {
  PPLAN_PASSAGE_CAPS,
  PPLAN_UKC_LEGS,
  PPLAN_UKC_LEG_LABELS,
  type PplanPassageSectionId,
  type PplanPublicationsSettings,
  type PplanUkcLeg,
  type PplanUkcLegInputs,
} from '../../models/pplan.models';
import {
  computePplanVisibleWaypoints,
  pplanWaypointListTotals,
  type PplanWaypointRow,
} from '../../utils/pplan-waypoint-list.util';
import {
  estimatePplanRollPeriod,
  formatPplanRollPeriodS,
} from '../../utils/pplan-roll-period.util';
import {
  estimatePplanRollAmplitude,
  formatPplanRollAmplitudeDeg,
} from '../../utils/pplan-roll-amplitude.util';
import {
  SHIP_SPEED_ORDER_IDS,
  SHIP_SPEED_ORDER_LABELS,
  type ShipSpeedOrderId,
} from '../../models/ship-speeds.models';
import { AppStateStore } from '../../services/app-state.store';
import { PplanStore } from '../../services/pplan.store';
import { PplanUkcExcelService } from '../../services/pplan-ukc-excel.service';
import { PplanVoyageDocxService } from '../../services/pplan-voyage-docx.service';
import { StorageService } from '../../services/storage.service';
import { ToastService } from '../../services/toast.service';
import { ConfirmDialogService } from '../../services/confirm-dialog.service';
import {
  formatPplanCatzocAllowance,
  parsePplanChartDepthM,
  PPLAN_CATZOC_CODES,
  PPLAN_CATZOC_LABELS,
  pplanCatzocAllowanceM,
  type PplanCatzocCode,
} from '../../utils/pplan-catzoc.util';
import { deliverPplanFile } from '../../utils/pplan-file-delivery.util';
import {
  macs3ConditionHasUsefulFields,
  parseMacs3ConditionSummaryPdf,
} from '../../utils/pplan-macs3-condition.util';
import { parseTotalTidePdf } from '../../utils/pplan-totaltide.util';
import { pplanTideTableHasData } from '../../models/pplan-tide.models';
import {
  buildPplanTideDisplayGrid,
  selectPplanTideDaysForWord,
} from '../../utils/pplan-totaltide.util';
import { formatPplanUkcLatLon, pplanStaticDraftFromFa } from '../../utils/pplan-ukc-format.util';
import { buildPplanReportingWaypointChoices } from '../../utils/pplan-reporting-position.util';
import {
  matchPplanRouteBridges,
  matchPplanRouteReporting,
  pplanRouteMatchPoints,
} from '../../utils/pplan-route-features.util';
import { pplanShipAirDraftFromData } from '../../utils/pplan-air-draft.util';
import { etaPlanArrivalLocal } from '../../utils/eta-calculator.util';
import { pplanVoyageWaypointFillMeta } from '../../utils/pplan-voyage-docx.util';
import type { PplanLoadingCondition } from '../../models/pplan.models';
import type { PplanPilotPickChoice } from '../../models/pplan-pilot-library.models';
import { PplanPilotLibraryService } from '../../services/pplan-pilot-library.service';
import { PplanPlanFolderService } from '../../services/pplan-plan-folder.service';
import { pplanFolderCrumbs } from '../../utils/pplan-plan-folder.util';
import {
  matchPilotPort,
  pilotPicksForSection,
} from '../../utils/pplan-pilot-library.util';
import {
  pplanIsoWeekEdition,
  pplanPublicationsFillPatch,
  pplanPublicationsForVoyage,
} from '../../utils/pplan-publications.util';
import {
  PPLAN_PILOT_CHARTS_NA,
  pplanPilotChartChoices,
  pplanPilotChartNeedsFill,
  pplanPilotChartValue,
} from '../../utils/pplan-pilot-charts.util';
import { buildPplanWeatherFillFromData } from '../../utils/pplan-weather.util';
import { buildPplanWaypointAutoFills } from '../../utils/pplan-waypoint-fill.util';
import { pplanEcdisRouteStorageName } from '../../utils/pplan-route-storage.util';
import type {
  PplanBerthListId,
  PplanBerthValueKey,
} from '../../utils/pplan-berth-precautions.util';
import {
  PPLAN_MARSEC_LEVELS,
  pplanMarsecOptionLabel,
  type PplanMarsecLevel,
} from '../../utils/pplan-marsec.util';
import { pplanApprovalCrewList } from '../../utils/pplan-approval-crew.util';
import {
  buildPplanFillCheck,
  type PplanFillStep,
} from '../../utils/pplan-fill-check.util';

export type PplanPanelId =
  | 'ports'
  | 'security'
  | 'condition'
  | 'bunkers'
  | 'ukc'
  | 'publications'
  | 'weather'
  | 'contingency'
  | 'environmental'
  | 'nautical'
  | 'berth'
  | 'tides'
  | 'routeStorage'
  | 'waypoints'
  | PplanPassageSectionId;

type PplanDropKind = 'condition' | 'tideDep' | 'tideArr';
type PplanTideSide = 'dep' | 'arr';

const TIDE_FILE_RE = /\.pdf$/i;

@Component({
  selector: 'app-pplan',
  imports: [
    RouterLink,
    FormsModule,
    DecimalStepDirective,
    TimeStepDirective,
    PplanSettingsModalComponent,
    PplanSignatureModalComponent,
    PplanSquatModalComponent,
    PplanPassageSectionComponent,
    PplanWaypointListComponent,
    PplanPresetModalComponent,
    PplanBunkerReserveComponent,
    PplanArchiveModalsComponent,
    PplanPortLibraryComponent,
    PplanLibraryPickModalComponent,
    PplanFillOrderComponent,
    PplanBerthPrecautionsComponent,
    PplanEnvironmentalComponent,
  ],
  templateUrl: './pplan.component.html',
  styleUrl: './pplan.component.css',
})
export class PplanComponent {
  constructor() {
    void this.pilotLibrary.ensureLoaded();
    this.pplanStore.alignTideTablesToPorts();
    this.pplanStore.markMissingTideTables();
    this.adoptLegacyOutputFolder();
    this.pplanStore.adoptLowSulphurDefaultIfBunkerEmpty();
    effect(() => {
      this.plansRoot();
      untracked(() => {
        void this.refreshPlanFolders();
      });
    });
    effect(() => {
      const next = this.requiredBridgeClearance();
      if (this.passage().minBridgeVerticalClearanceM === next) return;
      this.pplanStore.updateMinBridgeClearance(next);
    });
    effect(() => {
      this.loading();
      this.rollEstimate();
      untracked(() => this.pplanStore.syncEstimatedRollPeriod());
    });
    effect(() => {
      this.loading().heavyFuelT;
      this.bunkerReserve().activeFuel;
      this.bunkerReserve().robHs;
      this.bunkerReserve().robLs;
      untracked(() => this.pplanStore.syncBunkerRobFromCondition());
    });
    effect(() => {
      const catalog = this.pilotLibrary.routeCatalog();
      const points = this.routeMatchPoints();
      const reporting = this.passage().reporting;
      const bridges = this.passage().bridges;
      const route = this.importedRoute();
      if (!catalog || points.length < 2) return;
      const key = `${route?.importedAt ?? ''}|${points.map((p) => p.index).join(',')}`;
      if (this.routeAutoKey === key) return;
      untracked(() => {
        this.routeAutoKey = key;
        if (!reporting.length) this.applyRouteSection('reporting', true);
        if (!bridges.length) this.applyRouteSection('bridges', true);
      });
    });
    effect(() => {
      if (!this.pilotReady()) return;
      const charts = this.publications().pilotRouteingCharts;
      if (pplanPilotChartNeedsFill(charts)) {
        untracked(() => this.pplanStore.updatePublications({ pilotRouteingCharts: 'N/A' }));
      }
      const voyage = pplanPublicationsForVoyage({
        dep: this.matchedDepPort(),
        arr: this.matchedArrPort(),
        ports: this.pilotPorts(),
        route: this.routeMatchPoints(),
      });
      if (!voyage) return;
      const patch = pplanPublicationsFillPatch(this.publications(), voyage);
      if (!Object.keys(patch).length) return;
      untracked(() => this.pplanStore.updatePublications(patch));
    });
    effect(() => {
      const key = this.draft().contingencyManual ? 'manual' : 'auto';
      if (this.contingencyAutoKey === key) return;
      untracked(() => {
        this.contingencyAutoKey = key;
        this.pplanStore.syncContingencyFromPlan();
      });
    });
  }

  private readonly storage = inject(StorageService);
  private readonly state = inject(AppStateStore);
  private readonly pplanStore = inject(PplanStore);
  private readonly toast = inject(ToastService);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly ukcExcel = inject(PplanUkcExcelService);
  private readonly voyageDocx = inject(PplanVoyageDocxService);
  private readonly pilotLibrary = inject(PplanPilotLibraryService);
  private readonly planFolder = inject(PplanPlanFolderService);

  protected readonly settingsOpen = signal(false);
  protected readonly signaturesOpen = signal(false);
  protected readonly squatOpen = signal(false);
  protected readonly archiveSaveOpen = signal(false);
  protected readonly archiveLoadOpen = signal(false);
  protected readonly generateBusy = signal(false);
  protected readonly fillCheckOpen = signal(false);
  protected readonly planFolders = signal<string[]>([]);
  protected readonly presetSection = signal<PplanPassageSectionId | null>(null);
  protected readonly libraryPickSection = signal<PplanPassageSectionId | null>(null);
  /** Accordion: one focused panel at a time (click open panel again to collapse). */
  protected readonly openPanel = signal<PplanPanelId | null>('condition');
  protected readonly dropOver = signal<PplanDropKind | null>(null);
  private readonly conditionFile = viewChild<ElementRef<HTMLInputElement>>('conditionFile');
  private readonly tideDepFile = viewChild<ElementRef<HTMLInputElement>>('tideDepFile');
  private readonly tideArrFile = viewChild<ElementRef<HTMLInputElement>>('tideArrFile');
  private routeAutoKey = '';
  private contingencyAutoKey = '';

  protected readonly legs = PPLAN_UKC_LEGS;
  protected readonly legLabels = PPLAN_UKC_LEG_LABELS;
  protected readonly speedOrderIds = SHIP_SPEED_ORDER_IDS;
  protected readonly speedLabels = SHIP_SPEED_ORDER_LABELS;
  protected readonly catzocCodes = PPLAN_CATZOC_CODES;
  protected readonly catzocLabels = PPLAN_CATZOC_LABELS;
  protected readonly passageSections = PPLAN_PASSAGE_SECTION_META;
  protected readonly passageCaps = PPLAN_PASSAGE_CAPS;
  protected readonly marsecLevels = PPLAN_MARSEC_LEVELS;
  protected readonly marsecLabel = pplanMarsecOptionLabel;
  protected readonly pilotReady = this.pilotLibrary.ready;
  protected readonly pilotError = this.pilotLibrary.error;
  protected readonly pilotPorts = this.pilotLibrary.ports;

  protected readonly ship = this.storage.ship;
  protected readonly shipSpeeds = this.storage.shipSpeeds;
  protected readonly pplan = this.storage.pplanLibrary;
  protected readonly eta = this.storage.etaLibrary;
  protected readonly ports = this.storage.ports;

  protected readonly draft = computed(() => this.pplan().draft);
  protected readonly ukc = computed(() => this.pplan().draft.ukc);
  protected readonly loading = computed(() => this.pplan().draft.loading);
  protected readonly rollEstimate = computed(() =>
    estimatePplanRollPeriod({
      gmM: this.loading().gmCorrectedM,
      breadthM: this.pplan().vessel.breadthM,
      lbpM: this.pplan().vessel.lbpM,
      loaM: this.pplan().vessel.loaM,
      draftMidM: this.loading().draftMidM,
      draftFwdM: this.ukc().draftFwdM,
      draftAftM: this.ukc().draftAftM,
    }),
  );
  protected readonly rollPeriodText = computed(() => {
    const period = this.rollEstimate().periodS;
    return period == null ? '' : formatPplanRollPeriodS(period);
  });
  protected readonly rollAmplitudeText = computed(() => {
    const period = this.loading().rollingPeriodS.trim() || this.rollPeriodText();
    const estimate = estimatePplanRollAmplitude(period);
    return estimate.amplitudeDeg == null ? '' : formatPplanRollAmplitudeDeg(estimate.amplitudeDeg);
  });
  protected readonly bunkerReserve = computed(() => this.pplan().draft.bunkerReserve);
  protected readonly waypointList = computed(() => this.pplan().draft.waypointList);
  protected readonly passage = computed(() => this.pplan().draft.passage);
  protected readonly requiredBridgeClearance = computed(() =>
    pplanShipAirDraftFromData(this.state.data()),
  );
  protected readonly catalogs = computed(() => this.pplan().catalogs);
  protected readonly publications = computed(() => this.pplan().vessel.publications);
  protected readonly pilotChartsNa = PPLAN_PILOT_CHARTS_NA;
  protected readonly pilotChartChoices = computed(() =>
    pplanPilotChartChoices(
      this.pplan().pilotRouteingChartOptions,
      this.publications().pilotRouteingCharts,
    ),
  );
  protected readonly tide = computed(() => this.pplan().draft.tide);
  protected readonly tideGrid = computed(() =>
    buildPplanTideDisplayGrid(
      selectPplanTideDaysForWord(
        this.tide().days,
        etaPlanArrivalLocal(this.eta().draft)?.dateIso ||
          this.eta().draft.arrivalDate ||
          this.ship().dateOfArrival ||
          '',
      ),
    ),
  );

  protected readonly tideSummary = computed(() => {
    const t = this.tide();
    if (!pplanTideTableHasData(t)) return 'No tide table';
    const days = t.days.length;
    const station = t.station.replace(/^\d+\s+/, '') || 'Tide';
    return days ? `${station} · ${days} d` : station;
  });

  protected tideDrop(side: PplanTideSide): {
    loaded: boolean;
    heights: boolean;
    detail: string;
  } {
    const draft = this.draft();
    const table = side === 'dep' ? draft.tideDep : draft.tide;
    const height = side === 'dep' ? draft.ukc.legs.dep.tideHeightM : draft.ukc.legs.arr.tideHeightM;
    const heights = table.hourly.length > 0;
    const loaded = heights || table.days.some((day) => day.events.length > 0) || !!table.station.trim();
    if (!loaded) {
      return {
        loaded: false,
        heights: false,
        detail: 'No table · UKC 0',
      };
    }
    const station = table.station.replace(/^\d+\s+/, '') || 'Table loaded';
    return {
      loaded: true,
      heights,
      detail: height ? `${station} · ${height} m` : station,
    };
  }

  protected readonly publicationsSummary = computed(() => {
    const p = this.publications();
    const filled = [
      p.admiraltySailingDirections,
      p.admiraltyListOfLights,
      p.admiraltyListOfRadioSignals,
      p.navtexAreas,
      p.admiraltyTideTables,
      p.pilotRouteingCharts,
      p.others,
      p.navareaNote,
      p.weatherRouteing,
    ].filter((v) => String(v || '').trim()).length;
    return filled ? `${filled} filled` : 'Empty';
  });

  protected readonly weatherFill = computed(() =>
    buildPplanWeatherFillFromData(this.state.data(), this.pilotPorts()),
  );

  protected readonly weatherSummary = computed(() => this.weatherFill()?.summary || 'Needs the route');

  protected readonly waypointAutoFill = computed(() => {
    const visible = computePplanVisibleWaypoints(this.waypointList().rows);
    const fills = buildPplanWaypointAutoFills(
      visible.map((row) => ({
        index: row.displayNo,
        name: row.name,
        lat: row.lat,
        lon: row.lon,
        course: row.course,
        distanceNm: row.distanceNm,
        ukc: row.ukc,
        fixingMethod: row.fixingMethod,
        fixIntervalMin: row.fixIntervalMin,
      })),
      this.state.data(),
      this.pilotPorts(),
    );
    const byId: Record<string, { ukc: string; fixingMethod: string; fixIntervalMin: string }> = {};
    visible.forEach((row, i) => {
      const fill = fills[i];
      if (!fill) return;
      byId[row.id] = {
        ukc: fill.ukc,
        fixingMethod: fill.fixingMethod,
        fixIntervalMin: fill.fixIntervalMin,
      };
    });
    return byId;
  });

  protected readonly waypointSummary = computed(() => {
    const t = pplanWaypointListTotals(this.waypointList().rows);
    if (!t.totalCount) {
      const csv = this.csvPoints().length;
      return csv ? `${csv} in ETA` : 'Empty';
    }
    return `${t.visibleCount} / ${t.totalCount} · ${t.totalNm} NM`;
  });

  protected readonly importedRoute = computed(() => this.eta().importedRoute);
  protected readonly ecdisRouteStorageName = computed(() =>
    pplanEcdisRouteStorageName({
      importedRoute: this.importedRoute(),
      draft: this.eta().draft,
    }),
  );
  protected readonly csvPoints = computed(() => this.importedRoute()?.points ?? []);
  protected readonly routeMatchPoints = computed(() => {
    const visible = this.waypointList().rows.filter((row) => !row.hidden);
    const fromList = pplanRouteMatchPoints(
      visible.map((row) => ({
        index: row.sourceIndex,
        lat: row.lat,
        lon: row.lon,
      })),
    );
    if (fromList.length >= 2) return fromList;
    return pplanRouteMatchPoints(this.csvPoints());
  });
  protected readonly reportingWaypointChoices = computed(() => {
    const named = new Map(
      this.waypointList().rows.map((row) => [row.sourceIndex, row] as const),
    );
    return buildPplanReportingWaypointChoices(
      this.csvPoints().map((point) => {
        const edited = named.get(point.index);
        return {
          index: point.index,
          name: (edited?.name || point.name || '').trim(),
          lat: edited?.lat ?? point.lat,
          lon: edited?.lon ?? point.lon,
        };
      }),
    );
  });

  protected readonly portNames = computed(() =>
    this.ports()
      .map((p) => (p.name || '').trim())
      .filter(Boolean),
  );

  protected readonly staticDraft = computed(() =>
    pplanStaticDraftFromFa(this.ukc().draftFwdM, this.ukc().draftAftM),
  );

  protected readonly conditionSummary = computed(() => {
    const u = this.ukc();
    const L = this.loading();
    const parts: string[] = [];
    if (u.draftFwdM || u.draftAftM) {
      parts.push(`Draft ${u.draftFwdM || '—'} / ${u.draftAftM || '—'} m`);
    }
    if (u.displacementT) parts.push(`Disp ${u.displacementT} t`);
    if (L.bunkersMt) parts.push(`Bunkers ${L.bunkersMt} mt`);
    return parts.length ? parts.join(' · ') : 'Empty';
  });

  protected readonly bunkerSummary = computed(() => {
    const b = this.bunkerReserve();
    const hs = b.requiredHs || b.reserveHs || b.robHs;
    const ls = b.requiredLs || b.reserveLs || b.robLs;
    if (!hs && !ls) return 'Empty';
    const bits: string[] = [];
    if (b.robHs) bits.push(`HS ROB ${b.robHs}`);
    if (b.robLs) bits.push(`LS ROB ${b.robLs}`);
    if (b.requiredHs) bits.push(`HS req ${b.requiredHs}`);
    if (b.requiredLs) bits.push(`LS req ${b.requiredLs}`);
    return bits.join(' · ') || 'Filled';
  });

  protected readonly ukcSummary = computed(() => {
    const filled = this.legs.filter((leg) => {
      const L = this.ukc().legs[leg];
      return !!(L.chartDepthM || L.csvPointIndex || L.tideHeightM);
    }).length;
    return filled ? `${filled}/3` : 'Empty';
  });

  protected readonly headerPorts = computed(() => {
    const s = this.ship();
    const draft = this.eta().draft;
    return {
      depPort: s.portOfCall || '—',
      arrPort: s.nextPortOfCall || '—',
      depDate: draft.departureDate || s.dateOfDeparture || '—',
      arrDate: etaPlanArrivalLocal(draft)?.dateDmy || draft.arrivalDate || s.dateOfArrival || '—',
      etaFrom: draft.fromPort || '',
      etaTo: draft.toPort || '',
    } as const;
  });

  protected readonly matchedDepPort = computed(() =>
    matchPilotPort(
      this.pilotPorts(),
      this.headerPorts().depPort === '—' ? '' : this.headerPorts().depPort,
      this.draft().libraryDepPortId,
    ),
  );

  protected readonly matchedArrPort = computed(() =>
    matchPilotPort(
      this.pilotPorts(),
      this.headerPorts().arrPort === '—' ? '' : this.headerPorts().arrPort,
      this.draft().libraryArrPortId,
    ),
  );

  protected readonly portLibrarySummary = computed(() => {
    const dep = this.matchedDepPort()?.name;
    const arr = this.matchedArrPort()?.name;
    if (!dep && !arr) return this.pilotReady() ? 'No match' : 'Library';
    return `${dep || '—'} → ${arr || '—'}`;
  });

  protected readonly securitySummary = computed(() => {
    const level = this.draft().marsecLevel || '1';
    return `MARSEC ${level}`;
  });

  protected readonly libraryPickMeta = computed(() => {
    const id = this.libraryPickSection();
    return id ? pplanPassageMetaById(id) : null;
  });

  protected readonly libraryPickChoices = computed(() => {
    const id = this.libraryPickSection();
    if (!id) return [];
    return pilotPicksForSection(id, this.matchedDepPort(), this.matchedArrPort());
  });

  protected readonly libraryPickAtCap = computed(() => {
    const id = this.libraryPickSection();
    if (!id) return true;
    return this.passage()[id].length >= this.passageCaps[id];
  });

  protected readonly fillCheck = computed(() =>
    buildPplanFillCheck({
      ship: this.ship(),
      eta: this.eta().draft,
      route: this.importedRoute(),
      draft: this.draft(),
      vessel: this.pplan().vessel,
      speeds: this.shipSpeeds(),
      matchedDep: this.matchedDepPort(),
      matchedArr: this.matchedArrPort(),
      crew: pplanApprovalCrewList(this.state.data()),
    }),
  );

  protected onFillStep(step: PplanFillStep): void {
    if (step.action === 'settings') {
      this.settingsOpen.set(true);
      return;
    }
    if (step.action === 'crew') {
      this.signaturesOpen.set(true);
      return;
    }
    if (step.action === 'condition') {
      this.openPanel.set('condition');
      return;
    }
    if (step.action === 'ports') {
      this.openPanel.set('ports');
      return;
    }
    if (step.action === 'publications') {
      this.openPanel.set('publications');
      return;
    }
    if (step.action === 'bunkers') {
      this.openPanel.set('bunkers');
      return;
    }
    if (step.action === 'ukc') {
      this.openPanel.set('ukc');
      return;
    }
    if (step.action === 'passage') {
      this.openPanel.set('reporting');
      return;
    }
    if (step.action === 'waypoints') {
      this.openPanel.set('waypoints');
      return;
    }
    if (step.action === 'environmental') {
      this.openPanel.set('environmental');
    }
  }

  protected readonly portEtaMismatch = computed(() => {
    const h = this.headerPorts();
    const from = h.etaFrom.trim().toLowerCase();
    const to = h.etaTo.trim().toLowerCase();
    const dep = (this.ship().portOfCall || '').trim().toLowerCase();
    const arr = (this.ship().nextPortOfCall || '').trim().toLowerCase();
    if (!from && !to) return false;
    return (!!from && from !== dep) || (!!to && to !== arr);
  });

  protected passageSummary(section: PplanPassageSectionId): string {
    const n = this.passage()[section].length;
    const cap = this.passageCaps[section];
    return n ? `${n}/${cap}` : 'Empty';
  }

  protected libraryCount(section: PplanPassageSectionId): number {
    return pilotPicksForSection(section, this.matchedDepPort(), this.matchedArrPort()).length;
  }

  protected readonly presetMeta = computed(() => {
    const id = this.presetSection();
    return id ? pplanPassageMetaById(id) : null;
  });

  protected readonly presetCatalog = computed(() => {
    const id = this.presetSection();
    return id ? this.passageCatalog(id) : [];
  });

  protected readonly presetAtCap = computed(() => {
    const id = this.presetSection();
    if (!id) return true;
    return this.passage()[id].length >= this.passageCaps[id];
  });

  protected readonly presetDefaultPort = computed(() => {
    const p = this.headerPorts().depPort;
    return p && p !== '—' ? p : '';
  });

  protected passageRows(section: PplanPassageSectionId): PplanPassageRowView[] {
    return this.passage()[section] as unknown as PplanPassageRowView[];
  }

  protected passageCatalog(section: PplanPassageSectionId): PplanPassageCatalogView[] {
    return this.catalogs()[section] as unknown as PplanPassageCatalogView[];
  }

  protected isOpen(id: PplanPanelId): boolean {
    return this.openPanel() === id;
  }

  protected togglePanel(id: PplanPanelId): void {
    this.openPanel.update((cur) => (cur === id ? null : id));
  }

  protected openSettings(): void {
    this.settingsOpen.set(true);
  }

  protected openPresets(section: PplanPassageSectionId, ev: Event): void {
    ev.stopPropagation();
    this.presetSection.set(section);
  }

  protected openLibraryPicks(section: PplanPassageSectionId, ev: Event): void {
    ev.stopPropagation();
    void this.pilotLibrary.ensureLoaded();
    this.libraryPickSection.set(section);
    this.openPanel.set(section);
  }

  protected fillFromRoute(section: PplanPassageSectionId, ev: Event): void {
    ev.stopPropagation();
    this.openPanel.set(section);
    void this.pilotLibrary.ensureLoaded().then(() => this.applyRouteSection(section, false));
  }

  private applyRouteSection(section: PplanPassageSectionId, silent: boolean): void {
    if (section !== 'reporting' && section !== 'bridges') return;
    const catalog = this.pilotLibrary.routeCatalog();
    const points = this.routeMatchPoints();
    if (!catalog) {
      if (!silent) this.toast.showError('Route features are not loaded');
      return;
    }
    if (points.length < 2) {
      if (!silent) this.toast.showError('Import a Route CSV first');
      return;
    }

    let added = 0;
    if (section === 'reporting') {
      const existing = this.passage().reporting;
      const hits = matchPplanRouteReporting(catalog, points);
      for (const hit of hits) {
        if (existing.some((row) => row.stationName === hit.stationName)) continue;
        if (
          !this.pplanStore.addPassageFields('reporting', {
            stationName: hit.stationName,
            vhfChannel: '',
            position: hit.position,
            remarks: hit.remarks,
          })
        ) {
          break;
        }
        added += 1;
      }
      if (!silent) {
        if (added) this.toast.show(`Reporting from route: ${added}`, 'success');
        else this.toast.showError(hits.length ? 'Reporting already filled' : 'No reporting area on this route');
      }
      return;
    }

    const existing = this.passage().bridges;
    const hits = matchPplanRouteBridges(catalog, points);
    for (const hit of hits) {
      if (existing.some((row) => row.name === hit.name)) continue;
      if (
        !this.pplanStore.addPassageFields('bridges', {
          name: hit.name,
          position: hit.position,
          verticalClearance: hit.verticalClearance,
          horizontalClearance: hit.horizontalClearance,
        })
      ) {
        break;
      }
      added += 1;
    }
    if (!silent) {
      if (added) this.toast.show(`Bridges from route: ${added}`, 'success');
      else this.toast.showError(hits.length ? 'Bridges already filled' : 'No bridges on this route');
    }
  }

  protected onMarsecLevel(value: string): void {
    const level = (value === '2' || value === '3' ? value : '1') as PplanMarsecLevel;
    this.pplanStore.updateDraft({ marsecLevel: level });
  }

  protected onLibraryDepPort(id: string): void {
    this.pplanStore.updateDraft({ libraryDepPortId: id });
  }

  protected onLibraryArrPort(id: string): void {
    this.pplanStore.updateDraft({ libraryArrPortId: id });
  }

  protected onBerthValue(key: PplanBerthValueKey, value: string): void {
    this.pplanStore.updateBerthValue(key, value);
  }

  protected onBerthExtra(index: number, key: 'label' | 'value', value: string): void {
    this.pplanStore.updateBerthExtra(index, key, value);
  }

  protected onBerthSaveOption(listId: PplanBerthListId, value: string): void {
    this.pplanStore.saveBerthOption(listId, value);
  }

  protected onBerthRemoveOption(listId: PplanBerthListId, value: string): void {
    this.pplanStore.removeBerthOption(listId, value);
  }

  protected readonly ntmEdition = computed(() => pplanIsoWeekEdition());

  protected fillPublicationsFromPorts(): void {
    const voyage = pplanPublicationsForVoyage({
      dep: this.matchedDepPort(),
      arr: this.matchedArrPort(),
      ports: this.pilotPorts(),
      route: this.routeMatchPoints(),
    });
    if (!voyage) {
      this.toast.showError('Match departure and arrival ports first');
      return;
    }
    const currentCharts = this.publications().pilotRouteingCharts;
    this.pplanStore.updatePublications({
      ...voyage,
      pilotRouteingCharts: pplanPilotChartNeedsFill(currentCharts)
        ? pplanPilotChartValue(currentCharts)
        : currentCharts,
    });
    this.toast.show(`Publications: ${voyage.admiraltySailingDirections}`, 'success');
  }

  protected onLibraryPick(choice: PplanPilotPickChoice): void {
    const section = this.libraryPickSection();
    if (!section) return;
    if (!this.pplanStore.addPassageFields(section, choice.fields)) {
      this.toast.showError(`Section full (max ${PPLAN_PASSAGE_CAPS[section]})`);
      return;
    }
    this.openPanel.set(section);
    this.toast.show('Added from port library', 'success');
  }

  protected patchUkcShared(
    field: 'draftFwdM' | 'draftAftM' | 'displacementT' | 'densityDep' | 'densitySea' | 'densityArr',
    value: string | number | null,
  ): void {
    this.pplanStore.updateUkc({ [field]: this.fieldText(value) });
  }

  protected onDraftEnd(field: 'draftFwdM' | 'draftAftM', value: string | number | null): void {
    this.pplanStore.updateDraftEnds({ [field]: this.fieldText(value) });
  }

  protected fieldText(value: string | number | null | undefined): string {
    if (value == null) return '';
    return String(value);
  }

  protected patchLeg(leg: PplanUkcLeg, partial: Partial<PplanUkcLegInputs>): void {
    this.pplanStore.updateUkcLeg(leg, partial);
  }

  protected onSpeedOrder(leg: PplanUkcLeg, orderId: string): void {
    const id = orderId as ShipSpeedOrderId | '';
    const row = this.shipSpeeds().find((r) => r.id === id);
    this.patchLeg(leg, {
      speedOrderId: id,
      maxTransitSpeedKn: row?.speedKn?.trim() || '',
    });
  }

  protected resolvedSpeedKn(leg: PplanUkcLeg): string {
    const inputs = this.ukc().legs[leg];
    if (inputs.maxTransitSpeedKn.trim()) return inputs.maxTransitSpeedKn.trim();
    const row = this.shipSpeeds().find((r) => r.id === inputs.speedOrderId);
    return row?.speedKn?.trim() || '';
  }

  protected onCatzoc(leg: PplanUkcLeg, code: string): void {
    const catzoc = code as PplanCatzocCode;
    const depth = parsePplanChartDepthM(this.ukc().legs[leg].chartDepthM);
    const auto = pplanCatzocAllowanceM(catzoc, depth);
    this.patchLeg(leg, {
      catzoc,
      catzocAllowanceM: formatPplanCatzocAllowance(auto),
    });
  }

  protected onChartDepth(leg: PplanUkcLeg, value: string): void {
    const catzoc = this.ukc().legs[leg].catzoc;
    const depth = parsePplanChartDepthM(value);
    const auto = pplanCatzocAllowanceM(catzoc, depth);
    this.patchLeg(leg, {
      chartDepthM: value,
      ...(auto != null ? { catzocAllowanceM: formatPplanCatzocAllowance(auto) } : {}),
    });
  }

  protected onCsvPoint(leg: PplanUkcLeg, indexStr: string): void {
    this.patchLeg(leg, { csvPointIndex: indexStr });
  }

  protected csvCoordsLabel(leg: PplanUkcLeg): { lat: string; lon: string; name: string } {
    const idx = Math.trunc(Number(this.ukc().legs[leg].csvPointIndex));
    if (!Number.isFinite(idx) || idx < 1) return { lat: '', lon: '', name: '' };
    const pt = this.csvPoints().find((p) => p.index === idx);
    if (!pt || pt.lat == null || pt.lon == null) {
      return { lat: '', lon: '', name: pt?.name ?? '' };
    }
    const formatted = formatPplanUkcLatLon({ lat: pt.lat, lon: pt.lon });
    return { ...formatted, name: pt.name || `WP ${idx}` };
  }

  protected ensureCsvOrToast(): boolean {
    if (this.csvPoints().length) return true;
    this.toast.showError('Import Route CSV in ETA first — needed for UKC positions');
    return false;
  }

  /**
   * UKC only: sets Dep/Sea/Arr min-chart-depth CSV indices.
   * §1.25 Waypoint List is filled on Generate Voyage Plan from the full Route CSV.
   */
  protected applyCsvPresets(): void {
    if (!this.ensureCsvOrToast()) return;
    const v = this.pplan().vessel;
    const points = this.csvPoints();
    const mid = points.length ? points[Math.floor((points.length - 1) / 2)]?.index : '';
    const first = points[0]?.index;
    const last = points[points.length - 1]?.index;
    const dep = v.ukcCsvPresetDepIndex || (first != null ? String(first) : '');
    const sea = v.ukcCsvPresetSeaIndex || (mid != null ? String(mid) : '');
    const arr = v.ukcCsvPresetArrIndex || (last != null ? String(last) : '');
    if (dep) this.patchLeg('dep', { csvPointIndex: dep });
    if (sea) this.patchLeg('sea', { csvPointIndex: sea });
    if (arr) this.patchLeg('arr', { csvPointIndex: arr });
    this.toast.show('Dep / Sea / Arr waypoints set', 'success');
  }

  protected patchLoading(field: keyof PplanLoadingCondition, value: string | number | null): void {
    this.pplanStore.updateLoading({ [field]: this.fieldText(value) });
  }

  protected onVoyageNumberChange(value: string): void {
    this.storage.updateShip({ voyageNumber: value });
  }

  protected readonly ecpDocuments = PPLAN_ECP_DOCUMENTS;

  protected contingencySummary(): string {
    if (this.draft().contingencyManual) return 'manual';
    return 'ECP Rev. 11';
  }

  protected patchContingencyLine(index: number, value: string): void {
    this.pplanStore.updateContingencyLine(index, value);
  }

  protected fillContingencyFromPlan(): void {
    this.contingencyAutoKey = '';
    this.pplanStore.fillContingencyFromPlan();
  }

  protected environmentalSummary(): string {
    return pplanEnvironmentalSummary(this.draft().environmental);
  }

  protected onEnvironmentalAddRow(): void {
    this.pplanStore.addEnvironmentalRow();
  }

  protected onEnvironmentalRemoveRow(index: number): void {
    this.pplanStore.removeEnvironmentalRow(index);
  }

  protected onEnvironmentalSelectZone(index: number, zoneId: string): void {
    this.pplanStore.selectEnvironmentalZone(index, zoneId);
  }

  protected onEnvironmentalPatchRow(index: number, patch: Partial<PplanEnvironmentalRow>): void {
    this.pplanStore.updateEnvironmentalRow(index, patch);
  }

  protected onEnvironmentalFlag(key: 'chEngAdvised' | 'routeConsidersProtection', value: boolean): void {
    this.pplanStore.updateEnvironmentalFlag(key, value);
  }

  protected onEnvironmentalMeasure(index: number, value: string): void {
    this.pplanStore.updateEnvironmentalMeasure(index, value);
  }

  protected onEnvironmentalFillMeasures(): void {
    this.pplanStore.fillEnvironmentalMeasures();
  }

  protected onEnvironmentalSaveZone(input: {
    name: string;
    annexI: boolean;
    annexV: boolean;
    annexVI: boolean;
  }): void {
    this.pplanStore.saveEnvironmentalZone(input);
  }

  protected onEnvironmentalRemoveZone(id: string): void {
    this.pplanStore.removeEnvironmentalZone(id);
  }

  protected patchPublication(key: keyof PplanPublicationsSettings, value: string): void {
    this.pplanStore.updatePublications({ [key]: value } as Partial<PplanPublicationsSettings>);
  }

  protected onPilotChartBlur(): void {
    const current = this.publications().pilotRouteingCharts;
    if (!current.trim()) this.patchPublication('pilotRouteingCharts', PPLAN_PILOT_CHARTS_NA);
  }

  protected canSavePilotChart(): boolean {
    const value = this.publications().pilotRouteingCharts.trim();
    if (!value || value.toLowerCase() === PPLAN_PILOT_CHARTS_NA.toLowerCase()) return false;
    return !this.pplan().pilotRouteingChartOptions.some(
      (item) => item.toLowerCase() === value.toLowerCase(),
    );
  }

  protected canRemovePilotChart(): boolean {
    const value = this.publications().pilotRouteingCharts.trim();
    if (!value || value.toLowerCase() === PPLAN_PILOT_CHARTS_NA.toLowerCase()) return false;
    return this.pplan().pilotRouteingChartOptions.some(
      (item) => item.toLowerCase() === value.toLowerCase(),
    );
  }

  protected savePilotChart(): void {
    this.pplanStore.savePilotChartOption(this.publications().pilotRouteingCharts);
  }

  protected removePilotChart(): void {
    this.pplanStore.removePilotChartOption(this.publications().pilotRouteingCharts);
  }

  protected onDropOver(event: DragEvent, kind: PplanDropKind): void {
    event.preventDefault();
    event.stopPropagation();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    this.dropOver.set(kind);
  }

  protected onDropLeave(event: DragEvent, kind: PplanDropKind): void {
    const related = event.relatedTarget as Node | null;
    if (related && (event.currentTarget as Node).contains(related)) return;
    if (this.dropOver() === kind) this.dropOver.set(null);
  }

  protected readonly plansRoot = computed(() => (this.pplan().plansRootPath || '').trim());
  protected readonly pathCrumbs = computed(() => pplanFolderCrumbs(this.plansRoot()));

  private adoptLegacyOutputFolder(): void {
    if (this.plansRoot()) return;
    const legacy = this.draft().outputFolderPath.trim();
    if (!legacy || this.draft().planFolderName.trim()) return;
    this.pplanStore.updatePlansRoot(legacy);
  }

  private planFolderRefresh = 0;

  protected async onSaveClosed(): Promise<void> {
    this.archiveSaveOpen.set(false);
    await this.refreshPlanFolders();
  }

  protected async refreshPlanFolders(): Promise<void> {
    const ticket = ++this.planFolderRefresh;
    const names = await this.planFolder.listPlanFolders();
    if (ticket !== this.planFolderRefresh) return;
    this.planFolders.set(names);
  }

  protected async pickPlansRoot(): Promise<void> {
    const api = window.electronAPI;
    if (!api?.pickDirectory) {
      this.toast.showError('Folder picker works in the desktop app');
      return;
    }
    const picked = await api.pickDirectory(this.plansRoot() || undefined);
    if (!picked) return;
    this.pplanStore.updatePlansRoot(picked);
    await this.refreshPlanFolders();
    this.toast.show('P.PLAN folder saved', 'success');
  }

  protected async openPlansRoot(path: string): Promise<void> {
    const api = window.electronAPI;
    if (!api?.openDirectory) {
      this.toast.showError('Open folder works in the desktop app');
      return;
    }
    const res = await api.openDirectory(path);
    if (!res.ok) this.toast.showError(res.error || 'Could not open folder');
  }

  protected async onPlanFolder(folderName: string): Promise<void> {
    const name = folderName.trim();
    if (!name) return;
    const folder = await this.planFolder.selectPlanFolder(name);
    if (!folder) {
      this.toast.showError('Could not open the plan folder');
      return;
    }
    await this.refreshPlanFolders();
  }

  protected pickConditionFile(): void {
    this.conditionFile()?.nativeElement.click();
  }

  protected pickTideFile(side: PplanTideSide): void {
    const input = side === 'dep' ? this.tideDepFile() : this.tideArrFile();
    input?.nativeElement.click();
  }

  protected async onConditionDrop(event: DragEvent): Promise<void> {
    event.preventDefault();
    event.stopPropagation();
    this.dropOver.set(null);
    const file = event.dataTransfer?.files?.[0];
    if (!file) return;
    await this.importConditionFile(file);
  }

  protected async onTideDrop(event: DragEvent, side: PplanTideSide): Promise<void> {
    event.preventDefault();
    event.stopPropagation();
    this.dropOver.set(null);
    const files = [...(event.dataTransfer?.files ?? [])];
    if (!files.length) return;
    await this.importTideFiles(files, side);
  }

  protected async onConditionFileInput(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    input.value = '';
    if (!file) return;
    await this.importConditionFile(file);
  }

  protected async onTideFileInput(event: Event, side: PplanTideSide): Promise<void> {
    const input = event.target as HTMLInputElement;
    const files = [...(input.files ?? [])];
    input.value = '';
    if (!files.length) return;
    await this.importTideFiles(files, side);
  }

  private isPdfFile(file: File): boolean {
    return /\.pdf$/i.test(file.name) || file.type === 'application/pdf';
  }

  /**
   * Ask before replacing an existing draught.
   * `null` = user closed the import; `true` = keep current draught; `false` = take document draught.
   */
  private async confirmConditionDraftReplace(
    summary: Awaited<ReturnType<typeof parseMacs3ConditionSummaryPdf>>,
  ): Promise<boolean | null> {
    const ukc = this.ukc();
    const mid = this.loading().draftMidM.trim();
    const currentFwd = ukc.draftFwdM.trim();
    const currentAft = ukc.draftAftM.trim();
    const docFwd = summary.draftForeM.trim();
    const docAft = summary.draftAftM.trim();
    if (!currentFwd && !currentAft && !mid) return false;
    if (!docFwd && !docAft) return false;
    const same =
      (!docFwd || docFwd === currentFwd) &&
      (!docAft || docAft === currentAft) &&
      (!summary.draftMidM.trim() || summary.draftMidM.trim() === mid);
    if (same) return false;

    const currentDisp = ukc.displacementT.trim() || '—';
    const docDisp = summary.displacementT.trim() || '—';
    const choice = await this.confirmDialog.confirm({
      title: 'Replace draught from Condition Summary?',
      message:
        `Current plan: FWD ${currentFwd || '—'} / AFT ${currentAft || '—'} m, displacement ${currentDisp} t. ` +
        `Document: FWD ${docFwd || '—'} / AFT ${docAft || '—'} m, displacement ${docDisp} t. ` +
        'Other condition figures from the document will be filled either way. Reports and bridges stay.',
      confirmLabel: 'Replace from document',
      cancelLabel: 'Keep current draught',
      dismissOnBackdrop: false,
    });
    return choice !== true;
  }

  protected async startNewPlan(): Promise<void> {
    const choice = await this.confirmDialog.confirm({
      title: 'Start a new voyage plan?',
      message:
        'Draught, displacement, bunkers, tide and the waypoint list will be cleared. Reports, bridges, pilotage and anchorages stay.',
      confirmLabel: 'New plan',
      cancelLabel: 'Cancel',
    });
    if (choice !== true) return;
    this.pplanStore.startNewVoyagePlan();
    this.pplanStore.markMissingTideTables();
    this.openPanel.set('condition');
    this.toast.show('New plan started — passage rows kept', 'success');
  }

  private async importConditionFile(file: File): Promise<void> {
    if (!this.isPdfFile(file)) {
      this.toast.showError('Drop a Condition Summary PDF');
      return;
    }
    let bytes: Uint8Array;
    try {
      bytes = new Uint8Array(await file.arrayBuffer());
    } catch {
      this.toast.showError('Could not read PDF');
      return;
    }
    try {
      const summary = await parseMacs3ConditionSummaryPdf(bytes);
      if (!macs3ConditionHasUsefulFields(summary)) {
        this.toast.showError(
          'No Condition Summary fields found — use a MACS3 / seacos Condition Summary PDF',
        );
        return;
      }
      const keepDrafts = await this.confirmConditionDraftReplace(summary);
      if (keepDrafts === null) return;
      this.pplanStore.applyMacs3ConditionSummary(summary, 'memory', { keepDrafts });
      this.pplanStore.updateDraft({ conditionSummarySourceName: file.name });
      await this.keepSourceCopy(file);
      this.openPanel.set('condition');
      const bits = [
        summary.draftForeM && `FWD ${summary.draftForeM}`,
        summary.draftAftM && `AFT ${summary.draftAftM}`,
        summary.displacementT && `Disp ${summary.displacementT}`,
        summary.bunkersMt && `Bunkers ${summary.bunkersMt}`,
        summary.densitySeawater && `Dens ${summary.densitySeawater}`,
      ].filter(Boolean);
      this.toast.show(
        `Imported ${file.name}: ${bits.join(' · ') || 'OK'}`,
        'success',
      );
    } catch (e) {
      this.toast.showError(
        e instanceof Error ? e.message : 'Condition Summary import failed',
      );
    }
  }

  private async importTideFiles(files: File[], side: PplanTideSide): Promise<void> {
    const imported: string[] = [];
    for (const file of files) {
      if (!this.isPdfFile(file) && !TIDE_FILE_RE.test(file.name)) {
        this.toast.showError('Drop an Admiralty TotalTide PDF');
        continue;
      }
      let bytes: Uint8Array;
      try {
        bytes = new Uint8Array(await file.arrayBuffer());
      } catch {
        this.toast.showError(`Could not read ${file.name}`);
        continue;
      }
      try {
        const parsed = await parseTotalTidePdf(bytes, file.name);
        if (!parsed) {
          this.toast.showError(`${file.name}: not a TotalTide HW/LW or hourly table`);
          continue;
        }
        const applied = this.pplanStore.applyTotalTide(parsed.table, parsed.kind, 'memory', side);
        if (applied.applied === 'none') {
          const port = side === 'dep' ? this.headerPorts().depPort : this.headerPorts().arrPort;
          const other = side === 'dep' ? 'arrival' : 'departure';
          this.toast.showError(
            applied.matchedOther
              ? `${file.name}: ${applied.station || 'station'} is the ${other} port. Drop it on the ${other} zone.`
              : `${file.name}: ${applied.station || 'station'} does not match ${port}`,
          );
          continue;
        }
        imported.push(
          parsed.kind === 'hwlw' ? `${file.name} (HW/LW)` : `${file.name} (hourly)`,
        );
        await this.keepSourceCopy(file);
      } catch (e) {
        this.toast.showError(
          e instanceof Error ? e.message : `Tide import failed: ${file.name}`,
        );
      }
    }
    this.pplanStore.markMissingTideTables();
    if (!imported.length) return;
    this.openPanel.set('tides');
    const tide = this.pplan().draft.tide;
    const bits = [
      tide.station,
      tide.days.length ? `${tide.days.length} days` : '',
      this.ukc().legs.arr.tideHeightM && `Arr ${this.ukc().legs.arr.tideHeightM} m`,
      this.ukc().legs.dep.tideHeightM && `Dep ${this.ukc().legs.dep.tideHeightM} m`,
    ].filter(Boolean);
    this.toast.show(`Imported ${imported.join(' + ')}: ${bits.join(' · ')}`, 'success');
  }

  protected onPatchTideEvent(
    date: string,
    index: number,
    field: 'time' | 'heightM',
    value: string,
  ): void {
    this.pplanStore.updateTideDayEvent(date, index, { [field]: value });
  }

  protected onAddPassageRow(section: PplanPassageSectionId): void {
    if (!this.pplanStore.addPassageRow(section)) {
      this.toast.showError(`Max ${PPLAN_PASSAGE_CAPS[section]} rows for this Word section`);
    }
  }

  protected onRemovePassageRow(section: PplanPassageSectionId, index: number): void {
    this.pplanStore.removePassageRow(section, index);
  }

  protected onPatchPassageRow(
    section: PplanPassageSectionId,
    ev: { index: number; key: string; value: string },
  ): void {
    this.pplanStore.updatePassageRow(section, ev.index, { [ev.key]: ev.value });
  }

  protected onApplyCatalog(section: PplanPassageSectionId, catalogId: string): void {
    if (!this.pplanStore.applyCatalogItemToPassage(section, catalogId)) {
      this.toast.showError(`Section full (max ${PPLAN_PASSAGE_CAPS[section]})`);
      return;
    }
    this.openPanel.set(section);
    this.toast.show('Added to plan', 'success');
  }

  protected onSaveRowToCatalog(section: PplanPassageSectionId, index: number): void {
    const saved = this.pplanStore.savePassageRowToCatalog(
      section,
      index,
      this.presetDefaultPort(),
    );
    if (!saved) {
      this.toast.showError('Could not save preset');
      return;
    }
    this.toast.show('Saved to presets', 'success');
  }

  protected onAddCatalog(
    section: PplanPassageSectionId,
    ev: { nearPort: string; fields: PplanPassageRowView },
  ): void {
    this.pplanStore.addCatalogItem(section, { ...ev.fields, nearPort: ev.nearPort });
    this.toast.show('Preset added', 'success');
  }

  protected onUpdateCatalog(
    section: PplanPassageSectionId,
    ev: { id: string; nearPort: string; fields: PplanPassageRowView },
  ): void {
    this.pplanStore.updateCatalogItem(section, ev.id, {
      ...ev.fields,
      nearPort: ev.nearPort,
    });
    this.toast.show('Preset updated', 'success');
  }

  protected onRemoveCatalog(section: PplanPassageSectionId, id: string): void {
    this.pplanStore.removeCatalogItem(section, id);
  }

  protected onPresetApply(catalogId: string): void {
    const section = this.presetSection();
    if (section) this.onApplyCatalog(section, catalogId);
  }

  protected onPresetAdd(ev: { nearPort: string; fields: PplanPassageRowView }): void {
    const section = this.presetSection();
    if (section) this.onAddCatalog(section, ev);
  }

  protected onPresetUpdate(ev: {
    id: string;
    nearPort: string;
    fields: PplanPassageRowView;
  }): void {
    const section = this.presetSection();
    if (section) this.onUpdateCatalog(section, ev);
  }

  protected onPresetRemove(id: string): void {
    const section = this.presetSection();
    if (section) this.onRemoveCatalog(section, id);
  }

  protected syncWaypointsFromEta(): void {
    const route = this.importedRoute();
    if (!route?.points?.length) {
      this.toast.showError('Import Route CSV in ETA first');
      return;
    }
    if (this.waypointList().rows.length) {
      const ok = window.confirm('Replace waypoint list with current ETA route?');
      if (!ok) return;
    }
    const n = this.pplanStore.syncWaypointListFromEtaCsv(route);
    this.openPanel.set('waypoints');
    this.toast.show(`Loaded ${n} waypoints`, 'success');
  }

  protected onToggleWaypointHidden(ev: { id: string; hidden: boolean }): void {
    this.pplanStore.setWaypointHidden(ev.id, ev.hidden);
  }

  protected onPatchWaypoint(ev: {
    id: string;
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
    >;
  }): void {
    this.pplanStore.updateWaypointRow(ev.id, ev.partial);
  }

  protected readonly outputFolder = computed(() => this.planFolder.workingPath());

  private async keepSourceCopy(file: File): Promise<void> {
    if (!this.plansRoot()) {
      this.toast.showError('Choose the P.PLAN folder to keep a copy of this file');
      return;
    }
    try {
      await this.planFolder.archiveFile(file);
      await this.refreshPlanFolders();
    } catch {
      this.toast.showError(`Could not copy ${file.name} into the plan folder`);
    }
  }

  private async workingFolderOrToast(): Promise<string> {
    if (!this.plansRoot()) {
      this.toast.showError('Choose the P.PLAN folder first');
      return '';
    }
    const folder = await this.planFolder.ensureWorkingFolder();
    if (!folder) this.toast.showError('Could not create the plan folder');
    else await this.refreshPlanFolders();
    return folder;
  }

  protected async generateUkc(): Promise<void> {
    if (this.generateBusy()) return;
    if (this.portEtaMismatch()) {
      this.toast.showError('Fix Home ↔ ETA port mismatch before generating');
      return;
    }
    const folder = await this.workingFolderOrToast();
    if (!folder) return;
    this.generateBusy.set(true);
    try {
      const data = this.state.data();
      const bytes = await this.ukcExcel.build(data);
      const res = await deliverPplanFile(bytes, this.ukcExcel.fileName(data), {
        folderPath: folder,
      });
      if (!res.ok) {
        this.toast.showError(res.error || 'Could not save UKC Excel');
        return;
      }
      this.toast.show('UKC (2M-0103) generated', 'success');
    } catch (e) {
      this.toast.showError(e instanceof Error ? e.message : 'UKC generate failed');
    } finally {
      this.generateBusy.set(false);
    }
  }

  protected async generateVoyagePlan(): Promise<void> {
    if (this.generateBusy()) return;
    if (this.portEtaMismatch()) {
      this.toast.showError('Fix Home ↔ ETA port mismatch before generating');
      return;
    }
    const data = this.state.data();
    const wpMeta = pplanVoyageWaypointFillMeta(data);
    if (!wpMeta.hasCsv) {
      this.toast.showError(
        'Import Route CSV in ETA first — needed for §1.25 Waypoint List',
      );
      return;
    }
    const folder = await this.workingFolderOrToast();
    if (!folder) return;
    this.generateBusy.set(true);
    try {
      const bytes = await this.voyageDocx.build(data);
      const res = await deliverPplanFile(bytes, this.voyageDocx.fileName(data), {
        folderPath: folder,
      });
      if (!res.ok) {
        this.toast.showError(res.error || 'Could not save Voyage Plan');
        return;
      }
      const trunc = wpMeta.truncated
        ? ` (truncated to ${wpMeta.written} of ${wpMeta.pointCount} WPs)`
        : ` (${wpMeta.written} WPs)`;
      this.toast.show(
        `Voyage Plan generated — header, loading, reporting to anchorages, §1.25 Waypoint List${trunc}`,
        'success',
      );
    } catch (e) {
      this.toast.showError(e instanceof Error ? e.message : 'Voyage Plan generate failed');
    } finally {
      this.generateBusy.set(false);
    }
  }
}
