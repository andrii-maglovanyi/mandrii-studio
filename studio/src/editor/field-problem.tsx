/** A field's problem as ARIA: invalid, and described by its message. */
export function problemProps(problem: string | undefined, id: string) {
  return problem === undefined ? {} : { 'aria-invalid': true, 'aria-describedby': id };
}

/** A field's problem under it, linked by `id`. */
export function FieldProblem({ problem, id }: Readonly<{ problem: string | undefined; id: string }>) {
  if (problem === undefined) return null;
  return (
    <p id={id} className="mt-1.5 text-meta text-destructive">
      {problem}
    </p>
  );
}
