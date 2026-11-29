import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { EvidenceLayerId, Project, ProjectLayer } from 'geo-planner-api';
import { LayerRow, SourceItem } from 'ui';
import { Subscription } from 'rxjs';

import { PROJECT_API, baseMapTileTemplate } from '../../core/project-api/project-api';
import { layerRow, projectSourceItems, projectSourceNotes } from './layer-rows';

export type LayersLoad = 'idle' | 'loading' | 'ready' | 'failed';

/** A drawable raster evidence layer for the map adapter, in bottom-to-top order. */
export interface EvidenceOverlayView {
  id: EvidenceLayerId;
  tileUrl: string;
  visible: boolean;
}

const DRAWABLE = new Set(['ready', 'stale']);
const MAX_OVERZOOM = 2;

/** Owns loading of one saved project and its evidence layers for the read-only project map. */
@Injectable()
export class ProjectDetailState {
  private readonly api = inject(PROJECT_API);
  private request?: Subscription;
  private layersRequest?: Subscription;
  private readonly toggles = new Map<EvidenceLayerId, Subscription>();
  private readonly _project = signal<Project | null>(null);
  readonly project = this._project.asReadonly();
  private readonly _loading = signal(false);
  readonly loading = this._loading.asReadonly();
  private readonly _error = signal<string | null>(null);
  readonly error = this._error.asReadonly();
  readonly tileUrl = baseMapTileTemplate(this.api);

  private readonly _layers = signal<readonly ProjectLayer[]>([]);
  /** Layers in fixed bottom-to-top render order. */
  readonly layers = this._layers.asReadonly();
  private readonly _layersLoad = signal<LayersLoad>('idle');
  readonly layersLoad = this._layersLoad.asReadonly();
  /** Increments on each successful list load so the map rebuilds overlays only then. */
  private readonly _layersGeneration = signal(0);
  readonly layersGeneration = this._layersGeneration.asReadonly();
  private readonly busy = signal<ReadonlySet<EvidenceLayerId>>(new Set());
  private readonly toggleErrors = signal<ReadonlyMap<EvidenceLayerId, string>>(new Map());
  private readonly renderFailures = signal<ReadonlySet<EvidenceLayerId>>(new Set());

  /** Panel rows with the top-most layer first. */
  readonly layerRows = computed<LayerRow[]>(() =>
    [...this._layers()].reverse().map((layer) =>
      layerRow(layer, {
        busy: this.busy().has(layer.id),
        error: this.toggleErrors().get(layer.id) ?? null,
        renderFailed: this.renderFailures().has(layer.id),
      }),
    ),
  );

  /** Project-level provenance for the sources bar. */
  readonly sourceItems = computed<SourceItem[]>(() => {
    const project = this._project();
    return project ? projectSourceItems(project) : [];
  });
  readonly sourceNotes = computed<string[]>(() => {
    const project = this._project();
    return project ? projectSourceNotes(project) : [];
  });

  readonly overlays = computed<EvidenceOverlayView[]>(() => {
    const project = this._project();
    if (!project) return [];
    return this._layers()
      .filter((layer) => layer.kind === 'raster' && DRAWABLE.has(layer.readiness))
      .map((layer) => ({
        id: layer.id,
        tileUrl: this.api.projectLayerTileTemplate(project.id, layer.id),
        visible: layer.visible,
      }));
  });

  /**
   * Finest view resolution allowed: drawable raster artifacts may be magnified at most
   * MAX_OVERZOOM times, so baked-in labels stay legible. Null when no raster declares one.
   */
  readonly zoomLimitResolution = computed<number | null>(() => {
    const resolutions = this._layers()
      .filter((layer) => layer.kind === 'raster' && DRAWABLE.has(layer.readiness))
      .map((layer) => layer.provenance.resolution)
      .filter((value): value is number => value !== null);
    return resolutions.length ? Math.min(...resolutions) / MAX_OVERZOOM : null;
  });

  readonly parcelsVisible = computed(
    () => this._layers().find((layer) => layer.kind === 'project-parcels')?.visible ?? true,
  );

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.request?.unsubscribe();
      this.cancelLayerRequests();
    });
  }

  open(id: string | null): void {
    this.request?.unsubscribe();
    this.cancelLayerRequests();
    this._project.set(null);
    this._error.set(null);
    this._layers.set([]);
    this._layersLoad.set('idle');
    let request;
    try {
      if (!id) throw new Error('Missing project ID');
      request = this.api.get(id);
    } catch {
      this._loading.set(false);
      this._error.set('Nieprawidłowy identyfikator projektu.');
      return;
    }
    this._loading.set(true);
    this.request = request.subscribe({
      next: ({ data }) => {
        this._loading.set(false);
        this._project.set(data);
        this.loadLayers();
      },
      error: () => {
        this._loading.set(false);
        this._error.set('Nie udało się otworzyć projektu.');
      },
    });
  }

  /** Loads, or after a failure reloads, the project's evidence layers. */
  loadLayers(): void {
    const project = this._project();
    if (!project) return;
    this.cancelLayerRequests();
    this._layersLoad.set('loading');
    this.layersRequest = this.api.layers(project.id).subscribe({
      next: ({ data }) => {
        this._layers.set(data.layers);
        this.renderFailures.set(new Set());
        this._layersLoad.set('ready');
        this._layersGeneration.update((value) => value + 1);
      },
      error: () => this._layersLoad.set('failed'),
    });
  }

  /** Persists a visibility preference; the switch changes only after confirmation. */
  setVisibility(layerId: string, visible: boolean): void {
    const project = this._project();
    const layer = this._layers().find((entry) => entry.id === layerId);
    if (!project || !layer || this.busy().has(layer.id) || layer.visible === visible) return;
    const id = layer.id;
    this.busy.update((ids) => new Set(ids).add(id));
    this.toggleErrors.update((errors) => {
      const next = new Map(errors);
      next.delete(id);
      return next;
    });
    const done = () => {
      this.toggles.delete(id);
      this.busy.update((ids) => {
        const next = new Set(ids);
        next.delete(id);
        return next;
      });
    };
    this.toggles.set(
      id,
      this.api.setLayerVisibility(project.id, id, visible).subscribe({
        next: ({ data }) => {
          done();
          this._layers.update((layers) => layers.map((entry) => (entry.id === id ? data : entry)));
        },
        error: () => {
          done();
          this.toggleErrors.update((errors) =>
            new Map(errors).set(id, 'Nie zapisano zmiany widoczności. Spróbuj ponownie.'),
          );
        },
      }),
    );
  }

  /** Records that a drawable layer's imagery failed to load in the browser. */
  markRenderFailed(layerId: string): void {
    const layer = this._layers().find((entry) => entry.id === layerId);
    if (!layer || this.renderFailures().has(layer.id)) return;
    this.renderFailures.update((ids) => new Set(ids).add(layer.id));
  }

  private cancelLayerRequests(): void {
    this.layersRequest?.unsubscribe();
    this.toggles.forEach((subscription) => subscription.unsubscribe());
    this.toggles.clear();
    this.busy.set(new Set());
    this.toggleErrors.set(new Map());
  }
}
