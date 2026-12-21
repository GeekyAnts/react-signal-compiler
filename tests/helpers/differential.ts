/**
 * Differential testing (SPEC §17): run the same component compiled four ways
 * through the same interaction script and require identical DOM after every
 * step. The uncompiled build is the reference.
 */
import * as React from 'react';
import * as jsxRuntime from 'react/jsx-runtime';
import * as jsxDevRuntime from 'react/jsx-dev-runtime';
import * as compilerRuntime from 'react/compiler-runtime';
import * as ReactDOM from 'react-dom';
import * as ReactDOMClient from 'react-dom/client';
import * as ReactDOMServer from 'react-dom/server';
import { act } from 'react';
import { within } from '@testing-library/dom';
import * as signalRuntime from '@react-signal-compiler/react';
import { compile } from './compile.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

export type Variant = 'react' | 'signals' | 'rc' | 'signals+rc' | 'signals+batch';
export const VARIANTS: Variant[] = ['react', 'signals', 'rc', 'signals+rc', 'signals+batch'];

export interface StepContext {
  ui: ReturnType<typeof within>;
  container: HTMLElement;
  module: Record<string, any>;
}

export type Step = (ctx: StepContext) => void | Promise<void>;

export interface Loaded {
  module: Record<string, any>;
  renders: Map<string, number>;
  code: string;
  report: any;
  reactCompilerEvents: any[];
}

export function load(source: string, variant: Variant, filename = 'fixture.tsx'): Loaded {
  const reactCompilerEvents: any[] = [];
  const { code, report } = compile(source, {
    signals: variant === 'signals+batch' ? { batchHandlers: true } : variant === 'signals' || variant === 'signals+rc',
    reactCompiler: variant === 'rc' || variant === 'signals+rc',
    filename,
    onReactCompilerEvent: (e) => reactCompilerEvents.push(e),
  });
  const renders = new Map<string, number>();
  const testUtils = {
    track(name: string) {
      renders.set(name, (renders.get(name) ?? 0) + 1);
    },
  };
  const modules: Record<string, unknown> = {
    external: externalModule(testUtils),
    react: React,
    'react/jsx-runtime': jsxRuntime,
    'react/jsx-dev-runtime': jsxDevRuntime,
    'react/compiler-runtime': compilerRuntime,
    'react-dom': ReactDOM,
    'react-dom/client': ReactDOMClient,
    '@react-signal-compiler/react': signalRuntime,
    'test-utils': testUtils,
  };
  const module = { exports: {} as Record<string, any> };
  const require = (id: string) => {
    if (!(id in modules)) throw new Error(`fixture imported unknown module ${id}`);
    return modules[id];
  };
  new Function('require', 'module', 'exports', code)(require, module, module.exports);
  return { module: module.exports, renders, code, report, reactCompilerEvents };
}

/** An uncompiled third-party module: its components never accept signals. */
function externalModule(testUtils: { track(name: string): void }) {
  function Plain({ value }: { value: number }) {
    testUtils.track('Plain');
    return React.createElement('output', null, 'plain ', value);
  }
  return { Plain };
}

export interface Mounted extends Loaded {
  variant: Variant;
  container: HTMLElement;
  root: ReactDOMClient.Root;
  html(): string;
}

export async function mount(
  source: string,
  variant: Variant,
  opts: { strict?: boolean; exportName?: string; hydrate?: boolean } = {},
): Promise<Mounted> {
  const loaded = load(source, variant);
  const App = loaded.module[opts.exportName ?? 'App'];
  if (!App) throw new Error('fixture must export App');
  const container = document.createElement('div');
  document.body.appendChild(container);
  const element = opts.strict ? React.createElement(React.StrictMode, null, React.createElement(App)) : React.createElement(App);
  let root!: ReactDOMClient.Root;
  if (opts.hydrate) {
    // Server-render with a separate instance of the module, then hydrate.
    container.innerHTML = ReactDOMServer.renderToString(React.createElement(load(source, variant).module.App));
    await act(async () => {
      root = ReactDOMClient.hydrateRoot(container, element, {
        onRecoverableError: (e) => {
          throw e;
        },
      });
    });
  } else {
    root = ReactDOMClient.createRoot(container);
    await act(async () => {
      root.render(element);
    });
  }
  return { ...loaded, variant, container, root, html: () => container.innerHTML };
}

export async function unmount(m: Mounted): Promise<void> {
  await act(async () => m.root.unmount());
  m.container.remove();
}

export interface DifferentialResult {
  mounted: Record<Variant, Mounted>;
  /** HTML after the initial render and after each step, per variant. */
  snapshots: Record<Variant, string[]>;
  /** Render counts after the initial render and after each step, per variant. */
  renderLog: Record<Variant, Record<string, number>[]>;
}

/**
 * Mount every variant, run each step on each, and throw on the first DOM
 * difference from the uncompiled reference.
 */
export async function runDifferential(
  source: string,
  steps: Step[],
  opts: { strict?: boolean; variants?: Variant[]; keepMounted?: boolean; hydrate?: boolean } = {},
): Promise<DifferentialResult> {
  const variants = opts.variants ?? VARIANTS;
  const mounted = {} as Record<Variant, Mounted>;
  const snapshots = {} as Record<Variant, string[]>;
  const renderLog = {} as Record<Variant, Record<string, number>[]>;
  for (const v of variants) {
    mounted[v] = await mount(source, v, { strict: opts.strict, hydrate: opts.hydrate });
    snapshots[v] = [mounted[v].html()];
    renderLog[v] = [Object.fromEntries(mounted[v].renders)];
  }
  const compare = (stepIndex: number) => {
    const ref = snapshots.react![stepIndex];
    for (const v of variants) {
      if (snapshots[v][stepIndex] !== ref) {
        const where = stepIndex === 0 ? 'initial render' : `step ${stepIndex}`;
        throw new Error(
          `DOM mismatch for variant "${v}" after ${where}\n  react: ${ref}\n  ${v}: ${snapshots[v][stepIndex]}\n\ncompiled code:\n${mounted[v].code}`,
        );
      }
    }
  };
  compare(0);
  for (let i = 0; i < steps.length; i++) {
    for (const v of variants) {
      const m = mounted[v];
      await act(async () => {
        await steps[i]!({ ui: within(m.container), container: m.container, module: m.module });
      });
      snapshots[v].push(m.html());
      renderLog[v].push(Object.fromEntries(m.renders));
    }
    compare(i + 1);
  }
  if (!opts.keepMounted) for (const v of variants) await unmount(mounted[v]);
  return { mounted, snapshots, renderLog };
}

export function renderToStringAll(source: string): Record<Variant, string> {
  const out = {} as Record<Variant, string>;
  for (const v of VARIANTS) {
    const { module } = load(source, v);
    out[v] = ReactDOMServer.renderToString(React.createElement(module.App));
  }
  return out;
}
