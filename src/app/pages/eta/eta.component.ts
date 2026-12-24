import { DecimalPipe } from '@angular/common';
import {
  Component,
  DestroyRef,
  ElementRef,
  OnDestroy,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { EtaArchiveModalsComponent } from '../../components/eta-archive-modals/eta-archive-modals.component';
import { EtaRouteCsvModalComponent } from '../../components/eta-route-csv-modal/eta-route-csv-modal.component';
import { RefChoiceSuggestComponent } from '../../components/ref-choice-suggest/ref-choice-suggest.component';
import { EtaSpeedKnInputDirective } from '../../directives/eta-speed-kn-input.directive';
import { DatePickerComponent } from '../../components/date-picker/date-picker.component';
import { PortSelectComponent } from '../../components/port-select/port-select.component';
import { TimeInputComponent } from '../../components/time-input/time-input.component';
import { etaRouteCsvPointCoords, parseEtaRouteCsv } from '../../utils/eta-route-csv.util';
import {
  formatEtaRouteIdentity,
  parseEtaRouteIdentityFromPath,
} from '../../utils/eta-route-identity.util';
import {
  legEtaUtcOffsetRange,
  normalizeUtcOffsetHours,
  resolveLegEtaUtcOffsetHours,
  stepLegEtaUtcOffsetHours,
  stepUtcOffsetHours,
} from '../../models/eta.models';
import { ElectronLocalPrefsService } from '../../services/electron-local-prefs.service';
import { EtaStore } from '../../services/eta.store';
import { PplanPlanFolderService } from '../../services/pplan-plan-folder.service';
import { StorageService } from '../../services/storage.service';
import { ToastService } from '../../services/toast.service';
import {
  formatSpeedKnotsDisplay,
  sanitizeSpeedKnotsInput,
  speedKnotsToTenths,
  tenthsToSpeedKnots,
} from '../../utils/eta-speed-input.util';
import {
  calculateEta,
  durationPartsFromHours,
  ETA_FIELD_TOOLTIPS,
  etaLegEndParts,
  etaWallClockParts,
  formatUtcOffsetLabel,
} from '../../utils/eta-calculator.util';
import {
  convertEtaGpsDraftFormat,
  decimalToEtaGpsDmsDraft,
  emptyEtaGpsDmsDraft,
  formatEtaGpsShort,
  isEtaGpsDmsPartComplete,
  isValidEtaGpsCoords,
  normalizeEtaGpsCoordFormat,
  padEtaGpsDmsPart,
  sanitizeEtaGpsDmsPart,
  stepEtaGpsDmsPart,
  toggleEtaGpsLatHemi,
  toggleEtaGpsLonHemi,
  tryBuildEtaGpsCoordsFromDms,
  type EtaGpsCoordFormat,
  type EtaGpsCoords,
  type EtaGpsDmsDraft,
} from '../../utils/eta-gps.util';
import { etaUtcOffsetHoursForPort } from '../../utils/timezone-browser.util';

/** Which route endpoint the GPS pin / sticky panel refers to. */
type EtaGpsTarget =
  | { key: 'fromPort'; label: string }
  | { key: 'toPort'; label: string }
  | { key: `leg:${string}`; legId: string; label: string };

type EtaGpsDmsFieldIdx = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;

/** Click-to-sum state for NM / duration columns. */
type EtaCumPreview =
  | { phase: 'anchor'; anchorIndex: number }
  | {
      phase: 'sum';
      anchorIndex: number;
      endIndex: number;
      sum: number;
      sumIndices: readonly number[];
    };

type EtaCumKind = 'nm' | 'dur';

@Component({
  selector: 'app-eta',
  imports: [
    RouterLink,
    FormsModule,
    DecimalPipe,
    PortSelectComponent,
    DatePickerComponent,
    TimeInputComponent,
    EtaArchiveModalsComponent,
    EtaRouteCsvModalComponent,
    RefChoiceSuggestComponent,
    EtaSpeedKnInputDirective,
  ],
  templateUrl: './eta.component.html',
  styleUrl: './eta.component.css',
})
export class EtaComponent implements OnDestroy {
  private readonly storage = inject(StorageService);
  private readonly etaStore = inject(EtaStore);
  private readonly planFolder = inject(PplanPlanFolderService);
  private readonly localPrefs = inject(ElectronLocalPrefsService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly routeCsvFileRef = viewChild<ElementRef<HTMLInputElement>>('routeCsvFile');

  protected readonly ports = this.storage.ports;
  protected readonly etaLibrary = this.storage.etaLibrary;
  protected readonly draft = computed(() => this.etaLibrary().draft);
  /** Intermediate leg TO names — suggest from imported route CSV. */
  protected readonly waypointNameChoices = computed(() => {
    const names = (this.importedRoute()?.points ?? [])
      .map((p) => p.name.trim())
      .filter(Boolean);
    return [...new Set(names)];
  });
  protected readonly calculation = computed(() => calculateEta(this.draft()));
  protected readonly showSaveModal = signal(false);
  protected readonly showLoadModal = signal(false);
  protected readonly showRouteCsvModal = signal(false);
  protected readonly routeCsvFocusIndex = signal<number | null>(null);
  protected readonly importedRoute = computed(() => this.etaLibrary().importedRoute);
  /** ECDIS route title: `/UF2025 - 0049 - LVRIX - DEHAM` */
  protected readonly routeIdentityTitle = computed(() => formatEtaRouteIdentity(this.draft()));
  private readonly utcOffsetEdit = signal<{
    field: 'departureUtcOffsetHours' | 'arrivalUtcOffsetHours';
    text: string;
  } | null>(null);
  private readonly legSpeedEdit = signal<{ legId: string; text: string } | null>(null);

  /**
   * Click-to-sum preview (NM + duration):
   * 1st click = anchor (stays ~1s), 2nd click on a later leg = sum anchor..end.
   * No backward sums. Mouse leave the highlighted range → restore values.
   */
  protected readonly nmCumPreview = signal<EtaCumPreview | null>(null);
  protected readonly durCumPreview = signal<EtaCumPreview | null>(null);
  private nmCumAnchorTimer: ReturnType<typeof setTimeout> | null = null;
  private nmCumLeaveTimer: ReturnType<typeof setTimeout> | null = null;
  private durCumAnchorTimer: ReturnType<typeof setTimeout> | null = null;
  private durCumLeaveTimer: ReturnType<typeof setTimeout> | null = null;

  private static readonly GPS_FORMAT_KEY = 'crew.gpsCoordFormat';

  /** Sticky GPS card state (in-app toast fallback, or pin highlight while Electron float is open). */
  protected readonly gpsPanel = signal<{
    target: EtaGpsTarget;
    lat: EtaGpsDmsDraft;
    lon: EtaGpsDmsDraft;
    format: EtaGpsCoordFormat;
    dirty: boolean;
  } | null>(null);

  /** True in Electron — GPS edits happen in a separate always-on-top window. */
  protected readonly gpsFloatMode = signal(false);

  /** Browser-only: false when tab unfocused — GPS fields become read-only. */
  protected readonly gpsWindowActive = signal(true);

  private readonly unsubGpsFloat: Array<() => void> = [];

  protected readonly etaTips = ETA_FIELD_TOOLTIPS;
  protected readonly shipUtcOffsetHours = computed(() => this.etaLibrary().shipUtcOffsetHours);
  protected readonly shipUtcOffsetLabel = computed(() =>
    formatUtcOffsetLabel(this.shipUtcOffsetHours()),
  );
  private readonly shipUtcOffsetEdit = signal<string | null>(null);

  constructor() {
    const api = typeof window !== 'undefined' ? window.electronAPI : undefined;
    this.gpsFloatMode.set(!!api?.openGpsFloat);

    if (api?.onGpsFloatClosed) {
      this.unsubGpsFloat.push(
        api.onGpsFloatClosed((payload) => {
          this.applyGpsFloatClosed(payload);
          this.gpsPanel.set(null);
        }),
      );
    }

    if (!this.gpsFloatMode()) {
      this.unsubGpsFloat.push(this.bindBrowserGpsActive() ?? (() => undefined));
    }

    this.destroyRef.onDestroy(() => {
      for (const unsub of this.unsubGpsFloat) unsub();
      if (this.gpsFloatMode()) void window.electronAPI?.closeGpsFloat?.();
      this.clearAllCumTimers();
    });
  }

  ngOnDestroy(): void {
    this.commitGpsPanel();
    this.clearAllCumTimers();
    // Draft stays in memory until SAVE; tab switch / close still flush via App shell.
  }

  protected shipUtcOffsetModel(): string {
    const edit = this.shipUtcOffsetEdit();
    if (edit != null) return edit;
    return formatUtcOffsetLabel(this.shipUtcOffsetHours());
  }

  protected onShipUtcOffsetChange(raw: string): void {
    this.shipUtcOffsetEdit.set(raw);
  }

  protected onShipUtcOffsetBlur(): void {
    this.commitShipUtcOffset();
  }

  protected onShipUtcOffsetKeydown(event: KeyboardEvent): void {
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault();
      const dir = event.key === 'ArrowUp' ? 1 : -1;
      const next = stepUtcOffsetHours(this.shipUtcOffsetHours(), dir);
      this.applySharedShipUtcOffset(next);
      this.shipUtcOffsetEdit.set(null);
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      this.commitShipUtcOffset();
      (event.target as HTMLInputElement).blur();
    }
  }

  private commitShipUtcOffset(): void {
    const edit = this.shipUtcOffsetEdit();
    if (edit == null) return;
    const next = normalizeUtcOffsetHours(edit, this.shipUtcOffsetHours());
    this.applySharedShipUtcOffset(next);
    this.shipUtcOffsetEdit.set(null);
  }

  /** Keep Fuel Ship Time in sync (same value on both pages). */
  private applySharedShipUtcOffset(hours: number): void {
    this.etaStore.setShipUtcOffsetHours(hours);
    void this.localPrefs.setFuelUi({ utcOffsetHours: hours });
  }

  protected setFromPort(value: string): void {
    const port = this.ports().find((p) => p.name === value);
    const hours = etaUtcOffsetHoursForPort(port, this.draft().departureDate);
    this.etaStore.setFromPort(
      value,
      hours != null ? { departureUtcOffsetHours: hours } : undefined,
    );
    if (hours != null) this.utcOffsetEdit.set(null);
  }

  protected setToPort(value: string): void {
    const port = this.ports().find((p) => p.name === value);
    const hours = etaUtcOffsetHoursForPort(port, this.draft().arrivalDate);
    this.etaStore.setToPort(value, hours != null ? { arrivalUtcOffsetHours: hours } : undefined);
    if (hours != null) this.utcOffsetEdit.set(null);
  }

  protected setDepartureDate(value: string): void {
    this.etaStore.setDraftField('departureDate', value);
  }

  protected setDepartureTime(value: string): void {
    this.etaStore.setDraftField('departureTime', value);
  }

  protected utcOffsetModel(field: 'departureUtcOffsetHours' | 'arrivalUtcOffsetHours'): string {
    const edit = this.utcOffsetEdit();
    if (edit?.field === field) return edit.text;
    return this.offsetInput(this.draft()[field]);
  }

  protected onUtcOffsetFocus(
    field: 'departureUtcOffsetHours' | 'arrivalUtcOffsetHours',
    event: FocusEvent,
  ): void {
    const text = this.offsetInput(this.draft()[field]);
    this.utcOffsetEdit.set({ field, text });
    (event.target as HTMLInputElement).select();
  }

  protected onUtcOffsetMouseDown(event: MouseEvent): void {
    const el = event.target as HTMLInputElement;
    if (document.activeElement !== el) {
      event.preventDefault();
      el.focus();
      el.select();
    }
  }

  protected onUtcOffsetChange(
    field: 'departureUtcOffsetHours' | 'arrivalUtcOffsetHours',
    text: string,
  ): void {
    this.utcOffsetEdit.set({ field, text });
  }

  protected onUtcOffsetBlur(field: 'departureUtcOffsetHours' | 'arrivalUtcOffsetHours'): void {
    this.commitUtcOffsetField(field);
  }

  protected onUtcOffsetEnter(
    field: 'departureUtcOffsetHours' | 'arrivalUtcOffsetHours',
    event: Event,
  ): void {
    event.preventDefault();
    this.commitUtcOffsetField(field);
    (event.target as HTMLInputElement).blur();
  }

  protected onUtcOffsetKeydown(
    field: 'departureUtcOffsetHours' | 'arrivalUtcOffsetHours',
    event: KeyboardEvent,
  ): void {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    event.preventDefault();

    const fallback = this.draft()[field];
    const edit = this.utcOffsetEdit();
    let current = fallback;
    if (edit?.field === field) {
      const trimmed = edit.text.trim();
      if (trimmed && trimmed !== '+' && trimmed !== '-') {
        current = normalizeUtcOffsetHours(trimmed, fallback);
      }
    }

    const delta = event.key === 'ArrowUp' ? 1 : -1;
    const next = stepUtcOffsetHours(current, delta);
    this.etaStore.setDraftField(field, next);
    const text = this.offsetInput(next);
    this.utcOffsetEdit.set({ field, text });

    const el = event.target as HTMLInputElement;
    queueMicrotask(() => el.select());
  }

  private commitUtcOffsetField(field: 'departureUtcOffsetHours' | 'arrivalUtcOffsetHours'): void {
    const edit = this.utcOffsetEdit();
    if (edit?.field !== field) {
      this.utcOffsetEdit.set(null);
      return;
    }
    this.utcOffsetEdit.set(null);

    const trimmed = edit.text.trim();
    if (trimmed === '+' || trimmed === '-') return;
    if (!trimmed) {
      this.etaStore.setDraftField(field, 0);
      return;
    }
    const formatted = trimmed.startsWith('-')
      ? trimmed
      : trimmed.startsWith('+')
        ? trimmed
        : `+${trimmed}`;
    const current = this.draft()[field];
    this.etaStore.setDraftField(field, normalizeUtcOffsetHours(formatted, current));
  }

  protected offsetInput(hours: number): string {
    if (!hours) return '0';
    return hours > 0 ? `+${hours}` : String(hours);
  }

  protected departureScheduleParts() {
    return etaWallClockParts(
      this.calculation().departureUtcMs,
      this.draft().departureUtcOffsetHours,
    );
  }

  protected arrivalScheduleParts() {
    return etaWallClockParts(this.calculation().arrivalUtcMs, this.draft().arrivalUtcOffsetHours);
  }

  protected legSpeedInput(legId: string, legIndex: number): string {
    const edit = this.legSpeedEdit();
    if (edit?.legId === legId) return edit.text;
    return formatSpeedKnotsDisplay(this.draft().legs[legIndex]?.speedKnots ?? 0);
  }

  protected onLegSpeedChange(legId: string, raw: string): void {
    const { text, value } = sanitizeSpeedKnotsInput(raw);
    const speedKnots = value != null ? tenthsToSpeedKnots(speedKnotsToTenths(value)) : 0;
    this.legSpeedEdit.set({ legId, text });
    this.etaStore.updateLeg(legId, { speedKnots });
  }

  protected onLegSpeedBlur(legId: string): void {
    if (this.legSpeedEdit()?.legId === legId) {
      this.legSpeedEdit.set(null);
    }
  }

  protected addLeg(): void {
    this.etaStore.addLeg();
  }

  protected removeLeg(legId: string): void {
    this.etaStore.removeLeg(legId);
  }

  protected pickRouteCsv(): void {
    this.routeCsvFileRef()?.nativeElement.click();
  }

  protected openRouteCsvModal(focusCsvIndex: number | null = null): void {
    if (!this.importedRoute()) {
      this.pickRouteCsv();
      return;
    }
    this.routeCsvFocusIndex.set(focusCsvIndex);
    this.showRouteCsvModal.set(true);
  }

  protected closeRouteCsvModal(): void {
    this.showRouteCsvModal.set(false);
    this.routeCsvFocusIndex.set(null);
  }

  protected async onRouteCsvFileInput(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    input.value = '';
    if (!file) return;
    await this.importRouteCsvFile(file);
  }

  protected async onRouteCsvDrop(event: DragEvent): Promise<void> {
    event.preventDefault();
    event.stopPropagation();
    const file = event.dataTransfer?.files?.[0] ?? null;
    if (!file) return;
    await this.importRouteCsvFile(file);
  }

  protected onRouteCsvDragOver(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
  }

  private async importRouteCsvFile(file: File): Promise<void> {
    if (!/\.csv$/i.test(file.name) && file.type !== 'text/csv' && file.type !== 'application/vnd.ms-excel') {
      this.toast.showError('Drop an ECDIS route .csv file');
      return;
    }
    try {
      const text = await file.text();
      const parsed = parseEtaRouteCsv(text);
      if (!parsed.points.length) {
        this.toast.showError(parsed.warnings[0] ?? 'No waypoints found in CSV');
        return;
      }
      const diskPath = window.electronAPI?.getPathForFile?.(file)?.trim() || '';
      const identity = parseEtaRouteIdentityFromPath(diskPath || file.name);
      this.etaStore.setImportedRoute({
        sourceName: file.name,
        importedAt: new Date().toISOString(),
        points: parsed.points,
        bindings: [],
        ...identity,
      });
      if (parsed.warnings.length) {
        this.toast.show(parsed.warnings[0]!, 'info');
      }
      this.toast.show(`Imported ${parsed.points.length} route points`, 'success');
      if (this.planFolder.rootPath()) {
        try {
          await this.planFolder.archiveFile(file);
        } catch {
          this.toast.showError('Could not copy the route CSV into the plan folder');
        }
      }
      this.routeCsvFocusIndex.set(null);
      this.showRouteCsvModal.set(true);
    } catch (err) {
      this.toast.showError(err instanceof Error ? err.message : 'Failed to read CSV');
    }
  }

  protected legCsvBindingIndex(legId: string): number | null {
    const route = this.importedRoute();
    if (!route) return null;
    return route.bindings.find((b) => b.legId === legId)?.csvIndex ?? null;
  }

  protected openRouteCsvAtLeg(legId: string, event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    const idx = this.legCsvBindingIndex(legId);
    if (idx == null) return;
    this.openRouteCsvModal(idx);
  }

  /** Select all on click/focus so typing replaces the distance immediately. */
  protected onNmMouseDown(event: MouseEvent): void {
    const el = event.target as HTMLInputElement;
    if (document.activeElement !== el) {
      event.preventDefault();
      el.focus();
      el.select();
    }
  }

  protected onNmFocus(event: FocusEvent): void {
    const el = event.target as HTMLInputElement;
    queueMicrotask(() => el.select());
  }

  /** Enter commits (already via ngModel) and leaves the field. */
  protected blurOnEnter(event: Event): void {
    event.preventDefault();
    (event.target as HTMLInputElement).blur();
  }

  protected nmDistanceDisplay(legIndex: number, distanceNm: number): string | number {
    const preview = this.nmCumPreview();
    if (preview?.phase === 'sum' && preview.endIndex === legIndex) {
      return this.formatNmCumulativeSum(preview.sum);
    }
    return distanceNm || '';
  }

  protected isNmCumEnd(legIndex: number): boolean {
    const p = this.nmCumPreview();
    return p?.phase === 'sum' && p.endIndex === legIndex;
  }

  protected isNmCumContributor(legIndex: number): boolean {
    const p = this.nmCumPreview();
    if (!p) return false;
    if (p.phase === 'anchor') return p.anchorIndex === legIndex;
    if (p.endIndex === legIndex) return false;
    return p.sumIndices.includes(legIndex);
  }

  protected isNmCumAnchor(legIndex: number): boolean {
    const p = this.nmCumPreview();
    return !!p && p.anchorIndex === legIndex && p.phase === 'anchor';
  }

  /** True while a finished NM sum covers this leg (for faded hand cursor). */
  protected isNmCumSumRange(legIndex: number): boolean {
    const p = this.nmCumPreview();
    return !!p && this.isInCumSumRange(p, legIndex);
  }

  protected onNmCumClick(legIndex: number, event: MouseEvent): void {
    // Allow normal edit when already focused / typing; still register sum clicks.
    event.stopPropagation();
    this.onCumClick('nm', legIndex);
  }

  protected onNmCumMouseEnter(legIndex: number): void {
    this.onCumRangeMouseEnter('nm', legIndex);
  }

  protected onNmCumMouseLeave(legIndex: number): void {
    this.onCumRangeMouseLeave('nm', legIndex);
  }

  protected legDurationParts(legIndex: number) {
    const preview = this.durCumPreview();
    if (preview?.phase === 'sum' && preview.endIndex === legIndex) {
      return durationPartsFromHours(preview.sum);
    }
    const leg = this.calculation().legs[legIndex];
    return durationPartsFromHours(leg?.durationHours ?? -1);
  }

  protected isDurCumEnd(legIndex: number): boolean {
    const p = this.durCumPreview();
    return p?.phase === 'sum' && p.endIndex === legIndex;
  }

  protected isDurCumContributor(legIndex: number): boolean {
    const p = this.durCumPreview();
    if (!p) return false;
    if (p.phase === 'anchor') return p.anchorIndex === legIndex;
    if (p.endIndex === legIndex) return false;
    return p.sumIndices.includes(legIndex);
  }

  protected isDurCumAnchor(legIndex: number): boolean {
    const p = this.durCumPreview();
    return !!p && p.anchorIndex === legIndex && p.phase === 'anchor';
  }

  /** True while a finished Dur. sum covers this leg (for faded hand cursor). */
  protected isDurCumSumRange(legIndex: number): boolean {
    const p = this.durCumPreview();
    return !!p && this.isInCumSumRange(p, legIndex);
  }

  protected onDurCumClick(legIndex: number, event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.onCumClick('dur', legIndex);
  }

  protected onDurCumMouseEnter(legIndex: number): void {
    this.onCumRangeMouseEnter('dur', legIndex);
  }

  protected onDurCumMouseLeave(legIndex: number): void {
    this.onCumRangeMouseLeave('dur', legIndex);
  }

  private onCumClick(kind: EtaCumKind, legIndex: number): void {
    const legs = this.draft().legs;
    if (legIndex < 0 || legIndex >= legs.length) return;

    const current = this.cumSignal(kind)();
    this.clearCumLeaveTimer(kind);

    if (current?.phase === 'anchor') {
      if (legIndex === current.anchorIndex) {
        this.clearCum(kind);
        return;
      }
      if (legIndex < current.anchorIndex) {
        // No backward sum — retarget anchor.
        this.setCumAnchor(kind, legIndex);
        return;
      }
      this.activateCumSum(kind, current.anchorIndex, legIndex);
      return;
    }

    // Fresh anchor (or restart after a finished sum).
    this.setCumAnchor(kind, legIndex);
  }

  private setCumAnchor(kind: EtaCumKind, anchorIndex: number): void {
    this.clearCumAnchorTimer(kind);
    this.clearCumLeaveTimer(kind);
    this.cumSignal(kind).set({ phase: 'anchor', anchorIndex });
    // Keep selected ~1s so the user can click a later leg.
    const timer = setTimeout(() => {
      this.setCumAnchorTimer(kind, null);
      const cur = this.cumSignal(kind)();
      if (cur?.phase === 'anchor' && cur.anchorIndex === anchorIndex) {
        this.cumSignal(kind).set(null);
      }
    }, 1000);
    this.setCumAnchorTimer(kind, timer);
  }

  private activateCumSum(kind: EtaCumKind, anchorIndex: number, endIndex: number): void {
    this.clearCumAnchorTimer(kind);
    this.clearCumLeaveTimer(kind);
    if (endIndex <= anchorIndex) return;

    const sumIndices: number[] = [];
    let sum = 0;
    if (kind === 'nm') {
      const legs = this.draft().legs;
      for (let i = anchorIndex; i <= endIndex; i++) {
        const d = legs[i]?.distanceNm ?? 0;
        if (!Number.isFinite(d) || d < 0) continue;
        sum += d;
        sumIndices.push(i);
      }
    } else {
      const calcLegs = this.calculation().legs;
      for (let i = anchorIndex; i <= endIndex; i++) {
        const h = calcLegs[i]?.durationHours ?? 0;
        if (!Number.isFinite(h) || h <= 0) continue;
        sum += h;
        sumIndices.push(i);
      }
    }
    if (!sumIndices.length) {
      this.cumSignal(kind).set(null);
      return;
    }

    this.cumSignal(kind).set({
      phase: 'sum',
      anchorIndex,
      endIndex,
      sum,
      sumIndices,
    });
  }

  private isInCumSumRange(p: EtaCumPreview, legIndex: number): boolean {
    return p.phase === 'sum' && legIndex >= p.anchorIndex && legIndex <= p.endIndex;
  }

  private onCumRangeMouseEnter(kind: EtaCumKind, legIndex: number): void {
    const p = this.cumSignal(kind)();
    if (!p || !this.isInCumSumRange(p, legIndex)) return;
    this.clearCumLeaveTimer(kind);
  }

  private onCumRangeMouseLeave(kind: EtaCumKind, legIndex: number): void {
    const p = this.cumSignal(kind)();
    if (!p || !this.isInCumSumRange(p, legIndex)) return;
    this.clearCumLeaveTimer(kind);
    const timer = setTimeout(() => {
      this.setCumLeaveTimer(kind, null);
      const cur = this.cumSignal(kind)();
      if (cur?.phase === 'sum') this.cumSignal(kind).set(null);
    }, 200);
    this.setCumLeaveTimer(kind, timer);
  }

  private formatNmCumulativeSum(sum: number): string {
    const rounded = Math.round(sum * 10) / 10;
    return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
  }

  private cumSignal(kind: EtaCumKind) {
    return kind === 'nm' ? this.nmCumPreview : this.durCumPreview;
  }

  private clearCum(kind: EtaCumKind): void {
    this.clearCumAnchorTimer(kind);
    this.clearCumLeaveTimer(kind);
    this.cumSignal(kind).set(null);
  }

  private clearAllCumTimers(): void {
    this.clearCum('nm');
    this.clearCum('dur');
  }

  private clearCumAnchorTimer(kind: EtaCumKind): void {
    const t = kind === 'nm' ? this.nmCumAnchorTimer : this.durCumAnchorTimer;
    if (t != null) clearTimeout(t);
    this.setCumAnchorTimer(kind, null);
  }

  private clearCumLeaveTimer(kind: EtaCumKind): void {
    const t = kind === 'nm' ? this.nmCumLeaveTimer : this.durCumLeaveTimer;
    if (t != null) clearTimeout(t);
    this.setCumLeaveTimer(kind, null);
  }

  private setCumAnchorTimer(kind: EtaCumKind, timer: ReturnType<typeof setTimeout> | null): void {
    if (kind === 'nm') this.nmCumAnchorTimer = timer;
    else this.durCumAnchorTimer = timer;
  }

  private setCumLeaveTimer(kind: EtaCumKind, timer: ReturnType<typeof setTimeout> | null): void {
    if (kind === 'nm') this.nmCumLeaveTimer = timer;
    else this.durCumLeaveTimer = timer;
  }

  protected onLegDistance(legId: string, raw: string): void {
    this.clearCum('nm');
    const distanceNm = parseFloat(raw);
    this.etaStore.updateLeg(legId, { distanceNm: isFinite(distanceNm) ? distanceNm : 0 });
  }

  protected onLegToLabel(legId: string, value: string): void {
    this.etaStore.setLegToLabel(legId, value);
  }

  protected legFromGpsTarget(legIndex: number): EtaGpsTarget {
    const draft = this.draft();
    const calc = this.calculation().legs[legIndex];
    if (legIndex <= 0) {
      return {
        key: 'fromPort',
        label: calc?.fromLabel?.trim() || draft.fromPort.trim() || 'Departure',
      };
    }
    const prev = draft.legs[legIndex - 1]!;
    return {
      key: `leg:${prev.id}`,
      legId: prev.id,
      label: calc?.fromLabel?.trim() || prev.toLabel.trim() || `Waypoint ${legIndex}`,
    };
  }

  protected legToGpsTarget(legIndex: number): EtaGpsTarget {
    const draft = this.draft();
    const calc = this.calculation().legs[legIndex];
    const leg = draft.legs[legIndex]!;
    if (this.isLastLeg(legIndex)) {
      return {
        key: 'toPort',
        label: calc?.toLabel?.trim() || draft.toPort.trim() || 'Arrival',
      };
    }
    return {
      key: `leg:${leg.id}`,
      legId: leg.id,
      label: calc?.toLabel?.trim() || leg.toLabel.trim() || `Waypoint ${legIndex + 1}`,
    };
  }

  /** Coords from the imported CSV binding (or CSV #1 for departure). */
  protected csvCoordsForTarget(target: EtaGpsTarget): EtaGpsCoords | null {
    const route = this.importedRoute();
    if (!route?.points.length) return null;
    if (target.key === 'fromPort') {
      const p0 = route.points.find((p) => p.index === 1) ?? route.points[0];
      return p0 ? etaRouteCsvPointCoords(p0) : null;
    }
    const draft = this.draft();
    const legId =
      target.key === 'toPort' ? draft.legs[draft.legs.length - 1]?.id : target.legId;
    if (!legId) return null;
    const binding = route.bindings.find((b) => b.legId === legId);
    if (!binding) return null;
    const point = route.points.find((p) => p.index === binding.csvIndex);
    return point ? etaRouteCsvPointCoords(point) : null;
  }

  protected gpsForTarget(target: EtaGpsTarget): EtaGpsCoords | null {
    // Bound CSV point → show that CSV value (pin only while bound).
    const fromCsv = this.csvCoordsForTarget(target);
    if (fromCsv) return fromCsv;

    // Unbound TO: no pin from leftover Apply coords — only manual draft GPS.
    // Departure may still use draft.fromGps (set on Apply from CSV #1).
    const draft = this.draft();
    if (target.key === 'fromPort') return isValidEtaGpsCoords(draft.fromGps) ? draft.fromGps : null;
    if (target.key === 'toPort') return isValidEtaGpsCoords(draft.toGps) ? draft.toGps : null;
    const leg = draft.legs.find((l) => l.id === target.legId);
    return isValidEtaGpsCoords(leg?.toGps) ? leg!.toGps : null;
  }

  protected hasGps(target: EtaGpsTarget): boolean {
    return isValidEtaGpsCoords(this.gpsForTarget(target));
  }

  protected isGpsPanelOpen(target: EtaGpsTarget): boolean {
    return this.gpsPanel()?.target.key === target.key;
  }

  protected toggleGpsPanel(target: EtaGpsTarget, event?: Event): void {
    event?.preventDefault();
    event?.stopPropagation();
    const open = this.gpsPanel();
    if (open?.target.key === target.key) {
      this.dismissGpsPanel();
      return;
    }
    // Grey pin = no CSV coords — do not open editor (no shared GPS catalog).
    if (!this.hasGps(target)) return;
    if (!this.commitGpsPanel()) return;
    const coords = this.gpsForTarget(target);
    const format = this.readGpsCoordFormat();
    const lat = decimalToEtaGpsDmsDraft(coords?.lat, 'lat', format);
    const lon = decimalToEtaGpsDmsDraft(coords?.lon, 'lon', format);
    this.gpsPanel.set({ target, lat, lon, format, dirty: false });

    if (this.gpsFloatMode()) {
      // Float window always receives DDM; it applies the preferred format itself.
      void this.openGpsFloatWindow(
        target,
        decimalToEtaGpsDmsDraft(coords?.lat, 'lat', 'ddm'),
        decimalToEtaGpsDmsDraft(coords?.lon, 'lon', 'ddm'),
      );
      return;
    }

    queueMicrotask(() => {
      if (this.gpsWindowActive()) this.focusGpsField(0);
    });
  }

  protected dismissGpsPanel(): void {
    // In-app toast: Done commits. Electron float: Done is handled inside the float window.
    if (!this.gpsFloatMode()) {
      if (!this.commitGpsPanel()) return;
    }
    this.gpsPanel.set(null);
    if (this.gpsFloatMode()) void window.electronAPI?.closeGpsFloat?.();
  }

  protected onGpsDmsPart(
    axis: 'lat' | 'lon',
    part: 'deg' | 'min' | 'sec',
    raw: string,
  ): void {
    if (this.gpsFloatMode() || !this.gpsWindowActive()) return;
    const open = this.gpsPanel();
    if (!open) return;
    const cleaned = sanitizeEtaGpsDmsPart(raw, part, axis);
    const next = { ...open[axis], [part]: cleaned };
    this.gpsPanel.set({ ...open, [axis]: next, dirty: true });
    if (this.isGpsDmsPartComplete(cleaned, part, axis)) {
      const idx = this.gpsDmsFieldIdx(axis, part);
      queueMicrotask(() => this.focusGpsField(((idx + 1) % 8) as EtaGpsDmsFieldIdx));
    }
  }

  /** Select whole value on focus so typing replaces padded 00 / 000. */
  protected onGpsDmsFocus(event: FocusEvent): void {
    if (this.gpsFloatMode() || !this.gpsWindowActive()) return;
    const input = event.target;
    if (!(input instanceof HTMLInputElement)) return;
    queueMicrotask(() => {
      if (document.activeElement === input) input.select();
    });
  }

  protected toggleGpsHemi(axis: 'lat' | 'lon', event?: Event): void {
    event?.preventDefault();
    event?.stopPropagation();
    if (this.gpsFloatMode() || !this.gpsWindowActive()) return;
    const open = this.gpsPanel();
    if (!open) return;
    const hemi =
      axis === 'lat' ? toggleEtaGpsLatHemi(open.lat.hemi) : toggleEtaGpsLonHemi(open.lon.hemi);
    this.gpsPanel.set({
      ...open,
      [axis]: { ...open[axis], hemi },
      dirty: true,
    });
  }

  protected onGpsPanelBlur(axis: 'lat' | 'lon', part: 'deg' | 'min' | 'sec'): void {
    if (this.gpsFloatMode()) return;
    const open = this.gpsPanel();
    if (!open) return;
    const padded = {
      ...open[axis],
      [part]: padEtaGpsDmsPart(open[axis][part], part, axis),
    };
    // Pad for display only — persist on Done.
    this.gpsPanel.set({ ...open, [axis]: padded, dirty: true });
  }

  protected clearGpsPanel(): void {
    if (this.gpsFloatMode() || !this.gpsWindowActive()) return;
    const open = this.gpsPanel();
    if (!open) return;
    this.writeGps(open.target, null);
    this.gpsPanel.set({
      ...open,
      lat: emptyEtaGpsDmsDraft('lat'),
      lon: emptyEtaGpsDmsDraft('lon'),
      dirty: false,
    });
  }

  protected gpsPanelSummary(): string {
    const open = this.gpsPanel();
    if (!open) return '';
    const built = tryBuildEtaGpsCoordsFromDms(open.lat, open.lon, open.format);
    if (built) return formatEtaGpsShort(built, open.format);
    return open.format === 'dms'
      ? 'Degrees · minutes ′ · seconds ″'
      : 'Degrees · minutes.decimal ′';
  }

  protected setGpsCoordFormat(raw: string): void {
    if (this.gpsFloatMode() || !this.gpsWindowActive()) return;
    const open = this.gpsPanel();
    if (!open) return;
    const next = normalizeEtaGpsCoordFormat(raw);
    if (next === open.format) return;
    this.storeGpsCoordFormat(next);
    this.gpsPanel.set({
      ...open,
      format: next,
      lat: convertEtaGpsDraftFormat(open.lat, 'lat', open.format, next),
      lon: convertEtaGpsDraftFormat(open.lon, 'lon', open.format, next),
      dirty: true,
    });
  }

  private readGpsCoordFormat(): EtaGpsCoordFormat {
    try {
      return normalizeEtaGpsCoordFormat(localStorage.getItem(EtaComponent.GPS_FORMAT_KEY));
    } catch {
      return 'ddm';
    }
  }

  private storeGpsCoordFormat(format: EtaGpsCoordFormat): void {
    try {
      localStorage.setItem(EtaComponent.GPS_FORMAT_KEY, format);
    } catch {
      /* ignore */
    }
  }

  /** Tab cycles the 8 DMS controls; ↑/↓ step values (and N/E). */
  protected onGpsDmsKeydown(event: KeyboardEvent): void {
    if (!this.gpsWindowActive()) {
      event.preventDefault();
      return;
    }
    const el = (event.target as HTMLElement | null)?.closest('[data-gps-idx]') as HTMLElement | null;
    if (!el) return;
    const idx = Number(el.getAttribute('data-gps-idx'));
    if (!Number.isInteger(idx) || idx < 0 || idx > 7) return;

    if (event.key === 'Tab') {
      event.preventDefault();
      const next = (idx + (event.shiftKey ? 7 : 1)) % 8;
      this.focusGpsField(next as EtaGpsDmsFieldIdx);
      return;
    }

    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault();
      this.stepGpsField(idx as EtaGpsDmsFieldIdx, event.key === 'ArrowUp' ? 1 : -1);
    }
  }

  private focusGpsField(idx: EtaGpsDmsFieldIdx): void {
    const node = document.querySelector(`[data-gps-idx="${idx}"]`) as HTMLElement | null;
    node?.focus();
    if (node instanceof HTMLInputElement) {
      queueMicrotask(() => {
        if (document.activeElement === node) node.select();
      });
    }
  }

  private gpsDmsFieldIdx(axis: 'lat' | 'lon', part: 'deg' | 'min' | 'sec'): EtaGpsDmsFieldIdx {
    if (axis === 'lat') {
      if (part === 'deg') return 0;
      if (part === 'min') return 1;
      return 2;
    }
    if (part === 'deg') return 4;
    if (part === 'min') return 5;
    return 6;
  }

  /** Field is full enough to auto-advance (minutes never — allow typing .xx). */
  private isGpsDmsPartComplete(
    value: string,
    part: 'deg' | 'min' | 'sec',
    axis: 'lat' | 'lon',
  ): boolean {
    return isEtaGpsDmsPartComplete(value, part, axis);
  }

  private stepGpsField(idx: EtaGpsDmsFieldIdx, delta: number): void {
    if (!this.gpsWindowActive()) return;
    const open = this.gpsPanel();
    if (!open) return;

    if (idx === 3) {
      this.gpsPanel.set({
        ...open,
        lat: { ...open.lat, hemi: toggleEtaGpsLatHemi(open.lat.hemi) },
        dirty: true,
      });
      return;
    }
    if (idx === 7) {
      this.gpsPanel.set({
        ...open,
        lon: { ...open.lon, hemi: toggleEtaGpsLonHemi(open.lon.hemi) },
        dirty: true,
      });
      return;
    }

    const map: Record<number, { axis: 'lat' | 'lon'; part: 'deg' | 'min' | 'sec' }> = {
      0: { axis: 'lat', part: 'deg' },
      1: { axis: 'lat', part: 'min' },
      2: { axis: 'lat', part: 'sec' },
      4: { axis: 'lon', part: 'deg' },
      5: { axis: 'lon', part: 'min' },
      6: { axis: 'lon', part: 'sec' },
    };
    const field = map[idx];
    if (!field) return;
    const nextAxis = stepEtaGpsDmsPart(
      open[field.axis],
      field.part,
      field.axis,
      delta,
      open.format,
    );
    this.gpsPanel.set({ ...open, [field.axis]: nextAxis, dirty: true });
  }

  /** @returns false when dirty fields are invalid (caller should keep the panel open). */
  private commitGpsPanel(): boolean {
    const open = this.gpsPanel();
    if (!open || !open.dirty) return true;
    const built = tryBuildEtaGpsCoordsFromDms(open.lat, open.lon, open.format);
    if (built) {
      this.writeGps(open.target, built);
      this.gpsPanel.set({ ...open, dirty: false });
      return true;
    }
    const latEmpty = !open.lat.deg.trim() && !open.lat.min.trim() && !open.lat.sec.trim();
    const lonEmpty = !open.lon.deg.trim() && !open.lon.min.trim() && !open.lon.sec.trim();
    if (!latEmpty || !lonEmpty) {
      this.toast.showError(
        open.format === 'dms'
          ? 'Invalid GPS (lat ±90, lon ±180; minutes 0–59; seconds 0–59)'
          : 'Invalid GPS (lat ±90, lon ±180; minutes 0–59; .xx 00–99)',
      );
      return false;
    }
    return true;
  }

  private writeGps(target: EtaGpsTarget, coords: EtaGpsCoords | null): void {
    // No shared GPS catalog — write only on this voyage point.
    if (target.key === 'fromPort') {
      this.etaStore.updateDraft({ fromGps: coords });
      return;
    }
    if (target.key === 'toPort') {
      this.etaStore.updateDraft({ toGps: coords });
      return;
    }
    this.etaStore.updateLeg(target.legId, { toGps: coords });
  }

  private async openGpsFloatWindow(
    target: EtaGpsTarget,
    lat: EtaGpsDmsDraft,
    lon: EtaGpsDmsDraft,
  ): Promise<void> {
    const api = window.electronAPI;
    if (!api?.openGpsFloat) return;
    await api.openGpsFloat({
      targetKey: target.key,
      legId: 'legId' in target ? target.legId : undefined,
      label: target.label,
      lat,
      lon,
    });
  }

  private applyGpsFloatClosed(payload: unknown): void {
    if (!payload || typeof payload !== 'object') return;
    const p = payload as {
      save?: boolean;
      clear?: boolean;
      targetKey?: string;
      lat?: { deg: string; min: string; sec: string; hemi: string };
      lon?: { deg: string; min: string; sec: string; hemi: string };
    };
    if (!p.save) return;

    const open = this.gpsPanel();
    if (!open) return;
    if (p.targetKey && open.target.key !== p.targetKey) return;

    if (p.clear) {
      this.writeGps(open.target, null);
      return;
    }

    if (!p.lat || !p.lon) return;
    const lat: EtaGpsDmsDraft = {
      deg: p.lat.deg,
      min: p.lat.min,
      sec: p.lat.sec,
      hemi: p.lat.hemi === 'S' ? 'S' : 'N',
    };
    const lon: EtaGpsDmsDraft = {
      deg: p.lon.deg,
      min: p.lon.min,
      sec: p.lon.sec,
      hemi: p.lon.hemi === 'W' ? 'W' : 'E',
    };
    const built = tryBuildEtaGpsCoordsFromDms(lat, lon);
    if (built) {
      this.writeGps(open.target, built);
      return;
    }
    this.toast.showError('Invalid GPS (lat ±90, lon ±180; minutes 0–59; .xx 00–99)');
  }

  private bindBrowserGpsActive(): (() => void) | null {
    const sync = () => {
      const active = document.visibilityState === 'visible' && document.hasFocus();
      this.gpsWindowActive.set(active);
      if (!active && this.gpsPanel()) this.commitGpsPanel();
    };
    window.addEventListener('focus', sync);
    window.addEventListener('blur', sync);
    document.addEventListener('visibilitychange', sync);
    sync();
    return () => {
      window.removeEventListener('focus', sync);
      window.removeEventListener('blur', sync);
      document.removeEventListener('visibilitychange', sync);
    };
  }

  protected isLastLeg(index: number): boolean {
    return index === this.draft().legs.length - 1;
  }

  protected newPlan(): void {
    this.etaStore.newDraft();
    this.toast.show('New voyage started', 'info');
  }

  protected startSave(): void {
    this.showLoadModal.set(false);
    this.showSaveModal.set(true);
  }

  protected openLoad(): void {
    this.showSaveModal.set(false);
    this.showLoadModal.set(true);
  }

  protected legEtaParts(legIndex: number) {
    const leg = this.calculation().legs[legIndex];
    const offset = this.legEtaUtcOffsetHours(legIndex);
    return etaLegEndParts(leg?.arrivalAtLegEndUtcMs ?? null, offset);
  }

  protected legEtaUtcOffsetHours(legIndex: number): number {
    const draft = this.draft();
    return resolveLegEtaUtcOffsetHours(
      draft.legs[legIndex] ?? { etaUtcOffsetHours: null },
      legIndex,
      draft.legs.length,
      draft.departureUtcOffsetHours,
      draft.arrivalUtcOffsetHours,
    );
  }

  protected stepLegEtaTz(legId: string, legIndex: number, delta: number): void {
    const draft = this.draft();
    const next = stepLegEtaUtcOffsetHours(
      this.legEtaUtcOffsetHours(legIndex),
      draft.departureUtcOffsetHours,
      draft.arrivalUtcOffsetHours,
      delta,
    );
    this.etaStore.updateLeg(legId, { etaUtcOffsetHours: next });
  }

  protected canStepLegEtaTz(legIndex: number, delta: number): boolean {
    const draft = this.draft();
    const range = legEtaUtcOffsetRange(draft.departureUtcOffsetHours, draft.arrivalUtcOffsetHours);
    if (range.length <= 1) return false;
    const current = this.legEtaUtcOffsetHours(legIndex);
    const idx = range.indexOf(current);
    if (idx < 0) return true;
    if (delta < 0) return idx > 0;
    if (delta > 0) return idx < range.length - 1;
    return false;
  }

  protected legEtaLabel(legIndex: number): string {
    return this.calculation().legs[legIndex]?.arrivalAtLegEndShortLabel ?? '—';
  }

  protected legEtaTitle(legIndex: number): string {
    return this.calculation().legs[legIndex]?.arrivalAtLegEndLabel ?? '';
  }

  protected trackLegId(_index: number, leg: { id: string }): string {
    return leg.id;
  }
}
