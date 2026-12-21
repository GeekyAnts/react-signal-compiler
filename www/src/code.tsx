// Code blocks with a small TSX highlighter.
import { useState } from 'react';

const TOKENS = new RegExp(
  [
    String.raw`(\/\/[^\n]*|\/\*[\s\S]*?\*\/)`, // 1 comment
    String.raw`('(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|\x60(?:[^\x60\\]|\\.)*\x60)`, // 2 string
    String.raw`(<\/?[A-Za-z$][\w$.]*|\/?>)`, // 3 tag
    String.raw`\b(import|from|export|default|function|const|let|return|if|else|new|true|false|null|undefined|type|as)\b`, // 4 keyword
    String.raw`\b(use[A-Z]\w*|memo)\b`, // 5 hook
    String.raw`\b(\d+(?:\.\d+)?)\b`, // 6 number
  ].join('|'),
  'g',
);

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function highlight(code: string): string {
  let out = '';
  let last = 0;
  for (const m of code.matchAll(TOKENS)) {
    out += esc(code.slice(last, m.index));
    const cls = m[1] ? 'c' : m[2] ? 's' : m[3] ? 't' : m[4] ? 'k' : m[5] ? 'h' : 'n';
    out += `<span class="tok-${cls}">${esc(m[0])}</span>`;
    last = m.index! + m[0].length;
  }
  return out + esc(code.slice(last));
}

export function CodeBlock({ code, title, plain = false, tall = false }: { code: string; title?: string; plain?: boolean; tall?: boolean }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className={tall ? 'codeblock tall' : 'codeblock'}>
      <div className="codeblock-head">
        <span>{title}</span>
        <button
          type="button"
          onClick={() =>
            navigator.clipboard?.writeText(code).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1200);
            }, () => {})
          }
        >
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      {plain ? <pre>{code}</pre> : <pre dangerouslySetInnerHTML={{ __html: highlight(code) }} />}
    </div>
  );
}
