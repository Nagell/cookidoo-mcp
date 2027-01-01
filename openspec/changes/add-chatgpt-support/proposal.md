# Proposal

## Why

ChatGPT cannot connect. It stops at the first OAuth step: ChatGPT registers with its own callback address, and `/register` only accepts Claude's addresses and apps on the same computer. It answers 400 `invalid_redirect_uri`. Checked on 2027-01-01 against our code with both addresses ChatGPT uses. The rest of the sign-in is standard OAuth, but was never tried with ChatGPT.

Even without this stop, only Google accounts on the allowlist get in today, and everyone writes into the owner's Cookidoo account. So this comes **after** `add-cookidoo-account-linking`, which removes both.

## What Changes

- `/register` also accepts `https://chatgpt.com/connector_platform_oauth_redirect`, and no other address on `chatgpt.com`.
- ChatGPT only uses this fixed address if the server names itself in the sign-in answer (`iss`, RFC 9207) and announces that in its metadata (`authorization_response_iss_parameter_supported`). Otherwise it uses a different address per connector. So the server adds both, for every client.
- A neutral version of the recipe instructions for ChatGPT, because the skill is made for Claude.
- README and info page: how to add the connector to ChatGPT, written only after it really works.

## Open points

- **Which ChatGPT plans can save recipes?** OpenAI's pages disagree: the developer guide lists Plus and Pro, the help page names only Business, Enterprise and Edu for tools that write. Only a real test decides this.
- Developers report sign-ins that stop after the code was issued. If that happens here, the server log shows whether ChatGPT ever calls `/token`.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `connector-auth`: ChatGPT's callback address and `iss` in the sign-in answer.

## Impact

- `src/http/oauth/shared.ts`, `register.ts`, `metadata.ts` and the place that redirects back to the client; README, info page and skill.
- The login page needs no change: it shows `chatgpt.com` as the target by itself.
