// The site's public address, for links that leave the app: canonical URLs,
// the sitemap and email links all use the same one.
export function siteUrl(): string {
  return process.env.NEXT_PUBLIC_APP_URL || process.env.NEXTAUTH_URL || 'http://localhost:3000';
}
