# Inbox

Loose, unverified owner input. Entries are not requirements or implementation
approval.

## Untriaged

### Code And Test Quality Safeguards

Proposed order; select one item at a time and create its project when work starts.
See [research](docs/research/code-and-test-quality-tooling.md) for evidence and tradeoffs.

- [ ] **Q1 — Trustworthy test execution:** run all intended suites; reject empty,
  focused, incorrectly awaited, and flaky tests. Use test lint and runner checks.
- [ ] **Q2 — Static code and dependency integrity:** catch unsafe typed operations,
  unused code, cycles, and forbidden imports with ESLint, Knip, and dependency-cruiser.
- [ ] **Q3 — Test effectiveness:** pilot coverage, StrykerJS, and fast-check on
  important logic; prove defect detection and reproducible counterexamples.
- [ ] **Q4 — Automation safety:** check CI, shell scripts, and committed secrets
  with actionlint, ShellCheck, and Gitleaks. Move earlier when automation changes.
- [ ] **Q5 — Contracts and accessibility:** validate real API boundaries and rendered
  interactions with contract checks and Playwright/axe when a feature needs them.

### Real Test Data For Scenarios

- [ ] **Real data from Ciężkowice and surroundings as test scenarios** (owner,
  2026-11-30): test scenarios should use real data because the project can
  afford it; Ciężkowice and nearby places are a natural choice. Goal: exercise
  the product on real data and be ready for production.
  - Context: the [fixture catalogue](docs/architecture/simulator-fixtures.md) has
    partial real samples and one 512 × 512 m capture, while fault cases use
    fictional places. The archived parcel subset is incomplete (13 parcels), so
    intersections around the sample project are reported as `truncated`.
  - Next decision: extent and layers of the dataset, whether fictional places
    remain only for fault cases, and authorization for a new one-off capture.

### Project Creator Map Tools On The Smallest Phone

- [ ] **Map tools cover much of the creator map** (observed 2026-12-01, to be
  improved at some point): at 360 × 640 **Przeciągnij na mapie…** (or
  **Zaznacz obszar**) and **Wstaw obszar na środku mapy** wrap onto two rows and
  cover about a third of the map. The creator stays usable.
  - Context: [map tools](frontend/projects/ui/src/lib/map-tools/map-tools.ts);
    the drawing gesture in the
    [browser journeys](frontend/e2e/interactive-project.spec.ts) starts below
    these buttons.
  - Next decision: shorter labels, another placement or a compact form on narrow
    screens.
