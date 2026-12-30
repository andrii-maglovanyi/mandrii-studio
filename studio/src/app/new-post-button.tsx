import { Plus } from 'lucide-react';
import Link from 'next/link';
import { buttonVariants } from '@/components/ui/button';

/**
 * The list's primary action (add-studio-post-editor design.md §12). On a laptop the orange
 * primary button, its label readable in both themes (white on #c2410c, 5.18:1; #18181b on
 * #fb923c in dark). On a phone a 44 px orange "+" (an icon needs 3:1), named New post, until
 * the bottom bar takes it with the studio's second section.
 */
export function NewPostButton() {
  return (
    <>
      <Link href="/posts/new" className={`${buttonVariants({ size: 'lg' })} px-3.5 font-semibold no-underline max-lg:hidden`}>
        <Plus aria-hidden />
        New post
      </Link>
      <Link
        href="/posts/new"
        aria-label="New post"
        className="grid size-11 place-items-center rounded-xl bg-accent-fill text-accent-fill-foreground no-underline lg:hidden"
      >
        <Plus className="size-5.5" aria-hidden />
      </Link>
    </>
  );
}
