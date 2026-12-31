import { Type } from 'typebox';
import { emailPattern, maxEmailLength } from '../contact/email.js';
import { tokenPattern } from './tokens.js';

// The auth routes' bodies (add-owner-login design.md §1). They stay inline
// in the contract: each is used once. Unknown fields are rejected.

/** POST /auth/sign-in-links body. */
export const SignInLinkBody = Type.Object(
  { email: Type.String({ minLength: 1, maxLength: maxEmailLength, pattern: emailPattern }) },
  { additionalProperties: false },
);

/** POST /auth/sessions body: the token from the link's fragment. */
export const SessionBody = Type.Object({ token: Type.String({ pattern: tokenPattern }) }, { additionalProperties: false });

/** POST /auth/sessions answer. */
export const SessionResponse = Type.Object(
  {
    // The session token, sent as `Authorization: Bearer <token>`.
    token: Type.String(),
    // When the session ends at the latest; 7 days without use end it sooner.
    expiresAt: Type.String({ format: 'date-time' }),
  },
  { additionalProperties: false },
);
