# Toolbar tap highlight (task 7.1)

The usability review of add-studio-post-editor said a tapped toolbar button "stayed with a blue highlight afterwards".

## Check

`studio/e2e/touch.test.ts` "a tapped Bold keeps no fill or outline": Chromium with `hasTouch` and `isMobile` at 375 px. The test taps the body, then Bold, and reads the button's computed background and outline once Bold has done its work.

Result: green on the first run. After the tap the background is `rgba(0, 0, 0, 0)` and the outline is `none`. The finding doesn't reproduce.

## Why

- Tailwind 4.3 puts `hover:` behind `@media (hover: hover)`. A touch screen doesn't match it, so `hover:bg-muted` never applies after a tap.
- The toolbar's `onMouseDown` calls `preventDefault()`, so a press doesn't focus the button, and `:focus-visible` doesn't draw the ring.
- The browser's own tap highlight is restored on purpose (`globals.css`, `-webkit-tap-highlight-color: revert`, checked by `e2e/styles.test.ts`). It is brief, and in Chrome on Android it is a light blue. The reviewer probably saw that highlight, or used a mouse at phone width, where hover does apply.

## Proof that the test can fail

Mutation: the toolbar button's `hover:bg-muted` was written as `[&:hover]:bg-muted`, which has no hover media query. After a rebuild the test went red: `Expected: "rgba(0, 0, 0, 0)"`, `Received: "rgb(241, 245, 249)"`. The mutation was then reverted.

No code change.
