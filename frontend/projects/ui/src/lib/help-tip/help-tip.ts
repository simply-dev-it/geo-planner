import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';

let nextId = 0;
const WIDTH = 280;
const GAP = 6;

/**
 * Compact "?" disclosure for secondary explanations. Opens on hover, keyboard focus or tap;
 * Escape, blur, outside tap and scrolling close it. The text is always available to assistive
 * technology through `aria-describedby`, even while visually hidden.
 */
@Component({
  selector: 'gp-help-tip',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'inline-flex shrink-0',
    '(document:pointerdown)': 'outside($event)',
  },
  template: `
    <button
      type="button"
      [class]="triggerClass()"
      [attr.aria-label]="label()"
      [attr.aria-describedby]="id"
      [attr.aria-expanded]="open()"
      (click)="toggle($event)"
      (mouseenter)="show($event)"
      (mouseleave)="hoverLeave()"
      (focus)="show($event)"
      (blur)="hide()"
      (keydown.escape)="hide()"
    >
      <ng-content>?</ng-content>
    </button>
    <div
      role="tooltip"
      [id]="id"
      class="fixed z-50 rounded-md bg-stone-900 px-2.5 py-1.5 text-left text-xs leading-snug font-normal text-white shadow-lg"
      [class.hidden]="!open()"
      [style.width.px]="width"
      [style.left.px]="position().left"
      [style.top.px]="position().top"
      [style.bottom.px]="position().bottom"
    >
      @if (heading()) {
        <p class="font-semibold">{{ heading() }}</p>
      }
      @for (line of lines(); track $index) {
        <p [class.mt-1]="!$first || heading()">{{ line }}</p>
      }
    </div>
  `,
})
export class HelpTip {
  /** Accessible name of the trigger, e.g. "Wyjaśnienie: OUZ". */
  readonly label = input('Wyjaśnienie');
  readonly text = input<string | readonly string[]>('');
  /** Optional bold first line, e.g. a status name. */
  readonly heading = input<string | null>(null);
  /** `question`: the default round "?" trigger; `plain`: projected content such as an icon. */
  readonly variant = input<'question' | 'plain'>('question');
  protected readonly triggerClass = computed(() =>
    this.variant() === 'plain'
      ? 'inline-flex items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-emerald-700'
      : 'inline-flex size-4 items-center justify-center rounded-full border border-stone-400 bg-white text-[10px] leading-none font-bold text-stone-600 hover:border-emerald-700 hover:text-emerald-800 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-emerald-700',
  );
  protected readonly id = `gp-help-tip-${nextId++}`;
  protected readonly width = WIDTH;
  protected readonly open = signal(false);
  protected readonly position = signal<{ left: number; top: number | null; bottom: number | null }>(
    { left: 0, top: 0, bottom: null },
  );
  protected readonly lines = computed(() => {
    const text = this.text();
    return (typeof text === 'string' ? [text] : [...text]).filter((line) => line.trim());
  });
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private pinned = false;

  constructor() {
    const close = () => this.hide();
    document.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    inject(DestroyRef).onDestroy(() => {
      document.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    });
  }

  protected show(event: Event): void {
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const viewportWidth = document.documentElement.clientWidth || window.innerWidth;
    const left = Math.max(
      8,
      Math.min(rect.left + rect.width / 2 - WIDTH / 2, viewportWidth - WIDTH - 8),
    );
    const below = rect.bottom + GAP;
    this.position.set(
      below > window.innerHeight - 140
        ? { left, top: null, bottom: window.innerHeight - rect.top + GAP }
        : { left, top: below, bottom: null },
    );
    this.open.set(true);
  }

  protected toggle(event: Event): void {
    if (this.pinned && this.open()) {
      this.hide();
      return;
    }
    this.show(event);
    this.pinned = true;
  }

  protected hoverLeave(): void {
    if (!this.pinned) this.open.set(false);
  }

  protected hide(): void {
    this.pinned = false;
    this.open.set(false);
  }

  protected outside(event: Event): void {
    if (this.open() && !this.host.nativeElement.contains(event.target as Node)) this.hide();
  }
}
