import { Component, effect, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ClickOutsideDirective } from '../../directives/click-outside.directive';
import type { PplanFillCheck, PplanFillStep } from '../../utils/pplan-fill-check.util';

export type PplanFillDropKind = 'condition' | 'tideDep' | 'tideArr';

@Component({
  selector: 'app-pplan-fill-order',
  imports: [RouterLink, ClickOutsideDirective],
  templateUrl: './pplan-fill-order.component.html',
  styleUrl: './pplan-fill-order.component.css',
})
export class PplanFillOrderComponent {
  constructor() {
    effect((onCleanup) => {
      if (!this.open()) return;
      const html = document.documentElement;
      const body = document.body;
      const prevHtml = html.style.overflow;
      const prevBody = body.style.overflow;
      html.style.overflow = 'hidden';
      body.style.overflow = 'hidden';
      const stopWheel = (event: WheelEvent) => {
        const target = event.target;
        if (!(target instanceof Node)) return;
        const modal = document.querySelector('.pplan-fill-modal');
        if (modal?.contains(target)) return;
        event.preventDefault();
      };
      document.addEventListener('wheel', stopWheel, { passive: false });
      onCleanup(() => {
        html.style.overflow = prevHtml;
        body.style.overflow = prevBody;
        document.removeEventListener('wheel', stopWheel);
      });
    });
  }

  readonly open = input(false);
  readonly check = input.required<PplanFillCheck>();
  readonly dropOver = input<PplanFillDropKind | null>(null);
  readonly conditionName = input('');
  readonly tideDepHeights = input(false);
  readonly tideArrHeights = input(false);

  readonly pickCondition = output<void>();
  readonly pickTide = output<'dep' | 'arr'>();
  readonly dropOverChange = output<PplanFillDropKind | null>();
  readonly conditionDrop = output<DragEvent>();
  readonly tideDrop = output<{ event: DragEvent; side: 'dep' | 'arr' }>();
  readonly openStep = output<PplanFillStep>();
  readonly closed = output<void>();

  protected statusLabel(step: PplanFillStep): string {
    if (step.status === 'done' && step.detail.startsWith('No tide table')) return 'No table';
    if (step.status === 'done') return 'Done';
    if (step.status === 'mismatch') return 'Mismatch';
    if (step.status === 'review') return 'Review';
    return 'Missing';
  }

  protected isDrop(step: PplanFillStep): boolean {
    return step.action === 'condition' || step.action === 'tideDep' || step.action === 'tideArr';
  }

  protected dropKind(step: PplanFillStep): PplanFillDropKind {
    if (step.action === 'tideDep') return 'tideDep';
    if (step.action === 'tideArr') return 'tideArr';
    return 'condition';
  }

  protected filesFor(step: PplanFillStep): string {
    if (step.action === 'condition') return this.conditionName();
    return '';
  }

  protected tideHeightsLoaded(step: PplanFillStep): boolean {
    if (step.action === 'tideDep') return this.tideDepHeights();
    if (step.action === 'tideArr') return this.tideArrHeights();
    return false;
  }

  protected onDropClick(step: PplanFillStep): void {
    if (step.action === 'tideDep') this.pickTide.emit('dep');
    else if (step.action === 'tideArr') this.pickTide.emit('arr');
    else this.pickCondition.emit();
  }

  protected onDragOver(event: DragEvent, step: PplanFillStep): void {
    event.preventDefault();
    event.stopPropagation();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    this.dropOverChange.emit(this.dropKind(step));
  }

  protected onDragLeave(event: DragEvent, step: PplanFillStep): void {
    const related = event.relatedTarget as Node | null;
    if (related && (event.currentTarget as Node).contains(related)) return;
    if (this.dropOver() === this.dropKind(step)) this.dropOverChange.emit(null);
  }

  protected onDrop(event: DragEvent, step: PplanFillStep): void {
    event.preventDefault();
    event.stopPropagation();
    this.dropOverChange.emit(null);
    if (step.action === 'tideDep') this.tideDrop.emit({ event, side: 'dep' });
    else if (step.action === 'tideArr') this.tideDrop.emit({ event, side: 'arr' });
    else this.conditionDrop.emit(event);
  }
}
