# Safari check of the Markdown toolbar (task 7.2)

Date: 2026-12-30. The studio's e2e suite runs only Chromium, and the toolbar inserts text with `document.execCommand('insertText')` (design.md §5), which MDN marks deprecated and inconsistently implemented. So the toolbar tests were also run in WebKit, Safari's engine.

## How

- Playwright's WebKit 27.2 (`npx playwright install webkit`, Playwright's own browser build, not a new package), against the production build, with `e2e/editor-toolbar.test.ts` and a temporary config that only swaps the browser. Run several times, with the same result each time.
- **Not done: a check by hand in the Safari app.** This session can't drive desktop apps. A 30-second check is worth doing before release: open a post, select a word, press Bold, then Cmd+Z.

## Result

7 of the 8 toolbar tests pass in WebKit every run:

- every button is named;
- Bold on a selection wraps it, keeps it selected and keeps focus in the body;
- Cmd+K and Ctrl+K insert `[text](https://)` with "text" selected;
- Cmd+B in the title leaves the body alone;
- the toolbar is one Tab stop, and the arrow keys move through it;
- on a phone every button is at least 44 by 44 px, and the toolbar stays under the header while the body scrolls.

Insertion works: Bold, Italic and Link insert the right Markdown in WebKit (`execCommand` returns true, so the `setRangeText` fallback isn't used).

## Undo is coarser in WebKit

The one failure is "Cmd+Z undoes Bold". In WebKit, Cmd+Z after Bold undoes the Bold **and the typing just before it**, as one step. For example:

1. The body reads "Ideas for 2027". Type " trip", click into the title, then select "Ideas" in the body.
2. Press Bold: "**Ideas** for 2027 trip".
3. Press Cmd+Z: "Ideas for 2027", so " trip" is gone too.
4. Press Cmd+Shift+Z: "**Ideas** for 2027 trip". Redo brings both back, so nothing is lost.

This is WebKit's own behaviour, not the studio's: a plain page with only a `<textarea>` and a keydown handler calling `execCommand('insertText')` does the same. With the body made uncontrolled as an experiment (React never writing its value), it also did the same. When nothing was typed just before (Bold on the post as loaded, or a second Bold), Cmd+Z undoes only the Bold.

Chromium keeps them as separate steps, so the e2e test (Chromium) stays as it is. Accepted for now, since Redo restores everything; the owner decides whether it matters in daily use. A code editor (CodeMirror) would give its own undo history in every browser; design.md §5 rejected it as a new dependency, and this finding doesn't change that.
