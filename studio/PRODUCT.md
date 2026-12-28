# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

One person: the owner, Mandrii, who writes and manages the blog's posts. Nobody else signs in or sees this app.

The owner will use it on a laptop and on a phone, so both widths matter. Until owner login exists it runs only on the laptop (127.0.0.1), so a phone can't reach it yet.

## Product Purpose

The studio at studio.mandrii.com: the owner's tool for managing the blog. It must make it easy to find a post, edit it, publish or unpublish it, and later see its statistics. Success means the owner gets a task done quickly and trusts what the screen says about each post's state. It should do what's needed and no more.

## Positioning

A private working tool, not a product anyone else compares. It is judged by speed and clarity, not by looks.

## Operating Context

- Runs only on the owner's machine (127.0.0.1) until owner login exists. The API's studio routes are unauthenticated today, so the studio must not be reachable from other machines.
- Reads and changes posts only through the API (`api/openapi.yaml`), never the database.
- Posts are Markdown. The public site (`web/`, a separate app) shows the published ones.

## Capabilities and Constraints

- Today: the post list, with paging, filters by status and tag, and sorting by last updated, created or published date.
- Planned: the post editor, publishing and unpublishing, tags, deleting, owner login, post statistics.
- Works on phone and laptop widths.
- English only for the interface.
- No brand work: plain, functional, system fonts.

## Brand Commitments

None for this app. The public site carries the brand.

## Evidence on Hand

The owner's real posts through the API. Nothing else.

## Product Principles

- The state of each post is never ambiguous: draft or published is stated in words.
- Standard controls over invented ones.
- Works without JavaScript where a plain form or link does the job.
- Nothing is built before a task needs it.
