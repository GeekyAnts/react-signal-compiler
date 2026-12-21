// Render counter. Each compiled variant of an example gets its own copy of
// this module, so the two panes count separately.
const counts = new Map<string, number>();
let total = 0;

export function rendered(name: string): void {
  counts.set(name, (counts.get(name) ?? 0) + 1);
  total++;
}

export function snapshot(): { total: number; byName: Record<string, number> } {
  return { total, byName: Object.fromEntries(counts) };
}

export function resetCounts(): void {
  counts.clear();
  total = 0;
}
