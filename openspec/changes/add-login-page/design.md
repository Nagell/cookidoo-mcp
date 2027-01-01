# Design

## Context

You need an editor, a browser and Node.js 22. You do not need a Cookidoo account, a database, Vercel or any knowledge of the server. No JavaScript framework and no build step: the browser loads the files as they are.

The model for the look is [dawidnitka.com](https://dawidnitka.com), above all its [login page](https://dawidnitka.com/login). Its code is public in [portfolio-nuxt](https://github.com/Nagell/portfolio-nuxt) (colours in `app/assets/styles/base/variables.css`). The current info page of this server at `/` is **not** the model.

## Goals / Non-Goals

Goals: pages people trust with a password, that are clear on a phone, look good and are easy to restyle.

Non-goals: looking like Cookidoo or Vorwerk, rebuilding the whole portfolio site, support for browsers without JavaScript.

## Decisions

### D1. Who owns which file

| This change | The server change |
| --- | --- |
| `public/ui/`, `public/login/`, `public/account/` | everything in `src/` and `api/` |
| `scripts/pages-mock.mjs`, `scripts/pages-answers.mjs` | `vercel.json`, `package.json`, database, docs |
| `test/pages.test.ts` | its own tests |

The two contracts in `docs/` belong to both. Nobody changes them alone.

No other file is on both sides, so the two branches cannot conflict. Keep tests and notes out of `public/`, because everything in there is public.

### D2. How the login page works

1. On load, `login.js` calls `GET /login/session` and fills the page: heading, countries, target and operator. Until then the form is visible but disabled.
2. On submit, it stops the normal form submission, disables the form and calls `POST /login/session`.
3. On success it goes to `redirect`. Otherwise it shows the message from [texts.md](texts.md).

Rules that protect the password:

- The form has `method="post"` and `action="/login/session"`. If the script ever fails, the browser then does not put the password into the address bar.
- Never write the password to the console, the address, `localStorage` or anywhere else.
- Put text from the server into the page with `textContent`, never with `innerHTML`.
- Only build a link from `repo_url` if it starts with `https://`. Show `contact` as plain text, or as a `mailto:` link if it contains `@`.

### D3. Nothing from outside, nothing inline

The server will send this rule (Content-Security-Policy), and the practice server sends it too, so that mistakes show up at once:

`default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`

This means: no CDN, no Google Fonts, no analytics, no `<style>` or `<script>` blocks with content, no `style="..."` and no `onclick="..."`. Write paths with a leading slash (`/ui/theme.css`). `data:` is only there for the small arrow pictures inside the CSS framework.

### D4. Look and feel

Calm, warm and clean, like a small sibling of dawidnitka.com. The pictures in [preview/](preview/) show the direction. Spacing, details and animations are yours to improve.

**Framework: Basecoat 1.5.3.** It is the shadcn design that dawidnitka.com uses, as plain CSS without React, Vue or Tailwind. Take the one ready-made file `dist/basecoat.cdn.min.css` from the npm package `basecoat-css@1.5.3` and save it as `public/ui/basecoat.css` (about 26 KB compressed). Never edit it; everything of our own goes into `theme.css`. It has classes such as `.btn`, `.field`, `.input-group`, `.card`, `.badge`, `.alert`, `.accordion` and `.dialog`, but no layout classes. Its JavaScript is not needed: use the browser's own `<details>`, `<dialog>` and `<select>`. Tested in a mockup under the rule from D3.

Rejected: Pico CSS (small too, but another look), Tailwind (needs a build step) and the components of the portfolio (bring Vue and Nuxt with them).

**Layout**

- From `60rem` width: a dark side panel on the left (`20rem` to `26rem`), the content centred in the rest. The panel stays dark in light mode too.
- Below that, the panel becomes a slim bar at the top.
- Login, in the panel: name and icon, language switch, the three steps from `texts.md`, "unofficial". On a phone only name, icon and language switch.
- Login, in the middle: heading, intro, form (at most `25rem` wide), notice, button, target line, details.
- Settings, in the panel: name and icon, language switch, links to the three sections, and at the bottom the email and **Log out**. On a phone the section links disappear; email and Log out stay.
- Settings, in the middle: one card each for account, connected apps and data (at most `42rem` wide).
- The login notice sits directly above the button and is set as normal text, at least `0.875rem`. It is the most important text on the page, so do not make it pale.

**Colours: warm stone with terracotta.** The greys come from dawidnitka.com, the accent from this project. Basecoat reads these variables, so this block in `theme.css` recolours everything:

```css
:root {
  color-scheme: light;
  --radius: 0.625rem;
  --background: #fafaf9;  --foreground: #0c0a09;
  --card: #ffffff;        --card-foreground: #0c0a09;
  --popover: #ffffff;     --popover-foreground: #0c0a09;
  --muted: #f5f5f4;       --muted-foreground: #6b645f;
  --secondary: #f5f5f4;   --secondary-foreground: #1c1917;
  --accent: #f5f5f4;      --accent-foreground: #1c1917;
  --border: #e7e5e4;      --input: #8c857f;
  --primary: #b84e28;     --primary-foreground: #ffffff;
  --ring: #b84e28;        --destructive: #b3261e;
}
.dark {
  color-scheme: dark;
  --background: #0c0a09;  --foreground: #fafaf9;
  --card: #171412;        --card-foreground: #fafaf9;
  --popover: #171412;     --popover-foreground: #fafaf9;
  --muted: #292524;       --muted-foreground: #a8a29e;
  --secondary: #292524;   --secondary-foreground: #fafaf9;
  --accent: #292524;      --accent-foreground: #fafaf9;
  --border: #292524;      --input: #78716c;
  --primary: #e8835a;     --primary-foreground: #1f0d06;
  --ring: #e8835a;        --destructive: #f2a19b;
}
```

- Text, button and accent colours have a contrast of at least 4.8 to 1, field borders at least 3.4 to 1.
- The panel is always `#0c0a09` with `#fafaf9` and `#a8a29e` as text, `#e8835a` for icons and a soft terracotta glow at the top, similar to the spotlights on dawidnitka.com. In dark mode a thin line separates it from the content.
- Terracotta is for the main button, links, focus and small icons. One filled button per view.
- Dark mode follows the system. Basecoat needs the class `dark` on `<html>`, so a small file `/ui/theme.js`, loaded in the `<head>` without `defer`, sets it before the page is drawn.

**Font and icons**

- Inter, as on dawidnitka.com: copy [inter-latin.woff2](https://github.com/Nagell/portfolio-nuxt/blob/main/public/fonts/inter-latin.woff2) to `public/ui/`, with `system-ui` behind it.
- [Lucide](https://lucide.dev) icons, only the ones in use, together in `public/ui/icons.svg`, shown with `<svg aria-hidden="true"><use href="/ui/icons.svg#eye"/></svg>`. An icon always stands next to text or the button has an `aria-label`.
- Headings tight and semi-bold (`1.625rem`, `-0.025em`), text `16px`. Input text at least `16px`, otherwise iPhones zoom in.
- Everything you can tap is at least `44px` high. Basecoat's controls are smaller, so raise them in `theme.css`.
- Basecoat (MIT), Inter (OFL) and Lucide (ISC) ask for their licence texts to be kept: put them in `public/ui/LICENSES.txt`.

**Movement**

- Opening: heading, text and form come in one after the other with a little blur and `8px` of movement, as on dawidnitka.com, `500ms` at most and only once. Nobody has to wait for it: the form can be used at once.
- Feedback up to `200ms`: hover and press on buttons, focus ring, eye icon, arrow of the button moving a little, details opening, message appearing, a removed app folding away.
- While waiting, the button keeps its size and shows a spinner next to its text. On success it shows a check mark, but the redirect does not wait for it.
- CSS only, no animation library. With `prefers-reduced-motion: reduce`, nothing moves; only the spinner may stay.

**States to design**, each in light and dark

- Login: loading, ready, field focused, waiting, message above the button, form replaced by a message, details open.
- Settings: loading, ready, no connected app, current app with an ended login, saving the country, confirmation dialog, message, visit ended, logged out, everything deleted.

**Do not**

- use Cookidoo's or Vorwerk's logo, name as a logo, green or page layout. The pages must never look like theirs: that would be misleading, and browsers block such copies as phishing
- use seals or phrases such as "100% secure"
- hide or shorten the notice
- add fields, cookies, tracking or a newsletter

### D5. Files

| File | Content |
| --- | --- |
| `public/ui/basecoat.css` | the framework, unchanged |
| `public/ui/theme.css` | colours, font, side panel, layout, movement |
| `public/ui/theme.js` | dark mode |
| `public/ui/common.js` | what both pages need: language, requests with a time limit, messages |
| `public/ui/icons.svg`, `inter-latin.woff2`, `LICENSES.txt` | icons, font, licences |
| `public/login/index.html`, `login.js` | login page |
| `public/account/index.html`, `account.js` | settings page |

The server change reuses `public/ui/` for the info page later, so nothing in `theme.css` should only work on one page without need.

### D6. Languages

Both languages are in the page. The first one is the saved choice in `localStorage` under `lang` (`de` or `en`, shared with the info page), otherwise German for a German browser and English for all others. Switching keeps what the user has typed. Dates use `Intl.DateTimeFormat` in the chosen language.

### D7. Practice server

`node scripts/pages-mock.mjs` serves `public/` at `http://localhost:4000` with the rule from D3 and plays the server. It needs no packages and never prints a password. It keeps its data in memory, so a restart resets everything.

**Login:** open `/login/?r=connect`, `?r=renew`, `?r=account`, `?r=local` (target is an app on this computer) or `?r=expired`. Any email logs in after one second, except:

| Email | Answer |
| --- | --- |
| `wrong@example.com` | `invalid_credentials` |
| `limit@example.com` | `too_many_attempts` with `retry_after_s: 840` |
| `other@example.com` | `different_account` |
| `unknown@example.com` | `nothing_stored` |
| `late@example.com` | `request_expired` |
| `cookidoo@example.com` | `cookidoo_unavailable` |
| `down@example.com` | `unavailable` |
| `broken@example.com` | status 500 with text that is not JSON |
| `slow@example.com` | logs in after 12 seconds |

After `connect`, `renew` and `local` it goes to a small page that says "Done", after `account` to `/account/`. It answers `invalid_input` when a field is missing.

**Settings:** `/account/` without a login leads to `/login/?r=account`. These addresses skip the login:

| Address | Shows |
| --- | --- |
| `/account/#t=demo` | three apps: the current one, another one and one whose login has ended |
| `/account/#t=renew` | the current app's login has ended, so it can log in again |
| `/account/#t=empty` | no connected app |
| `/account/#t=short` | like `demo`, but the visit ends after 10 seconds |
| `/account/#t=fail` | opens, but every change is answered with `unavailable` |
| `/account/#t=down` | `unavailable` when opening |
| `/account/#t=expired` | `login_required`, so it leads to the login |

A browser does not reload when only the part behind `#` changes, so open each one in a new tab. Disconnecting the current app answers `revoked`, everything else `expires`.

It listens on `127.0.0.1` and port 4000. `HOST` and `PORT` change that, for cloud machines whose preview needs it.

### D7a. Showing the pages without a computer

The pages may be built in the cloud and looked at on a phone. Vercel's preview link only shows messages, and may not open for everyone.

- **Plan A:** run the practice server in the agent's cloud machine and open it with the agent's own preview, such as the browser preview of Codex Cloud. Everything works there, but usually only the signed-in person can open it.
- **Plan B:** a demo without any server. `node scripts/pages-mock.mjs --demo <folder>` writes a copy of the pages to a folder outside the repository. In the copy, a small script answers the requests in the browser, and a start page links to every state from the tables above. The folder works on any simple web host, for example as a ChatGPT Site, and can be shared as a link.
- **Always:** pictures of the states in the pull request.

Practice server and demo take their answers from the same file, `scripts/pages-answers.mjs`, so they cannot drift apart.

Rules for the demo, because it is a login form on a foreign address:

- A bar at the top of every page says: "Demo. Please do not enter real login data." / "Demo. Bitte keine echten Zugangsdaten eingeben."
- Email and password are filled in with invented values, and nothing that is typed leaves the browser.
- Share the link only with the people who review it, and take it down after the merge. Never put the demo into `public/`, because that goes live.

### D8. How the settings page works

`account.js` follows the opening steps in [docs/account-contract.md](../../../docs/account-contract.md) and then shows three cards:

- **Account:** the Cookidoo email (cannot be changed here) and the country. A new country is saved as soon as it is chosen, with a short "Saved". If saving fails, the old one comes back.
- **Connected apps:** name, connected since, last used. A badge marks the current app and apps whose login has ended. Every app has **Disconnect**. The current app also has **Log in again** when its login has ended; for other apps a line says to open the settings from that app.
- **Your data:** the same details as on the login page, and **Delete everything**.

Disconnecting and deleting open a `<dialog>` that says what will be removed. "Cancel" has the focus at first, and Escape closes it. Nothing is sent before the user confirms.

**Log out** sits in the side panel and needs no confirmation, because it only ends this visit. The page then says that the AI apps stay connected, so that nobody takes it for disconnecting.

After logging out, deleting or an ended visit, the page removes email and apps from the screen. It also asks the server again when it is restored with the back button (`pageshow` with `persisted`), so that old data does not reappear on a shared computer.

The ticket is removed from the address before anything else happens, and never stored or logged. Names of apps go into the page with `textContent`.

### D9. Security checklist

For whoever builds the pages and whoever reviews them. Most points are explained above; this is the list to tick off.

Password and ticket:

- [ ] The password only goes to `/login/session`, and the ticket only to `/account/session`. Neither appears in the console, the address bar, `localStorage` or an error message. The only thing in `localStorage` is `lang`.
- [ ] The form has `method="post"`, so the password cannot end up in the address if the script fails (D2).
- [ ] The ticket is removed from the address bar before the first request (D8).

Page content:

- [ ] Everything from the server goes in with `textContent`. No `innerHTML`, `insertAdjacentHTML`, `document.write` or `eval`.
- [ ] The redirect is checked with `new URL` as in the login contract, and `javascript:` and `http://localhost.example.com` are refused.
- [ ] Nothing loads from another server, and the pages work under the rule from D3 without loosening it.
- [ ] After logging out, deleting or an ended visit, no personal data is left on the screen, also after the back button.

Repository:

- [ ] Only the files from D5, `scripts/pages-mock.mjs`, `scripts/pages-answers.mjs`, `test/pages.test.ts` and the ticks in `tasks.md` are in the pull request. No change to `package.json`, the lockfile, `.github/` or `vercel.json`.
- [ ] The copied files are the originals. SHA-256 of `basecoat.css`: `9a833021fbf975c646535497515c0eb5d20fb0fefd957c7bd99720017a967cac`. Of `inter-latin.woff2`: `94ebe9c247ba14fd314a779358315f3e9dd2356c0e8070f42b208db2d5e21d6a`.
- [ ] The practice server listens on `127.0.0.1` unless told otherwise and serves nothing outside `public/`.
- [ ] The demo follows its rules in D7a, and no demo code is in `public/`.
- [ ] No real Cookidoo login was used for testing, and the pictures show invented data only. The practice server accepts any password, so there is no need for a real one.

The server checks everything again on its side. The pages are not the only protection, but they are the only place that sees the password before it is sent.

## Risks / Trade-offs

- **The contract is wrong or incomplete** → both sides test against its examples, and the server change tries the real page before the release.
- **The texts still change** → each page keeps them in one place in its script.
- **The preview on Vercel shows only messages**, because the addresses behind the pages do not exist yet. Use the practice server or the demo (D7a).
- **The framework is a copy in the repository**, so it gets no automatic updates. It is only CSS, pinned to one version, and can be replaced by a newer file.
