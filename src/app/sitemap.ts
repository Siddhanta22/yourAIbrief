import type { MetadataRoute } from 'next';
import { prisma } from '@/core/prisma';
import { siteUrl } from '@/core/siteUrl';

export const dynamic = 'force-dynamic';

// The public pages search engines should find, including every "Today in AI" day.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteUrl();
  const days = await prisma.dailyBrief
    .findMany({ select: { day: true, updatedAt: true }, orderBy: { day: 'desc' }, take: 1000 })
    .catch(() => []);
  return [
    { url: `${base}/`, changeFrequency: 'daily', priority: 1 },
    { url: `${base}/about`, changeFrequency: 'monthly', priority: 0.5 },
    ...days.map((d) => ({ url: `${base}/brief/${d.day}`, lastModified: d.updatedAt, changeFrequency: 'daily' as const, priority: 0.8 })),
  ];
}
