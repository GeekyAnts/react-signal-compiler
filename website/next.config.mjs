import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));

/** @type {import('next').NextConfig} */
export default {
  // Static HTML for GitHub Pages. BASE_PATH=/react-signal-compiler in CI.
  output: 'export',
  trailingSlash: true,
  basePath: process.env.BASE_PATH || '',
  images: { unoptimized: true },
  // The workspace packages are TypeScript sources.
  transpilePackages: ['@react-signal-compiler/react', '@react-signal-compiler/core', '@react-signal-compiler/dom', '@react-signal-compiler/compiler'],
  turbopack: { root },
  outputFileTracingRoot: root,
};
