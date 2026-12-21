'use client';
import { useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { EXAMPLES } from '@/lib/examples';

export function Sidebar() {
  const path = usePathname().replace(/\/$/, '');
  // On a phone the list is a row of chips: keep the current one in view.
  useEffect(() => {
    document.querySelector('.sidebar a.active')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [path]);
  const item = (href: string, title: string, glyph: string) => {
    const active = path === href.replace(/\/$/, '');
    return (
      <li key={href}>
        <Link href={href} aria-current={active ? 'page' : undefined} className={active ? 'active' : undefined}>
          <span className="glyph" aria-hidden="true">{glyph}</span>
          {title}
        </Link>
      </li>
    );
  };
  return (
    <aside className="sidebar" aria-label="Playground">
      <div className="sidebar-group">
        <ul>{item('/playground/', 'Overview', '◎')}</ul>
      </div>
      <div className="sidebar-group">
        <p className="sidebar-label">Examples</p>
        <ul>{EXAMPLES.map((e, i) => item(`/playground/${e.slug}/`, e.title, String(i + 1)))}</ul>
      </div>
      <div className="sidebar-group">
        <p className="sidebar-label">Your code</p>
        <ul>{item('/playground/editor/', 'Compile your own', '+')}</ul>
      </div>
    </aside>
  );
}
