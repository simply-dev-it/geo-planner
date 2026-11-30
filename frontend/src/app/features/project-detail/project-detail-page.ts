import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  ViewChild,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Project } from 'geo-planner-api';
import { LayerPanel, LayerVisibilityChange, ParcelPanel, SourcePanel } from 'ui';

import { areaSummary } from '../../core/map/area-summary';
import { parcelCountLabel } from '../project-creation/working-area';
import { AoiMapAdapter } from '../project-creation/aoi-map-adapter';
import { noticeSections } from './layer-rows';
import { ParcelInspectionState } from './parcel-inspection-state';
import { ProjectDetailState } from './project-detail-state';

type Bar = 'parcels' | 'layers' | 'sources';

/** Below this map width, panels cover part of the project instead of shrinking it. */
const MIN_FRAMED_WIDTH = 1100;

@Component({
  selector: 'app-project-detail-page',
  providers: [ProjectDetailState, ParcelInspectionState],
  imports: [RouterLink, LayerPanel, ParcelPanel, SourcePanel],
  template: `
    <section class="saved-map">
      <div
        #mapHost
        class="map"
        role="region"
        aria-label="Mapa zapisanego projektu"
        [attr.aria-busy]="loading() || (!rendered() && !error())"
        tabindex="0"
        (keydown.escape)="inspection.clear()"
      ></div>
      <div class="panels">
        <div class="left-stack">
          <div class="title-card">
            <a routerLink="/projects/new" class="text-xs text-emerald-800">← Nowy projekt</a>
            @if (project(); as item) {
              <h1>{{ item.name }}</h1>
              <dl class="sizes">
                <dt>Obszar projektu</dt>
                <dd>
                  {{ round(item.workingExtent.widthMetres) }} ×
                  {{ round(item.workingExtent.heightMetres) }} m ·
                  <strong>{{ summary()?.area }}</strong>
                </dd>
                @if (summary()?.parcels) {
                  <dt>{{ parcelCountLabel(item.parcelIds.length) }} (z geometrii)</dt>
                  <dd>
                    <strong>{{ summary()?.parcels }}</strong>
                  </dd>
                  <dt>Margines od działek</dt>
                  <dd>{{ summary()?.margin }}</dd>
                } @else {
                  <dt>Działki</dt>
                  <dd>{{ parcelCountLabel(item.parcelIds.length) }}</dd>
                }
              </dl>
            }
            @if (loading()) {
              <p role="status">Otwieranie projektu…</p>
            }
            @if (error()) {
              <p role="alert">{{ error() }}</p>
            }
          </div>
          @if (project()) {
            <div class="card parcel-card">
              <gp-parcel-panel
                [rows]="inspection.rows()"
                [neighbours]="inspection.neighbourRows()"
                [notice]="inspection.notice()"
                [details]="inspection.details()"
                [open]="openBars().has('parcels')"
                (openChange)="setBar('parcels', $event)"
                (chosen)="inspection.toggle($event)"
                (cleared)="inspection.clear()"
                (retried)="inspection.loadNeighbours()"
              />
            </div>
          }
        </div>
        @if (project()) {
          <div class="side-stack">
            <div class="card layer-card">
              <gp-layer-panel
                [rows]="layerRows()"
                [loading]="layersLoad() === 'loading' || layersLoad() === 'idle'"
                [error]="
                  layersLoad() === 'failed' ? 'Nie udało się wczytać warstw projektu.' : null
                "
                [open]="openBars().has('layers')"
                (openChange)="setBar('layers', $event)"
                (visibilityChanged)="setVisibility($event)"
                (retried)="retryLayers()"
              />
            </div>
            <div class="card source-card">
              <gp-source-panel
                [sections]="notices()"
                [open]="openBars().has('sources')"
                (openChange)="setBar('sources', $event)"
              />
            </div>
          </div>
        }
      </div>
    </section>
  `,
  styles: [
    `
      :host {
        display: block;
        height: 100%;
        min-height: 0;
      }
      .saved-map {
        height: 100%;
        position: relative;
      }
      .map {
        height: 100%;
        width: 100%;
        background: #e5ecde;
      }
      .panels {
        position: absolute;
        inset: 16px 12px 12px;
        display: flex;
        justify-content: space-between;
        gap: 8px;
        pointer-events: none;
      }
      .left-stack,
      .side-stack {
        /* One width for the title card and every bar. */
        flex: 0 1 320px;
        min-width: 0;
        min-height: 0;
        display: flex;
        flex-direction: column;
        gap: 8px;
      }
      .title-card,
      .card {
        box-sizing: border-box;
        border: 1px solid #d8e3d6;
        border-radius: 9px;
        background: #fffffff5;
        box-shadow: 0 3px 16px #193f2512;
        pointer-events: auto;
      }
      .title-card {
        flex: none;
        padding: 12px 18px;
      }
      .title-card h1 {
        font-size: 20px;
        font-weight: 650;
        margin: 5px 0;
      }
      .sizes {
        display: grid;
        grid-template-columns: auto 1fr;
        gap: 1px 10px;
        font-size: 12px;
      }
      .sizes dt {
        color: #57534e;
      }
      .sizes dd {
        text-align: right;
      }
      .card {
        min-height: 0;
        display: flex;
        flex-direction: column;
      }
      .parcel-card {
        flex: 0 1 auto;
      }
      /* Layers keep priority; the sources bar gives up space first. */
      .layer-card {
        flex: 0 1 auto;
        min-height: 132px;
      }
      .source-card {
        flex: 0 4 auto;
        min-height: 38px;
      }
      /* A collapsed bar shrinks to its header height and keeps the column width. */
      .card:has(> * > section > button[aria-expanded='false']) {
        flex: 0 0 auto;
        min-height: 0;
      }
      /* Top left of the map, beside the panel, as in the project creator. */
      :host ::ng-deep .ol-zoom {
        inset: 16px auto auto 348px;
      }
      @media (max-width: 759px) {
        .panels {
          inset: 8px 12px;
          flex-direction: column;
          justify-content: flex-start;
        }
        .left-stack,
        .side-stack {
          display: contents;
        }
        .title-card {
          margin: 0 0 auto 40px;
          padding: 8px 12px;
        }
        .title-card h1 {
          font-size: 16px;
          margin: 0;
        }
        .sizes {
          font-size: 11px;
          gap: 0 8px;
        }
        :host ::ng-deep .ol-zoom {
          inset: 8px auto auto 8px;
        }
        /* One open bar plus two headers stay within half of the map. */
        .card {
          flex: 0 0 auto;
          min-height: 0;
          max-height: calc(50% - 92px);
        }
      }
    `,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectDetailPage implements OnInit, OnDestroy {
  @ViewChild('mapHost', { static: true }) private mapHost!: ElementRef<HTMLElement>;
  private readonly route = inject(ActivatedRoute);
  private readonly state = inject(ProjectDetailState);
  readonly inspection = inject(ParcelInspectionState);
  private readonly narrow = globalThis.matchMedia('(max-width: 759px)');
  private readonly resized = () => {
    this.arrange();
  };
  private map?: AoiMapAdapter;
  private readonly mapError = signal<string | null>(null);
  readonly parcelCountLabel = parcelCountLabel;
  readonly round = Math.round;
  readonly project = this.state.project;
  readonly loading = this.state.loading;
  readonly openBars = signal<ReadonlySet<Bar>>(new Set(['parcels', 'layers']));
  readonly summary = computed(() => {
    const project = this.state.project();
    return project
      ? areaSummary(
          this.inspection.parcels().map((parcel) => parcel.geometry),
          project.workingExtent.bounds,
        )
      : null;
  });
  readonly rendered = signal(false);
  readonly attributions = signal<readonly string[]>([]);
  readonly error = computed(() => this.state.error() ?? this.mapError());
  readonly layerRows = this.state.layerRows;
  readonly layersLoad = this.state.layersLoad;
  /** Notices and sources gathered in one bar; map attributions live there too. */
  readonly notices = computed(() => {
    const project = this.state.project();
    return project
      ? noticeSections(
          project,
          this.state.layers(),
          this.attributions(),
          this.inspection.neighbourProvenance(),
        )
      : [];
  });
  private overlaysGeneration = 0;

  constructor() {
    effect(() => {
      const project = this.state.project();
      untracked(() => {
        this.inspection.open(project);
        if (project && !this.map) this.render(project);
      });
    });
    effect(() => {
      const neighbours = this.inspection.neighbours();
      if (this.state.project()) this.map?.setContextParcels([...neighbours]);
    });
    effect(() => {
      const selected = this.inspection.selected();
      if (!this.state.project()) return;
      this.map?.setSelectedParcel(selected);
      // On a narrow screen a choice made on the map must reveal its details.
      if (selected)
        untracked(() => {
          this.setBar('parcels', true);
        });
    });
    effect(() => {
      const project = this.state.project();
      const generation = this.state.layersGeneration();
      const overlays = this.state.overlays();
      const parcelsVisible = this.state.parcelsVisible();
      const map = this.map;
      if (!map || !project) return;
      if (generation !== this.overlaysGeneration) {
        this.overlaysGeneration = generation;
        untracked(() => map.setEvidenceOverlays(overlays));
      } else {
        overlays.forEach((overlay) => map.setEvidenceVisible(overlay.id, overlay.visible));
      }
      map.setParcelsVisible(parcelsVisible);
    });
    effect(() => {
      const limit = this.state.zoomLimitResolution();
      if (this.state.project()) this.map?.limitZoomToResolution(limit);
    });
  }

  setVisibility(change: LayerVisibilityChange): void {
    this.state.setVisibility(change.id, change.visible);
  }

  retryLayers(): void {
    this.state.loadLayers();
  }

  ngOnInit(): void {
    this.narrow.addEventListener('change', this.resized);
    this.state.open(this.route.snapshot.paramMap.get('id'));
  }

  private render(project: Project): void {
    this.map = new AoiMapAdapter(this.mapHost.nativeElement, this.state.tileUrl, {
      onPoint: () => undefined,
      onExtentChanged: () => undefined,
      onRenderComplete: () => this.rendered.set(true),
      onTileError: () => this.mapError.set('Podkład mapy jest niedostępny.'),
      onParcelChosen: (id) => this.inspection.toggle(id),
      onAttributionsChanged: (texts) => this.attributions.set(texts),
      onEvidenceTileError: (layerId) => this.state.markRenderFailed(layerId),
      onEvidenceTileLoaded: (layerId) => this.state.markRenderRecovered(layerId),
    });
    this.map.setProjectFrame(project.workingExtent.bounds);
    const parcels = this.inspection.parcels();
    const labels = this.inspection.rows();
    this.map.setParcels(parcels);
    this.map.setParcelLabels(
      labels.map(({ id, label, context }) => ({ id, text: label, context })),
    );
    this.arrange();
  }

  /** On narrow screens the bars share one sheet, so only one of them may be open. */
  setBar(bar: Bar, open: boolean): void {
    this.openBars.update((bars) => {
      const next = new Set(open && this.narrow.matches ? [] : bars);
      if (open) next.add(bar);
      else next.delete(bar);
      return next;
    });
  }

  /** Adapts open bars and the framed map area to the current layout. */
  private arrange(): void {
    const host = this.mapHost.nativeElement;
    if (this.narrow.matches) {
      if (this.openBars().size > 1)
        this.openBars.set(new Set([this.inspection.selected() ? 'parcels' : 'layers']));
      this.map?.setFramePadding(136, 8, Math.round(host.clientHeight / 2), 8);
    } else if (host.clientWidth >= MIN_FRAMED_WIDTH) {
      this.map?.setFramePadding(0, 340, 0, 340);
    } else {
      this.map?.setFramePadding(0, 0, 0, 0);
    }
  }

  ngOnDestroy(): void {
    this.narrow.removeEventListener('change', this.resized);
    this.map?.destroy();
  }
}
