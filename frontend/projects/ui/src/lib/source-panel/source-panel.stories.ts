import type { Meta, StoryObj } from '@storybook/angular';
import { SourcePanel, type NoticeSection } from './source-panel';

const sections: NoticeSection[] = [
  {
    id: 'warnings',
    title: 'Ostrzeżenia warstw',
    counted: true,
    open: true,
    items: [
      {
        text: 'Położenie sieci poglądowe; nie potwierdza kompletności ani dokładności.',
        detail: 'Kanalizacja, Wodociąg, Sieć elektroenergetyczna',
      },
      {
        text: 'Podgląd planu nie rozstrzyga o prawie zabudowy.',
        detail: 'OUZ, Strefy planu ogólnego',
      },
    ],
  },
  {
    id: 'limitations',
    title: 'Ograniczenia projektu',
    counted: true,
    items: [{ text: 'Podgląd poglądowy — nie potwierdza granic ani stanu prawnego.' }],
  },
  {
    id: 'sources',
    title: 'Źródła',
    items: [
      { text: 'Działki: ARCHIVED_GUGIK_ULDK', detail: 'stan danych nieznany' },
      { text: 'GUGiK ORTO WMS; one-off capture 2026-11-29; indicative only.' },
    ],
  },
];

const meta: Meta<SourcePanel> = {
  title: 'UI/Source panel',
  component: SourcePanel,
  tags: ['autodocs'],
  args: { sections },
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
