/** @type {import('next').NextConfig} */
const nextConfig = {
  // Explicitly set turbopack root to this project to avoid Vercel mis-detecting
  // the workspace when there are multiple lockfiles on the filesystem.
  turbopack: {
    root: __dirname,
  },
  // Disable compression (matches previous behaviour)
  compress: false,
  // The share cards read their fonts from disk; ship them with the routes that draw cards.
  outputFileTracingIncludes: {
    '/opengraph-image': ['./src/assets/fonts/*.ttf'],
    '/twitter-image': ['./src/assets/fonts/*.ttf'],
    '/brief/[day]/opengraph-image': ['./src/assets/fonts/*.ttf'],
    '/brief/[day]/twitter-image': ['./src/assets/fonts/*.ttf'],
    '/year/[year]/card': ['./src/assets/fonts/*.ttf'],
  },
};

module.exports = nextConfig;
