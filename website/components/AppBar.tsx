import Link from 'next/link';
import type { ReactNode } from 'react';

/** The playground's top bar: where you are, and page actions. */
export function AppBar({ crumb, children }: { crumb?: string; children?: ReactNode }) {
  return (
    <div className="app-bar">
      <nav className="crumbs" aria-label="Breadcrumb">
        {crumb ? <Link href="/playground/">Playground</Link> : <b>Playground</b>}
        {crumb && (
          <>
            <span className="sep">/</span>
            <b>{crumb}</b>
          </>
        )}
      </nav>
      <span className="spacer" />
      {children}
    </div>
  );
}
