import { chmod, mkdir, rm } from 'node:fs/promises';
import { createConnection, createServer, type Server } from 'node:net';
import { dirname, join } from 'node:path';
import { deckDataDir } from '@orca-agent-deck/adapter-bridge';

/** A key event sent by `orca-agent-ulanzi press <n>`: `index` is the 0-based page position. */
export interface ControlMessage {
  type: 'press' | 'hold';
  index: number;
}

export const defaultControlPath = (): string => join(deckDataDir(), 'control.sock');

/** Longest line the control socket reads: a key event is a few dozen bytes. */
const MAX_LINE = 1024;

const parse = (line: string): ControlMessage | null => {
  try {
    const m = JSON.parse(line) as Partial<ControlMessage>;
    if ((m.type === 'press' || m.type === 'hold') && Number.isInteger(m.index) && m.index! >= 0)
      return { type: m.type, index: m.index! };
  } catch {
    /* not JSON: dropped */
  }
  return null;
};

/**
 * The unix socket a `ulanzi-daemon` page reaches the service through: a press runs `orca-agent-ulanzi press <n>`,
 * which sends one JSON line here. The socket is 0600 in the 0700 data dir, so only this user can send key events.
 */
export class ControlServer {
  private server: Server | null = null;
  private readonly path: string;
  private readonly onMessage: (m: ControlMessage) => void;

  constructor(onMessage: (m: ControlMessage) => void, path: string = defaultControlPath()) {
    this.onMessage = onMessage;
    this.path = path;
  }

  async start(): Promise<void> {
    await mkdir(dirname(this.path), { recursive: true, mode: 0o700 });
    await rm(this.path, { force: true });
    const server = createServer((sock) => {
      let buf = '';
      sock.setEncoding('utf8');
      sock.on('data', (d: string) => {
        buf += d;
        if (buf.length > MAX_LINE) return void sock.destroy();
        let nl: number;
        while ((nl = buf.indexOf('\n')) >= 0) {
          const m = parse(buf.slice(0, nl));
          buf = buf.slice(nl + 1);
          if (m) this.onMessage(m);
        }
      });
      sock.on('error', () => {});
      sock.on('end', () => {
        const m = parse(buf);
        if (m) this.onMessage(m);
        sock.end();
      });
    });
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(this.path, () => resolve());
    });
    await chmod(this.path, 0o600);
    this.server = server;
  }

  async stop(): Promise<void> {
    const s = this.server;
    this.server = null;
    if (s) await new Promise<void>((resolve) => s.close(() => resolve()));
    await rm(this.path, { force: true });
  }
}

/** Sends one key event to a running service. Rejects when none listens (the service is not running). */
export function sendControl(m: ControlMessage, path: string = defaultControlPath()): Promise<void> {
  return new Promise((resolve, reject) => {
    const sock = createConnection(path, () => sock.end(`${JSON.stringify(m)}\n`));
    sock.setTimeout(2000, () => sock.destroy(new Error('timeout')));
    sock.on('error', reject);
    sock.on('close', (hadError) => {
      if (!hadError) resolve();
    });
  });
}
