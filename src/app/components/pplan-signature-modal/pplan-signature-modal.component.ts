import {
  Component,
  computed,
  effect,
  HostListener,
  inject,
  input,
  OnDestroy,
  output,
  signal,
  untracked,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ClickOutsideDirective } from '../../directives/click-outside.directive';
import { DecimalStepDirective } from '../../directives/decimal-step.directive';
import {
  createDefaultPplanApprovalSignatureLayout,
  normalizePplanApprovalSignatureLayout,
  PPLAN_SIGNATURE_HEIGHT_MM,
  PPLAN_SIGNATURE_OFFSET_MM,
  type PplanApprovalSignatureFlags,
  type PplanApprovalSignatureKey,
  type PplanApprovalSignatureLayout,
} from '../../models/pplan.models';
import { pplanSignatureLayoutForCrew } from '../../utils/pplan-signature-layout.util';
import { AppStateStore } from '../../services/app-state.store';
import { CrewSignatureService } from '../../services/crew-signature.service';
import { PplanStore } from '../../services/pplan.store';
import { StorageService } from '../../services/storage.service';
import type { CrewMember } from '../../models/crew.models';
import {
  formatPplanApprovalName,
  pplanApprovalCrewList,
  resolvePplanApprovalCrew,
} from '../../utils/pplan-approval-crew.util';
import { acquireModalScrollLock, releaseModalScrollLock } from '../../utils/modal-scroll-lock.util';

/** Screen preview: 1 mm of placement is shown larger so the nudge is visible. */
const PREVIEW_PX_PER_MM = 4;

type SignatureDoc = 'plan' | 'ukc';

const PLAN_KEYS: readonly PplanApprovalSignatureKey[] = [
  'prepared',
  'master',
  'chiefOfficer',
  'secondOfficer',
  'thirdOfficer',
];

const UKC_KEYS: readonly PplanApprovalSignatureKey[] = [
  'prepared',
  'master',
  'chiefOfficer',
  'thirdOfficer',
];

const ROLE_LABEL: Record<PplanApprovalSignatureKey, string> = {
  prepared: 'Prepared by',
  master: 'Master',
  chiefOfficer: '1st Officer',
  secondOfficer: '2nd Officer',
  thirdOfficer: '3rd Officer',
};

@Component({
  selector: 'app-pplan-signature-modal',
  imports: [FormsModule, ClickOutsideDirective, DecimalStepDirective],
  templateUrl: './pplan-signature-modal.component.html',
  styleUrl: './pplan-signature-modal.component.css',
})
export class PplanSignatureModalComponent implements OnDestroy {
  private readonly storage = inject(StorageService);
  private readonly state = inject(AppStateStore);
  private readonly pplanStore = inject(PplanStore);
  private readonly crewSignatures = inject(CrewSignatureService);

  readonly open = input(false);
  readonly closed = output<void>();

  protected readonly heightRange = PPLAN_SIGNATURE_HEIGHT_MM;
  protected readonly offsetRange = PPLAN_SIGNATURE_OFFSET_MM;
  protected readonly previewUrls = signal<Record<string, string>>({});
  protected readonly selectedKey = signal<PplanApprovalSignatureKey>('prepared');
  protected readonly docTab = signal<SignatureDoc>('plan');

  protected readonly draft = computed(() => this.storage.pplanLibrary().draft);
  protected readonly crewOptions = computed(() => pplanApprovalCrewList(this.state.data()));

  protected readonly rows = computed(() => {
    const crew = this.crewOptions();
    const plan = this.docTab() === 'plan';
    const flags = plan
      ? this.draft().approvalSignatures
      : (this.draft().ukcApprovalSignatures ?? this.draft().approvalSignatures);
    const ids = this.draft().approvalCrewIds;
    const byCrew = this.storage.pplanLibrary().signatureLayoutsByCrewId;
    const doc = plan ? 'plan' : 'ukc';
    const keys = plan ? PLAN_KEYS : UKC_KEYS;
    return keys.map((key) => {
      const member = resolvePplanApprovalCrew(crew, key, ids);
      const crewId = member?.id ?? '';
      return {
        key,
        role: ROLE_LABEL[key],
        crewId,
        name: member
          ? `${formatPplanApprovalName(member)} · ${member.rank.trim() || '—'}`
          : 'Choose from the crew list',
        checked: flags?.[key] !== false,
        present: !!member,
        layout: pplanSignatureLayoutForCrew(byCrew, crewId, doc, key),
      };
    });
  });

  protected readonly selectedRow = computed(() => {
    const rows = this.rows();
    return rows.find((row) => row.key === this.selectedKey()) ?? rows[0]!;
  });

  protected readonly layout = computed(
    () => this.selectedRow()?.layout ?? createDefaultPplanApprovalSignatureLayout(),
  );

  protected readonly previewSrc = computed(() => {
    const id = this.selectedRow()?.crewId ?? '';
    return id ? (this.previewUrls()[id] ?? '') : '';
  });

  protected readonly docTitle = computed(() =>
    this.docTab() === 'plan' ? 'Voyage Plan' : 'UKC',
  );

  private scrollLocked = false;

  constructor() {
    effect(() => {
      if (!this.open()) return;
      const ids = [...new Set(this.rows().map((row) => row.crewId).filter(Boolean))];
      untracked(() => void this.loadPreviews(ids));
    });
    effect(() => {
      const open = this.open();
      if (open && !this.scrollLocked) {
        acquireModalScrollLock();
        this.scrollLocked = true;
      } else if (!open && this.scrollLocked) {
        releaseModalScrollLock();
        this.scrollLocked = false;
      }
    });
  }

  ngOnDestroy(): void {
    if (this.scrollLocked) releaseModalScrollLock();
    this.revokePreviews();
  }

  @HostListener('document:keydown', ['$event'])
  protected onKey(event: KeyboardEvent): void {
    if (!this.open()) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      this.onClose();
      return;
    }
    const target = event.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) {
      return;
    }
    const step = event.shiftKey ? 1 : 0.5;
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      this.nudge('offsetYMm', -step);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      this.nudge('offsetYMm', step);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      this.nudge('offsetXMm', -step);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      this.nudge('offsetXMm', step);
    }
  }

  protected onClose(): void {
    this.closed.emit();
  }

  protected setDoc(tab: SignatureDoc): void {
    this.docTab.set(tab);
    if (tab === 'ukc' && this.selectedKey() === 'secondOfficer') {
      this.selectedKey.set('prepared');
    }
  }

  protected select(key: PplanApprovalSignatureKey): void {
    this.selectedKey.set(key);
  }

  protected crewLabel(member: CrewMember): string {
    const name = formatPplanApprovalName(member) || '—';
    const rank = member.rank.trim();
    return rank ? `${name} · ${rank}` : name;
  }

  protected onCrew(key: PplanApprovalSignatureKey, crewId: string): void {
    this.pplanStore.updateDraft({
      approvalCrewIds: {
        ...this.draft().approvalCrewIds,
        [key]: crewId.trim(),
      },
    });
    this.selectedKey.set(key);
  }

  protected onSigned(key: PplanApprovalSignatureKey, checked: boolean): void {
    if (this.docTab() === 'ukc') {
      const current = this.draft().ukcApprovalSignatures ?? this.draft().approvalSignatures;
      this.pplanStore.updateDraft({
        ukcApprovalSignatures: { ...current, [key]: checked },
      });
    } else {
      const next: PplanApprovalSignatureFlags = {
        ...this.draft().approvalSignatures,
        [key]: checked,
      };
      this.pplanStore.updateDraft({ approvalSignatures: next });
    }
    this.selectedKey.set(key);
  }

  protected onLayout(partial: Partial<Record<keyof PplanApprovalSignatureLayout, string | number>>): void {
    const row = this.selectedRow();
    if (!row?.crewId) return;
    this.pplanStore.saveCrewSignatureLayout(
      row.crewId,
      this.docTab(),
      row.key,
      normalizePplanApprovalSignatureLayout({
        ...this.layout(),
        ...partial,
      }),
    );
  }

  protected nudge(axis: 'offsetXMm' | 'offsetYMm', delta: number): void {
    this.onLayout({ [axis]: this.layout()[axis] + delta });
  }

  protected bumpHeight(delta: number): void {
    this.onLayout({ heightMm: this.layout().heightMm + delta });
  }

  protected resetSelected(): void {
    const row = this.selectedRow();
    if (!row?.crewId) return;
    this.pplanStore.clearCrewSignatureLayout(row.crewId, this.docTab(), row.key);
  }

  protected resetAll(): void {
    for (const row of this.rows()) {
      if (row.crewId) this.pplanStore.clearCrewSignatureLayout(row.crewId, this.docTab(), row.key);
    }
  }

  protected applyToAll(): void {
    const layout = { ...this.layout() };
    for (const row of this.rows()) {
      if (!row.crewId) continue;
      this.pplanStore.saveCrewSignatureLayout(row.crewId, this.docTab(), row.key, layout);
    }
  }

  protected previewHeight(): string {
    return `${this.layout().heightMm * PREVIEW_PX_PER_MM}px`;
  }

  protected previewRight(): string {
    return `${-this.layout().offsetXMm * PREVIEW_PX_PER_MM}px`;
  }

  protected previewTop(): string {
    return `${this.layout().offsetYMm * PREVIEW_PX_PER_MM}px`;
  }

  private async loadPreviews(ids: string[]): Promise<void> {
    const next = { ...this.previewUrls() };
    for (const id of ids) {
      if (next[id]) continue;
      const bytes = await this.crewSignatures.loadBytes(id);
      if (!bytes?.length) continue;
      const png = bytes[0] === 0x89 && bytes[1] === 0x50;
      const jpeg = bytes[0] === 0xff && bytes[1] === 0xd8;
      if (!png && !jpeg) continue;
      const copy = bytes.slice();
      next[id] = URL.createObjectURL(new Blob([copy], { type: png ? 'image/png' : 'image/jpeg' }));
    }
    this.previewUrls.set(next);
  }

  private revokePreviews(): void {
    for (const url of Object.values(this.previewUrls())) URL.revokeObjectURL(url);
    this.previewUrls.set({});
  }
}
