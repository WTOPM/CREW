import { Component, computed, DestroyRef, effect, inject, input, linkedSignal, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ClickOutsideDirective } from '../../directives/click-outside.directive';
import { DecimalStepDirective } from '../../directives/decimal-step.directive';
import type { ShipInfo } from '../../models/crew.models';
import { shipFieldUpdatedMessage } from '../../models/crew.models';
import type { PplanVesselSettings } from '../../models/pplan.models';
import { PplanStore } from '../../services/pplan.store';
import { StorageService } from '../../services/storage.service';
import { acquireModalScrollLock, releaseModalScrollLock } from '../../utils/modal-scroll-lock.util';
import { ShipSpeedsModalComponent } from '../ship-speeds-modal/ship-speeds-modal.component';

@Component({
  selector: 'app-pplan-settings-modal',
  imports: [FormsModule, ClickOutsideDirective, DecimalStepDirective, ShipSpeedsModalComponent],
  templateUrl: './pplan-settings-modal.component.html',
  styleUrl: './pplan-settings-modal.component.css',
})
export class PplanSettingsModalComponent {
  private readonly storage = inject(StorageService);
  private readonly pplanStore = inject(PplanStore);
  private readonly destroyRef = inject(DestroyRef);

  readonly open = input(false);

  constructor() {
    let locked = false;
    effect(() => {
      const open = this.open();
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
  readonly closed = output<void>();

  protected readonly vessel = computed(() => this.storage.pplanLibrary().vessel);
  /** Reset working copy whenever the modal opens or vessel settings change. */
  protected readonly draft = linkedSignal(() => {
    void this.open();
    return { ...this.vessel() };
  });
  protected readonly shipSpeedsOpen = signal(false);
  protected readonly ship = this.storage.ship;

  protected onClose(): void {
    this.shipSpeedsOpen.set(false);
    this.closed.emit();
  }

  /**
   * Ship speeds sits outside this modal, so clicks inside it count as "outside".
   * While it is open, those clicks are handled by Ship speeds itself.
   */
  protected onBackdropClose(): void {
    if (this.shipSpeedsOpen()) return;
    this.closed.emit();
  }

  protected save(): void {
    const d = this.draft();
    this.pplanStore.updateVessel({
      loaM: d.loaM,
      breadthM: d.breadthM,
      lbpM: d.lbpM,
      aftDraftToHighestM: d.aftDraftToHighestM,
      fwAllowanceMm: d.fwAllowanceMm,
      positionFixingOpenSeaMin: d.positionFixingOpenSeaMin,
      positionFixingCoastalMin: d.positionFixingCoastalMin,
      positionFixingPilotageMin: d.positionFixingPilotageMin,
    });
    this.closed.emit();
  }

  protected patch(partial: Partial<PplanVesselSettings>): void {
    this.draft.update((v) => ({ ...v, ...partial }));
  }

  protected onShipField(
    field: keyof Pick<ShipInfo, 'heightKeelToMastTop' | 'mouldedDepth'>,
    value: string,
  ): void {
    if (this.ship()[field] === value) return;
    this.storage.updateShip({ [field]: value }, 'memory', shipFieldUpdatedMessage(field));
  }
}
