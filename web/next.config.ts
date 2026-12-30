import type { NextConfig } from 'next';

// Each setting arrives with the change and test that need it.
const nextConfig: NextConfig = {
  // Tailwind CSS v4 through its Turbopack loader (the Next.js CSS guide's setup).
  turbopack: { rules: { '*.css': { loaders: ['@tailwindcss/turbopack'] } } },
  // Put <title> and Open Graph tags in <head> for every user agent. By default Next streams
  // metadata into <body> for agents not on its bot list (Threads, Substack, Bluesky...),
  // and a freshly shared post is exactly that first, uncached request. The pages already
  // wait for their data before rendering, so blocking costs nothing.
  htmlLimitedBots: /.*/,
  // Without these two, `next dev` writes a web/AGENTS.md on every run (an agent-rules
  // block and an upgrade-reminders block); the repo keeps one AGENTS.md at its root.
  agentRules: false,
  experimental: { agentUpgrade: false },
  // `next dev` listens on the network so the site can be tried on a phone over Wi-Fi, but
  // serves its scripts only to allowed hosts. Home routers hand out 192.168.x.x addresses.
  // Development only; `next start` ignores it.
  allowedDevOrigins: ['192.168.*.*'],
  // Don't advertise the framework.
  poweredByHeader: false,
  // A plain function returning a promise: `async` with nothing to await trips require-await.
  headers: () =>
    Promise.resolve([
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        ],
      },
    ]),
};

export default nextConfig;
