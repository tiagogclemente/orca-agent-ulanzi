/**
 * Main service UUID of the plugin; actions are `<MAIN_UUID>.<action>`. This module is the Ulanzi Studio side of
 * orca-agent-ulanzi without I/O (what the app sends, what the service is told, the message that sets a key image);
 * app.mjs wires it to the two sockets. Plain JavaScript: Ulanzi Studio runs it on its own Node (20.12).
 */
export const MAIN_UUID = 'com.ulanzi.ulanzistudio.orcaagent';

/** Line protocol version spoken with the service (`USTUDIO_PROTOCOL` there). */
export const PROTOCOL = 1;

/** The action kinds of the manifest. */
const KINDS = ['pane', 'status', 'attention'];

/** The key's id as the Ulanzi SDK builds it (`encodeContext`): action uuid, key and action id. */
export const contextOf = (m) => `${m.uuid}___${m.key}___${m.actionid}`;

/** Splits a context back into its parts (`decodeContext`). */
export function decodeContext(context) {
  const [uuid, key, actionid] = context.split('___');
  return { uuid, key, actionid };
}

/** The kind of one of our actions, from its UUID, or null for anything else. */
export function kindOf(uuid) {
  if (typeof uuid !== 'string' || !uuid.startsWith(`${MAIN_UUID}.`)) return null;
  const k = uuid.slice(MAIN_UUID.length + 1);
  return KINDS.includes(k) ? k : null;
}

/**
 * The message that shows a PNG on a key: `state` with a type 1 (base64 data) entry, as `setBaseDataIcon` sends it.
 * The data carries the `data:image/png;base64,` prefix, as a canvas `toDataURL()` gives it in the SDK demos.
 */
export function imageMessage(context, pngBase64) {
  const { uuid, key, actionid } = decodeContext(context);
  return {
    cmd: 'state',
    uuid: MAIN_UUID,
    key,
    actionid,
    param: {
      statelist: [
        {
          uuid,
          key,
          actionid,
          type: 1,
          data: `data:image/png;base64,${pngBase64}`,
          textData: '',
          showtext: false,
        },
      ],
    },
  };
}

/**
 * Tracks our keys and turns each message from Ulanzi Studio into what the service is told (`out`) and the
 * acknowledgement the app expects (`ack`: the SDK's main service echoes every request back with `code: 0`).
 * A `run` with no `keydown` before it (an app that sends only `run`) counts as a down and an up.
 */
export class KeyTracker {
  constructor() {
    /** Our keys: context -> { kind, key }. */
    this.keys = new Map();
    /** Contexts whose keydown came and whose run has not, so the run is not a second press. */
    this.down = new Set();
  }

  /** The `add` lines for every key, sent again after the service reconnects. */
  adds() {
    return [...this.keys].map(([id, k]) => ({ t: 'add', id, kind: k.kind, key: k.key }));
  }

  /** @returns {{ out: object[], ack: object | null }} */
  handle(m) {
    if (!m || typeof m !== 'object' || typeof m.cmd !== 'string') return { out: [], ack: null };
    if (m.code !== undefined && m.cmdType !== 'REQUEST') return { out: [], ack: null };
    const ack = { ...m, code: 0 };
    if (m.cmd === 'clear') {
      const out = [];
      for (const item of Array.isArray(m.param) ? m.param : []) {
        const id = contextOf(item);
        if (this.keys.delete(id)) out.push({ t: 'remove', id });
        this.down.delete(id);
      }
      return { out, ack };
    }
    const kind = kindOf(m.uuid);
    if (!kind) return { out: [], ack };
    const id = contextOf(m);
    if (m.cmd === 'add') {
      const known = this.keys.get(id);
      this.keys.set(id, { kind, key: String(m.key) });
      return { out: known ? [] : [{ t: 'add', id, kind, key: String(m.key) }], ack };
    }
    if (!this.keys.has(id)) {
      this.keys.set(id, { kind, key: String(m.key) });
      const add = { t: 'add', id, kind, key: String(m.key) };
      return { out: [add, ...this.keyEvent(m.cmd, id)], ack };
    }
    return { out: this.keyEvent(m.cmd, id), ack };
  }

  keyEvent(cmd, id) {
    if (cmd === 'keydown') {
      this.down.add(id);
      return [{ t: 'down', id }];
    }
    if (cmd === 'keyup') return [{ t: 'up', id }];
    if (cmd === 'run') {
      if (this.down.delete(id)) return [];
      return [
        { t: 'down', id },
        { t: 'up', id },
      ];
    }
    return [];
  }
}

/**
 * Where the service's `ustudio.json` may be, in order. Under Wine the Linux home is on the Z: drive and USERNAME is
 * the Linux user; on Windows the service's data dir is %APPDATA%\orca-ulanzi; on macOS ~/.orca-ulanzi.
 */
export function discoveryCandidates(env, platform, home) {
  const out = [];
  if (env.ORCA_ULANZI_DISCOVERY) out.push(env.ORCA_ULANZI_DISCOVERY);
  if (platform === 'win32') {
    for (const user of [env.USERNAME, env.USER].filter(Boolean))
      out.push(`Z:\\home\\${user}\\.orca-ulanzi\\ustudio.json`);
    if (env.APPDATA) out.push(`${env.APPDATA}\\orca-ulanzi\\ustudio.json`);
  } else {
    out.push(`${home}/.orca-ulanzi/ustudio.json`);
  }
  return out;
}
