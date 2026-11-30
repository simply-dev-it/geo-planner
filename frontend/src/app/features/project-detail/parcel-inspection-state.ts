import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { Project, Provenance, ResolvedParcel } from 'geo-planner-api';
import { ParcelRow } from 'ui';
import { Subscription } from 'rxjs';

import { PROJECT_API } from '../../core/project-api/project-api';
import { parcelNumber } from '../project-creation/working-area';
import { InspectedParcel, neighbourNotice, parcelDetails } from './parcel-details-view';

export type NeighboursLoad =
  'idle' | 'loading' | 'complete' | 'truncated' | 'unavailable' | 'failed';

/** Owns the transient parcel selection and neighbouring parcels of one saved project. */
@Injectable()
export class ParcelInspectionState {
  private readonly api = inject(PROJECT_API);
  private request?: Subscription;
  private readonly project = signal<Project | null>(null);
  private readonly selectedId = signal<string | null>(null);
  private readonly _neighbours = signal<readonly ResolvedParcel[]>([]);
  readonly neighbours = this._neighbours.asReadonly();
  private readonly _neighbourProvenance = signal<Provenance | null>(null);
  readonly neighbourProvenance = this._neighbourProvenance.asReadonly();
  private readonly _load = signal<NeighboursLoad>('idle');
  readonly load = this._load.asReadonly();

  readonly parcels = computed<InspectedParcel[]>(() =>
    (this.project()?.selectedParcels ?? []).flatMap((parcel) =>
      parcel.id && parcel.geometry
        ? [
            {
              ...parcel,
              id: parcel.id,
              geometry: parcel.geometry,
              limitations: [],
              role: 'project' as const,
            },
          ]
        : [],
    ),
  );
  private readonly allRows = computed(() => parcelRows([...this.parcels(), ...this._neighbours()]));
  readonly rows = computed(() => this.allRows().slice(0, this.parcels().length));
  readonly neighbourRows = computed(() => this.allRows().slice(this.parcels().length));
  readonly notice = computed(() => neighbourNotice(this._load(), this._neighbours().length));
  private readonly selectedParcel = computed<InspectedParcel | null>(() => {
    const id = this.selectedId();
    const neighbour = this._neighbours().find((parcel) => parcel.id === id);
    return (
      this.parcels().find((parcel) => parcel.id === id) ??
      (neighbour ? { ...neighbour, role: 'neighbour' } : null)
    );
  });
  /** Full identity of the selected parcel, or null when it is not available any more. */
  readonly selected = computed(() => this.selectedParcel()?.id ?? null);
  readonly details = computed(() => {
    const parcel = this.selectedParcel();
    const project = this.project();
    return parcel && project ? parcelDetails(parcel, project) : null;
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => this.request?.unsubscribe());
  }

  open(project: Project | null): void {
    this.request?.unsubscribe();
    this.project.set(project);
    this.selectedId.set(null);
    this._neighbours.set([]);
    this._neighbourProvenance.set(null);
    this._load.set('idle');
    if (project) this.loadNeighbours();
  }

  /** One read for the project rectangle; also the user's explicit retry. */
  loadNeighbours(): void {
    const project = this.project();
    if (!project || this._load() === 'loading') return;
    this._load.set('loading');
    this.request = this.api
      .findIntersectingParcels({
        crs: 'EPSG:2180',
        axisOrder: 'easting-northing',
        bounds: [...project.workingExtent.bounds],
      })
      .subscribe({
        next: ({ data }) => {
          const subjects = new Set(project.parcelIds);
          this._neighbours.set(data.candidates.filter((parcel) => !subjects.has(parcel.id)));
          this._neighbourProvenance.set(data.provenance);
          this._load.set(data.status);
        },
        error: () => this._load.set('failed'),
      });
  }

  /** Chooses a parcel; choosing the selected one again clears it. */
  toggle(id: string): void {
    this.selectedId.set(this.selected() === id ? null : id);
  }

  clear(): void {
    this.selectedId.set(null);
  }
}

/** A short number is not unique, so repeated numbers also carry a distinguishing context. */
function parcelRows(
  parcels: readonly { id: string; parcelNumber?: string; contextLabel?: string }[],
): ParcelRow[] {
  const rows = parcels.map((parcel) => ({
    id: parcel.id,
    label: parcel.parcelNumber ?? parcelNumber(parcel.id),
    context: parcel.contextLabel,
  }));
  return rows.map(({ id, label, context }) => {
    const same = rows.filter((row) => row.label === label);
    if (same.length === 1) return { id, label };
    const distinct = context && same.filter((row) => row.context === context).length === 1;
    return { id, label, context: distinct ? context : id };
  });
}
