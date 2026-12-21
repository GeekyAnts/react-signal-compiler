// A small TSX highlighter, safe to run on the server or in the browser.
const TOKENS = new RegExp(
  [
    String.raw`(\/\/[^\n]*|\/\*[\s\S]*?\*\/)`, // 1 comment
    String.raw`('(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|\x60(?:[^\x60\\]|\\.)*\x60)`, // 2 string
    String.raw`(<\/?[A-Za-z$][\w$.]*|\/?>)`, // 3 tag
    String.raw`\b(import|from|export|default|function|const|let|var|return|if|else|new|true|false|null|undefined|type|as|for|of)\b`, // 4 keyword
    String.raw`\b(use[A-Z]\w*|memo)\b`, // 5 hook
    String.raw`\b(\d+(?:\.\d+)?)\b`, // 6 number
  ].join('|'),
  'g',
);

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function highlight(code: string): string {
  let out = '';
  let last = 0;
  for (const m of code.matchAll(TOKENS)) {
    out += escape(code.slice(last, m.index));
    const cls = m[1] ? 'c' : m[2] ? 's' : m[3] ? 't' : m[4] ? 'k' : m[5] ? 'h' : 'n';
    out += `<span class="tok-${cls}">${escape(m[0])}</span>`;
    last = m.index! + m[0].length;
  }
  return out + escape(code.slice(last));
}

export { escape as escapeHtml };
