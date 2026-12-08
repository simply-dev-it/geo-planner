# Backend API Implementation Queue

The owner's backend TODO. Work top to bottom.
[OpenAPI 0.7.0](../architecture/contracts/interactive-v1.openapi.yaml) is
authoritative for paths and payloads.

| # | Operation | What it is for | Public source | State |
| --- | --- | --- | --- | --- |
| [1](#1-previewprojectarea) | `previewProjectArea` | check the area before saving | none, then EGiB | Pending |
| [2](#2-createproject) | `createProject` | save the project | none, then EGiB | Pending |
| [3](#3-getproject) | `getProject` | open a saved project | none | Pending |
| [4](#4-getmaptile) | `getMapTile` | background map | BDOO/BDOT10k | Pending |
| [5](#5-searchlocations) | `searchLocations` | search box | UUG, PRG, EGiB | Pending |
| [6](#6-resolveparcel) | `resolveParcel` | one parcel by identifier | EGiB | Pending |
| [7](#7-findintersectingparcels) | `findIntersectingParcels` | outlines and suggestions | EGiB | Pending |
| [8](#8-listprojectlayers) | `listProjectLayers` | layer panel | none | Pending |
| [9](#9-setprojectlayervisibility) | `setProjectLayerVisibility` | layer on/off | none | Pending |
| [10](#10-getprojectlayertile) | `getProjectLayerTile` | download, save and serve layers | ORTO, KIEG, KINA, KIUT, registry | Pending |
| [11](#11-getsearchfilters) | `getSearchFilters` | voivodeship list | PRG | Pending, low |

- **Proposed**: my suggestion; change it if you disagree.
- **Verify**: not proven; check before relying on it.
- Rejected tables: **Rejected** = no; **Later** = good option, not now.
- All services and what is proven about them:
  [provider catalogue](../architecture/public-api-integration.md#provider-catalogue).

## Limits

| What | Limit |
| --- | --- |
| Project rectangle; all selected parcels together | **1 × 1 km** |
| Parcel outlines and short-number search | map view up to **1 km** |
| Selected parcels | **10** |
| Parcels in one outline response (safety cap) | **2000** |
| Search results per page | **5** |

The screen lists suggestions 100 at a time; that is frontend only.

## Rules For Every Endpoint

### Requests

- Base path `/api/v1`.
- Reject unknown body fields and unknown or repeated query parameters.
- Coordinates: EPSG:2180, `[minE, minN, maxE, maxN]`.

### Responses

- Echo `X-Correlation-Id` or generate one.
- Errors: `application/problem+json`, `Problem` schema. Replace the current
  `ControllerAdvice`, which returns raw exception messages.
- The client gives up after 15 s. A save answered with 5xx counts as "outcome
  unknown".

### Public services

- Public-authority only; no local copy of cities, streets or parcels.
- Configured URLs only; never follow a URL from a response.
- Limit timeout, response size and parallel calls.
- Keep apart: no match, timeout (504), down (503), bad body (502). HTTP 200 can
  carry an OGC error.
- Tests use [recorded bodies](../architecture/simulator-fixtures.md), never live
  calls. Manual calls: [public-providers.http](../../http-client/public-providers.http).

**Database**: PostgreSQL with Liquibase. Tests run on H2, so avoid `jsonb`.

## Caching

Caffeine in memory (Spring cache); Redis later, when there are several instances
or the cache must survive a restart (owner decision, 2026-12-08).
[Research](../research/provider-response-caching.md).

| What | Key | Keep (**Proposed**) |
| --- | --- | --- |
| One parcel | parcel ID | 1 h |
| Parcels of a rectangle | rectangle widened to a 100 m grid | 10 min |
| UUG answer | trimmed lower-case query | 24 h |
| PRG street page | filter and start index | 24 h |
| Background source tile | matrix, row, column | 24 h, at most 256 MB |
| Saved layer picture, decoded | artifact ID | until pushed out by size |

- Fill on demand only. Never cache errors; cache "nothing found" for 5 minutes.
- Identical parallel requests share one call (`@Cacheable(sync = true)`).
- Every parcel from any lookup goes into the parcel cache.
- Browser: `Cache-Control: max-age=86400`, `public` for background tiles,
  `private` for layer tiles.

## 1. previewProjectArea

Says whether the rectangle can become a project. Saves nothing.

**Validate** (also used by 2):

- `parcelIds`: 0–10, each 1–64 characters, trimmed, unique.
- `bounds`: four finite numbers, at most 3 decimals, `min < max`, absolute value
  up to 10 000 000.
- `name` (save only): 1–160 characters after trimming.
- Errors: 400 `UNSUPPORTED_CRS`, `INVALID_EXTENT`, or `INVALID_REQUEST` with
  `fieldErrors`.

**Do:**

1. Width or height over 1000 m: issue `WORKING_EXTENT_EXCEEDED`, status
   `outside_limits`. Exactly 1000 m is allowed.
2. Otherwise `ready`, with a fingerprint.
3. Return the submitted bounds unchanged, plus width, height, area.

Until operation 6 exists: a request with parcels answers 503
`PROVIDER_UNAVAILABLE`, and `provenance` is `GEO_PLANNER` with a note that no
parcel source was asked (**Proposed**).

**Fingerprint** (**Proposed**): `v1:sha256:<hex>` of version, CRS, bounds with 3
decimals, sorted parcel IDs and, once parcels exist, their geometry rounded to
0.01 m. No name, time or source name.

**Done when:** tests cover valid, exactly 1000 m, over the limit, bad input.

## 2. createProject

Saves the project.

1. Validate the body and `Idempotency-Key` (16–128 characters).
2. Digest: name, sorted parcel IDs, bounds, fingerprint.
3. Key known: same digest returns the project (200, `Idempotency-Replayed: true`);
   different digest: 409 `IDEMPOTENCY_CONFLICT`.
4. Run the preview again. Not `ready`: 422 `PREVIEW_NOT_READY`. Other
   fingerprint: 409 `PREVIEW_CHANGED`.
5. One transaction: project, idempotency record and, from operation 10 on, a
   `PENDING` row for each of the nine picture layers.
6. 201 with `Location: /api/v1/projects/{id}`. Do not wait for the pictures.
7. From operation 10 on: after the commit, a background worker
   [downloads them](#part-a-download-and-save). It is not an endpoint.

Parallel requests with one key: unique constraint; the loser repeats step 3.

**Save** (**Proposed**):

- `project`: `id` UUID, `name`, `created_at`, bounds `numeric(12,3)`,
  `preview_fingerprint`, provenance.
- `idempotency_record`: `key` unique, `request_digest`, `project_id`.

**Done when:** tests cover 201, replay, conflict, changed fingerprint, parallel
key; examples replace `/test` in `http-client/backend.http`.

## 3. getProject

Returns the saved project and its parcels. Calls no public service.

- Not a UUID: 400 `INVALID_REQUEST`. Unknown: 404 `NOT_FOUND`.

**Done when:** a project is readable after a restart.

## 4. getMapTile

Background map squares, requested while the user pans.

- 256 × 256 PNG with `X-Map-Attribution` and `Cache-Control`.
- Only layer `base-map`, else 404 `MAP_LAYER_NOT_FOUND`.
- `z` 0–18, `0 <= x, y < 2^z`, else 400 `INVALID_TILE_COORDINATE`.
- Save nothing; cache only.

**Our grid:**

```text
resolution = 3000000 / (256 * 2^z)    metres per pixel
span       = 256 * resolution
minE = -1000000 + x * span            maxE = minE + span
maxN =  2000000 - y * span            minN = maxN - span
```

**Source:** WMTS
`https://mapy.geoportal.gov.pl/wss/service/WMTS/guest/wmts/BDOT10k-BDOO`, layer
`BDOT10k`, EPSG:2180, 13 matrices, 512 px PNG. Read matrix IDs, origin, scales
and style from `GetCapabilities`.

**Do:**

1. Compute our tile's bounds.
2. Take the coarsest source matrix still at least that fine, else the finest.
3. Fetch the covering source tiles; check MIME, signature, size.
4. Join, crop, scale to 256 × 256.
5. Outside coverage: blank tile. Service failure: 502/503/504, never blank.

**Verify:** attribution text. The service forbids automated harvesting.

| Alternative | Verdict | Why |
| --- | --- | --- |
| OpenStreetMap, commercial tiles | Rejected | not public-authority |
| BDOT10k-only service | Rejected | fewer scales |
| Public WMS instead of WMTS | Later | layers, scales, axis order not checked |

## 5. searchLocations

Turns typed text into places to jump to. Selects and saves nothing.

| `type` | `query` | Extra parameters | Source |
| --- | --- | --- | --- |
| `locality`, `place` | place text | filters | UUG |
| `street` | 3+ characters | `localityId` | PRG streets |
| `address` | house number | `localityId`, `localityName`, `streetId`, `streetName` | UUG |
| `parcel` | short number | `bounds`, up to 1 km | EGiB by rectangle |
| `parcel` | full identifier | none | [lookup by identifier](#lookup-by-identifier) |

**Return:**

- Up to 5 candidates, `nextCursor`, `provenance`.
- `ready` one, `ambiguous` several, `no_match` none, `needs_context` (with Polish
  `contextPrompt`). The last two: empty list, `null` cursor.
- Candidate: `id` (max 128, hash long ones), `type`, `label`, `contextLabel`,
  `center`, `extent`, CRS, `source`.
- Localities need `localityId` (SIMC), streets `streetId` (ULIC).
- Errors: 400 `INVALID_SEARCH`; service down: 503 `SEARCH_UNAVAILABLE`, never
  `no_match`.

**UUG:** `https://services.gugik.gov.pl/uug/?request=GetAddress&address=<text>`

- Address: `address=<locality>, <street> <number>&exact_number=1`.
- `results` is an object keyed "1", "2"…: `city`, `street`, `number`, `teryt`,
  `simc`, `ulic`, `voivodeship`, `county`, `commune`, `x`, `y`, `geometry_wkt`.
- `results` can be `null` although `found objects > 0`: that is `no_match`.
- For `address` keep only the chosen SIMC, ULIC and exact number.
- No paging or region filter: filter the whole answer (`regionId` = start of
  `teryt`), then take 5.
- Never present a locality as a street.

**PRG streets:**
`https://mapy.geoportal.gov.pl/wss/ext/wfs/KrajowaIntegracjaNumeracjiAdresowej`

- `service=WFS&version=2.0.0&request=GetFeature&typeNames=adresyUlice:A08_Ulice`
  `&count=5&startIndex=<n>&sortBy=ID_IIP&srsName=urn:ogc:def:crs:EPSG::2180&filter=<FES>`
- Filters joined with `And`: `PropertyIsLike NAZWA_ULICY *text*`
  (`matchCase="false"`), `ID_MIEJSCOWOSCI`, `ID_GMINY` (prefix for county or
  region), `BBOX` on `GEOMETRIA`.
- GML only, answered **northing first**. Parse `LineString` and `MultiCurve`.
- Build the XML with a builder; escape `*`, `?`, `!`.

**Parcel numbers** (after operations 6 and 7):

- Short number: parcels of `bounds`, exact `NUMER_DZIALKI`. No `bounds`:
  `needs_context`.
- Capped source and no match: `needs_context`, asking to zoom (**Proposed**).
- The candidate carries `parcelId`.

**Frame and cursor** (**Proposed**):

- `extent`: street envelope + 50 m; locality ±500 m; address ±250 m. The screen
  zooms in to 1 km anyway.
- Cursor: signed query hash + offset, max 256 characters; ask the source again
  per page. Trim the query before comparing.

| Alternative | Verdict | Why |
| --- | --- | --- |
| UUG also for streets | Rejected | `Lipowa` gives localities, `Mar` nothing |
| PRG OGC API Features | Later | rejected a street-name filter |
| Own city and street index | Rejected | owner, 2026-11-19 |
| Commercial geocoder | Rejected | not public-authority |
| ULDK for short numbers | Rejected | needs the cadastral precinct |
| EGiB number search over a commune | Rejected | timed out after 25 s |

## 6. resolveParcel

Returns one parcel with its boundary. Called when the user picks a parcel in
search. Map clicks do not call it: the outline is already loaded.

- `resolved`: ID, number, context label, geometry, `sourceDataDate`, limitations.
- `ambiguous`: `candidates`, `parcel: null`. `not_found`: both empty.
- Selector `point`: not built; answer 503 `PROVIDER_UNAVAILABLE` (**Proposed**).

### Lookup by identifier

One function for operations 1, 2, 5 and 6.

1. Take what the cache has.
2. Ask EGiB for all the other IDs in **one** request.
3. ID missing: `unresolved`. Several matches: `ambiguous`. Service failure:
   502/503/504.

**EGiB:** address in [operation 7](#7-findintersectingparcels).

- `service=WFS&version=2.0.0&request=GetFeature&typeNames=ms:dzialki`
  `&outputFormat=application/json&srsName=EPSG:2180&count=20&filter=<FES>`
- Filter: `PropertyIsEqualTo ID_DZIALKI`, joined with `Or`.
- Coordinates come easting first. Unknown ID: empty list with HTTP 200.
- `source` = `GUGIK_EGIB_WFS`. Context from `NAZWA_OBREBU`, `NAZWA_GMINY`.
- `sourceDataDate` = `DATA`, with a limitation: meaning not confirmed.
- Keep holes; Polygon or MultiPolygon. Empty or self-intersecting: 502
  `PROVIDER_RESPONSE_INVALID` (**Proposed**: check with JTS).

### Then add parcels to operations 1–3

- One `selectedParcels` entry per ID; not `resolved` means `id` and geometry are
  `null`.
- `UNRESOLVED_PARCEL`, `AMBIGUOUS_PARCEL`: status `incomplete` (beats
  `outside_limits`).
- `parcelSubjectExtent`: envelope of all parcels; over 1 km:
  `PARCEL_SUBJECT_EXCEEDED`.
- Warnings, per parcel: no overlap with the rectangle:
  `PARCEL_OUTSIDE_WORKING_EXTENT`; overlaps but sticks out:
  `PARCEL_PARTLY_OUTSIDE_WORKING_EXTENT`; fully inside: none.
- Save `project_parcel`: input ID, ID, number, context label, geometry, source,
  source date.

| Alternative | Verdict | Why |
| --- | --- | --- |
| ULDK (fallback, point lookup) | Later | frozen by the owner, 2026-12-08 |
| ULDK as main source | Rejected | one request per parcel, rate limits |
| KIEG picture | Rejected | no parcel identity |
| Own parcel copy | Rejected | owner, 2026-11-19 |

ULDK notes for later: `https://uldk.gugik.gov.pl/?request=GetParcelById` or
`GetParcelByXY`, `srid=2180`; limits per IP 200/min (06–18), 40/min otherwise,
10 000/day; no source date.

## 7. findIntersectingParcels

All parcels touching a rectangle, for outlines and suggestions. Saves nothing.

- Rectangle over 1 km wide or high: 400 `INVALID_EXTENT`.
- Echo `workingExtent` exactly. Up to 2000 parcels, unique, sorted by ID.
- `complete`, `truncated` or `unavailable` (empty list).

**EGiB:**
`https://mapy.geoportal.gov.pl/wss/service/PZGIK/EGIB/WFS/UslugaZbiorcza`

- `service=WFS&version=2.0.0&request=GetFeature&typeNames=ms:dzialki&count=3000`
  `&outputFormat=application/json&srsName=EPSG:3857`
  `&bbox=<minX>,<minY>,<maxX>,<maxY>,EPSG:3857`
- Fields: `ID_DZIALKI`, `NUMER_DZIALKI`, `NAZWA_OBREBU`, `NAZWA_GMINY`, `DATA`
  (some empty).

**Do:**

1. Widen to the cache grid, convert all four corners to 3857, query the envelope.
2. Convert parcels to 2180.
3. Keep those with area inside the requested rectangle (touching is not enough).
4. `truncated` if over 2000 remain or the source returned 3000.

EPSG:2180:
`+proj=tmerc +lat_0=0 +lon_0=19 +k=0.9993 +x_0=500000 +y_0=-5300000 +ellps=GRS80 +units=m`

Measured 2026-12-08, a 1 km square: Poznań centre 1171 parcels (0.9 s), Warsaw
outskirts 620, countryside 75.

| Alternative | Verdict | Why |
| --- | --- | --- |
| Many ULDK point queries | Rejected | misses parcels, rate limits |
| KIEG picture | Rejected | not clickable |

## 8. listProjectLayers

The ten layers and their state, bottom to top. No public service.

| `id` | `label` | On at start | Source layers |
| --- | --- | --- | --- |
| `ortho` | Ortofotomapa | yes | ORTO `Raster` |
| `planning-zones` | Strefy planu ogólnego | yes | registry `APP.POG.<symbol>.<status>` |
| `ouz` | OUZ | no | registry `APP.POG.ObszarUzupelnieniaZabudowy.<status>` |
| `egib` | Budynki i numery EGiB | yes | KIEG `budynki,numery_dzialek` |
| `land-classes` | Użytki i klasy gruntów | no | KIEG `uzytki,kontury` |
| `addresses` | Nazwy ulic i adresy GUGiK | no | KINA `A08_Ulice,A07_Punkty_adresowe` |
| `power` | Sieć elektroenergetyczna | no | KIUT `przewod_elektroenergetyczny` |
| `water` | Wodociąg | no | KIUT `przewod_wodociagowy` |
| `sewer` | Kanalizacja | no | KIUT `przewod_kanalizacyjny` |
| `parcels` | Działki projektu | yes | saved parcels |

- `kind`: `project-parcels` for `parcels`, else `raster`.
- Warning texts: copy from the
  [simulator](../../backend-simulator/src/project-layers.ts).
- Picture layers: state from operation 10; without it `unavailable`, with Polish
  `statusDetail` and `null` details (**Proposed**).
- `parcels`: `ready`; no parcels: warning "Projekt nie ma wybranych działek."
- Unknown project: 404 `NOT_FOUND`.

## 9. setProjectLayerVisibility

Remembers a layer switched on or off. Returns the layer.

- Save `project_layer_visibility` (`project_id`, `layer_id`, `visible`), unique
  pair, upsert. No row = default.
- Unknown project or layer: 404 `NOT_FOUND`. Bad body: 400 `INVALID_REQUEST`.

## 10. getProjectLayerTile

Layer pictures are downloaded once after saving a project and served from the
saved copy (owner decision, 2026-12-08).

### Part A: download and save

All nine layers at 0.5 m/px (owner decision). The rest is **Proposed**.

**What to ask for:** one `GetMap` per layer for the project rectangle, at most
2000 × 2000 px. The two planning layers: one per plan status. So 13 requests per
project.

`request=GetMap&version=1.3.0&styles=&crs=EPSG:2180&format=image/png`
`&transparent=true&width=<px>&height=<px>&bbox=<minN>,<minE>,<maxN>,<maxE>`
(**northing first**; px = metres / 0.5, rounded up).

| Source | Endpoint | Note |
| --- | --- | --- |
| ORTO | `https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WMS/StandardResolution` | ask `image/jpeg`: 1 MB, not 7 |
| KIEG | `https://integracja.gugik.gov.pl/cgi-bin/KrajowaIntegracjaEwidencjiGruntow` | |
| KINA | `https://mapy.geoportal.gov.pl/wss/ext/KrajowaIntegracjaNumeracjiAdresowej` | |
| KIUT | `https://integracja.gugik.gov.pl/cgi-bin/KrajowaIntegracjaUzbrojeniaTerenu` | |
| Registry | `https://rejestr-urbanistyczny.gov.pl/uslugi-sieciowe/wms-pog/wms` | slow, see below |

**Run:**

1. One background worker, 2 parallel requests; resume `PENDING` after restart.
2. Write to `tmp/`; check status, MIME, signature, pixel size.
3. Retry 3 times with a growing pause.
4. Valid: move to `artifacts/`, save the row, set `READY`.
5. Still failing: `FAILED`; other layers continue.
6. Fully transparent: `NO_COVERAGE` ("source returned no data here").

**Save:**

- `project_layer_evidence`: `project_id`, `layer_id`, `state`, `status_detail`,
  `acquired_at`, `resolution`, extent.
- `layer_artifact`: `id`, `project_id`, `layer_id`, `plan_status`, bounds, pixel
  size, `sha256`, bytes.
- File: `artifacts/<id>/content` under the
  [data root](../architecture/data-root.md); keep while the project exists.
- State to `readiness`: same name in lower case. `sourceDataDate`: `null`.

### Plans not yet in force

Show all plans and mark those not yet in force (owner decision, 2026-12-08).
Status suffixes: `PrawnieWiazacyLubRealizowany` (binding),
`WTrakciePrzyjmowania` (being adopted), `WOpracowaniu` (in preparation).

**Proposed**, no contract change:

- Draw in preparation, then being adopted, then binding on top.
- Stripe the painted pixels of the two non-binding ones.
- Non-empty non-binding picture: add a layer warning, e.g. "Paski: plan jeszcze
  nie obowiązuje (w przygotowaniu)."
- One failed status fails the whole layer.
- A draft under a binding plan shows only in the warning.
- The registry was unreliable on 2026-12-08 (503 after 10 s, or 19 s to answer):
  use a long timeout.

### Part B: tile endpoint

- 256 × 256 transparent PNG on the operation 4 grid, with `X-Map-Attribution`.
- Cut from the saved picture; transparent outside it. Never download here.
- Layer not `ready`/`stale`, or `parcels`: 409 `LAYER_NOT_DRAWABLE`.

### Before saving real data

**Verify** that we may store these pictures. ORTO, KIEG and BDOO declare no
restriction except automated collecting of images; KINA, KIUT and the registry
are unclear. [Architecture](../architecture/acquisition-and-artifact.md) blocks
saving until this is settled. Test data is fine.

### Done when

- [ ] A new project shows its layers after the download and after a restart.
- [ ] A plan not yet in force is striped and named in a warning.
- [ ] Tests cover OGC error, wrong media, timeout, partial failure, no data,
  restart.

Frontend part (not yours): reload the layer list while a layer is `pending`.

| Alternative | Verdict | Why |
| --- | --- | --- |
| Show pictures live, store nothing | Rejected | owner, 2026-12-08 |
| Save objects and draw them ourselves | Later | own styling; needed for clickable zones and buildings |
| Registry WFS for zones | Later | unstable; for clickable zones |
| Old GUGiK general plan WMS | Rejected | maintained only until September 2026 |
| Plan files per municipality | Rejected | discovery and parsing each time |
| ORTO high resolution | Rejected | empty at 3 of 5 sample points |
| ORTO WCS download | Rejected | 28 s for 200 m |
| National topographic WMS for networks | Rejected | one combined layer |
| County services | Not tested | each county differs |

Details: [alternatives](../research/provider-alternatives.md),
[planning data](../research/planning-data-sources.md).

## 11. getSearchFilters

The 16 voivodeships, to narrow a locality search (139 localities are named
`Dąbrowa`). The screen comes later.

- `id` = TERYT code with leading zero, `label` = name. Save nothing. Failure: 503.
- `https://mapy.geoportal.gov.pl/wss/service/PZGIK/PRG/WFS/AdministrativeBoundaries`
- `service=WFS&version=2.0.0&request=GetFeature&typeNames=ms:A01_Granice_wojewodztw`
  `&propertyName=JPT_NAZWA_,JPT_KOD_JE&count=16`

| Alternative | Verdict | Why |
| --- | --- | --- |
| 16 names in the code | Rejected | owner: serve it through the API |

## Maintenance

Add an operation only after its frontend capability and contract are accepted.
Update the state column; remove a section once verified against the contract.
