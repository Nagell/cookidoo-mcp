// What a person sees when they open the server in a browser: a short page that says what it is
// and how to add it to Claude, in German and English. The address shown is this server's own
// /mcp address from the config, so every deployment and fork shows its own.

import type { Context, Hono, MiddlewareHandler } from "hono";
import type { AppDeps, AppEnv } from "./deps.js";

const escape = (s: string) => s.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);

interface PageText {
  lang: string;
  title: string;
  intro: string;
  address: string;
  copy: string;
  copied: string;
  notInBrowser: string;
  steps: string[];
  account: string;
  links: string;
  repo: string;
}

const GERMAN: PageText = {
  lang: "de",
  title: "Cookidoo für Claude",
  intro: "Hier läuft ein Connector, mit dem Claude Thermomix-Rezepte direkt in Cookidoo unter „Meine Kreationen“ speichert. Das ist keine Website zum Benutzen im Browser.",
  address: "Server-Adresse für Claude",
  copy: "Kopieren",
  copied: "Kopiert",
  notInBrowser: "Diese Adresse in Claude einfügen, nicht im Browser öffnen.",
  steps: [
    "Den Skill herunterladen.",
    "In Claude: Plugins → Hinzufügen → Plugin hochladen, die Datei auswählen.",
    "In Claude: Plugins → Hinzufügen → Eigenen Connector hinzufügen, die Adresse einfügen, die Standardwerte lassen und mit deinem Cookidoo-Konto anmelden.",
    "Einen neuen Chat öffnen, z. B. „Leg mir dieses Rezept in Cookidoo an: &lt;Link&gt;“.",
  ],
  account: "Du brauchst nur ein Cookidoo-Konto. Dein Passwort gibst du auf einer Seite dieses Servers ein, nie im Chat. Es wird einmal zum Anmelden benutzt und nicht gespeichert. Um dein Land zu ändern, eine App zu trennen oder deine Daten zu löschen, bitte Claude, die Cookidoo-Einstellungen zu öffnen. Inoffiziell, nicht von Vorwerk.",
  links: "Skill herunterladen",
  repo: "Projekt auf GitHub",
};

const ENGLISH: PageText = {
  lang: "en",
  title: "Cookidoo for Claude",
  intro: "This is a connector that lets Claude save Thermomix recipes straight into Cookidoo under “Created Recipes”. It is not a website to use in the browser.",
  address: "Server address for Claude",
  copy: "Copy",
  copied: "Copied",
  notInBrowser: "Paste this address into Claude, don't open it in the browser.",
  steps: [
    "Download the skill.",
    "In Claude: Plugins → Add → Upload plugin, then pick the file.",
    "In Claude: Plugins → Add → Add custom connector, paste the address, keep the defaults and log in with your Cookidoo account.",
    "Open a new chat and ask, e.g. “Create this recipe in Cookidoo: &lt;link&gt;”.",
  ],
  account: "All you need is a Cookidoo account. You enter your password on a page of this server, never in the chat. It is used once to log in and is not stored. To change your country, disconnect an app or delete your data, ask Claude to open the Cookidoo settings. Unofficial, not from Vorwerk.",
  links: "Download the skill",
  repo: "Project on GitHub",
};

function section(t: PageText, address: string, repo: string): string {
  return `<section lang="${t.lang}" data-title="${t.title}">
<h1>${t.title}</h1>
<p class="intro">${t.intro}</p>
<h2>${t.address}</h2>
<div class="address"><code>${address}</code><button type="button" class="copy" data-copied="${t.copied}">${t.copy}</button></div>
<p class="note">${t.notInBrowser}</p>
<ol class="steps">${t.steps.map((s) => `<li>${s}</li>`).join("")}</ol>
<p class="note">${t.account}</p>
<p class="links"><a class="button" href="${repo}/raw/main/skills/cookidoo.skill">${t.links}</a><a href="${repo}">${t.repo}</a></p>
</section>`;
}

// The whole page; `resource` is the server's /mcp address, `repoUrl` the project repository (both from the config).
// Both languages are in the page; the switcher only shows one and hides the other (German without JavaScript).
export function landingPage(resource: string, repoUrl: string): string {
  const address = escape(resource);
  const repo = escape(repoUrl);
  return `<!doctype html>
<html lang="de" data-lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${GERMAN.title}</title>
<style>
:root { color-scheme: light dark; --accent: #c0562f; --muted: color-mix(in srgb, CanvasText 60%, Canvas); --line: color-mix(in srgb, CanvasText 14%, Canvas); }
* { box-sizing: border-box; }
body { margin: 0; min-height: 100dvh; display: grid; place-items: center; padding: 1.5rem 1rem; font: 16px/1.55 system-ui, sans-serif; background: color-mix(in srgb, CanvasText 5%, Canvas); }
main { width: 100%; max-width: 34rem; background: Canvas; border: 1px solid var(--line); border-radius: 1.25rem; padding: 1.75rem 1.75rem 1.5rem; box-shadow: 0 10px 30px color-mix(in srgb, CanvasText 8%, transparent); }
.lang { display: flex; justify-content: center; gap: .4rem; margin-bottom: 1.25rem; }
.lang button { font: inherit; font-size: .85rem; padding: .3rem .9rem; border-radius: 999px; border: 1px solid var(--line); background: transparent; color: var(--muted); cursor: pointer; }
.lang button[aria-pressed="true"] { background: var(--accent); border-color: var(--accent); color: #fff; font-weight: 600; }
html[data-lang="de"] section[lang="en"], html[data-lang="en"] section[lang="de"] { display: none; }
h1 { font-size: 1.5rem; margin: 0 0 .5rem; text-align: center; }
.intro { text-align: center; color: var(--muted); margin: 0 0 1.25rem; }
h2 { font-size: .8rem; text-transform: uppercase; letter-spacing: .06em; color: var(--muted); margin: 0 0 .4rem; }
.address { display: flex; gap: .5rem; align-items: stretch; }
code { flex: 1; font-size: .9rem; padding: .55rem .7rem; border-radius: .6rem; background: color-mix(in srgb, CanvasText 7%, Canvas); word-break: break-all; }
.copy, .button { font: inherit; font-size: .9rem; padding: .55rem 1rem; border-radius: .6rem; border: 0; background: var(--accent); color: #fff; cursor: pointer; text-decoration: none; display: inline-block; }
.note { font-size: .85rem; color: var(--muted); margin: .45rem 0 0; }
.steps { list-style: none; counter-reset: step; padding: 0; margin: 1.25rem 0 0; }
.steps li { counter-increment: step; position: relative; padding: 0 0 .7rem 2.3rem; }
.steps li::before { content: counter(step); position: absolute; left: 0; top: .05rem; width: 1.6rem; height: 1.6rem; border-radius: 50%; display: grid; place-items: center; font-size: .8rem; font-weight: 600; color: var(--accent); background: color-mix(in srgb, var(--accent) 14%, Canvas); }
.links { display: flex; gap: 1rem; align-items: center; justify-content: center; flex-wrap: wrap; margin: 1.25rem 0 0; }
.links a:not(.button) { color: var(--accent); }
</style>
</head>
<body>
<main>
<div class="lang" role="group" aria-label="Sprache / Language">
<button type="button" data-set-lang="de" aria-pressed="true">Deutsch</button>
<button type="button" data-set-lang="en" aria-pressed="false">English</button>
</div>
${section(GERMAN, address, repo)}
${section(ENGLISH, address, repo)}
</main>
<script>
const root = document.documentElement;
function show(lang) {
  root.dataset.lang = root.lang = lang;
  document.title = document.querySelector('section[lang="' + lang + '"]').dataset.title;
  for (const b of document.querySelectorAll("[data-set-lang]")) b.setAttribute("aria-pressed", String(b.dataset.setLang === lang));
}
let saved = null;
try { saved = localStorage.getItem("lang"); } catch {}
show(saved === "de" || saved === "en" ? saved : navigator.language.toLowerCase().startsWith("de") ? "de" : "en");
for (const b of document.querySelectorAll("[data-set-lang]")) {
  b.addEventListener("click", () => {
    show(b.dataset.setLang);
    try { localStorage.setItem("lang", b.dataset.setLang); } catch {}
  });
}
for (const b of document.querySelectorAll("button[data-copied]")) {
  // Read the label once, so a second click while "Copied" shows cannot make "Copied" the label.
  const label = b.textContent;
  let timer;
  b.addEventListener("click", async () => {
    await navigator.clipboard.writeText(b.previousElementSibling.textContent);
    b.textContent = b.dataset.copied;
    clearTimeout(timer);
    timer = setTimeout(() => (b.textContent = label), 1500);
  });
}
</script>
</body>
</html>`;
}

// GET /: the info page.
export function mountLanding(app: Hono<AppEnv>, { config }: AppDeps): void {
  const html = landingPage(config.resource, config.repoUrl);
  app.get("/", (c) => c.html(html));
}

// A person who opens the /mcp address in a browser lands on the info page instead of a JSON
// error. Only a plain browser GET: Claude's requests (POST, or GET asking for an event stream,
// or anything with a token) still reach the bearer check and its 401 sign-in hint.
export const redirectBrowsers: MiddlewareHandler = async (c: Context, next) => {
  const accept = c.req.header("Accept") ?? "";
  if (c.req.method === "GET" && !c.req.header("Authorization") && accept.includes("text/html") && !accept.includes("text/event-stream")) {
    return c.redirect("/", 302);
  }
  await next();
};
