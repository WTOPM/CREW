import { Component, computed, DestroyRef, effect, inject, input, linkedSignal, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ClickOutsideDirective } from '../../directives/click-outside.directive';
import { DecimalStepDirective } from '../../directives/decimal-step.directive';
import type { PplanPassageSectionMeta } from '../../models/pplan-passage.meta';
import type {
  PplanPassageCatalogView,
  PplanPassageRowView,
} from '../pplan-passage-section/pplan-passage-section.component';
import { acquireModalScrollLock, releaseModalScrollLock } from '../../utils/modal-scroll-lock.util';


@Component({
  selector: 'app-pplan-preset-modal',
  imports: [FormsModule, ClickOutsideDirective, DecimalStepDirective],
  templateUrl: './pplan-preset-modal.component.html',
  styleUrl: './pplan-preset-modal.component.css',
})
export class PplanPresetModalComponent {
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
  readonly catalog = input<PplanPassageCatalogView[]>([]);
  readonly portOptions = input<string[]>([]);
  readonly atCap = input(false);
  readonly defaultPort = input('');

  readonly closed = output<void>();
  readonly apply = output<string>();
  readonly add = output<{ nearPort: string; fields: PplanPassageRowView }>();
  readonly update = output<{ id: string; nearPort: string; fields: PplanPassageRowView }>();
  readonly remove = output<string>();

  protected readonly portFilter = signal('');
  protected readonly showForm = signal(false);
  protected readonly editingId = signal<string | null>(null);
  protected readonly draftNearPort = linkedSignal(() => this.defaultPort());
  protected readonly draftFields = signal<PplanPassageRowView>({});

  protected readonly uniquePorts = computed(() => {
    const fromCatalog = this.catalog()
      .map((c) => c.nearPort.trim())
      .filter(Boolean);
    const fromPorts = this.portOptions()
      .map((p) => p.trim())
      .filter(Boolean);
    return [...new Set([...fromPorts, ...fromCatalog])].sort((a, b) =>
      a.localeCompare(b, undefined, { sensitivity: 'base' }),
    );
  });

  protected readonly filtered = computed(() => {
    const filter = this.portFilter().trim().toLowerCase();
    const items = this.catalog();
    const list = filter
      ? items.filter((c) => c.nearPort.trim().toLowerCase().includes(filter))
      : items.slice();
    const firstKey = this.meta()?.columns[0]?.key ?? '';
    return list.sort((a, b) => {
      const pa = a.nearPort.localeCompare(b.nearPort, undefined, { sensitivity: 'base' });
      if (pa !== 0) return pa;
      return (a[firstKey] || '').localeCompare(b[firstKey] || '', undefined, {
        sensitivity: 'base',
      });
    });
  });

  protected onClose(): void {
    this.showForm.set(false);
    this.editingId.set(null);
    this.closed.emit();
  }

  protected startAdd(): void {
    const fields: PplanPassageRowView = {};
    for (const col of this.meta()?.columns ?? []) fields[col.key] = '';
    this.draftFields.set(fields);
    this.draftNearPort.set(this.defaultPort());
    this.editingId.set(null);
    this.showForm.set(true);
  }

  protected startEdit(item: PplanPassageCatalogView): void {
    const fields: PplanPassageRowView = {};
    for (const col of this.meta()?.columns ?? []) fields[col.key] = item[col.key] || '';
    this.draftFields.set(fields);
    this.draftNearPort.set(item.nearPort);
    this.editingId.set(item.id);
    this.showForm.set(true);
  }

  protected cancelForm(): void {
    this.showForm.set(false);
    this.editingId.set(null);
  }

  protected isClearance(key: string): boolean {
    return key === 'verticalClearance' || key === 'horizontalClearance';
  }

  protected patchDraft(key: string, value: string): void {
    this.draftFields.update((prev) => ({ ...prev, [key]: value }));
  }

  protected submitForm(): void {
    const fields = { ...this.draftFields() };
    const nearPort = this.draftNearPort().trim();
    const editId = this.editingId();
    if (editId) this.update.emit({ id: editId, nearPort, fields });
    else this.add.emit({ nearPort, fields });
    this.showForm.set(false);
    this.editingId.set(null);
  }

  protected summary(item: PplanPassageCatalogView): string {
    const cols = this.meta()?.columns ?? [];
    const parts = cols.map((c) => (item[c.key] || '').trim()).filter(Boolean);
    return parts.slice(0, 4).join(' · ') || '—';
  }
}
