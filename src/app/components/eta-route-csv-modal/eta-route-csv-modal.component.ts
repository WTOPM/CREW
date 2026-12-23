import {
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ClickOutsideDirective } from '../../directives/click-outside.directive';
import { EtaStore } from '../../services/eta.store';
import { StorageService } from '../../services/storage.service';
import { ToastService } from '../../services/toast.service';
import {
  computeBoundLegDistancesNm,
  etaRouteCsvDdmParts,
  etaRouteCsvPointCoords,
} from '../../utils/eta-route-csv.util';
import { type EtaGpsCoords, type EtaGpsDmsDraft } from '../../utils/eta-gps.util';
import { formatEtaRouteIdentity } from '../../utils/eta-route-identity.util';

@Component({
  selector: 'app-eta-route-csv-modal',
  imports: [ClickOutsideDirective, FormsModule],
  templateUrl: './eta-route-csv-modal.component.html',
  styleUrl: './eta-route-csv-modal.component.css',
})
export class EtaRouteCsvModalComponent {
  readonly open = input(false);
  /** When set on open, scroll/highlight this CSV index. */
  readonly focusCsvIndex = input<number | null>(null);
  readonly close = output<void>();

  private readonly storage = inject(StorageService);
  private readonly etaStore = inject(EtaStore);
  private readonly toast = inject(ToastService);

  private readonly tableWrap = viewChild<ElementRef<HTMLElement>>('csvTableWrap');

  protected readonly route = computed(() => this.storage.etaLibrary().importedRoute);
  protected readonly draft = computed(() => this.storage.etaLibrary().draft);

  protected readonly routeIdentityTitle = computed(() => {
    const d = this.draft();
    return formatEtaRouteIdentity(d) || this.route()?.sourceName || 'Route CSV';
  });

  protected onRouteFolder(value: string): void {
    this.etaStore.updateRouteIdentity({ routeFolder: value });
  }

  protected onRouteNo(value: string): void {
    this.etaStore.updateRouteIdentity({ routeNo: value });
  }

  protected onRouteName(value: string): void {
    this.etaStore.updateRouteIdentity({ routeName: value });
  }

  protected readonly activeLegId = signal<string | null>(null);
  protected readonly highlightCsvIndex = signal<number | null>(null);
  protected readonly applying = signal(false);

  protected readonly targets = computed(() => {
    const draft = this.draft();
    const bindings = this.route()?.bindings ?? [];
    const byLeg = new Map(bindings.map((b) => [b.legId, b.csvIndex]));
    const last = draft.legs.length - 1;
    return draft.legs.map((leg, i) => ({
      legId: leg.id,
      legNo: i + 1,
      label:
        i === last
          ? draft.toPort.trim() || 'Arrival'
          : leg.toLabel.trim() || `Waypoint ${i + 1}`,
      csvIndex: byLeg.get(leg.id) ?? null,
    }));
  });

  protected readonly distancePreview = computed(() => {
    const route = this.route();
    if (!route) return new Map<string, number>();
    const rows = computeBoundLegDistancesNm(
      this.draft().legs.map((l) => l.id),
      route.bindings,
      route.points,
    );
    return new Map(rows.map((r) => [r.legId, r.distanceNm]));
  });

  constructor() {
    effect(() => {
      if (!this.open()) {
        this.activeLegId.set(null);
        this.highlightCsvIndex.set(null);
        return;
      }
      const focus = this.focusCsvIndex();
      if (focus != null && focus > 0) {
        this.highlightCsvIndex.set(focus);
        this.scrollToCsvIndex(focus);
      }
      const targets = this.targets();
      if (!this.activeLegId() && targets.length) {
        const unbound = targets.find((t) => t.csvIndex == null);
        this.activeLegId.set((unbound ?? targets[0]!).legId);
      }
    });
  }

  protected onClose(): void {
    this.close.emit();
  }

  protected selectTarget(legId: string): void {
    this.activeLegId.set(legId);
    const bound = this.targets().find((t) => t.legId === legId)?.csvIndex ?? null;
    this.highlightCsvIndex.set(bound);
  }

  /** Add an ETA leg and select the first unbound slot for CSV assign. */
  protected addLegForAssign(): void {
    this.etaStore.addLeg();
    const unbound = this.targets().find((t) => t.csvIndex == null);
    if (unbound) {
      this.activeLegId.set(unbound.legId);
      this.highlightCsvIndex.set(null);
    }
    this.toast.show('New leg added — click a CSV row to bind', 'info');
  }

  protected clearBinding(legId: string, event: Event): void {
    event.stopPropagation();
    this.etaStore.clearRouteCsvBinding(legId);
    if (this.activeLegId() === legId) this.highlightCsvIndex.set(null);
  }

  protected onCsvRowClick(csvIndex: number): void {
    const legId = this.activeLegId();
    if (!legId) {
      this.toast.show('Select an ETA target on the left first', 'info');
      return;
    }
    const result = this.etaStore.setRouteCsvBinding(legId, csvIndex);
    if (!result.ok) {
      this.toast.showError(result.reason);
      return;
    }
    this.highlightCsvIndex.set(csvIndex);
    // Advance to next unbound target
    const next = this.targets().find((t) => t.legId !== legId && t.csvIndex == null);
    if (next) this.activeLegId.set(next.legId);
  }

  protected latParts(lat: number | null): EtaGpsDmsDraft | null {
    return etaRouteCsvDdmParts(lat, 'lat');
  }

  protected lonParts(lon: number | null): EtaGpsDmsDraft | null {
    return etaRouteCsvDdmParts(lon, 'lon');
  }

  protected formatCourse(course: number | null): string {
    if (course == null || !Number.isFinite(course)) return '';
    return course.toFixed(1).padStart(5, '0') + '°';
  }

  protected formatNmCell(nm: number): string {
    if (!nm) return '';
    // Keep CSV precision in the table; Apply rounds sums to tenths.
    const t = Math.round(nm * 1000) / 1000;
    return Number.isInteger(t) ? String(t) : String(t);
  }

  protected previewNm(legId: string): string {
    const n = this.distancePreview().get(legId);
    if (n == null) return '—';
    return n.toFixed(1);
  }

  protected isBoundCsv(csvIndex: number): boolean {
    return (this.route()?.bindings ?? []).some((b) => b.csvIndex === csvIndex);
  }

  protected apply(): void {
    const route = this.route();
    if (!route?.bindings.length) {
      this.toast.show('Bind at least one CSV point to an ETA leg', 'info');
      return;
    }
    if (this.applying()) return;
    this.applying.set(true);
    try {
      // Coords always from the imported CSV (no catalog / no replace prompt).
      const gpsUpdates = new Map<string, EtaGpsCoords | null>();
      for (const binding of route.bindings) {
        const point = route.points.find((p) => p.index === binding.csvIndex);
        if (!point) continue;
        const csvCoords = etaRouteCsvPointCoords(point);
        if (csvCoords) gpsUpdates.set(binding.legId, csvCoords);
      }

      // Departure FROM ← CSV #1 when present.
      const startPoint = route.points.find((p) => p.index === 1) ?? route.points[0];
      const start = startPoint ? etaRouteCsvPointCoords(startPoint) : null;
      if (start) this.etaStore.updateDraft({ fromGps: start });

      const { distancesApplied } = this.etaStore.applyRouteCsvBindings(gpsUpdates);
      this.toast.show(
        `Applied ${distancesApplied} distance(s)` +
          (gpsUpdates.size ? ` · coords from CSV ${gpsUpdates.size}` : ''),
        'success',
      );
      this.onClose();
    } finally {
      this.applying.set(false);
    }
  }

  protected clearRoute(): void {
    this.etaStore.clearImportedRoute();
    this.onClose();
  }

  private async scrollToCsvIndex(index: number): Promise<void> {
    await Promise.resolve();
    const host = this.tableWrap()?.nativeElement;
    if (!host) return;
    const row = host.querySelector(`[data-csv-index="${index}"]`) as HTMLElement | null;
    row?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }
}
