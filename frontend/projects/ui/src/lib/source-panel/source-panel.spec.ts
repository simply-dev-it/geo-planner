import { TestBed } from '@angular/core/testing';

import { SourcePanel } from './source-panel';

describe('SourcePanel', () => {
  it('starts collapsed and expands into a definition list with limitations', async () => {
    const fixture = TestBed.createComponent(SourcePanel);
    fixture.componentRef.setInput('items', [
      { label: 'CRS', value: 'EPSG:2180', help: 'Układ współrzędnych.' },
    ]);
    fixture.componentRef.setInput('notes', ['Dane poglądowe.']);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const toggle = element.querySelector<HTMLButtonElement>('button[aria-expanded]')!;
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(element.querySelector('dl')).toBeNull();

    toggle.click();
    await fixture.whenStable();
    expect(element.querySelector('dl')?.textContent).toContain('EPSG:2180');
    expect(element.textContent).toContain('Dane poglądowe.');
    expect(element.querySelector('gp-help-tip button')?.getAttribute('aria-label')).toBe(
      'Wyjaśnienie: CRS',
    );
  });
});
