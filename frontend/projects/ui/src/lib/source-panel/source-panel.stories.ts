import type { Meta, StoryObj } from '@storybook/angular';
import { SourcePanel } from './source-panel';

const meta: Meta<SourcePanel> = {
  title: 'UI/Source panel',
  component: SourcePanel,
  tags: ['autodocs'],
  args: {
    items: [
      { label: 'Dostawca', value: 'ARCHIVED_GUGIK_ULDK' },
      {
        label: 'Data źródła',
        value: 'nieznana',
        help: 'Data stanu danych podana przez dostawcę. Nie jest datą pobrania.',
      },
      { label: 'CRS', value: 'EPSG:2180', help: 'Układ współrzędnych PUWG 1992.' },
    ],
    notes: [
      'Archiwalny podzbiór 13 działek; nie jest pełnym pokryciem ewidencyjnym.',
      'Podgląd poglądowy. Nie potwierdza granic ani stanu prawnego.',
    ],
  },
  decorators: [
    (story) => ({
      ...story(),
      template: `<div style="width: 320px">${story().template ?? ''}</div>`,
    }),
  ],
};
export default meta;
type Story = StoryObj<SourcePanel>;
export const Collapsed: Story = {};
export const Expanded: Story = { args: { expanded: true } };
