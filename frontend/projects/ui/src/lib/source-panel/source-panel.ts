import { ChangeDetectionStrategy, Component, input, linkedSignal } from '@angular/core';

import { HelpTip } from '../help-tip/help-tip';

let nextId = 0;

export interface SourceItem {
  label: string;
  value: string;
  /** Optional explanation of the term, offered behind a help tip. */
  help?: string;
}

/**
 * Collapsible "source and limitations" bar: a short definition list and a list of
 * limitations. Presentational only.
 */
@Component({
  selector: 'gp-source-panel',
  imports: [HelpTip],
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
        <span>{{ title() }}</span>
        <span aria-hidden="true">{{ open() ? '▾' : '▸' }}</span>
      </button>
      @if (open()) {
        <div [id]="listId" class="min-h-0 overflow-auto px-3 pb-2.5 text-xs">
          <dl class="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
            @for (item of items(); track item.label) {
              <dt class="flex items-center gap-1 text-stone-500">
                {{ item.label }}
                @if (item.help) {
                  <gp-help-tip [label]="'Wyjaśnienie: ' + item.label" [text]="item.help" />
                }
              </dt>
              <dd class="min-w-0 break-words text-stone-800">{{ item.value }}</dd>
            }
          </dl>
          @if (notes().length) {
            <ul class="mt-2 space-y-0.5 text-amber-900">
              @for (note of notes(); track $index) {
                <li class="flex gap-1"><span aria-hidden="true">⚠</span>{{ note }}</li>
              }
            </ul>
          }
        </div>
      }
    </section>
  `,
})
export class SourcePanel {
  readonly items = input<SourceItem[]>([]);
  /** Limitations and warnings, shown as a short list. */
  readonly notes = input<string[]>([]);
  readonly title = input('Źródło i ograniczenia');
  readonly expanded = input(false);
  protected readonly open = linkedSignal(() => this.expanded());
  protected readonly listId = `gp-source-panel-${nextId++}`;
}
