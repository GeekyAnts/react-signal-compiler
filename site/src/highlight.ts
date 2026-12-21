/** A small JS/JSX highlighter. Escapes everything it emits. */
const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const TOKENS = new RegExp(
  [
    '(\\/\\/[^\\n]*|\\/\\*[\\s\\S]*?\\*\\/)', // 1 comment
    '("(?:\\\\.|[^"\\\\\\n])*"|\'(?:\\\\.|[^\'\\\\\\n])*\'|`(?:\\\\.|[^`\\\\])*`)', // 2 string
    '\\b(useSignalState|useBind|useBindText|useComputed|textChild|batchedHandler|markSignalAware|\\$Text|_\\$Text|peek|get)\\b', // 3 runtime
    '\\b(import|from|export|function|const|let|var|return|if|else|new|typeof|true|false|null|undefined|for|of|while|type)\\b', // 4 keyword
    '\\b(\\d+(?:\\.\\d+)?)\\b', // 5 number
    '(<\\/?[A-Za-z$_][\\w.$]*|\\/?>)', // 6 tag
  ].join('|'),
  'g',
);

export function highlight(code: string): string {
  let out = '';
  let last = 0;
  for (const m of code.matchAll(TOKENS)) {
    out += escape(code.slice(last, m.index));
    const cls = m[1] ? 'c' : m[2] ? 's' : m[3] ? 'r' : m[4] ? 'k' : m[5] ? 'n' : 't';
    out += `<span class="tok-${cls}">${escape(m[0])}</span>`;
    last = m.index! + m[0].length;
  }
  return out + escape(code.slice(last));
}
