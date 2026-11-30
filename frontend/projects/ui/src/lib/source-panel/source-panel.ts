import { ChangeDetectionStrategy, Component, computed, input, linkedSignal } from '@angular/core';

let nextId = 0;

export interface NoticeItem {
  text: string;
  /** Short context, e.g. the layers a warning applies to. */
  detail?: string | null;
}

export interface NoticeSection {
  id: string;
  title: string;
  items: NoticeItem[];
  /** Whether the items count as notices in the header badge (sources do not). */
  counted?: boolean;
  /** Initially expanded. */
  open?: boolean;
}

/**
 * Collapsible bar that gathers notices and sources in one place: a header badge with the
 * notice count, then one disclosure section per notice type. Only counted sections show a
 * number, so the visible numbers always add up to the badge. Presentational only.
 */
@Component({
  selector: 'gp-source-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex min-h-0 flex-col' },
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
              class="rounded-full bg-amber-100 px-1.5 text-[11px] leading-4 font-semibold text-amber-900"
              [attr.aria-label]="count() + ' ' + noticeWord()"
              >{{ count() }}</span
            >
          }
        </span>
        <span aria-hidden="true">{{ open() ? '▾' : '▸' }}</span>
      </button>
      @if (open()) {
        <div [id]="listId" class="min-h-0 overflow-auto px-3 pb-2 text-xs">
          @for (section of visibleSections(); track section.id) {
            <details
              class="group border-t border-stone-100 py-1.5"
              [attr.data-notice-section]="section.id"
              [open]="section.open ?? false"
            >
              <summary
                class="flex cursor-pointer list-none items-center gap-2 font-semibold text-stone-800 [&::-webkit-details-marker]:hidden"
              >
                <span aria-hidden="true" class="text-stone-400 group-open:rotate-90">▸</span>
                <span class="flex-1">{{ section.title }}</span>
                @if (section.counted) {
                  <span class="font-normal text-stone-500">{{ section.items.length }}</span>
                }
              </summary>
              <ul class="mt-1 space-y-1 pl-4 text-stone-700">
                @for (item of section.items; track $index) {
                  <li>
                    {{ item.text }}
                    @if (item.detail) {
                      <span class="text-stone-500"> · {{ item.detail }}</span>
                    }
                  </li>
                }
              </ul>
            </details>
          }
        </div>
      }
    </section>
  `,
})
export class SourcePanel {
  readonly sections = input<NoticeSection[]>([]);
  readonly title = input('Źródła i ograniczenia');
  readonly expanded = input(false);
  protected readonly open = linkedSignal(() => this.expanded());
  protected readonly listId = `gp-source-panel-${nextId++}`;
  protected readonly visibleSections = computed(() =>
    this.sections().filter((section) => section.items.length),
  );
  protected readonly count = computed(() =>
    this.sections()
      .filter((section) => section.counted)
      .reduce((sum, section) => sum + section.items.length, 0),
  );

  /** Polish plural of "zgłoszenie" for the badge's accessible label. */
  protected noticeWord(): string {
    const n = this.count();
    if (n === 1) return 'zgłoszenie';
    const tens = n % 100;
    return n % 10 >= 2 && n % 10 <= 4 && (tens < 12 || tens > 14) ? 'zgłoszenia' : 'zgłoszeń';
  }
}
