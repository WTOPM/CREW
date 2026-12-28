import { Component, computed, DestroyRef, effect, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ClickOutsideDirective } from '../../directives/click-outside.directive';
import type { PplanPassageSectionMeta } from '../../models/pplan-passage.meta';
import type { PplanPilotPickChoice } from '../../models/pplan-pilot-library.models';
import { acquireModalScrollLock, releaseModalScrollLock } from '../../utils/modal-scroll-lock.util';

@Component({
  selector: 'app-pplan-library-pick-modal',
  imports: [FormsModule, ClickOutsideDirective],
  templateUrl: './pplan-library-pick-modal.component.html',
  styleUrl: './pplan-library-pick-modal.component.css',
})
export class PplanLibraryPickModalComponent {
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
  readonly meta = input<PplanPassageSectionMeta | null>(null);
  readonly choices = input<PplanPilotPickChoice[]>([]);
  readonly atCap = input(false);
  readonly depLabel = input('');
  readonly arrLabel = input('');

  readonly closed = output<void>();
  readonly apply = output<PplanPilotPickChoice>();

  protected readonly filter = signal('');

  protected readonly filtered = computed(() => {
    const q = this.filter().trim().toLowerCase();
    const rows = this.choices();
    if (!q) return rows;
    return rows.filter((row) =>
      [row.portName, row.summary, row.detail, row.cite].join(' ').toLowerCase().includes(q),
    );
  });

  protected onClose(): void {
    this.closed.emit();
  }
}
