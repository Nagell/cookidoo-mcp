# Tasks

Pure refactor: no behaviour change. Every step ends with `pnpm -s typecheck` clean and `pnpm -s test` all green (the same test count at the end as at the start) and is one commit. Files that move nearly whole go through `git mv` first, in a commit before they are edited (design: Risks), so `git log --follow` keeps their history. Each step moves the tests of the code it moves next to that code (design D7).

## 0. Start

- [x] 0.1 Start only after `feat/modes-images-and-labels` (PR #2) is merged (archiving that change waits for its end-to-end and TM7 checks and happens separately on `main`): branch `refactor/src-layers` from the updated `main`; verify `git log main` contains the PR #2 merge and `pnpm -s test` is green on the new branch; then rerun `base:openspec-plan-check` for this change, because the PR #2 review fixes change files the move map covers, and fold any drift in with `openspec-update-change`
- [x] 0.2 Move the shared test helpers to `test/support/` (`fake-store.ts`, `fixtures/fava-patch-body.json`) and fix their imports; verify typecheck and tests green

## 1. constants and config

- [x] 1.1 Create `src/constants/` (`devices.ts`, `cookidoo.ts`, `modes.ts`) per design D1/D2 and point the current importers at them; verify typecheck and tests green
- [x] 1.2 Move `src/config.ts` to `src/config/env.ts` (git mv first), add `loadCookidooConfig` and `CookidooConfig`, and make `api/index.ts` use it instead of reading `COOKIDOO_*` itself (same lenient defaults); verify typecheck, tests green and `api/index.ts` has no `process.env` reads left (`grep -n process.env api/index.ts`)

## 2. i18n

- [x] 2.1 Split `src/labels.ts` into `src/i18n/de.ts`, `en.ts`, `index.ts`; move the tool-guide examples and the image credit words into `Labels` (design D5); verify the guide test (en-GB shows English examples) and the credit-line tests still pass unchanged

## 3. domain

- [x] 3.1 Create `src/domain/` (`errors.ts` incl. `RateLimitError`, `modes.ts`, `device-rules.ts`, `recipe-builder.ts` with `stepToParts`, `metadata.ts`, `images.ts` for the pure image helpers) per the move map (design D2); move `modes.test.ts` and `recipe-builder.test.ts` next to them; verify typecheck, tests green, and `grep -rn "fetch(\|from \"\.\./cookidoo" src/domain` finds no I/O or client imports (only `import type` from `cookidoo/types.ts`)

## 4. cookidoo

- [x] 4.1 Split `src/cookidoo.ts` into `src/cookidoo/errors.ts`, `types.ts`, `normalize.ts`, `auth.ts` (CIAM session), `client.ts` (recipe API, `RecipeStore`); move `cookidoo.test.ts` to `src/cookidoo/client.test.ts` (normalize cases to `normalize.test.ts`); verify typecheck and tests green

## 5. auth

- [x] 5.1 Move `src/crypto.ts` to `src/auth/tokens.ts` and `src/google.ts` to `src/auth/google.ts` (git mv first), and `test/google.test.ts` to `src/auth/google.test.ts`; verify typecheck and tests green

## 6. services

- [x] 6.1 Create `src/services/images.ts` (download, Openverse) and `src/services/recipes.ts` (`planCreate`/`saveCreate`, `planUpdate`/`applyUpdate`, `deleteConfirmed`) per design D4; the tool handlers in `tools.ts` call them, still in one file; move the service-level image tests next to `services/images.ts`; verify typecheck, tests green and every tool error text unchanged (the tool tests compare them)

## 7. mcp

- [x] 7.1 Create `src/mcp/` (`server.ts`, `guide.ts`, `schemas.ts`, `results.ts`, `tools/<one file per tool>.ts`); delete `src/tools.ts` and `src/mcp.ts`; fix the `package.json` import path in `server.ts`; move `tools.test.ts` to `src/mcp/server.test.ts` and the tool-level image tests to `src/mcp/tools/images.test.ts`; verify typecheck and tests green

## 8. http

- [x] 8.1 Create `src/http/` (`app.ts`, `middleware.ts`, `oauth/` with `shared.ts`, `metadata.ts`, `register.ts`, `authorize.ts`, `callback.ts`, `token.ts`); delete `src/oauth.ts` and `src/app.ts`; move `oauth.test.ts` to `src/http/oauth/oauth.test.ts`; verify typecheck and tests green
- [x] 8.2 Check the import direction (design D3): `api -> http -> mcp -> services -> cookidoo / domain`; verify with a grep per folder that no file imports from a layer above it

## 9. Finish

- [x] 9.1 Comment pass at the places design D8 lists (UTF-16 offsets, Varoma encoding per device, refresh-token rotation, the login cookie jar, …) plus a short doc comment per exported function; no comments that restate code; verify typecheck and tests green
- [x] 9.2 Make the 8 exports used only inside their own file private (design D6); verify typecheck and tests green
- [ ] 9.3 Add `src/**/*.test.ts` to `.vercelignore`, update the source line in `README.md` (line 102: the file list and "tests are in `test/`", which becomes "next to their modules, helpers in `test/support/`") and `tsconfig.json` `include` if needed; verify `pnpm -s typecheck` and that `.vercelignore` drops the test files
- [ ] 9.4 Preview deploy and a smoke test from Claude (list_recipes, get_recipe on a test recipe); verify both return the same shape as before the refactor
- [ ] 9.5 Light review of the PR: rename detection (`git diff -M --stat main`), every moved-and-edited file read, import direction re-checked, error texts unchanged; fix findings

## 10. Cookidoo skill (owner decision 2026-12-01: the one exception to "pure refactor")

- [ ] 10.1 Copy the owner's Cookidoo skill (source path from the owner) into `skills/cookidoo/` as plain files
- [ ] 10.2 Compare the skill with the server as it is (modes and their limits, device rules, manual settings, chip text, `find_image` and credit lines, `delete_recipe` with `confirm_name`, label language) and fix every place where the skill contradicts the server; list the fixes in the PR
- [ ] 10.3 Add a script that zips `skills/cookidoo/` into `skills/cookidoo.skill` (a zip with the `.skill` extension), commit both, and mention the skill and both forms in `README.md`; verify the `.skill` file unzips to the same files as the folder

## Workflow follow-up

- Open the PR with `extras:open-pr`; after merge, archive the change with `openspec-archive-change` (no spec sync: the change declares no spec deltas).
