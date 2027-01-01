# Sign in for real, with the owner (task 4.4)

2027-01-01, on the owner's Mac and Android phone (Chrome), on the home Wi-Fi. Set up by following `studio/README.md`: mkcert installed (`brew install mkcert`, `mkcert -install`), the certificate made for the Mac's `.local` name, `localhost` and `127.0.0.1` (the README's command now creates `certs/` first, which mkcert doesn't), mkcert's `rootCA.pem` installed on the phone as a CA certificate, and `.env` with the Resend key, a quoted `CONTACT_EMAIL_FROM`, `OWNER_EMAIL` and `STUDIO_URL` at the Mac's `.local` name on port 3002. The API ran with `npm run dev -w api`, the studio with `npm run wifi -w studio` and `STUDIO_HOST` set to the Mac's `.local` name.

## Two runs

- **Run 1, from 12:02**, built from `96bbc04` (the branch after task 4.3 and its backlog commit), before tasks 5.1-5.3 and the code reviews' fixes. The phone screenshots are from this run, 12:38-12:58.
- **Run 2, from 16:53**, built from `8eb81a3`, after the second code review's fixes. The owner went through the remaining checks and reported them together ("all works good", 18:07), without screenshots.
- **Not run on the devices:** the commits after `8eb81a3` (`f506914` the publish dialog guard, the mockup fixes, the third code review's fixes). They are covered by the automated tests and CI only.

## What the owner checked

| Check | Run | How it's known |
|---|---|---|
| The phone opens the studio with no certificate warning, once mkcert's root is a CA certificate under Trusted credentials > User ("mkcert development CA"). Before that Chrome showed "Your connection is not private"; its "Proceed" is no substitute (the README now says so). | 1 | Screenshots in the chat (not kept: they name the Mac's user and network) |
| On the laptop: request a link, switch to Mail and back, sign in, edit and save | 2 | Owner's overall report only, not checked step by step |
| On the phone: switch to the mail app and back before opening the link | 1 | Not separately checked: the owner opened the emailed link from Gmail |
| Request a link on the phone, open it in the same browser, press Sign in, land on the post list | 1 | `wifi-android-sign-in.jpeg`, `wifi-android-check-email.jpeg`, `wifi-android-posts.jpeg`; API log: `POST /auth/sign-in-links` 202, `POST /auth/sessions` 201 at 12:45:28, 12:47:07 and 12:58 |
| A link opened a second time is refused | 1 | API log: `POST /auth/sessions` 400 at 12:45:42 |
| Edit and save a draft on the phone | 2 | Owner's report |
| `https://localhost:3002` on the laptop lands on the `.local` address, still signed in | 2 | Owner's report (and the proxy's redirect, checked with curl during task 4.3 on port 3212: a navigation to `localhost` got a 307 to the `.local` address) |
| A link requested on the laptop and opened on the phone signs in the phone | 2 | Owner's report |
| An expired link says "Link expired" | 2 | Owner's report |
| The session ended with the README's emergency command during an edit (18:05: 4 sessions deleted, and the unused link); Save kept the text with the signed-out toast; Sign in from the toast, then Save | 2 | Owner's report; API log: the editor's next request (`GET /studio/posts/{id}`) answered 401 at 18:06:05, then 200s after signing in again |
| Sign out, on both devices | 2 | Owner's report |
| From the phone, plain `http://` to the Mac's LAN address on 3002 gives no page, and on 3000 doesn't answer | 2 | Owner's report |

## What the servers logged

These lines were read from the two servers' output during the runs; the logs themselves were in the session's scratch folder and weren't kept.

- The API: sign-in links 202, sessions 201 (and the one 400 above), and one 401: the editor's request after the emergency command. No errors or warnings apart from the Turnstile test-secret notice, expected outside production.
- The Wi-Fi studio: no `failed to get redirect response` and no errors in its output, in either run.

## Found on the way, fixed in this change

- `mkcert -cert-file certs/studio.pem …` fails when `certs/` doesn't exist: the README's command now runs `mkdir -p certs` first (`4c375a6`).
- The README only covered the iPhone; it now covers iPad and Android, and Firefox on the Mac (`brew install nss`) (`4c375a6`).
- A `Name <address>` sender in `.env` must be quoted, or the emergency command's `. ./.env` reads `<` as a redirect: `.env.example` now says so (`4c375a6`).
