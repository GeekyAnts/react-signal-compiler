// Render counter, per demo. Each compiled variant of a demo gets its own copy
// of this module, so the two builds count separately.
const counts = new Map<string, number>();
const listeners = new Set<() => void>();

export function track(demo: string): void {
  counts.set(demo, (counts.get(demo) ?? 0) + 1);
  for (const l of listeners) l();
}

export function renders(demo: string): number {
  return counts.get(demo) ?? 0;
}

export function onRender(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
