// Patterns for text fields, shared by the post and contact schemas. NUL
// (U+0000) is never allowed: Postgres can't store it in text, so it's a 400
// in validation, not a 500 in the database. problem.ts replaces Ajv's
// "must match pattern" with a readable message for each field.

/** No NUL anywhere. */
export const noNul = '^[^\\u0000]*$';

/**
 * At least one visible character, and no NUL anywhere. Leading whitespace,
 * then the first visible character: the parts can't overlap, so the check is
 * linear. Ajv runs it even past maxLength (allErrors), and the overlapping
 * `^[^\0]*[^\s\0][^\0]*$` took quadratic time on "aaa…\0".
 */
export const visibleNoNul = '^\\s*[^\\s\\u0000][^\\u0000]*$';
