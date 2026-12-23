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
import type { PplanReportingWaypointChoice } from '../../utils/pplan-reporting-position.util';

interface PanelPos {
  top: number;
  left: number;
  width: number;
  maxHeight: number;
}

@Component({
  selector: 'app-pplan-waypoint-pick',
  templateUrl: './pplan-waypoint-pick.component.html',
  styleUrl: './pplan-waypoint-pick.component.css',
})
export class PplanWaypointPickComponent {
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly destroyRef = inject(DestroyRef);

  readonly waypoints = input<PplanReportingWaypointChoice[]>([]);
  readonly value = input('');
  readonly valueChange = output<string>();

  private readonly trigger = viewChild<ElementRef<HTMLButtonElement>>('trigger');
  private readonly filterField = viewChild<ElementRef<HTMLInputElement>>('filterField');
  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');

  protected readonly open = signal(false);
  protected readonly query = signal('');
  protected readonly activeIndex = signal(0);
  protected readonly panelPos = signal<PanelPos>({ top: 0, left: 0, width: 280, maxHeight: 320 });
  private panelEl: HTMLElement | null = null;

  protected readonly selected = computed(() => {
    const value = this.value().trim();
    if (!value) return null;
    return this.waypoints().find((wp) => wp.position === value) ?? null;
  });

  protected readonly filtered = computed(() => {
    const q = this.query().trim().toLowerCase();
    const rows = this.waypoints();
    if (!q) return rows;
    return rows.filter((wp) => wp.search.includes(q));
  });

  constructor() {
    const onScroll = (): void => {
      if (this.open()) this.repositionPanel();
    };
    document.addEventListener('scroll', onScroll, true);
    this.destroyRef.onDestroy(() => {
      document.removeEventListener('scroll', onScroll, true);
      this.detachPanel();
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
      if (hit) this.pick(hit.position);
    }
  }

  protected pick(position: string, event?: MouseEvent): void {
    event?.preventDefault();
    event?.stopPropagation();
    this.valueChange.emit(position);
    this.closePanel();
    this.trigger()?.nativeElement.focus();
  }

  private moveActive(delta: number): void {
    const n = this.filtered().length;
    if (!n) return;
    const next = (this.activeIndex() + delta + n) % n;
    this.activeIndex.set(next);
    requestAnimationFrame(() => {
      const row = this.panel()?.nativeElement.querySelector(`[data-idx="${next}"]`);
      row?.scrollIntoView({ block: 'nearest' });
    });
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
      const selected = this.filtered().findIndex((wp) => wp.position === this.value().trim());
      this.activeIndex.set(selected >= 0 ? selected : 0);
      this.filterField()?.nativeElement.focus();
      requestAnimationFrame(() => {
        const row = this.panel()?.nativeElement.querySelector(`[data-idx="${this.activeIndex()}"]`);
        row?.scrollIntoView({ block: 'nearest' });
      });
    });
  }

  private closePanel(): void {
    this.open.set(false);
    this.query.set('');
    this.detachPanel();
  }

  private attachPanelToBody(): void {
    const el = this.panel()?.nativeElement;
    if (!el) return;
    this.panelEl = el;
    if (el.parentElement !== document.body) document.body.appendChild(el);
  }

  private detachPanel(): void {
    const el = this.panelEl ?? this.panel()?.nativeElement ?? null;
    if (el?.isConnected && el.parentElement === document.body) el.remove();
    this.panelEl = null;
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
