import { TestBed } from '@angular/core/testing';

import { SourcePanel, type NoticeSection } from './source-panel';

const sections: NoticeSection[] = [
  {
    id: 'warnings',
    title: 'Ostrzeżenia warstw',
    counted: true,
    open: true,
    items: [{ text: 'Raster poglądowy.', detail: 'EGiB' }],
  },
  {
    id: 'limitations',
    title: 'Ograniczenia projektu',
    counted: true,
    items: [{ text: 'A' }, { text: 'B' }],
  },
  { id: 'sources', title: 'Źródła', items: [{ text: 'GUGiK' }] },
  { id: 'empty', title: 'Puste', counted: true, items: [] },
];

describe('SourcePanel', () => {
  it('shows the notice count while collapsed and one section per notice type when open', async () => {
    const fixture = TestBed.createComponent(SourcePanel);
    fixture.componentRef.setInput('sections', sections);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const toggle = element.querySelector<HTMLButtonElement>('button[aria-expanded]')!;
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(toggle.querySelector('[aria-label]')?.getAttribute('aria-label')).toBe('3 zgłoszenia');

    toggle.click();
    await fixture.whenStable();
    const ids = [...element.querySelectorAll('[data-notice-section]')].map((node) =>
      node.getAttribute('data-notice-section'),
    );
    expect(ids).toEqual(['warnings', 'limitations', 'sources']);
    const warnings = element.querySelector<HTMLDetailsElement>('[data-notice-section="warnings"]')!;
    expect(warnings.open).toBe(true);
    expect(warnings.textContent).toContain('Raster poglądowy.');
    expect(warnings.textContent).toContain('EGiB');
    // Numbers in the sections add up to the badge; the uncounted sources show none.
    const counts = [...element.querySelectorAll('[data-notice-section] summary')].map((summary) =>
      summary.querySelector('span:last-child')?.textContent?.trim(),
    );
    expect(counts).toEqual(['1', '2', 'Źródła']);
  });
});
