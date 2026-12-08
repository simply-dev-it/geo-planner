import { expect, test as base, type Locator, type Page } from '@playwright/test';
import { MIN_PHONE } from './viewports';

const origin = `http://127.0.0.1:${process.env['PLAYWRIGHT_FRONTEND_PORT'] ?? '4200'}`;
const test = base.extend<{ localOnly: void }>({
  localOnly: [
    async ({ context }, use) => {
      const external: string[] = [];
      await context.route('**/*', (route) => {
        if (new URL(route.request().url()).origin !== origin) {
          external.push(route.request().url());
          return route.abort();
        }
        return route.fallback();
      });
      await use();
      expect(external).toEqual([]);
    },
    { auto: true },
  ],
});
async function boxOf(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error('Element has no layout box');
  return box;
}
async function submit(page: Page, label: string, value: string) {
  const input = page.getByRole('searchbox', { name: label, exact: true });
  await input.fill(value);
  await input.press('Enter');
}
async function choosePlace(page: Page, name = 'Brzozowo') {
  await page.locator('gp-search-panel').waitFor();
  if (!(await page.getByRole('searchbox', { name: 'Miejscowość', exact: true }).count()))
    await page
      .getByRole('navigation', { name: 'Miejsce wyszukiwania' })
      .getByRole('button')
      .first()
      .click();
  await submit(page, 'Miejscowość', name);
  await page.locator('.search-row').filter({ hasText: 'Miejscowość' }).click();
  await expect(page.getByRole('searchbox', { name: 'Ulica', exact: true })).toBeVisible();
}
async function locateParcel(page: Page, id = '999999_9.9999.1') {
  await page.locator('gp-search-panel').waitFor();
  if (!(await page.getByRole('button', { name: 'Mam pełny numer działki', exact: true }).count()))
    await page
      .getByRole('navigation', { name: 'Miejsce wyszukiwania' })
      .getByRole('button')
      .first()
      .click();
  await page.getByRole('button', { name: 'Mam pełny numer działki', exact: true }).click();
  await submit(page, 'Pełny numer działki', id);
  const response = page.waitForResponse(
    (r) => new URL(r.url()).pathname === '/api/v1/parcels/resolve',
  );
  await page.locator('.search-row').click();
  await response;
}
async function chooseParcel(page: Page) {
  await locateParcel(page);
  await page.getByRole('button', { name: 'Dalej: obszar →' }).click();
  await page
    .getByRole('button', { name: 'Dodaj znalezioną działkę do projektu', exact: true })
    .click();
  await expect(page.getByRole('list', { name: 'Wybrane działki' })).toContainText('101/1');
}
async function drawArea(page: Page, navigate = true) {
  if (navigate) {
    await choosePlace(page);
    await page.getByRole('button', { name: 'Dalej: obszar →' }).click();
  }
  await page.getByRole('button', { name: 'Zaznacz obszar', exact: true }).click();
  const b = (await page.getByRole('region', { name: 'Mapa obszaru projektu' }).boundingBox())!;
  const x = b.x + b.width / 2,
    y = b.y + b.height / 2;
  // Starts below the map tools, which wrap onto two rows on the smallest phone.
  await page.mouse.move(x - 40, y - 20);
  await page.mouse.down();
  await page.mouse.move(x + 40, y + 60, { steps: 8 });
  await page.mouse.up();
  // The drawn area renders asynchronously; callers must not act on the previous empty state.
  await expect(page.getByText('Brak zaznaczenia', { exact: true })).toHaveCount(0);
}
async function preview(page: Page, name = 'Projekt w Brzozowie') {
  if (await page.getByRole('button', { name: 'Dalej: obszar →' }).count())
    await page.getByRole('button', { name: 'Dalej: obszar →' }).click();
  if (await page.getByText('Brak zaznaczenia', { exact: true }).isVisible())
    await page.getByRole('button', { name: 'Dopasuj do działek', exact: true }).click();
  await page.getByRole('button', { name: /^Podgląd (projektu|obszaru) →$/ }).click();
  await page.getByLabel('Nazwa projektu', { exact: true }).fill(name);
  await expect(page.getByRole('button', { name: 'Zapisz projekt', exact: true })).toBeEnabled();
}

test('lookup is read-only and an explicit map-only shortcut opens project selection', async ({
  page,
}) => {
  await page.goto('/projects/new');
  await expect(page.getByRole('searchbox')).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Dalej: obszar →' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Zaznacz obszar', exact: true })).toHaveCount(0);
  const requests: string[] = [];
  page.on('request', (r) => {
    if (new URL(r.url()).pathname === '/api/v1/parcels/resolve') requests.push(r.url());
  });
  await page.getByRole('region', { name: 'Mapa obszaru projektu' }).click();
  expect(requests).toHaveLength(0);
  await expect(page.locator('.map-dimensions')).toHaveCount(0);
  await page
    .getByRole('button', { name: 'Pomiń wyszukiwanie — wybiorę na mapie', exact: true })
    .click();
  await expect(page.getByRole('button', { name: 'Zaznacz obszar', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Podgląd obszaru →' })).toBeDisabled();
});
test('keyboard-only map entry inserts a parcel-free area, previews it and shows tile attribution', async ({
  page,
}) => {
  await page.goto('/projects/new');
  const skip = page.getByRole('button', {
    name: 'Pomiń wyszukiwanie — wybiorę na mapie',
    exact: true,
  });
  await skip.focus();
  await page.keyboard.press('Enter');
  const insert = page.getByRole('button', { name: 'Wstaw obszar na środku mapy', exact: true });
  await insert.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.map-dimensions')).toContainText('500 × 500 m');
  await expect(insert).toHaveCount(0);
  await page.getByRole('button', { name: 'Powiększ obszar', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.map-dimensions')).toContainText('550 × 550 m');
  await expect(page.locator('.map-attribution')).toHaveText('© dane testowe');
  const next = page.getByRole('button', { name: 'Podgląd obszaru →' });
  await expect(next).toBeEnabled();
  await next.focus();
  await page.keyboard.press('Enter');
  await page.getByLabel('Nazwa projektu', { exact: true }).fill('Obszar z klawiatury');
  await expect(page.getByRole('button', { name: 'Zapisz projekt', exact: true })).toBeEnabled();
});

test('locality to street to house number shows one input and never selects project subjects', async ({
  page,
}) => {
  await page.goto('/projects/new');
  await choosePlace(page);
  await expect(page.getByRole('searchbox')).toHaveCount(1);
  const street = page.getByRole('searchbox', { name: 'Ulica', exact: true });
  await street.fill('Lip');
  await expect(page.locator('.search-row')).toHaveCount(1);
  await page.locator('.search-row').click();
  await expect(page.getByRole('searchbox')).toHaveCount(0);
  await page.getByRole('button', { name: 'Numer budynku', exact: true }).click();
  await submit(page, 'Numer budynku', '1');
  await expect(page.locator('.search-row')).toContainText('Brzozowo, Lipowa 1');
  await page.locator('.search-row').click();
  await expect(page.getByRole('list', { name: 'Wybrane działki' })).toHaveCount(0);
  await expect(page.locator('.map-dimensions')).toHaveCount(0);
  await page.getByRole('button', { name: 'Dalej: obszar →' }).click();
  await expect(page.getByRole('heading', { name: 'Obszar i działki', exact: true })).toBeVisible();
});
test('skips the street and locates a short parcel number only in the visible map scope', async ({
  page,
}) => {
  await page.goto('/projects/new');
  await choosePlace(page);
  await page.getByRole('button', { name: 'Pomiń ulicę', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Numer budynku', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Krótki numer działki', exact: true }).click();
  await expect(page.locator('.search-guidance')).toContainText('widocznej okolicy');
  await submit(page, 'Krótki numer działki', '101/1');
  const response = page.waitForResponse(
    (r) => new URL(r.url()).pathname === '/api/v1/parcels/resolve',
  );
  await page.locator('.search-row').filter({ hasText: 'Brzozowo' }).click();
  await response;
  await expect(page.getByRole('list', { name: 'Wybrane działki' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Dalej: obszar →' }).click();
  await page
    .getByRole('button', { name: 'Dodaj znalezioną działkę do projektu', exact: true })
    .click();
  await expect(page.getByRole('list', { name: 'Wybrane działki' })).toContainText('101/1');
});
test('full identifier locates the parcel and only stage two can add, toggle or draw', async ({
  page,
}) => {
  await page.goto('/projects/new');
  await locateParcel(page);
  await expect(page.getByRole('list', { name: 'Wybrane działki' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Zaznacz obszar', exact: true })).toHaveCount(0);
  const map = page.getByRole('region', { name: 'Mapa obszaru projektu' });
  const b = (await map.boundingBox())!;
  await map.click({ position: { x: b.width / 2, y: b.height / 2 } });
  await expect(page.getByRole('list', { name: 'Wybrane działki' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Dalej: obszar →' }).click();
  await page
    .getByRole('button', { name: 'Dodaj znalezioną działkę do projektu', exact: true })
    .click();
  await expect(page.getByRole('list', { name: 'Wybrane działki' })).toContainText('101/1');
  // Clicking a parcel only points it out; the project changes through the buttons.
  await map.click({ position: { x: b.width / 2, y: b.height / 2 } });
  await expect(page.getByRole('list', { name: 'Wybrane działki' })).toContainText('101/1');
  await page.getByRole('button', { name: 'Usuń wskazaną działkę z projektu', exact: true }).click();
  await expect(page.getByRole('list', { name: 'Wybrane działki' })).toHaveCount(0);
  await map.click({ position: { x: b.width / 2, y: b.height / 2 } });
  await expect(page.getByRole('list', { name: 'Wybrane działki' })).toHaveCount(0);
  await page
    .getByRole('button', { name: 'Dodaj wskazaną działkę do projektu', exact: true })
    .click();
  await expect(page.getByRole('list', { name: 'Wybrane działki' })).toContainText('101/1');
});
test('upstream locality changes invalidate street and house context without guessing input type', async ({
  page,
}) => {
  await page.goto('/projects/new');
  await choosePlace(page);
  await submit(page, 'Ulica', 'Lipowa');
  await page.locator('.search-row').click();
  await page.getByRole('button', { name: 'Numer budynku', exact: true }).click();
  await choosePlace(page, 'Jeziorna');
  await expect(page.getByRole('searchbox', { name: 'Ulica', exact: true })).toHaveValue('');
  await submit(page, 'Ulica', 'Lipowa');
  await page.locator('.search-row').click();
  await page.getByRole('button', { name: 'Numer budynku', exact: true }).click();
  await submit(page, 'Numer budynku', '1');
  await expect(page.locator('.search-row')).toContainText('Jeziorna');
  await expect(page.locator('.search-row')).not.toContainText('Brzozowo');
});
test('search errors are recoverable, short street fragments do not fetch, and keyboard results work', async ({
  page,
}) => {
  await page.goto('/projects/new');
  await submit(page, 'Miejscowość', '__fixture_unavailable__');
  await expect(page.getByRole('region', { name: 'Wyniki wyszukiwania' })).toContainText(
    'Wyszukiwanie jest niedostępne.',
  );
  await choosePlace(page);
  const street = page.getByRole('searchbox', { name: 'Ulica', exact: true });
  const requests: string[] = [];
  page.on('request', (r) => {
    if (new URL(r.url()).pathname === '/api/v1/search') requests.push(r.url());
  });
  await street.fill('Li');
  await page.waitForTimeout(450);
  expect(requests).toHaveLength(0);
  await street.fill('Lip');
  await expect(page.locator('.search-row')).toHaveCount(1);
  await street.press('ArrowDown');
  await expect(page.locator('.search-row')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(street).toBeFocused();
});
test('skipping a number opens area-only selection without inventing subjects or a rectangle', async ({
  page,
}) => {
  await page.goto('/projects/new');
  await choosePlace(page);
  await page.getByRole('button', { name: 'Pomiń ulicę', exact: true }).click();
  await page.getByRole('button', { name: 'Pomiń numer — wybiorę na mapie', exact: true }).click();
  await expect(page.getByRole('list', { name: 'Wybrane działki' })).toHaveCount(0);
  await expect(page.getByText('Brak zaznaczenia', { exact: true })).toBeVisible();
  await drawArea(page, false);
  await preview(page, 'Bez działek');
  await expect(page.getByText(/Bez wybranych działek · obszar gotowy/)).toBeVisible();
});
test('area selection and fit are explicit, review is read-only, and save opens a bounded map', async ({
  page,
}) => {
  await page.goto('/projects/new');
  await chooseParcel(page);
  await expect(page.getByText('Brak zaznaczenia', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Dopasuj do działek', exact: true }).click();
  await expect(page.locator('.map-dimensions')).toContainText('260 × 260 m');
  await page.screenshot({ path: 'test-results/workspace-area.png', animations: 'disabled' });
  await preview(page, 'Projekt zapisany');
  await expect(page.getByRole('button', { name: 'Zaznacz obszar', exact: true })).toHaveCount(0);
  await expect(page.getByRole('list', { name: 'Wybrane działki' }).getByRole('button')).toHaveCount(
    0,
  );
  await page.screenshot({ path: 'test-results/workspace-desktop.png', animations: 'disabled' });
  await page.getByRole('button', { name: 'Zapisz projekt', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Projekt zapisany' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('region', { name: 'Mapa zapisanego projektu' })).toBeVisible();
  await expect(page.getByText('Obszar projektu', { exact: true })).toBeVisible();
  await page.getByTitle('Zoom out', { exact: true }).click({ clickCount: 6 });
  await page.screenshot({ path: 'test-results/workspace-saved.png', animations: 'disabled' });
});
test('lookup keeps outlines read-only and fills the panel without page scroll', async ({
  page,
}) => {
  await page.goto('/projects/new');
  await choosePlace(page);
  await expect(page.getByText('Wczytywanie obrysów działek…')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Zaznacz obszar', exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight)).toBe(
    true,
  );
  await page.screenshot({ path: 'test-results/workspace-search.png', animations: 'disabled' });
});
test('portrait guided lookup, skip, draw, preview and save remain usable without coordinate inputs', async ({
  page,
}) => {
  await page.setViewportSize(MIN_PHONE);
  await page.goto('/projects/new');
  await choosePlace(page);
  await expect(page.getByRole('searchbox')).toHaveCount(1);
  await page.screenshot({
    path: 'test-results/workspace-simple-search-mobile.png',
    animations: 'disabled',
  });
  await page.getByRole('button', { name: 'Pomiń ulicę', exact: true }).click();
  await page.getByRole('button', { name: 'Pomiń numer — wybiorę na mapie', exact: true }).click();
  await drawArea(page, false);
  await preview(page, 'Bez działek');
  expect(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight)).toBe(
    true,
  );
  await page.screenshot({ path: 'test-results/workspace-mobile.png', animations: 'disabled' });
  await page.getByRole('button', { name: 'Zapisz projekt', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Mapa zapisanego projektu' })).toBeVisible();
});
test('invalid areas are blocked in selection, remain red, and can return for correction', async ({
  page,
}) => {
  await page.goto('/projects/new');
  await page
    .getByRole('button', { name: 'Pomiń wyszukiwanie — wybiorę na mapie', exact: true })
    .click();
  await drawArea(page, false);
  await expect(page.getByRole('button', { name: 'Podgląd obszaru →' })).toBeDisabled();
  await expect(page.getByRole('alert')).toContainText('limit');
  await page.screenshot({ path: 'test-results/workspace-invalid.png', animations: 'disabled' });
  await page.getByRole('button', { name: 'Wstecz', exact: true }).click();
  await choosePlace(page);
  await page.getByRole('button', { name: 'Dalej: obszar →' }).click();
  await drawArea(page, false);
  await expect(page.getByRole('button', { name: 'Podgląd obszaru →' })).toBeEnabled();
});
test('returning to area invalidates review and keyboard resizing preserves map availability', async ({
  page,
}) => {
  await page.goto('/projects/new');
  await drawArea(page);
  await preview(page);
  await page.getByRole('button', { name: 'Edytuj obszar', exact: true }).click();
  const before = await page.locator('.map-dimensions').innerText();
  await page.getByRole('button', { name: 'Powiększ obszar', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.map-dimensions')).not.toHaveText(before);
  await expect(page.getByRole('button', { name: 'Zapisz projekt', exact: true })).toHaveCount(0);
});
test('simulator catalogue is a separate development dialog', async ({ page }) => {
  await page.goto('/projects/new');
  await page.getByRole('button', { name: 'Dane testowe', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('101/1');
  await expect(dialog).toContainText('Brzozowo');
});
test('unknown committed save replays the exact key and payload after reload', async ({ page }) => {
  await page.goto('/projects/new');
  await expect(
    page.getByRole('button', { name: 'Obszar na środku mapy', exact: true }),
  ).toHaveCount(0);
  await drawArea(page);
  await preview(page, 'Niepewny projekt');
  let key = '',
    id = '';
  let body: unknown;
  await page.route('**/api/v1/projects', async (route) => {
    key = route.request().headers()['idempotency-key'];
    body = route.request().postDataJSON();
    const response = await route.fetch();
    id = (await response.json()).id;
    await route.abort('failed');
  });
  await page.getByRole('button', { name: 'Zapisz projekt', exact: true }).click();
  await expect(page.getByText('Wynik zapisu jest niepewny.', { exact: true })).toBeVisible();
  await page.unroute('**/api/v1/projects');
  await page.reload();
  await expect(page.getByLabel('Nazwa projektu', { exact: true })).toBeDisabled();
  const response = page.waitForResponse(
    (r) => r.url().endsWith('/api/v1/projects') && r.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Ponów tę samą próbę', exact: true }).click();
  const replay = await response;
  expect(replay.request().headers()['idempotency-key']).toBe(key);
  expect(replay.request().postDataJSON()).toEqual(body);
  await expect(page).toHaveURL(new RegExp(`/projects/${id}$`));
});

test('captured Ciezkowice lookup shows the real base map and parcels, then adds only in selection', async ({
  page,
}) => {
  await page.goto('/projects/new');
  const raster = page.waitForResponse(
    (r) => r.headers()['x-simulator-fixture'] === 'captured-bdot10k-basemap-256px-png',
  );
  await locateParcel(page, '121601_4.0001.1092/2');
  await raster;
  await expect(page.getByRole('list', { name: 'Wybrane działki' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Dalej: obszar →' }).click();
  await page
    .getByRole('button', { name: 'Dodaj znalezioną działkę do projektu', exact: true })
    .click();
  await expect(page.getByRole('list', { name: 'Wybrane działki' })).toContainText('1092/2');
  await page.getByRole('button', { name: 'Dopasuj do działek', exact: true }).click();
  await expect(page.getByText('Wczytywanie obrysów działek…')).toHaveCount(0);
  await page.screenshot({ path: 'test-results/workspace-ciezkowice.png', animations: 'disabled' });
  await preview(page, 'Ciężkowice');
  const summary = page.getByLabel('Podsumowanie podglądu');
  await expect(summary).toContainText('Działki (z geometrii)');
  await expect(summary).toContainText('0,93 ha');
  await expect(summary).toContainText('100 m z każdej strony');
  await page.getByRole('button', { name: 'Zapisz projekt', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Mapa zapisanego projektu' })).toBeVisible();
  await expect(page.locator('.map-attribution')).toHaveCount(0);
  const sourcesBar = page.locator('gp-source-panel');
  await sourcesBar.getByRole('button', { name: /Źródła i ograniczenia/ }).click();
  await sourcesBar.locator('[data-notice-section="sources"] summary').click();
  await expect(sourcesBar.locator('[data-notice-section="sources"]')).toContainText(
    'GUGiK ORTO WMS',
  );
  const panel = page.locator('gp-layer-panel');
  for (const id of [
    'ortho',
    'planning-zones',
    'ouz',
    'egib',
    'land-classes',
    'addresses',
    'power',
  ]) {
    await expect(panel.locator(`[data-layer-id="${id}"]`)).toHaveAttribute(
      'data-layer-status',
      'ready',
    );
  }
  const capturedTile = (id: string) =>
    page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname.includes(`/layers/${id}/tiles/`) &&
        r.headers()['x-simulator-fixture'] === 'captured-ciezkowice-layer-256px-png',
    );
  const ouzTile = capturedTile('ouz');
  const powerTile = capturedTile('power');
  await panel.getByRole('checkbox', { name: 'OUZ' }).click();
  await panel.getByRole('checkbox', { name: 'Sieć elektroenergetyczna' }).click();
  await Promise.all([ouzTile, powerTile]);
  await expect(panel.getByRole('checkbox', { name: 'OUZ' })).toBeChecked();

  // The base map holds no imagery, so switching the orthophoto off visibly changes the map.
  const map = page.getByRole('region', { name: 'Mapa zapisanego projektu' });
  await page.waitForLoadState('networkidle');
  const withOrtho = await map.screenshot({ animations: 'disabled' });
  await panel.getByRole('checkbox', { name: 'Ortofotomapa' }).click();
  await expect(panel.getByRole('checkbox', { name: 'Ortofotomapa' })).not.toBeChecked();
  await page.waitForLoadState('networkidle');
  await page.screenshot({
    path: 'test-results/layers-ciezkowice-no-ortho.png',
    animations: 'disabled',
  });
  expect(Buffer.compare(withOrtho, await map.screenshot({ animations: 'disabled' }))).not.toBe(0);
  await panel.getByRole('checkbox', { name: 'Ortofotomapa' }).click();
  await expect(panel.getByRole('checkbox', { name: 'Ortofotomapa' })).toBeChecked();
  await page.waitForLoadState('networkidle');
  await page.screenshot({ path: 'test-results/layers-ciezkowice.png', animations: 'disabled' });
});

test('saved map lists evidence layers with readiness and persists visibility choices', async ({
  page,
}) => {
  await page.goto('/projects/new');
  await chooseParcel(page);
  await page.getByRole('button', { name: 'Dopasuj do działek', exact: true }).click();
  await preview(page, 'Projekt warstw');
  await page.getByRole('button', { name: 'Zapisz projekt', exact: true }).click();
  const panel = page.locator('gp-layer-panel');
  const row = (id: string) => panel.locator(`[data-layer-id="${id}"]`);
  await expect(row('parcels')).toBeVisible();
  await expect(panel.locator('li')).toHaveCount(10);
  const expected = {
    parcels: ['ready', true],
    egib: ['ready', true],
    'planning-zones': ['failed', true],
    ortho: ['no_coverage', true],
    ouz: ['stale', false],
    'land-classes': ['no_coverage', false],
    addresses: ['pending', false],
    power: ['unavailable', false],
  } as const;
  for (const [id, [status, visible]] of Object.entries(expected)) {
    await expect(row(id)).toHaveAttribute('data-layer-status', status);
    const toggle = row(id).getByRole('checkbox');
    await (visible ? expect(toggle).toBeChecked() : expect(toggle).not.toBeChecked());
  }
  await expect(row('planning-zones').locator('#gp-layer-status-planning-zones')).toHaveText(
    /Błąd źródła\. Włączona, ale nic nie jest rysowane\./,
  );

  const ouzTile = page.waitForResponse(
    (r) => /\/layers\/ouz\/tiles\//.test(new URL(r.url()).pathname) && r.status() === 200,
  );
  await row('ouz').getByRole('checkbox', { name: 'OUZ' }).press('Space');
  await expect(row('ouz').getByRole('checkbox')).toBeChecked();
  await ouzTile;
  await row('egib').getByRole('checkbox').click();
  await expect(row('egib').getByRole('checkbox')).not.toBeChecked();
  const ouzStatus = row('ouz').getByRole('button', { name: 'OUZ: Nieaktualna' });
  await ouzStatus.click();
  const tooltip = page.getByRole('tooltip').filter({ hasText: 'Obszar uzupełnienia zabudowy' });
  await expect(tooltip).toBeVisible();
  await expect(tooltip).toContainText('wymagają odświeżenia');
  await expect(tooltip).toContainText('stan danych 2025-06-01');
  await page.screenshot({ path: 'test-results/layers-help.png', animations: 'disabled' });
  await page.keyboard.press('Escape');
  await expect(tooltip).toBeHidden();

  const sources = page.locator('gp-source-panel');
  const sourcesToggle = sources.getByRole('button', { name: /Źródła i ograniczenia/ });
  await expect(sourcesToggle).toContainText(/\d+/);
  await sourcesToggle.click();
  const warnings = sources.locator('[data-notice-section="warnings"]');
  await expect(warnings).toContainText('Podgląd planu nie rozstrzyga o prawie zabudowy.');
  await expect(warnings).toContainText('OUZ');
  await expect(sources.locator('[data-notice-section="limitations"]')).toBeVisible();
  // Collapsing the layers shrinks their card to its header; both bars keep one width.
  const layersToggle = page.locator('gp-layer-panel').getByRole('button', { name: 'Warstwy' });
  const layerCard = page.locator('.layer-card');
  const openWidth = (await layerCard.boundingBox())!.width;
  await layersToggle.click();
  await expect(layersToggle).toHaveAttribute('aria-expanded', 'false');
  await expect.poll(async () => (await layerCard.boundingBox())!.height).toBeLessThan(60);
  // Panels keep the same distance to both edges; zoom is at the top, beside the left panel.
  const layersBox = await boxOf(layerCard);
  const viewportWidth = page.viewportSize()?.width ?? 0;
  expect((await boxOf(page.locator('.title-card'))).x).toBe(
    viewportWidth - layersBox.x - layersBox.width,
  );
  const zoomIn = page.getByTitle('Zoom in', { exact: true });
  const zoomBox = await boxOf(zoomIn);
  const titleBox = await boxOf(page.locator('.title-card'));
  expect(zoomBox.x).toBeGreaterThan(titleBox.x + titleBox.width);
  expect(zoomBox.x).toBeLessThan(titleBox.x + titleBox.width + 20);
  expect(Math.abs(zoomBox.y - titleBox.y)).toBeLessThan(5);
  // Every panel — title card, layers and sources — shares one width.
  for (const selector of ['.layer-card', '.source-card', '.title-card'])
    expect((await boxOf(page.locator(selector))).width).toBe(openWidth);
  await page.screenshot({ path: 'test-results/layers-collapsed.png', animations: 'disabled' });
  await layersToggle.click();
  await page.screenshot({ path: 'test-results/layers-desktop.png', animations: 'disabled' });

  await page.reload();
  await expect(row('ouz').getByRole('checkbox')).toBeChecked();
  await expect(row('egib').getByRole('checkbox')).not.toBeChecked();

  await page.setViewportSize(MIN_PHONE);
  await expect(panel).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Projekt warstw' })).toBeVisible();
  await page.screenshot({ path: 'test-results/layers-mobile.png', animations: 'disabled' });
});

test('a failing layer list keeps the saved map usable and can be retried', async ({ page }) => {
  await page.goto('/projects/new');
  await chooseParcel(page);
  await page.getByRole('button', { name: 'Dopasuj do działek', exact: true }).click();
  await preview(page, 'Projekt bez warstw');
  let failures = 1;
  await page.route('**/api/v1/projects/*/layers', (route) =>
    failures-- > 0
      ? route.fulfill({ status: 503, contentType: 'application/problem+json', body: '{}' })
      : route.fallback(),
  );
  await page.getByRole('button', { name: 'Zapisz projekt', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Projekt bez warstw' })).toBeVisible();
  const alert = page.locator('gp-layer-panel').getByRole('alert');
  await expect(alert).toContainText('Nie udało się wczytać warstw projektu.');
  await alert.getByRole('button', { name: 'Spróbuj ponownie' }).click();
  await expect(page.locator('gp-layer-panel li')).toHaveCount(10);
});

test('replays real locality ambiguity and qualified street-house lookup from public captures', async ({
  page,
}) => {
  await page.goto('/projects/new');
  await page.locator('gp-search-panel').waitFor();
  await submit(page, 'Miejscowość', 'Ciężkowice');
  await expect(page.locator('.search-row')).toHaveCount(3);
  await page.locator('.search-row').filter({ hasText: 'tarnowski' }).click();
  await submit(page, 'Ulica', 'Kolejowa');
  await page.locator('.search-row').click();
  await page.getByRole('button', { name: 'Numer budynku', exact: true }).click();
  await submit(page, 'Numer budynku', '10');
  await expect(page.locator('.search-row')).toContainText('Ciężkowice, Kolejowa 10');
  await page.locator('.search-row').click();
  await expect(page.getByRole('list', { name: 'Wybrane działki' })).toHaveCount(0);
});

test('finds Wydymaj, the street shown on the captured Ciezkowice map, down to a house number', async ({
  page,
}) => {
  await page.goto('/projects/new');
  await page.locator('gp-search-panel').waitFor();
  await submit(page, 'Miejscowość', 'Ciężkowice');
  await page.locator('.search-row').filter({ hasText: 'tarnowski' }).click();
  await submit(page, 'Ulica', 'Wydymaj');
  await expect(page.locator('.search-row')).toHaveCount(1);
  await page.locator('.search-row').click();
  await page.getByRole('button', { name: 'Numer budynku', exact: true }).click();
  const base = page.waitForResponse(
    (r) => r.headers()['x-simulator-fixture'] === 'captured-bdot10k-basemap-256px-png',
  );
  await submit(page, 'Numer budynku', '21B');
  await expect(page.locator('.search-row')).toContainText('Ciężkowice, Wydymaj 21B');
  await page.locator('.search-row').click();
  await base;
  await page.screenshot({ path: 'test-results/search-wydymaj.png', animations: 'disabled' });
});

test('inspects project and neighbouring parcels from the map, labels and lists', async ({
  page,
}) => {
  const request = {
    parcelIds: ['1089', '1092/2', '1095/1', '1174'].map((number) => `121601_4.0001.${number}`),
    workingExtent: {
      crs: 'EPSG:2180',
      axisOrder: 'easting-northing',
      bounds: [642476.154, 213574.011, 642856.193, 213994.779],
    },
  };
  const ready = await page.request.post('/api/v1/projects/previews', { data: request });
  const { previewFingerprint } = await ready.json();
  const created = await page.request.post('/api/v1/projects', {
    data: { name: 'Ciężkowice działki', ...request, previewFingerprint },
    headers: { 'Idempotency-Key': crypto.randomUUID() },
  });
  const { id } = await created.json();
  const reads: string[] = [];
  page.on('request', (r) => {
    if (new URL(r.url()).pathname === '/api/v1/parcels/intersections') reads.push(r.url());
  });
  await page.goto(`/projects/${id}`);

  const title = page.locator('.title-card');
  await expect(title).toContainText('380 × 421 m · 16,0 ha');
  await expect(title).toContainText('2,62 ha');
  await expect(title).toContainText('20 m z każdej strony');
  const panel = page.locator('gp-parcel-panel');
  const subjects = panel.getByRole('list', { name: 'Działki projektu' });
  const neighbours = panel.getByRole('list', { name: 'Sąsiednie działki' });
  await expect(subjects.getByRole('button')).toHaveCount(4);
  // Neighbours start collapsed; the header still shows how many there are.
  const neighbourToggle = panel.locator('[data-parcel-section="neighbours"] summary');
  await expect(neighbourToggle).toContainText('8');
  await expect(neighbours).toBeHidden();
  await neighbourToggle.click();
  await expect(neighbours.getByRole('button')).toHaveCount(8);
  await expect(panel.getByLabel('12 działek')).toBeVisible();
  await expect(panel.getByRole('status')).toContainText('Lista niepełna');

  // List, label and geometry share one selection; Enter and Space activate targets.
  const details = panel.locator('[data-selected-parcel]');
  const label = page.getByRole('button', { name: 'Działka 1174', exact: true });
  const row = subjects.getByRole('button', { name: '1174', exact: true });
  const before = await boxOf(row);
  await row.press('Enter');
  await expect(details).toContainText('121601_4.0001.1174');
  // Details dock below the lists, so the chosen row does not move.
  expect((await boxOf(row)).y).toBe(before.y);
  await expect(label).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await expect(details).toHaveCount(0);
  await label.press('Space');
  await expect(subjects.getByRole('button', { name: '1174', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await label.press('Enter');
  await expect(details).toHaveCount(0);
  await label.press('Enter');
  await expect(details).toHaveCount(1);
  await label.press('Escape');
  await expect(details).toHaveCount(0);

  // The map click lands beside the label of 1095/1, inside its geometry.
  const box = await boxOf(page.getByRole('button', { name: 'Działka 1095/1', exact: true }));
  await page.mouse.click(box.x + box.width / 2, box.y + box.height + 8);
  await expect(details).toContainText('Działka 1095/1');
  await expect(details).toContainText('Wyliczone z geometrii');
  await expect(details).toContainText('0,93 ha');
  await page.waitForLoadState('networkidle');
  await page.screenshot({ path: 'test-results/parcels-desktop.png', animations: 'disabled' });

  // Selection survives layer toggling and navigation; hiding keeps the saved choice.
  await page.getByRole('checkbox', { name: 'Strefy planu ogólnego' }).click();
  await page.getByRole('checkbox', { name: 'Działki projektu' }).click();
  await expect(page.getByRole('checkbox', { name: 'Działki projektu' })).not.toBeChecked();
  await page.getByTitle('Zoom in', { exact: true }).click();
  await expect(details).toContainText('Działka 1095/1');
  await neighbours.getByRole('button', { name: '1092/1', exact: true }).click();
  await expect(details).toContainText('Działka sąsiednia — spoza projektu');
  await expect(page.getByRole('checkbox', { name: 'Działki projektu' })).not.toBeChecked();
  expect(reads).toHaveLength(1);

  await page.setViewportSize(MIN_PHONE);
  await expect(page.locator('gp-layer-panel').getByRole('checkbox')).toHaveCount(0);
  await expect(details).toBeVisible();
  // A new layout frames the whole project again, between the title card and the sheet.
  await page.waitForLoadState('networkidle');
  await page.screenshot({ path: 'test-results/parcels-mobile-framed.png', animations: 'disabled' });
  const sheetTop = (await boxOf(page.locator('.parcel-card'))).y;
  const zoomOut = await boxOf(page.getByTitle('Zoom out', { exact: true }));
  expect(zoomOut.x + zoomOut.width).toBeLessThanOrEqual(
    (await boxOf(page.locator('.title-card'))).x,
  );
  expect(sheetTop).toBeGreaterThan(MIN_PHONE.height / 2);
  await page.locator('gp-layer-panel').getByRole('button', { name: 'Warstwy' }).click();
  await expect(details).toHaveCount(0);
  await page.getByRole('checkbox', { name: 'Działki projektu' }).click();
  await page
    .locator('gp-parcel-panel')
    .getByRole('button', { name: /^Działki/ })
    .click();
  await expect(details).toBeVisible();
  await page.waitForLoadState('networkidle');
  await page.screenshot({ path: 'test-results/parcels-mobile.png', animations: 'disabled' });

  // On the smallest phone the details stay readable and every new choice starts at their top.
  const card = panel.locator('[aria-live="polite"]').last();
  expect((await boxOf(card)).height).toBeGreaterThanOrEqual(96);
  await card.evaluate((node) => (node.scrollTop = node.scrollHeight));
  // The chosen neighbour kept its section open through the layout change.
  const last = neighbours.getByRole('button').last();
  await last.click();
  await expect(last).toBeInViewport({ ratio: 1 });
  await expect.poll(() => card.evaluate((node) => node.scrollTop)).toBe(0);
});

test('a failing neighbour read keeps the project parcels usable and can be retried', async ({
  page,
}) => {
  await page.goto('/projects/new');
  await chooseParcel(page);
  await page.getByRole('button', { name: 'Dopasuj do działek', exact: true }).click();
  await preview(page, 'Projekt bez sąsiadów');
  let failures = 1;
  await page.route('**/api/v1/parcels/intersections', (route) =>
    // The creator reads outlines with the same operation; fail only the saved project's read.
    new URL(page.url()).pathname !== '/projects/new' && failures-- > 0
      ? route.fulfill({ status: 503, contentType: 'application/problem+json', body: '{}' })
      : route.fallback(),
  );
  await page.getByRole('button', { name: 'Zapisz projekt', exact: true }).click();
  const panel = page.locator('gp-parcel-panel');
  await expect(panel).toContainText('Nie udało się wczytać sąsiednich działek.');
  await panel.locator('[data-parcel-section="neighbours"] summary').click();
  await panel.getByRole('button', { name: '101/1', exact: true }).click();
  await expect(panel.locator('[data-selected-parcel]')).toBeVisible();
  await panel.getByRole('button', { name: 'Spróbuj ponownie' }).click();
  await expect(panel.getByRole('list', { name: 'Sąsiednie działki' })).toBeVisible();
});
