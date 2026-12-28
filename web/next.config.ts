import type { NextConfig } from 'next';

// Settings arrive with the tasks that test them (add-web-app tasks.md).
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
