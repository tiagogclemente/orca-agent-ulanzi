import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { WebSocketServer, type WebSocket } from 'ws';
import { UStudioSurface } from '../../packages/ulanzi-service/src/drivers/ustudio.ts';
import type { SurfaceEvent } from '../../packages/ulanzi-service/src/surface.ts';

const APP = join(
  import.meta.dirname,
  '../../packages/ustudio-plugin/com.ulanzi.ulanzistudio.orcaagent.ulanziPlugin/plugin/app.js',
);
const PANE = 'com.ulanzi.ulanzistudio.orcaagent.pane';

/**
 * The built Ulanzi Studio plugin between a fake Ulanzi Studio (a WebSocket server speaking the SDK's messages) and
 * the real service surface. Run `pnpm -C packages/ustudio-plugin build` first; the test is skipped without it.
 */
describe.skipIf(!existsSync(APP))('Ulanzi Studio plugin, end to end', () => {
  let dir: string;
  let surface: UStudioSurface;
  let wss: WebSocketServer;
  let app: ChildProcess;
  let studio: WebSocket;
  const fromPlugin: Record<string, unknown>[] = [];
  const events: SurfaceEvent[] = [];

  beforeAll(() => expect(existsSync(APP)).toBe(true));

  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), 'ustudio-e2e-'));
    fromPlugin.length = 0;
    events.length = 0;
    surface = new UStudioSurface({ port: 0 }, { discoveryPath: join(dir, 'ustudio.json') });
    surface.onEvent((e) => events.push(e));
    await surface.start();
    wss = new WebSocketServer({ port: 0, host: '127.0.0.1' });
    await new Promise((r) => wss.once('listening', r));
    const connected = new Promise<WebSocket>((resolve) =>
      wss.once('connection', (s) => {
        s.on('message', (d) => fromPlugin.push(JSON.parse(String(d)) as Record<string, unknown>));
        resolve(s);
      }),
    );
    const port = (wss.address() as { port: number }).port;
    app = spawn(process.execPath, [APP, '127.0.0.1', String(port), 'en'], {
      env: { ...process.env, ORCA_ULANZI_DISCOVERY: join(dir, 'ustudio.json') },
      stdio: process.env.E2E_DEBUG ? 'inherit' : 'ignore',
    });
    studio = await connected;
    await waitFor(() => surface.connected());
  });

  afterEach(async () => {
    app.kill();
    await new Promise((r) => wss.close(r));
    await surface.stop();
    rmSync(dir, { recursive: true, force: true });
  });

  const send = (m: object) => studio.send(JSON.stringify(m));
  const key = { uuid: PANE, key: '1_0', actionid: 'act-1' };
  const context = `${PANE}___1_0___act-1`;

  it('registers as the main service, and acknowledges what the app sends', async () => {
    await waitFor(() => fromPlugin.length > 0);
    expect(fromPlugin[0]).toEqual({
      code: 0,
      cmd: 'connected',
      uuid: 'com.ulanzi.ulanzistudio.orcaagent',
    });
    send({ cmd: 'add', ...key, param: {} });
    await waitFor(() => fromPlugin.some((m) => m['cmd'] === 'add'));
    expect(fromPlugin.find((m) => m['cmd'] === 'add')).toMatchObject({
      cmd: 'add',
      code: 0,
      key: '1_0',
    });
  });

  it('adds a key with its position, turns keydown/keyup into a press, and shows the image the service sends', async () => {
    send({ cmd: 'add', ...key, param: {} });
    await waitFor(() => surface.keys().length === 1);
    expect(surface.keys()[0]).toMatchObject({ id: context, kind: 'pane', key: 2 });

    send({ cmd: 'keydown', ...key });
    send({ cmd: 'keyup', ...key });
    await waitFor(() => events.some((e) => e.type === 'press'));
    expect(events.filter((e) => e.type === 'press')).toEqual([{ type: 'press', id: context }]);

    await surface.draw(new Map([[context, Buffer.from('PNGDATA')]]));
    await waitFor(() => fromPlugin.some((m) => m['cmd'] === 'state'));
    expect(fromPlugin.find((m) => m['cmd'] === 'state')).toEqual({
      cmd: 'state',
      uuid: 'com.ulanzi.ulanzistudio.orcaagent',
      key: '1_0',
      actionid: 'act-1',
      param: {
        statelist: [
          {
            uuid: PANE,
            key: '1_0',
            actionid: 'act-1',
            type: 1,
            data: `data:image/png;base64,${Buffer.from('PNGDATA').toString('base64')}`,
            textData: '',
            showtext: false,
          },
        ],
      },
    });
  });

  it('drops a key the app clears', async () => {
    send({ cmd: 'add', ...key, param: {} });
    await waitFor(() => surface.keys().length === 1);
    send({ cmd: 'clear', param: [key] });
    await waitFor(() => surface.keys().length === 0);
  });
});

async function waitFor(ok: () => boolean, ms = 5000): Promise<void> {
  const end = Date.now() + ms;
  while (!ok()) {
    if (Date.now() > end) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 20));
  }
}
