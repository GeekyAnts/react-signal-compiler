// @vitest-environment jsdom
/**
 * Controlled inputs: React restores an input to its last rendered value at
 * the end of the event that changed it. A value that reaches React through a
 * signal must be rendered before that, or the caret jumps to the end.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { act } from 'react';
import { fireEvent } from '@testing-library/dom';
import { mount, unmount, VARIANTS } from './helpers/differential.ts';

const source = readFileSync(join(import.meta.dirname, 'fixtures', 'form.tsx'), 'utf8');

/** What typing does: the browser sets the value (bypassing React's value tracker) and fires input. */
function type(input: HTMLInputElement, value: string, caret: number) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  setter.call(input, value);
  input.setSelectionRange(caret, caret);
  fireEvent.input(input);
}

for (const variant of VARIANTS) {
  it(`typing in the middle keeps the caret (${variant})`, async () => {
    const m = await mount(source, variant);
    const input = m.container.querySelector('[data-testid="name"]') as HTMLInputElement;
    await act(async () => type(input, 'abc', 3));
    expect(input.value).toBe('abc');
    expect(m.container.querySelector('small')!.textContent).toBe('3 chars');
    // Type X after "ab".
    await act(async () => type(input, 'abXc', 3));
    expect(input.value).toBe('abXc');
    expect(input.selectionStart).toBe(3);
    await unmount(m);
  });
}
