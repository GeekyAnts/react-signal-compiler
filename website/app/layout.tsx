import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Inter, JetBrains_Mono } from 'next/font/google';
import { Footer } from '@/components/Footer';
import { Nav } from '@/components/Nav';
import { RenderHighlights } from '@/components/RenderHighlights';
import { AUTHOR, AUTHOR_URL, NAME, ORG } from '@/lib/site';
import './globals.css';

const sans = Inter({ subsets: ['latin'], variable: '--font-sans', display: 'swap' });
const mono = JetBrains_Mono({ subsets: ['latin'], variable: '--font-mono', display: 'swap' });

const description =
  'A compiler that turns React useState into direct DOM updates where it is safe and leaves everything else to React. No new APIs; runs before React Compiler. An independent project, not endorsed by the React team.';

export const metadata: Metadata = {
  title: { default: `${NAME} – fine-grained updates for the React you already write`, template: `%s – ${NAME}` },
  description,
  authors: [{ name: AUTHOR, url: AUTHOR_URL }],
  creator: AUTHOR,
  publisher: ORG,
  openGraph: { title: NAME, description, type: 'website' },
  twitter: { card: 'summary', creator: '@sanketsahu' },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // data-scroll-behavior: the CSS scrolls smoothly for in-page links; this tells Next.js to jump instantly when it moves
    // to a new page's top, which a smooth scroll left part-way down.
    <html lang="en" className={`${sans.variable} ${mono.variable}`} data-scroll-behavior="smooth">
      <body>
        <Nav />
        {children}
        <Footer />
        <RenderHighlights />
      </body>
    </html>
  );
}
