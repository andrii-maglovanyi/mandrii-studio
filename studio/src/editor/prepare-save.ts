import { addTag, bodyProblem, slugProblem, titleProblem } from './rules.ts';

/** What the owner can change, as the fields hold it: an empty title is no title. */
export interface Values {
  title: string;
  body: string;
  slug: string;
  tags: string[];
}

/** Problems shown with their field, in the studio's words (add-studio-post-editor design.md §4). */
export type Problems = Partial<Record<'title' | 'body' | 'slug' | 'tags', string>>;

export interface Prepared {
  /** The values to save: the typed tag added when it could be. */
  values: Values;
  /** What the tag field holds afterwards. */
  tagDraft: string;
  /** Why the save can't go ahead; empty when it can. */
  problems: Problems;
}

/** The fields' problems by the browser's rules; the slug only when it is sent. */
export function problemsOf(values: Values, checkSlug: boolean): Problems {
  const found = { title: titleProblem(values.title), body: bodyProblem(values.body), slug: checkSlug ? slugProblem(values.slug) : null };
  return Object.fromEntries(Object.entries(found).filter((entry): entry is [string, string] => entry[1] !== null));
}

/**
 * The one synchronous step before Save, Cmd/Ctrl+S, Publish and Unpublish
 * (improve-studio-editor-usability design.md §3): a name typed in the tag field and not yet
 * added is added by the field's rules, then the fields are checked on the values that will be
 * sent. A duplicate or text of only spaces is dropped; a sixth name is cleared with its reason;
 * any other refused name stays with its reason. `checkSlug` is the caller's: true only when the
 * slug will be sent.
 */
export function prepareSave(values: Values, tagDraft: string, { checkSlug }: { checkSlug: boolean }): Prepared {
  let prepared = values;
  let draft = tagDraft;
  let tagProblem: string | undefined;
  if (tagDraft !== '') {
    const result = addTag(values.tags, tagDraft);
    if (result.ok) {
      prepared = { ...values, tags: [...values.tags, result.name] };
      draft = '';
    } else if ('message' in result) {
      tagProblem = result.message;
      if (result.full === true) draft = '';
    } else {
      draft = '';
    }
  }
  const problems = problemsOf(prepared, checkSlug);
  return { values: prepared, tagDraft: draft, problems: tagProblem === undefined ? problems : { ...problems, tags: tagProblem } };
}
