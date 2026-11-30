import type { Meta, StoryObj } from '@storybook/angular';
import { LayerPanel, type LayerRow } from './layer-panel';

const rows: LayerRow[] = [
  {
    id: 'parcels',
    legend: { kind: 'outline', color: '#a65b00' },
    info: ['Źródło: przykładowy zbiór · stan danych nieznany.'],
    label: 'Działki projektu',
    visible: true,
    status: 'ready',
  },
  {
    id: 'egib',
    legend: { kind: 'outline', color: '#c00000', accent: '#000080' },
    info: ['Źródło: przykładowy zbiór · stan danych nieznany.'],
    label: 'Budynki i numery EGiB',
    visible: true,
    status: 'ready',
  },
  {
    id: 'ouz',
    legend: { kind: 'dashed', color: '#5269a5' },
    info: ['Źródło: przykładowy zbiór · stan danych nieznany.'],
    label: 'OUZ',
    visible: false,
    status: 'stale',
    statusDetail: 'Dane pozyskano dla wcześniejszego obszaru.',
  },
  {
    id: 'planning-zones',
    legend: { kind: 'fill', color: '#5f8f68', accent: '#d4a72c' },
    info: ['Źródło: przykładowy zbiór · stan danych nieznany.'],
    label: 'Strefy planu ogólnego',
    visible: true,
    status: 'failed',
    statusDetail: 'Źródło zwróciło nieprawidłową odpowiedź.',
  },
  {
    id: 'addresses',
    legend: { kind: 'label', color: '#1f2f6b' },
    info: ['Źródło: przykładowy zbiór · stan danych nieznany.'],
    label: 'Nazwy ulic i adresy GUGiK',
    visible: false,
    status: 'pending',
  },
  {
    id: 'ortho',
    legend: { kind: 'image', color: '#7d9a5b' },
    info: ['Źródło: przykładowy zbiór · stan danych nieznany.'],
    label: 'Ortofotomapa',
    visible: true,
    status: 'no_coverage',
    statusDetail: 'Źródło nie ma danych dla obszaru projektu.',
  },
];

const meta: Meta<LayerPanel> = {
  title: 'UI/Layer panel',
  component: LayerPanel,
  tags: ['autodocs'],
  args: { rows },
  decorators: [
    (story) => ({
      ...story(),
      template: `<div style="width: 320px">${story().template ?? ''}</div>`,
    }),
  ],
};
export default meta;
type Story = StoryObj<LayerPanel>;
export const AllStates: Story = {};
export const Loading: Story = { args: { loading: true } };
export const ListFailed: Story = { args: { error: 'Nie udało się wczytać warstw projektu.' } };
export const Saving: Story = {
  args: { rows: rows.map((row, i) => (i === 1 ? { ...row, busy: true } : row)) },
};
export const ToggleFailed: Story = {
  args: {
    rows: rows.map((row, i) =>
      i === 1 ? { ...row, error: 'Nie zapisano zmiany widoczności.' } : row,
    ),
  },
};
export const ImageFailed: Story = {
  args: { rows: rows.map((row, i) => (i === 1 ? { ...row, status: 'render_failed' } : row)) },
};
