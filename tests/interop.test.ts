// @vitest-environment jsdom
/**
 * SPEC §15: React Compiler must compile our output as well as it compiles the
 * original. Every component it compiles in the plain build must also compile
 * after the signal compiler has run, with no new errors or skips.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { load } from './helpers/differential.ts';

const dir = join(import.meta.dirname, 'fixtures');
const names = readdirSync(dir).filter((f) => f.endsWith('.tsx'));

function summarize(events: any[]) {
  const ok = new Set<string>();
  const bad: string[] = [];
  for (const e of events) {
    if (e.kind === 'CompileSuccess') ok.add(e.fnName);
    if (e.kind === 'CompileError' || e.kind === 'CompileSkip' || e.kind === 'PipelineError') {
      bad.push(`${e.kind} ${e.fnName ?? ''}: ${JSON.stringify(e.detail ?? e.reason ?? e.data)?.slice(0, 300)}`);
    }
  }
  return { ok, bad };
}

describe('React Compiler compiles signal-compiled output (§15)', () => {
  for (const file of names) {
    it(file, () => {
      const source = readFileSync(join(dir, file), 'utf8');
      const plain = summarize(load(source, 'rc', file).reactCompilerEvents);
      const ours = summarize(load(source, 'signals+rc', file).reactCompilerEvents);
      expect(ours.bad).toEqual(plain.bad);
      // Row components lifted out of .map callbacks (§10) are new; React
      // Compiler must compile them too.
      const isRow = (name: string) => /\$Row\d+$/.test(name);
      expect([...ours.ok].filter((n) => !isRow(n)).sort()).toEqual([...plain.ok].sort());
      const rows = (load(source, 'signals', file).report?.components ?? []).filter((c: any) => c.rowOf && !c.inlined).map((c: any) => c.name);
      for (const row of rows) expect(ours.ok.has(row), `${row} compiled by React Compiler`).toBe(true);
    });
  }
});
