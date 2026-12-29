# Design

## Context

See proposal.md for why. The current state that shapes the approach:

- `GET /studio/posts` (`api/src/posts/studio-routes.ts`) checks its query with `StudioPostQuery` (`schemas.ts`), builds a cursor scope `studio:<status>:<tag>:<sort>:<order>` with defaults filled in, and calls `listStudioPosts` in `postgres-store.ts`. The store builds one Kysely query: optional `status` and `tag` conditions, a keyset condition on `(sort column, id)`, `limit + 1` rows.
- Ajv runs with `coerceTypes: false` and `removeAdditional: false`: query values are strings, a repeated parameter arrives as an array, and an unknown one is rejected. `problem.ts` gives `limit`, `cursor` and `tag` one readable message for any failure (the `queryParameters` set).
- A cursor is base64url of `{ s, t, i }` and may be at most 400 characters (`cursor.ts` and the `cursor` schema). The longest today is about 290.
- The request log already drops query strings (`logging.ts`: "query strings can hold tokens, emails and search terms"), so search words don't reach the logs.
- Postgres 18.7 in `compose.yaml`. The databases use the libc provider with `en_US.utf8`.
- The dev database holds 2 posts. A personal blog will have dozens to hundreds, with bodies up to 100 000 characters.
- This change has no UI, so Impeccable's `shape` and the detector don't apply.

Every Postgres result quoted below was run on the project's `postgres:18.7` container.

## Goals / Non-Goals

**Goals:**
- Search that behaves the same on any database locale, so production can't differ from tests.
- No search text ever becomes SQL or a pattern: it is only a bound parameter.

**Non-Goals:**
- Search ranking or a search engine. The list stays a time-sorted, keyset-paged list.
- Changing how posts are stored (no normalisation on write, no new column).

## Decisions

### 1. Substrings, every word must appear, in the title or the body

`q` is split at whitespace into words. A post matches when each word appears somewhere in its title or body, as any substring.

- **Substrings, not whole words.** Ukrainian is heavily inflected: місто, міста, місту, містом. Without a stemmer (§2) a whole-word search for "місто" misses most forms, while the substring "міст" finds them all. Substrings also find a post by a fragment the owner half remembers. The cost is extra matches ("сад" also finds "посадка"), which is harmless in a list of hundreds that the owner narrows further with a second word, the status or a tag.
- **Every word, anywhere.** This is what WordPress's own admin search does: it splits the search into terms, and each term must match `post_title`, `post_excerpt` or `post_content` with `LIKE '%term%'`, terms joined by `AND` ([`WP_Query::parse_search`](https://developer.wordpress.org/reference/classes/wp_query/parse_search/)). Matching the whole `q` as one substring would make "sea trip" miss "trip to the sea" and depend on exact spacing.
- **Title and body only.** The proposal's scope. An untitled post (title null) is matched by its body, because its title contributes nothing.
- No quotes for phrases and no `-word` exclusion (WordPress has both). They can be added later without breaking a client, because today such a `q` just searches for the characters.
- Results keep the list's sort (`updatedAt` by default). Ranking by relevance would need a different, non-keyset paging and isn't useful at this size.

### 2. Matching: one fold function in SQL, then `strpos`

Each side is folded with the same SQL expression, and a word matches when `strpos(folded document, folded word) > 0`:

```sql
translate(normalize(casefold(translate(x, '’ʼ', '''''') COLLATE pg_unicode_fast), NFC), U&'\0301\0300', '')
```

- `translate` turns `’` (U+2019) and `ʼ` (U+02BC) into `'` (U+0027). Ukrainian writes the apostrophe all three ways (`ʼ` is the one Unicode recommends for Ukrainian, `’` comes from autocorrect, `'` from the keyboard).
- `casefold(... COLLATE pg_unicode_fast)` is Postgres 18's case folding "to facilitate case-insensitive matching" ([string functions](https://www.postgresql.org/docs/18/functions-string.html)). `PG_UNICODE_FAST` is the builtin collation provider, so the result is the same on every Postgres 18 install, whatever the database locale. That matters here: "The libc provider doesn't support case folding, so casefold is identical to lower", and `lower` follows the database's locale. The project already makes ordering locale-independent the same way (`COLLATE "C"` on tag names).
- `normalize(..., NFC)` makes a letter typed as one character and the same letter written as a base letter plus a combining mark equal. Without it, "і" followed by U+0308 (a decomposed ї) contains "і", so `q=і` would find "їжак". With NFC on both sides it doesn't. Case folding can change the normal form ("It does not always preserve the normalized form", same page), so `normalize` runs last.
- The outer `translate` drops stress marks, so `q=замок` finds "за́мок" and `q=за́мок` finds "замок" (the owner's choice after the code review). Ukrainian marks stress with U+0301 (sometimes U+0300) on a vowel, and no Cyrillic vowel has a single character with an acute, so after NFC the mark is still a separate character and `translate` can remove it. It runs after NFC on purpose: there NFC has already merged every mark that has a single character (é, à, ѐ), so those letters keep their accents and "Accents count" holds. Measured cost: about 85 ms more per 1 000 posts of 5 000 characters (§7).
- `strpos` treats the word as plain characters, so `%`, `_` and `\` need no escaping and no search text ever acts as a pattern.

What each option does, measured:

| Option | і vs ї, г vs ґ, е vs є | `'` `’` `ʼ` equal | Locale-independent | Notes |
|---|---|---|---|---|
| `ILIKE '%…%'` | distinct | no (needs `translate` too) | no: case rules come from the database's ctype | `%`, `_`, `\` in `q` must be escaped |
| `lower()` + `strpos` | distinct | no (needs `translate`) | no: libc `lower` follows the locale | `lower('Straße')` stays `straße` |
| `casefold(… COLLATE pg_unicode_fast)` + `strpos` **(chosen, with `translate` and NFC)** | distinct | yes, with `translate` | yes | `casefold('Straße')` gives `strasse`; NFC fixes decomposed letters |
| ICU nondeterministic collation (`strength=secondary`) | distinct in root order | no: punctuation differs at primary strength, and `alternate=shifted` would drop the apostrophe altogether (м'ята = мята) | depends on the ICU version, and indexes need reindexing when ICU changes ([collation docs](https://www.postgresql.org/docs/18/collation.html)) | needs a new collation object (migration) |
| Full-text search (`to_tsvector`) | distinct | no | yes with `simple` | whole words only; the parser splits `м'ята` and `м’ята` into `м` + `ята` but keeps `мʼята` whole; Postgres 18 ships no `ukrainian` configuration (30 configurations, `russian` among them, which would stem Ukrainian wrongly) |

Measured on `postgres:18.7`: `strpos(fold('їжак'), fold('і')) = 0`, the same for ґанок/г and єнот/е; `fold('М’ЯТА') = fold('мʼята') = 'м''ята'`; `strpos(U&'\0456\0308жак', 'і') = 1` but `0` after NFC; `to_tsvector('simple', 'М''ята, м’ята і мʼята')` gives `'м':1,3 'мʼята':6 'ята':2,4`.

This follows the W3C's "Unicode canonical case fold" matching: Unicode full case folding with canonical normalisation ([Character Model: String Matching](https://www.w3.org/TR/charmod-norm/), a working draft), plus one deliberate departure: the two stress marks are dropped where they stay separate after NFC. Other marks are kept, so letters with marks (й, ї, é) stay themselves. The W3C step also normalises before folding (NFD first); that only changes the result for a few Greek combining marks, so it isn't worth a second `normalize` per row (§7 measures its cost).

A known edge: `casefold` turns `İ` (Turkish dotted capital I) into `i` plus U+0307, so `q=istanbul` doesn't find "İstanbul". It's correct Unicode folding, not Ukrainian, and not worth special code.

Another: a stress mark is ignored only where it stays a separate character after NFC. NFC composes some letter-plus-mark input before the marks are dropped, and those keep their mark: Latin "e" + U+0301 becomes é (so "Accents count" holds for decomposed input too), and Cyrillic "е" + U+0300 and "и" + U+0300 become ѐ and ѝ, so `q=е` doesn't find a grave-stressed е, typed either way. Ukrainian stress uses the acute, which no Cyrillic vowel composes with, so normal stressed text is covered. A word of stress marks only folds to an empty string, which `strpos` finds in every text; `NULLIF(fold(word), '')` makes it match no post.

### 3. One folded document per row, behind a planner fence, words as parameters

The store folds each post once, as `coalesce(title, '') || E'\n' || body`, in a subquery with `OFFSET 0` inside an `EXISTS` condition, with one `strpos(doc, fold($word)) > 0` condition per distinct word:

```sql
FROM posts
WHERE ... AND EXISTS (
  SELECT FROM (SELECT fold(coalesce(posts.title, '') || E'\n' || posts.body) AS doc OFFSET 0) AS search
  WHERE strpos(search.doc, fold($1)) > 0 AND strpos(search.doc, fold($2)) > 0
)
```

- **The `OFFSET 0` is required.** Without it Postgres flattens the simple subquery and copies the fold expression into every `strpos` condition, so a 50-word search folds each body 50 times. `EXPLAIN (VERBOSE)` on `postgres:18.7` shows the whole `NORMALIZE(casefold(translate(...)))` repeated in each condition of the flattened plan, and once, under a `Subquery Scan`, with the fence. Measured on 1 000 bodies of 5 000 characters with 50 one-character words: 12.2 s and 17.6 s flattened (two runs), 0.29 to 0.32 s with the fence, 0.65 s with the fence when every word sits at the end of each body. On the store's own SQL (task 1.3, full fold, 50 words of 2-3 characters that all sit at the end of every body, so each `strpos` scans the whole document): 18.4 s without the fence, 1.3 to 1.6 s with it. Postgres doesn't pull up a subquery that has `LIMIT` or `OFFSET`, which is why `OFFSET 0` is the usual fence. The alternative fence, a `MATERIALIZED` CTE, would fold every post before the `status` and `tag` conditions narrow the rows; the fenced subquery folds only the rows that pass them. The planner keeps it per row inside the `EXISTS` (the code review's suggestion, measured the same as the `CROSS JOIN LATERAL` form it replaced: about 330 ms for one word, 1.3 s for 50). As a condition it adds no table to the query builder, so the helper needs no type cast. Because the fence depends on planner behaviour, a test pins it (task 1.2): ordinary result tests can't see the regression.
- **Words are deduplicated.** The route keeps the first of each exactly repeated word (`q=a a a` searches for `a` once), so a long `q` can't multiply the conditions. The result is the same, since every word is required anyway.
- Words never contain whitespace, so no word can match across the newline between title and body.
- Each word is a bound parameter, folded by the same SQL expression as the document, so the API and the database can't disagree on case rules. The route only splits `q` at whitespace (JavaScript `\s`, the same set the `q` pattern uses: spaces, tabs, line breaks and the Unicode spaces) and drops empty pieces.
- The fold expression and the fenced condition live in Kysely helpers in `postgres-store.ts`, used by the list and the counts.
- `listStudioPosts` gets an optional `words: string[]` in `StudioPostQuery`. The store doesn't parse `q`; the route does.

### 4. `q` rules and messages

`q` is `Type.String({ maxLength: 100, pattern: visibleNoNul })` in `StudioPostQuery`: Ajv counts length in code points, and `visibleNoNul` (`text-patterns.ts`, linear-time) already means "at least one visible character, no NUL". `q` joins `patternMessages` and the `queryParameters` set in `problem.ts`, so a too-long value, an empty one and an array (sent twice) all get one message: "must be 1 to 100 characters with a visible character and no NUL (U+0000) character".

- **100 characters.** A search box holds a few words; 100 allows about 15 and bounds the work per row (at most 50 words). WordPress has no limit, GitHub's search limits queries to 256 characters ([GitHub search](https://docs.github.com/en/search-github/getting-started-with-searching-on-github/troubleshooting-search-queries#limitations-on-query-length)). It can grow later without breaking a client.
- **Empty or blank `q` is a 400, not "no search".** Every other parameter already rejects an empty value (`cursor=`, `tag=`), and one meaning per value keeps the cursor scope simple. A plain HTML search form sends `q=` when the box is empty, so the studio app drops an empty field before calling the API (its server code builds the API call). Alternative: treat blank as absent, like many sites do; rejected because the API would then have two spellings of "no search" and the studio would hide its own bugs.
- **NUL** is rejected by the pattern: Postgres can't hold it in text and would answer 22021, a 500.
- `q` is not trimmed or otherwise changed before the scope (§5) or the split (§3).

### 5. `q` joins the cursor scope, as a hash

A cursor from one search sent with another would return "posts after X" in a different list: not an error Postgres would notice, but a page that silently skips or repeats posts. AIP-158 requires every other list argument to match the call that issued the token ([AIP-158](https://google.aip.dev/158)), and the scope already does this for `status`, `tag`, `sort` and `order`.

Without `q` the scope stays `studio:<status>:<tag>:<sort>:<order>`, so existing cursors keep working. With `q` it gains `:<hash>`, the SHA-256 of `q` exactly as sent, in base64url (43 characters, `node:crypto`, no dependency). The parts before it are enums and a slug, which contain no `:`, so a scope with a search can't equal one without.

- A hash keeps the cursor bounded: `q` verbatim could be 100 four-byte characters, about 530 base64url characters on its own, past the 400 limit. With the hash the longest cursor measures 351 characters, so the limit stays.
- A hash also keeps search words out of the cursor itself, although the URL carrying the cursor holds `q` anyway.
- "Exactly as sent": `q=Sea` and `q=sea` find the same posts but have different scopes, so a cursor from one gets 400 with the other. A client sends back the `q` it used, so this never happens in practice, and comparing raw strings avoids a second, JavaScript copy of the fold rules that would have to match the SQL one.

### 6. Counts: a separate endpoint that follows `tag` and `q`

```text
GET /studio/posts/counts?tag=travel&q=sea
200 {"draft": 1, "published": 2}
```

- **An endpoint, not a field on the first page.** The list keeps one response shape (a `counts` field on only some pages makes every client check for it), the counts don't cost a second query on every page, and their meaning doesn't get tangled with the list's own `status` filter: a page of drafts would have to carry counts that ignore `status`. The studio fetches both in parallel on the server. Alternatives: `X-Total-Count`-style totals per list (WordPress's `X-WP-Total`) give one number for one status, so the tabs would need one request per status; AIP-158's optional `total_size` has the same limit.
- **Follows `tag` and `q`, not `status`.** GitHub's issue list does this: the "Open" and "Closed" counts follow the search and labels ([Filtering and searching issues](https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/filtering-and-searching-issues-and-pull-requests)). Counts that follow the search tell the owner which tab holds the results; counts that ignore it (mail folders) suit a sidebar. Both are one request with or without the parameters, so the UI change chooses. `status` is rejected rather than ignored: a count per status filtered by status is meaningless.
- **Shape `{ draft, published }`.** Fixed keys for the two statuses, both always present, so the client needs no lookup or zero default. A future status (the backlog mentions an "idea" status) adds a key, which is backward compatible. No `all`: the client adds two numbers. Component `StudioPostCounts`, operation `countStudioPosts`.
- **Path `/studio/posts/counts`.** A fixed sub-path of the collection, like Stripe's `GET /v1/customers/search` next to `GET /v1/customers/{id}` ([Stripe](https://docs.stripe.com/api/customers/search)). Fastify's router tries static segments before parameters, so `counts` never reaches `/:id`; ids are UUIDs, so no post can be named `counts` either. Other methods on `/studio/posts/counts` still reach the `{id}` routes and answer 404, as for any id.
- **One query:** `SELECT status, count(*) FROM posts WHERE [tag] AND [words] GROUP BY status`, missing statuses filled with 0. It shares the tag subquery and the word conditions with the list, so a post counted under `draft` is one `GET /studio/posts?status=draft` with the same `tag` and `q` lists.
- Query schema `StudioPostCountsQuery`: `tag` and `q` with the same rules and descriptions, `additionalProperties: false`.

### 7. No index now

Measured on this machine with 1 000 bodies of 5 000 characters (5 MB of text), with the fence from §3 and before stress marks were dropped: a one-word search took about 320 ms for the list and for the counts (`GROUP BY status`), and 50 words 0.3 to 0.65 s (§3); the final fold costs about 420 ms for one word (below). Of the fold, `normalize` is about 220 ms, `translate` 95 ms, `casefold` 30 ms; a plain `ILIKE` takes 65 ms. The store's own SQL (task 1.3) gives the same for one word: about 330 ms with or without the fence, since one word builds the document once either way. 50 words that all match at the end of every body take 1.3 to 1.6 s, the worst case for a 100-character `q`. With stress marks dropped (after the code review) one word takes about 420 ms and 50 words 1.35 to 1.55 s, for the list and the counts. The counts query (task 2.2) costs the same: 330 to 400 ms for one word, 1.3 to 1.8 s for 50 words with the fence, 19 to 21 s without it. The dev database has 2 posts, and a blog of a few hundred shorter posts takes a few tens of milliseconds, the same order as the rest of the request.

So no index or migration now, as the "Studio list indexes" backlog item says for sorting. That item gets the search case: at about a thousand posts, if search is slow, store the folded text in a generated column (every function in the fold is `IMMUTABLE`, which a generated column needs) and add a `pg_trgm` GIN index on it, switching `strpos` to `LIKE` with escaped wildcards, which is what the trigram index supports ([pg_trgm](https://www.postgresql.org/docs/18/pgtrgm.html#PGTRGM-INDEX)). `pg_trgm` ships with Postgres; enabling it is a migration.

Alternative: normalise posts to NFC when they are written, and drop `normalize` from the query. It would change stored data and the posts field rules for a cost that doesn't show at this size.

## Risks / Trade-offs

- [Substring search finds extra posts ("сад" in "посадка")] → The owner adds a word, a status or a tag. Whole words would miss inflected forms, which is worse.
- [`q` matches Markdown syntax and URLs (`q=https` finds every post with a link)] → Accepted (proposal, Out of scope). Stripping Markdown per row would need a parser in SQL or a stored plain-text copy.
- [Folding every body on every search costs time as posts grow] → Measured in §7; the backlog item gives the fix and when to apply it.
- [A Postgres upgrade or a query rewrite stops the fence working, and the fold runs once per word again] → The `EXPLAIN` test in tasks 1.2 and 2.2 fails when the document's fold appears more than once in the plan.
- [`casefold` behaviour could change with a Postgres major upgrade (a new Unicode version)] → The tests pin the letters this project cares about (і/ї, г/ґ, е/є, и/й, the apostrophes, ß), so an upgrade that changes them fails the suite. Nothing is stored or indexed from the fold yet, so nothing needs rebuilding.
- [Counts and list are two requests, so a post changed between them can make them disagree by one] → Accepted: the studio reloads after a change.
- [`q=Sea` and `q=sea` have different cursor scopes] → §5. A client never mixes them.

## Migration Plan

No database migration. Deploy is the usual API release; the new parameter is optional and the new route additive. Rollback is a revert.
