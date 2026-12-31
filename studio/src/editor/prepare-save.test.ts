import { describe, expect, it } from 'vitest';
import { prepareSave, type Values } from './prepare-save.ts';

// The one synchronous step before Save, Cmd/Ctrl+S and Publish (improve-studio-editor-usability
// design.md §3): the typed tag first, then the fields, on the values that will be sent.
const plans: Values = { title: 'Plans', body: 'Ideas for 2027', slug: 'plans', tags: ['Go'] };
const five: Values = { ...plans, tags: ['Go', 'Rust', 'Notes', 'Life', 'Sea'] };
const send = { checkSlug: true };
const keep = { checkSlug: false };

describe('prepareSave: the typed tag', () => {
  it('adds a valid name and clears the field', () => {
    expect(prepareSave(plans, 'Rust', keep)).toEqual({ values: { ...plans, tags: ['Go', 'Rust'] }, tagDraft: '', problems: {} });
  });

  it('adds the name as the field normalises it', () => {
    expect(prepareSave(plans, '  Rust  ', keep).values.tags).toEqual(['Go', 'Rust']);
  });

  it('drops a duplicate with no problem and clears the field', () => {
    expect(prepareSave(plans, 'go', keep)).toEqual({ values: plans, tagDraft: '', problems: {} });
  });

  it('clears only spaces with no problem', () => {
    expect(prepareSave(plans, '   ', keep)).toEqual({ values: plans, tagDraft: '', problems: {} });
  });

  it('changes nothing for an empty field', () => {
    expect(prepareSave(plans, '', keep)).toEqual({ values: plans, tagDraft: '', problems: {} });
  });

  it('clears a sixth name and says why', () => {
    expect(prepareSave(five, 'Tea', keep)).toEqual({ values: five, tagDraft: '', problems: { tags: 'A post can have at most 5 tags.' } });
  });

  it('keeps a name the API would reject and says why', () => {
    expect(prepareSave(plans, 'Київ', keep)).toEqual({ values: plans, tagDraft: 'Київ', problems: { tags: 'Use at least one letter a-z or digit.' } });
  });

  it('returns new values and leaves the input as it was', () => {
    const input: Values = { ...plans, tags: ['Go'] };
    prepareSave(input, 'Rust', keep);
    expect(input.tags).toEqual(['Go']);
  });
});

describe('prepareSave: the fields', () => {
  it('checks the title on the prepared values, the tag still added', () => {
    const result = prepareSave({ ...plans, title: 'a'.repeat(201) }, 'Rust', keep);
    expect(result.problems).toEqual({ title: 'Use at most 200 characters.' });
    expect(result.values.tags).toEqual(['Go', 'Rust']);
  });

  it('gives both the tag and a field problem', () => {
    expect(prepareSave({ ...plans, body: '\u0000' }, 'Київ', keep).problems).toEqual({
      body: 'Remove the NUL character (U+0000).',
      tags: 'Use at least one letter a-z or digit.',
    });
  });

  it('leaves a new untitled post’s empty preview slug alone when it isn’t sent', () => {
    expect(prepareSave({ title: '', body: 'Cold.', slug: '', tags: [] }, '', keep).problems).toEqual({});
  });

  it('checks an edited slug that will be sent', () => {
    expect(prepareSave({ ...plans, slug: 'My Slug!!' }, '', send).problems).toEqual({ slug: 'Use lowercase letters a-z, digits and single hyphens.' });
  });

  it('doesn’t check a slug that won’t be sent', () => {
    expect(prepareSave({ ...plans, slug: 'My Slug!!' }, '', keep).problems).toEqual({});
  });
});
