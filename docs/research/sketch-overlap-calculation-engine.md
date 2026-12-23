# Sketch Overlap Calculation Engine

## Status And Decision Trace

- Status: DEFERRED
- Evidence checked: 2026-12-10 against repository documents only. No external
  source or product documentation was rechecked; the engine properties below
  are general technical knowledge and need confirmation before acceptance.
- Provenance: owner discussion on 2026-12-10 about whether PostGIS fits
  user-drawn sketches overlaid on existing data.
- Question: should the backend compute sketch-versus-source overlap in
  PostgreSQL with PostGIS or in-process with JTS?
- Completed outputs: the requirement exists as `ANALYSIS-001` in
  [Spatial Analysis](../requirements/spatial-analysis.md); the
  [target architecture](../architecture/target-product.md#backend-technology-decision)
  records PostGIS as the leading, unaccepted candidate.
- Open decisions: the engine, and the storage type of sketch geometry.
- Owner position: the overlap calculation is required; the engine is not yet
  chosen and the owner does not want to decide now.
- Return before: the first schema migration for sketches, or any slice that
  persists acquired planning or EGiB geometries.

## Findings

`ANALYSIS-001` requires, per polygon sketch, the area and percentage overlap
with planning zones, OUZ, and vector EGiB land classes, plus uncovered area,
all in EPSG:2180 (metres, so areas come out in m²). The accepted limits cap
the project at 10 selected parcels and a 1 × 1 km rectangle
([Backend API Implementation Queue](../requirements/backend-api-implementation-queue.md#limits)).
They do not cap the number or vertex count of planning-zone and land-class
polygons. The size of one calculation is therefore unverified.

In the accepted target design, sketches are authoritative backend state in
PostgreSQL through `RuntimeStateStore`, and large acquired data is kept as
artifacts outside database columns. The
[target architecture](../architecture/target-product.md) records project
storage and acquisition adapters as unimplemented. Whether acquired planning
and EGiB geometries become queryable database rows is open. Storing a sketch
does not require PostGIS; a plain column holding the geometry is sufficient.
PostGIS matters only when the database must evaluate geometry.

## Alternatives Considered

JTS (Java Topology Suite) is a JVM library for planar geometry. It runs in the
backend process and is usable from Kotlin. PostGIS is a PostgreSQL extension;
it is built on GEOS, a C++ port of JTS.

| | JTS in the backend | PostGIS |
| --- | --- | --- |
| Where it computes | In the Kotlin process | In PostgreSQL |
| Infrastructure | One more Gradle dependency | Extension that the chosen PostgreSQL host must support |
| Input data | Geometries loaded into memory | Geometries must be stored in the database |
| Scale | Good for small sets such as one project | Better for many sketches or large layers, through GiST indexes |
| Testing | Plain unit tests | Needs a database with the extension, for example a container |
| Sketch column type | Text or `jsonb`; H2 tests rule out `jsonb` today | `geometry(…, 2180)` |

Backend tests currently run on H2 in PostgreSQL mode, and the
[Backend API Implementation Queue](../requirements/backend-api-implementation-queue.md)
asks to avoid `jsonb` for that reason. This narrows the `jsonb` option above:
sketch geometry would need an H2-compatible column type, such as text, while
tests stay on H2. H2 does not provide PostGIS, so choosing PostGIS also means
testing the affected code against PostgreSQL with the extension.

Operations needed by `ANALYSIS-001` exist in both: intersection, difference,
area, validity checks, and repair.

Status of the alternatives: JTS is unselected and viable; PostGIS is unselected
and the leading candidate. Neither is rejected.

## Open Decisions

- Choose the engine.
- If PostGIS: confirm extension support, version, and cost at the chosen
  hosted PostgreSQL (Neon and Cloud SQL are the candidates in
  [GCP Cost Options](gcp-cost-options.md)), name an operational owner, and
  define verification for CRS, geometry validity, tolerance, and sliver area.
- Decide whether acquired planning and EGiB geometries are stored in the
  database. If they are not, PostGIS has no stored data to join sketches
  against and loses most of its advantage over JTS.
- Decide whether cross-project queries, such as which sketches touch an area,
  are a product requirement. They favour PostGIS.
- Changing a stored text or `jsonb` geometry column to `geometry` later is a migration
  with data conversion, which is why the decision precedes the sketch schema.

## Sources And Limitations

- Repository: `docs/requirements/spatial-analysis.md`,
  `docs/requirements/sketches.md`, `docs/domain/spatial-evidence.md`,
  `docs/architecture/target-product.md`, `docs/research/gcp-cost-options.md`,
  `docs/requirements/backend-api-implementation-queue.md`,
  `backend/src/test/resources/application-test.properties`.
- Engine capabilities and hosting support are unverified inference. Revalidate
  against current PostGIS, JTS, and provider documentation before relying on
  this comparison.
