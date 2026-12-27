// What every operation in the contract must carry (design.md §8, item 3).
// A pure function over the document, so each rule is tested with a small
// hand-written document and the real one is asserted to have no problems.

interface Operation {
  responses?: Record<string, { description?: string } | undefined>;
}

type Paths = Record<string, Record<string, Operation | undefined> | undefined>;

/** The generator's text for a response that declares no description. */
const generatorDefaultDescription = 'Default Response';

/** Each problem names its route as `METHOD /path`. */
export function contractProblems(document: { paths?: unknown }): string[] {
  const problems: string[] = [];
  for (const [path, item] of Object.entries((document.paths ?? {}) as Paths)) {
    for (const [method, operation] of Object.entries(item ?? {})) {
      const route = `${method.toUpperCase()} ${path}`;
      const responses = operation?.responses ?? {};
      if (!Object.keys(responses).some((status) => /^2\d\d$/.test(status))) {
        problems.push(`${route}: no 2xx response`);
      }
      for (const [status, response] of Object.entries(responses)) {
        if (response?.description === generatorDefaultDescription) {
          problems.push(`${route}: response ${status} has no description`);
        }
      }
    }
  }
  return problems;
}
