// What every operation in the contract must carry (design.md §8, item 3).
// A pure function over the document, so each rule is tested with a small
// hand-written document and the real one is asserted to have no problems.

interface Response {
  description?: string;
  content?: Record<string, unknown>;
}

interface Operation {
  responses?: Record<string, Response | undefined>;
}

type Paths = Record<string, Record<string, Operation | undefined> | undefined>;

/** The generator's text for a response that declares no description. */
const generatorDefaultDescription = 'Default Response';

/** What is missing from one operation, without its route. */
function operationProblems(operation: Operation): string[] {
  const problems: string[] = [];
  const responses = operation.responses ?? {};
  if (!Object.keys(responses).some((status) => /^2\d\d$/.test(status))) {
    problems.push('no 2xx response');
  }
  if (responses.default?.content?.['application/problem+json'] === undefined) {
    problems.push('no default problem+json response');
  }
  for (const [status, response] of Object.entries(responses)) {
    if (response?.description === generatorDefaultDescription) {
      problems.push(`response ${status} has no description`);
    }
  }
  return problems;
}

/** Each problem names its route as `METHOD /path`. */
export function contractProblems(document: { paths?: unknown }): string[] {
  return Object.entries((document.paths ?? {}) as Paths).flatMap(([path, item]) =>
    Object.entries(item ?? {}).flatMap(([method, operation]) =>
      operationProblems(operation ?? {}).map((problem) => `${method.toUpperCase()} ${path}: ${problem}`),
    ),
  );
}
