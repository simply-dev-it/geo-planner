import { TestBed } from '@angular/core/testing';

import { LayerPanel, type LayerRow, type LayerVisibilityChange } from './layer-panel';

const rows: LayerRow[] = [
  {
    id: 'egib',
    label: 'Budynki i numery EGiB',
    visible: true,
    status: 'ready',
    legend: { kind: 'outline', color: '#c00000' },
    info: ['Obrysy budynków.'],
  },
  {
    id: 'planning-zones',
    label: 'Strefy planu ogólnego',
    visible: true,
    status: 'failed',
    statusDetail: 'Źródło zwróciło błąd.',
    info: ['Strefy planistyczne z planu ogólnego gminy.'],
  },
];

async function render(inputs: Record<string, unknown>) {
  const fixture = TestBed.createComponent(LayerPanel);
  for (const [key, value] of Object.entries(inputs)) fixture.componentRef.setInput(key, value);
  await fixture.whenStable();
  return fixture;
}

describe('LayerPanel', () => {
  it('labels every switch and shows status as an icon with one tip holding all details', async () => {
    const fixture = await render({ rows });
    const element = fixture.nativeElement as HTMLElement;
    const egib = element.querySelector<HTMLInputElement>('#gp-layer-egib')!;
    expect(element.querySelector('label[for="gp-layer-egib"]')?.textContent).toContain('EGiB');
    expect(egib.getAttribute('aria-describedby')).toBe('gp-layer-status-egib');
    expect(element.querySelector('#gp-layer-status-egib')?.textContent).toContain('Gotowa');
    expect(element.querySelector('#gp-layer-status-planning-zones')?.textContent).toContain(
      'nic nie jest rysowane',
    );

    const failed = element.querySelector('[data-layer-id="planning-zones"]')!;
    // A non-drawable layer is dimmed rather than explained inline.
    expect(failed.querySelector('label')?.classList).toContain('text-stone-400');
    expect(failed.querySelector(':scope > p')).toBeNull();
    const trigger = failed.querySelector<HTMLButtonElement>('gp-help-tip button')!;
    expect(trigger.getAttribute('aria-label')).toBe('Strefy planu ogólnego: Błąd źródła');
    const tooltip = element.querySelector(`#${trigger.getAttribute('aria-describedby')}`)!;
    expect(tooltip.getAttribute('role')).toBe('tooltip');
    expect(tooltip.classList).toContain('hidden');
    expect(tooltip.textContent).toContain('Błąd źródła');
    expect(tooltip.textContent).toContain('Źródło zwróciło błąd.');
    expect(tooltip.textContent).toContain('nic nie jest rysowane');
    expect(tooltip.textContent).toContain('Strefy planistyczne');
    trigger.click();
    await fixture.whenStable();
    expect(tooltip.classList).not.toContain('hidden');
  });

  it('emits intent and keeps the switch at the confirmed value', async () => {
    const fixture = await render({ rows });
    const changes: LayerVisibilityChange[] = [];
    fixture.componentInstance.visibilityChanged.subscribe((change) => changes.push(change));
    const egib = (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>(
      '#gp-layer-egib',
    )!;
    egib.click();
    expect(changes).toEqual([{ id: 'egib', visible: false }]);
    expect(egib.checked).toBe(true);
  });

  it('disables a busy row and shows list loading and failure with retry', async () => {
    const busy = await render({ rows: [{ ...rows[0], busy: true }] });
    expect(
      (busy.nativeElement as HTMLElement).querySelector<HTMLInputElement>('#gp-layer-egib')
        ?.disabled,
    ).toBe(true);

    const loading = await render({ loading: true });
    expect(
      (loading.nativeElement as HTMLElement).querySelector('[role="status"]')?.textContent,
    ).toContain('Wczytywanie');

    const failed = await render({ error: 'Nie udało się wczytać warstw.' });
    let retried = 0;
    failed.componentInstance.retried.subscribe(() => retried++);
    const alert = (failed.nativeElement as HTMLElement).querySelector('[role="alert"]')!;
    alert.querySelector('button')!.click();
    expect(alert.textContent).toContain('Nie udało się wczytać warstw.');
    expect(retried).toBe(1);
  });

  it('collapses and expands the list', async () => {
    const fixture = await render({ rows });
    const element = fixture.nativeElement as HTMLElement;
    const toggle = element.querySelector<HTMLButtonElement>('button[aria-expanded]')!;
    toggle.click();
    await fixture.whenStable();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(element.querySelector('#gp-layer-panel-list')).toBeNull();
  });
});
