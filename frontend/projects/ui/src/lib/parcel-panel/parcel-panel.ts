import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterRenderEffect,
  computed,
  inject,
  input,
  model,
  output,
  viewChild,
} from '@angular/core';

import { ParcelList, type ParcelRow } from '../parcel-list/parcel-list';

export interface ParcelDetailSection {
  title: string;
  rows: { label: string; value: string }[];
}

/** One selected parcel; sections keep source data and derived values apart. */
export interface ParcelDetails {
  id: string;
  title: string;
  role: string;
  sections: ParcelDetailSection[];
}

export interface ParcelNotice {
  text: string;
  tone: 'info' | 'warning';
  retry?: boolean;
}

let nextId = 0;

/** Collapsible bar with selectable project and neighbouring parcels. Presentational only. */
@Component({
  selector: 'gp-parcel-panel',
  imports: [ParcelList],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex min-h-0 flex-col', '(keydown.escape)': 'clear()' },
  template: `
    <section class="flex min-h-0 flex-1 flex-col" [attr.aria-label]="title()">
      <button
        type="button"
        class="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm font-semibold text-stone-800"
        [attr.aria-expanded]="open()"
        [attr.aria-controls]="listId"
        (click)="open.set(!open())"
      >
        <span class="flex items-center gap-2">
          {{ title() }}
          @if (count()) {
            <span
              class="rounded-full bg-stone-100 px-1.5 text-[11px] leading-4 font-semibold text-stone-700"
              [attr.aria-label]="count() + ' ' + parcelWord()"
              >{{ count() }}</span
            >
          }
        </span>
        <span aria-hidden="true">{{ open() ? '▾' : '▸' }}</span>
      </button>
      @if (open()) {
        <div
          #body
          [id]="listId"
          class="min-h-32 shrink-[1000] overflow-auto px-3 pb-2 text-xs max-[759px]:min-h-14"
        >
          <details
            class="group border-t border-stone-100 py-1.5"
            data-parcel-section="project"
            open
          >
            <summary
              class="flex cursor-pointer list-none items-center gap-2 font-semibold text-stone-800 [&::-webkit-details-marker]:hidden"
            >
              <span aria-hidden="true" class="text-stone-400 group-open:rotate-90">▸</span>
              <span class="flex-1">Działki projektu</span>
              <span class="font-normal text-stone-500">{{ rows().length }}</span>
            </summary>
            <div class="mt-1.5">
              @if (rows().length) {
                <gp-parcel-list
                  label="Działki projektu"
                  [rows]="rows()"
                  [selectable]="true"
                  [selectedId]="selectedId()"
                  (acted)="chosen.emit($event)"
                />
              } @else {
                <p class="text-stone-600">Projekt nie ma wybranych działek.</p>
              }
            </div>
          </details>
          <details class="group border-t border-stone-100 py-1.5" data-parcel-section="neighbours">
            <summary
              class="flex cursor-pointer list-none items-center gap-2 font-semibold text-stone-800 [&::-webkit-details-marker]:hidden"
            >
              <span aria-hidden="true" class="text-stone-400 group-open:rotate-90">▸</span>
              <span class="flex-1">Sąsiednie działki</span>
              @if (neighbours().length) {
                <span class="font-normal text-stone-500">{{ neighbours().length }}</span>
              }
            </summary>
            <div class="mt-1.5">
              @if (notice(); as item) {
                <p
                  role="status"
                  class="mb-1"
                  [class]="item.tone === 'warning' ? 'text-amber-900' : 'text-stone-600'"
                >
                  {{ item.text }}
                  @if (item.retry) {
                    <button type="button" class="font-semibold underline" (click)="retried.emit()">
                      Spróbuj ponownie
                    </button>
                  }
                </p>
              }
              @if (neighbours().length) {
                <gp-parcel-list
                  label="Sąsiednie działki"
                  [rows]="neighbours()"
                  [selectable]="true"
                  [selectedId]="selectedId()"
                  (acted)="chosen.emit($event)"
                />
              }
            </div>
          </details>
        </div>
        <div #card class="min-h-0 overflow-auto" aria-live="polite">
          @if (details(); as item) {
            <article
              class="mx-3 mt-1 mb-2 rounded-lg border border-[#c2187a] bg-white px-3 py-2 text-xs"
              [attr.data-selected-parcel]="item.id"
            >
              <div class="flex items-start justify-between gap-2">
                <div>
                  <h2 class="text-sm font-semibold text-stone-900">{{ item.title }}</h2>
                  <p class="text-stone-600">{{ item.role }}</p>
                </div>
                <button
                  type="button"
                  class="px-1 text-base leading-none text-stone-600"
                  aria-label="Zamknij szczegóły działki"
                  (click)="clear()"
                >
                  ×
                </button>
              </div>
              @for (section of item.sections; track section.title) {
                <h3 class="mt-2 border-t border-stone-200 pt-1.5 font-semibold text-stone-600">
                  {{ section.title }}
                </h3>
                <dl class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 gap-y-0.5">
                  @for (row of section.rows; track row.label) {
                    <dt class="text-stone-600">{{ row.label }}</dt>
                    <dd class="text-right wrap-break-word text-stone-900">{{ row.value }}</dd>
                  }
                </dl>
              }
            </article>
          }
        </div>
      }
    </section>
  `,
})
export class ParcelPanel {
  readonly title = input('Działki');
  readonly rows = input<ParcelRow[]>([]);
  readonly neighbours = input<ParcelRow[]>([]);
  readonly notice = input<ParcelNotice | null>(null);
  readonly details = input<ParcelDetails | null>(null);
  readonly open = model(true);
  readonly chosen = output<string>();
  readonly cleared = output<void>();
  readonly retried = output<void>();
  protected readonly listId = `gp-parcel-panel-${nextId++}`;
  protected readonly selectedId = computed(() => this.details()?.id ?? null);
  protected readonly count = computed(() => this.rows().length + this.neighbours().length);
  private readonly body = viewChild<ElementRef<HTMLElement>>('body');
  private readonly card = viewChild<ElementRef<HTMLElement>>('card');
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  constructor() {
    // A new choice, e.g. from the map, opens its sublist and keeps the row above the details.
    afterRenderEffect(() => {
      const id = this.selectedId();
      const body = this.body()?.nativeElement;
      if (!id || !body) return;
      const row = this.row(id);
      const section = row?.closest('details');
      if (section) section.open = true;
      const card = this.card()?.nativeElement;
      if (card) card.scrollTop = 0;
      reveal(body, row);
    });
  }

  /** Clears the selection and returns focus to the row it came from. */
  protected clear(): void {
    const id = this.details()?.id;
    if (!id) return;
    const row = this.row(id);
    const section = row?.closest('details');
    const target =
      section && !section.open ? section.querySelector('summary') : row?.querySelector('button');
    target?.focus({ preventScroll: true });
    this.cleared.emit();
  }

  /** Polish plural of "działka" for the badge's accessible label. */
  protected parcelWord(): string {
    const n = this.count();
    if (n === 1) return 'działka';
    const tens = n % 100;
    return n % 10 >= 2 && n % 10 <= 4 && (tens < 12 || tens > 14) ? 'działki' : 'działek';
  }

  private row(id: string): HTMLElement | undefined {
    return [...this.host.nativeElement.querySelectorAll<HTMLElement>('[data-parcel-id]')].find(
      (node) => node.dataset['parcelId'] === id,
    );
  }
}

/** Scrolls only the list, and only as far as needed to show the whole row. */
function reveal(body: HTMLElement, row: HTMLElement | undefined): void {
  if (!row) return;
  const view = body.getBoundingClientRect();
  const target = row.getBoundingClientRect();
  if (target.top < view.top) body.scrollTop -= view.top - target.top;
  else if (target.bottom > view.bottom) body.scrollTop += target.bottom - view.bottom;
}
