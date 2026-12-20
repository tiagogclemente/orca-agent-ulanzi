import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { connect, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { SurfaceEvent } from '../surface.ts';
import { USTUDIO_PROTOCOL, UStudioSurface, parseKeyPosition } from './ustudio.ts';

let dir: string;
let surface: UStudioSurface;
let events: SurfaceEvent[];
const sockets: Socket[] = [];

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'ustudio-'));
  surface = new UStudioSurface({ port: 0 }, { discoveryPath: join(dir, 'ustudio.json') });
  events = [];
  surface.onEvent((e) => events.push(e));
  await surface.start();
});
afterEach(async () => {
  for (const s of sockets.splice(0)) s.destroy();
  await surface.stop();
  rmSync(dir, { recursive: true, force: true });
});

/** A fake Ulanzi Studio plugin: sends lines, collects the service's lines. */
async function plugin(token?: string) {
  const d = JSON.parse(readFileSync(join(dir, 'ustudio.json'), 'utf8')) as {
    port: number;
    token: string;
  };
  const s = connect(d.port, '127.0.0.1');
  sockets.push(s);
  const got: Record<string, unknown>[] = [];
  let buf = '';
  s.setEncoding('utf8');
  s.on('data', (x: string) => {
    buf += x;
    let nl: number;
    while ((nl = buf.indexOf('\n')) >= 0) {
      got.push(JSON.parse(buf.slice(0, nl)) as Record<string, unknown>);
      buf = buf.slice(nl + 1);
    }
  });
  await new Promise((r) => s.once('connect', r));
  const send = (m: object) => s.write(`${JSON.stringify(m)}\n`);
  send({ t: 'hello', token: token ?? d.token, v: USTUDIO_PROTOCOL, plugin: 'test' });
  await tick();
  return { s, got, send };
}
const tick = (ms = 60) => new Promise((r) => setTimeout(r, ms));

describe('UStudioSurface', () => {
  it('writes a private discovery file with the port and a token', () => {
    const path = join(dir, 'ustudio.json');
    const d = JSON.parse(readFileSync(path, 'utf8')) as { port: number; token: string };
    expect(d.port).toBe(surface.port);
    expect(d.token).toMatch(/^[0-9a-f]{64}$/);
    if (process.platform !== 'win32') expect(statSync(path).mode & 0o077).toBe(0);
  });

  /** Any local program can open a loopback port: without the token it gets nothing. */
  it('refuses a plugin with the wrong token', async () => {
    const p = await plugin('0'.repeat(64));
    expect(p.got).toEqual([{ t: 'refused', reason: 'token' }]);
    expect(surface.connected()).toBe(false);
  });

  it('takes the keys a plugin adds, with their D200 position, and sends each image once', async () => {
    const p = await plugin();
    expect(p.got[0]).toEqual({ t: 'welcome', v: USTUDIO_PROTOCOL });
    expect(surface.connected()).toBe(true);
    p.send({ t: 'add', id: 'ctx-a', kind: 'pane', key: '2_1' });
    p.send({ t: 'add', id: 'ctx-b', kind: 'attention', key: 'odd' });
    await tick();
    expect(surface.keys()).toEqual([
      { id: 'ctx-a', kind: 'pane', key: 8, position: { column: 2, row: 1 } },
      { id: 'ctx-b', kind: 'attention', key: 16 },
    ]);
    await surface.draw(
      new Map([
        ['ctx-a', Buffer.from('A')],
        ['ghost', Buffer.from('G')],
      ]),
    );
    await surface.draw(new Map([['ctx-a', Buffer.from('A')]]));
    await tick();
    expect(p.got.filter((m) => m['t'] === 'image')).toEqual([
      { t: 'image', id: 'ctx-a', png: Buffer.from('A').toString('base64') },
    ]);
  });

  it('turns a short down/up into a press, and a press on Status or Attention too', async () => {
    const p = await plugin();
    p.send({ t: 'add', id: 'a', kind: 'pane', key: '0_0' });
    p.send({ t: 'add', id: 's', kind: 'status', key: '1_0' });
    p.send({ t: 'down', id: 'a' });
    p.send({ t: 'up', id: 'a' });
    p.send({ t: 'down', id: 's' });
    p.send({ t: 'up', id: 's' });
    await tick();
    expect(events.filter((e) => e.type === 'press')).toEqual([
      { type: 'press', id: 'a' },
      { type: 'press', id: 's' },
    ]);
  });

  /** A pane key held for a second opens the Orca panel; its release is not also a press. */
  it('reports a hold on a pane key once, and swallows its release', async () => {
    const p = await plugin();
    p.send({ t: 'add', id: 'a', kind: 'pane', key: '0_0' });
    p.send({ t: 'down', id: 'a' });
    await tick(1100);
    p.send({ t: 'up', id: 'a' });
    await tick();
    expect(events.filter((e) => e.type === 'hold' || e.type === 'press')).toEqual([
      { type: 'hold', id: 'a' },
    ]);
  });

  it('forgets the keys when the plugin goes away', async () => {
    const p = await plugin();
    p.send({ t: 'add', id: 'a', kind: 'pane', key: '0_0' });
    await tick();
    p.s.destroy();
    await tick();
    expect(surface.connected()).toBe(false);
    expect(surface.keys()).toEqual([]);
    expect(events).toContainEqual({ type: 'connection', connected: false });
  });
});

describe('parseKeyPosition', () => {
  it('reads col_row and nothing else', () => {
    expect(parseKeyPosition('3_2')).toEqual({ column: 3, row: 2 });
    expect(parseKeyPosition('3-2')).toBeNull();
    expect(parseKeyPosition(undefined)).toBeNull();
  });
});
