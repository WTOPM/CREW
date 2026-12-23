import { Component, HostListener, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { AppSnapshotEntry } from '../../models/app-snapshot.models';
import type { PortPackageItem } from '../../models/crew.models';
import { formatDisplayDate } from '../../utils/date.util';
import { appSnapshotListTitle, appSnapshotMatchesSearch } from '../../utils/app-snapshot.util';
import { ClickOutsideDirective } from '../../directives/click-outside.directive';
import { AppSnapshotArchiveService } from '../../services/app-snapshot-archive.service';
import { PackageRunnerService } from '../../services/package-runner.service';
import { ToastService } from '../../services/toast.service';
import { ConfirmDialogService } from '../../services/confirm-dialog.service';

@Component({
  selector: 'app-pkg-bar',
  imports: [FormsModule, ClickOutsideDirective],
  templateUrl: './pkg-bar.component.html',
  styleUrl: './pkg-bar.component.css',
})
export class PkgBarComponent {
  protected readonly packageRunner = inject(PackageRunnerService);
  protected readonly archive = inject(AppSnapshotArchiveService);
  private readonly toast = inject(ToastService);
  private readonly confirmDialog = inject(ConfirmDialogService);

  protected readonly showSavePanel = signal(false);
  protected readonly showLoadModal = signal(false);
  protected readonly loadSearch = signal('');
  protected readonly filteredSnapshots = computed(() => {
    const q = this.loadSearch();
    return this.archive.entriesNewestFirst().filter((entry) => appSnapshotMatchesSearch(entry, q));
  });
  protected readonly showPackagePanel = signal(false);
  protected saveLabel = '';

  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    if (this.showSavePanel()) {
      this.cancelSave();
      return;
    }
    if (this.showLoadModal()) {
      this.closeLoad();
      return;
    }
    if (this.showPackagePanel()) this.closePackagePanel();
  }

  protected togglePackagePanel(event?: MouseEvent): void {
    event?.stopPropagation();
    if (!this.packageRunner.currentBreakdown()) return;
    this.showSavePanel.set(false);
    this.showPackagePanel.update((v) => !v);
  }

  protected closePackagePanel(): void {
    this.showPackagePanel.set(false);
  }

  protected openAuthority(items: PortPackageItem[], event: MouseEvent, authorityName: string): void {
    event.stopPropagation();
    void this.packageRunner.openItems(items, authorityName);
  }

  protected printAuthority(items: PortPackageItem[], event: MouseEvent): void {
    event.stopPropagation();
    void this.packageRunner.printItems(items);
  }

  protected authorityRunnable(items: PortPackageItem[]): boolean {
    return items.some((it) => it.documentId.trim());
  }

  protected startSave(): void {
    if (!this.canSave()) return;
    this.showLoadModal.set(false);
    this.showPackagePanel.set(false);
    this.saveLabel = this.archive.defaultSaveLabel();
    this.showSavePanel.set(true);
  }

  protected cancelSave(): void {
    this.showSavePanel.set(false);
    this.saveLabel = '';
  }

  protected canSave(): boolean {
    return !this.archive.saving() && !this.packageRunner.busy();
  }

  protected async confirmSave(): Promise<void> {
    if (!this.canSave()) return;
    const label = this.saveLabel.trim();
    if (!label) {
      this.toast.showError('Enter a name for the snapshot');
      return;
    }

    const existing = this.archive.findByCurrentVoyageKey();
    if (existing) {
      const ok = await this.confirmDialog.confirm({
        title: 'Overwrite snapshot',
        message:
          `A snapshot for this port, voyage and arrival date already exists:\n` +
          `"${existing.label}"\n\n` +
          'Replace it with the current app data? The previous snapshot will be lost.',
        confirmLabel: 'Overwrite',
        variant: 'danger',
      });
      if (!ok) return;
      const entry = await this.archive.save(label, { overwriteId: existing.id });
      if (!entry) {
        this.toast.showError('Enter a name for the snapshot');
        return;
      }
      this.showSavePanel.set(false);
      this.saveLabel = '';
      // Toast comes from persist('saved') inside archive.save
      return;
    }

    const entry = await this.archive.save(label);
    if (!entry) {
      this.toast.showError('Enter a name for the snapshot');
      return;
    }
    this.showSavePanel.set(false);
    this.saveLabel = '';
  }

  protected openLoad(): void {
    this.showSavePanel.set(false);
    this.showPackagePanel.set(false);
    this.loadSearch.set('');
    this.showLoadModal.set(true);
  }

  protected closeLoad(): void {
    this.showLoadModal.set(false);
    this.loadSearch.set('');
  }

  protected snapshotTitle(entry: AppSnapshotEntry): string {
    return appSnapshotListTitle(entry);
  }

  protected pickArchive(entry: AppSnapshotEntry): void {
    if (this.archive.load(entry.id)) {
      this.showLoadModal.set(false);
      this.toast.show(`Loaded snapshot "${entry.label}"`, 'success');
    }
  }

  protected resetArchive(): void {
    this.archive.reset();
    this.toast.show('Back to live data', 'success');
  }

  protected async commitArchiveAsLive(): Promise<void> {
    const snap = this.archive.loaded();
    if (!snap) return;

    const ok = await this.confirmDialog.confirm({
      title: 'Apply snapshot as live data',
      message:
        `Make the current app state (from "${snap.label}", including any edits) your live data? ` +
        'DG and Reefer inventories are not affected. The previous live data will be lost. This cannot be undone.',
      confirmLabel: 'Apply as live',
      variant: 'danger',
    });
    if (!ok) return;

    this.archive.commitLoadedAsLive();
    this.toast.show('Snapshot is now live app data', 'success');
  }

  protected deleteSnapshot(entry: AppSnapshotEntry, event: MouseEvent): void {
    event.stopPropagation();
    const wasLoaded = this.archive.loaded()?.id === entry.id;
    this.archive.remove(entry.id);
    if (wasLoaded) {
      this.toast.show(`Deleted "${entry.label}" — back to live data`, 'success');
    } else {
      this.toast.show(`Deleted "${entry.label}"`, 'success');
    }
  }

  protected formatDate(iso: string): string {
    if (!iso) return '—';
    return formatDisplayDate(iso) || iso;
  }

  protected formatSavedAt(iso: string): string {
    if (!iso) return '';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return iso;
    const months = [
      'Jan',
      'Feb',
      'Mar',
      'Apr',
      'May',
      'Jun',
      'Jul',
      'Aug',
      'Sep',
      'Oct',
      'Nov',
      'Dec',
    ];
    const day = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${day} ${months[d.getMonth()]} ${d.getFullYear()}, ${hh}:${mm}`;
  }
}
