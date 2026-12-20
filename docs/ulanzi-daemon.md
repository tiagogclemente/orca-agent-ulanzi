# ulanzi-daemon driver

The default driver. [ulanzi-d200-linux](https://github.com/racerxdl/ulanzi-d200-linux) keeps the D200; this service
writes an "Orca agents" page for it.

## How it works

1. The daemon runs the page file named in its systemd unit, usually `~/.config/ulanzi/_current.yaml`.
2. The service draws every key as a PNG, stores it in `~/.cache/orca-agent-ulanzi/keys` (one file per image, named by
   its hash), and writes the page to `~/.config/ulanzi/orca-agents.yaml`.
3. While `_current.yaml` holds our page, the service also writes it there. It knows its page by the first line
   `# orca-agent-ulanzi page`, and never overwrites another page.
4. The patched daemon sees the file change and pushes the page to the deck.
5. A key press runs `cli.mjs press <n>`, which tells the service through `~/.orca-ulanzi/control.sock`.

The D200 replaces the whole page on each upload, so the service writes at most once per `minIntervalMs` (1 s by
default). Keys do not animate in this mode.

## The daemon patch

The upstream daemon reads its page only at start. The patch makes it reload the page file when it changes (checked
every 0.3 s). A page that does not load or validate is ignored, and the current page stays.

- `contrib/ulanzi-daemon/upstream-main.patch` applies to the upstream `main` branch.
- `contrib/ulanzi-daemon/with-small-window-commits.patch` is the same change on a tree that already has the
  small-window (strip) commits.

```sh
cd ~/path/to/ulanzi-d200-linux
git am /path/to/orca-agent-ulanzi/contrib/ulanzi-daemon/upstream-main.patch
systemctl --user restart ulanzi-daemon
```

## Switching pages

- Open the agents page: `node packages/ulanzi-service/dist/cli.mjs open-page`. It copies the agents page over
  `_current.yaml`. Put that command on a key of your own page to get there from the deck.
- Leave it: the Back key runs `daemon.backCommand`, for example
  `cp -T ~/.config/ulanzi/config.yaml ~/.config/ulanzi/_current.yaml`. With no command set, Back does nothing.

## Configuration

`~/.orca-ulanzi/config.json` (`cli.mjs init` writes the defaults):

```json
{
  "driver": "ulanzi-daemon",
  "daemon": {
    "currentPath": "~/.config/ulanzi/_current.yaml",
    "pagePath": "~/.config/ulanzi/orca-agents.yaml",
    "backCommand": "cp -T ~/.config/ulanzi/config.yaml ~/.config/ulanzi/_current.yaml",
    "brightness": 100,
    "stripImage": null,
    "minIntervalMs": 1000,
    "layout": ["status", "attention", "pane", "pane", "pane",
               "pane", "pane", "pane", "pane", "pane",
               "pane", "pane", "back"]
  }
}
```

- `layout` names the 13 square keys, left to right and top to bottom: `pane`, `status`, `attention`, `back` or
  `empty`.
- `stripImage` puts an image on the wide strip; `null` leaves the strip to the daemon.

Restart the service after a change: `systemctl --user restart orca-agent-ulanzi`.

## Limits

- No hold gesture: the daemon runs a command on key release only. Map panes in the Agent Deck panel in Orca.
- A press arrives after the daemon starts a process (about 60 ms on the test machine).
