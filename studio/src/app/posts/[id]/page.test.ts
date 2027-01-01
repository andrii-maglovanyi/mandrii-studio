import { describe, expect, it, vi } from 'vitest';
import { SignedOutError } from '../../../api/posts.ts';
import { generateMetadata } from './page.tsx';

// add-owner-login design.md §7: the editor's metadata runs before the page and reads the post
// through the same cached load, so it must go to sign-in too. In the browser the page's own
// redirect hides a metadata failure (both answer 307), so this is checked here.
// Only the metadata is under test; the editor's own modules aren't loaded.
vi.mock('../../../editor/editor.tsx', () => ({ Editor: () => null }));
vi.mock('../../../api/posts.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../api/posts.ts')>();
  return {
    ...actual,
    studioApi: () => Promise.resolve({ getPost: () => Promise.reject(new actual.SignedOutError('GET /studio/posts/{id}')) }),
  };
});

describe('the editor’s metadata', () => {
  it('goes to sign-in when the session has ended', async () => {
    const id = '00000000-0000-4000-8000-000000000001';
    const error = await generateMetadata({ params: Promise.resolve({ id }) }).then(
      () => undefined,
      (reason: unknown) => reason,
    );

    expect(error).not.toBeInstanceOf(SignedOutError);
    expect((error as { digest?: string } | undefined)?.digest).toMatch(/^NEXT_REDIRECT;replace;\/sign-in\?ended=1;307;/);
  });
});
