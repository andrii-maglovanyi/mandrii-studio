/**
 * A field's problem as ARIA: invalid, and described by its hint, if it shows one, then its
 * problem (improve-studio-editor-usability design.md §7).
 */
export function problemProps(problem: string | undefined, id: string, hintId?: string) {
  const describedBy = [hintId, problem === undefined ? undefined : id].filter((part) => part !== undefined).join(' ');
  return {
    ...(problem !== undefined && { 'aria-invalid': true }),
    ...(describedBy !== '' && { 'aria-describedby': describedBy }),
  };
}

/**
 * A field's problem under it, linked by `id`, in a polite live region that is always on the
 * page, so a problem that appears while focus stays in the field is announced.
 */
export function FieldProblem({ problem, id }: Readonly<{ problem: string | undefined; id: string }>) {
  return (
    <div aria-live="polite">
      {problem !== undefined && (
        <p id={id} className="mt-1.5 text-meta text-destructive">
          {problem}
        </p>
      )}
    </div>
  );
}
