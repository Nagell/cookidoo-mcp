# Proposal

## Why

`src/` is 13 flat files, and three of them each mix several jobs: `cookidoo.ts` (528 lines) holds the CIAM login, the recipe API, the image upload, the response types and the normalisation; `oauth.ts` (486) holds every OAuth route plus its helpers; `tools.ts` (463) holds the tool guide in two languages, the zod schemas, the error texts, the rate limiter and six tool handlers with the image and credit orchestration inline. A change to one tool, one language or one login detail means reading a file that does all of these. The modes, images and labels change (1.0.0) is done, so the code is stable enough to restructure before the next feature.

## What Changes

- Split `src/` into layer folders: `config/`, `constants/`, `i18n/`, `domain/`, `cookidoo/`, `auth/`, `services/`, `mcp/` (with `tools/`, one file per tool) and `http/` (with `oauth/`, one file per route group). The full move map is in design.md.
- Move the orchestration that now sits in tool handlers (image prepare and upload, credit line, reading the stored devices and hints on update, metadata mapping) into `services/`. Tool files parse input, check the rate limit, call a service and format the result.
- Move every per-language text into one file per language (`i18n/de.ts`, `i18n/en.ts`): mode labels, time and speed words, the tool-guide examples now in `tools.ts`, and the credit-line words now inline in `images.ts`. Adding a language becomes: copy `en.ts`, fill it from that language's Cookidoo editor page, add one line to `i18n/index.ts`.
- Read all environment variables once in `config/env.ts`; `api/index.ts` stops reading `COOKIDOO_*` itself.
- Gather fixed values (device list, CIAM endpoints and client id, Cloudinary upload keys, yield units) in `constants/`.
- Add a short doc comment to each exported function and comments at the non-obvious places listed in design.md; remove nothing that is correct.
- Update the test imports and the `README.md` source line. Test behaviour and test count (153) stay the same.
- No behaviour change: same routes, same tool names, schemas, descriptions, outputs and error texts. No new dependencies. Hono stays.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

None. This is a behaviour-preserving restructure, so no requirement in `connector-auth`, `cookidoo-client` or `mcp-recipe-tools` changes. The change sets `skip_specs: true` in `.openspec.yaml`.

## Impact

- Code: every file in `src/` moves or splits; `api/index.ts` and all files in `test/` change their imports. `src/mcp.ts` reads `package.json` through a relative path that becomes `../../package.json`.
- Deployment: the Vercel function entry stays `api/index.ts`; `vercel.json`, `tsconfig.json` (`include: api, src, test`) and `.vercelignore` need no change.
- Docs: `README.md` lists the source files by name and must follow.
- Ordering: lands after `add-modes-images-and-labels` is merged and archived, on its own branch.

One exception to the pure refactor (owner decision 2026-12-01): the last tasks add the owner's Cookidoo skill to the repo, as a folder and as a `.skill` zip, checked against what the server does. It changes no server code.
