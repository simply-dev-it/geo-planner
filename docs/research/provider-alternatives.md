# Provider Alternatives

## Status And Decision Trace

- Status: ACTIVE
- Evidence checked: 2026-12-08, small read-only requests over public city-centre
  samples; [request manifest](evidence/provider-alternative-probes-2026-12-08.json).
- Question: for every public source in the backend queue, is there a better
  alternative?
- Informs: [backend queue](../requirements/backend-api-implementation-queue.md)
  and [provider catalogue](../architecture/public-api-integration.md#provider-catalogue).
- Decided 2026-12-08 (owner): selected parcels are resolved by identifier with
  EGiB WFS. Map clicks use the outlines already loaded, so no screen looks up
  parcels by point. ULDK is frozen: no fallback is built for now.
- Decided 2026-12-08 (owner): narrow common locality names by voivodeship,
  served by its own endpoint.
- Open decisions: storage permission.
- Return before: implementing the parcel adapters or storing provider pictures.

## Findings

### Parcel by identifier: EGiB WFS is a full alternative to ULDK

- `ID_DZIALKI` equality filter answered in 0.3-0.6 s.
- 10 parcels from 10 cities found; vertex counts equal to ULDK, gap at most
  1 mm.
- Five identifiers in one request (`fes:Or`) returned five parcels.
- Unknown identifier: empty `FeatureCollection`, HTTP 200.
- `srsName=EPSG:2180` GeoJSON is easting, northing.
- Rectangle in EPSG:2180: `bbox=<minN>,<minE>,<maxN>,<maxE>,urn:ogc:def:crs:EPSG::2180`.
  The swapped order silently returns parcels elsewhere.
- Attributes beyond ULDK: `POLE_EWIDENYJNE` (registered area; unit not
  confirmed), `KLASOUZYTKI_EGIB`, `GRUPA_REJESTROWA`, `DATA`. `DATA` equalled the
  request day in one sample, so it may not be the data date.
- No published rate limit was found. Completeness against ULDK beyond these
  samples is unknown.
- This corrects the 2026-11-19 reading: only number filters over a precinct or
  commune timed out.

### ULDK

- `GetParcelByXY` with `xy=<E>,<N>,2180` and the `region,commune,county` result
  fields work.

### Pictures

| Source | 2000 px, 500 m sample | Alternative checked |
| --- | --- | --- |
| ORTO standard, PNG | 7.0 MB, 4.8 s | JPEG 1.1 MB, 4.6 s |
| ORTO high resolution, JPEG | 1.2 MB, 5.8 s | empty at 3 of 5 sample points, so not national |
| ORTO WCS (download service) | 200 m square took 28 s | too slow |
| KIEG buildings / land classes | 0.8 / 0.5 MB | EGiB WFS `ms:budynki` gives building objects; no land-class objects |
| KINA | 0.6 MB | PRG WFS `A07_Punkty_adresowe` gives address objects with house numbers |
| KIUT | 0.2-0.6 MB per network | national topographic WMS has one combined layer, so networks cannot be switched |
| Registry POG | 0.4 MB, 1.5 s | registry WFS rectangle query now answered in 0.2 s (12 matches) |

All 2000 px requests succeeded. ORTO, KIEG and KIUT declare a 4096 px maximum,
KINA 8192 px. County-level services were not tested: they would need discovery
and handling per county.

### Declared use conditions

| Service | Declaration in capabilities |
| --- | --- |
| ORTO standard WMS, KIEG WMS, BDOO/BDOT10k WMTS | free; no restrictions except automated downloading and collecting of images (harvesting) |
| ORTO high resolution WMS, ORTO WMTS | no access restrictions; Geoportal terms apply |
| KIUT, national topographic WMS | none |
| EGiB WFS | fees none, access none |
| KINA, PRG address WFS | no conditions apply; "otherRestrictions" |

Whether one saved picture per user project counts as harvesting is a legal
reading that was not established.

### Common locality names

UUG returned 139 localities for `Dąbrowa` (15 voivodeships) and 191 for
`Nowa Wieś` (16), all in one response. Appending a voivodeship or county to the
query returned nothing.

## Recommendation

- Resolve selected parcels on preview and create with one EGiB WFS request; ULDK
  stays a possible later fallback.
- Request ORTO as JPEG.
- Keep WMS pictures for layers; use WFS objects when something must be clickable.
- Narrow by voivodeship; the owner chose to serve the list through the API.

## Alternatives Considered

Dispositions per operation are listed in the
[backend queue](../requirements/backend-api-implementation-queue.md).

## Sources And Limitations

- Sources are the services' own responses and capabilities.
- Single observations over few places; not service guarantees.
