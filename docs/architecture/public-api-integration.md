# Public API Integration

Which public services the product uses, and their traps. What to build per
endpoint is in the
[backend queue](../requirements/backend-api-implementation-queue.md); payloads
are in the [OpenAPI contract](contracts/interactive-v1.openapi.yaml).
[Product principles](../requirements/index.md#product-principles): public, free
sources, normalized by the backend, no local copy of reference data.

## Provider Catalogue

All public services the product uses. "Proven" means a recorded request worked,
not that availability or national coverage is guaranteed. Why each was chosen,
and what was rejected, is listed per operation in the
[backend queue](../requirements/backend-api-implementation-queue.md).

### Which service answers which question

| Question | Service | Answer | Queue operation |
| --- | --- | --- | --- |
| Where is this place or address? | UUG | matching places with a point | 5 |
| Which streets match this text? | PRG streets WFS | street lines | 5 |
| Which voivodeships exist? | PRG administrative WFS | names and codes | 11 |
| Where is the boundary of the parcel with this identifier? | EGiB WFS (ULDK frozen) | boundary, ID, number | 1, 2, 5, 6 |
| Which parcel is at this point? (no screen uses it) | ULDK (frozen, not built) | one parcel: ID, number, boundary | 6 |
| Which parcels are in this rectangle? | EGiB WFS | all of them: boundary, ID, number, precinct, commune, data date | 5, 7 |
| What does the background map look like? | BDOO/BDOT10k WMTS | picture tiles | 4 |
| What does the area look like from above? | ORTO WMS | picture | 10 |
| Where are buildings and land classes? | KIEG WMS | picture | 10 |
| What are the street names and house numbers? | KINA WMS | picture | 10 |
| Where do power, water and sewer lines run? | KIUT WMS | picture | 10 |
| What does the general plan allow where? | Rejestr Urbanistyczny WMS | picture | 10 |

A **WFS** returns objects with geometry and attributes. A **WMS** or **WMTS**
returns pictures, which cannot tell which object a pixel belongs to.

### Addresses and what is proven

| Service | Address | Proven | Not checked |
| --- | --- | --- | --- |
| UUG | `https://services.gugik.gov.pl/uug/` | locality, street and address lookup; ambiguous and empty answers (2026-11-18, 11-19) | declared output CRS |
| PRG streets WFS | `https://mapy.geoportal.gov.pl/wss/ext/wfs/KrajowaIntegracjaNumeracjiAdresowej` | name and area filters, sorted paging (2026-11-19) | matching without Polish diacritics, load |
| PRG administrative WFS | `https://mapy.geoportal.gov.pl/wss/service/PZGIK/PRG/WFS/AdministrativeBoundaries` | 16 voivodeships, county by name (2026-11-19) | |
| ULDK | `https://uldk.gugik.gov.pl/` | parcel by identifier (2026-11-18, 11-19), by point and with `region,commune,county` (12-08) | real rate limits |
| EGiB WFS (aggregate) | `https://mapy.geoportal.gov.pl/wss/service/PZGIK/EGIB/WFS/UslugaZbiorcza` | parcels by rectangle (2026-11-18, 11-19); number filters over a commune or precinct timed out; by full identifier, also five at once (12-08); 1 km rectangle with 1171 parcels (12-08) | rate limit, completeness |
| BDOO/BDOT10k WMTS | `https://mapy.geoportal.gov.pl/wss/service/WMTS/guest/wmts/BDOT10k-BDOO` | capabilities (2026-11-18), 16 tiles delivered (2026-11-29) | other zoom levels, caching terms |
| ORTO WMS | `https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WMS/StandardResolution` | `GetMap` 2000 px (2026-12-08) | storage terms |
| KIEG WMS | `https://integracja.gugik.gov.pl/cgi-bin/KrajowaIntegracjaEwidencjiGruntow` | `GetMap` 2048 px (2026-11-29) | storage terms, county coverage |
| KINA WMS | `https://mapy.geoportal.gov.pl/wss/ext/KrajowaIntegracjaNumeracjiAdresowej` | `GetMap` 2048 px (2026-11-29) | storage terms |
| KIUT WMS | `https://integracja.gugik.gov.pl/cgi-bin/KrajowaIntegracjaUzbrojeniaTerenu` | `GetMap` 2048 px (2026-11-29) | storage terms, county coverage |
| Rejestr Urbanistyczny WMS | `https://rejestr-urbanistyczny.gov.pl/uslugi-sieciowe/wms-pog/wms` | `GetMap` 2000 px (2026-12-08) | storage terms, municipality coverage |

Evidence: [integration research](../research/current-public-integrations.md),
[planning data sources](../research/planning-data-sources.md),
[alternatives](../research/provider-alternatives.md),
[captured responses](simulator-fixtures.md).

## Search Traps

### UUG

- A word like `Lipowa` can return localities; never relabel them as streets.
- `Słoneczna 1` also returns `Słonecznikowa 1`: match SIMC, ULIC and number.
- `found objects: 15` with `results: null` means no match.
- No region filter or paging: filter the whole answer, then take five.

### PRG streets WFS

- Property names without namespace prefix; GML 3.2 only (JSON answers 400).
- Parse `LineString` and `MultiCurve`.
- Page with `COUNT`, `STARTINDEX`, `SORTBY=ID_IIP`; do not follow `next` links.

| Product filter | WFS expression |
| --- | --- |
| street text | `NAZWA_ULICY` like `*text*`, case-insensitive |
| `regionId`, `countyId` | `ID_GMINY` like `14*`, `1420*` |
| `countyName` | look up the code in `ms:A02_Granice_powiatow` (`JPT_NAZWA_`, `JPT_KOD_JE`); several matches: ask for context |
| `communeId`, `communeName` | `ID_GMINY`, `NAZWA_GMINY` |
| `localityId`, `localityName` | `ID_MIEJSCOWOSCI`, `NAZWA_MIEJSCOWOSCI` |
| `streetId` | `ID_ULICY`, always with locality or commune |
| `bounds` | BBOX on `GEOMETRIA` |

Codes are strings with leading zeroes. Case-insensitive matching is verified;
matching without Polish diacritics is not.

**PRG OGC API Features** (`https://ogcapi.geoportal.gov.pl/res/ims/maps/prg_ad/apiFeatures`):
not used. It rejected a street-name filter and linked to a test host.

## Map Pictures

- The product grid and source tile handling are in
  [queue operation 4](../requirements/backend-api-implementation-queue.md#4-getmaptile).
- Metadata of the picture services excludes automated harvesting; storage
  permission is not yet confirmed.

Recorded requests and responses for adapter tests:
[fixture catalogue](simulator-fixtures.md).
