import Link from 'next/link';
import { Logo } from './Logo';
import { NAME, REPO } from '@/lib/site';

export function Footer() {
  return (
    <footer className="footer">
      <div className="footer-inner">
        <div className="footer-brand">
          <Link href="/" className="brand">
            <Logo />
            <span>{NAME}</span>
          </Link>
          <p>
            An independent research project by GeekyAnts. It is not affiliated with, sponsored by, or endorsed by Meta or
            the React team. React is a trademark of Meta Platforms, Inc.
          </p>
        </div>
        <div>
          <h4>Learn</h4>
          <Link href="/#how">How it works</Link>
          <Link href="/#benchmarks">Benchmarks</Link>
          <Link href="/#start">Get started</Link>
          <Link href="/playground/">Playground</Link>
        </div>
        <div>
          <h4>Project</h4>
          <a href={REPO}>GitHub</a>
          <a href={`${REPO}/blob/main/SPEC.md`}>Technical spec</a>
          <a href={`${REPO}/blob/main/RESEARCH.md`}>Prior art</a>
          <a href={`${REPO}#what-it-cannot-do`}>Limits and differences</a>
        </div>
      </div>
    </footer>
  );
}
