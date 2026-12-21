// @vitest-environment jsdom
/**
 * An error thrown by a bound expression after mount must reach the nearest
 * error boundary, as it does when React re-renders the component and the
 * expression throws during render.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { act } from 'react';
import { fireEvent } from '@testing-library/dom';
import { mount, unmount, VARIANTS } from './helpers/differential.ts';

const source = readFileSync(join(import.meta.dirname, 'fixtures', 'boundary.tsx'), 'utf8');

it('binding errors reach error boundaries in every build', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  const html: Record<string, string[]> = {};
  for (const variant of VARIANTS) {
    const m = await mount(source, variant);
    html[variant] = [m.html()];
    for (let i = 0; i < 4; i++) {
      await act(async () => {
        const button = m.container.querySelector('[data-testid="inc"]');
        if (button) fireEvent.click(button);
      });
      html[variant].push(m.html());
    }
    if (variant.startsWith('signals')) {
      const report = m.report.components.find((c: any) => c.name === 'Counter');
      expect(report.signals.find((s: any) => s.name === 'n').status).toBe('fine-grained');
    }
    await unmount(m);
  }
  expect(html.react!.at(-1)).toContain('caught: three is not allowed');
  for (const v of VARIANTS) expect(html[v], v).toEqual(html.react);
  vi.restoreAllMocks();
});
