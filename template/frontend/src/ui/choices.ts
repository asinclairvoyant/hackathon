export type Choice = { id: string; label: string; disabled?: boolean };

export function enabledIndex<T extends { disabled?: boolean }>(
  items: T[], current: number, direction: 1 | -1,
): number {
  if (!items.length || items.every((item) => item.disabled)) return -1;
  for (let step = 1; step <= items.length; step += 1) {
    const index = (current + direction * step + items.length * 2) % items.length;
    if (!items[index].disabled) return index;
  }
  return -1;
}

export function edgeEnabledIndex<T extends { disabled?: boolean }>(items: T[], edge: 'first' | 'last'): number {
  if (edge === 'first') return items.findIndex((item) => !item.disabled);
  for (let index = items.length - 1; index >= 0; index -= 1) {
    if (!items[index].disabled) return index;
  }
  return -1;
}
