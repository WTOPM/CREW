import { Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ClickOutsideDirective } from '../../directives/click-outside.directive';
import { resolveKnownPortName, type Port } from '../../models/crew.models';
import {
  defaultEtaSaveName,
  etaPlanDisplayLabel,
  type EtaPlan,
} from '../../models/eta.models';
import { EtaStore } from '../../services/eta.store';
import { ConfirmDialogService } from '../../services/confirm-dialog.service';
import { StorageService } from '../../services/storage.service';
import { ToastService } from '../../services/toast.service';
import {
  etaRouteIdentityHasUniqueKey,
  formatEtaRouteIdentity,
  normalizeEtaRouteIdentity,
} from '../../utils/eta-route-identity.util';

export type EtaLoadSortKey = 'folder' | 'routeNo' | 'saved';

@Component({
  selector: 'app-eta-archive-modals',
  imports: [FormsModule, ClickOutsideDirective],
  templateUrl: './eta-archive-modals.component.html',
  styleUrl: './eta-archive-modals.component.css',
})
export class EtaArchiveModalsComponent {
  readonly showSave = input(false);
  readonly showLoad = input(false);
  readonly closeSave = output<void>();
  readonly closeLoad = output<void>();

  private readonly storage = inject(StorageService);
  private readonly etaStore = inject(EtaStore);
  private readonly toast = inject(ToastService);
  private readonly confirmDialog = inject(ConfirmDialogService);

  protected readonly saveFolder = signal('');
  protected readonly saveNo = signal('');
  protected readonly saveName = signal('');
  protected readonly saveLabel = signal('');

  /** Load list: sort + hide folder to reduce clutter. */
  protected readonly loadSortKey = signal<EtaLoadSortKey>('saved');
  protected readonly loadSortAsc = signal(false);
  /** Default off — folder shown only when toggled on. */
  protected readonly showFolderInList = signal(false);
  /** Filter by folder / route no. / route name. */
  protected readonly loadSearch = signal('');

  protected readonly savedPlans = computed(() => {
    const q = this.normalizeLoadSearch(this.loadSearch());
    let key = this.loadSortKey();
    let asc = this.loadSortAsc();
    // Typing a folder or route no. also nudges sort so matches read naturally.
    if (q) {
      if (this.searchLooksLikeRouteNo(q)) {
        key = 'routeNo';
        asc = true;
      } else if (this.searchLooksLikeFolder(q, this.storage.etaLibrary().plans)) {
        key = 'folder';
        asc = true;
      }
    }

    let list = [...this.storage.etaLibrary().plans];
    if (q) {
      list = list.filter((p) => this.planMatchesLoadSearch(p, q));
    }
    list.sort((a, b) => {
      const aEmpty = this.isSortValueEmpty(a, key);
      const bEmpty = this.isSortValueEmpty(b, key);
      // Empty folder/no. always sink to the bottom (independent of asc/desc).
      if (aEmpty !== bEmpty) return aEmpty ? 1 : -1;
      const cmp = this.comparePlans(a, b, key);
      return asc ? cmp : -cmp;
    });
    return list;
  });

  protected readonly hasAnySavedPlans = computed(
    () => this.storage.etaLibrary().plans.length > 0,
  );

  protected readonly saveIdentityPreview = computed(() =>
    formatEtaRouteIdentity({
      routeFolder: this.saveFolder(),
      routeNo: this.saveNo(),
      routeName: this.saveName(),
    }),
  );

  constructor() {
    effect(() => {
      if (this.showSave()) {
        const draft = untracked(() => this.storage.etaLibrary().draft);
        this.saveFolder.set(draft.routeFolder);
        this.saveNo.set(draft.routeNo);
        this.saveName.set(draft.routeName);
        this.saveLabel.set(defaultEtaSaveName(draft));
      }
    });
    effect(() => {
      if (this.showLoad()) {
        untracked(() => this.loadSearch.set(''));
      }
    });
  }

  protected onIdentityFieldChange(): void {
    const identity = formatEtaRouteIdentity({
      routeFolder: this.saveFolder(),
      routeNo: this.saveNo(),
      routeName: this.saveName(),
    });
    if (identity) this.saveLabel.set(identity);
  }

  protected routeHint(): string {
    const draft = this.storage.etaLibrary().draft;
    const ports = this.storage.ports();
    const from = this.portFullName(draft.fromPort, ports);
    const to = this.portFullName(draft.toPort, ports);
    if (from && to) return `Ports: ${from} → ${to}`;
    if (from || to) return `Ports: ${from || '—'} → ${to || '—'}`;
    return '';
  }

  /** Prefer list name (resolve UNLOCODE → name when the draft holds a code). */
  private portFullName(ref: string, ports: readonly Port[]): string {
    const raw = ref.trim();
    if (!raw) return '';
    return resolveKnownPortName(raw, ports) || raw;
  }

  protected setLoadSort(key: EtaLoadSortKey): void {
    if (this.loadSortKey() === key) {
      this.loadSortAsc.update((v) => !v);
      return;
    }
    this.loadSortKey.set(key);
    // Folder / No. → A→Z; Saved → newest first.
    this.loadSortAsc.set(key !== 'saved');
  }

  protected toggleShowFolder(): void {
    this.showFolderInList.update((v) => !v);
  }

  protected onLoadSearchChange(value: string): void {
    this.loadSearch.set(value);
  }

  protected clearLoadSearch(): void {
    this.loadSearch.set('');
  }

  private normalizeLoadSearch(raw: string): string {
    return String(raw ?? '')
      .trim()
      .toLowerCase()
      .replace(/^[\\/]+/, '');
  }

  private planMatchesLoadSearch(plan: EtaPlan, q: string): boolean {
    const folder = plan.routeFolder.trim().toLowerCase();
    const no = plan.routeNo.trim().toLowerCase();
    const name = plan.routeName.trim().toLowerCase();
    const label = etaPlanDisplayLabel(plan).toLowerCase();
    return (
      folder.includes(q) ||
      no.includes(q) ||
      name.includes(q) ||
      label.includes(q) ||
      formatEtaRouteIdentity(plan).toLowerCase().includes(q)
    );
  }

  private searchLooksLikeRouteNo(q: string): boolean {
    return /^\d+$/.test(q);
  }

  private searchLooksLikeFolder(q: string, plans: readonly EtaPlan[]): boolean {
    if (!q || this.searchLooksLikeRouteNo(q)) return false;
    return plans.some((p) => {
      const folder = p.routeFolder.trim().toLowerCase();
      return !!folder && (folder === q || folder.startsWith(q) || folder.includes(q));
    });
  }

  protected planFolderLabel(plan: EtaPlan): string {
    const folder = plan.routeFolder.trim();
    return folder ? `/${folder}` : '';
  }

  protected planRouteNo(plan: EtaPlan): string {
    return plan.routeNo.trim();
  }

  protected planRouteNameLabel(plan: EtaPlan): string {
    const name = plan.routeName.trim();
    if (name) return name;
    // Legacy saves without identity fields.
    return etaPlanDisplayLabel(plan);
  }

  protected cancelSave(): void {
    this.closeSave.emit();
  }

  protected async confirmSave(): Promise<void> {
    const identityParts = normalizeEtaRouteIdentity({
      routeFolder: this.saveFolder(),
      routeNo: this.saveNo(),
      routeName: this.saveName(),
    });

    if (!etaRouteIdentityHasUniqueKey(identityParts)) {
      this.toast.showError('Enter Folder and Route No. (one unique number per folder)');
      return;
    }

    // Persist identity onto the draft before naming/saving.
    this.etaStore.updateRouteIdentity(identityParts);

    const identity = formatEtaRouteIdentity(identityParts);
    const name = (
      this.saveLabel().trim() ||
      identity ||
      defaultEtaSaveName(this.storage.etaLibrary().draft)
    ).trim();
    if (!name) {
      this.toast.showError('Enter folder / route no. / route name');
      return;
    }

    // Unique slot = folder + route no. Changing the route name overwrites that slot.
    const existing = this.etaStore.findPlanByFolderAndRouteNo(
      identityParts.routeFolder,
      identityParts.routeNo,
    );

    if (existing) {
      const oldLabel = etaPlanDisplayLabel(existing);
      const nameChanged =
        existing.routeName.trim().toLowerCase() !== identityParts.routeName.toLowerCase() ||
        existing.name.trim().toLowerCase() !== name.toLowerCase();
      const detail = nameChanged
        ? `\nWas: ${oldLabel}\nNow: ${identity || name}`
        : `\n${oldLabel}`;
      const ok = await this.confirmDialog.confirm({
        title: 'Overwrite saved voyage',
        message:
          `Folder /${identityParts.routeFolder} already has route ${identityParts.routeNo}.` +
          `${detail}\n\nReplace it with the current calculation?`,
        confirmLabel: 'Overwrite',
        variant: 'danger',
      });
      if (!ok) return;
      this.etaStore.saveAs(name, { overwritePlanId: existing.id });
      this.toast.show(`Updated "${identity || name}"`, 'success');
    } else {
      this.etaStore.saveAs(name);
      this.toast.show(`Saved "${identity || name}"`, 'success');
    }
    this.closeSave.emit();
  }

  protected onCloseLoad(): void {
    this.closeLoad.emit();
  }

  protected pickPlan(planId: string): void {
    this.etaStore.loadPlan(planId);
    const plan = this.storage.etaLibrary().plans.find((p) => p.id === planId);
    this.toast.show(`Loaded "${plan ? etaPlanDisplayLabel(plan) : 'voyage'}"`, 'info');
    this.closeLoad.emit();
  }

  protected async deletePlan(plan: EtaPlan, event: MouseEvent): Promise<void> {
    event.stopPropagation();
    const label = etaPlanDisplayLabel(plan);
    const ok = await this.confirmDialog.confirm({
      title: 'Delete saved voyage',
      message:
        `Delete "${label}"?\nThe saved ETA calculation will be removed permanently. This cannot be undone.`,
      confirmLabel: 'Delete',
      variant: 'danger',
    });
    if (!ok) return;
    this.etaStore.deletePlan(plan.id);
    this.toast.show(`Deleted "${plan.name}"`, 'success');
  }

  protected formatSavedAt(iso: string): string {
    if (!iso) return '';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    const day = String(d.getDate()).padStart(2, '0');
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const year = d.getFullYear();
    return `${day}.${month}.${year}`;
  }

  protected planPrimaryLabel(plan: EtaPlan): string {
    return etaPlanDisplayLabel(plan);
  }

  private isSortValueEmpty(plan: EtaPlan, key: EtaLoadSortKey): boolean {
    if (key === 'folder') return !plan.routeFolder.trim();
    if (key === 'routeNo') return !plan.routeNo.trim();
    return false;
  }

  private comparePlans(a: EtaPlan, b: EtaPlan, key: EtaLoadSortKey): number {
    if (key === 'saved') {
      return a.updatedAt.localeCompare(b.updatedAt);
    }
    if (key === 'folder') {
      return a.routeFolder
        .trim()
        .toLowerCase()
        .localeCompare(b.routeFolder.trim().toLowerCase(), undefined, { sensitivity: 'base' });
    }
    // routeNo — numeric-aware when both look like numbers.
    const an = a.routeNo.trim();
    const bn = b.routeNo.trim();
    const aNum = /^\d+$/.test(an) ? Number(an) : NaN;
    const bNum = /^\d+$/.test(bn) ? Number(bn) : NaN;
    if (!Number.isNaN(aNum) && !Number.isNaN(bNum) && aNum !== bNum) {
      return aNum - bNum;
    }
    return an.localeCompare(bn, undefined, { numeric: true, sensitivity: 'base' });
  }
}
