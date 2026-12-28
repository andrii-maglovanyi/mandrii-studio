import type { NextConfig } from 'next';

// Settings arrive with the tasks that test them (add-studio-app tasks.md).
const nextConfig: NextConfig = {
  // Without these two, `next dev` writes a studio/AGENTS.md on every run; the repo keeps
  // one AGENTS.md at its root.
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default nextConfig;
