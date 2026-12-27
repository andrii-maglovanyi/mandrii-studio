import { Type } from 'typebox';
import { noNul, visibleNoNul } from '../text-patterns.js';
import { emailPattern, maxEmailLength } from './email.js';

// Field rules from specs/contact-form "Contact field rules". No field may hold
// NUL (see text-patterns.ts); the email pattern's character set excludes it.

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
