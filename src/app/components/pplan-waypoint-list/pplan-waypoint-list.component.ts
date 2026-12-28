import { Component, computed, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DecimalStepDirective } from '../../directives/decimal-step.directive';
import {
  computePplanVisibleWaypoints,
  pplanWaypointListTotals,
  type PplanWaypointListState,
  type PplanWaypointRow,
  type PplanWaypointVisibleRow,
} from '../../utils/pplan-waypoint-list.util';
import { formatPplanUkcLatLon } from '../../utils/pplan-ukc-format.util';
import { PPLAN_VOYAGE_WP_MAX_ROWS } from '../../utils/pplan-voyage-docx.util';

@Component({
  selector: 'app-pplan-waypoint-list',
  imports: [FormsModule, DecimalStepDirective],
  templateUrl: './pplan-waypoint-list.component.html',
  styleUrl: './pplan-waypoint-list.component.css',
})
export class PplanWaypointListComponent {
  readonly list = input.required<PplanWaypointListState>();
  readonly etaCsvCount = input(0);
  readonly autoFill = input<Record<string, { ukc: string; fixingMethod: string; fixIntervalMin: string }>>(
    {},
  );

  readonly syncFromEta = output<void>();
  readonly toggleHidden = output<{ id: string; hidden: boolean }>();
  readonly patchRow = output<{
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
  }>();

  protected readonly showHidden = signal(true);
  protected readonly wordMax = PPLAN_VOYAGE_WP_MAX_ROWS;

  protected readonly totals = computed(() => pplanWaypointListTotals(this.list().rows));

  protected readonly visibleRows = computed(() =>
    computePplanVisibleWaypoints(this.list().rows),
  );

  protected readonly displayRows = computed(() => {
    const all = this.list().rows;
    const visibleById = new Map(this.visibleRows().map((r) => [r.id, r]));
    const showHidden = this.showHidden();
    const out: Array<{
      row: PplanWaypointRow;
      vis: PplanWaypointVisibleRow | null;
    }> = [];
    for (const row of all) {
      if (row.hidden && !showHidden) continue;
      out.push({ row, vis: visibleById.get(row.id) ?? null });
    }
    return out;
  });

  protected filled(
    row: PplanWaypointRow,
    field: 'ukc' | 'fixingMethod' | 'fixIntervalMin',
  ): string {
    return row[field].trim() || this.autoFill()[row.id]?.[field] || '';
  }

  protected formatCoord(lat: number | null, lon: number | null): { lat: string; lon: string } {
    if (lat == null || lon == null) return { lat: '', lon: '' };
    return formatPplanUkcLatLon({ lat, lon });
  }

  protected onLat(id: string, raw: string): void {
    const n = Number(String(raw).trim().replace(',', '.'));
    this.patchRow.emit({
      id,
      partial: { lat: raw.trim() === '' || !Number.isFinite(n) ? null : n },
    });
  }

  protected onLon(id: string, raw: string): void {
    const n = Number(String(raw).trim().replace(',', '.'));
    this.patchRow.emit({
      id,
      partial: { lon: raw.trim() === '' || !Number.isFinite(n) ? null : n },
    });
  }

  protected onCourse(id: string, raw: string): void {
    const n = Number(String(raw).trim().replace(',', '.'));
    this.patchRow.emit({
      id,
      partial: { course: raw.trim() === '' || !Number.isFinite(n) ? null : n },
    });
  }

  protected onDistance(id: string, raw: string): void {
    const trimmed = String(raw).trim();
    if (!trimmed) {
      this.patchRow.emit({ id, partial: { distanceOverrideNm: null } });
      return;
    }
    const n = Number(trimmed.replace(',', '.'));
    this.patchRow.emit({
      id,
      partial: { distanceOverrideNm: Number.isFinite(n) ? n : null },
    });
  }

  protected onText(
    id: string,
    field: 'name' | 'ukc' | 'fixingMethod' | 'fixIntervalMin',
    value: string,
  ): void {
    this.patchRow.emit({ id, partial: { [field]: value } });
  }
}
