/**
 * @rsc/vite: run the signal compiler (and optionally React Compiler) on a
 * Vite app's source files with Babel, then let Vite handle the rest.
 *
 *     plugins: [rsc({ signals: true, reactCompiler: true })]
 */
import { transformAsync, type PluginItem } from '@babel/core';
import type { Plugin } from 'vite';
import rscCompiler, { type Options as CompilerOptions } from '@rsc/compiler';

export interface RscViteOptions {
  /** Run the signal compiler. Default true. */
  signals?: boolean | CompilerOptions;
  /** Run babel-plugin-react-compiler after it. Default true. */
  reactCompiler?: boolean;
  /** Which files to compile. Default: .jsx/.tsx outside node_modules. */
  include?: RegExp;
  /** Called with the compiler's per-file report. */
  onReport?: (report: unknown) => void;
}

export default function rsc(options: RscViteOptions = {}): Plugin {
  const include = options.include ?? /\.[jt]sx$/;
  return {
    name: 'rsc',
    enforce: 'pre',
    async transform(code, id) {
      const file = id.split('?')[0]!;
      if (!include.test(file) || file.includes('/node_modules/') || file.includes('/packages/')) return null;
      const plugins: PluginItem[] = [];
      const signals = options.signals ?? true;
      if (signals) plugins.push([rscCompiler, signals === true ? {} : signals]);
      if (options.reactCompiler ?? true) {
        const { default: reactCompiler } = await import('babel-plugin-react-compiler');
        plugins.push([reactCompiler, { target: '19' }]);
      }
      plugins.push(['@babel/plugin-transform-react-jsx', { runtime: 'automatic' }]);
      const result = await transformAsync(code, {
        filename: file,
        babelrc: false,
        configFile: false,
        sourceMaps: true,
        presets: file.endsWith('.tsx') ? ['@babel/preset-typescript'] : [],
        plugins,
      });
      if (!result?.code) return null;
      if (options.onReport && (result.metadata as any)?.rsc) options.onReport((result.metadata as any).rsc);
      return { code: result.code, map: result.map as any };
    },
  };
}
