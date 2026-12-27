/**
 * The email rule (design.md §2): the address form browsers accept for
 * `<input type="email">` (HTML standard, "valid e-mail address"), with two
 * additions so it is safe as a `reply_to`: the domain has at least one dot,
 * and the part before `@` doesn't start or end with a dot or hold `..`.
 * ASCII only. Nothing that could turn one address into a list or a header
 * (whitespace, CR/LF, `,`, `;`, `<`, `>`, quotes, a second `@`) can match.
 *
 * A string, not a RegExp, so the TypeBox schema can use the same pattern.
 */
const atom = "[a-zA-Z0-9!#$%&'*+/=?^_`{|}~-]+";
const label = '[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?';
export const emailPattern = `^${atom}(?:\\.${atom})*@${label}(?:\\.${label})+$`;

/** The longest address SMTP allows, and the table's check. */
export const maxEmailLength = 254;

const emailRegex = new RegExp(emailPattern, 'u');

export function isEmail(address: string): boolean {
  return address.length <= maxEmailLength && emailRegex.test(address);
}
