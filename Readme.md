# Agent Deck for Ulanzi

Agent Deck for Ulanzi shows the state of your agents and terminals running in [Orca](https://www.onorca.dev) on a
**Ulanzi D200** deck, and focuses a pane when you press its key.

It is a fork of [Agent Deck for Orca](https://github.com/1am/orca-agent-deck) by 1am, which does the same on an Elgato
Stream Deck. The Orca side, the key drawing and the pane logic come from there; this fork replaces the Stream Deck
plugin with a deck service that drives a Ulanzi deck. See [NOTICE.md](NOTICE.md).

## What you get

- **Pane keys** show each pane's state (working, needs input, awaiting reply, done, error, offline). Press one to
  focus that pane in Orca. Hold one (U-Studio driver) to open the Agent Deck panel.
- **Attention key** counts the panes that need you and takes you to the next one, errors first.
- **Status key** shows setup checks.
- **Back key** (ulanzi-daemon driver) returns to your own page.
- **Agent Deck panel** in Orca's right sidebar is where you map panes to keys. Open it by clicking "Agent Deck" in
  Orca's status bar or pressing Ctrl+Alt+U (Cmd+Option+U on macOS).
- Key themes: Graphite (the default), Jewel or Classic, each with an optional High contrast.

## Two ways to drive the deck

Pick one. The deck can have one owner at a time.

| Driver | What owns the deck | How keys change | Status |
|---|---|---|---|
| `ulanzi-daemon` (default) | [ulanzi-d200-linux](https://github.com/racerxdl/ulanzi-d200-linux), native on Linux | The service writes a page file; the daemon reloads it | Tested on a real D200 |
| `u-studio` | Ulanzi Studio (Windows, or Linux under Wine) | A Ulanzi Studio plugin relays keys and images | Tested against a fake Ulanzi Studio only |

- [ulanzi-daemon driver](docs/ulanzi-daemon.md)
- [U-Studio driver](docs/u-studio.md)

## Requirements

- Linux with systemd (the install script sets up a user service). Node 22 or newer, and pnpm.
- Orca 1.4.248 or newer.
- A Ulanzi D200, with ulanzi-daemon (patched to reload its page, see [contrib/ulanzi-daemon](contrib/ulanzi-daemon)) or
  Ulanzi Studio.

It has two parts and needs both: the **deck service** and the **Orca plugin**.

## Install

```sh
git clone https://github.com/tiagogclemente/orca-agent-ulanzi
cd orca-agent-ulanzi
scripts/install-linux.sh --driver ulanzi-daemon   # or: --driver u-studio
```

Then install the Orca plugin: paste `https://github.com/tiagogclemente/orca-agent-ulanzi` into Orca's Settings,
Plugins, Install from Git. Details: [Install](docs/install.md).

## Develop

```sh
pnpm i
pnpm typecheck && pnpm test && pnpm test:integration
pnpm service:build      # packages/ulanzi-service/dist/cli.mjs
pnpm ustudio:build      # the Ulanzi Studio plugin bundle
pnpm orca:build         # orca-plugin/main.mjs
```

### Branches and CI

Only `main` and `staging` live on; every other branch is a work branch and goes away once merged.

1. Start every change on a work branch made from `staging` (`git switch -c feat/x origin/staging`).
2. When it is done, open a pull request into `staging`. Merge it once CI and the review pass.
3. To release, raise the version first, in a work branch like any change: both manifests, the packages and a
   CHANGELOG section (a test checks they agree). Then open the pull request `staging -> main`.
4. The merge into `main` is the release: CI tags it `vX.Y.Z`, and Orca's plugin list picks up that tag.

CI (`.github/workflows/ci.yml`) runs on pull requests and on pushes to `staging` and `main`:

- `check`: lint, typecheck, unit and integration tests, the Orca plugin bundle freshness, the builds, image metadata;
- `eol`: every text file stays LF in a Windows clone (`scripts/ci/check-eol.sh`, with a self-test);
- `secrets`: gitleaks over the whole history (`scripts/ci/scan-secrets.sh`, with a self-test);
- `branch-flow`: pull requests into `main` come from `staging`, with a version that has no tag yet;
- `release-tag`: a push to `main` tags its version (`scripts/ci/release-tag.sh`), and fails if `main` moved without
  a new version.

`.github/workflows/claude-review.yml` reviews pull requests into `staging` or `main` with Claude when the
`ANTHROPIC_API_KEY` secret is set. It comments and never fails the pull request.

Architecture of the shared parts: [docs/architecture.md](docs/architecture.md) (written for the Stream Deck original;
the deck service takes the place of "plugin B").

## License

MIT, as the original. See [LICENSE](LICENSE) and [NOTICE.md](NOTICE.md).
