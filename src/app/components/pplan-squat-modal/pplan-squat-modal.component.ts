import { Component, computed, DestroyRef, effect, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ClickOutsideDirective } from '../../directives/click-outside.directive';
import { DecimalStepDirective } from '../../directives/decimal-step.directive';
import {
  PPLAN_UKC_LEGS,
  PPLAN_UKC_LEG_LABELS,
  type PplanUkcLeg,
} from '../../models/pplan.models';
import { StorageService } from '../../services/storage.service';
import { acquireModalScrollLock, releaseModalScrollLock } from '../../utils/modal-scroll-lock.util';
import {
  buildPplanSquat,
  buildPplanSquatTable,
  buildPplanSquatTrial,
  PPLAN_SQUAT_WATER_LABELS,
} from '../../utils/pplan-squat.util';

@Component({
  selector: 'app-pplan-squat-modal',
  imports: [FormsModule, ClickOutsideDirective, DecimalStepDirective],
  templateUrl: './pplan-squat-modal.component.html',
  styleUrl: './pplan-squat-modal.component.css',
})
export class PplanSquatModalComponent {
  private readonly storage = inject(StorageService);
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

  protected readonly legs = PPLAN_UKC_LEGS;
  protected readonly legLabels = PPLAN_UKC_LEG_LABELS;
  protected readonly waterLabels = PPLAN_SQUAT_WATER_LABELS;
  protected readonly trialSpeedKn = signal('');
  protected readonly trialDensityLeg = signal<PplanUkcLeg>('sea');

  protected readonly squat = computed(() => {
    const lib = this.storage.pplanLibrary();
    return buildPplanSquat({
      vessel: lib.vessel,
      ukc: lib.draft.ukc,
      draftMidM: lib.draft.loading.draftMidM,
      speeds: this.storage.shipSpeeds(),
    });
  });

  protected readonly trial = computed(() => {
    const lib = this.storage.pplanLibrary();
    return buildPplanSquatTrial({
      vessel: lib.vessel,
      ukc: lib.draft.ukc,
      draftMidM: lib.draft.loading.draftMidM,
      speedKn: this.trialSpeedKn(),
      densityLeg: this.trialDensityLeg(),
    });
  });

  protected readonly table = computed(() => {
    const lib = this.storage.pplanLibrary();
    return buildPplanSquatTable({
      vessel: lib.vessel,
      ukc: lib.draft.ukc,
      draftMidM: lib.draft.loading.draftMidM,
      speeds: this.storage.shipSpeeds(),
    });
  });

  protected slot(value: string, symbol: string): string {
    return value.trim() || symbol;
  }

  protected onClose(): void {
    this.closed.emit();
  }

  protected onTrialSpeed(value: string): void {
    this.trialSpeedKn.set(value);
  }

  protected onTrialDensity(value: string): void {
    if (value === 'dep' || value === 'sea' || value === 'arr') this.trialDensityLeg.set(value);
  }
}
