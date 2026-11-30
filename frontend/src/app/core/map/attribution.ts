/** Compact provider names for the map corner; unknown texts are kept verbatim. */
export function shortAttribution(texts: readonly string[]): string {
  const names = texts.map((text) => {
    if (/synthetic/i.test(text)) return 'dane testowe';
    if (/general plan|APP\b/i.test(text)) return 'plan ogólny gminy';
    if (/GUGiK/i.test(text)) return 'GUGiK';
    return text;
  });
  return [...new Set(names)].join(' · ');
}
