# Notices

## Agent icons

The agent icons on the keys (`packages/core/src/agent-icons.generated.ts`) come from [Orca](https://github.com/stablyai/orca) (MIT License, Copyright (c) 2026 Lovecast Inc.), read at the tag recorded in `packages/core/src/agent-icons.lock.json`. The MIT license of Orca covers its code and files; it does not cover the logos.

The logos shown are the trademarks or logos of their owners (Anthropic, OpenAI, GitHub, Google, Cursor, Cline, Amp, Kilo, and the other agents listed in `docs/compatibility.md`). They are used only to identify the agent running in a pane. This project is not affiliated with or endorsed by any of them. If you own one of these marks and want it removed or changed, open an issue.

## Fork

Agent Deck for Ulanzi is a fork of **Agent Deck for Orca**, <https://github.com/1am/orca-agent-deck>, copyright (c) 2026
1am, released under the MIT License. The fork started from its version 1.1.0.

Kept from the original: the Orca plugin (`orca-plugin/`), the core logic and key drawing (`packages/core`), the Orca
adapters and the bridge (`packages/adapter-*`, `packages/window-raiser`), the test kit (`packages/fake-orca`) and most of
the tests and docs.

Changed in the fork: the Stream Deck plugin is removed; `packages/ulanzi-service` and `packages/ustudio-plugin` are new;
the plugin ids, data folder (`~/.orca-ulanzi`) and shortcut (Ctrl+Alt+U) differ, so both projects can be installed on
the same machine.

`contrib/ulanzi-daemon` holds a patch for [ulanzi-d200-linux](https://github.com/racerxdl/ulanzi-d200-linux) (MIT),
written for this fork.
