/** Render counter: components call rendered() in their body. */
declare global {
  interface Window {
    __renders: number;
  }
}
window.__renders = 0;
export function rendered(): void {
  window.__renders++;
}

/** Deterministic PRNG so every variant sees the same update sequence. */
export function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
