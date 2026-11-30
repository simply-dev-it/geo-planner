import type { Meta, StoryObj } from '@storybook/angular';
import { ParcelPanel } from './parcel-panel';

const meta: Meta<ParcelPanel> = {
  title: 'UI/Parcel panel',
  component: ParcelPanel,
  tags: ['autodocs'],
  args: {
    rows: [
      { id: 'a', label: '101/1' },
      { id: 'b', label: '102/1' },
    ],
    neighbours: [{ id: 'c', label: '103/1' }],
  },
};
export default meta;
type Story = StoryObj<ParcelPanel>;
export const Ready: Story = {};
export const Selected: Story = {
  args: {
    details: {
      id: 'a',
      title: 'Działka 101/1',
      role: 'Działka projektu',
      sections: [
        { title: 'Dane źródłowe', rows: [{ label: 'Stan danych', value: 'nieznany' }] },
        {
          title: 'Wyliczone z geometrii',
          rows: [{ label: 'Powierzchnia (orientacyjna)', value: '9290 m² · 0,93 ha' }],
        },
      ],
    },
  },
};
export const Incomplete: Story = {
  args: { notice: { text: 'Lista niepełna.', tone: 'warning' } },
};
export const Loading: Story = {
  args: {
    neighbours: [],
    notice: { text: 'Wczytywanie sąsiednich działek…', tone: 'info' },
  },
};
export const Failed: Story = {
  args: {
    neighbours: [],
    notice: {
      text: 'Nie udało się wczytać sąsiednich działek.',
      tone: 'warning',
      retry: true,
    },
  },
};
export const Empty: Story = { args: { rows: [], neighbours: [] } };
export const Collapsed: Story = { args: { open: false } };
