import {
  Component,
  computed,
  DestroyRef,
  ElementRef,
  HostListener,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import type { Port } from '../../models/crew.models';
import type { PplanPilotPort } from '../../models/pplan-pilot-library.models';
import {
  normalizePilotPortName,
  pilotPortHomeCode,
} from '../../utils/pplan-pilot-library.util';

interface PanelPos {
  top: number;
  left: number;
  width: number;
  maxHeight: number;
}

export interface PilotPortOption {
  id: string;
  name: string;
  code: string;
  book: string;
  paragraph: string;
  search: string;
}

@Component({
  selector: 'app-pplan-pilot-port-select',
  templateUrl: './pplan-pilot-port-select.component.html',
  styleUrl: './pplan-pilot-port-select.component.css',
})
export class PplanPilotPortSelectComponent {
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly destroyRef = inject(DestroyRef);

  readonly ports = input<PplanPilotPort[]>([]);
  readonly homePorts = input<readonly Pick<Port, 'name' | 'code'>[]>([]);
  readonly value = input('');
  readonly valueChange = output<string>();

  private readonly trigger = viewChild<ElementRef<HTMLButtonElement>>('trigger');
  private readonly filterField = viewChild<ElementRef<HTMLInputElement>>('filterField');
  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');

  protected readonly open = signal(false);
  protected readonly query = signal('');
  protected readonly activeIndex = signal(0);
  protected readonly panelPos = signal<PanelPos>({ top: 0, left: 0, width: 280, maxHeight: 320 });

  protected readonly options = computed<PilotPortOption[]>(() =>
    [...this.ports()]
      .sort((a, b) => a.name.localeCompare(b.name) || a.book.localeCompare(b.book))
      .map((port) => ({
        id: port.id,
        name: port.name,
        code: pilotPortHomeCode(port, this.homePorts()),
        book: port.book,
        paragraph: port.paragraph,
        search: normalizePilotPortName(
          [port.name, port.search, port.book, port.paragraph, pilotPortHomeCode(port, this.homePorts())].join(
            ' ',
          ),
        ),
      })),
  );

  protected readonly selected = computed(() => this.options().find((p) => p.id === this.value()) ?? null);

  protected readonly filtered = computed(() => {
    const q = normalizePilotPortName(this.query());
    const raw = this.query().trim().toLowerCase();
    const opts = this.options();
    if (!q && !raw) return opts;
    return opts.filter(
      (p) =>
        p.search.includes(q) ||
        p.code.toLowerCase().includes(raw) ||
        p.book.toLowerCase().includes(raw) ||
        p.name.toLowerCase().includes(raw),
    );
  });

  constructor() {
    const onScroll = (): void => {
      if (this.open()) this.repositionPanel();
    };
    document.addEventListener('scroll', onScroll, true);
    this.destroyRef.onDestroy(() => {
      document.removeEventListener('scroll', onScroll, true);
      const el = this.panel()?.nativeElement;
      if (el?.isConnected && el.parentElement === document.body) el.remove();
    });
  }

  @HostListener('document:mousedown', ['$event'])
  protected onDocMouseDown(event: MouseEvent): void {
    if (!this.open()) return;
    const t = event.target as Node | null;
    if (t && this.host.nativeElement.contains(t)) return;
    if (t && this.panel()?.nativeElement.contains(t)) return;
    this.closePanel();
  }

  @HostListener('window:resize')
  protected onViewportChange(): void {
    if (this.open()) this.repositionPanel();
  }

  protected toggle(): void {
    if (this.open()) this.closePanel();
    else this.openPanel();
  }

  protected onTriggerKeydown(event: KeyboardEvent): void {
    if (event.key !== 'ArrowDown' && event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    if (!this.open()) this.openPanel();
  }

  protected onQueryInput(event: Event): void {
    const el = event.target as HTMLInputElement | null;
    this.query.set(el?.value ?? '');
    this.activeIndex.set(0);
    queueMicrotask(() => this.repositionPanel());
  }

  protected onFilterKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.closePanel();
      this.trigger()?.nativeElement.focus();
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      this.moveActive(1);
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      this.moveActive(-1);
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      const hit = this.filtered()[this.activeIndex()];
      if (hit) this.pick(hit.id);
      else if (!this.query().trim()) this.pick('');
    }
  }

  protected pick(id: string, event?: MouseEvent): void {
    event?.preventDefault();
    event?.stopPropagation();
    this.valueChange.emit(id);
    this.closePanel();
    this.trigger()?.nativeElement.focus();
  }

  private moveActive(delta: number): void {
    const n = this.filtered().length;
    if (!n) return;
    const next = (this.activeIndex() + delta + n) % n;
    this.activeIndex.set(next);
    requestAnimationFrame(() => this.scrollActiveIntoView());
  }

  private scrollActiveIntoView(): void {
    const panel = this.panel()?.nativeElement;
    const list = panel?.querySelector('.ppsel-panel__list');
    const row = panel?.querySelector(`[data-idx="${this.activeIndex()}"]`);
    if (!(list instanceof HTMLElement) || !(row instanceof HTMLElement)) return;
    const listRect = list.getBoundingClientRect();
    const rowRect = row.getBoundingClientRect();
    if (rowRect.top < listRect.top) list.scrollTop -= listRect.top - rowRect.top;
    else if (rowRect.bottom > listRect.bottom) list.scrollTop += rowRect.bottom - listRect.bottom;
  }

  private openPanel(): void {
    this.query.set('');
    this.activeIndex.set(0);
    this.open.set(true);
    this.whenPanelReady();
  }

  private whenPanelReady(attempt = 0): void {
    requestAnimationFrame(() => {
      if (!this.open()) return;
      if (!this.panel()?.nativeElement || !this.filterField()?.nativeElement) {
        if (attempt < 12) this.whenPanelReady(attempt + 1);
        return;
      }
      this.attachPanelToBody();
      this.repositionPanel();
      const selected = this.filtered().findIndex((p) => p.id === this.value());
      this.activeIndex.set(selected >= 0 ? selected : 0);
      this.filterField()?.nativeElement.focus();
      requestAnimationFrame(() => this.scrollActiveIntoView());
    });
  }

  private closePanel(): void {
    this.open.set(false);
    this.query.set('');
  }

  private attachPanelToBody(): void {
    const el = this.panel()?.nativeElement;
    if (!el) return;
    if (el.parentElement !== document.body) document.body.appendChild(el);
  }

  private repositionPanel(): void {
    const btn = this.trigger()?.nativeElement;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const gap = 6;
    const preferBelow = window.innerHeight - rect.bottom - gap;
    const preferAbove = rect.top - gap;
    const maxH = 340;
    const openUp = preferBelow < 180 && preferAbove > preferBelow;
    const available = openUp ? preferAbove : preferBelow;
    const maxHeight = Math.max(160, Math.min(maxH, available));
    const top = openUp ? Math.max(8, rect.top - gap - maxHeight) : rect.bottom + gap;
    const width = Math.min(Math.max(rect.width, 280), window.innerWidth - 16);
    const left = Math.min(Math.max(8, rect.left), window.innerWidth - width - 8);
    this.panelPos.set({ top, left, width, maxHeight });
  }
}
