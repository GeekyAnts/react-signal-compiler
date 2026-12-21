import { transformSync, type PluginItem } from '@babel/core';
import signalCompiler, { type Options } from '@react-signal-compiler/compiler';
import reactCompiler from 'babel-plugin-react-compiler';

export interface CompileOptions {
  signals?: boolean | Options;
  reactCompiler?: boolean;
  /** Keep JSX and ESM (for golden snapshots). */
  keepJsx?: boolean;
  filename?: string;
  onReactCompilerEvent?: (event: any) => void;
}

export function compile(source: string, opts: CompileOptions = {}) {
  const plugins: PluginItem[] = [];
  if (opts.signals) plugins.push([signalCompiler, opts.signals === true ? {} : opts.signals]);
  if (opts.reactCompiler) {
    plugins.push([
      reactCompiler,
      {
        target: '19',
        logger: opts.onReactCompilerEvent ? { logEvent: (_file: string, event: any) => opts.onReactCompilerEvent!(event) } : undefined,
      },
    ]);
  }
  if (!opts.keepJsx) {
    plugins.push(['@babel/plugin-transform-react-jsx', { runtime: 'automatic' }]);
    plugins.push('@babel/plugin-transform-modules-commonjs');
  } else {
    plugins.push('@babel/plugin-syntax-jsx');
  }
  const filename = opts.filename ?? 'fixture.tsx';
  const result = transformSync(source, {
    filename,
    babelrc: false,
    configFile: false,
    presets: /\.tsx?$/.test(filename) ? ['@babel/preset-typescript'] : [],
    plugins,
  });
  return { code: result!.code!, report: (result!.metadata as any).signals };
}
