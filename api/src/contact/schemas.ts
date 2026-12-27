import { Type } from 'typebox';
import { emailPattern, maxEmailLength } from './email.js';

// Field rules from specs/contact-form "Contact field rules". `pattern`
// messages are replaced with readable ones in problem.ts. No field may hold
// NUL (U+0000): Postgres can't store it in text, so it's a 400 here, not a
// 500 in the database. The email pattern's character set excludes NUL.
// At least one visible character, and no NUL anywhere. Leading whitespace,
// then the first visible character: the parts can't overlap, so the check is
// linear. Ajv runs it even past maxLength (allErrors), and the overlapping
// `^[^\0]*[^\s\0][^\0]*$` took quadratic time on "aaa…\0".
const visibleNoNul = '^\\s*[^\\s\\u0000][^\\u0000]*$';
const noNul = '^[^\\u0000]*$';

/** POST /contact body. Unknown fields are rejected, not stripped. */
export const ContactBody = Type.Object(
  {
    name: Type.String({ minLength: 1, maxLength: 100, pattern: visibleNoNul }),
    email: Type.String({ minLength: 1, maxLength: maxEmailLength, pattern: emailPattern }),
    message: Type.String({ minLength: 1, maxLength: 5000, pattern: visibleNoNul }),
    turnstileToken: Type.String({ minLength: 1, maxLength: 2048, pattern: noNul }),
    // The honeypot (design.md §2): people leave it empty; the form hides it.
    referenceCode: Type.Optional(Type.String({ maxLength: 200, pattern: noNul })),
  },
  { additionalProperties: false },
);
