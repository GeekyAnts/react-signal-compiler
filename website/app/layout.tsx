import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { Inter, JetBrains_Mono } from 'next/font/google';
import { Footer } from '@/components/Footer';
import { Nav } from '@/components/Nav';
import { RenderHighlights } from '@/components/RenderHighlights';
import { pageMetadata } from '@/lib/seo';
import { AUTHOR, AUTHOR_URL, NAME, ORG, SITE_URL } from '@/lib/site';
import './globals.css';

const sans = Inter({ subsets: ['latin'], variable: '--font-sans', display: 'swap' });
const mono = JetBrains_Mono({ subsets: ['latin'], variable: '--font-mono', display: 'swap' });

export const metadata: Metadata = {
  // Trailing slash: page URLs resolve under the repository's path.
  ...pageMetadata({ path: '/' }),
  metadataBase: new URL(`${SITE_URL}/`),
  title: { default: `${NAME} – fine-grained updates for the React you already write`, template: `%s – ${NAME}` },
  applicationName: NAME,
  keywords: ['React', 'React Compiler', 'signals', 'fine-grained reactivity', 'Babel plugin', 'performance', 'useState', 'compiler'],
  authors: [{ name: AUTHOR, url: AUTHOR_URL }],
  creator: AUTHOR,
  publisher: ORG,
  category: 'technology',
  robots: { index: true, follow: true },
};

export const viewport: Viewport = { themeColor: '#08090a', colorScheme: 'dark' };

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
