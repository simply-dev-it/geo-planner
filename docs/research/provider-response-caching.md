# Provider Response Caching

## Status And Decision Trace

- Status: ACTIVE
- Evidence checked: 2026-12-08.
- Question: which provider answers should the backend cache, where and for how
  long?
- Informs: the caching rules in the
  [backend queue](../requirements/backend-api-implementation-queue.md#caching).
- Decided 2026-12-08 (owner): Caffeine first, Redis later.
- Open decisions: the durations.
- Return before: running more than one backend instance, or hosting the product.

## Findings

### Provider signals

| Service | Observed |
| --- | --- |
| BDOO/BDOT10k tile | `Cache-Control: max-age=2592000` (30 days), `ETag` |
| ULDK, UUG, EGiB WFS | no cache headers |
| ULDK | published rate limits |
| ORTO, KIEG, BDOO services | exclude automated collecting of images |

### Common practice

- The public OpenStreetMap geocoder expects clients to cache results and treats
  repeated identical queries as misuse
  ([usage policy](https://operations.osmfoundation.org/policies/nominatim/)).
- Map proxies such as MapProxy fill the cache when a tile is requested;
  generating tiles in advance is a separate, optional step
  ([MapProxy caches](https://mapproxy.github.io/mapproxy/4.0.2/caches.html)).
- Spring Boot supports Caffeine and Redis behind one cache abstraction
  ([Spring Boot caching](https://docs.spring.io/spring-boot/reference/io/caching.html)).
- A local cache is usually enough for one instance; a shared cache matters with
  several replicas
  ([two-level cache article](https://www.baeldung.com/spring-two-level-cache)).

### Our traffic

The frontend already waits 300 ms after map movement and 400 ms for automatic
search before calling the backend.

## Recommendation

- Use the Spring cache abstraction with Caffeine (in process) first.
- Move to Redis, a configuration change, when there is more than one instance or
  the cache must survive restarts.
- Cache on demand only; never fill caches in advance.

## Alternatives Considered

| Alternative | Disposition |
| --- | --- |
| Redis from the start | Deferred: one more service to run, no gain with one instance. |
| Database table as cache | Rejected: needs its own cleanup; saved project data is not a cache. |
| No cache | Rejected: rate limits and repeated identical requests. |
| Pre-filling map or parcel caches | Rejected: collecting excluded by providers. |

## Sources And Limitations

- No load was measured; durations are starting values, not evidence.
- The cited practices describe other services, not GUGiK terms.
