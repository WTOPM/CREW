import { Component, DestroyRef, effect, ElementRef, inject, input, output, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ClickOutsideDirective } from '../../directives/click-outside.directive';
import { DecimalStepDirective } from '../../directives/decimal-step.directive';
import type { ShipSpeedOrderId } from '../../models/ship-speeds.models';
import {
  SHIP_SPEED_ORDER_IDS,
  shipSpeedOrderUsesFo,
  shipSpeedTableFilledCount,
} from '../../models/ship-speeds.models';
import { StorageService } from '../../services/storage.service';
import { acquireModalScrollLock, releaseModalScrollLock } from '../../utils/modal-scroll-lock.util';
import { resolvedFoMtHForRpm } from '../../utils/ship-fo-curve.util';

@Component({
  selector: 'app-ship-speeds-modal',
  imports: [FormsModule, ClickOutsideDirective, DecimalStepDirective],
  templateUrl: './ship-speeds-modal.component.html',
  styleUrl: './ship-speeds-modal.component.css',
})
export class ShipSpeedsModalComponent {
  readonly open = input(false);
  readonly close = output<void>();

  private readonly storage = inject(StorageService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly modal = viewChild<ElementRef<HTMLElement>>('speedsModal');

  protected readonly rows = () =>
    this.storage.shipSpeeds().filter((row) =>
      (SHIP_SPEED_ORDER_IDS as readonly string[]).includes(row.id),
    );
  protected readonly foCurve = this.storage.shipFoCurve;
  protected readonly orderCount = SHIP_SPEED_ORDER_IDS.length;
  protected readonly saving = signal(false);

  /** Speeds + FO curve as they were when this opening started. */
  private openedFingerprint = '';
  private wasOpen = false;

  constructor() {
    let locked = false;
    effect(() => {
      const open = this.open();
      if (open && !this.wasOpen) {
        this.openedFingerprint = this.storage.shipSpeedsFingerprint();
      }
      this.wasOpen = open;
      if (open && !locked) {
        acquireModalScrollLock();
        locked = true;
      } else if (!open && locked) {
        releaseModalScrollLock();
        locked = false;
      }
    });
    this.destroyRef.onDestroy(() => {
      if (locked) releaseModalScrollLock();
    });
  }

  protected filledCount(): number {
    return shipSpeedTableFilledCount(this.rows());
  }

  protected usesFo(id: string): boolean {
    return shipSpeedOrderUsesFo(id);
  }

  protected async onClose(): Promise<void> {
    if (this.saving()) return;
    this.saving.set(true);
    try {
      await this.commitVisibleInputs();
      await this.storage.saveShipSpeedsIfChanged(this.openedFingerprint);
    } finally {
      this.saving.set(false);
      this.close.emit();
    }
  }

  protected onRpmChange(id: ShipSpeedOrderId, value: string): void {
    const cur = this.storage.shipSpeeds().find((r) => r.id === id)?.rpm ?? '';
    if (cur === value) return;
    this.storage.updateShipSpeedRow(id, { rpm: value });
  }

  protected onSpeedChange(id: ShipSpeedOrderId, value: string): void {
    const cur = this.storage.shipSpeeds().find((r) => r.id === id)?.speedKn ?? '';
    if (cur === value) return;
    this.storage.updateShipSpeedRow(id, { speedKn: value });
  }

  protected onFoChange(id: ShipSpeedOrderId, value: string): void {
    const cur = this.storage.shipSpeeds().find((r) => r.id === id)?.foMtH ?? '';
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

  protected foPlaceholder(rpm: string, typedFo: string): string {
    const hit = resolvedFoMtHForRpm(this.rows(), this.foCurve(), rpm, typedFo);
    return hit.foMtH || '—';
  }

  protected addFoRow(): void {
    this.storage.addShipFoCurveRow();
  }

  protected onFoCurveRpm(id: string, value: string): void {
    const cur = this.foCurve().find((r) => r.id === id)?.rpm ?? '';
    if (cur === value) return;
    this.storage.updateShipFoCurveRow(id, { rpm: value });
  }

  protected onFoCurveFo(id: string, value: string): void {
    const cur = this.foCurve().find((r) => r.id === id)?.foMtH ?? '';
    if (cur === value) return;
    this.storage.updateShipFoCurveRow(id, { foMtH: value });
  }

  protected removeFoRow(id: string): void {
    this.storage.removeShipFoCurveRow(id);
  }

  /** Pull the focused cell into the store before comparing with the open snapshot. */
  private async commitVisibleInputs(): Promise<void> {
    const active = document.activeElement;
    if (active instanceof HTMLElement) active.blur();
    await new Promise<void>((resolve) => setTimeout(resolve, 0));

    const root = this.modal()?.nativeElement;
    if (!root) return;

    for (const input of root.querySelectorAll<HTMLInputElement>('input[data-speed-id]')) {
      const id = input.dataset['speedId'] as ShipSpeedOrderId | undefined;
      const field = input.dataset['speedField'];
      if (!id || !field) continue;
      const value = input.value.trim();
      if (field === 'rpm') this.onRpmChange(id, value);
      else if (field === 'speedKn') this.onSpeedChange(id, value);
      else if (field === 'foMtH') this.onFoChange(id, value);
    }

    for (const input of root.querySelectorAll<HTMLInputElement>('input[data-fo-id]')) {
      const id = input.dataset['foId'];
      const field = input.dataset['foField'];
      if (!id || !field) continue;
      const value = input.value.trim();
      if (field === 'rpm') this.onFoCurveRpm(id, value);
      else if (field === 'foMtH') this.onFoCurveFo(id, value);
    }
  }
}
