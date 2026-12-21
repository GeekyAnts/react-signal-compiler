'use client';
import { useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { EXAMPLES } from '@/lib/examples';

export function Sidebar() {
  const path = usePathname().replace(/\/$/, '');
  // Keep the current item in view inside the sidebar (a column on desktop, a
  // row of chips on a phone). Not with scrollIntoView: that scrolls the page
  // as well, so the playground opened part-way down in short windows.
  useEffect(() => {
    const bar = document.querySelector<HTMLElement>('.sidebar');
    const active = bar?.querySelector<HTMLElement>('a.active');
    if (!bar || !active) return;
    const b = bar.getBoundingClientRect();
    const r = active.getBoundingClientRect();
    if (r.top < b.top || r.bottom > b.bottom) bar.scrollTop += r.top - b.top - (b.height - r.height) / 2;
    if (r.left < b.left || r.right > b.right) bar.scrollLeft += r.left - b.left - (b.width - r.width) / 2;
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
