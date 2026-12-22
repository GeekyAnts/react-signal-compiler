/**
 * @react-signal-compiler/vite: run the signal compiler (and optionally React Compiler) on a
 * Vite app's source files with Babel, then let Vite handle the rest.
 *
 *     plugins: [signals({ reactCompiler: true })]
 */
import { transformAsync, type PluginItem } from '@babel/core';
import presetTypescript from '@babel/preset-typescript';
import transformReactJsx from '@babel/plugin-transform-react-jsx';
import reactCompiler from 'babel-plugin-react-compiler';
import type { Plugin } from 'vite';
import signalCompiler, { type Options as CompilerOptions } from '@react-signal-compiler/compiler';

export interface SignalsViteOptions {
  /** Run the signal compiler. Default true. */
  signals?: boolean | CompilerOptions;
  /** Run babel-plugin-react-compiler after it. Default true. */
  reactCompiler?: boolean;
  /** Which files to compile. Default: .jsx/.tsx outside node_modules. */
  include?: RegExp;
  /** Called with the compiler's per-file report. */
  onReport?: (report: unknown) => void;
}

export default function signals(options: SignalsViteOptions = {}): Plugin {
  const include = options.include ?? /\.[jt]sx$/;
  return {
    name: 'react-signal-compiler',
    enforce: 'pre',
    async transform(code, id) {
      const file = id.split('?')[0]!;
      if (!include.test(file) || file.includes('/node_modules/')) return null;
      const plugins: PluginItem[] = [];
      const signals = options.signals ?? true;
      if (signals) plugins.push([signalCompiler, signals === true ? {} : signals]);
      if (options.reactCompiler ?? true) plugins.push([reactCompiler, { target: '19' }]);
      // The plugins themselves, not their names: Babel would look names up from the app's folder.
      plugins.push([transformReactJsx, { runtime: 'automatic' }]);
      const result = await transformAsync(code, {
        filename: file,
        babelrc: false,
        configFile: false,
        sourceMaps: true,
        presets: file.endsWith('.tsx') ? [presetTypescript] : [],
        plugins,
      });
      if (!result?.code) return null;
      if (options.onReport && (result.metadata as any)?.signals) options.onReport((result.metadata as any).signals);
      return { code: result.code, map: result.map as any };
    },
  };
}
