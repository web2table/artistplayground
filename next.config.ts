import type { NextConfig } from 'next';

const isGitHubPages = process.env.GITHUB_PAGES === 'true';
const basePath = isGitHubPages ? '/artistplayground' : '';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  trailingSlash: true,
  // GitHub Pages needs a static export and repository base path.
  // Hostinger runs the normal Next.js Node.js server when GITHUB_PAGES is unset.
  ...(isGitHubPages
    ? { output: 'export' as const, ...(basePath ? { basePath, assetPrefix: basePath + '/' } : {}) }
    : {}),
};

export default nextConfig;
