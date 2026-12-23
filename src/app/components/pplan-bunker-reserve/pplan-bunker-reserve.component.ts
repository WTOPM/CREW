import { Component, computed, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DecimalStepDirective } from '../../directives/decimal-step.directive';
import type { PplanBunkerReserve } from '../../models/pplan.models';
import { PplanStore } from '../../services/pplan.store';
import { StorageService } from '../../services/storage.service';
import { ToastService } from '../../services/toast.service';
import {
  bunkerColumnTotal,
  calcPplanBunkerReserve,
} from '../../utils/pplan-bunker-reserve.util';

@Component({
  selector: 'app-pplan-bunker-reserve',
  imports: [FormsModule, DecimalStepDirective],
  templateUrl: './pplan-bunker-reserve.component.html',
  styleUrl: './pplan-bunker-reserve.component.css',
})
export class PplanBunkerReserveComponent {
  private readonly storage = inject(StorageService);
  private readonly pplanStore = inject(PplanStore);
  private readonly toast = inject(ToastService);

  protected readonly bunker = computed(() => this.storage.pplanLibrary().draft.bunkerReserve);

  protected readonly preview = computed(() =>
    calcPplanBunkerReserve({
      eta: this.storage.etaLibrary().draft,
      speeds: this.storage.shipSpeeds(),
      curve: this.storage.shipFoCurve(),
      ukc: this.storage.pplanLibrary().draft.ukc,
      bunker: this.bunker(),
    }),
  );

  protected readonly totalHs = computed(() =>
    bunkerColumnTotal(this.bunker().requiredHs, this.bunker().reserveHs),
  );
  protected readonly totalLs = computed(() =>
    bunkerColumnTotal(this.bunker().requiredLs, this.bunker().reserveLs),
  );

  protected patch(partial: Partial<PplanBunkerReserve>): void {
    this.pplanStore.updateBunkerReserve(partial);
  }

  protected recalc(): void {
    if (!this.pplanStore.recalcBunkerReserve()) {
      this.toast.showError(
        'Need ETA passage hours and FO consumption (Ship speeds / RPM curve)',
      );
      return;
    }
    this.toast.show('§1.2 bunkers recalculated', 'success');
  }
}
