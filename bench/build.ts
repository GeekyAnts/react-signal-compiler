/** Build the benchmark once per variant into bench/dist/<variant>. */
import { build } from 'vite';
import { fileURLToPath } from 'node:url';
import signals from '@react-signal-compiler/vite';

export const VARIANTS = {
  react: { signals: false, reactCompiler: false },
  'react-compiler': { signals: false, reactCompiler: true },
  'signals+react-compiler': { signals: true, reactCompiler: true },
} as const;

const root = fileURLToPath(new URL('.', import.meta.url));
const pkg = (name: string) => fileURLToPath(new URL(`../packages/${name}/src/index.ts`, import.meta.url));

export async function buildAll(): Promise<void> {
  for (const [variant, opts] of Object.entries(VARIANTS)) {
    await build({
      root,
      configFile: false,
      logLevel: 'warn',
      mode: 'production',
      base: './',
      define: { __VARIANT__: JSON.stringify(variant) },
      resolve: {
        alias: { '@react-signal-compiler/core': pkg('core'), '@react-signal-compiler/dom': pkg('dom'), '@react-signal-compiler/react': pkg('react') },
      },
      plugins: [signals(opts)],
      build: { outDir: `dist/${variant}`, emptyOutDir: true, minify: process.env.BENCH_MINIFY !== '0', reportCompressedSize: false },
    });
    console.log(`built ${variant}`);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await buildAll();
