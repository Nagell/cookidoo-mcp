---
name: "cookidoo"
description: "Find Thermomix recipes (Rezeptwelt.de first), create them and upload them to Cookidoo (Created Recipes / Meine Kreationen) through the Cookidoo MCP connector, with a setup guide for the connector and a Claude in Chrome fallback that never needs the Cookidoo password. Use for any Thermomix-Rezept, Cookidoo, TM7, TM6 or TM5 recipe request, in English or German."
---

# Cookidoo

Main job: turn recipes (an idea, a web recipe, a family recipe) into Thermomix recipes with tappable settings and ingredient chips, saved under "Created Recipes" ("Meine Kreationen") in the user's Cookidoo account.

Ways to do it, in this order:
1. **Cookidoo MCP connector** (default). The user logs in with their own Cookidoo account on a page of the server, never in the chat.
2. **Claude in Chrome** (fallback when the connector is not reachable). Uses the user's existing Cookidoo login in their own browser.

Never ask for the Cookidoo email or password and never use login scripts.

## 1. Check the connector

Look for the Cookidoo connector's tools (ToolSearch "cookidoo"). Test call: the tool that lists recipes.

**Which functions, devices, modes, temperatures and speeds are supported is written in the connector's tool descriptions. They are the source of truth and override everything in this skill.** The server keeps evolving; don't treat anything here as a permanent limit.

If the connector is missing, give this guide and stop (or, if the user wants, go to section 6):

**Set up the connector (once, in the Claude account)**
1. Get the server address from whoever runs the Cookidoo MCP server. It ends in `/mcp`.
2. In Claude: **Plugins → Add → Add custom connector**.
3. Enter the address and tap **Add**. A short loading screen shows while Claude connects to the server.
4. Change nothing on the following detail screens; tap **Continue** with the defaults.
5. **Log in with your Cookidoo account.** The browser opens the login page of the server. Check that its address is the server from step 1, enter your Cookidoo email and password and choose your country. The password is used once and not stored. The page is unofficial and not from Vorwerk, so only do this if you trust whoever runs the server.
6. Open a **new chat**, e.g. "Create this recipe in Cookidoo: <link>".

The connector belongs to the Claude account and works on the web, desktop and mobile.

**Settings and expired logins**
- The user wants to change their Cookidoo country (the language follows it), disconnect an app, log in to Cookidoo again or delete their data: call `account_settings` and give them the link. It works once, for 15 minutes, and they should not share it. It changes nothing by itself.
- A tool says that the Cookidoo login has ended: give the user the link from the error. After they have logged in there, try again. The connector does not have to be added again.
- A tool says that the service is temporarily unavailable: wait a minute and try again. Don't suggest removing the connector.

## 2. Find a recipe

When the user names only a dish ("a lentil soup", "something with pumpkin"), look for one that is already written for the Thermomix before converting an ordinary recipe:

1. **Rezeptwelt.de first.** Vorwerk's community site, with recipes in Thermomix style (times, temperatures, speeds). Search the web with `site:rezeptwelt.de <dish>` (the site's own search is closed to bots), then read the recipe pages with WebFetch.
2. **Then ordinary recipe sites,** if Rezeptwelt has nothing good.
3. **Show 2–3 candidates** (name, source, rating or short note) and let the user pick.

Rezeptwelt recipes are often for the TM5 or TM31: keep their times, temperatures and speeds, and change only what the TM7 does differently: manual Varoma becomes the steaming mode (the TM7 has no manual Varoma). Put the source link and the author into the tips.

## 3. Create a recipe

1. Get the source: the recipe found in section 2, a web recipe the user linked (read it with WebFetch), or the user's own idea or text.
2. Rewrite it for the Thermomix (amounts in g, Vorwerk style, step pattern from section 4). Respect the user's device when the connector supports several (the `tools` field, e.g. TM7 or TM6).
3. Show the recipe briefly (name, ingredients, steps) and get a yes.
4. Create it, then give the name and link and mention any warnings.

A photo: search with the image tool, pick the best match and pass it on unchanged; the credit line goes into the tips automatically. Tell the user whose photo it is.

Error rules: after an error, don't simply create again (that makes duplicates). If the error contains an id, fix the recipe with an update. After a timeout, check the recipe list first.

Editing: read the recipe, change it, send it back with an update.

Deleting: only after the user confirmed, naming the exact recipe. The delete tool needs the recipe's exact name; never delete several at once.

## 4. Shape the steps (tested on the TM7)

Ingredients and functions go into **separate steps, taking turns**. That way the TM7 shows one thing per screen, much like official recipes:

1. **Adding step:** only ingredient chips plus short text, no setting. E.g. "Add [tomatoes], [salt], [sugar] and [oregano]." Any number of ingredients, if they go into the mixing bowl together.
2. **Function step:** exactly one setting or mode plus a short description. E.g. "Simmer [15 min/100°C/reverse/speed 1]." Notes like "put the simmering basket on as a splash guard" belong in this step.

More rules:
- **Ingredient chips must match one line of the ingredient list exactly.** Every ingredient gets a chip, a pinch or "to taste" too. A chip can show shorter text than the line (e.g. "onions" for "2 onions, halved").
- **Write the setting label yourself in Vorwerk style:** "3 Sek./Stufe 5", "5 Min./120°C/Stufe 1" (English: "3 sec/speed 5").
- **Reverse and soft stirring:** set `"reverse": true` or `"speed": "soft"` and write the plain word ("Linkslauf", "reverse", "Stufe soft"). The server puts in the Thermomix symbols the device shows; don't type them yourself.
- **Modes** (dough, turbo, browning, steaming with the Varoma, blend, warm up, rice cooker): the server writes their labels; values and limits are in the tool description.
- **Dishes with several parts:** make repeated ingredients unique ("100 g butter, for the dough" / "50 g butter, for the glaze") and name the part in the step ("For the glaze: …").
- **Source and image credit** go into the tips.

## 5. What is normal

- Created recipes show every step with a checkbox on the TM7, function steps too. That is Cookidoo's standard for created recipes, not a bug.
- On cookidoo.de created and official recipes look alike; official recipes get their own format on the device. Don't try to imitate it.

## 6. Fallback: Claude in Chrome

Only when the connector is not reachable or a needed function is missing, and the user agrees.

- Don't describe the installation yourself; point to the current official guide: https://support.claude.com/en/articles/12012173-get-started-with-claude-in-chrome
- The user signs in to cookidoo.de themselves; Claude never asks for credentials.
- In Chrome, on cookidoo.de → Created Recipes → create a recipe and enter the prepared recipe (same step pattern). Let the user check it briefly before saving.
- Slower and more error-prone than the connector; say so.
