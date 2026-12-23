import {
  AfterViewInit,
  Directive,
  ElementRef,
  OnDestroy,
  Renderer2,
  booleanAttribute,
  inject,
  input,
} from '@angular/core';
import { stepClockTime, stepDecimalValue } from '../utils/decimal-step.util';

/**
 * Numeric text field: ↑↓ and optional steppers change the value by a fixed step.
 * Keeps the field as text so comma decimals and values like 8.47 stay intact.
 */
@Directive({
  selector: 'input[appDecimalStep]',
})
export class DecimalStepDirective implements AfterViewInit, OnDestroy {
  private readonly el = inject(ElementRef<HTMLInputElement>);
  private readonly renderer = inject(Renderer2);

  readonly appDecimalStep = input.required<number>();
  readonly appDecimalStepMin = input<number | null>(null);
  readonly appDecimalStepMax = input<number | null>(null);
  readonly appDecimalStepButtons = input(true, { transform: booleanAttribute });

  private readonly teardown: (() => void)[] = [];

  ngAfterViewInit(): void {
    const field = this.el.nativeElement;
    if (field.dataset['decimalStep'] === '1') return;
    field.dataset['decimalStep'] = '1';
    field.setAttribute('inputmode', 'decimal');

    this.teardown.push(
      this.renderer.listen(field, 'keydown', (e: KeyboardEvent) => {
        if (field.disabled || field.readOnly) return;
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          this.step(field, 1);
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          this.step(field, -1);
        }
      }),
    );

    if (!this.appDecimalStepButtons()) return;
    this.wrapWithButtons(field);
  }

  ngOnDestroy(): void {
    this.teardown.forEach((off) => off());
  }

  private wrapWithButtons(field: HTMLInputElement): void {
    const parent = field.parentNode;
    if (!parent) return;

    const wrapper = this.renderer.createElement('div');
    this.renderer.addClass(wrapper, 'num-input');
    this.renderer.insertBefore(parent, wrapper, field);
    this.renderer.removeChild(parent, field);
    this.renderer.appendChild(wrapper, field);
    this.renderer.addClass(field, 'num-input__field');

    const spin = this.renderer.createElement('div');
    this.renderer.addClass(spin, 'num-input__spin');

    const upBtn = this.makeBtn('Increase', 'num-input__spin-btn--up', '▲');
    const downBtn = this.makeBtn('Decrease', 'num-input__spin-btn--down', '▼');
    this.renderer.appendChild(spin, upBtn);
    this.renderer.appendChild(spin, downBtn);
    this.renderer.appendChild(wrapper, spin);

    this.teardown.push(
      this.renderer.listen(upBtn, 'mousedown', (e: Event) => e.preventDefault()),
      this.renderer.listen(downBtn, 'mousedown', (e: Event) => e.preventDefault()),
      this.renderer.listen(upBtn, 'click', (e: Event) => {
        e.preventDefault();
        this.step(field, 1);
        field.focus();
      }),
      this.renderer.listen(downBtn, 'click', (e: Event) => {
        e.preventDefault();
        this.step(field, -1);
        field.focus();
      }),
    );
  }

  private makeBtn(title: string, extraClass: string, label: string): HTMLButtonElement {
    const btn = this.renderer.createElement('button') as HTMLButtonElement;
    this.renderer.setAttribute(btn, 'type', 'button');
    this.renderer.setAttribute(btn, 'tabindex', '-1');
    this.renderer.setAttribute(btn, 'title', title);
    this.renderer.addClass(btn, 'num-input__spin-btn');
    this.renderer.addClass(btn, extraClass);
    this.renderer.setProperty(btn, 'textContent', label);
    return btn;
  }

  private step(field: HTMLInputElement, direction: 1 | -1): void {
    const raw = field.value;
    if (raw.trim() && !this.looksNumeric(raw)) return;
    const next = stepDecimalValue(
      raw,
      this.appDecimalStep(),
      direction,
      this.appDecimalStepMin(),
      this.appDecimalStepMax(),
    );
    if (next === raw) return;
    field.value = next;
    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.dispatchEvent(new Event('change', { bubbles: true }));
  }

  private looksNumeric(raw: string): boolean {
    const text = raw.trim().replace(',', '.');
    return /^-?\d*\.?\d+$/.test(text) || /^-?\d+\.$/.test(text);
  }
}

/** Tide time `HH:MM`: ↑↓ change by one minute. */
@Directive({
  selector: 'input[appTimeStep]',
})
export class TimeStepDirective implements AfterViewInit, OnDestroy {
  private readonly el = inject(ElementRef<HTMLInputElement>);
  private readonly renderer = inject(Renderer2);
  private off: (() => void) | null = null;

  ngAfterViewInit(): void {
    const field = this.el.nativeElement;
    this.off = this.renderer.listen(field, 'keydown', (e: KeyboardEvent) => {
      if (field.disabled || field.readOnly) return;
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
      const next = stepClockTime(field.value, e.key === 'ArrowUp' ? 1 : -1);
      if (!next) return;
      e.preventDefault();
      field.value = next;
      field.dispatchEvent(new Event('input', { bubbles: true }));
      field.dispatchEvent(new Event('change', { bubbles: true }));
    });
  }

  ngOnDestroy(): void {
    this.off?.();
  }
}
