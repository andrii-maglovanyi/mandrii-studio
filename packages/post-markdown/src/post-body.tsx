import Markdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';

const components: Components = {
  // The post's title is the page's only h1, so every heading moves down one level.
  // HTML has no h7, so ###### stays h6.
  h1: 'h2',
  h2: 'h3',
  h3: 'h4',
  h4: 'h5',
  h5: 'h6',
  h6: 'h6',
  // The default urlTransform empties unsafe URLs (javascript:, data:, ...). An empty
  // href would still link to this page, so such a link is shown as its text. Other
  // properties pass through: GFM footnotes need their ids, aria-* and data-footnote-*.
  // `node` is react-markdown's syntax tree node, not an HTML attribute.
  a: ({ node, href, children, ...rest }) =>
    href ? (
      <a href={href} {...rest}>
        {children}
      </a>
    ) : (
      <span>{children}</span>
    ),
  // Images in posts wait for their own decision: show the alt text, fetch nothing.
  img: ({ alt }) => <span>{alt}</span>,
};

/**
 * A post body: CommonMark plus GitHub Flavored Markdown, rendered on the site's server and
 * in the studio's preview. Raw HTML tags are dropped (`skipHtml`; no rehype-raw) and never
 * rendered; text between inline tags stays, as in `hi <b>loud</b>`.
 */
export function PostBody({ markdown }: Readonly<{ markdown: string }>) {
  return (
    <Markdown remarkPlugins={[remarkGfm]} skipHtml components={components}>
      {markdown}
    </Markdown>
  );
}
