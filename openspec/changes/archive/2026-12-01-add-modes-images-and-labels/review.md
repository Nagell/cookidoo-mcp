# Review: full codebase at PR #2 (`917b0e1`)

The first review of this repository: every file, not just PR #2's diff (about 4,400 lines in 34 files; lockfile, OpenSpec docs, images and the test fixture left out). Ten Haiku agents each read a slice of about 400 lines whole, one Opus refuter tried to break every medium-or-higher finding (it measured most of them), and one Haiku agent traced two seams across files: a recipe through create, read and update, and a request from Vercel to Cookidoo. Run record and the full reports: `~/.local/share/review-runs/-home-nagel-Projects-WSL-cookidoo-mcp/08a90494-aa11-4caa-aa04-f3593006e5fb/20261201T001905Z-github-2/`.

**Result:** nothing critical or high. Two mediums, 15 confirmed lows, 5 confirmed test gaps, and about 100 lows nobody refuted (listed at the end, to skim). "Since v1" means the code was already in v1 (`41f1868`); "PR #2" means this PR added it.

Pick by id which to fix on this branch before the merge.

## Status (2026-12-01)

Fixed on `feat/modes-images-and-labels`, each with tests (153 tests, typecheck clean):

| ids | commit |
| --- | --- |
| M1 | `0af1102` fix: refuse recipe ids that could reach other Cookidoo paths |
| M2 | `5a8b376` fix: check stored steps when only the devices change |
| L1, T5 | `95ff9bf` fix: block every non-public address form in image downloads |
| L2 | `d089de2` fix: require a real base64 AUTH_SECRET of at least 32 bytes |
| L3 | `f97bc96` fix: end every sign-in after 90 days |
| L5 | `1cc1219` fix: time out every call to Cookidoo, CIAM, Cloudinary and Google |
| L4 | `82122c5` fix: treat non-JSON and redirected Cookidoo answers as errors |
| L6 | `a2789bc` fix: allow manual settings without a time, as the editor saves them |
| L8 | `62446b8` fix: keep image credits on tip updates and replace them with the image |
| L9, L10, L11 | `0552cda` fix: check each label value next to its unit |
| L12, L13 (+ slice-9-7 transparent PNGs) | `c5da2b1` fix: turn photos upright and clean uploader text |
| T1, T2 | `ac73078` test: verify Google ID tokens and make the fake login strict |
| T3, T4 | `65fcef5` test: cover failed deletes and updates against stored devices |

Not picked, left as they are: L7, L14, S1-S3 and the unrefuted lows below. L2 still accepts a letters-only passphrase whose length is a multiple of 4 (it is valid base64); no check can prove randomness, so `openssl rand` in the README stays the real control.

## Medium

### M1. A crafted recipe id can reach other Cookidoo paths, delete included
`src/cookidoo.ts:163` (also `:123` PATCH, `:167` GET); schema `src/tools.ts:431`. Since v1 for GET/PATCH, PR #2 for DELETE. Source ids: slice-3-2, slice-4-4, slice-7-9.

The recipe id is pasted into the URL unencoded and only has to be a non-empty string. An id like `../../organize/de-DE/api/custom-list/abc` turns into `https://cookidoo.de/organize/de-DE/api/custom-list/abc` (measured), so a model steered into a crafted id could read, change or delete something that isn't a created recipe. `delete_recipe` narrows it (the GET at that path has to return a matching name), so the risk is real but unlikely.
**Fix:** check ids against the real shape (26 characters, `[0-9A-Z]`, as in every capture) in the tool schemas, and `encodeURIComponent` them in the client.

### M2. Changing only the devices skips the device rules
`src/tools.ts:344` (rules run only when ingredients and steps are sent), `:173`. PR #2. Source ids: slice-7-1, slice-8-7.

`update_recipe {id, tools: ["TM6"]}` writes the new device list without looking at the stored steps, so a browning or steaming mode (TM7 only) stays in a TM6 recipe; `tools: ["TM7"]` on a TM6 recipe keeps a manual Varoma step the TM7 can't run. The editor rewrites steps when you switch devices; the server writes a state the editor never would.
**Fix:** when `tools` changes without steps, read the stored steps, run them through `stepToParts` and `buildSteps` with the new devices, and refuse on error.

## Low, confirmed

| id | what | where | since | fix |
| --- | --- | --- | --- | --- |
| L1 | The image download's private-address check lets IPv4-mapped and some other IPv6 forms through (`[::ffff:127.0.0.1]`, `[64:ff9b::…]`, `198.18.0.1`, …). Measured: no request reaches a private service, because https and certificate checks stop it after the TCP connect, so at most a timing-based port probe. The README's "public hosts only" is still not true. (slice-7-4, slice-9-1, slice-10 #2) | `src/images.ts:71` | PR #2 | classify with `net.BlockList` plus the missing ranges; add tests for the mapped forms and a redirect to a private host |
| L2 | The `AUTH_SECRET` check counts decoded base64 bytes, so a long passphrase of letters passes as "32 bytes"; with a weak secret the public client id allows offline guessing. Only matters if the README's `openssl rand` is ignored. (slice-10 #1, slice-1-02) | `src/crypto.ts:33` | v1 | require strict base64 of exactly 32 bytes |
| L3 | Refresh tokens never rotate, and each refresh gives a fresh 30 days, so a leaked one lives forever. Allowlist removal and rotating `AUTH_SECRET` still revoke. (slice-1-01) | `src/oauth.ts:443` | v1 | carry an absolute expiry from sign-in through refreshes |
| L4 | A 200 answer that isn't JSON reads as an empty result; one narrow path can then overwrite stored hints with only the credit line. (slice-3-1, slice-4-3) | `src/cookidoo.ts:206` | v1, hints path PR #2 | throw when a 2xx body isn't JSON or lacks the expected shape |
| L5 | No fetch to Cookidoo, CIAM, Cloudinary or Google has a timeout. A stalled login keeps the shared refresh lock busy, so the tools on that instance hang for about 5 minutes. (slice-3-3, slice-4-12, slice-7-12) | `src/cookidoo.ts:236` | v1 | `AbortSignal.timeout` on every fetch |
| L6 | A manual setting the web editor saved without a time comes back as `time_s: null`, and sending `get_recipe` output back to `update_recipe` then fails (loudly, nothing written). (slice-5-4) | `src/tools.ts:204` | v1 | allow a time-less setting on read and write |
| L7 | `get_recipe` can return `other_annotations` that `update_recipe` then rejects, although its description says steps can be sent back. Only with unknown annotation types, which the editor doesn't produce today. (slice-7-2, slice-8-3) | `src/tools.ts:97` | v1 | accept and pass them through, or say they can't round-trip |
| L8 | A hints-only update drops an earlier image credit line; replacing the image with a URL keeps the old credit. (slice-7-3, slice-8-5) | `src/tools.ts:175` | v1 / PR #2 | keep credit lines on hints-only updates, drop them on image changes |
| L9 | With speed soft, the label's number is swallowed (`2 Min./Stufe 5` becomes `Stufe <soft>`) without a warning. (slice-5-1) | `src/recipe-builder.ts:132` | v1 | warn when a number is replaced |
| L10 | The label-mismatch warning matches digits anywhere, so `Stufe 5.5` satisfies speed 5 and a time of 5 satisfies speed 5. Warnings only. (slice-5-2, slice-6-1) | `src/recipe-builder.ts:143` | v1 | match each value only next to its own unit word |
| L11 | Varoma settings skip the temperature-label check (`…/120°C/…` with Varoma: no warning). (slice-5-3) | `src/recipe-builder.ts:147` | PR #2 | warn unless the text says Varoma |
| L12 | EXIF orientation is ignored, so phone photos are saved turned sideways (measured). (slice-10 #3, slice-9-6) | `src/images.ts:145` | PR #2 | `.rotate()` before reading the size |
| L13 | Openverse titles and creators (uploader text) reach the model and the hints verbatim, newlines included. (slice-9-3) | `src/images.ts:41` | PR #2 | strip control characters and newlines, cap at about 120 characters |
| L14 | The login cookie jar keys on the exact host and ignores `Domain`. Works today; would fail loudly if Vorwerk moves hosts. (slice-4-2) | `src/cookidoo.ts:64` | v1 | nothing now |

## Test gaps, confirmed

| id | gap | hides a bug? |
| --- | --- | --- |
| T1 | No test for the Google identity checks (issuer, audience, `email_verified`). (slice-1-08) | no, the code checks them correctly |
| T2 | The fake login in `test/cookidoo.test.ts` accepts any request, so the login tests can't fail on a wrong request. (slice-4-1) | no |
| T3 | No test makes a DELETE fail. (slice-4-5) | no |
| T4 | No test that `update_recipe` checks steps against the stored devices or writes the new ingredient list. (slice-8-1, slice-8-2) | no |
| T5 | The download tests never check redirects or the per-hop address check (both mutants survive). (slice-9-2) | yes: L1 |

## Seams, not refuted

| id | what | where |
| --- | --- | --- |
| S1 | A recipe the editor saved with prep time above total time can't be sent back unchanged (the server refuses prep > total, the editor allows it). | `src/tools.ts` metadata check |
| S2 | A GET to `/mcp` with a valid token opens a stream that stays open until the function's time limit. | `src/mcp.ts` |
| S3 | `sharp` is imported at the top, so if its native binary fails to load on Vercel, every route goes down, sign-in included. Not observed (production works). | `src/images.ts:6` |

## Lows nobody refuted (wave 1, to skim)

Reported by one agent each and not checked by a refuter; some overlap with the tables above or with each other. Details in `wave1-slice-<n>.txt` in the run folder.

- `slice-1-03` codes and the Google sign-in state can be used again; OAuth 2.1 forbids reuse of codes
- `slice-1-04` refresh tokens and codes carry no issuer or audience, so a second deployment with the same AUTH_SECRET accepts them
- `slice-1-05` the refresh grant skips the client check when the request omits client_id
- `slice-1-06` bearer scheme matching is case-sensitive
- `slice-1-07` google.ts does not require exp on the ID token
- `slice-1-09` /token error paths return the wrong status and message
- `slice-1-10` page() writes its arguments into HTML without escaping
- `slice-1-11` PUBLIC_BASE_URL is not required to be https
- `slice-1-12` unauthenticated endpoints have no size or rate limits
- `slice-2-1` 
- `slice-2-2` 
- `slice-2-3` 
- `slice-2-4` 
- `slice-2-5` 
- `slice-2-6` 
- `slice-2-7` 
- `slice-2-8` 
- `slice-2-9` 
- `slice-2-10` 
- `slice-2-11` 
- `slice-3-4` failures that are not CookidooError reach the user as "Unexpected error", and the captured body is never shown
- `slice-3-5` a blocked login and an unset environment variable both produce "check email and password"
- `slice-3-6` any refresh failure sends the password again, and the refresh error is dropped
- `slice-3-7` the 401 retry resends any method, so a create can run twice
- `slice-3-8` errors that are not HTTP errors carry status 200 or 0, and the tools print them as HTTP statuses
- `slice-3-9` moderation is a substring match on any failed response
- `slice-3-10` the normalizers blank, drop or coerce fields without any trace
- `slice-3-11` endpoints from the discovery document are not checked against the CIAM origin
- `slice-3-12` the refresh margin is 60 s; the reference says 300 s
- `slice-4-6` token-handling tests miss three behaviours
- `slice-4-7` three login branches have no test
- `slice-4-8` the image upload and normalizeRecipe have untested behaviour
- `slice-4-9` a login failure during an image upload is reported as an image-signature failure
- `slice-4-10` the Cookidoo environment variables skip the checks the others get
- `slice-4-11` a refresh failure of any kind silently becomes a full password login
- `slice-4-13` discovery endpoints are used without the origin check that login hops get
- `slice-4-14` the browser User-Agent is sent only on the login paths
- `slice-4-15` the refresh margin differs from the owner's reference and from upstream
- `slice-4-16` the probe script has run, cost and robustness problems
- `slice-5-5` 
- `slice-5-6` 
- `slice-5-7` 
- `slice-5-8` 
- `slice-5-9` 
- `slice-5-10` 
- `slice-5-11` 
- `slice-5-12` 
- `slice-5-13` 
- `slice-5-14` 
- `slice-5-15` 
- `slice-6-2` `src/recipe-builder.ts:117` and `:132`; test `test/recipe-builder.test.ts:107`
- `slice-6-3` `src/recipe-builder.ts:188-191`, `src/modes.ts:87-90`; no test covers it
- `slice-6-4` `test/modes.test.ts:31` and `:41`; header `:12`
- `slice-6-5` `test/modes.test.ts:15`, `:26`, `:55`, `:56`, `:121-122`; `test/recipe-builder.test.ts:132`
- `slice-6-6` `test/modes.test.ts:49`; spec `openspec/changes/add-modes-images-and-labels/specs/mcp-recipe-tools/spec.md:78-79`
- `slice-6-7` `test/modes.test.ts:56-57`, `:68`, `:122-123`, `:160-161`; `test/recipe-builder.test.ts:60`, `:62`, `:74`, `:100`, `:105-106`, `:112`
- `slice-6-8` `test/fixtures/fava-patch-body.json`; `test/recipe-builder.test.ts:28-35`
- `slice-6-9` `test/modes.test.ts:152-157`; `test/cookidoo.test.ts:253-287`
- `slice-6-10` Spec scenarios with no test, or only part of one. Add-modes spec (lines 5-79)
- `slice-6-11` `src/modes.ts:82-95` (wholeTime), `src/recipe-builder.ts:89`; no test
- `slice-6-12` Outside the slice: `test/tools.test.ts:51` (commit 642a131, PR #2)
- `slice-7-5` , :437-441 | introduced: PR #2 (642a131)
- `slice-7-6` , :361-366 (update: same shape) | introduced: since v1 (the create text is 41f1868 tools.ts:203)
- `slice-7-7` , :310 (patch), :313-320 (image after the write), :1 (comment: "All validation happens before any Cookidoo call"), :352-356 and :362 (update order) | introduced: PR #2 (5
- `slice-7-8` , :283 | introduced: PR #2 (58497a63)
- `slice-7-10` and does not anchor the host), used by src/tools.ts:277-278 before any download; src/cookidoo.ts:476 (isImageOwnedByUser = true) | introduced: PR #2 (58497a63)
- `slice-7-11` , used at :318, :359, :420; :251 (describeError hides unknown errors) | introduced: PR #2 (730869a, 891ef1b)
- `slice-7-13` , :118, :121 (hints and image strings), :145-147 and :154-155 (name, ingredients, steps, id have no maximum length or count); src/images.ts:133-137 (base64 decoded before
- `slice-7-14` , :388-404 (list_recipes); find_image has the annotations (:413) | introduced: since v1 (no readOnlyHint in 41f1868)
- `slice-7-15` src/cookidoo.ts:507 (one step without an annotations array sets hasAnnotations false for the whole recipe), src/tools.ts:224-225 | introduced: since v1 (hasAnnotations is
- `slice-8-4` 
- `slice-8-6` 
- `slice-8-8` 
- `slice-8-9` 
- `slice-8-10` 
- `slice-8-11` 
- `slice-8-12` 
- `slice-8-13` 
- `slice-9-4` check-then-connect: the address checked is not the address connected
- `slice-9-5` the format is decided by the Content-Type header alone
- `slice-9-7` transparent PNG areas become black
- `slice-9-8` the credit line takes third-party text verbatim, and the license comes from the caller
- `slice-9-9` findImages does not check the response shape, and raw errors reach the model
- `slice-9-10` cropSquare hides its real cause, and failOn is looser than the default
- `slice-9-11` wrong message when the redirect limit is hit
- `slice-9-12` cookidooImagePath accepts any host
- `slice-9-13` no port restriction
- `slice-10 #5` README says every PR gets a preview, but previews return 500
- `slice-10 #6` Delete safety rests on the client prompt and on a value the caller supplies
- `slice-10 #7` README says broken steps are withheld, but the code saves them with warnings
- `slice-10 #8` The rate limit is per warm instance, but the README states it per user
- `slice-10 #9` The find_image row omits allow_nc
- `slice-10 #10` The README source list is the v1 list
- `slice-10 #11` The Google setup names only the owner as test user, but the example allowlist has a second account
- `slice-10 #12` COOKIDOO_EMAIL and COOKIDOO_PASSWORD are not checked at start
- `slice-10 #13` A failed Google token exchange leaves no cause in the logs
- `slice-10 #14` commitlint.config.ts imports a package the repo does not declare
- `slice-10 #15` engines ">=22" is not the form Vercel documents, so the serving Node version is set outside the repo
- `slice-10 #16` CI actions are pinned to mutable tags, and the job has no timeout
