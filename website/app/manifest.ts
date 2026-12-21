import type { MetadataRoute } from 'next';
import { DESCRIPTION, NAME } from '@/lib/site';

export const dynamic = 'force-static';

const base = process.env.BASE_PATH ?? '';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: NAME,
    short_name: 'Signal Compiler',
    description: DESCRIPTION,
    start_url: `${base}/`,
    scope: `${base}/`,
    display: 'standalone',
    background_color: '#08090a',
    theme_color: '#08090a',
    icons: [
      { src: `${base}/icon-192.png`, sizes: '192x192', type: 'image/png' },
      { src: `${base}/icon-512.png`, sizes: '512x512', type: 'image/png' },
    ],
  };
}
