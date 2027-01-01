import { redirect } from 'next/navigation';
import { SignedOutError } from '../api/posts.ts';

/**
 * A page load the API refused with 401 goes to sign-in, which says the session has ended
 * (add-owner-login design.md §7). Any other failure still throws, so the error page shows.
 */
export async function orSignIn<T>(load: Promise<T>): Promise<T> {
  try {
    return await load;
  } catch (error) {
    if (error instanceof SignedOutError) redirect('/sign-in?ended=1');
    throw error;
  }
}
