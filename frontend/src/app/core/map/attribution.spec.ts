import { shortAttribution } from './attribution';

describe('shortAttribution', () => {
  it('collapses provider attributions to short unique names', () => {
    expect(
      shortAttribution([
        'GUGiK BDOT10k/BDOO WMTS; one-off capture 2026-11-29; indicative only.',
        'GUGiK ORTO WMS; one-off capture 2026-11-29; indicative only.',
        'Published general plan GML (APP); rendered for preview only.',
        'Synthetic fixture only; no external map source.',
      ]),
    ).toBe('GUGiK · plan ogólny gminy · dane testowe');
    expect(shortAttribution(['Other provider'])).toBe('Other provider');
  });
});
