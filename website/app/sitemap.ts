import type { MetadataRoute } from 'next';
import { EXAMPLES } from '@/lib/examples';
import { SITE_URL } from '@/lib/site';

export const dynamic = 'force-static';

export default function sitemap(): MetadataRoute.Sitemap {
  const pages = ['/', '/playground/', ...EXAMPLES.map((e) => `/playground/${e.slug}/`), '/playground/editor/'];
  return pages.map((path) => ({ url: `${SITE_URL}${path}`, changeFrequency: 'weekly', priority: path === '/' ? 1 : 0.7 }));
}
