// After tsc: declaration files keep the source's relative ".ts" import paths
// (rewriteRelativeImportExtensions only rewrites JavaScript). Point them at
// the emitted ".js" files so TypeScript users need no special settings.
//   node scripts/fix-dts.mjs <dist folder>
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2];
for (const file of readdirSync(dir)) {
  if (!file.endsWith('.d.ts')) continue;
  const path = join(dir, file);
  const text = readFileSync(path, 'utf8');
  const fixed = text.replace(/(from\s+|import\s*\(\s*)(['"])(\.{1,2}\/[^'"]+)\.ts\2/g, '$1$2$3.js$2');
  if (fixed !== text) writeFileSync(path, fixed);
}
