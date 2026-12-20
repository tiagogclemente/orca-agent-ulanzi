# U-Studio driver

For Ulanzi Studio, on Windows or on Linux under Wine. Ulanzi Studio keeps the deck; a Ulanzi Studio plugin relays the
keys to this service and the key images back.

> **Status: not yet tested with a real Ulanzi Studio.** The plugin follows Ulanzi's plugin SDK and passes an
> end-to-end test against a fake Ulanzi Studio. Three points are still assumptions: that the `state` image accepts a
> `data:image/png;base64,` URL, that `key` is `column_row`, and that Ulanzi Studio sends `keydown` and `keyup`. If a
> key stays blank or presses do nothing, open an issue with Ulanzi Studio's plugin log.

## Install

1. Install the service with this driver: `scripts/install-linux.sh --driver u-studio`. It listens on
   `127.0.0.1:47913` and writes `~/.orca-ulanzi/ustudio.json` with a token.
2. Build the plugin: `pnpm ustudio:build`, or `make package-ustudio` for a zip.
3. Copy the folder `packages/ustudio-plugin/com.ulanzi.ulanzistudio.orcaagent.ulanziPlugin` into Ulanzi Studio's
   Plugins folder:
   - Wine: `~/.wine/drive_c/users/<you>/AppData/Roaming/Ulanzi/UlanziDeck/Plugins`
   - Windows: `%APPDATA%\Ulanzi\UlanziDeck\Plugins`
4. Restart Ulanzi Studio. Drag the "Orca pane", "Orca status" and "Orca attention" actions onto keys.
5. Stop ulanzi-daemon if it runs: two programs cannot share the deck.

## How the plugin finds the service

The plugin reads the discovery file in this order:

1. `ORCA_ULANZI_DISCOVERY`, when set.
2. On Windows and Wine: `Z:\home\<user>\.orca-ulanzi\ustudio.json` (the Linux home under Wine), then
   `%APPDATA%\orca-ulanzi\ustudio.json`.
3. Elsewhere: `~/.orca-ulanzi/ustudio.json`.

A service on Windows itself would need its own install; the script covers Linux only.

## Gestures

- Tap a pane key to focus its pane. Hold it 1 s to open the Agent Deck panel.
- Status and Attention work as with the daemon driver.
