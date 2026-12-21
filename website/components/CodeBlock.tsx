import { CopyButton } from './CopyButton';
import { escapeHtml, highlight } from './highlight';

/** A code panel, highlighted on the server. */
export function CodeBlock({ code, title, plain = false, tall = false }: { code: string; title?: string; plain?: boolean; tall?: boolean }) {
  return (
    <div className={tall ? 'codeblock tall' : 'codeblock'}>
      <div className="codeblock-head">
        <span>{title}</span>
        <CopyButton text={code} />
      </div>
      <pre dangerouslySetInnerHTML={{ __html: plain ? escapeHtml(code) : highlight(code) }} />
    </div>
  );
}
