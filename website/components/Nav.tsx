'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Logo } from './Logo';
import { NAME, REPO } from '@/lib/site';

export function Nav() {
  const inPlayground = usePathname().startsWith('/playground');
  return (
    <header className={inPlayground ? 'nav full' : 'nav'}>
      <div className="nav-inner">
        <Link href="/" className="brand">
          <Logo size={22} />
          <span>{NAME}</span>
        </Link>
        <nav className="nav-links" aria-label="Main">
          <Link href="/#how">How it works</Link>
          <Link href="/#lists">Lists</Link>
          <Link href="/#benchmarks">Benchmarks</Link>
          <Link href="/#limits">Limits</Link>
          <Link href="/#roadmap">Roadmap</Link>
          <Link href="/playground/" className={inPlayground ? 'active' : undefined} aria-current={inPlayground ? 'page' : undefined}>
            Playground
          </Link>
        </nav>
        <div className="nav-end">
          <a className="btn sm" href={REPO}>GitHub</a>
          <Link className="btn sm primary" href="/#start">Get started</Link>
        </div>
      </div>
    </header>
  );
}
