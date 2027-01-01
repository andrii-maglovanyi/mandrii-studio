# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

One person: the owner, Mandrii, who writes and manages the blog's posts. Nobody else signs in or sees this app.

The owner uses it on a laptop and on a phone, so both widths matter. The phone reaches it over the home Wi-Fi (`npm run wifi`); it isn't on the internet yet.

## Product Purpose

The studio at studio.mandrii.com: the owner's tool for managing the blog. It must make it easy to find a post, edit it, publish or unpublish it, and later see its statistics. Success means the owner gets a task done quickly and trusts what the screen says about each post's state. It should do what's needed and no more.

## Positioning

A private working tool, not a product anyone else compares. It is judged by speed and clarity, not by looks.

## Operating Context

- Every page but sign-in needs the owner's session: the owner signs in with a link emailed to one address, and the API checks the session on every studio request.
- Runs on the owner's Mac: on 127.0.0.1 with the default commands, or over HTTPS on the home Wi-Fi with `npm run wifi` (the production build, with a local mkcert certificate the phone trusts). Not deployed until the deploy change.
- Reads and changes posts only through the API (`api/openapi.yaml`), never the database.
- Posts are Markdown. The public site (`web/`, a separate app) shows the published ones.

## Capabilities and Constraints

- Today: the post list, with search, counts per status, filters by status and tag, sorting by title or by date, paging, and publishing, unpublishing and deleting from the list. The post editor, opened from "New post" or a post's title: title, Markdown body with a formatting toolbar and a preview as on the site, slug, up to 5 tags, explicit Save, and Publish or Unpublish. Sign-in by an emailed link (`/sign-in`, then `/sign-in/link`, which asks before it signs in). An Account menu (Theme: System, Light or Dark; Sign out) at the rail's foot, or beside the page title below 1024 px. An action refused because the session ended keeps the owner's work and offers Sign in in a new tab.
- Planned: passkeys (the next change), post statistics, and more sections (contact messages, meetups, videos and shorts, texts, links with QR codes) in the section rail.
- Works on phone and laptop widths.
- English only for the interface.
- No brand work: system fonts. The look is light and spacious: slate neutrals, hairlines instead of frames, and one orange accent for what is current, in light and dark (upgrade-studio-post-list design.md §7).

## Brand Commitments

None for this app. The public site carries the brand.

## Evidence on Hand

The owner's real posts through the API. Nothing else.

## Product Principles

- The state of each post is never ambiguous: draft or published is stated in words.
- Standard controls over invented ones.
- Plain HTML and CSS where they do the job just as well; JavaScript wherever it makes the page better. Navigation lives in the address (links and GET forms), so pages can be bookmarked and Back works.
- Nothing is built before a task needs it.
