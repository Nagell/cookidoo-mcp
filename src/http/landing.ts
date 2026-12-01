// What a person sees when they open the server in a browser: a short page that says what it is
// and how to add it to Claude, in German and English. The address shown is this server's own
// /mcp address from the config, so every deployment and fork shows its own.

import type { Context, Hono, MiddlewareHandler } from "hono";
import type { AuthVariables, OAuthDeps } from "./oauth/shared.js";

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
  allowed: string;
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
    "In Claude: Plugins → Hinzufügen → Eigenen Connector hinzufügen, die Adresse einfügen, die Standardwerte lassen und mit Google anmelden.",
    "Einen neuen Chat öffnen, z. B. „Leg mir dieses Rezept in Cookidoo an: &lt;Link&gt;“.",
  ],
  allowed: "Anmelden können nur Google-Konten, die der Betreiber freigegeben hat.",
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
    "In Claude: Plugins → Add → Add custom connector, paste the address, keep the defaults and sign in with Google.",
    "Open a new chat and ask, e.g. “Create this recipe in Cookidoo: &lt;link&gt;”.",
  ],
  allowed: "Only Google accounts the owner allowed can sign in.",
  links: "Download the skill",
  repo: "Project on GitHub",
};

function section(t: PageText, address: string, repo: string): string {
  return `<section lang="${t.lang}">
<h1>${t.title}</h1>
<p>${t.intro}</p>
<h2>${t.address}</h2>
<div class="address"><code>${address}</code><button type="button" data-copied="${t.copied}">${t.copy}</button></div>
<p class="note">${t.notInBrowser}</p>
<ol>${t.steps.map((s) => `<li>${s}</li>`).join("")}</ol>
<p class="note">${t.allowed}</p>
<p><a class="button" href="${repo}/raw/main/skills/cookidoo.skill">${t.links}</a> <a href="${repo}">${t.repo}</a></p>
</section>`;
}

// The whole page; `resource` is the server's /mcp address, `repoUrl` the project repository (both from the config).
export function landingPage(resource: string, repoUrl: string): string {
  const address = escape(resource);
  const repo = escape(repoUrl);
  return `<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Cookidoo für Claude</title>
<style>
:root { color-scheme: light dark; --accent: #c0562f; }
body { font: 16px/1.5 system-ui, sans-serif; max-width: 40rem; margin: 0 auto; padding: 1.5rem 1rem 3rem; }
h1 { font-size: 1.5rem; margin-bottom: .25rem; }
h2 { font-size: 1rem; margin: 1.25rem 0 .5rem; }
section + section { border-top: 1px solid color-mix(in srgb, currentColor 20%, transparent); margin-top: 2.5rem; padding-top: 1rem; }
.address { display: flex; gap: .5rem; align-items: center; flex-wrap: wrap; }
code { font-size: .95rem; padding: .4rem .6rem; border-radius: .4rem; background: color-mix(in srgb, currentColor 10%, transparent); word-break: break-all; }
button, .button { font: inherit; padding: .4rem .9rem; border-radius: .4rem; border: 0; background: var(--accent); color: #fff; cursor: pointer; text-decoration: none; display: inline-block; }
.note { font-size: .9rem; opacity: .75; }
li { margin: .3rem 0; }
a { color: var(--accent); }
</style>
</head>
<body>
${section(GERMAN, address, repo)}
${section(ENGLISH, address, repo)}
<script>
for (const b of document.querySelectorAll("button[data-copied]")) {
  b.addEventListener("click", async () => {
    await navigator.clipboard.writeText(b.previousElementSibling.textContent);
    const label = b.textContent;
    b.textContent = b.dataset.copied;
    setTimeout(() => (b.textContent = label), 1500);
  });
}
</script>
</body>
</html>`;
}

// GET /: the info page.
export function mountLanding<E extends { Variables: AuthVariables }>(app: Hono<E>, deps: OAuthDeps): void {
  const html = landingPage(deps.config.resource, deps.config.repoUrl);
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
