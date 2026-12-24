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
  createDefaultPplanApprovalSignatureLayouts,
  normalizePplanApprovalSignatureLayout,
  normalizePplanApprovalSignatureLayouts,
  PPLAN_SIGNATURE_HEIGHT_MM,
  PPLAN_SIGNATURE_OFFSET_MM,
  type PplanApprovalSignatureFlags,
  type PplanApprovalSignatureKey,
  type PplanApprovalSignatureLayout,
  type PplanApprovalSignatureLayouts,
  type PplanVoyageDraft,
} from '../../models/pplan.models';
import { AppStateStore } from '../../services/app-state.store';
import { CrewSignatureService } from '../../services/crew-signature.service';
import { PplanStore } from '../../services/pplan.store';
import { StorageService } from '../../services/storage.service';
import {
  findPplanApprovalCrew,
  formatPplanApprovalName,
  pplanApprovalCrewList,
} from '../../utils/pplan-approval-crew.util';

/** Screen preview: 1 mm of placement is shown larger so the nudge is visible. */
const PREVIEW_PX_PER_MM = 4;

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

  protected readonly draft = computed(() => this.storage.pplanLibrary().draft);
  protected readonly layouts = computed(() => {
    const raw = this.draft() as PplanVoyageDraft & { approvalSignatureLayout?: unknown };
    return normalizePplanApprovalSignatureLayouts(
      raw.approvalSignatureLayouts,
      raw.approvalSignatureLayout,
    );
  });
  protected readonly rows = computed(() => {
    const crew = pplanApprovalCrewList(this.state.data());
    const flags = this.draft().approvalSignatures;
    const layouts = this.layouts();
    const row = (
      key: PplanApprovalSignatureKey,
      role: string,
      member: ReturnType<typeof findPplanApprovalCrew>,
    ) => ({
      key,
      role,
      crewId: member?.id ?? '',
      name: member ? formatPplanApprovalName(member) : 'Not on the departure list',
      checked: flags?.[key] !== false,
      present: !!member,
      layout: layouts[key],
    });
    return [
      row('prepared', 'Prepared by', findPplanApprovalCrew(crew, 'secondOfficer')),
      row('master', 'Master', findPplanApprovalCrew(crew, 'master')),
      row('chiefOfficer', '1st Officer', findPplanApprovalCrew(crew, 'chiefOfficer')),
      row('secondOfficer', '2nd Officer', findPplanApprovalCrew(crew, 'secondOfficer')),
      row('thirdOfficer', '3rd Officer', findPplanApprovalCrew(crew, 'thirdOfficer')),
    ];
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

  constructor() {
    effect(() => {
      if (!this.open()) return;
      const ids = [...new Set(this.rows().map((row) => row.crewId).filter(Boolean))];
      untracked(() => void this.loadPreviews(ids));
    });
  }

  ngOnDestroy(): void {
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
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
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

  protected select(key: PplanApprovalSignatureKey): void {
    this.selectedKey.set(key);
  }

  protected onSignature(key: PplanApprovalSignatureKey, checked: boolean): void {
    const next: PplanApprovalSignatureFlags = {
      ...this.draft().approvalSignatures,
      [key]: checked,
    };
    this.pplanStore.updateDraft({ approvalSignatures: next });
    this.selectedKey.set(key);
  }

  protected onLayout(partial: Partial<Record<keyof PplanApprovalSignatureLayout, string | number>>): void {
    const key = this.selectedRow()?.key;
    if (!key) return;
    const layouts: PplanApprovalSignatureLayouts = {
      ...this.layouts(),
      [key]: normalizePplanApprovalSignatureLayout({
        ...this.layout(),
        ...partial,
      }),
    };
    this.pplanStore.updateDraft({ approvalSignatureLayouts: layouts });
  }

  protected nudge(axis: 'offsetXMm' | 'offsetYMm', delta: number): void {
    this.onLayout({ [axis]: this.layout()[axis] + delta });
  }

  protected bumpHeight(delta: number): void {
    this.onLayout({ heightMm: this.layout().heightMm + delta });
  }

  protected resetSelected(): void {
    const key = this.selectedRow()?.key;
    if (!key) return;
    this.pplanStore.updateDraft({
      approvalSignatureLayouts: {
        ...this.layouts(),
        [key]: createDefaultPplanApprovalSignatureLayout(),
      },
    });
  }

  protected resetAll(): void {
    this.pplanStore.updateDraft({
      approvalSignatureLayouts: createDefaultPplanApprovalSignatureLayouts(),
    });
  }

  protected applyToAll(): void {
    const layout = { ...this.layout() };
    const layouts = createDefaultPplanApprovalSignatureLayouts();
    for (const key of Object.keys(layouts) as PplanApprovalSignatureKey[]) {
      layouts[key] = { ...layout };
    }
    this.pplanStore.updateDraft({ approvalSignatureLayouts: layouts });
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

  protected layoutSummary(layout: PplanApprovalSignatureLayout): string {
    return `${layout.heightMm.toFixed(1)} mm · ${signed(layout.offsetXMm)} / ${signed(layout.offsetYMm)}`;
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

function signed(value: number): string {
  if (value > 0) return `+${value.toFixed(1)}`;
  return value.toFixed(1);
}
