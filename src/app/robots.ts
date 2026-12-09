import type { MetadataRoute } from 'next';
import { siteUrl } from '@/core/siteUrl';

// Search engines may index the public pages; account pages, one-off email
// links and the API stay out.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: ['/api/', '/dashboard', '/preferences', '/unsubscribe', '/auth/', '/feedback', '/quiz', '/logout-success'],
    },
    sitemap: new URL('/sitemap.xml', siteUrl()).toString(),
  };
}
