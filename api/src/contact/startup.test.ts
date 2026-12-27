import { beforeEach, describe, expect, it } from 'vitest';
import type { ContactConfig } from '../config.js';
import { captureLogs } from '../testing/capture-logs.js';
import { contactApp, devContactConfig, fullContactConfig, storedMessages, useFakeServices, validContact } from '../testing/contact-app.js';
import { resetDatabase } from '../testing/database.js';

beforeEach(resetDatabase);
const fake = useFakeServices();

const withoutTelegram: ContactConfig = { turnstileSecretKey: fullContactConfig.turnstileSecretKey, email: fullContactConfig.email };
const withoutEmail: ContactConfig = { turnstileSecretKey: fullContactConfig.turnstileSecretKey, telegram: fullContactConfig.telegram };

async function sendWith(config: ContactConfig) {
  const app = contactApp(fake(), { config });
  expect((await app.inject({ method: 'POST', url: '/contact', payload: validContact })).statusCode).toBe(202);
  await app.drainNotifications();
  const [row] = await storedMessages();
  return row;
}

// specs/contact-notifications "Notifications can be turned off outside production".
describe('notifications without configuration', () => {
  it('makes no Telegram request and leaves telegram_sent_at empty without Telegram configuration', async () => {
    const row = await sendWith(withoutTelegram);

    expect(fake().telegram.requests).toEqual([]);
    expect(row?.telegram_sent_at).toBeNull();
    expect(row?.emailed_at).toBeInstanceOf(Date);
  });

  it('makes no email request and leaves emailed_at empty without email configuration', async () => {
    const row = await sendWith(withoutEmail);

    expect(fake().email.requests).toEqual([]);
    expect(row?.emailed_at).toBeNull();
    expect(row?.telegram_sent_at).toBeInstanceOf(Date);
  });
});

describe('contact lines at startup', () => {
  async function startupLines(config: ContactConfig) {
    const { logger, lines } = captureLogs();
    const app = contactApp(fake(), { config }, logger);
    await app.ready();
    await app.close();
    return lines;
  }
  const offLines = (lines: Record<string, unknown>[]) => lines.filter((line) => line.msg === 'contact notifications off');
  const humanCheckWarnings = (lines: Record<string, unknown>[]) =>
    lines.filter((line) => line.level === 40 && /human check/.test(String(line.msg)));

  it.each([
    ['both', devContactConfig, ['email', 'telegram']],
    ['Telegram', withoutTelegram, ['telegram']],
    ['email', withoutEmail, ['email']],
  ] as const)('says once that %s is off', async (_what, config, off) => {
    expect(offLines(await startupLines(config))).toMatchObject([{ level: 30, off }]);
  });

  it('says nothing about notifications when both are on', async () => {
    expect(offLines(await startupLines(fullContactConfig))).toEqual([]);
  });

  it.each(['1x0000000000000000000000000000000AA', '2x0000000000000000000000000000000AA', '3x0000000000000000000000000000000AA'])(
    'warns once that there is no real human check with the test secret %s',
    async (turnstileSecretKey) => {
      expect(humanCheckWarnings(await startupLines({ ...fullContactConfig, turnstileSecretKey }))).toHaveLength(1);
    },
  );

  it('does not warn with a real secret', async () => {
    const lines = await startupLines({ ...fullContactConfig, turnstileSecretKey: '0x4AAAAAAAreal' });

    expect(humanCheckWarnings(lines)).toEqual([]);
  });
});
