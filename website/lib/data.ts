// What scripts/compile-examples.ts generated: sources, compiler output, reports, benchmark results.
import examplesJson from '@/generated/examples.json';
import benchJson from '@/generated/bench.json';

export interface Report {
  components: {
    name: string;
    skipped?: string;
    rowOf?: string;
    inlined?: boolean;
    signals: { name: string; source: string; status: string; reads: { kind: string; rule?: string; reason?: string; line: number }[] }[];
  }[];
}

export interface ExampleData {
  source: string;
  signals: string;
  signalsRc: string;
  rc: string;
  report: Report;
  reportText: string;
}

export const examples = examplesJson as unknown as Record<string, ExampleData>;

export interface BenchSuite {
  name: string;
  variants: Record<'react' | 'react-compiler' | 'signals+react-compiler', { jsMs: number; renders: number }>;
  jsSpeedup: number;
}

export const bench = benchJson as unknown as { date: string; rounds: number; suites: BenchSuite[] };
