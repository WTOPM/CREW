import { Component, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  PPLAN_ENVIRONMENTAL_ROW_CAP,
  type PplanEnvironmental,
  type PplanEnvironmentalRow,
  type PplanEnvironmentalZone,
} from '../../utils/pplan-environmental.util';

@Component({
  selector: 'app-pplan-environmental',
  imports: [FormsModule],
  templateUrl: './pplan-environmental.component.html',
  styleUrl: './pplan-environmental.component.css',
})
export class PplanEnvironmentalComponent {
  readonly block = input.required<PplanEnvironmental>();
  readonly zones = input.required<PplanEnvironmentalZone[]>();

  readonly addRow = output<void>();
  readonly removeRow = output<number>();
  readonly selectZone = output<{ index: number; zoneId: string }>();
  readonly patchRow = output<{ index: number; patch: Partial<PplanEnvironmentalRow> }>();
  readonly patchFlag = output<{ key: 'chEngAdvised' | 'routeConsidersProtection'; value: boolean }>();
  readonly patchMeasure = output<{ index: number; value: string }>();
  readonly fillMeasures = output<void>();
  readonly saveZone = output<{ name: string; annexI: boolean; annexV: boolean; annexVI: boolean }>();
  readonly removeZone = output<string>();

  protected readonly cap = PPLAN_ENVIRONMENTAL_ROW_CAP;
  protected readonly newName = signal('');
  protected readonly newAnnexI = signal(false);
  protected readonly newAnnexV = signal(false);
  protected readonly newAnnexVI = signal(false);

  protected canAddRow(): boolean {
    return this.block().rows.length < this.cap;
  }

  protected canSaveZone(): boolean {
    const name = this.newName().trim();
    if (!name) return false;
    return !this.zones().some((zone) => zone.name.toLowerCase() === name.toLowerCase());
  }

  protected onSaveZone(): void {
    if (!this.canSaveZone()) return;
    this.saveZone.emit({
      name: this.newName().trim(),
      annexI: this.newAnnexI(),
      annexV: this.newAnnexV(),
      annexVI: this.newAnnexVI(),
    });
    this.newName.set('');
    this.newAnnexI.set(false);
    this.newAnnexV.set(false);
    this.newAnnexVI.set(false);
  }

  protected kindLabel(zone: PplanEnvironmentalZone): string {
    if (zone.kind === 'special') return 'Special Area';
    if (zone.kind === 'pssa') return 'PSSA';
    return 'Added';
  }
}
