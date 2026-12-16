import { Component, inject, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ClickOutsideDirective } from '../../directives/click-outside.directive';
import type { ShipSpeedOrderId } from '../../models/ship-speeds.models';
import {
  SHIP_SPEED_ORDER_IDS,
  shipSpeedTableFilledCount,
} from '../../models/ship-speeds.models';
import { StorageService } from '../../services/storage.service';

@Component({
  selector: 'app-ship-speeds-modal',
  imports: [FormsModule, ClickOutsideDirective],
  templateUrl: './ship-speeds-modal.component.html',
  styleUrl: './ship-speeds-modal.component.css',
})
export class ShipSpeedsModalComponent {
  readonly open = input(false);
  readonly close = output<void>();

  private readonly storage = inject(StorageService);

  protected readonly rows = this.storage.shipSpeeds;
  protected readonly orderCount = SHIP_SPEED_ORDER_IDS.length;

  protected filledCount(): number {
    return shipSpeedTableFilledCount(this.rows());
  }

  protected onClose(): void {
    this.close.emit();
  }

  protected onRpmChange(id: ShipSpeedOrderId, value: string): void {
    const cur = this.rows().find((r) => r.id === id)?.rpm ?? '';
    if (cur === value) return;
    this.storage.updateShipSpeedRow(id, { rpm: value });
  }

  protected onSpeedChange(id: ShipSpeedOrderId, value: string): void {
    const cur = this.rows().find((r) => r.id === id)?.speedKn ?? '';
    if (cur === value) return;
    this.storage.updateShipSpeedRow(id, { speedKn: value });
  }

  protected onFoChange(id: ShipSpeedOrderId, value: string): void {
    const cur = this.rows().find((r) => r.id === id)?.foMtH ?? '';
    if (cur === value) return;
    this.storage.updateShipSpeedRow(id, { foMtH: value });
  }

  protected onRpmBlur(id: ShipSpeedOrderId, event: Event): void {
    const input = event.target as HTMLInputElement;
    const next = input.value.trim();
    if (input.value !== next) input.value = next;
    this.onRpmChange(id, next);
  }

  protected onSpeedBlur(id: ShipSpeedOrderId, event: Event): void {
    const input = event.target as HTMLInputElement;
    const next = input.value.trim();
    if (input.value !== next) input.value = next;
    this.onSpeedChange(id, next);
  }

  protected onFoBlur(id: ShipSpeedOrderId, event: Event): void {
    const input = event.target as HTMLInputElement;
    const next = input.value.trim();
    if (input.value !== next) input.value = next;
    this.onFoChange(id, next);
  }
}
