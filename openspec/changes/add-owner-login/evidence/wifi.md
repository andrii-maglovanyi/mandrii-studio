# Sign in for real, with the owner (task 4.4)

2027-01-01, on the owner's Mac (`MacBook-Pro.local`, LAN address 192.168.1.90) and Android phone (Chrome), on the home Wi-Fi. Set up by following `studio/README.md`: mkcert installed (`brew install mkcert`, `mkcert -install`), the certificate made for `MacBook-Pro.local localhost 127.0.0.1` (the README's command now creates `certs/` first, which mkcert doesn't), mkcert's `rootCA.pem` installed on the phone as a CA certificate, `.env` with the Resend key, `CONTACT_EMAIL_FROM="Mandrii Studio <hello@mandrii.com>"`, `OWNER_EMAIL=hello@mandrii.com` and `STUDIO_URL=https://MacBook-Pro.local:3002`. The API ran with `npm run dev -w api`, the studio with `STUDIO_HOST=MacBook-Pro.local API_URL=http://127.0.0.1:3000 SITE_URL=http://127.0.0.1:3001 npm run wifi -w studio`, first at 12:02 (before the second code review's fixes) and again at 16:53 on `e90ecef`, with every fix in.

## What the owner checked

| Check | Result |
|---|---|
| The phone opens https://MacBook-Pro.local:3002 with no certificate warning, once mkcert's root is a CA certificate under Trusted credentials > User ("mkcert development CA") | Works. Before that, Chrome showed "Your connection is not private"; a "Proceed" there is no substitute (the README now says so). |
| Request a link on the phone, switch to the mail app and back, open the link in the same browser, press Sign in | Works (`wifi-android-sign-in.jpeg`, `wifi-android-check-email.jpeg`, `wifi-android-posts.jpeg`). A link opened a second time was refused ("Link expired"). |
| Edit and save a draft on the phone | Works. |
| `https://localhost:3002` on the laptop lands on `https://macbook-pro.local:3002`, still signed in | Works. |
| A link requested on the laptop and opened on the phone signs in the phone, not the laptop | Works. |
| An expired link | Works: "Link expired" with "Get a new link". |
| The session ended with the README's emergency command while an edit was open (18:05: 4 sessions deleted, and the unused link); Save kept the text with the signed-out toast; Sign in from the toast, then Save | Works: the API answered the editor's next request with 401 at 18:06:05, and the owner signed in again and saved. |
| Sign out | Works, on both devices. |
| From the phone, `http://192.168.1.90:3002` gives no page and `http://192.168.1.90:3000` doesn't answer | Works. |

The owner reported the results in the chat ("all works good") and sent the phone screenshots. Three are kept here; the email with its link and the certificate details (which name the Mac's user and network) are left out.

## What the servers logged

- The API: sign-in links answered 202 and sessions 201; the only 401 was the editor's request after the emergency command. No errors or warnings apart from the Turnstile test-secret notice, expected outside production.
- The Wi-Fi studio: no `failed to get redirect response` and no errors in its output.

## Found on the way, fixed in this change

- `mkcert -cert-file certs/studio.pem …` fails when `certs/` doesn't exist: the README's command now runs `mkdir -p certs` first (`4c375a6`).
- The README only covered the iPhone; it now covers iPad and Android, and Firefox on the Mac (`brew install nss`) (`4c375a6`).
- A `Name <address>` sender in `.env` must be quoted, or the emergency command's `. ./.env` reads `<` as a redirect: `.env.example` now says so (`4c375a6`).
