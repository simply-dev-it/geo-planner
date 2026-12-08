import { TestBed } from '@angular/core/testing';

import { ParcelList } from './parcel-list';

describe('ParcelList', () => {
  const rows = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, label: id }));

  async function create() {
    const fixture = TestBed.createComponent(ParcelList);
    fixture.componentRef.setInput('rows', rows);
    fixture.componentRef.setInput('limit', 2);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const ids = () => [...element.querySelectorAll('li')].map((li) => li.dataset['parcelId']);
    const press = async (index: number) => {
      element.querySelectorAll<HTMLButtonElement>('nav button')[index]!.click();
      await fixture.whenStable();
    };
    return { fixture, element, ids, press };
  }

  it('reaches every row through focusable page buttons', async () => {
    const { element, ids, press } = await create();
    expect(ids()).toEqual(['a', 'b']);
    await press(1);
    await press(1);
    await press(1);
    expect(ids()).toEqual(['e']);
    expect(element.querySelector('nav')?.textContent).toContain('5–5 z 5');
    await press(0);
    expect(ids()).toEqual(['c', 'd']);
  });

  it('opens the page holding a new choice and survives a shorter list', async () => {
    const { fixture, element, ids } = await create();
    fixture.componentRef.setInput('selectedId', 'e');
    await fixture.whenStable();
    expect(ids()).toEqual(['e']);
    fixture.componentRef.setInput('rows', rows.slice(0, 2));
    await fixture.whenStable();
    expect(ids()).toEqual(['a', 'b']);
    expect(element.querySelector('nav')).toBeNull();
  });
});
