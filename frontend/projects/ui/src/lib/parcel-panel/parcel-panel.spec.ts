import { TestBed } from '@angular/core/testing';

import { ParcelPanel } from './parcel-panel';

describe('ParcelPanel', () => {
  async function create() {
    const fixture = TestBed.createComponent(ParcelPanel);
    fixture.componentRef.setInput('rows', [{ id: 'a', label: '101/1' }]);
    fixture.componentRef.setInput('neighbours', [{ id: 'b', label: '102/1' }]);
    await fixture.whenStable();
    return { fixture, element: fixture.nativeElement as HTMLElement };
  }

  it('marks the one selected parcel and reports choices from both lists', async () => {
    const { fixture, element } = await create();
    const chosen: string[] = [];
    fixture.componentInstance.chosen.subscribe((id) => chosen.push(id));
    element.querySelectorAll<HTMLButtonElement>('li button').forEach((button) => button.click());
    expect(chosen).toEqual(['a', 'b']);
    fixture.componentRef.setInput('details', {
      id: 'b',
      title: 'Działka 102/1',
      role: 'Działka sąsiednia',
      sections: [{ title: 'Dane źródłowe', rows: [{ label: 'Stan danych', value: 'nieznany' }] }],
    });
    await fixture.whenStable();
    expect(
      [...element.querySelectorAll('li button')].map((b) => b.getAttribute('aria-pressed')),
    ).toEqual(['false', 'true']);
    expect(element.querySelector('[data-selected-parcel]')?.textContent).toContain('nieznany');
  });

  it('clears by button and Escape only while a parcel is selected', async () => {
    const { fixture, element } = await create();
    let cleared = 0;
    fixture.componentInstance.cleared.subscribe(() => cleared++);
    const escape = () =>
      element
        .querySelector('li button')!
        .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    escape();
    expect(cleared).toBe(0);
    fixture.componentRef.setInput('details', { id: 'a', title: 'A', role: 'R', sections: [] });
    await fixture.whenStable();
    escape();
    element.querySelector<HTMLButtonElement>('article button')!.click();
    expect(cleared).toBe(2);
  });

  it('counts both sublists and opens the one holding a new choice', async () => {
    const { fixture, element } = await create();
    const badge = element.querySelector('button[aria-expanded] [aria-label]')!;
    expect(badge.getAttribute('aria-label')).toBe('2 działki');
    const section = element.querySelector<HTMLDetailsElement>(
      '[data-parcel-section="neighbours"]',
    )!;
    expect(section.open).toBe(false);
    fixture.componentRef.setInput('details', { id: 'b', title: 'B', role: 'R', sections: [] });
    await fixture.whenStable();
    expect(section.open).toBe(true);
  });

  it('offers a retry only for a retryable notice', async () => {
    const { fixture, element } = await create();
    let retried = 0;
    fixture.componentInstance.retried.subscribe(() => retried++);
    fixture.componentRef.setInput('notice', { text: 'Lista niepełna.', tone: 'warning' });
    await fixture.whenStable();
    expect(element.querySelector('[role=status] button')).toBeNull();
    fixture.componentRef.setInput('notice', { text: 'Błąd', tone: 'warning', retry: true });
    await fixture.whenStable();
    element.querySelector<HTMLButtonElement>('[role=status] button')!.click();
    expect(retried).toBe(1);
  });
});
