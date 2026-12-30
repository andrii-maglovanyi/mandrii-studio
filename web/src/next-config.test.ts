/* eslint-disable sonarjs/no-hardcoded-ip -- sample hosts fed to the matcher; nothing connects to them */
import { isCsrfOriginAllowed } from 'next/dist/server/app-render/csrf-protection';
import { describe, expect, it } from 'vitest';
import nextConfig from '../next.config.ts';

// `next dev` serves its scripts and hot reload only to hosts in `allowedDevOrigins`
// (plus localhost), so a phone on the Wi-Fi gets the HTML but a 403 for the scripts.
// This runs the config through the matcher `next dev` itself uses.
describe('allowedDevOrigins', () => {
  const allowed = (host: string) => isCsrfOriginAllowed(host, nextConfig.allowedDevOrigins);

  it('lets devices on a home Wi-Fi (192.168.x.x) load the dev site', () => {
    expect(allowed('192.168.1.90')).toBe(true);
    expect(allowed('192.168.0.12')).toBe(true);
  });

  it('keeps other addresses out', () => {
    expect(allowed('10.0.0.5')).toBe(false);
    expect(allowed('evil.example')).toBe(false);
  });
});
