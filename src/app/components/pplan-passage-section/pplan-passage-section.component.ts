import { Component, computed, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DecimalStepDirective } from '../../directives/decimal-step.directive';
import type { PplanPassageSectionMeta } from '../../models/pplan-passage.meta';
import type { PplanReportingWaypointChoice } from '../../utils/pplan-reporting-position.util';
import { PplanWaypointPickComponent } from '../pplan-waypoint-pick/pplan-waypoint-pick.component';

/** Voyage table row — column keys from section meta. */
export type PplanPassageRowView = Record<string, string>;

export interface PplanPassageCatalogView extends PplanPassageRowView {
  id: string;
  nearPort: string;
  label: string;
}

@Component({
  selector: 'app-pplan-passage-section',
  imports: [FormsModule, DecimalStepDirective, PplanWaypointPickComponent],
  templateUrl: './pplan-passage-section.component.html',
  styleUrl: './pplan-passage-section.component.css',
})
export class PplanPassageSectionComponent {
  readonly meta = input.required<PplanPassageSectionMeta>();
  readonly rows = input.required<PplanPassageRowView[]>();
  readonly minBridgeClearance = input('');
  readonly showMinClearance = input(false);
  readonly waypointChoices = input<PplanReportingWaypointChoice[]>([]);

  readonly addRow = output<void>();
  readonly removeRow = output<number>();
  readonly patchRow = output<{ index: number; key: string; value: string }>();
  readonly saveRowToCatalog = output<number>();

  protected readonly atCap = computed(() => this.rows().length >= this.meta().maxRows);

  protected isClearance(key: string): boolean {
    return key === 'verticalClearance' || key === 'horizontalClearance';
  }

  protected isReportingPosition(key: string): boolean {
    return this.meta().id === 'reporting' && key === 'position';
  }

  protected channelMissing(row: PplanPassageRowView, key: string): boolean {
    return this.meta().id === 'reporting' && key === 'vhfChannel' && !(row[key] || '').trim();
  }

  protected onCell(index: number, key: string, value: string): void {
    this.patchRow.emit({ index, key, value });
  }
}
