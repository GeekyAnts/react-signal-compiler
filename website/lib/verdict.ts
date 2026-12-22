// How a baseline's JavaScript time compares with ours: "4.9× less", "1.5× more" or "same".

export type Kind = 'win' | 'loss' | 'same';

export interface Verdict {
  kind: Kind;
  /** "4.9×", "22×", or "" when the two are the same. */
  x: string;
  /** "less", "more" or "same". */
  word: string;
}

/** Within 10% either way counts as the same. */
const SAME = 1.1;

export const fmtX = (r: number) => `${r >= 10 ? Math.round(r) : r.toFixed(1)}×`;

export function verdict(base: number, ours: number): Verdict {
  const r = base / ours;
  if (r >= SAME) return { kind: 'win', x: fmtX(r), word: 'less' };
  if (r <= 1 / SAME) return { kind: 'loss', x: fmtX(1 / r), word: 'more' };
  return { kind: 'same', x: '', word: 'same' };
}

/** Milliseconds for a bar label: "0.13 ms", "7.39 ms", "12 µs". */
export function fmtTime(ms: number): string {
  if (ms < 0.1) return `${ms * 1000 < 10 ? (ms * 1000).toFixed(1) : Math.round(ms * 1000)} µs`;
  return `${ms.toFixed(2)} ms`;
}
