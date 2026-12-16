import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { CdkDragDrop, DragDropModule, moveItemInArray } from '@angular/cdk/drag-drop';
import { DatePickerComponent } from '../../components/date-picker/date-picker.component';
import { PortSelectComponent } from '../../components/port-select/port-select.component';
import { PORT_SEC_LVL_OPTIONS, PortTerminal, ShipInfo, shipFieldUpdatedMessage } from '../../models/crew.models';
import { StorageService } from '../../services/storage.service';
import { ReferenceListsStore } from '../../services/reference-lists.store';
import { DocumentStampUploadComponent } from '../../components/document-stamp-upload/document-stamp-upload.component';
import { PrintPackagesComponent } from '../../components/print-packages/print-packages.component';
import { CustomDocumentsComponent } from '../../components/custom-documents/custom-documents.component';
import { DataBackupsModalComponent } from '../../components/data-backups-modal/data-backups-modal.component';
import { ShipSpeedsModalComponent } from '../../components/ship-speeds-modal/ship-speeds-modal.component';
import { ClickOutsideDirective } from '../../directives/click-outside.directive';
import { ConfirmDialogService } from '../../services/confirm-dialog.service';
import { NetworkForceQuitService } from '../../services/network-force-quit.service';
import { ToastService } from '../../services/toast.service';
import {
  formatAirdraftMetres,
  normalizeShipMetresInput,
  parseAirdraftMetres,
} from '../../services/airdraft-field-positions';
import { shipSpeedTableFilledCount } from '../../models/ship-speeds.models';

type ShipMetresField = 'heightKeelToMastTop' | 'mouldedDepth' | 'draftFore' | 'draftAft';

@Component({
  selector: 'app-settings',
  imports: [
    FormsModule,
    RouterLink,
    DragDropModule,
    PortSelectComponent,
    DatePickerComponent,
    DocumentStampUploadComponent,
    PrintPackagesComponent,
    CustomDocumentsComponent,
    DataBackupsModalComponent,
    ShipSpeedsModalComponent,
    ClickOutsideDirective,
  ],
  templateUrl: './settings.component.html',
  styleUrl: './settings.component.css',
})
export class SettingsComponent {
  protected readonly storage = inject(StorageService);
  protected readonly refLists = inject(ReferenceListsStore);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly networkForceQuit = inject(NetworkForceQuitService);
  private readonly toast = inject(ToastService);

  protected readonly dataPath = signal<string | null>(null);
  protected readonly showDataBackupsModal = signal(false);
  protected readonly showShipSpeedsModal = signal(false);
  protected readonly forceQuitBusy = signal(false);
  protected readonly hasElectron = !!window.electronAPI;

  protected readonly ship = this.storage.ship;
  protected readonly shipSpeeds = this.storage.shipSpeeds;
  protected readonly shipSpeedsFilled = computed(() =>
    shipSpeedTableFilledCount(this.shipSpeeds()),
  );
  protected readonly marsecLevelOptions = PORT_SEC_LVL_OPTIONS;
  protected readonly ports = this.storage.ports;
  protected readonly ranks = this.storage.ranks;
  protected readonly nationalities = this.storage.nationalities;
  protected readonly printPackages = this.storage.printPackages;

  /** Local draft while editing height / draft (commit on Enter/blur). */
  protected readonly metresDraft = signal<{ field: ShipMetresField; value: string } | null>(null);
  private metresSnapshot = '';
  private metresSkipBlurCommit = false;

  protected readonly totalPortTerminals = computed(() =>
    this.ports().reduce((sum, p) => sum + (p.terminals?.length ?? 0), 0),
  );

  protected showPackagesModal = signal(false);
  protected showPortsModal = signal(false);
  protected showRanksModal = signal(false);
  protected showNationalitiesModal = signal(false);
  protected newPortName = signal('');
  protected newPortCode = signal('');
  protected newPortCountry = signal('');
  protected newRank = signal('');
  protected newNationality = signal('');
  protected expandedPort = signal('');
  protected newTerminalAbbrev = signal('');
  protected newTerminalName = signal('');

  constructor() {
    void this.storage.getDataPath().then((p) => this.dataPath.set(p));
  }

  protected openDataBackups(): void {
    this.showDataBackupsModal.set(true);
  }

  protected closeDataBackups(): void {
    this.showDataBackupsModal.set(false);
  }

  protected openShipSpeeds(): void {
    this.showShipSpeedsModal.set(true);
  }

  protected closeShipSpeeds(): void {
    this.showShipSpeedsModal.set(false);
  }

  protected async requestForceQuitAll(): Promise<void> {
    if (!this.hasElectron || this.forceQuitBusy()) return;
    const ok = await this.confirmDialog.confirm({
      title: 'Close CREW on all PCs?',
      message:
        'Every open CREW window that uses this shared data folder will close within a few seconds. ' +
        'Already saved data stays on disk. Unsaved edits in open forms may be lost. ' +
        'Then you can replace the .exe and start again.',
      confirmLabel: 'Close all',
      variant: 'danger',
    });
    if (!ok) return;
    this.forceQuitBusy.set(true);
    try {
      const done = await this.networkForceQuit.requestCloseAll();
      if (!done) {
        this.toast.showError('Force close works only in the desktop app');
        this.forceQuitBusy.set(false);
      }
    } catch (e) {
      this.forceQuitBusy.set(false);
      this.toast.showError(e instanceof Error ? e.message : 'Could not request close');
    }
  }

  protected onShipChange(field: keyof ShipInfo, value: string): void {
    if (this.ship()[field] === value) return;
    this.storage.updateShip({ [field]: value }, undefined, shipFieldUpdatedMessage(field));
  }

  protected onShipDateCommit(field: keyof ShipInfo, value: string): void {
    this.onShipChange(field, value);
  }

  protected metresFieldValue(field: ShipMetresField): string {
    const draft = this.metresDraft();
    if (draft?.field === field) return draft.value;
    return this.ship()[field] ?? '';
  }

  protected onMetresFocus(field: ShipMetresField, event: FocusEvent): void {
    const input = event.target as HTMLInputElement;
    this.metresSnapshot = this.ship()[field] ?? '';
    this.metresDraft.set({ field, value: input.value });
    this.metresSkipBlurCommit = false;
    queueMicrotask(() => input.select());
  }

  protected onMetresInput(field: ShipMetresField, event: Event): void {
    const input = event.target as HTMLInputElement;
    this.metresDraft.set({ field, value: input.value });
  }

  protected onMetresBlur(field: ShipMetresField, event: Event): void {
    if (this.metresSkipBlurCommit) {
      this.metresSkipBlurCommit = false;
      this.clearMetresDraft(field);
      return;
    }
    const input = event.target as HTMLInputElement;
    this.commitMetresField(field, input);
  }

  protected onMetresKeydown(field: ShipMetresField, event: KeyboardEvent): void {
    const input = event.target as HTMLInputElement;
    if (event.key === 'Enter') {
      event.preventDefault();
      this.commitMetresField(field, input);
      this.metresSkipBlurCommit = true;
      input.blur();
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      input.value = this.metresSnapshot;
      this.clearMetresDraft(field);
      this.metresSkipBlurCommit = true;
      input.blur();
      return;
    }
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault();
      const current =
        parseAirdraftMetres(input.value) ?? parseAirdraftMetres(this.metresSnapshot) ?? 0;
      const delta = event.key === 'ArrowUp' ? 0.1 : -0.1;
      const next = Math.max(0, Math.round((current + delta) * 10) / 10);
      const display = formatAirdraftMetres(next);
      input.value = display;
      this.metresDraft.set({ field, value: display });
    }
  }

  private commitMetresField(field: ShipMetresField, input: HTMLInputElement): void {
    const normalized = normalizeShipMetresInput(input.value);
    if (normalized == null) {
      input.value = this.metresSnapshot;
      this.clearMetresDraft(field);
      this.toast.showError('Enter a number in metres (e.g. 1.1)');
      return;
    }
    input.value = normalized;
    this.clearMetresDraft(field);
    if (this.ship()[field] === normalized) return;
    // RAM only — shared folder write waits for Save / Done / Quit.
    this.storage.updateShip({ [field]: normalized }, 'memory', shipFieldUpdatedMessage(field));
  }

  private clearMetresDraft(field: ShipMetresField): void {
    const draft = this.metresDraft();
    if (draft?.field === field) this.metresDraft.set(null);
  }

  protected openPackages(): void {
    void this.storage.beginFormSession().then(() => this.showPackagesModal.set(true));
  }

  protected closePackages(): void {
    // PrintPackagesComponent already ran finishFormUi (Done / backdrop).
    this.showPackagesModal.set(false);
  }

  protected openPorts(): void {
    this.newPortName.set('');
    this.newPortCode.set('');
    this.newPortCountry.set('');
    this.expandedPort.set('');
    this.newTerminalAbbrev.set('');
    this.newTerminalName.set('');
    void this.storage.beginFormSession().then(() => this.showPortsModal.set(true));
  }

  protected openRanks(): void {
    this.newRank.set('');
    void this.storage.beginFormSession().then(() => this.showRanksModal.set(true));
  }

  protected closePorts(reason: 'done' | 'backdrop' = 'done'): void {
    void this.storage.finishFormUi(reason).then(() => this.showPortsModal.set(false));
  }

  protected openNationalities(): void {
    this.newNationality.set('');
    void this.storage.beginFormSession().then(() => this.showNationalitiesModal.set(true));
  }

  protected closeNationalities(reason: 'done' | 'backdrop' = 'done'): void {
    void this.storage.finishFormUi(reason).then(() => this.showNationalitiesModal.set(false));
  }

  protected addNationalityItem(): void {
    this.refLists.addNationality(this.newNationality());
    this.newNationality.set('');
  }

  protected removeNationalityItem(name: string): void {
    this.refLists.removeNationality(name);
  }

  protected closeRanks(reason: 'done' | 'backdrop' = 'done'): void {
    void this.storage.finishFormUi(reason).then(() => this.showRanksModal.set(false));
  }

  protected addPortItem(): void {
    this.refLists.addPort(this.newPortName(), this.newPortCode(), this.newPortCountry());
    this.newPortName.set('');
    this.newPortCode.set('');
    this.newPortCountry.set('');
  }

  protected removePortItem(name: string): void {
    this.refLists.removePort(name);
    if (this.expandedPort() === name) this.expandedPort.set('');
  }

  protected togglePortTerminals(portName: string): void {
    this.expandedPort.update((cur) => (cur === portName ? '' : portName));
    this.newTerminalAbbrev.set('');
    this.newTerminalName.set('');
  }

  protected portTerminalCount(port: { terminals?: PortTerminal[] }): number {
    return port.terminals?.length ?? 0;
  }

  protected addPortTerminalItem(portName: string): void {
    this.refLists.addPortTerminal(portName, this.newTerminalAbbrev(), this.newTerminalName());
    this.newTerminalAbbrev.set('');
    this.newTerminalName.set('');
  }

  protected removePortTerminalItem(portName: string, index: number): void {
    this.refLists.removePortTerminal(portName, index);
  }

  protected addRankItem(): void {
    this.refLists.addRank(this.newRank());
    this.newRank.set('');
  }

  protected removeRankItem(name: string): void {
    this.refLists.removeRank(name);
  }

  protected dropRank(event: CdkDragDrop<string[]>): void {
    this.refLists.reorderRanks(event.previousIndex, event.currentIndex);
  }

  protected dropPort(event: CdkDragDrop<any[]>): void {
    this.refLists.reorderPorts(event.previousIndex, event.currentIndex);
  }

  protected dropNationality(event: CdkDragDrop<string[]>): void {
    this.refLists.reorderNationalities(event.previousIndex, event.currentIndex);
  }
}
