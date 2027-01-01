# Specs

Every larger change is written down here before it is built, in the format of [OpenSpec](https://github.com/Fission-AI/OpenSpec). You need no extra tool to work with it: everything is Markdown.

| Folder | What is in it |
| --- | --- |
| `specs/` | how the project works today |
| `changes/<name>/` | a planned change |
| `changes/archive/` | finished changes, including why things were decided that way |

A change has these files. Read them in this order:

1. `proposal.md`: why, what changes and what does not belong to it
2. `design.md`: how it is built, and the decisions (D1, D2 and so on)
3. `specs/`: what must be true at the end. Every scenario should be tested or tried
4. `tasks.md`: the steps, to tick off while working

## Open changes

| Change | What | State |
| --- | --- | --- |
| [add-login-page](changes/add-login-page/proposal.md) | login and settings page, only the browser side | ready to build |
| [add-cookidoo-account-linking](changes/add-cookidoo-account-linking/proposal.md) | the server and database behind it | ready to build, released after the pages |
| [add-chatgpt-support](changes/add-chatgpt-support/proposal.md) | connecting from ChatGPT | for later, after the other two |

The first two can be built at the same time. They only share [docs/login-contract.md](../docs/login-contract.md) and [docs/account-contract.md](../docs/account-contract.md).

## Building a change

For people and for coding agents:

1. Work on your own branch from `main`, and only on one change.
2. Follow `tasks.md` from top to bottom and tick off (`[x]`) what is really done.
3. Stay inside the files that the change names. If something in the spec is wrong or unclear, ask Dawid instead of guessing, and never change a contract in `docs/` alone.
4. Run `pnpm typecheck` and `pnpm test`. If you changed a spec, also run `npx -y @fission-ai/openspec@latest validate --all --strict`.
5. Commit titles look like `feat: add the login page`; a check refuses others.
6. Open a pull request to `main`. Reviewer: `Nagell` (Dawid). Assignee: whoever built it.
7. Do not merge it yourself. A merge to `main` goes live at once.

With the GitHub CLI, as a collaborator of this repository:

```bash
gh pr create --base main --reviewer Nagell --assignee @me
```

From a fork, GitHub does not let you set reviewer or assignee. Write `@Nagell` in the description instead.
