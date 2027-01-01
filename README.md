<a id="readme-top"></a>

<!-- PROJECT SHIELDS -->
[![MIT][license-shield]][license-url]
[![LinkedIn][linkedin-shield]][linkedin-url]

<!-- PROJECT LOGO -->
<br />
<div align="center">
  <a href="https://github.com/Nagell/cookidoo-mcp">
    <img src="/assets/icon.svg" alt="Logo" width="80" height="80">
  </a>

  <h3 align="center">Cookidoo-MCP</h3>

  <p align="center">
    Unofficial, self-hosted connector (MCP server) that lets your AI app write Thermomix TM7 recipes into your own Cookidoo account. Made for Claude, with a skill that teaches it how to write them well. ChatGPT is prepared, but not tested yet
    <br />
    <br />
    <a href="https://github.com/Nagell/cookidoo-mcp/issues/new?labels=bug">Report Bug</a>
    ·
    <a href="https://github.com/Nagell/cookidoo-mcp/issues/new?labels=enhancement">Request Feature</a>
  </p>
</div>

<!-- TABLE OF CONTENTS -->
<details>
  <summary>Table of Contents</summary>
  <ol>
    <li><a href="#quick-start">Quick start</a></li>
    <li>
      <a href="#about-the-project">About The Project</a>
      <ul>
        <li><a href="#tools">Tools</a></li>
        <li><a href="#built-with">Built With</a></li>
      </ul>
    </li>
    <li>
      <a href="#getting-started">Getting Started</a>
      <ul>
        <li><a href="#prerequisites">Prerequisites</a></li>
        <li><a href="#hosting">Hosting</a></li>
        <li><a href="#moving-from-the-google-version">Moving from the Google version</a></li>
        <li><a href="#adding-the-connector-in-claude">Adding the connector in Claude</a></li>
        <li><a href="#local-development">Local development</a></li>
      </ul>
    </li>
    <li><a href="#signing-in-settings-and-deletion">Signing in, settings and deletion</a></li>
    <li><a href="#security-model">Security model</a></li>
    <li><a href="#limitations">Limitations</a></li>
    <li><a href="#roadmap">Roadmap</a></li>
    <li><a href="#disclaimer">Disclaimer</a></li>
    <li><a href="#license">License</a></li>
    <li><a href="#contact">Contact</a></li>
    <li><a href="#acknowledgments">Acknowledgments</a></li>
  </ol>
</details>

<!-- QUICK START -->
## Quick start

<p align="center">
<a href="https://github.com/Nagell/cookidoo-mcp/raw/main/skills/cookidoo.skill"><img src="https://img.shields.io/badge/Download-Claude%20skill-D97757?style=for-the-badge" alt="Download the Claude skill"></a>
</p>

Server address:

```text
https://cookidoo-kerngesund-mcp.vercel.app/mcp
```

<sub>The instance I host for family and friends. You sign in with your own Cookidoo account; read the <a href="#security-model">security model</a> first. Opening the address in a browser shows a short page with these steps. Running your own fork? Use your own address; the page shows it automatically, and set `REPO_URL` to your repository.</sub>

1. **Download** the skill with the button above.
2. **Add the skill** in Claude: Plugins → **Add** → Upload plugin, then pick the file.
3. **Add the connector** in Claude: Plugins → **Add** → Add custom connector, paste the address, keep the defaults and log in with your Cookidoo account.
4. **Cook:** open a new chat and ask, e.g. "Create this recipe in Cookidoo: &lt;link&gt;".

<sub>[What the skill does](skills/cookidoo/SKILL.md) · [Upload not working?](https://support.claude.com/en/articles/12512180-use-skills-in-claude) · [Connector details](#adding-the-connector-in-claude) · [Host your own](#getting-started)</sub>

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- ABOUT THE PROJECT -->
## About The Project

Cookidoo has no public API and typing a recipe into the editor step by step on a phone is miserable. With this server you ask your AI app instead, and it saves the finished recipe under "Created Recipes" in your own Cookidoo account. It works with Claude on the web, on the desktop and on the phone. ChatGPT should work the same way, but nobody has tried it yet. Everyone who connects uses their own account. Recipes include the guided-cooking part: time, temperature and speed (plus reverse and soft) as tappable settings, and ingredients as weighable chips.

It runs on Vercel, so it works from the phone with your computer off. The recipes were checked on a real TM7.

The AI writes the step text. The server attaches the settings and chips, computes the positions, fills in the Thermomix symbols (U+E003 reverse, U+E002 soft) from readable words like "Linkslauf"/"reverse" or "Stufe soft", and validates values the way the Cookidoo editor does. If something looks off it hands back warnings instead of silently saving a broken step: label and values that disagree, a label that says reverse or soft without the flag set, or more than one cooking action in a single step.

The seven editor modes (Teig kneten, Turbo, Anbraten, Dampfgaren with the Varoma, Pürieren, Erwärmen, Reis kochen) work too. For those the server writes the label itself, exactly as the Cookidoo editor does, in German or English depending on the Cookidoo country you chose. A recipe can get a photo, either from a link or from an openly licensed image search, with the credit added to the tips.

```text
AI app (Claude, ChatGPT untested)        Browser
   |  MCP over Streamable HTTP,             |  login page and settings page:
   |  OAuth 2.1 + PKCE                      |  Cookidoo email and password, once
   v                                        v
Vercel function (Hono, fra1)
   |  signs in, validates, builds           |  accounts and encrypted
   |  annotations, rate limits              |  Cookidoo tokens
   |                                        v
   |                                     Neon Postgres (Frankfurt)
   |  app-style OAuth + PKCE, each user's own tokens
   v
Cookidoo (Vorwerk CIAM + recipe endpoints)
```

### Tools

| Tool               | What it does                                                                                         |
| ------------------ | ---------------------------------------------------------------------------------------------------- |
| `create_recipe`    | Creates a recipe with ingredients, steps (settings, modes, chips), yield, hints, devices and a photo |
| `update_recipe`    | Updates ingredients and steps together, or devices/times/yield/hints/photo alone. No renaming        |
| `get_recipe`       | Returns a recipe with its steps as editable parts                                                    |
| `list_recipes`     | Lists your Created Recipes                                                                           |
| `find_image`       | Searches openly licensed photos (Openverse) and returns license, author and source                   |
| `delete_recipe`    | Deletes one recipe, only when you confirm its exact name                                             |
| `account_settings` | Gives you a link to your settings: country, connected apps, logging in again and deletion            |

Yield units: bottle, cup, glass, gram, jar, litre, ounce, portion, piece, slice. Devices: TM7 (default), TM6, TM5. Browning and steaming exist only on the TM7, manual Varoma only on TM6/TM5 recipes, the same as in the editor.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

### Built With

- [![TypeScript][TypeScript]][TypeScript-url]
- [![Hono][Hono]][Hono-url]
- [![MCP][MCP]][MCP-url]
- [![Zod][Zod]][Zod-url]
- [![Vitest][Vitest]][Vitest-url]
- [![Vercel][Vercel]][Vercel-url]

Plus [Neon](https://neon.com/) for the database and [jose](https://github.com/panva/jose) for the tokens. Source lives in `src/`, one folder per layer: `http/` (Hono app, OAuth routes and the addresses behind the login and settings pages), `mcp/` (server and one file per tool), `services/` (recipe and image work), `domain/` (modes, device rules and the step builder), `cookidoo/` (login and API client), `accounts/` (database and encryption), `auth/` (the tokens and links this server issues), `config/`, `constants/` and `i18n/` (one file per label language). The Vercel entry point is `api/index.ts`. Database changes are the numbered SQL files in `migrations/`, applied by `scripts/migrate.ts`. Tests sit next to the code they test, shared helpers in `test/support/`. The Claude skill lives in `skills/cookidoo/`; a pre-commit hook rebuilds the download (`skills/cookidoo.skill`) from the staged files whenever the folder changes, and CI fails if the two drift apart (`pnpm skill:pack` rebuilds it by hand). Only files git tracks are packed, so `git add` a new reference file first; packing fails if a link in the skill points to a file that is not in it (custom skills need a paid Claude plan with code execution on, and the `.skill` file is a ZIP, so rename it if a file picker wants `.zip`). Only `public/` is served statically.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- GETTING STARTED -->
## Getting Started

### Prerequisites

- [Node.js](https://nodejs.org/en/) 22.19 or newer (older versions cannot run the TypeScript script for the database)
- pnpm

  ```sh
  npm install pnpm -g
  ```

- A [Vercel](https://vercel.com/) account (the free Hobby plan is enough for personal use)
- A [Neon](https://neon.com/) database. You create it from Vercel below, and the free plan is enough for a few people
- A Cookidoo account. More than 10 Created Recipes needs an active Cookidoo subscription

### Hosting

Before you start: everyone who has the address and a Cookidoo account can use your server, there is no list of allowed people. Their login passes through your server and you store their email. You are responsible for that data, and your name and contact are shown on the login and settings pages. Have the texts of both pages checked before you open the server to others.

**1. Create the project.** Run the commands one by one.

```bash
# Clone the repository
git clone https://github.com/Nagell/cookidoo-mcp.git
cd cookidoo-mcp

# Install dependencies
pnpm install

# Log in to Vercel (opens the browser once)
pnpm dlx vercel login

# Create the project and link this folder to it
pnpm dlx vercel link --yes --project cookidoo-mcp
```

**2. Turn on the system variables.** In the Vercel dashboard, open the project → Settings → Environment Variables and turn on **Automatically expose System Environment Variables**. The build needs `VERCEL_ENV` to know whether it may change the database, and stops without it.

**3. Create the database.** Install the [Neon integration](https://vercel.com/marketplace/neon) from the Vercel Marketplace ([Neon's guide](https://neon.com/docs/guides/vercel-managed-integration)):

- Region: **Frankfurt**, next to the Vercel function (`fra1` in `vercel.json`).
- Leave Auth, Realtime and OIDC tokens off. The server needs a `DATABASE_URL` with a password.
- Connect it to your project for **Production** only, without a connection name. This sets `DATABASE_URL`. The other variables it sets are not used.
- Set the compute size to the minimum of 0.25 CU (Storage → your database → Settings → Change Configuration), so that the free hours last longer.

**4. Set the other variables.** Replace every `<...>` placeholder before running a line. They are also listed in `.env.example`.

```bash
# Public URL of the deployment: https, no path.
# It is https://<project>.vercel.app (shown by `vercel link`)
pnpm dlx vercel env add PUBLIC_BASE_URL --environment production --value "https://<project>.vercel.app" --yes

# Your copy of this repository: the pages link to it, and the info page to the skill download there
pnpm dlx vercel env add REPO_URL --environment production --value "https://github.com/<you>/cookidoo-mcp" --yes

# Who runs this server. Everyone can see both on the login and settings pages
pnpm dlx vercel env add OPERATOR_NAME --environment production --value "<your name>" --yes
pnpm dlx vercel env add OPERATOR_CONTACT --environment production --value "<contact@example.com>" --yes

# The server's own key for the tokens it issues. Generated and piped straight in,
# so it never touches your disk
openssl rand -base64 32 | tr -d '\n' | pnpm dlx vercel env add AUTH_SECRET --environment production

# Protects the daily cleanup job. Vercel sends it along by itself
openssl rand -hex 32 | tr -d '\n' | pnpm dlx vercel env add CRON_SECRET --environment production
```

| Variable | What it is |
| --- | --- |
| `PUBLIC_BASE_URL` | address of this server, without a path |
| `REPO_URL` | https address of your repository |
| `OPERATOR_NAME`, `OPERATOR_CONTACT` | who runs the server, shown to users |
| `DATABASE_URL` | the database, set by the Neon integration |
| `AUTH_SECRET` | at least 32 random bytes, base64 |
| `CRON_SECRET` | at least 16 characters without spaces |

All of them are required. The server does not start if one is missing.

**5. Deploy.**

```bash
# Variables only take effect after a new deploy, so run this again after every change
pnpm dlx vercel deploy --prod
```

The production build applies the missing files from `migrations/` to the database before the new version goes live. If one fails, the build fails and the old version stays online. A daily job (`/cron/cleanup`) deletes expired data.

For deploys on every merge, connect the repo once in Vercel (Project → Settings → Git). PRs then get preview deploys too. They skip the database changes and show the static pages, but every address of the server fails there, because the variables are set for production only. That is expected: the tests cover a PR, and production is checked after the merge. CI (`.github/workflows/ci.yml`) runs typecheck and tests on each PR, and a branch ruleset on `main` that requires the `typecheck-and-test` check keeps failing code out.

### Moving from the Google version

Only for servers that ran the old version with Google sign-in and one shared Cookidoo account. The order matters, because a merge to `main` deploys at once and the server is then open to everyone with a Cookidoo account.

1. Do steps 2 and 3 above and set `OPERATOR_NAME`, `OPERATOR_CONTACT` and `CRON_SECRET`. Keep `PUBLIC_BASE_URL`, `REPO_URL` and `AUTH_SECRET`. Leave the old variables in place.
2. Merge the login and settings pages (`add-login-page`) and have their texts checked.
3. Merge the account linking (`add-cookidoo-account-linking`). The build creates the tables.
4. Every earlier sign-in ends. Connect again in Claude, log in with your Cookidoo account, then create and delete a test recipe. After that, tell the others to do the same.
5. When everything works, remove `COOKIDOO_EMAIL`, `COOKIDOO_PASSWORD`, `COOKIDOO_COUNTRY`, `COOKIDOO_LOCALE`, `ALLOWED_EMAILS`, `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in Vercel, and delete the Google OAuth app. Do this last: going back to the old version needs them.

### Adding the connector in Claude

1. Plugins, Add, Add custom connector.
2. URL: `<PUBLIC_BASE_URL>/mcp`. Leave the OAuth fields empty.
3. Connect. Your browser opens the login page of the server. Check that the address is your server, log in with your Cookidoo email and password and choose your country.

Then try one of these:

```text
Create a Cookidoo recipe for a simple tomato soup. Use the TM7 guided cooking:
sauté the onions for 3 min at 120 °C on speed 1, then cook 20 min at 100 °C
on speed 2 and blend until smooth. Serves 4.
```

```text
Find me the best recipe for shakshuka for 2 people and convert it for the TM7,
with guided-cooking settings for every step. Put the source link in the tips
and save it to Cookidoo.
```

```text
Add a photo to my lentil soup recipe. Find an openly licensed one and tell me
whose it is.
```

The second one needs web search turned on in Claude. Claude finds and converts the recipe; the server only saves what Claude sends.

Signing in from ChatGPT is prepared but not tested yet. [`skills/recipe-instructions.md`](skills/recipe-instructions.md) has short instructions to paste into an AI app that cannot use the Claude skill.

### Local development

```bash
pnpm typecheck
pnpm test
```

Without a database, the Postgres tests are skipped. To run them too, as CI does, start an empty Postgres, for example with Docker. Each test file creates its own database and drops it afterwards. Never point this variable at a real database.

```bash
docker run --rm -d --name cookidoo-test-db -e POSTGRES_PASSWORD=postgres -p 5432:5432 postgres:17
TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5432/postgres pnpm test
```

To run the server itself, copy `.env.example` to `.env` (git ignores it), fill it in and set `PUBLIC_BASE_URL=http://localhost:3000`. The server reaches its database through Neon's HTTP driver, so a plain local Postgres does not work here. Use a separate Neon project or branch, never the production database.

```bash
# Create the tables in the database from .env
VERCEL_ENV=production node --env-file=.env scripts/migrate.ts --run

# `vercel dev` finds no server routes while vercel.json has a build command, so use a copy without it
node -e 'const { buildCommand, ...rest } = require("./vercel.json"); const fs = require("fs"); fs.mkdirSync(".vercel", { recursive: true }); fs.writeFileSync(".vercel/dev.json", JSON.stringify(rest))'
pnpm dlx vercel dev --local --local-config .vercel/dev.json
```

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- ACCOUNTS -->
## Signing in, settings and deletion

1. Claude opens the login page of this server in your browser.
2. You enter your Cookidoo email and password and choose your country: Germany, Austria, Switzerland (German) or the United Kingdom.
3. The server logs in to Cookidoo once, drops the password and stores the Cookidoo tokens encrypted. Then the browser goes back to Claude.

Every AI app you connect gets its own connection with its own login. The country is shared by all of them. A connection ends after 30 days without use and at the latest 90 days after you connected. If only the Cookidoo login has ended, Claude gives you a link to log in again without connecting again.

To open your settings, ask Claude to open the Cookidoo settings, or open `<PUBLIC_BASE_URL>/account` and log in with Cookidoo. The link from Claude works once and for 15 minutes. Do not share it: whoever opens it first gets into your settings. There you can:

- change the country, which also sets the site your recipes are saved on and the language of the labels
- see your connected apps and disconnect one
- delete everything stored about you. Your recipes stay in Cookidoo
- log out, which only ends this visit. Your apps stay connected

If you open the settings from Claude, disconnecting that app also asks Cookidoo to cancel its tokens right away. The tokens of other apps cannot be cancelled there, because the server cannot read them. Their only copy is deleted here, and they expire at Cookidoo within 30 days.

If you do nothing, a connection is deleted 30 days after its Cookidoo login has ended. Your email and country are deleted once no connection is left.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- SECURITY -->
## Security model

You type your Cookidoo password into a page that is not from Vorwerk. Only do this if you trust the person who runs the server. They could change the code and read passwords and tokens while requests pass through. No encryption on this server can prevent that.

With the code as it is here:

| Data | Who can read it |
| --- | --- |
| Cookidoo password | the server, for the moment of the login. It is not stored or logged |
| Cookidoo tokens | the server, during a request from your AI app. They are stored encrypted, and the key is only inside the tokens your AI app keeps. The database and all server secrets together cannot decrypt them, only together with a token from your AI app or an unused settings link |
| Email, Cookidoo account id, country, names of the connected apps, times | the operator, in the database. Neon and Vercel host it |
| Email and IP address of login attempts | nobody directly: they are stored as keyed hashes and deleted by the daily job after an hour or more |
| Recipes | not stored here. They pass through the server on the way to Cookidoo |

- The tokens are valid for the whole Cookidoo account. The server only uses them for Created Recipes.
- Everyone with a Cookidoo account can sign in. There is no list of allowed people and no way to block one person without changing the code.
- Login limits, also counting successful logins: 5 per email and 10 per IP address in 15 minutes, and 100 per hour for the whole server.
- OAuth 2.1 with dynamic client registration and PKCE (S256). Only the callback addresses of Claude and ChatGPT and apps on your own computer are accepted.
- Codes, access tokens and refresh tokens are encrypted with `AUTH_SECRET`. The connection is looked up on every request, so disconnecting works at once.
- Refresh tokens are not replaced on use. A stolen one works until you disconnect the app, for 90 days at most.
- Rotating `AUTH_SECRET` signs everyone out, and everyone has to log in to Cookidoo again.
- Deleted data can stay in Neon's change history for about 6 hours (free plan).
- The server's own logs contain method, path, status and duration, and for errors the step that failed. No passwords, tokens or request bodies.
- Deleting a recipe takes its exact name as confirmation and only ever removes one recipe. The tool is marked destructive, so Claude asks you first. No bulk delete.
- Photos from a link are fetched over https only, from public hosts only, with a 10 MB cap and no redirects to other hosts. The download goes to the same address that was checked.
- Rate limit: 20 tool calls per 10 minutes per user, counted per server instance.
- The Cookidoo login uses the app-style flow (authorization code + PKCE against Vorwerk's CIAM, client `mobile-android`).

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- LIMITATIONS -->
## Limitations

- The Cookidoo login sits behind Cloudflare and needs a browser User-Agent. If Vorwerk changes that, login breaks first. This is the known weak spot.
- Validation mirrors the Cookidoo editor: manual temperatures 37, 40-120 in 5° steps and 98, speeds soft and 0.5-10, nothing above speed 6 with heat, at most 99 minutes; each mode has the editor's own ranges and time limits.
- Cookidoo sites: Germany, Austria, Switzerland (German) and the United Kingdom. Creating recipes on the Austrian and Swiss sites was not tested yet.
- Labels exist in German and English.
- Cookidoo accounts without a password cannot be linked.
- The free Neon plan pauses the database after 5 minutes without use, so the first call afterwards takes a little longer. If its monthly hours run out, the server stops for everyone until the next month. Nothing is deleted.
- All users share one anonymous limit for the image search. When it is used up, recipes still work.
- Not supported: Slow Cooking and other TM7 modes the created-recipe editor doesn't offer, and ingredient or step groups.
- Photos are always cropped to a centred square.
- Recipes can't be renamed through the server; do that on cookidoo.de.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- ROADMAP -->
## Roadmap

Plans and specs live in [`openspec/`](openspec/) ([how to read and build them](openspec/README.md)), including everything found out about the unofficial Cookidoo API (login flow, annotation formats, editor value ranges) in the `references.md` of the first change (under [`openspec/changes/`](openspec/changes/), moved to `archive/` once a change is done).

- [x] Create and update recipes with guided-cooking settings
- [x] Weighable ingredient chips
- [x] Thermomix symbols from readable words
- [x] Warnings for mismatching labels and values
- [x] Verify on a real TM7
- [x] Modes (Teig kneten, Turbo, Anbraten, Dampfgaren, Pürieren, Erwärmen, Reis kochen)
- [x] Varoma
- [x] Recipe image, cropped to a square
- [x] Image search with open licenses, credit added to the tips
- [x] Free ingredient-chip text
- [x] Delete a recipe, only with its exact name as confirmation
- [x] English labels
- [x] TM6 and TM5 recipes
- [x] Own Cookidoo account for every user, with a settings page
- [ ] Test with ChatGPT

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- DISCLAIMER -->
## Disclaimer

Unofficial and not affiliated with, endorsed by or connected to Vorwerk, Thermomix or Cookidoo. It talks to Cookidoo the way the mobile app does, for personal use with your own account, and comes without any warranty. It may break at any time, and whatever your subscription terms say about automated access is on you.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- LICENSE -->
## License

Distributed under the MIT License. See `LICENSE` for more information.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- CONTACT -->
## Contact

Dawid Nitka - [Linkedin][linkedin-url]

Project Link: [https://github.com/Nagell/cookidoo-mcp](https://github.com/Nagell/cookidoo-mcp)

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- ACKNOWLEDGMENTS -->
## Acknowledgments

- [miaucl/cookidoo-api](https://github.com/miaucl/cookidoo-api) (MIT) for the login flow and endpoints
- [@recode-software/cookidoo-api](https://github.com/recode-software/cookidoo-api) (MIT) for the annotation formats
- [Openverse](https://openverse.org/) for the openly licensed image search
- [Best-README-Template](https://github.com/othneildrew/Best-README-Template)

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- MARKDOWN LINKS & IMAGES -->
[license-shield]: https://img.shields.io/badge/License-MIT-lightgrey.svg?style=for-the-badge
[license-url]: ./LICENSE
[linkedin-shield]: https://img.shields.io/badge/-LinkedIn-black.svg?style=for-the-badge&logo=linkedin&colorB=555
[linkedin-url]: https://www.linkedin.com/in/dawidnitka

[TypeScript]: https://img.shields.io/badge/TypeScript-007ACC?style=for-the-badge&logo=typescript&logoColor=white
[TypeScript-url]: https://www.typescriptlang.org/
[Hono]: https://img.shields.io/badge/Hono-E36002?style=for-the-badge&logo=hono&logoColor=white
[Hono-url]: https://hono.dev/
[MCP]: https://img.shields.io/badge/MCP-000000?style=for-the-badge&logo=modelcontextprotocol&logoColor=white
[MCP-url]: https://modelcontextprotocol.io/
[Zod]: https://img.shields.io/badge/Zod-3E67B1?style=for-the-badge&logo=zod&logoColor=white
[Zod-url]: https://zod.dev/
[Vitest]: https://img.shields.io/badge/Vitest-6E9F18?style=for-the-badge&logo=vitest&logoColor=white
[Vitest-url]: https://vitest.dev/
[Vercel]: https://img.shields.io/badge/Vercel-000000?style=for-the-badge&logo=vercel&logoColor=white
[Vercel-url]: https://vercel.com/
