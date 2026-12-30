# @mandrii/post-markdown

How a post body (Markdown) becomes HTML, shared by the public site (`web/`, the post page) and the studio (the editor's preview), so the preview shows what the site will. Why it is shared: `openspec/changes/add-studio-post-editor/design.md` §6.

```tsx
import { PostBody } from '@mandrii/post-markdown';

<PostBody markdown={post.body} />;
```

The package has no build step: its `exports` point at the TypeScript source, which Next.js compiles. Styles are not part of it yet; each app styles the output.
