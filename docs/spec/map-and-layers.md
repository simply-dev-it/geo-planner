# Map And Layer Viewing

## Scope

Current retained legacy application: visual comparison of one configured area.
The Angular saved-project layer controls are described separately under
[Replacement Application: Saved Project Layers](#replacement-application-saved-project-layers).
The map and sidebar share a responsive workspace. On desktop both fit within
the viewport and the sidebar scrolls independently; below 760 px they return
to normal document flow. Presentation settings control sizes and labels.

## Layers And Defaults

The configured defaults below apply on every reload. Visibility changes are
transient. Each available layer has an independent switch.

| Layer / Polish control | User-visible content and interaction | Initial visibility |
| --- | --- | --- |
| Ortho / `Ortofotomapa` | Aerial imagery background; visibility only | On |
| Parcels / `Działki analizowane` | Subject and context geometry; select from map/list and non-context labels | On |
| EGiB / `Budynki i numery EGiB` | Raster building outlines and parcel numbers; visibility only | On |
| Land classes / `Użytki i klasy gruntów` | Published land-use and soil-class markings; visibility only | Off |
| Planning / `Strefy planu ogólnego` | Configured APP planning zones, styled by symbol; visibility only | On |
| `OUZ` | Configured infill-development areas; visibility only | Off |
| Addresses / `Nazwy ulic i adresy GUGiK` | Street, place, and address labels; visibility only | Off |
| Power / `Sieć elektroenergetyczna` | Indicative electricity network raster; visibility only | Off |
| Water / `Wodociąg` | Indicative water network raster; visibility only | Off |
| Sewer / `Kanalizacja` | Indicative sewer network raster; visibility only | Off |
| Manual / `Ręczne szkice` | User points, paths, and areas; see [Sketches](sketches.md) | On |

The bottom-to-top order is fixed: ortho → planning zones → OUZ → EGiB → land
classes → addresses → power → water → sewer → parcels → sketches → drawing
preview → parcel labels. Sidebar order differs. Users cannot reorder layers or
change opacity. Ortho is the only background; OpenStreetMap, terrain relief,
and planning WMS imagery are not displayed.

Land-class and address controls are hidden when their raster is absent. Other
missing rasters produce no imagery and no explicit warning. There is no
per-layer loading, no-coverage, stale, or failure indicator. An absent planning
feature does not distinguish no coverage from missing type or parser omission.

## Navigate And Select

- `+`, `-`, and Reset control map zoom and position; zoom is limited to 1–8.
- The mouse wheel zooms around the pointer; middle-button drag pans.
  Right click keeps the browser context menu.
- Parcel geometry, label, and list select the same parcel with visual emphasis.
  Map parcel and sketch targets are focusable and activate with Enter or Space.
- Selecting a parcel or sketch re-enables its hidden layer. Selection and
  visibility survive ordinary map navigation.
- Selecting an item from either list exits drawing mode and discards the draft.
- Zoom, pan, selection, and visibility choices do not persist across reload.
  There are no application-wide shortcuts for drawing, finishing, undo,
  deletion, zoom, or reset.

Parcel details show its number, configured status, optional configured area,
and configured planning-zone percentages. Context parcels have limited details
and no ordinary parcel labels. Area and percentages are owner metadata, not
calculated intersections; the current UI does not qualify them individually as
source versus user input.

Planning zones and OUZ can be displayed but not selected for attribute
inspection. The map does not expose per-feature planning document status/date,
geometry confidence, parse omissions, or uncovered areas.

## Interpretation And Failure Limits

Rasters support visual screening. They have no feature query, legend, individual
acquisition manifest, per-control date/attribution, or proof of continued
alignment after a configuration change. Pixels do not identify a building,
land class, address, or utility record. Land-class coverage varies and markings
such as `RIIIa`, `ŁIV`, or `PsV` do not replace an official EGiB extract.

Planning GML display may flatten complex holes or multi-surface geometry;
comparison with the authoritative document is needed. Planning previews do not
determine building rights, and utility rasters do not establish network
completeness or survey-grade position. Full safety meaning belongs to the
[legacy domain](../domain/legacy-map-model.md).

If the external geometry runtime cannot load, interactive geometry and related
controls do not initialize and no dedicated offline explanation appears.

## Replacement Application: Saved Project Layers

Runtime: Angular with the offline fixture simulator. Opening a saved project
shows three collapsible bars beside the bounded project map: **Działki** (open),
**Warstwy** (open) and **Źródła i ograniczenia** (collapsed). Desktop places
**Działki** under the title card on the left and the other two in a right column;
below 760 px all three form a bottom sheet of about half the map height in which
only one bar is open at a time. Each bar
scrolls internally and the layer list keeps priority for space. A collapsed bar
shrinks to its header height; the title card and all bars share one
width (320 px on desktop). Zoom buttons sit at the top left of the map, beside
the left panel, or beside the title card on narrow screens. The project is framed in the space that panels leave
free: below 760 px and from a map width of 1100 px. Between those widths panels
cover part of the map. Resizing the window without crossing 760 px keeps the
earlier framing. The project creator map shows one short attribution line
of provider names (e.g. "© GUGiK"), with full texts on hover.

The panel lists ten evidence layers, top-most first: **Działki projektu**,
**Kanalizacja**, **Wodociąg**, **Sieć elektroenergetyczna**, **Nazwy ulic i
adresy GUGiK**, **Użytki i klasy gruntów**, **Budynki i numery EGiB**, **OUZ**,
**Strefy planu ogólnego** and **Ortofotomapa**. Drawing order is the reverse,
with the neutral base map below every evidence layer and project parcels on
top. Users cannot reorder layers or change opacity.

- Defaults: ortho, project parcels, EGiB and planning zones visible; land
  classes, OUZ, addresses and utilities hidden.
- Each row is one line: a labelled native checkbox (pointer or Space), a legend
  swatch in the colours the layer draws (photo, zone fills, dashed OUZ outline,
  red building outline, coloured network lines, parcel outline), the name and a
  status icon. A layer that cannot draw is dimmed and its swatch greyed.
- Status icons have distinct shapes, not only colours: **Gotowa** (check),
  **Nieaktualna** (exclamation), **W przygotowaniu** (clock), **Brak pokrycia**
  (dashed circle), **Niedostępna** (crossed circle), **Błąd źródła** and
  **Błąd obrazu** (cross). The icon is the only place with per-layer detail: on
  hover, focus or tap its tooltip shows the status name, the server explanation,
  that nothing is drawn for a switched-on layer that cannot draw, what the
  layer shows, its dataset with source and acquisition dates, and its own
  warnings. Escape, blur, outside tap or scroll closes it. The status, plus the
  nothing-drawn note, is the checkbox's accessible description.
- **Źródła i ograniczenia** gathers everything else in one place. Its header
  shows the number of notices before expanding. Sections by notice type; the
  two notice sections show counts that add up to the header number: **Ostrzeżenia warstw** (each distinct warning once, followed
  by the layers it applies to), **Ograniczenia projektu** (the preview confirms
  neither boundaries nor legal status, plus project limitations) and **Źródła**
  (parcel provider with source date or "nieznany", and the full attribution of
  every drawn map layer). The saved map has no separate attribution line, and
  layer tips do not repeat warnings. Missing values are shown as missing.
- A visibility change is saved for the project before the switch changes; the
  row is disabled while saving. A failed save keeps the previous value and shows
  a per-row error. Reopening the project restores saved choices. There are no
  user accounts, so choices belong to the project, not a person.
- A failing layer list shows an alert with **Spróbuj ponownie**; the project map,
  title and parcels remain usable. Imagery that fails to load marks only that
  layer as **Błąd obrazu**.

The map cannot zoom in further than half the finest resolution of a drawable
raster layer (at most 2× magnification), so labels baked into WMS images stay
legible. The base map contains no imagery; the orthophoto is only a layer.

Simulator coverage is deliberately limited. Around the Ciężkowice sample parcels
a one-off GUGiK capture (512 × 512 m, 2026-11-29) makes every layer ready: the
orthophoto at 0.5 m/px; EGiB, land classes, addresses and the three utility
networks at 0.25 m/px; plan zones and OUZ from the 2026-06-17 general plan GML.
WMS images carry no source data date, so it is shown as unknown. Real sample
areas outside the capture show **Brak pokrycia**; saved project parcels are
always ready. Fictional areas show a
fixed set of synthetic states (EGiB ready, OUZ stale, planning failed, addresses
pending, ortho and land classes without coverage, utilities unavailable) to
exercise the interface. Readiness is reported, not produced: there is no
acquisition or refresh action. Layer previews keep the interpretation limits
above; planning, utility and cadastral previews do not establish rights,
completeness or boundaries. Features of the raster layers, including plan zones
and OUZ, cannot be selected or inspected; parcels can, as described below.
Visibility choices are lost when the simulator restarts.

### Project size

The title card shows the project rectangle's side lengths and area in hectares
and, when the project has parcels, their summed area from geometry and the
margin between the parcels' common envelope and the rectangle: one value when
all four sides agree within 0.1 m, the smallest one otherwise, or that parcels
extend outside the area. The creator preview shows the same summary. Areas subtract holes and are corrected for the EPSG:2180
scale; they are indicative and count whole parcels, also when the rectangle cuts
them. Side lengths and margins are EPSG:2180 grid distances.

### Parcel inspection

- **Działki** lists project parcels and, separately, neighbouring parcels that
  intersect the project rectangle, in two collapsible sections like those of
  **Źródła i ograniczenia**. Project parcels start open and neighbours
  collapsed; choosing a parcel opens its section. A neutral header badge counts
  the listed parcels. Neighbours are read once each time a project opens and are
  not saved. Loading, incomplete, empty, unavailable and failed results have
  separate messages, shown inside the neighbours section; a failure offers
  **Spróbuj ponownie** and never blocks the project. At most 2000 parcels are
  returned, project parcels included; the list shows the first 100 and says how
  many there are.
- A parcel is chosen from its geometry, its map label (project parcels) or the
  list, and all three show the same choice. Labels and list rows are native
  buttons (Enter or Space). Repeating the choice, **Escape** in the list or on the
  map, or the close button clears it. Project parcels win over neighbours, holes
  belong to the parcel inside them, and parcels that are not drawn cannot be hit.
  Labels of parcels drawn very small, or whose label point lies outside the
  project, are omitted; the list remains.
- A number that repeats in the lists also shows its location, or the full
  identifier when the location repeats too.
- Details open in a card docked below the lists, so rows do not move on
  selection; the list scrolls only when the chosen row would be out of view.
  When height runs out, the list keeps a minimum height (smaller below 760 px)
  and the card scrolls. A new choice shows the card from its top.
- Details separate **Dane źródłowe** (location, full identifier, source, data
  date, when it was read) from **Wyliczone z geometrii** (indicative area) and
  state whether it is a project parcel or a neighbour. Missing values are shown
  as missing. No official area and no user-authored parcel data exist.
- The choice survives layer toggling, pan and zoom, and is not saved. Hiding
  **Działki projektu** keeps only the chosen parcel drawn and does not change the
  saved visibility. Below 760 px choosing on the map opens **Działki**.
- Project parcels have a magenta outline with a white casing and no fill, also in
  the creator and the layer swatch; the chosen parcel is thicker with a light
  magenta fill; neighbours have a thin dashed outline. Neighbour source and
  limitations appear in **Źródła i ograniczenia**.

Evidence: [saved project page](../../frontend/src/app/features/project-detail/project-detail-page.ts),
[layer state](../../frontend/src/app/features/project-detail/project-detail-state.ts),
[parcel inspection](../../frontend/src/app/features/project-detail/parcel-inspection-state.ts),
[parcel geometry](../../frontend/src/app/core/map/parcel-geometry.ts),
[layer panel](../../frontend/projects/ui/src/lib/layer-panel/layer-panel.ts),
[simulator layers](../../backend-simulator/src/project-layers.ts) and browser
journeys in [the interactive project tests](../../frontend/e2e/interactive-project.spec.ts).
Expected outcomes remain in [LAYER-001](../requirements/layer-viewing.md#layer-001--open-and-control-project-evidence-layers)
and [LAYER-002](../requirements/layer-viewing.md#layer-002--inspect-a-parcel).

## Evidence

[Interface](../../mapa/map-fragment.template.html),
[presentation configuration](../../mapa/map-config.json),
[builder](../../mapa/scripts/build_map.py), and
[characterization tests](../../tests/test_build_map.py).
[Migration evidence](../research/prototype-behavior-inventory.md) records the
limits of automated coverage; replacement expectations remain in
[layer requirements](../requirements/layer-viewing.md).
