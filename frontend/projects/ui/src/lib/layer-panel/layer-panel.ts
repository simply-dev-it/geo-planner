import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';

import { HelpTip } from '../help-tip/help-tip';

/** Readiness reported by the server plus a client-observed rendering failure. */
export type LayerRowStatus =
  'ready' | 'stale' | 'pending' | 'no_coverage' | 'failed' | 'unavailable' | 'render_failed';

/** Miniature of how a layer is drawn on the map; decorative, the label carries meaning. */
export interface LayerLegend {
  kind: 'image' | 'fill' | 'outline' | 'dashed' | 'line' | 'label';
  color: string;
  /** Optional second colour, e.g. the fill of a zone or the text of a label. */
  accent?: string;
}

export interface LayerRow {
  id: string;
  label: string;
  visible: boolean;
  status: LayerRowStatus;
  legend?: LayerLegend | null;
  /** Server explanation of a non-ready state. */
  statusDetail?: string | null;
  /** What the layer shows, its source and limitations; shown once, in the status tip. */
  info?: string[];
  /** A visibility command for this row is in flight. */
  busy?: boolean;
  /** Per-row command failure shown next to the switch. */
  error?: string | null;
}

export interface LayerVisibilityChange {
  id: string;
  visible: boolean;
}

const STATUS_LABELS: Record<LayerRowStatus, string> = {
  ready: 'Gotowa',
  stale: 'Nieaktualna',
  pending: 'W przygotowaniu',
  no_coverage: 'Brak pokrycia',
  failed: 'Błąd źródła',
  unavailable: 'Niedostępna',
  render_failed: 'Błąd obrazu',
};

const DRAWABLE: ReadonlySet<LayerRowStatus> = new Set(['ready', 'stale']);
const NOT_DRAWN = 'Włączona, ale nic nie jest rysowane.';

@Component({
  selector: 'gp-layer-panel',
  imports: [HelpTip],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex min-h-0 flex-col' },
  template: `
    <section class="flex min-h-0 flex-1 flex-col" [attr.aria-label]="title()">
      <button
        type="button"
        class="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm font-semibold text-stone-800"
        [attr.aria-expanded]="open()"
        aria-controls="gp-layer-panel-list"
        (click)="open.set(!open())"
      >
        <span>{{ title() }}</span>
        <span aria-hidden="true">{{ open() ? '▾' : '▸' }}</span>
      </button>
      @if (open()) {
        <div id="gp-layer-panel-list" class="min-h-0 overflow-auto px-3 pb-2">
          @if (loading()) {
            <p role="status" class="text-xs text-stone-600">Wczytywanie warstw…</p>
          } @else if (error()) {
            <div role="alert" class="space-y-2 text-xs text-red-900">
              <p>{{ error() }}</p>
              <button
                type="button"
                class="rounded-md border border-red-300 px-2 py-1 font-semibold hover:bg-red-50"
                (click)="retried.emit()"
              >
                Spróbuj ponownie
              </button>
            </div>
          } @else {
            <ul class="divide-y divide-stone-100">
              @for (row of rows(); track row.id) {
                <li
                  class="py-1.5"
                  [attr.data-layer-id]="row.id"
                  [attr.data-layer-status]="row.status"
                >
                  <div class="flex items-center gap-2">
                    <input
                      type="checkbox"
                      class="size-4 shrink-0 accent-emerald-700"
                      [id]="'gp-layer-' + row.id"
                      [checked]="row.visible"
                      [disabled]="row.busy"
                      [attr.aria-describedby]="'gp-layer-status-' + row.id"
                      (change)="toggle(row, $event)"
                    />
                    <label
                      class="flex min-w-0 flex-1 items-center gap-2 text-sm"
                      [class.text-stone-900]="drawable(row.status)"
                      [class.text-stone-400]="!drawable(row.status)"
                      [for]="'gp-layer-' + row.id"
                    >
                      <svg
                        aria-hidden="true"
                        viewBox="0 0 20 14"
                        class="h-3.5 w-5 shrink-0 overflow-visible"
                        [class.opacity-35]="!drawable(row.status)"
                        [class.grayscale]="!drawable(row.status)"
                      >
                        @if (row.legend; as legend) {
                          @switch (legend.kind) {
                            @case ('image') {
                              <rect x="0.5" y="0.5" width="19" height="13" rx="2" fill="#7d9a5b" />
                              <path
                                d="M0.5 9 L6 5 L10 8 L14 4 L19.5 8 V13.5 H0.5Z"
                                fill="#b59a6a"
                              />
                              <rect x="3" y="2" width="4" height="3" fill="#c96d4a" />
                            }
                            @case ('fill') {
                              <rect
                                x="0.5"
                                y="0.5"
                                width="9.5"
                                height="13"
                                [attr.fill]="legend.color"
                                fill-opacity="0.55"
                                [attr.stroke]="legend.color"
                              />
                              <rect
                                x="10"
                                y="0.5"
                                width="9.5"
                                height="13"
                                [attr.fill]="legend.accent ?? legend.color"
                                fill-opacity="0.55"
                                [attr.stroke]="legend.accent ?? legend.color"
                              />
                            }
                            @case ('outline') {
                              <rect
                                x="1"
                                y="1"
                                width="18"
                                height="12"
                                rx="1"
                                fill="none"
                                [attr.stroke]="legend.color"
                                stroke-width="2"
                              />
                              @if (legend.accent) {
                                <text
                                  x="10"
                                  y="10"
                                  text-anchor="middle"
                                  font-size="7"
                                  font-weight="700"
                                  [attr.fill]="legend.accent"
                                >
                                  12
                                </text>
                              }
                            }
                            @case ('dashed') {
                              <rect
                                x="1"
                                y="1"
                                width="18"
                                height="12"
                                [attr.fill]="legend.color"
                                fill-opacity="0.15"
                                [attr.stroke]="legend.color"
                                stroke-width="1.6"
                                stroke-dasharray="3 2"
                              />
                            }
                            @case ('line') {
                              <path
                                d="M0 11 C6 11 8 3 14 3 S20 6 20 6"
                                fill="none"
                                [attr.stroke]="legend.color"
                                stroke-width="2.2"
                              />
                            }
                            @case ('label') {
                              <text
                                x="10"
                                y="11"
                                text-anchor="middle"
                                font-size="10"
                                font-weight="700"
                                [attr.fill]="legend.color"
                              >
                                ul.
                              </text>
                            }
                          }
                        }
                      </svg>
                      <span class="truncate">{{ row.label }}</span>
                    </label>
                    @if (row.busy) {
                      <span role="status" [id]="'gp-layer-status-' + row.id" class="inline-flex">
                        <svg
                          aria-hidden="true"
                          viewBox="0 0 16 16"
                          class="size-4 animate-spin text-stone-500"
                        >
                          <circle
                            cx="8"
                            cy="8"
                            r="6"
                            fill="none"
                            stroke="currentColor"
                            stroke-width="2"
                            stroke-dasharray="26 12"
                          />
                        </svg>
                        <span class="sr-only">Zapisywanie…</span>
                      </span>
                    } @else {
                      <span [id]="'gp-layer-status-' + row.id" class="sr-only">{{
                        statusText(row)
                      }}</span>
                      <gp-help-tip
                        variant="plain"
                        [label]="row.label + ': ' + statusLabel(row.status)"
                        [heading]="statusLabel(row.status)"
                        [text]="tipLines(row)"
                      >
                        <svg aria-hidden="true" viewBox="0 0 16 16" class="size-[18px]">
                          @switch (row.status) {
                            @case ('ready') {
                              <circle cx="8" cy="8" r="7" fill="#047857" />
                              <path
                                d="M4.5 8.2 7 10.6 11.5 5.6"
                                fill="none"
                                stroke="#fff"
                                stroke-width="1.8"
                                stroke-linecap="round"
                                stroke-linejoin="round"
                              />
                            }
                            @case ('stale') {
                              <circle cx="8" cy="8" r="7" fill="#d97706" />
                              <path
                                d="M8 4.2v4.6M8 11.3v.3"
                                stroke="#fff"
                                stroke-width="1.9"
                                stroke-linecap="round"
                              />
                            }
                            @case ('pending') {
                              <circle
                                cx="8"
                                cy="8"
                                r="6.2"
                                fill="#fff"
                                stroke="#0369a1"
                                stroke-width="1.6"
                              />
                              <path
                                d="M8 4.6V8l2.4 1.6"
                                fill="none"
                                stroke="#0369a1"
                                stroke-width="1.6"
                                stroke-linecap="round"
                              />
                            }
                            @case ('no_coverage') {
                              <circle
                                cx="8"
                                cy="8"
                                r="6.2"
                                fill="#fff"
                                stroke="#78716c"
                                stroke-width="1.6"
                                stroke-dasharray="2.4 1.8"
                              />
                            }
                            @case ('unavailable') {
                              <circle
                                cx="8"
                                cy="8"
                                r="6.2"
                                fill="#fff"
                                stroke="#78716c"
                                stroke-width="1.6"
                              />
                              <path d="M3.8 12.2 12.2 3.8" stroke="#78716c" stroke-width="1.6" />
                            }
                            @default {
                              <circle cx="8" cy="8" r="7" fill="#b91c1c" />
                              <path
                                d="M5.4 5.4l5.2 5.2M10.6 5.4l-5.2 5.2"
                                stroke="#fff"
                                stroke-width="1.8"
                                stroke-linecap="round"
                              />
                            }
                          }
                        </svg>
                      </gp-help-tip>
                    }
                  </div>
                  @if (row.error) {
                    <p role="alert" class="mt-1 pl-6 text-xs text-red-800">{{ row.error }}</p>
                  }
                </li>
              }
            </ul>
          }
        </div>
      }
    </section>
  `,
})
export class LayerPanel {
  readonly rows = input<LayerRow[]>([]);
  readonly title = input('Warstwy');
  readonly loading = input(false);
  readonly error = input<string | null>(null);
  readonly visibilityChanged = output<LayerVisibilityChange>();
  readonly retried = output<void>();
  protected readonly open = signal(true);

  protected statusLabel(status: LayerRowStatus): string {
    return STATUS_LABELS[status];
  }

  /** Short status for assistive technology; the tip holds the detail. */
  protected statusText(row: LayerRow): string {
    const label = STATUS_LABELS[row.status];
    return row.visible && !this.drawable(row.status) ? `${label}. ${NOT_DRAWN}` : label;
  }

  /** Everything about the layer, in one place: why, what, from where. */
  protected tipLines(row: LayerRow): string[] {
    return [
      row.statusDetail ?? '',
      row.visible && !this.drawable(row.status) ? NOT_DRAWN : '',
      ...(row.info ?? []),
    ].filter((line) => line);
  }

  protected drawable(status: LayerRowStatus): boolean {
    return DRAWABLE.has(status);
  }

  protected toggle(row: LayerRow, event: Event): void {
    const target = event.target as HTMLInputElement;
    const visible = target.checked;
    // The parent owns visibility; restore the switch until it confirms the change.
    target.checked = row.visible;
    this.visibilityChanged.emit({ id: row.id, visible });
  }
}
