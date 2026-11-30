import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterRenderEffect,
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
        <span>{{ title() }}</span>
        <span aria-hidden="true">{{ open() ? '▾' : '▸' }}</span>
      </button>
      @if (open()) {
        <div #body [id]="listId" class="min-h-0 overflow-auto px-3 pb-2">
          <div aria-live="polite">
            @if (details(); as item) {
              <article
                class="mb-2 rounded-lg border border-[#c2187a] bg-white px-3 py-2 text-xs"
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
          <h3 class="mt-1 mb-1 text-xs font-semibold text-stone-600">
            Działki projektu ({{ rows().length }})
          </h3>
          @if (rows().length) {
            <gp-parcel-list
              label="Działki projektu"
              [rows]="rows()"
              [selectable]="true"
              [selectedId]="details()?.id ?? null"
              (acted)="chosen.emit($event)"
            />
          } @else {
            <p class="text-xs text-stone-600">Projekt nie ma wybranych działek.</p>
          }
          <h3 class="mt-3 mb-1 text-xs font-semibold text-stone-600">
            Sąsiednie działki{{ neighbours().length ? ' (' + neighbours().length + ')' : '' }}
          </h3>
          @if (notice(); as item) {
            <p
              role="status"
              class="mb-1 text-xs"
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
              [selectedId]="details()?.id ?? null"
              (acted)="chosen.emit($event)"
            />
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
  private readonly body = viewChild<ElementRef<HTMLElement>>('body');
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  constructor() {
    // Details open above the lists, so bring them into view for every new selection.
    afterRenderEffect(() => {
      if (this.details()?.id) this.body()?.nativeElement.scrollTo?.({ top: 0 });
    });
  }

  /** Clears the selection and returns focus to the row it came from. */
  protected clear(): void {
    const id = this.details()?.id;
    if (!id) return;
    const row = [...this.host.nativeElement.querySelectorAll<HTMLElement>('[data-parcel-id]')].find(
      (node) => node.dataset['parcelId'] === id,
    );
    row?.querySelector('button')?.focus({ preventScroll: true });
    this.cleared.emit();
  }
}
