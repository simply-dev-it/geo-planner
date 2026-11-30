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
import { Project, ResolvedParcel } from 'geo-planner-api';
import { LayerPanel, LayerVisibilityChange, SourcePanel } from 'ui';

import { parcelCountLabel } from '../project-creation/working-area';
import { AoiMapAdapter } from '../project-creation/aoi-map-adapter';
import { noticeSections } from './layer-rows';
import { ProjectDetailState } from './project-detail-state';

@Component({
  selector: 'app-project-detail-page',
  providers: [ProjectDetailState],
  imports: [RouterLink, LayerPanel, SourcePanel],
  template: `
    <section class="saved-map">
      <div
        #mapHost
        class="map"
        role="region"
        aria-label="Mapa zapisanego projektu"
        [attr.aria-busy]="loading() || (!rendered() && !error())"
        tabindex="0"
      ></div>
      <div class="title-card">
        <a routerLink="/projects/new" class="text-xs text-emerald-800">← Nowy projekt</a>
        @if (project(); as item) {
          <h1>{{ item.name }}</h1>
          <span class="text-xs text-stone-500"
            >Wycinek projektu · {{ round(item.workingExtent.widthMetres) }} ×
            {{ round(item.workingExtent.heightMetres) }} m ·
            {{ parcelCountLabel(item.parcelIds.length) }}</span
          >
        }
        @if (loading()) {
          <p role="status">Otwieranie projektu…</p>
        }
        @if (error()) {
          <p role="alert">{{ error() }}</p>
        }
      </div>
      @if (project()) {
        <div class="side-stack">
          <div class="card layer-card">
            <gp-layer-panel
              [rows]="layerRows()"
              [loading]="layersLoad() === 'loading' || layersLoad() === 'idle'"
              [error]="layersLoad() === 'failed' ? 'Nie udało się wczytać warstw projektu.' : null"
              (visibilityChanged)="setVisibility($event)"
              (retried)="retryLayers()"
            />
          </div>
          <div class="card source-card">
            <gp-source-panel [sections]="notices()" />
          </div>
        </div>
      }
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
      .title-card {
        position: absolute;
        top: 16px;
        left: 52px;
        /* Same width as the layer and sources panels. */
        width: min(320px, calc(100% - 70px));
        box-sizing: border-box;
        border: 1px solid #d8e3d6;
        border-radius: 9px;
        background: #fffffff0;
        padding: 12px 18px;
        box-shadow: 0 3px 16px #193f2512;
      }
      .title-card h1 {
        font-size: 20px;
        font-weight: 650;
        margin: 5px 0;
      }
      .side-stack {
        position: absolute;
        top: 16px;
        right: 12px;
        bottom: 12px;
        width: min(320px, calc(100% - 24px));
        display: flex;
        flex-direction: column;
        gap: 8px;
        pointer-events: none;
      }
      .card {
        min-height: 0;
        display: flex;
        flex-direction: column;
        border: 1px solid #d8e3d6;
        border-radius: 9px;
        background: #fffffff5;
        box-shadow: 0 3px 16px #193f2512;
        pointer-events: auto;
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
      @media (max-width: 759px) {
        .title-card {
          right: 12px;
          left: 52px;
        }
        .side-stack {
          top: auto;
          bottom: 8px;
          left: 12px;
          right: 12px;
          width: auto;
          max-height: 50%;
          justify-content: flex-end;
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
  private map?: AoiMapAdapter;
  private readonly mapError = signal<string | null>(null);
  readonly parcelCountLabel = parcelCountLabel;
  readonly round = Math.round;
  readonly project = this.state.project;
  readonly loading = this.state.loading;
  readonly rendered = signal(false);
  readonly attributions = signal<readonly string[]>([]);
  readonly error = computed(() => this.state.error() ?? this.mapError());
  readonly layerRows = this.state.layerRows;
  readonly layersLoad = this.state.layersLoad;
  /** Notices and sources gathered in one bar; map attributions live there too. */
  readonly notices = computed(() => {
    const project = this.state.project();
    return project ? noticeSections(project, this.state.layers(), this.attributions()) : [];
  });
  private overlaysGeneration = 0;

  constructor() {
    effect(() => {
      const project = this.state.project();
      if (project && !this.map) this.render(project);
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
    this.state.open(this.route.snapshot.paramMap.get('id'));
  }

  private render(project: Project): void {
    this.map = new AoiMapAdapter(this.mapHost.nativeElement, this.state.tileUrl, {
      onPoint: () => undefined,
      onExtentChanged: () => undefined,
      onRenderComplete: () => this.rendered.set(true),
      onTileError: () => this.mapError.set('Podkład mapy jest niedostępny.'),
      onAttributionsChanged: (texts) => this.attributions.set(texts),
      onEvidenceTileError: (layerId) => this.state.markRenderFailed(layerId),
      onEvidenceTileLoaded: (layerId) => this.state.markRenderRecovered(layerId),
    });
    this.map.setProjectFrame(project.workingExtent.bounds);
    const parcels: ResolvedParcel[] = project.selectedParcels.flatMap((parcel) =>
      parcel.id && parcel.geometry
        ? [
            {
              id: parcel.id,
              geometry: parcel.geometry,
              crs: parcel.crs,
              axisOrder: parcel.axisOrder,
              source: parcel.source,
              sourceDataDate: parcel.sourceDataDate,
              limitations: [],
            },
          ]
        : [],
    );
    this.map.setParcels(parcels);
  }

  ngOnDestroy(): void {
    this.map?.destroy();
  }
}
