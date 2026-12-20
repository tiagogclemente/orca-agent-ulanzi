# Install Agent Deck for Ulanzi

There are no release packages yet: install from a clone of the repository.

## You need

- Linux with a systemd user session, Node 22 or newer and pnpm.
- Orca 1.4.248 or newer.
- A Ulanzi D200 and one of:
  - [ulanzi-d200-linux](https://github.com/racerxdl/ulanzi-d200-linux), with the reload patch from
    `contrib/ulanzi-daemon` ([ulanzi-daemon driver](ulanzi-daemon.md));
  - Ulanzi Studio, on Windows or under Wine ([U-Studio driver](u-studio.md)).
- Pane raising on press needs X11 with `xdotool` or `wmctrl`. On Wayland Orca still focuses the pane, but the window
  does not come to the front.

## Steps

1. Clone and install the service:

   ```sh
   git clone https://github.com/tiagogclemente/orca-agent-ulanzi
   cd orca-agent-ulanzi
   scripts/install-linux.sh --driver ulanzi-daemon   # or: --driver u-studio
   ```

   The script builds the service, writes `~/.orca-ulanzi/config.json` with the driver you chose, and starts the
   systemd user unit `orca-agent-ulanzi`.

2. Install the Orca plugin. Either:
   - in Orca, Settings, Plugins, Install from Git, paste `https://github.com/tiagogclemente/orca-agent-ulanzi`
     (needs a release tag in the repository); or
   - load the folder as a development plugin: `orca plugin dev load orca-plugin`, then approve it in Orca.

3. Show the agents page on the deck (ulanzi-daemon driver): `node packages/ulanzi-service/dist/cli.mjs open-page`.
   With U-Studio, drag the Orca actions onto keys instead.

4. Look at the Status key. Green "OK" with "live" and the Orca version means everything is connected.

5. Map panes to keys in the Agent Deck panel in Orca (status bar, "Agent Deck", or Ctrl+Alt+U).

6. Press a pane key to focus its pane.

## Check and debug

- `node packages/ulanzi-service/dist/cli.mjs status` prints the driver and the files it uses.
- `journalctl --user -u orca-agent-ulanzi -f` follows the service log.
- `node scripts/collect-diagnostics.mjs` writes a report for a bug, without tokens, home paths or e-mail addresses.
  Read it before you attach it.

## Uninstall

```sh
systemctl --user disable --now orca-agent-ulanzi
rm ~/.config/systemd/user/orca-agent-ulanzi.service
rm -r ~/.orca-ulanzi ~/.cache/orca-agent-ulanzi
```

Then remove the Orca plugin in Orca's Settings, Plugins. With ulanzi-daemon, switch back to your own page before you
remove `~/.config/ulanzi/orca-agents.yaml`.
