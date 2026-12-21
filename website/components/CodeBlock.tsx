import { CopyButton } from './CopyButton';
import { escapeHtml, highlight } from './highlight';

/** A code panel, highlighted on the server. */
export function CodeBlock({ code, title, plain = false, tall = false }: { code: string; title?: string; plain?: boolean; tall?: boolean }) {
  return (
    <div className={tall ? 'panel tall' : 'panel'}>
      <div className="panel-head">
        <span>{title}</span>
        <CopyButton text={code} />
      </div>
      <pre dangerouslySetInnerHTML={{ __html: plain ? escapeHtml(code) : highlight(code) }} />
    </div>
  );
}
