import Feature from 'ol/Feature.js';
import type ImageTile from 'ol/ImageTile.js';
import type Tile from 'ol/Tile.js';
import TileState from 'ol/TileState.js';
import {
  CONTEXT_PARCEL_STYLE,
  NEIGHBOUR_PARCEL_STYLE,
  PROJECT_PARCEL_STYLE,
  SELECTED_PARCEL_STYLE,
} from '../../core/map/parcel-styles';
import { validWorkingArea } from './working-area';
import Map from 'ol/Map.js';
import Overlay from 'ol/Overlay.js';
import { containsCoordinate, getArea } from 'ol/extent.js';
import type MapBrowserEvent from 'ol/MapBrowserEvent.js';
import View from 'ol/View.js';
import MultiPoint from 'ol/geom/MultiPoint.js';
import MultiPolygon from 'ol/geom/MultiPolygon.js';
import Polygon from 'ol/geom/Polygon.js';
import ExtentInteraction from 'ol/interaction/Extent.js';
import TileLayer from 'ol/layer/Tile.js';
import VectorLayer from 'ol/layer/Vector.js';
import { get as getProjection, transform } from 'ol/proj.js';
import { register } from 'ol/proj/proj4.js';
import VectorSource from 'ol/source/Vector.js';
import XYZ from 'ol/source/XYZ.js';
import CircleStyle from 'ol/style/Circle.js';
import Fill from 'ol/style/Fill.js';
import Stroke from 'ol/style/Stroke.js';
import Style from 'ol/style/Style.js';
import { unByKey } from 'ol/Observable.js';
import type { EventsKey } from 'ol/events.js';
import proj4 from 'proj4';

type Point = [number, number];
type Bounds = [number, number, number, number];
interface Parcel {
  id: string;
  geometry: { crs: 'EPSG:2180'; axisOrder: 'easting-northing' } & (
    { type: 'Polygon'; coordinates: Point[][] } | { type: 'MultiPolygon'; coordinates: Point[][][] }
  );
}
interface Callbacks {
  /** A drawn parcel was clicked: outline, suggestion or chosen parcel. Nothing is changed. */
  onParcelChosen?(id: string): void;
  onViewportChanged?(bounds: Bounds): void;
  onRenderComplete?(): void;
  onExtentChanged(bounds: Bounds): void;
  onTileError(): void;
  onTileLoaded?(): void;
  onDrawFinished?(): void;
  onAttributionsChanged?(attributions: readonly string[]): void;
  onEvidenceTileError?(layerId: string): void;
  /** A tile of an evidence layer loaded; lets a layer recover from an earlier failure. */
  onEvidenceTileLoaded?(layerId: string): void;
}

/** A drawable evidence raster served on the product tile grid. */
export interface EvidenceOverlay {
  id: string;
  tileUrl: string;
  visible: boolean;
}

/** Accessible map label of a project parcel. */
export interface ParcelLabel {
  id: string;
  text: string;
  /** Distinguishes parcels with the same number for assistive technology. */
  context?: string;
}

/** Labels of parcels drawn smaller than this would only cover them. */
const MIN_LABELLED_PIXELS = 28;

/** Bounds untrusted attribution headers per tile source (base map or one overlay). */
const MAX_ATTRIBUTIONS = 5;
const BASE_SOURCE = 'base';
const MAX_ATTRIBUTION_LENGTH = 200;

/** Normalizes untrusted tile attribution header text for plain-text display. */
export function normalizeAttribution(value: string | null): string | null {
  if (!value) return null;
  let text = '';
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    text += code < 0x20 || code === 0x7f ? ' ' : char;
  }
  text = text.replace(/\s+/g, ' ').trim();
  if (!text) return null;
  return text.length > MAX_ATTRIBUTION_LENGTH
    ? `${text.slice(0, MAX_ATTRIBUTION_LENGTH - 1)}…`
    : text;
}

proj4.defs(
  'EPSG:2180',
  '+proj=tmerc +lat_0=0 +lon_0=19 +k=0.9993 +x_0=500000 +y_0=-5300000 +ellps=GRS80 +units=m +no_defs +type=crs',
);
register(proj4);

const projection = getProjection('EPSG:2180')!;
projection.setExtent([-1000000, -1000000, 2000000, 2000000]);

const boxStyle = new Style({
  fill: new Fill({ color: 'rgba(0, 110, 190, 0.12)' }),
  stroke: new Stroke({ color: '#006ebe', width: 2 }),
});
const handleStyle = new Style({
  image: new CircleStyle({
    radius: 5,
    fill: new Fill({ color: '#fff' }),
    stroke: new Stroke({ color: '#006ebe', width: 2 }),
  }),
  geometry: (feature) => {
    const geometry = feature.getGeometry();
    if (!geometry) return undefined;
    const [minX, minY, maxX, maxY] = geometry.getExtent();
    const midX = (minX + maxX) / 2;
    const midY = (minY + maxY) / 2;
    return new MultiPoint([
      [minX, minY],
      [midX, minY],
      [maxX, minY],
      [maxX, midY],
      [maxX, maxY],
      [midX, maxY],
      [minX, maxY],
      [minX, midY],
    ]);
  },
});

function assertTileTemplate(tileUrl: string): void {
  if (
    !/^\/(?!\/)[^\s\\?#]*$/.test(tileUrl) ||
    !['{z}', '{x}', '{y}'].every((part) => tileUrl.includes(part))
  ) {
    throw new Error('Tile URL must be a same-origin XYZ path');
  }
}

function validPolygon(coordinates: Point[][]): boolean {
  return (
    Array.isArray(coordinates) &&
    coordinates.length > 0 &&
    coordinates.every(
      (ring) =>
        Array.isArray(ring) &&
        ring.length >= 4 &&
        ring.every(
          (point) => Array.isArray(point) && point.length === 2 && point.every(Number.isFinite),
        ) &&
        ring[0][0] === ring[ring.length - 1][0] &&
        ring[0][1] === ring[ring.length - 1][1],
    )
  );
}

class RectangleInteraction extends ExtentInteraction {
  private beforeDrag: number[] | null = null;
  private dragged = false;

  constructor(
    canDraw: () => boolean,
    private readonly finished: (bounds: number[] | null, dragged: boolean) => void,
    styles: Style[],
  ) {
    super({ createCondition: canDraw, boxStyle: styles });
  }

  protected override handleDownEvent(event: MapBrowserEvent): boolean {
    this.beforeDrag = this.getExtent()?.slice() ?? null;
    this.dragged = false;
    return super.handleDownEvent(event);
  }

  protected override handleDragEvent(event: MapBrowserEvent): void {
    this.dragged = true;
    super.handleDragEvent(event);
  }

  protected override handleUpEvent(event: MapBrowserEvent): boolean {
    const result = super.handleUpEvent(event);
    const extent = this.getExtent();
    if (!extent && this.beforeDrag) this.setExtent(this.beforeDrag);
    this.finished(extent, this.dragged);
    return result;
  }
}

// The host application must load ol/ol.css globally for OpenLayers controls.
export class AoiMapAdapter {
  private readonly map: Map;
  private readonly parcels = new VectorSource();
  private readonly suggestions = new VectorSource();
  private readonly contextParcels = new VectorSource();
  private readonly tiles: XYZ;
  private readonly rectangle: RectangleInteraction;
  private readonly listeners: EventsKey[];
  private drawing = false;
  private previousExtent: Bounds | null = null;
  private suppressClick = false;
  private destroyed = false;
  private editingEnabled = true;
  private readonly areaBox = boxStyle.clone();
  private readonly areaHandles = handleStyle.clone();
  private readonly tileRequests = new AbortController();
  private readonly tileObjectUrls = new Set<string>();
  /** Distinct attribution texts per tile source; only visible sources are reported. */
  private readonly attributions = new globalThis.Map<string, string[]>();
  private readonly emphasis = new VectorSource();
  private readonly parcelLayer: VectorLayer;
  private readonly contextLayer: VectorLayer;
  private readonly labels = new globalThis.Map<string, Overlay>();
  private selectedId: string | null = null;
  private readonly overlays = new globalThis.Map<string, TileLayer<XYZ>>();
  private overlayListeners: EventsKey[] = [];
  private frame: Bounds | null = null;
  private frameMaxZoom = 18;

  constructor(
    target: HTMLElement,
    tileUrl: string,
    private readonly callbacks: Callbacks,
  ) {
    assertTileTemplate(tileUrl);

    this.tiles = new XYZ({
      url: tileUrl,
      projection,
      tileSize: 256,
      wrapX: false,
      maxZoom: 18,
      tileLoadFunction: (tile, src) => this.loadTile(tile, src, BASE_SOURCE),
    });
    const handles = this.areaHandles;
    handles.setGeometry((feature) =>
      this.editingEnabled ? handleStyle.getGeometryFunction()(feature) : undefined,
    );
    this.rectangle = new RectangleInteraction(
      () => this.drawing,
      (extent, dragged) => {
        if (!dragged) this.suppressClick = true;
        if (extent && dragged) {
          this.drawing = false;
          this.previousExtent = null;
          this.callbacks.onExtentChanged([extent[0], extent[1], extent[2], extent[3]]);
        } else if (this.drawing) {
          this.drawing = false;
          this.rectangle.setExtent(this.previousExtent?.slice() ?? null);
          this.previousExtent = null;
        }
        this.callbacks.onDrawFinished?.();
      },
      [this.areaBox, handles],
    );
    this.map = new Map({
      target,
      layers: [
        new TileLayer({ source: this.tiles }),
        (this.parcelLayer = new VectorLayer({
          source: this.parcels,
          zIndex: 2,
          style: PROJECT_PARCEL_STYLE,
        })),
        new VectorLayer({
          source: this.suggestions,
          zIndex: 1,
          style: new Style({
            fill: new Fill({ color: 'rgba(0, 128, 110, 0.08)' }),
            stroke: new Stroke({ color: '#00806e', width: 2, lineDash: [6, 4] }),
          }),
        }),
        (this.contextLayer = new VectorLayer({
          source: this.contextParcels,
          zIndex: 0.5,
          style: CONTEXT_PARCEL_STYLE,
        })),
        new VectorLayer({
          source: this.emphasis,
          zIndex: 3,
          style: SELECTED_PARCEL_STYLE,
        }),
      ],
      view: new View({
        projection,
        center: transform([19, 52], 'EPSG:4326', projection),
        zoom: 2,
        maxZoom: 18,
        enableRotation: false,
      }),
    });
    this.map.addInteraction(this.rectangle);
    this.listeners = [
      this.map.on('click', (event) => {
        if (this.suppressClick) {
          this.suppressClick = false;
        } else if (!this.drawing) {
          this.chooseParcel(event.coordinate);
        }
      }),
      this.map.on('moveend', () => {
        this.updateLabels();
        const size = this.map.getSize();
        if (!size) return;
        const extent = this.map.getView().calculateExtent(size);
        this.callbacks.onViewportChanged?.([extent[0], extent[1], extent[2], extent[3]]);
      }),
      this.map.on('rendercomplete', () => this.callbacks.onRenderComplete?.()),
      this.tiles.on('tileloaderror', () => this.callbacks.onTileError()),
      this.tiles.on('tileloadend', () => this.callbacks.onTileLoaded?.()),
    ];
  }

  /** Loads a tile through fetch so the contract's X-Map-Attribution header stays visible. */
  private loadTile(tile: Tile, src: string, sourceKey: string): void {
    const image = (tile as ImageTile).getImage();
    if (!(image instanceof HTMLImageElement)) {
      tile.setState(TileState.ERROR);
      return;
    }
    Promise.resolve()
      .then(() => fetch(src, { signal: this.tileRequests.signal, credentials: 'same-origin' }))
      .then((response) => {
        if (!response.ok) throw new Error(`Tile request failed with HTTP ${response.status}`);
        this.recordAttribution(sourceKey, response.headers.get('X-Map-Attribution'));
        return response.blob();
      })
      .then((blob) => {
        if (this.destroyed) return;
        const url = URL.createObjectURL(blob);
        this.tileObjectUrls.add(url);
        const release = () => {
          URL.revokeObjectURL(url);
          this.tileObjectUrls.delete(url);
        };
        image.addEventListener('load', release, { once: true });
        image.addEventListener('error', release, { once: true });
        image.src = url;
      })
      .catch(() => {
        if (!this.destroyed) tile.setState(TileState.ERROR);
      });
  }

  private recordAttribution(sourceKey: string, value: string | null): void {
    const text = normalizeAttribution(value);
    const texts = this.attributions.get(sourceKey) ?? [];
    if (this.destroyed || !text || texts.includes(text) || texts.length >= MAX_ATTRIBUTIONS) return;
    this.attributions.set(sourceKey, [...texts, text]);
    this.reportAttributions();
  }

  /** Reports distinct attributions of the base map and every visible overlay. */
  private reportAttributions(): void {
    const visible = [...this.attributions].filter(
      ([key]) => key === BASE_SOURCE || this.overlays.get(key)?.getVisible(),
    );
    this.callbacks.onAttributionsChanged?.([...new Set(visible.flatMap(([, texts]) => texts))]);
  }

  setExtent(bounds: Bounds | null): void {
    this.drawing = false;
    this.previousExtent = null;
    const invalid = !!bounds && !validWorkingArea(bounds);
    const color = invalid ? '#b42318' : '#006ebe';
    this.areaBox.getStroke()!.setColor(color);
    this.areaBox
      .getFill()!
      .setColor(invalid ? 'rgba(180, 35, 24, 0.10)' : 'rgba(0, 110, 190, 0.12)');
    (this.areaHandles.getImage() as CircleStyle).setStroke(new Stroke({ color, width: 2 }));
    this.rectangle.setExtent(bounds?.slice() ?? null);
  }

  setEditingEnabled(enabled: boolean): void {
    this.editingEnabled = enabled;
    this.rectangle.setActive(enabled);
    this.rectangle.setExtent(this.rectangle.getExtent()?.slice() ?? null);
  }

  setParcels(parcels: Parcel[]): void {
    const features = this.parcelFeatures(parcels);
    this.parcels.clear();
    this.parcels.addFeatures(features);
    this.drawEmphasis();
  }

  setContextParcels(parcels: Parcel[]): void {
    const features = this.parcelFeatures(parcels);
    this.contextParcels.clear();
    this.contextParcels.addFeatures(features);
    this.drawEmphasis();
  }

  /** Emphasises one parcel, independently of the project-parcel layer's visibility. */
  setSelectedParcel(id: string | null): void {
    this.selectedId = id;
    this.drawEmphasis();
    this.updateLabels();
  }

  /** Adds a native button per parcel so map selection also works from the keyboard. */
  setParcelLabels(labels: readonly ParcelLabel[]): void {
    this.clearLabels();
    for (const { id, text, context } of labels) {
      const position = this.labelPosition(id);
      if (!position) continue;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'gp-map-label';
      button.textContent = text;
      button.setAttribute('aria-label', `Działka ${text}${context ? `, ${context}` : ''}`);
      button.addEventListener('click', () => this.callbacks.onParcelChosen?.(id));
      const overlay = new Overlay({ element: button, position, positioning: 'center-center' });
      this.labels.set(id, overlay);
      this.map.addOverlay(overlay);
    }
    this.updateLabels();
  }

  private labelPosition(id: string): number[] | null {
    const geometry = this.parcels.getFeatureById(id)?.getGeometry();
    const polygons =
      geometry instanceof MultiPolygon
        ? geometry.getPolygons()
        : geometry instanceof Polygon
          ? [geometry]
          : [];
    const largest = polygons.reduce<Polygon | null>(
      (best, polygon) => (!best || polygon.getArea() > best.getArea() ? polygon : best),
      null,
    );
    const point = largest?.getInteriorPoint().getCoordinates().slice(0, 2);
    return point && (!this.frame || containsCoordinate(this.frame, point)) ? point : null;
  }

  private updateLabels(): void {
    const resolution = this.map.getView().getResolution();
    this.labels.forEach((overlay, id) => {
      const extent = this.parcels.getFeatureById(id)?.getGeometry()?.getExtent();
      const pixels = extent && resolution ? Math.sqrt(getArea(extent)) / resolution : 0;
      const selected = id === this.selectedId;
      const shown = selected || (this.parcelLayer.getVisible() && pixels >= MIN_LABELLED_PIXELS);
      const button = overlay.getElement();
      if (!button) return;
      button.hidden = !shown;
      button.setAttribute('aria-pressed', String(selected));
    });
  }

  private clearLabels(): void {
    this.labels.forEach((overlay) => this.map.removeOverlay(overlay));
    this.labels.clear();
  }

  private drawEmphasis(): void {
    this.emphasis.clear();
    const feature =
      this.selectedId === null
        ? null
        : (this.parcels.getFeatureById(this.selectedId) ??
          this.suggestions.getFeatureById(this.selectedId) ??
          this.contextParcels.getFeatureById(this.selectedId));
    if (!(feature instanceof Feature)) return;
    const emphasised = feature.clone();
    emphasised.setId(feature.getId());
    this.emphasis.addFeature(emphasised);
  }

  /** Project parcels win over neighbours; parcels that are not drawn cannot be hit. */
  private chooseParcel(coordinate: number[]): void {
    if (this.frame && !containsCoordinate(this.frame, coordinate)) return;
    const parcel =
      (this.parcelLayer.getVisible() ? this.featureAt(this.parcels, coordinate) : null) ??
      this.featureAt(this.emphasis, coordinate) ??
      this.featureAt(this.suggestions, coordinate) ??
      this.featureAt(this.contextParcels, coordinate);
    if (parcel !== null) this.callbacks.onParcelChosen?.(parcel);
  }

  private featureAt(source: VectorSource | undefined, coordinate: number[]): string | null {
    const id = source
      ?.getFeatures()
      .find((feature) => feature.getGeometry()?.intersectsCoordinate(coordinate))
      ?.getId();
    return id === undefined ? null : String(id);
  }

  setSuggestedParcels(parcels: Parcel[]): void {
    const features = this.parcelFeatures(parcels);
    this.suggestions.clear();
    this.suggestions.addFeatures(features);
    this.drawEmphasis();
  }

  private parcelFeatures(parcels: Parcel[]) {
    return parcels.map(({ id, geometry }) => {
      if (geometry.crs !== 'EPSG:2180' || geometry.axisOrder !== 'easting-northing') {
        throw new Error('Unsupported parcel CRS or axis order');
      }
      if (
        (geometry.type === 'Polygon' && !validPolygon(geometry.coordinates)) ||
        (geometry.type === 'MultiPolygon' &&
          (!Array.isArray(geometry.coordinates) ||
            geometry.coordinates.length === 0 ||
            !geometry.coordinates.every(validPolygon))) ||
        (geometry.type !== 'Polygon' && geometry.type !== 'MultiPolygon')
      ) {
        throw new Error('Invalid parcel geometry');
      }
      const feature = new Feature(
        geometry.type === 'Polygon'
          ? new Polygon(geometry.coordinates)
          : new MultiPolygon(geometry.coordinates),
      );
      feature.setId(id);
      return feature;
    });
  }

  /** `maxSideMetres` keeps a wide target close enough for parcel outlines to load. */
  fitExtent(bounds: Bounds, maxSideMetres?: number): void {
    const view = this.map.getView();
    view.fit(bounds, { padding: [40, 40, 40, 40], maxZoom: 18 });
    const size = this.map.getSize();
    const resolution = view.getResolution();
    if (!maxSideMetres || !size || !resolution) return;
    const limit = maxSideMetres / Math.max(size[0]!, size[1]!);
    if (resolution > limit) view.setResolution(limit);
  }

  /**
   * Replaces evidence raster overlays. Array order is bottom-to-top; all overlays
   * stay above the base map and below parcel vectors.
   */
  setEvidenceOverlays(overlays: readonly EvidenceOverlay[]): void {
    overlays.forEach((overlay) => assertTileTemplate(overlay.tileUrl));
    this.clearOverlays();
    overlays.forEach((overlay, index) => {
      const source = new XYZ({
        url: overlay.tileUrl,
        projection,
        tileSize: 256,
        wrapX: false,
        maxZoom: 18,
        transition: 0,
        tileLoadFunction: (tile, src) => this.loadTile(tile, src, overlay.id),
      });
      const layer = new TileLayer({
        source,
        visible: overlay.visible,
        zIndex: 0.1 + index * 0.01,
        ...(this.frame ? { extent: [...this.frame] } : {}),
      });
      this.overlayListeners.push(
        source.on('tileloaderror', () => this.callbacks.onEvidenceTileError?.(overlay.id)),
        source.on('tileloadend', () => this.callbacks.onEvidenceTileLoaded?.(overlay.id)),
      );
      this.overlays.set(overlay.id, layer);
      this.map.addLayer(layer);
    });
  }

  setEvidenceVisible(id: string, visible: boolean): void {
    const layer = this.overlays.get(id);
    if (!layer || layer.getVisible() === visible) return;
    layer.setVisible(visible);
    this.reportAttributions();
  }

  /**
   * Limits zoom-in to the given view resolution (metres per pixel) so raster artifacts and
   * their baked-in labels are not magnified without bound; null restores the default.
   */
  limitZoomToResolution(resolution: number | null): void {
    const view = this.map.getView();
    const zoom = resolution ? view.getZoomForResolution(resolution) : undefined;
    const maxZoom = zoom === undefined ? 18 : Math.min(18, zoom);
    this.frameMaxZoom = maxZoom;
    view.setMaxZoom(maxZoom);
    const current = view.getZoom();
    if (current !== undefined && current > maxZoom) view.setZoom(maxZoom);
  }

  setParcelsVisible(visible: boolean): void {
    this.parcelLayer.setVisible(visible);
    this.updateLabels();
  }

  private clearOverlays(): void {
    unByKey(this.overlayListeners);
    this.overlayListeners = [];
    this.overlays.forEach((layer) => {
      this.map.removeLayer(layer);
      layer.getSource()?.clear();
      layer.dispose();
    });
    this.overlays.clear();
    for (const key of [...this.attributions.keys()])
      if (key !== BASE_SOURCE) this.attributions.delete(key);
    if (!this.destroyed) this.reportAttributions();
  }

  /** Shows the read-only map of one project. */
  setProjectFrame(bounds: Bounds): void {
    this.contextLayer.setStyle(NEIGHBOUR_PARCEL_STYLE);
    this.frame = [...bounds];
    this.setEditingEnabled(false);
    this.setExtent(null);
    this.map.getLayers().forEach((layer) => layer.setExtent([...bounds]));
    this.showFrame(bounds, [0, 0, 0, 0]);
  }

  /**
   * OpenLayers' extent constraint ignores view padding, so the constrained extent grows by
   * the covered part of the map instead. Layers stay clipped to the project bounds.
   */
  private showFrame(bounds: Bounds, [top, right, bottom, left]: number[]): void {
    const [width, height] = this.map.getSize() ?? [0, 0];
    const freeWidth = width - left - right;
    const freeHeight = height - top - bottom;
    const scale =
      freeWidth > 0 && freeHeight > 0
        ? Math.max((bounds[2] - bounds[0]) / freeWidth, (bounds[3] - bounds[1]) / freeHeight)
        : 0;
    const extent = [
      bounds[0] - left * scale,
      bounds[1] - bottom * scale,
      bounds[2] + right * scale,
      bounds[3] + top * scale,
    ];
    this.map.setView(
      new View({
        projection,
        extent,
        showFullExtent: true,
        smoothExtentConstraint: false,
        smoothResolutionConstraint: false,
        enableRotation: false,
        maxZoom: this.frameMaxZoom,
      }),
    );
    this.map.getView().fit(extent);
  }

  /** Frames the project in the part of the map that panels (CSS pixels) leave free. */
  setFramePadding(top: number, right: number, bottom: number, left: number): void {
    if (!this.frame) return;
    // The layout may have just changed, before OpenLayers observed the new size.
    this.map.updateSize();
    this.showFrame(this.frame, [top, right, bottom, left]);
  }

  startDraw(): void {
    if (!this.drawing) {
      const extent = this.rectangle.getExtent();
      this.previousExtent = extent ? [extent[0], extent[1], extent[2], extent[3]] : null;
      this.rectangle.setExtent(null);
    }
    this.drawing = true;
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.tileRequests.abort();
    this.tileObjectUrls.forEach((url) => URL.revokeObjectURL(url));
    this.tileObjectUrls.clear();
    unByKey(this.listeners);
    this.clearOverlays();
    this.clearLabels();
    this.map.removeInteraction(this.rectangle);
    this.map.setTarget(undefined);
    this.map.dispose();
    this.parcels.clear();
    this.suggestions.clear();
    this.contextParcels.clear();
  }
}
