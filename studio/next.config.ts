import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // `npm run wifi` builds into its own folder, so `npm test` rebuilding .next can't break a
  // running phone session (add-owner-login design.md §12).
  distDir: process.env.STUDIO_DIST_DIR ?? '.next',
  // Tailwind CSS v4 through its Turbopack loader (the Next.js CSS guide's setup).
  turbopack: { rules: { '*.css': { loaders: ['@tailwindcss/turbopack'] } } },
  // Without these two, `next dev` writes a studio/AGENTS.md on every run; the repo keeps
  // one AGENTS.md at its root.
  agentRules: false,
  experimental: { agentUpgrade: false },
  // Don't advertise the framework.
  poweredByHeader: false,
  // A plain function returning a promise: `async` with nothing to await trips require-await.
  headers: () =>
    Promise.resolve([
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          // No referrer leaves the studio: its addresses carry the owner's filters. Not
          // `no-referrer`, which makes Chromium send `Origin: null` on plain form posts,
          // and Next then refuses Server Action requests (design.md §7).
          { key: 'Referrer-Policy', value: 'same-origin' },
          // No other page may frame the studio.
          { key: 'X-Frame-Options', value: 'DENY' },
        ],
      },
    ]),
};

export default nextConfig;
