import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

const pkg = (name: string) => fileURLToPath(new URL(`./packages/${name}/src/index.ts`, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@react-signal-compiler/core': pkg('core'),
      '@react-signal-compiler/dom': pkg('dom'),
      '@react-signal-compiler/react': pkg('react'),
      '@react-signal-compiler/compiler': pkg('compiler'),
    },
  },
  test: {
    include: ['packages/*/test/**/*.test.{ts,tsx}', 'tests/**/*.test.{ts,tsx}'],
    environment: 'node',
  },
});
