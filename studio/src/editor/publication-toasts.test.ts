import { describe, expect, it } from 'vitest';
import { publicationFailureToasts } from './publication-toasts.ts';

// A failed save before a publication says what wasn't done (improve-studio-editor-usability design.md §4).
describe('publicationFailureToasts', () => {
  it('names one field', () => {
    expect(publicationFailureToasts('publish', { slug: 'x' }, [])).toEqual([{ type: 'error', title: 'Not published: fix the slug, then publish.' }]);
  });

  it('names two fields with "and"', () => {
    expect(publicationFailureToasts('unpublish', { slug: 'x', tags: 'y' }, [])).toEqual([{ type: 'error', title: 'Still published: fix the slug and the tags, then unpublish.' }]);
  });

  it('names three fields with commas and a final "and"', () => {
    expect(publicationFailureToasts('publish', { tags: 'z', title: 'x', body: 'y' }, [])).toEqual([{ type: 'error', title: 'Not published: fix the title, the body and the tags, then publish.' }]);
  });

  it('puts the outcome before a failed request', () => {
    expect(publicationFailureToasts('publish', {}, [{ type: 'error', title: "Couldn't save the post. Try again." }])).toEqual([{ type: 'error', title: "Not published: couldn't save the post. Try again." }]);
  });

  it('leaves a post that is gone as it is', () => {
    expect(publicationFailureToasts('publish', { slug: 'x' }, [{ type: 'info', title: 'This post no longer exists.' }])).toEqual([{ type: 'info', title: 'This post no longer exists.' }]);
  });
});
