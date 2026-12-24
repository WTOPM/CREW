import { Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ClickOutsideDirective } from '../../directives/click-outside.directive';
import type { PplanArchiveEntry } from '../../models/pplan.models';
import { AppSnapshotArchiveService } from '../../services/app-snapshot-archive.service';
import { ConfirmDialogService } from '../../services/confirm-dialog.service';
import { PplanStore } from '../../services/pplan.store';
import { StorageService } from '../../services/storage.service';
import { ToastService } from '../../services/toast.service';
import { appSnapshotListTitle } from '../../utils/app-snapshot.util';
import {
  pplanArchiveSavedLabel,
  pplanArchiveTitle,
  pplanHomeEtaPortsMatch,
  pplanPlanTitle,
} from '../../utils/pplan-archive-title.util';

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

  protected readonly loadSearch = signal('');
  protected readonly saving = signal(false);

  protected readonly hasAnyPlans = computed(
    () => (this.storage.pplanLibrary().archives ?? []).length > 0,
  );

  protected readonly savedPlans = computed(() => {
    const q = this.loadSearch().trim().toLowerCase();
    const list = [...(this.storage.pplanLibrary().archives ?? [])];
    if (!q) return list;
    return list.filter((plan) => this.planMatches(plan, q));
  });

  protected readonly planName = computed(() => {
    const ship = this.storage.ship();
    const eta = this.storage.etaLibrary().draft;
    return pplanPlanTitle({
      voyageNumber: ship.voyageNumber,
      fromPort: ship.portOfCall || eta.fromPort,
      toPort: ship.nextPortOfCall || eta.toPort,
      departureDate: eta.departureDate || ship.dateOfDeparture,
      arrivalDate: eta.arrivalDate || ship.dateOfArrival,
    });
  });

  protected readonly portsMatch = computed(() => {
    const ship = this.storage.ship();
    const eta = this.storage.etaLibrary().draft;
    return pplanHomeEtaPortsMatch(
      ship.portOfCall || '',
      ship.nextPortOfCall || '',
      eta.fromPort || '',
      eta.toPort || '',
    );
  });

  protected readonly portCheckText = computed(() => {
    const ship = this.storage.ship();
    const eta = this.storage.etaLibrary().draft;
    const home = `${ship.portOfCall?.trim() || '—'} → ${ship.nextPortOfCall?.trim() || '—'}`;
    const route = `${eta.fromPort?.trim() || '—'} → ${eta.toPort?.trim() || '—'}`;
    const etaEmpty = !eta.fromPort?.trim() && !eta.toPort?.trim();
    if (this.portsMatch() && etaEmpty) return `Current program state · ${home}`;
    if (this.portsMatch()) return `Home and ETA match · ${home}`;
    return `Home ${home} · ETA ${route}. Make the Home ports the same as ETA.`;
  });

  constructor() {
    effect(() => {
      if (this.showLoad()) untracked(() => this.loadSearch.set(''));
    });
    effect((onCleanup) => {
      if (!this.showSave() && !this.showLoad()) return;
      const html = document.documentElement;
      const body = document.body;
      const prevHtml = html.style.overflow;
      const prevBody = body.style.overflow;
      html.style.overflow = 'hidden';
      body.style.overflow = 'hidden';
      onCleanup(() => {
        html.style.overflow = prevHtml;
        body.style.overflow = prevBody;
      });
    });
  }

  protected planTitle(plan: PplanArchiveEntry): string {
    return pplanArchiveTitle(plan);
  }

  protected savedLabel(plan: PplanArchiveEntry): string {
    return pplanArchiveSavedLabel(plan.savedAt);
  }

  protected onCloseSave(): void {
    this.closeSave.emit();
  }

  protected onCloseLoad(): void {
    this.closeLoad.emit();
  }

  protected async confirmSave(): Promise<void> {
    if (this.saving() || !this.portsMatch()) return;
    this.saving.set(true);
    try {
      const snapshotId = await this.currentProgramStateId();
      if (!snapshotId) return;
      const already = this.pplanStore.archiveForSnapshot(snapshotId);
      if (already) {
        const ok = await this.confirmDialog.confirm({
          title: 'Overwrite P.PLAN',
          message: `A plan is already saved for this program state:\n"${this.planTitle(already)}"\n\nReplace it with the current P.PLAN?`,
          confirmLabel: 'Overwrite',
          variant: 'danger',
        });
        if (!ok) return;
      }
      const saved = this.pplanStore.saveArchiveForSnapshot(snapshotId);
      if (!saved) {
        this.toast.showError('Could not save P.PLAN to the current program state');
        return;
      }
      this.toast.show(`P.PLAN saved · ${this.planTitle(saved)}`, 'success');
      this.closeSave.emit();
    } finally {
      this.saving.set(false);
    }
  }

  protected async copyPlan(plan: PplanArchiveEntry): Promise<void> {
    const ok = await this.confirmDialog.confirm({
      title: 'Copy as new plan?',
      message: `Copy "${this.planTitle(plan)}" into the current voyage.\n\nThe current P.PLAN will be replaced. Reports, bridges, waypoints and UKC route inputs stay. Condition and tide tables will be cleared. Current Home and ETA stay.`,
      confirmLabel: 'Copy as new',
      cancelLabel: 'Cancel',
    });
    if (ok !== true) return;
    if (!this.pplanStore.copyArchiveAsNew(plan.id)) {
      this.toast.showError('Could not copy P.PLAN');
      return;
    }
    this.pplanStore.markMissingTideTables();
    this.toast.show('Plan copied. Load the new Condition and tide tables.', 'success');
    this.closeLoad.emit();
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

  protected async deletePlan(plan: PplanArchiveEntry, event: MouseEvent): Promise<void> {
    event.stopPropagation();
    const ok = await this.confirmDialog.confirm({
      title: 'Delete saved plan',
      message: `Delete "${this.planTitle(plan)}"?\nThe saved P.PLAN will be removed permanently. This cannot be undone.`,
      confirmLabel: 'Delete',
      variant: 'danger',
    });
    if (!ok) return;
    this.pplanStore.deleteArchive(plan.id);
    this.toast.show('Saved P.PLAN deleted', 'success');
  }

  /** Bind to the open program state, or save the current state when none is open. */
  private async currentProgramStateId(): Promise<string> {
    const loaded = this.archive.loaded();
    if (loaded) return loaded.id;
    const existing = this.archive.findByCurrentVoyageKey();
    const entry = await this.archive.save(
      this.archive.defaultSaveLabel(),
      existing ? { overwriteId: existing.id } : undefined,
    );
    if (!entry) {
      this.toast.showError('Could not save the current program state');
      return '';
    }
    return entry.id;
  }

  private planMatches(plan: PplanArchiveEntry, q: string): boolean {
    const eta = plan.etaDraft;
    const hay = [
      this.planTitle(plan),
      plan.voyageNumber,
      plan.portName,
      plan.arrivalDate,
      eta?.fromPort,
      eta?.toPort,
      eta?.departureDate,
      eta?.arrivalDate,
      plan.savedAt,
    ]
      .join(' ')
      .toLowerCase();
    return hay.includes(q);
  }
}
