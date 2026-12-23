import { Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ClickOutsideDirective } from '../../directives/click-outside.directive';
import type { AppSnapshotEntry } from '../../models/app-snapshot.models';
import type { PplanArchiveEntry } from '../../models/pplan.models';
import { AppSnapshotArchiveService } from '../../services/app-snapshot-archive.service';
import { ConfirmDialogService } from '../../services/confirm-dialog.service';
import { PplanStore } from '../../services/pplan.store';
import { StorageService } from '../../services/storage.service';
import { ToastService } from '../../services/toast.service';
import { appSnapshotListTitle } from '../../utils/app-snapshot.util';

const CURRENT_STATE = '__current__';

@Component({
  selector: 'app-pplan-archive-modals',
  imports: [FormsModule, ClickOutsideDirective],
  templateUrl: './pplan-archive-modals.component.html',
  styleUrl: './pplan-archive-modals.component.css',
})
export class PplanArchiveModalsComponent {
  private readonly storage = inject(StorageService);
  private readonly pplanStore = inject(PplanStore);
  private readonly archive = inject(AppSnapshotArchiveService);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly toast = inject(ToastService);

  readonly showSave = input(false);
  readonly showLoad = input(false);
  readonly closeSave = output<void>();
  readonly closeLoad = output<void>();

  protected readonly saveSnapshotId = signal('');
  protected readonly loadSearch = signal('');
  protected readonly saving = signal(false);

  protected readonly snapshots = computed(() => this.archive.entriesNewestFirst());

  protected readonly hasAnyPlans = computed(
    () => (this.storage.pplanLibrary().archives ?? []).length > 0,
  );

  protected readonly savedPlans = computed(() => {
    const q = this.loadSearch().trim().toLowerCase();
    const list = [...(this.storage.pplanLibrary().archives ?? [])];
    if (!q) return list;
    return list.filter((plan) => this.planMatches(plan, q));
  });

  constructor() {
    effect(() => {
      if (!this.showSave()) return;
      untracked(() => {
        const loaded = this.archive.loaded()?.id;
        const match = this.archive.findByCurrentVoyageKey()?.id;
        this.saveSnapshotId.set(loaded || match || CURRENT_STATE);
      });
    });
    effect(() => {
      if (this.showLoad()) untracked(() => this.loadSearch.set(''));
    });
  }

  protected snapshotTitle(entry: AppSnapshotEntry): string {
    return appSnapshotListTitle(entry);
  }

  protected planTitle(plan: PplanArchiveEntry): string {
    const parts = [plan.portName, plan.voyageNumber ? `Voy ${plan.voyageNumber}` : '', plan.arrivalDate]
      .map((v) => v.trim())
      .filter(Boolean);
    return parts.join(' · ') || plan.snapshotTitle || 'P.PLAN';
  }

  protected onCloseSave(): void {
    this.closeSave.emit();
  }

  protected onCloseLoad(): void {
    this.closeLoad.emit();
  }

  protected async confirmSave(): Promise<void> {
    if (this.saving()) return;
    this.saving.set(true);
    try {
      let snapshotId = this.saveSnapshotId().trim();
      if (!snapshotId || snapshotId === CURRENT_STATE) {
        const loaded = this.archive.loaded();
        if (loaded) {
          snapshotId = loaded.id;
        } else {
          const label = this.archive.defaultSaveLabel();
          const existing = this.archive.findByCurrentVoyageKey();
          const entry = await this.archive.save(label, existing ? { overwriteId: existing.id } : undefined);
          if (!entry) {
            this.toast.showError('Could not save the current program state');
            return;
          }
          snapshotId = entry.id;
        }
      }
      const already = this.pplanStore.archiveForSnapshot(snapshotId);
      if (already) {
        const ok = await this.confirmDialog.confirm({
          title: 'Overwrite P.PLAN',
          message: `A plan is already bound to this program state:\n"${already.snapshotTitle || this.planTitle(already)}"\n\nReplace it with the current P.PLAN?`,
          confirmLabel: 'Overwrite',
          variant: 'danger',
        });
        if (!ok) return;
      }
      const saved = this.pplanStore.saveArchiveForSnapshot(snapshotId);
      if (!saved) {
        this.toast.showError('Choose a saved program state');
        return;
      }
      this.toast.show(`P.PLAN saved · ${saved.snapshotTitle || saved.portName || 'plan'}`, 'success');
      this.closeSave.emit();
    } finally {
      this.saving.set(false);
    }
  }

  protected async pickPlan(plan: PplanArchiveEntry): Promise<void> {
    const snap = this.archive.entries().find((e) => e.id === plan.snapshotId);
    const choice = await this.confirmDialog.confirm({
      title: 'Load program state?',
      message: snap
        ? `This plan is bound to program state "${appSnapshotListTitle(snap)}".\n\nLoad that program state together with the plan?`
        : 'The bound program state is no longer saved. Load the plan data only? The current program state will stay.',
      confirmLabel: snap ? 'Load plan and program state' : 'Load plan only',
      altLabel: snap ? 'Load plan only' : undefined,
      cancelLabel: 'Cancel',
    });
    if (choice === false) return;
    const loadProgram = choice === true && !!snap;
    if (loadProgram && snap) {
      this.archive.load(snap.id);
    }
    if (!this.pplanStore.loadArchive(plan.id)) {
      this.toast.showError('Could not load P.PLAN');
      return;
    }
    this.toast.show(
      loadProgram ? 'P.PLAN and program state loaded' : 'P.PLAN loaded — program state unchanged',
      'success',
    );
    this.closeLoad.emit();
  }

  protected deletePlan(plan: PplanArchiveEntry, event: MouseEvent): void {
    event.stopPropagation();
    this.pplanStore.deleteArchive(plan.id);
    this.toast.show('Saved P.PLAN deleted', 'success');
  }

  private planMatches(plan: PplanArchiveEntry, q: string): boolean {
    const hay = [plan.portName, plan.voyageNumber, plan.arrivalDate, plan.snapshotTitle, plan.savedAt]
      .join(' ')
      .toLowerCase();
    return hay.includes(q);
  }

}
