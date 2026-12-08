import Feature from 'ol/Feature.js';
import Map from 'ol/Map.js';
import type MapBrowserEvent from 'ol/MapBrowserEvent.js';
import type Event from 'ol/events/Event.js';
import MultiPoint from 'ol/geom/MultiPoint.js';
import { fromExtent } from 'ol/geom/Polygon.js';
import ExtentInteraction from 'ol/interaction/Extent.js';
import TileLayer from 'ol/layer/Tile.js';
import VectorLayer from 'ol/layer/Vector.js';
import { transform } from 'ol/proj.js';
import XYZ from 'ol/source/XYZ.js';
import Style from 'ol/style/Style.js';
import { vi } from 'vitest';

import type Tile from 'ol/Tile.js';
import TileState from 'ol/TileState.js';

import { AoiMapAdapter, normalizeAttribution } from './aoi-map-adapter';

const squareAt = (x: number, y: number) => ({
  id: 'square',
  geometry: {
    type: 'Polygon' as const,
    crs: 'EPSG:2180' as const,
    axisOrder: 'easting-northing' as const,
    coordinates: [
      [
        [x - 10, y - 10],
        [x + 10, y - 10],
        [x + 10, y + 10],
        [x - 10, y + 10],
        [x - 10, y - 10],
      ] as [number, number][],
    ],
  },
});

describe('AoiMapAdapter', () => {
  let target: HTMLElement;
  let adapter: AoiMapAdapter;
  let map: Map;
  let interaction: ExtentInteraction;
  let callbacks: {
    onExtentChanged: ReturnType<typeof vi.fn<(bounds: [number, number, number, number]) => void>>;
    onTileError: ReturnType<typeof vi.fn<() => void>>;
    onTileLoaded: ReturnType<typeof vi.fn<() => void>>;
    onDrawFinished: ReturnType<typeof vi.fn<() => void>>;
    onParcelChosen: ReturnType<typeof vi.fn<(id: string) => void>>;
    onAttributionsChanged: ReturnType<typeof vi.fn<(texts: readonly string[]) => void>>;
  };

  beforeEach(() => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = vi.fn();
        unobserve = vi.fn();
        disconnect = vi.fn();
      },
    );
    target = document.createElement('div');
    document.body.append(target);
    callbacks = {
      onExtentChanged: vi.fn(),
      onTileError: vi.fn(),
      onTileLoaded: vi.fn(),
      onDrawFinished: vi.fn(),
      onParcelChosen: vi.fn(),
      onAttributionsChanged: vi.fn(),
    };
    const addInteraction = vi.spyOn(Map.prototype, 'addInteraction');
    adapter = new AoiMapAdapter(target, '/api/v1/map/layers/base/tiles/{z}/{x}/{y}', callbacks);
    map = addInteraction.mock.instances[0] as Map;
    interaction = map
      .getInteractions()
      .getArray()
      .find((item) => item instanceof ExtentInteraction)! as ExtentInteraction;
    addInteraction.mockRestore();
  });

  afterEach(() => {
    adapter.destroy();
    target.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('uses EPSG:2180 easting/northing and normalized same-origin XYZ tiles', () => {
    expect(map.getView().getProjection().getCode()).toBe('EPSG:2180');
    const center = transform([19, 52], 'EPSG:4326', 'EPSG:2180');
    expect(center[0]).toBeCloseTo(500000, 1);
    expect(center[1]).toBeCloseTo(459309.21, 0);
    const lonLat = transform(center, 'EPSG:2180', 'EPSG:4326');
    expect(lonLat[0]).toBeCloseTo(19, 6);
    expect(lonLat[1]).toBeCloseTo(52, 6);
    const tiles = (map.getLayers().item(0) as TileLayer<XYZ>).getSource()!;
    expect(tiles.getProjection()?.getCode()).toBe('EPSG:2180');
    expect(tiles.getTileGrid()?.getOrigin(0)).toEqual([-1000000, 2000000]);
    expect(tiles.getTileGrid()?.getResolution(3)).toBe(3000000 / (256 * 2 ** 3));
    expect(tiles.getTileUrlFunction()([3, 4, 2], 1, tiles.getProjection()!)).toBe(
      '/api/v1/map/layers/base/tiles/3/4/2',
    );
    expect(
      () => new AoiMapAdapter(target, 'https://example.test/{z}/{x}/{y}', callbacks),
    ).toThrow();
    expect(() => new AoiMapAdapter(target, '//example.test/{z}/{x}/{y}', callbacks)).toThrow();
    expect(() => new AoiMapAdapter(target, '/\n/example.test/{z}/{x}/{y}', callbacks)).toThrow();
  });

  it('renders parcels separately and replaces them without mutating input', () => {
    const coordinates: [number, number][][] = [
      [
        [100, 200],
        [150, 200],
        [150, 250],
        [100, 200],
      ],
    ];
    adapter.setParcels([
      {
        id: 'one',
        geometry: { type: 'Polygon', coordinates, crs: 'EPSG:2180', axisOrder: 'easting-northing' },
      },
    ]);
    const source = (map.getLayers().item(1) as VectorLayer).getSource()!;
    expect(source.getFeatureById('one')?.getGeometry()?.getExtent()).toEqual([100, 200, 150, 250]);
    adapter.setParcels([
      {
        id: 'two',
        geometry: {
          type: 'MultiPolygon',
          coordinates: [coordinates],
          crs: 'EPSG:2180',
          axisOrder: 'easting-northing',
        },
      },
    ]);
    expect(source.getFeatureById('one')).toBeNull();
    expect(source.getFeatureById('two')?.getGeometry()?.getExtent()).toEqual([100, 200, 150, 250]);
    expect(coordinates[0][0]).toEqual([100, 200]);
    expect(() =>
      adapter.setParcels([
        {
          id: 'bad',
          geometry: {
            type: 'Polygon',
            coordinates,
            crs: 'EPSG:4326',
            axisOrder: 'easting-northing',
          },
        } as never,
      ]),
    ).toThrow();
    expect(source.getFeatureById('two')).not.toBeNull();
    expect(() =>
      adapter.setParcels([
        {
          id: 'open',
          geometry: {
            type: 'Polygon',
            coordinates: [
              [
                [0, 0],
                [1, 0],
                [1, 1],
                [0, 1],
              ],
            ],
            crs: 'EPSG:2180',
            axisOrder: 'easting-northing',
          },
        },
      ]),
    ).toThrow();
    expect(source.getFeatureById('two')).not.toBeNull();
  });

  it('renders suggested geometry separately from selected parcels', () => {
    const parcel = {
      id: 'suggested',
      geometry: {
        type: 'Polygon' as const,
        crs: 'EPSG:2180' as const,
        axisOrder: 'easting-northing' as const,
        coordinates: [
          [
            [10, 20],
            [30, 20],
            [30, 40],
            [10, 40],
            [10, 20],
          ],
        ] as [number, number][][],
      },
    };
    adapter.setSuggestedParcels([parcel]);
    const selected = (map.getLayers().item(1) as VectorLayer).getSource()!;
    const suggested = (map.getLayers().item(2) as VectorLayer).getSource()!;
    expect(selected.getFeatures()).toHaveLength(0);
    expect(suggested.getFeatureById(parcel.id)?.getGeometry()?.getExtent()).toEqual([
      10, 20, 30, 40,
    ]);
    adapter.setParcels([parcel]);
    adapter.setSuggestedParcels([]);
    expect(selected.getFeatureById(parcel.id)).toBeTruthy();
    expect(suggested.getFeatures()).toHaveLength(0);
    expect(parcel.geometry.coordinates[0][0]).toEqual([10, 20]);
  });

  it('renders eight handles and safely handles a cleared extent', () => {
    const overlay = (interaction as unknown as { extentOverlay_: VectorLayer }).extentOverlay_;
    const styles = overlay.getStyle() as Style[];
    const handles = styles[1].getGeometryFunction();
    expect(handles(new Feature())).toBeUndefined();
    const geometry = handles(new Feature(fromExtent([10, 20, 30, 40]))) as MultiPoint;
    expect(geometry.getCoordinates()).toEqual([
      [10, 20],
      [20, 20],
      [30, 20],
      [30, 30],
      [30, 40],
      [20, 40],
      [10, 40],
      [10, 30],
    ]);
    adapter.setExtent([10, 20, 30, 40]);
    adapter.setEditingEnabled(false);
    expect(handles(new Feature(fromExtent([10, 20, 30, 40])))).toBeUndefined();
    expect(interaction.getExtent()).toEqual([10, 20, 30, 40]);
    expect(callbacks.onExtentChanged).not.toHaveBeenCalled();
    adapter.setEditingEnabled(true);
    expect(handles(new Feature(fromExtent([10, 20, 30, 40])))).toBeInstanceOf(MultiPoint);
  });

  it('colors invalid area outlines red and restores blue after correction', () => {
    const overlay = (interaction as unknown as { extentOverlay_: VectorLayer }).extentOverlay_;
    const styles = overlay.getStyle() as Style[];
    adapter.setExtent([100000, 200000, 103000, 200300]);
    expect(styles[0].getStroke()!.getColor()).toBe('#b42318');
    adapter.setExtent([100000, 200000, 100400, 200300]);
    expect(styles[0].getStroke()!.getColor()).toBe('#006ebe');
    expect(callbacks.onExtentChanged).not.toHaveBeenCalled();
  });
  it('clips the saved project frame and constrains zoom and panning to it', () => {
    map.setSize([800, 600]);
    const bounds: [number, number, number, number] = [100000, 200000, 100400, 200300];
    adapter.setProjectFrame(bounds);
    map.getLayers().forEach((layer) => expect(layer.getExtent()).toEqual(bounds));
    const view = map.getView();
    const fitted = view.getResolution()!;
    view.setResolution(fitted * 100);
    expect(view.getResolution()).toBeLessThanOrEqual(fitted);
    view.setCenter([500000, 500000]);
    expect(view.getCenter()![0]).toBeLessThanOrEqual(bounds[2]);
    expect(view.getCenter()![1]).toBeLessThanOrEqual(bounds[3]);
    expect(interaction.getExtent()).toBeNull();
    expect(interaction.getActive()).toBe(false);
  });
  it('adds clipped evidence overlays between the base map and parcels and toggles them', () => {
    const bounds: [number, number, number, number] = [500000, 450000, 501000, 451000];
    adapter.setProjectFrame(bounds);
    const onEvidenceTileError = vi.fn();
    (
      callbacks as unknown as { onEvidenceTileError: typeof onEvidenceTileError }
    ).onEvidenceTileError = onEvidenceTileError;
    const template = (id: string) => `/api/v1/projects/p/layers/${id}/tiles/{z}/{x}/{y}`;
    adapter.setEvidenceOverlays([
      { id: 'ouz', tileUrl: template('ouz'), visible: false },
      { id: 'egib', tileUrl: template('egib'), visible: true },
    ]);
    const tiles = () =>
      map
        .getLayers()
        .getArray()
        .filter((layer) => layer instanceof TileLayer) as TileLayer<XYZ>[];
    const overlays = tiles().slice(1);
    expect(overlays).toHaveLength(2);
    expect(overlays.map((layer) => layer.getVisible())).toEqual([false, true]);
    expect(overlays.every((layer) => (layer.getExtent() ?? []).join() === bounds.join())).toBe(
      true,
    );
    const parcels = map
      .getLayers()
      .getArray()
      .find((layer) => layer instanceof VectorLayer && layer.getZIndex() === 2)!;
    expect(overlays[0].getZIndex()!).toBeLessThan(overlays[1].getZIndex()!);
    expect(overlays[1].getZIndex()!).toBeLessThan(0.5);
    expect(overlays[0].getZIndex()!).toBeGreaterThan(0);

    adapter.setEvidenceVisible('ouz', true);
    adapter.setParcelsVisible(false);
    expect(overlays[0].getVisible()).toBe(true);
    expect(parcels.getVisible()).toBe(false);

    overlays[1].getSource()!.dispatchEvent('tileloaderror');
    expect(onEvidenceTileError).toHaveBeenCalledWith('egib');
    expect(callbacks.onTileError).not.toHaveBeenCalled();
    const onEvidenceTileLoaded = vi.fn();
    (
      callbacks as unknown as { onEvidenceTileLoaded: typeof onEvidenceTileLoaded }
    ).onEvidenceTileLoaded = onEvidenceTileLoaded;
    overlays[1].getSource()!.dispatchEvent('tileloadend');
    expect(onEvidenceTileLoaded).toHaveBeenCalledWith('egib');

    adapter.setEvidenceOverlays([{ id: 'egib', tileUrl: template('egib'), visible: true }]);
    expect(tiles()).toHaveLength(2);
    expect(() =>
      adapter.setEvidenceOverlays([
        { id: 'x', tileUrl: 'https://evil/{z}/{x}/{y}', visible: true },
      ]),
    ).toThrow();
  });

  it('draws and resizes rectangles, restoring zero-area edits without notifying', () => {
    const mapInternals = map as unknown as {
      getCoordinateFromPixelInternal(pixel: number[]): number[];
      getPixelFromCoordinateInternal(coordinate: number[]): number[];
    };
    vi.spyOn(mapInternals, 'getCoordinateFromPixelInternal').mockImplementation((pixel) => pixel);
    vi.spyOn(mapInternals, 'getPixelFromCoordinateInternal').mockImplementation(
      (coordinate) => coordinate,
    );
    const pointer = interaction as unknown as {
      handleDownEvent(event: MapBrowserEvent): boolean;
      handleDragEvent(event: MapBrowserEvent): void;
      handleUpEvent(event: MapBrowserEvent): boolean;
    };
    const event = (coordinate: number[]) =>
      ({ map, pixel: coordinate, coordinate }) as MapBrowserEvent;

    adapter.startDraw();
    expect(pointer.handleDownEvent(event([100, 200]))).toBe(true);
    pointer.handleDragEvent(event([200, 300]));
    expect(callbacks.onExtentChanged).not.toHaveBeenCalled();
    pointer.handleUpEvent(event([200, 300]));
    expect(callbacks.onExtentChanged).toHaveBeenLastCalledWith([100, 200, 200, 300]);

    expect(pointer.handleDownEvent(event([200, 300]))).toBe(true);
    pointer.handleDragEvent(event([240, 350]));
    pointer.handleUpEvent(event([240, 350]));
    expect(callbacks.onExtentChanged).toHaveBeenLastCalledWith([100, 200, 240, 350]);
    expect(pointer.handleDownEvent(event([240, 350]))).toBe(true);
    pointer.handleDragEvent(event([100, 200]));
    pointer.handleUpEvent(event([100, 200]));
    expect(interaction.getExtent()).toEqual([100, 200, 240, 350]);
    expect(callbacks.onExtentChanged).toHaveBeenCalledTimes(2);
    adapter.setExtent([10, 20, 30, 40]);
    expect(callbacks.onExtentChanged).toHaveBeenCalledTimes(2);
  });

  it('restores a previous rectangle when drawing is cancelled by a click', () => {
    adapter.setExtent([10, 20, 30, 40]);
    const mapInternals = map as unknown as {
      getCoordinateFromPixelInternal(pixel: number[]): number[];
    };
    vi.spyOn(mapInternals, 'getCoordinateFromPixelInternal').mockImplementation((pixel) => pixel);
    const pointer = interaction as unknown as {
      handleDownEvent(event: MapBrowserEvent): boolean;
      handleUpEvent(event: MapBrowserEvent): boolean;
    };
    const event = { map, pixel: [100, 200], coordinate: [100, 200] } as MapBrowserEvent;
    adapter.startDraw();
    expect(pointer.handleDownEvent(event)).toBe(true);
    pointer.handleUpEvent(event);
    expect(interaction.getExtent()).toEqual([10, 20, 30, 40]);
    expect(callbacks.onDrawFinished).toHaveBeenCalledTimes(1);
    adapter.setContextParcels([squareAt(500, 600)]);
    map.dispatchEvent({ type: 'click', coordinate: [100, 200] } as unknown as Event);
    expect(callbacks.onParcelChosen).not.toHaveBeenCalled();
    expect(callbacks.onExtentChanged).not.toHaveBeenCalled();
    map.dispatchEvent({ type: 'click', coordinate: [500, 600] } as unknown as Event);
    expect(callbacks.onParcelChosen).toHaveBeenCalledWith('square');
  });

  describe('read-only parcel selection', () => {
    const ring = (x: number, y: number, size: number): [number, number][] => [
      [x, y],
      [x + size, y],
      [x + size, y + size],
      [x, y + size],
      [x, y],
    ];
    const parcel = (id: string, ...coordinates: [number, number][][]) => ({
      id,
      geometry: {
        type: 'Polygon' as const,
        crs: 'EPSG:2180' as const,
        axisOrder: 'easting-northing' as const,
        coordinates,
      },
    });
    const click = (x: number, y: number) =>
      map.dispatchEvent({ type: 'click', coordinate: [x, y] } as unknown as Event);
    const emphasised = () =>
      (map.getLayers().item(4) as VectorLayer)
        .getSource()
        ?.getFeatures()
        .map((feature) => feature.getId());

    beforeEach(() => {
      adapter.setProjectFrame([0, 0, 200, 200]);
      adapter.setParcels([parcel('subject', ring(10, 10, 100), ring(40, 40, 20))]);
      adapter.setContextParcels([
        parcel('hole', ring(40, 40, 20)),
        parcel('overlap', ring(100, 100, 50)),
        parcel('outside', ring(190, 190, 50)),
      ]);
    });

    it('respects holes, prefers project parcels and ignores clicks outside the frame', () => {
      click(20, 20);
      click(50, 50);
      click(105, 105);
      click(220, 220);
      click(5, 5);
      expect(callbacks.onParcelChosen.mock.calls.map(([id]) => id)).toEqual([
        'subject',
        'hole',
        'subject',
      ]);
    });

    it('keeps the emphasis of a hidden selected parcel, which stays the only hidden target', () => {
      adapter.setSelectedParcel('subject');
      adapter.setParcelsVisible(false);
      expect(emphasised()).toEqual(['subject']);
      click(20, 20);
      expect(callbacks.onParcelChosen).toHaveBeenCalledWith('subject');
      adapter.setSelectedParcel(null);
      expect(emphasised()).toEqual([]);
      callbacks.onParcelChosen.mockClear();
      click(20, 20);
      expect(callbacks.onParcelChosen).not.toHaveBeenCalled();
    });

    it('keeps the framed project clear of panels, also after the zoom limit changes', () => {
      vi.spyOn(map, 'updateSize').mockImplementation(() => undefined);
      map.setSize([1000, 500]);
      adapter.setFramePadding(0, 300, 0, 200);
      adapter.limitZoomToResolution(0.125);
      // 200 m in 500 px both ways: 0.4 m/px, so 300 and 200 covered pixels are 120 and 80 m.
      const visible = map.getView().calculateExtent([1000, 500]);
      expect(visible.map((value) => Math.round(value) + 0)).toEqual([-80, 0, 320, 200]);
    });

    it('drops the emphasis of a neighbour that is no longer available', () => {
      adapter.setSelectedParcel('hole');
      expect(emphasised()).toEqual(['hole']);
      adapter.setContextParcels([]);
      expect(emphasised()).toEqual([]);
    });

    it('labels project parcels with native buttons that share the selection', () => {
      adapter.setParcelLabels([
        { id: 'subject', text: '101/1', context: 'Brzozowo' },
        { id: 'missing', text: 'x' },
      ]);
      const overlays = map.getOverlays().getArray();
      expect(overlays).toHaveLength(1);
      const label = overlays[0].getElement();
      expect(label?.getAttribute('aria-label')).toBe('Działka 101/1, Brzozowo');
      label?.click();
      expect(callbacks.onParcelChosen).toHaveBeenCalledWith('subject');
      adapter.setSelectedParcel('subject');
      expect(label?.getAttribute('aria-pressed')).toBe('true');
      expect(label?.hidden).toBe(false);
      adapter.setParcelLabels([]);
      expect(map.getOverlays().getLength()).toBe(0);
    });
  });

  it('forwards clicks and tile errors and detaches listeners on destroy', () => {
    const tiles = (map.getLayers().item(0) as TileLayer<XYZ>).getSource()!;
    const click = { type: 'click', coordinate: [500000, 459309] } as unknown as Event;
    adapter.setSuggestedParcels([squareAt(500000, 459309)]);
    map.dispatchEvent(click);
    tiles.dispatchEvent('tileloaderror');
    tiles.dispatchEvent('tileloadend');
    expect(callbacks.onParcelChosen).toHaveBeenCalledWith('square');
    expect(callbacks.onTileError).toHaveBeenCalledTimes(1);
    expect(callbacks.onTileLoaded).toHaveBeenCalledTimes(1);
    adapter.destroy();
    expect(map.getTarget()).toBeNull();
    map.dispatchEvent(click);
    tiles.dispatchEvent('tileloaderror');
    tiles.dispatchEvent('tileloadend');
    expect(callbacks.onParcelChosen).toHaveBeenCalledTimes(1);
    expect(callbacks.onTileError).toHaveBeenCalledTimes(1);
    expect(callbacks.onTileLoaded).toHaveBeenCalledTimes(1);
  });

  function fakeTile() {
    const image = document.createElement('img');
    const tile = { getImage: () => image, setState: vi.fn() };
    return { image, tile, asTile: tile as unknown as Tile };
  }

  it('loads tiles through fetch and reports distinct, normalized attribution text', async () => {
    const fetchMock = vi.fn((url: string) =>
      Promise.resolve(
        new Response(new Blob(['png']), {
          status: 200,
          headers: {
            'X-Map-Attribution': url.endsWith('/1/0/0')
              ? '  Archived  GUGiK\u0007 ORTO  '
              : 'Archived GUGiK ORTO',
          },
        }),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:tile');
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const tiles = (map.getLayers().item(0) as TileLayer<XYZ>).getSource()!;
    const first = fakeTile();
    const second = fakeTile();
    tiles.getTileLoadFunction()(first.asTile, '/api/v1/map/layers/base/tiles/1/0/0');
    tiles.getTileLoadFunction()(second.asTile, '/api/v1/map/layers/base/tiles/2/0/0');
    await vi.waitFor(() => expect(second.image.getAttribute('src')).toBe('blob:tile'));
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/map/layers/base/tiles/1/0/0',
      expect.objectContaining({ credentials: 'same-origin' }),
    );
    expect(callbacks.onAttributionsChanged).toHaveBeenCalledTimes(1);
    expect(callbacks.onAttributionsChanged).toHaveBeenCalledWith(['Archived GUGiK ORTO']);
    first.image.dispatchEvent(new globalThis.Event('load'));
    expect(revoke).toHaveBeenCalledWith('blob:tile');
    expect(first.tile.setState).not.toHaveBeenCalled();
  });

  it('keeps attributions per visible source instead of one shared cap', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) =>
        Promise.resolve(
          new Response(new Blob(['png']), {
            status: 200,
            headers: { 'X-Map-Attribution': `Source ${url.split('/')[4]}` },
          }),
        ),
      ),
    );
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:tile');
    adapter.setProjectFrame([0, 0, 100, 100]);
    const ids = ['ortho', 'ouz', 'egib', 'land-classes', 'addresses', 'power'];
    adapter.setEvidenceOverlays(
      ids.map((id) => ({ id, tileUrl: `/api/v1/projects/${id}/{z}/{x}/{y}`, visible: true })),
    );
    const sources = map
      .getLayers()
      .getArray()
      .filter((layer) => layer instanceof TileLayer)
      .map((layer) => (layer as TileLayer<XYZ>).getSource()!);
    const base = fakeTile();
    sources[0]!.getTileLoadFunction()(base.asTile, '/api/v1/base/tiles/1/0/0');
    await vi.waitFor(() => expect(base.image.getAttribute('src')).toBe('blob:tile'));
    for (const [index, id] of ids.entries()) {
      const tile = fakeTile();
      sources[index + 1]!.getTileLoadFunction()(tile.asTile, `/api/v1/projects/${id}/1/0/0`);
      await vi.waitFor(() => expect(tile.image.getAttribute('src')).toBe('blob:tile'));
    }
    const last = () => vi.mocked(callbacks.onAttributionsChanged).mock.lastCall![0];
    expect(last()).toHaveLength(7);
    adapter.setEvidenceVisible('power', false);
    expect(last()).not.toContain('Source power');
    expect(last()).toHaveLength(6);
  });

  it('marks failed tile responses as errors without reporting attribution', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          new Response('', { status: 503, headers: { 'X-Map-Attribution': 'Unavailable' } }),
        ),
      ),
    );
    const tiles = (map.getLayers().item(0) as TileLayer<XYZ>).getSource()!;
    const failed = fakeTile();
    tiles.getTileLoadFunction()(failed.asTile, '/api/v1/map/layers/base/tiles/1/0/0');
    await vi.waitFor(() => expect(failed.tile.setState).toHaveBeenCalledWith(TileState.ERROR));
    expect(callbacks.onAttributionsChanged).not.toHaveBeenCalled();
  });

  it('normalizes untrusted attribution header text', () => {
    expect(normalizeAttribution(null)).toBeNull();
    expect(normalizeAttribution(' \n\t ')).toBeNull();
    expect(normalizeAttribution('a\nb')).toBe('a b');
    expect(normalizeAttribution('x'.repeat(300))).toHaveLength(200);
  });
});
