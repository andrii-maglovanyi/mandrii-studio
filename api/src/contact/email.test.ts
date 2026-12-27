import { describe, expect, it } from 'vitest';
import { isEmail } from './email.js';

// specs/contact-form "Email rule".
describe('isEmail', () => {
  it.each(['Ann@Example.com', 'ann.lee+news@mail.example.co.uk', "o'brien@example.ie"])('accepts %j', (address) => {
    expect(isEmail(address)).toBe(true);
  });

  it.each([
    'ann@example',
    'ann@@example.com',
    'a@b@example.com',
    'ann,bob@example.com',
    'ann;bob@example.com',
    'Ann <ann@example.com>',
    'ann @example.com',
    'ann@example.com\r\nBcc: x@example.com',
    '.ann@example.com',
    'ann.@example.com',
    'an..n@example.com',
    'ann@-example.com',
  ])('rejects %j', (address) => {
    expect(isEmail(address)).toBe(false);
  });

  // 64 + 1 + 189 = 254. Domain labels stay under 63 characters.
  const domainOf = (length: number) => {
    const labels: string[] = [];
    let left = length - '.com'.length;
    while (left > 0) {
      const size = Math.min(60, left);
      labels.push('d'.repeat(size));
      left -= size + 1;
    }
    return `${labels.join('.')}.com`;
  };

  it('accepts 254 characters', () => {
    const address = `${'a'.repeat(64)}@${domainOf(189)}`;
    expect(address).toHaveLength(254);
    expect(isEmail(address)).toBe(true);
  });

  it('rejects 255 characters', () => {
    const address = `${'a'.repeat(65)}@${domainOf(189)}`;
    expect(address).toHaveLength(255);
    expect(isEmail(address)).toBe(false);
  });
});
