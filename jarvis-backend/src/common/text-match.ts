const STOP_WORDS = new Set(['the', 'a', 'an', 'my', 'to', 'of', 'for', 'and', 'on', 'in', 'with', 'task', 'some']);

export const words = (s: string) =>
  s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter((w) => w && !STOP_WORDS.has(w));

/** Items whose title is what the user described; an exact title wins over partial ones. */
export function matchTitles<T extends { title: string }>(items: T[], description: string): T[] {
  const wanted = words(description);
  if (!wanted.length) return [];
  const exact = items.filter((i) => words(i.title).join(' ') === wanted.join(' '));
  return exact.length ? exact : items.filter((i) => wanted.every((w) => words(i.title).includes(w)));
}
