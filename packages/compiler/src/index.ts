/**
 * @react-signal-compiler/compiler: Babel plugin (SPEC §7).
 *
 * Runs before babel-plugin-react-compiler and before the JSX transform. All
 * work happens in Program.enter so later plugins see the rewritten code.
 */
import type { NodePath, PluginAPI, PluginObject, PluginPass } from '@babel/core';
import type * as BabelTypes from '@babel/types';
import { analyzeComponent, emitComponent, type Analysis, type CompileContext, type ComponentReport } from './component.ts';
import { findComponents } from './components.ts';
import { hasComment, hasDirective, type ResolvedOptions, type RuntimeNames } from './utils.ts';

export type { ComponentReport, ReadReport, SignalReport } from './component.ts';

export interface Options {
  /** Globs (matched against the file path) to compile. Default: everything. */
  include?: string[];
  exclude?: string[];
  /** §8.7 / D2. 'stable' treats on* callbacks passed to components as handlers. */
  callbackIdentity?: 'stable' | 'strict';
  /**
   * Wrap host on* handlers in batchedHandler() so their signal updates commit
   * synchronously when the handler returns (SPEC §6.4). Off by default: React
   * Compiler cannot tell that batchedHandler never calls its argument during
   * render, so it stops optimizing any component whose handlers touch a ref.
   * Without it, a handler's updates still commit together, in a microtask,
   * before paint.
   */
  batchHandlers?: boolean;
  /** 'off' | 'summary' | 'verbose'. Summary/verbose print to stderr. Metadata is always attached. */
  report?: 'off' | 'summary' | 'verbose';
  /** Module the emitted code imports from. */
  runtimeModule?: string;
}

export type { ResolvedOptions } from './utils.ts';

export interface FileReport {
  filename: string;
  components: ComponentReport[];
}

declare module '@babel/core' {
  interface BabelFileMetadata {
    signals?: FileReport;
  }
}

/** Runtime names the emitted code may use, imported on demand. */
export class RuntimeImports implements RuntimeNames {
  private used = new Map<string, string>();
  private program: NodePath<BabelTypes.Program>;
  private t: typeof BabelTypes;
  constructor(program: NodePath<BabelTypes.Program>, t: typeof BabelTypes) {
    this.program = program;
    this.t = t;
  }

  get(name: string): BabelTypes.Identifier {
    let local = this.used.get(name);
    if (!local) {
      const scope = this.program.scope;
      local = scope.hasBinding(name) || scope.hasGlobal(name) || scope.hasReference(name)
        ? scope.generateUid(name)
        : name;
      this.used.set(name, local);
    }
    return this.t.identifier(local);
  }

  /** Local name for a runtime export that must start with a capital or `$` for JSX. */
  getComponent(name: string): BabelTypes.JSXIdentifier {
    return this.t.jsxIdentifier(this.get(name).name);
  }

  inject(source: string): void {
    if (this.used.size === 0) return;
    const t = this.t;
    const specifiers = Array.from(this.used, ([imported, local]) =>
      t.importSpecifier(t.identifier(local), t.identifier(imported)),
    );
    const [decl] = this.program.unshiftContainer('body', t.importDeclaration(specifiers, t.stringLiteral(source)));
    this.program.scope.registerDeclaration(decl!);
  }
}

function globToRegExp(glob: string): RegExp {
  let re = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i]!;
    if (c === '*') {
      if (glob[i + 1] === '*') {
        re += '.*';
        i++;
        if (glob[i + 1] === '/') i++;
      } else {
        re += '[^/]*';
      }
    } else if (c === '?') re += '[^/]';
    else re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp('(^|/)' + re + '$');
}

function resolveOptions(opts: Options): ResolvedOptions {
  return {
    include: opts.include?.length ? opts.include.map(globToRegExp) : null,
    exclude: (opts.exclude ?? []).map(globToRegExp),
    callbackIdentity: opts.callbackIdentity ?? 'stable',
    batchHandlers: opts.batchHandlers ?? false,
    report: opts.report ?? 'off',
    runtimeModule: opts.runtimeModule ?? '@react-signal-compiler/react',
  };
}

export function formatReport(report: FileReport): string {
  const lines: string[] = [];
  for (const c of report.components) {
    const parts = c.signals.map((s) => {
      if (s.status === 'fine-grained') {
        const what = s.source === 'prop' ? 'prop, accepts a signal' : s.folded ? 'folded into its binding' : 'bound';
        return `${s.name} → ${what} (${s.reads.length} site${s.reads.length === 1 ? '' : 's'})`;
      }
      if (s.status === 'unread') return `${s.name} → left as useState (never read)`;
      const first = s.reads.find((r) => r.kind === 'deopt') ?? s.reads[0];
      const why = s.status === 'forced' ? '@signals-track' : first ? `${first.rule ?? ''} at line ${first.line}: ${first.reason}` : '';
      return `${s.name} → render-tracked (${why})`;
    });
    const label = c.rowOf ? `${c.name} (${c.inlined ? 'row props of' : 'row of'} ${c.rowOf})` : c.name;
    lines.push(`${label}: ${c.skipped ? `skipped (${c.skipped})` : parts.join(', ') || 'no state'}`);
  }
  return lines.join('\n');
}

export default function signalCompiler(api: PluginAPI, rawOptions: Options = {}): PluginObject<PluginPass<Options>> {
  const t = api.types as unknown as typeof BabelTypes;
  const options = resolveOptions(rawOptions);

  return {
    name: 'react-signal-compiler',
    visitor: {
      Program: {
        enter(program, state) {
          // The plugin also runs in browsers (the site's editor), where there is no process.
          const env = typeof process !== 'undefined' ? process.env : undefined;
          if (env?.SIGNALS_DISABLE === '1') return;
          const filename = state.filename ?? 'unknown';
          const normalized = filename.replace(/\\/g, '/');
          if (options.include && !options.include.some((re) => re.test(normalized))) return;
          if (options.exclude.some((re) => re.test(normalized))) return;

          const report: FileReport = { filename, components: [] };
          state.file.metadata.signals = report;

          if (hasDirective(program.node, 'use no signals')) return;
          const firstStatement = program.node.body[0];
          if (hasComment(firstStatement, '@signals-skip') && firstStatement?.leadingComments?.[0]?.start === 0) return;

          const runtime = new RuntimeImports(program, t);
          const ctx: CompileContext = { t, program, options, runtime, known: new Map() };
          // Analyse every component first, so a parent knows which props a
          // child in this module accepts as signals.
          const analyses: Analysis[] = [];
          for (const component of findComponents(program, t)) {
            const analysis = analyzeComponent(ctx, component);
            if (analysis) analyses.push(analysis);
          }
          for (const a of analyses) {
            if (!a.found.markName || !a.comp) continue;
            const binding = program.scope.getBinding(a.found.markName);
            if (binding) ctx.known.set(binding, a.signalProps.length || a.sources.length ? new Set(a.signalProps) : null);
          }
          for (const a of analyses) report.components.push(...emitComponent(a));
          runtime.inject(options.runtimeModule);
          if (report.components.some((c) => c.changed)) program.scope.crawl();

          if (options.report !== 'off' && report.components.length > 0) {
            const text = `[react-signal-compiler] ${filename}\n${formatReport(report).replace(/^/gm, '  ')}\n`;
            if (typeof process !== 'undefined' && process.stderr) process.stderr.write(text);
            else console.info(text);
          }
        },
      },
    },
  };
}
