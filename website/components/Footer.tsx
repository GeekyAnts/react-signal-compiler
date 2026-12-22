import Link from 'next/link';
import { Logo } from './Logo';
import { AUTHOR, AUTHOR_URL, NAME, ORG, ORG_URL, REACT_SCAN, REPO } from '@/lib/site';

export function Footer() {
  return (
    <footer className="footer">
      <div className="footer-inner">
        <div>
          <Link href="/" className="brand">
            <Logo size={20} />
            <span>{NAME}</span>
          </Link>
          <p>
            An independent research project by <a href={AUTHOR_URL}>{AUTHOR}</a> at <a href={ORG_URL}>{ORG}</a>. Not
            affiliated with, sponsored by, or endorsed by Meta or the React team. React is a trademark of Meta Platforms, Inc.
          </p>
          <p>
            Render highlights in the style of <a href={REACT_SCAN}>React Scan</a> by Aiden Bai.
          </p>
        </div>
        <div className="footer-col">
          <h2>Product</h2>
          <Link href="/#benchmarks">Benchmarks</Link>
          <Link href="/#how">How it works</Link>
          <Link href="/#start">Get started</Link>
          <Link href="/#roadmap">Roadmap</Link>
          <Link href="/playground/">Playground</Link>
        </div>
        <div className="footer-col">
          <h2>Project</h2>
          <a href={REPO}>GitHub</a>
          <a href={`${REPO}/blob/main/SPEC.md`}>Technical spec</a>
          <a href={`${REPO}/blob/main/RESEARCH.md`}>Prior art</a>
          <a href={`${REPO}#what-it-cannot-do`}>Limits and differences</a>
        </div>
        <div className="footer-col">
          <h2>People</h2>
          <a href={AUTHOR_URL}>{AUTHOR} on X</a>
          <a href={ORG_URL}>{ORG}</a>
        </div>
      </div>
    </footer>
  );
}
