// Print the compiled output of a fixture: node --experimental-strip-types tests/helpers/show.ts mixed [rc]
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { compile } from './compile.ts';
const [name, rc] = process.argv.slice(2);
const src = readFileSync(join(import.meta.dirname, '..', 'fixtures', `${name}.tsx`), 'utf8');
const out = compile(src, { signals: true, reactCompiler: rc === 'rc', keepJsx: true });
console.log(out.code);
