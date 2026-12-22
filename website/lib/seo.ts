import type { Metadata } from 'next';
import { DESCRIPTION, NAME, SITE_URL } from './site';

const IMAGE = {
  url: `${SITE_URL}/og.png`,
  width: 1200,
  height: 630,
  alt: `${NAME}: fine-grained updates for the React you already write, with JavaScript execution time per update for React, React Compiler and ${NAME}`,
};

/** Shorten to a search-result-sized description, at a word boundary. */
function clip(text: string, max = 160): string {
  if (text.length <= max) return text;
  return `${text.slice(0, text.lastIndexOf(' ', max - 1)).replace(/[.,;:]$/, '')}…`;
}

/**
 * A page's metadata: title, description, canonical URL, and the Open Graph
 * and Twitter card, all with absolute URLs. Every page sets all of it,
 * because a page's openGraph replaces the layout's rather than merging.
 */
export function pageMetadata({ path, title, description = DESCRIPTION }: { path: string; title?: string; description?: string }): Metadata {
  const url = `${SITE_URL}${path}`;
  const full = title ? `${title} – ${NAME}` : NAME;
  const desc = clip(description);
  return {
    ...(title ? { title } : {}),
    description: desc,
    alternates: { canonical: url },
    openGraph: { type: 'website', siteName: NAME, locale: 'en_US', url, title: full, description: desc, images: [IMAGE] },
    twitter: { card: 'summary_large_image', creator: '@sanketsahu', title: full, description: desc, images: [IMAGE] },
  };
}
