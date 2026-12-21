// Driving examples that have no driver of their own, through their DOM.

/** Move the range input back and forth, as dragging it would. */
export function sweep(el: HTMLElement, i: number): void {
  const input = el.querySelector('input[type=range]') as HTMLInputElement | null;
  if (!input) return;
  const t = (i % 60) / 59;
  input.value = String(Math.round(10 + 25 * (t < 0.5 ? t * 2 : 2 - t * 2)));
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

/** Alternate the first two action buttons. */
export function play(el: HTMLElement, i: number): void {
  const buttons = el.querySelectorAll('.actions button');
  (buttons[i % 2] as HTMLButtonElement | undefined)?.click();
}
