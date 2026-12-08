# Planning Data Sources

## Status And Decision Trace

- Status: ACTIVE
- Evidence checked: 2026-12-07; official pages, service capabilities and a few
  read-only probes over a public sample area in Poznań. No data was stored.
- Question: where can the backend get general plan (POG) zones and infill areas
  (OUZ) for any project rectangle in Poland?
- Informs: `planning-zones` and `ouz` layers,
  [LAYER-003](../requirements/layer-viewing.md) and the
  [backend queue](../requirements/backend-api-implementation-queue.md).
- Decided: show all plan statuses and mark those not yet in force (owner,
  2026-12-08).
- Open decision: how zone selection gets data.
- Return before: implementing the planning layers or zone inspection.

## Findings

### National source

The Rejestr Urbanistyczny, launched 2026-07-01 and free of charge, publishes
planning acts through its own services, so per-municipality files do not need to
be discovered. Addresses come from its
[network services page](https://rejestr-urbanistyczny.gov.pl/network-services).

| Data | Service | Address |
| --- | --- | --- |
| General plans, images | WMS 1.3.0 | `https://rejestr-urbanistyczny.gov.pl/uslugi-sieciowe/wms-pog/wms` |
| General plans, vectors | WFS 2.0.0 | `https://rejestr-urbanistyczny.gov.pl/uslugi-sieciowe/app-pog/wfs` |
| Local plans (MPZP), images | WMS | `https://rejestr-urbanistyczny.gov.pl/uslugi-sieciowe/wms-mpzp/wms` |
| Local plans (MPZP), vectors | WFS | `https://rejestr-urbanistyczny.gov.pl/uslugi-sieciowe/app-mpzp/wfs` |
| Dataset search | CSW | `https://rejestr-urbanistyczny.gov.pl/uslugi-sieciowe/csw` |

Only the general plan services were probed. Both of them declare no access
conditions and no fees. That is not a confirmed permission to store snapshots.

### WMS layers

- Zones: `APP.POG.<symbol>.<status>`, symbols `SW SJ SZ SU SH SP SR SI SN SC SG
  SO SK`.
- OUZ: `APP.POG.ObszarUzupelnieniaZabudowy.<status>`.
- Status: `PrawnieWiazacyLubRealizowany` (binding), `WTrakciePrzyjmowania`
  (being adopted), `WOpracowaniu` (in preparation).
- Zone and OUZ layers declare a maximum scale denominator of 10 000.
- EPSG:2180 `GetMap` over 500 x 500 m with all binding zone layers returned a
  fully painted transparent PNG in 0.6 s. BBOX order is northing first; the
  swapped order returned a mostly empty image.

### WFS

- Feature types: `app-pog:StrefaPlanistyczna`,
  `app-pog:ObszarUzupelnieniaZabudowy`, `app-pog:AktPlanowaniaPrzestrzennego`
  and three others; default CRS EPSG:2180; GML only; default count 10.
- Zone attributes include symbol, designation, name, status, valid-from, plan
  reference, building intensity, coverage, height and biologically active share.
- National hit counts: 1 233 acts (167 s) and 1 085 370 zones. Whether the acts
  include drafts was not checked.
- One zone without a filter took 17 s. Two `bbox` queries, one per axis order,
  both ended with HTTP 504 after 60 s.
- Retest 2026-12-08: a northing-first `bbox` query answered in 0.2 s with 12
  matches, so the timeouts are not constant.
- WMS on 2026-12-08: capabilities list 16 layers for each of the three statuses.
  All 13 zone layers over a 500 m Poznań sample: binding and being-adopted
  answered 503 after 10 s, in-preparation returned a PNG after 19 s.

### Older GUGiK service

`https://mapy.geoportal.gov.pl/wss/ext/PlanyOgolneGmin` still answered
`GetCapabilities`, but GUGiK
[announced](https://www.geoportal.gov.pl/aktualnosci/nowe-uslugi-w-geoportalu-rejestr-urbanistyczny/)
that its planning services are kept only until the end of September 2026.

## Recommendation

- Draw `planning-zones` and `ouz` from the registry WMS.
- Do not query the WFS per project request until area queries are shown to work.
- Test WMS `GetFeatureInfo` first when zone selection is designed.

## Alternatives Considered

| Alternative | Disposition |
| --- | --- |
| Find each municipality's APP GML file (legacy approach) | Rejected for now; return if the registry lacks a needed municipality. |
| GUGiK `PlanyOgolneGmin` WMS | Rejected: announced end of maintenance. |
| Registry WFS on demand | Deferred: area queries timed out. |

## Sources And Limitations

- [Registry information](https://www.gov.pl/web/zagospodarowanieprzestrzenne/rejestr-urbanistyczny-informacje):
  authorities had until 2026-11-30 to supply spatial data current on 2026-10-01.
  Coverage per municipality was not checked.
- [Service manual](https://rejestr-urbanistyczny.gov.pl/static/jak-korzystac-z-uslug-sieciowych_-_instrukcja.pdf),
  version 1.0 of 2026-05-25.
- Probe timings are single observations, not service guarantees.
