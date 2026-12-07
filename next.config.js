/** @type {import('next').NextConfig} */
const nextConfig = {
  // Explicitly set turbopack root to this project to avoid Vercel mis-detecting
  // the workspace when there are multiple lockfiles on the filesystem.
  turbopack: {
    root: __dirname,
  },
  // Disable compression (matches previous behaviour)
  compress: false,
};

module.exports = nextConfig;
