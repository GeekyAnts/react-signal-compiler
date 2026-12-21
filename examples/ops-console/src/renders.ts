/** Counts component renders so the header can show them. */
export const renders = { count: 0 };
export function rendered(): void {
  renders.count++;
}
