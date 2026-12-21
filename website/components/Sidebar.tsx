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
  const item = (href: string, title: string, summary: string) => {
    const active = path === href.replace(/\/$/, '');
    return (
      <li key={href}>
        <Link href={href} aria-current={active ? 'page' : undefined} className={active ? 'active' : undefined}>
          <b>{title}</b>
          <span>{summary}</span>
        </Link>
      </li>
    );
  };
  return (
    <aside className="sidebar" aria-label="Examples">
      <nav>
        <p className="sidebar-label">Start here</p>
        <ul>{item('/playground/', 'Overview', 'What the playground shows')}</ul>
        <p className="sidebar-label">Examples</p>
        <ul>{EXAMPLES.map((e) => item(`/playground/${e.slug}/`, e.title, e.summary))}</ul>
        <p className="sidebar-label">Your code</p>
        <ul>{item('/playground/editor/', 'Compile your own', 'Paste a component, run both builds')}</ul>
      </nav>
    </aside>
  );
}
