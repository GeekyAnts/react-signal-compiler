// Render counter. The build gives every example, in each of its two builds,
// its own copy of this module, so each pane counts only its own renders.
const counts = new Map<string, number>();
let total = 0;
const listeners = new Set<() => void>();

export function rendered(name: string): void {
  counts.set(name, (counts.get(name) ?? 0) + 1);
  total++;
  for (const l of listeners) l();
}

export const track = rendered;

export function snapshot(): { total: number; byName: Record<string, number> } {
  return { total, byName: Object.fromEntries(counts) };
}

export function resetCounts(): void {
  counts.clear();
  total = 0;
}

export function onRender(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
