import { randomBytes, timingSafeEqual } from 'node:crypto';
import { chmod, mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server, type Socket } from 'node:net';
import { dirname, join } from 'node:path';
import { deckDataDir } from '@orca-agent-deck/adapter-bridge';
import { HoldGestures } from '@orca-agent-deck/core';
import { D200_COLS, D200_ROWS, type UStudioConfig } from '../config.ts';
import type { KeyKind, Surface, SurfaceEvent, SurfaceKey } from '../surface.ts';

/** Version of the line protocol between the service and the Ulanzi Studio plugin. */
export const USTUDIO_PROTOCOL = 1;

export const defaultUStudioDiscoveryPath = (): string => join(deckDataDir(), 'ustudio.json');

/** Longest line read from the plugin: key events are short. */
const MAX_LINE = 16 * 1024;
/** Time the plugin has to say hello with the token. */
const HELLO_MS = 3000;

/** Plugin to service, one JSON object per line. */
export type PluginMessage =
  | { t: 'hello'; token: string; v: number; plugin?: string }
  | { t: 'add'; id: string; kind: KeyKind; key?: string }
  | { t: 'remove'; id: string }
  | { t: 'down'; id: string }
  | { t: 'up'; id: string };

/** Service to plugin. */
export type ServiceMessage =
  | { t: 'welcome'; v: number }
  | { t: 'refused'; reason: 'token' | 'version' }
  | { t: 'image'; id: string; png: string };

/**
 * Ulanzi Studio's key id is `col_row` on the devices seen so far (the same naming the D200 firmware uses in its page
 * manifest). Anything else gives no position: the key then gets a number in the order it appeared.
 */
export function parseKeyPosition(key: string | undefined): { column: number; row: number } | null {
  const m = /^(\d+)_(\d+)$/.exec(key ?? '');
  return m ? { column: Number(m[1]), row: Number(m[2]) } : null;
}

function parse(line: string): PluginMessage | null {
  try {
    const m = JSON.parse(line) as Record<string, unknown>;
    const id = typeof m['id'] === 'string' && m['id'].length <= 512 ? m['id'] : null;
    switch (m['t']) {
      case 'hello':
        return typeof m['token'] === 'string' && typeof m['v'] === 'number'
          ? {
              t: 'hello',
              token: m['token'],
              v: m['v'],
              ...(typeof m['plugin'] === 'string' ? { plugin: m['plugin'] } : {}),
            }
          : null;
      case 'add': {
        const kind = m['kind'];
        if (!id || (kind !== 'pane' && kind !== 'status' && kind !== 'attention')) return null;
        return {
          t: 'add',
          id,
          kind,
          ...(typeof m['key'] === 'string' ? { key: m['key'] } : {}),
        };
      }
      case 'remove':
      case 'down':
      case 'up':
        return id ? { t: m['t'], id } : null;
      default:
        return null;
    }
  } catch {
    return null;
  }
}

const sameToken = (a: string, b: string): boolean => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

/**
 * The deck as Ulanzi Studio shows it: our plugin (packages/ustudio-plugin) runs inside Ulanzi Studio, tells the
 * service which keys hold our actions and their key events, and sets the PNG the service sends for each key. It
 * connects over loopback TCP, since under Wine it cannot reach a unix socket. The port and a token are in
 * `ustudio.json` in the data dir (0600), which the plugin reads (on Wine through the Z: drive); the plugin proves
 * the token in its first line, and one plugin is connected at a time.
 */
export class UStudioSurface implements Surface {
  readonly driver = 'u-studio' as const;
  readonly model = 'Ulanzi D200 (Ulanzi Studio)';
  readonly cols = D200_COLS;
  readonly rows = D200_ROWS;
  readonly keySize = 196;
  readonly animates = true;
  private readonly cfg: UStudioConfig;
  private readonly discoveryPath: string;
  private readonly log: (m: string) => void;
  private readonly listeners = new Set<(e: SurfaceEvent) => void>();
  private readonly keyMap = new Map<string, SurfaceKey>();
  private readonly sent = new Map<string, string>();
  private readonly gestures = new HoldGestures((id) => this.emit({ type: 'hold', id }));
  private readonly token = randomBytes(32).toString('hex');
  private server: Server | null = null;
  private peer: Socket | null = null;
  private order = 0;

  constructor(
    cfg: UStudioConfig,
    opts: { discoveryPath?: string; log?: (m: string) => void } = {},
  ) {
    this.cfg = cfg;
    this.discoveryPath = opts.discoveryPath ?? defaultUStudioDiscoveryPath();
    this.log = opts.log ?? (() => {});
  }

  /** The port actually listened on (the configured one; tests pass 0 for any). */
  port = 0;

  keys(): SurfaceKey[] {
    return [...this.keyMap.values()];
  }

  connected(): boolean {
    return this.peer !== null;
  }

  onEvent(listener: (e: SurfaceEvent) => void): void {
    this.listeners.add(listener);
  }

  async start(): Promise<void> {
    const server = createServer((s) => this.accept(s));
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(this.cfg.port, '127.0.0.1', () => resolve());
    });
    this.server = server;
    const addr = server.address();
    this.port = typeof addr === 'object' && addr ? addr.port : this.cfg.port;
    await mkdir(dirname(this.discoveryPath), { recursive: true, mode: 0o700 });
    const tmp = `${this.discoveryPath}.${process.pid}.tmp`;
    await writeFile(
      tmp,
      JSON.stringify({ v: USTUDIO_PROTOCOL, port: this.port, token: this.token, pid: process.pid }),
      { mode: 0o600 },
    );
    await chmod(tmp, 0o600);
    await rename(tmp, this.discoveryPath);
    this.log(`ustudio: listening on 127.0.0.1:${this.port}`);
  }

  async stop(): Promise<void> {
    this.peer?.destroy();
    this.peer = null;
    const s = this.server;
    this.server = null;
    if (s) await new Promise<void>((resolve) => s.close(() => resolve()));
    await rm(this.discoveryPath, { force: true });
  }

  async draw(frame: ReadonlyMap<string, Buffer>): Promise<void> {
    const p = this.peer;
    if (!p) return;
    for (const [id, png] of frame) {
      if (!this.keyMap.has(id)) continue;
      const b64 = png.toString('base64');
      if (this.sent.get(id) === b64) continue;
      this.sent.set(id, b64);
      this.send(p, { t: 'image', id, png: b64 });
    }
  }

  private emit(e: SurfaceEvent): void {
    for (const l of this.listeners) l(e);
  }

  private send(s: Socket, m: ServiceMessage): void {
    if (!s.destroyed) s.write(`${JSON.stringify(m)}\n`);
  }

  /**
   * A new connection: it must say hello with the token first. One Ulanzi Studio at a time, so an accepted plugin (a
   * restarted one) replaces the one before it.
   */
  private accept(s: Socket): void {
    let authed = false;
    let buf = '';
    const hello = setTimeout(() => s.destroy(), HELLO_MS);
    s.setEncoding('utf8');
    s.on('error', () => {});
    s.on('close', () => {
      clearTimeout(hello);
      if (this.peer !== s) return;
      this.peer = null;
      this.keyMap.clear();
      this.sent.clear();
      this.log('ustudio: plugin disconnected');
      this.emit({ type: 'connection', connected: false });
      this.emit({ type: 'keys' });
    });
    s.on('data', (d: string) => {
      buf += d;
      if (buf.length > MAX_LINE) return void s.destroy();
      let nl: number;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const m = parse(buf.slice(0, nl));
        buf = buf.slice(nl + 1);
        if (!m) {
          if (!authed) return void s.destroy();
          continue;
        }
        if (!authed) {
          if (m.t !== 'hello' || !sameToken(m.token, this.token)) {
            this.send(s, { t: 'refused', reason: 'token' });
            return void s.end();
          }
          if (m.v !== USTUDIO_PROTOCOL) {
            this.send(s, { t: 'refused', reason: 'version' });
            return void s.end();
          }
          authed = true;
          clearTimeout(hello);
          this.peer?.destroy();
          this.peer = s;
          this.keyMap.clear();
          this.sent.clear();
          this.order = 0;
          this.send(s, { t: 'welcome', v: USTUDIO_PROTOCOL });
          this.log(`ustudio: plugin connected${m.plugin ? ` (${m.plugin})` : ''}`);
          this.emit({ type: 'connection', connected: true });
          continue;
        }
        this.handle(m);
      }
    });
  }

  /**
   * A message of the accepted plugin. Status and Attention have no hold, so their release is always a press; a pane
   * key's hold already acted while it was down, so its release is swallowed.
   */
  private handle(m: PluginMessage): void {
    if (m.t === 'add') {
      const pos = parseKeyPosition(m.key);
      const key = pos ? pos.row * this.cols + pos.column + 1 : null;
      this.keyMap.set(m.id, {
        id: m.id,
        kind: m.kind,
        key: key ?? this.cols * this.rows + ++this.order,
        ...(pos ? { position: pos } : {}),
      });
      this.sent.delete(m.id);
      this.emit({ type: 'keys' });
    } else if (m.t === 'remove') {
      this.keyMap.delete(m.id);
      this.sent.delete(m.id);
      this.emit({ type: 'keys' });
    } else if (m.t === 'down') {
      if (this.keyMap.get(m.id)?.kind === 'pane') this.gestures.keyDown(m.id);
    } else if (m.t === 'up') {
      const k = this.keyMap.get(m.id);
      if (!k) return;
      if (k.kind !== 'pane' || this.gestures.keyUp(m.id)) this.emit({ type: 'press', id: m.id });
    }
  }
}
