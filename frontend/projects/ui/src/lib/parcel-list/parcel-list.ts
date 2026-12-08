import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  output,
} from '@angular/core';
export interface ParcelRow {
  id: string;
  label: string;
  context?: string;
}
@Component({
  selector: 'gp-parcel-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: ` <ul [attr.aria-label]="label()" class="space-y-1.5">
      @for (row of visible(); track row.id) {
        @if (selectable()) {
          <li [attr.data-parcel-id]="row.id">
            <button
              type="button"
              class="w-full rounded-md border border-l-4 px-2 py-1 text-left text-sm"
              [class]="
                row.id === selectedId()
                  ? 'border-[#c2187a] bg-[#fdf0f7] font-semibold'
                  : 'border-transparent bg-stone-50 hover:bg-stone-100'
              "
              [attr.aria-pressed]="row.id === selectedId()"
              [disabled]="disabled()"
              (click)="acted.emit(row.id)"
            >
              {{ row.label }}
              @if (row.context) {
                <small class="block text-xs font-normal text-stone-600">{{ row.context }}</small>
              }
            </button>
          </li>
        } @else {
          <li
            [attr.data-parcel-id]="row.id"
            [attr.aria-current]="row.id === selectedId() ? 'true' : null"
            class="flex items-center gap-2 rounded-lg px-3 py-2"
            [class]="
              row.id === selectedId()
                ? 'bg-[#fdf0f7] ring-1 ring-[#c2187a] ring-inset'
                : 'bg-stone-50'
            "
          >
            <span class="min-w-0 flex-1"
              ><strong class="block text-sm font-medium">{{ row.label }}</strong
              ><small class="block truncate text-xs text-stone-500" [title]="row.context ?? ''">{{
                row.context
              }}</small></span
            >
            @if (!readOnly()) {
              <button
                type="button"
                class="rounded-md px-2 py-1 text-sm font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-40"
                [disabled]="disabled()"
                [attr.aria-label]="action() + ' działkę ' + row.label"
                (click)="acted.emit(row.id)"
              >
                {{ action() === 'Usuń' ? '×' : action() }}
              </button>
            }
          </li>
        }
      }
    </ul>
    @if (rows().length > limit()) {
      <nav
        class="mt-1.5 flex items-center justify-between gap-2 text-xs text-stone-600"
        [attr.aria-label]="'Strony listy: ' + label()"
      >
        <button
          type="button"
          class="rounded-md px-2 py-1 font-semibold text-emerald-800 aria-disabled:opacity-40"
          [attr.aria-disabled]="current() === 0"
          (click)="show(current() - 1)"
        >
          ‹ Poprzednie
        </button>
        <span role="status">{{ range() }} z {{ rows().length }}</span>
        <button
          type="button"
          class="rounded-md px-2 py-1 font-semibold text-emerald-800 aria-disabled:opacity-40"
          [attr.aria-disabled]="current() === last()"
          (click)="show(current() + 1)"
        >
          Następne ›
        </button>
      </nav>
    }`,
})
export class ParcelList {
  readonly rows = input<ParcelRow[]>([]);
  readonly label = input('Wybrane działki');
  readonly action = input('Usuń');
  readonly disabled = input(false);
  readonly readOnly = input(false);
  /** Rows become toggle buttons that choose one parcel instead of carrying an action. */
  readonly selectable = input(false);
  readonly selectedId = input<string | null>(null);
  /** Rows on one page, matching the number of parcels a project can hold. */
  readonly limit = input(10);
  readonly acted = output<string>();
  /** Follows a new choice, e.g. from the map, to the page that holds it. */
  private readonly page = linkedSignal<string | null, number>({
    source: this.selectedId,
    computation: (id, previous) => {
      const index = this.rows().findIndex((row) => row.id === id);
      return index < 0 ? (previous?.value ?? 0) : Math.floor(index / this.limit());
    },
  });
  protected readonly last = computed(() =>
    Math.max(0, Math.ceil(this.rows().length / this.limit()) - 1),
  );
  protected readonly current = computed(() => Math.min(this.page(), this.last()));
  protected readonly visible = computed(() => {
    const start = this.current() * this.limit();
    return this.rows().slice(start, start + this.limit());
  });
  protected readonly range = computed(() => {
    const start = this.current() * this.limit();
    return `${start + 1}–${start + this.visible().length}`;
  });

  protected show(page: number): void {
    this.page.set(Math.min(Math.max(page, 0), this.last()));
  }
}
