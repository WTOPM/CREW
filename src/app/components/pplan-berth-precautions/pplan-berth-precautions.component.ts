import { Component, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  PPLAN_BERTH_NA,
  PPLAN_BERTH_VALUE_KEYS,
  PPLAN_BERTH_VALUE_LABELS,
  pplanBerthChoices,
  type PplanBerthListId,
  type PplanBerthOptionLists,
  type PplanBerthPrecautions,
  type PplanBerthValueKey,
} from '../../utils/pplan-berth-precautions.util';

@Component({
  selector: 'app-pplan-berth-precautions',
  imports: [FormsModule],
  templateUrl: './pplan-berth-precautions.component.html',
  styleUrl: './pplan-berth-precautions.component.css',
})
export class PplanBerthPrecautionsComponent {
  readonly precautions = input.required<PplanBerthPrecautions>();
  readonly lists = input.required<PplanBerthOptionLists>();

  readonly patchValue = output<{ key: PplanBerthValueKey; value: string }>();
  readonly patchExtra = output<{ index: number; key: 'label' | 'value'; value: string }>();
  readonly saveOption = output<{ listId: PplanBerthListId; value: string }>();
  readonly removeOption = output<{ listId: PplanBerthListId; value: string }>();

  protected readonly valueKeys = PPLAN_BERTH_VALUE_KEYS;
  protected readonly labels = PPLAN_BERTH_VALUE_LABELS;
  protected readonly na = PPLAN_BERTH_NA;

  protected choices(listId: PplanBerthListId, current: string): string[] {
    return pplanBerthChoices(this.lists()[listId], current);
  }

  protected canSave(listId: PplanBerthListId, current: string): boolean {
    const value = current.trim();
    if (!value || value.toLowerCase() === PPLAN_BERTH_NA.toLowerCase()) return false;
    return !this.lists()[listId].some((item) => item.toLowerCase() === value.toLowerCase());
  }

  protected canRemove(listId: PplanBerthListId, current: string): boolean {
    const value = current.trim();
    if (!value || value.toLowerCase() === PPLAN_BERTH_NA.toLowerCase()) return false;
    return this.lists()[listId].some((item) => item.toLowerCase() === value.toLowerCase());
  }

  protected onBlurValue(key: PplanBerthValueKey, value: string): void {
    if (!value.trim()) this.patchValue.emit({ key, value: PPLAN_BERTH_NA });
  }

  protected onBlurExtra(index: number, key: 'label' | 'value', value: string): void {
    if (!value.trim()) this.patchExtra.emit({ index, key, value: '' });
  }
}
