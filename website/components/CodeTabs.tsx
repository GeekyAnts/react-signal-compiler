'use client';
import { useState } from 'react';
import { CopyButton } from './CopyButton';

export interface CodeTab {
  key: string;
  label: string;
  file: string;
  text: string;
  html: string;
}

/** Code views highlighted on the server, switched in the browser. */
export function CodeTabs({ tabs }: { tabs: CodeTab[] }) {
  const [active, setActive] = useState(tabs[0]!.key);
  const tab = tabs.find((t) => t.key === active)!;
  return (
    <div className="codetabs">
      <div className="tabs" role="tablist">
        {tabs.map((t) => (
          <button key={t.key} type="button" role="tab" aria-selected={t.key === active} onClick={() => setActive(t.key)}>
            {t.label}
          </button>
        ))}
      </div>
      <div className="codeblock tall">
        <div className="codeblock-head">
          <span>{tab.file}</span>
          <CopyButton text={tab.text} />
        </div>
        <pre dangerouslySetInnerHTML={{ __html: tab.html }} />
      </div>
    </div>
  );
}
