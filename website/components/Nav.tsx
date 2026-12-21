'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Logo } from './Logo';
import { NAME, REPO } from '@/lib/site';

export function Nav() {
  const path = usePathname();
  const inPlayground = path.startsWith('/playground');
  return (
    <header className="nav">
      <div className="nav-inner">
        <Link href="/" className="brand">
          <Logo />
          <span>{NAME}</span>
        </Link>
        <nav aria-label="Main">
          <Link href="/#how">How it works</Link>
          <Link href="/#benchmarks">Benchmarks</Link>
          <Link href="/#start">Get started</Link>
          <Link href="/playground/" aria-current={inPlayground ? 'page' : undefined} className={inPlayground ? 'active' : undefined}>
            Playground
          </Link>
          <a href={REPO} className="gh">GitHub</a>
        </nav>
      </div>
    </header>
  );
}
