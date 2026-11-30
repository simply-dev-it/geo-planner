import { Project, ProjectLayer } from 'geo-planner-api';

import { noticeSections } from './layer-rows';

const project = {
  provenance: { provider: 'ULDK', sourceDataDate: null, limitations: ['Fragment archiwalny.'] },
} as unknown as Project;

function layer(id: string, label: string, warnings: string[]): ProjectLayer {
  return { id, label, warnings } as unknown as ProjectLayer;
}

describe('noticeSections', () => {
  it('deduplicates warnings across layers and lists the layers they apply to', () => {
    const shared = 'Położenie sieci poglądowe.';
    const sections = noticeSections(
      project,
      [layer('water', 'Wodociąg', [shared]), layer('sewer', 'Kanalizacja', [shared])],
      ['GUGiK KIUT WMS'],
    );
    const warnings = sections.find((section) => section.id === 'warnings')!;
    expect(warnings.counted).toBe(true);
    expect(warnings.items).toEqual([{ text: shared, detail: 'Kanalizacja, Wodociąg' }]);
    const sources = sections.find((section) => section.id === 'sources')!;
    expect(sources.counted).toBeFalsy();
    expect(sources.items.map((item) => item.text)).toEqual(['Działki: ULDK', 'GUGiK KIUT WMS']);
  });
});
