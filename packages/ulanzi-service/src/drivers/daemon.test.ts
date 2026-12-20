import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { testSocketPath } from '../../../adapter-bridge/src/test-socket.ts';
import { parseConfig, type DaemonConfig } from '../config.ts';
import type { SurfaceEvent } from '../surface.ts';
import { sendControl } from './control.ts';
import { DaemonSurface } from './daemon.ts';
import { PAGE_MARKER, imageName, isOurPage, pageText, type PageKey } from './daemon-page.ts';

const png = (s: string): Buffer => Buffer.from(`png:${s}`);
const press = (i: number) => `orca-agent-ulanzi press ${i}`;

/** The page's JSON body (the first line is the marker comment). */
const body = (text: string) =>
  JSON.parse(text.slice(text.indexOf('\n') + 1)) as {
    small_window_background?: string;
    buttons: { image: string; params: { cmd: string } }[];
  };

describe('pageText', () => {
  const keys: PageKey[] = [
    { kind: 'status', image: '/i/s.png' },
    { kind: 'pane', image: '/i/p.png' },
    { kind: 'back', image: '/i/b.png' },
    { kind: 'empty', image: '/i/e.png' },
  ];

  /** The daemon tells our page from the user's pages by its first line. */
  it('starts with the marker and gives every key of ours a press command', () => {
    const text = pageText(
      keys,
      { brightness: 80, backCommand: 'go back', stripImage: null },
      press,
      '/i/blank.png',
    );
    expect(text.startsWith(PAGE_MARKER)).toBe(true);
    expect(isOurPage(text)).toBe(true);
    const b = body(text).buttons;
    expect(b.map((x) => x.params.cmd)).toEqual([press(0), press(1), 'go back', 'true']);
    expect(b.map((x) => x.image)).toEqual(['/i/s.png', '/i/p.png', '/i/b.png', '/i/e.png']);
    expect(body(text).small_window_background).toBeUndefined();
  });

  it('adds the wide strip as button 13 when a strip image is set', () => {
    const k13 = Array.from({ length: 13 }, (): PageKey => ({ kind: 'pane', image: '/i/p.png' }));
    const text = pageText(
      k13,
      { brightness: 100, backCommand: null, stripImage: '/s.png' },
      press,
      '/i/blank.png',
    );
    expect(body(text).buttons).toHaveLength(14);
    expect(body(text).buttons[13]).toMatchObject({
      image: '/i/blank.png',
      params: { cmd: 'true' },
    });
    expect(body(text).small_window_background).toBe('/s.png');
  });

  it('names an image by its content', () => {
    expect(imageName(png('a'))).toBe(imageName(png('a')));
    expect(imageName(png('a'))).not.toBe(imageName(png('b')));
    expect(imageName(png('a'))).toMatch(/^k-[0-9a-f]{16}\.png$/);
  });
});

describe('DaemonSurface', () => {
  let dir: string;
  let cfg: DaemonConfig;
  let surface: DaemonSurface;
  let controlPath: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'daemon-'));
    controlPath = testSocketPath(dir, 'control.sock');
    cfg = parseConfig({
      daemon: {
        currentPath: join(dir, '_current.yaml'),
        pagePath: join(dir, 'orca-agents.yaml'),
        iconDir: join(dir, 'keys'),
        backCommand: 'echo back',
        minIntervalMs: 200,
      },
    }).daemon;
    surface = new DaemonSurface({
      config: cfg,
      pressCommand: press,
      blank: png('blank'),
      back: png('back'),
      controlPath,
    });
  });
  afterEach(async () => {
    await surface.stop();
    rmSync(dir, { recursive: true, force: true });
  });

  it('has the twelve keys of the default layout, numbered as on the deck', () => {
    const keys = surface.keys();
    expect(keys).toHaveLength(12);
    expect(keys[0]).toMatchObject({
      id: 'd200:0',
      kind: 'status',
      key: 1,
      position: { column: 0, row: 0 },
    });
    expect(keys[11]).toMatchObject({
      id: 'd200:11',
      kind: 'pane',
      key: 12,
      position: { column: 1, row: 2 },
    });
  });

  /** The user's own page is never overwritten: the current page is written only while it is ours. */
  it('writes the page file, and the current page only while the daemon shows ours', async () => {
    writeFileSync(cfg.currentPath, '# the user main page\nbuttons: []\n');
    await surface.draw(new Map([['d200:0', png('status')]]));
    await surface.flush();
    const page = readFileSync(cfg.pagePath, 'utf8');
    expect(isOurPage(page)).toBe(true);
    expect(readFileSync(cfg.currentPath, 'utf8')).toBe('# the user main page\nbuttons: []\n');
    const b = body(page).buttons;
    expect(b).toHaveLength(13);
    expect(readFileSync(b[0]!.image).toString()).toBe('png:status');
    expect(readFileSync(b[12]!.image).toString()).toBe('png:back');
    expect(b[12]!.params.cmd).toBe('echo back');
    expect(readFileSync(b[5]!.image).toString()).toBe('png:blank');

    writeFileSync(cfg.currentPath, page);
    await surface.draw(new Map([['d200:0', png('status 2')]]));
    await surface.flush();
    expect(readFileSync(cfg.currentPath, 'utf8')).toBe(readFileSync(cfg.pagePath, 'utf8'));
    expect(
      readFileSync(body(readFileSync(cfg.currentPath, 'utf8')).buttons[0]!.image).toString(),
    ).toBe('png:status 2');
  });

  /** The firmware re-uploads the whole page per write: frames inside the interval become one write. */
  it('spaces page writes by minIntervalMs and writes the last frame', async () => {
    await surface.draw(new Map([['d200:2', png('a')]]));
    await surface.flush();
    const first = readFileSync(cfg.pagePath, 'utf8');
    await surface.draw(new Map([['d200:2', png('b')]]));
    await surface.draw(new Map([['d200:2', png('c')]]));
    expect(readFileSync(cfg.pagePath, 'utf8')).toBe(first);
    await new Promise((r) => setTimeout(r, 400));
    const later = body(readFileSync(cfg.pagePath, 'utf8'));
    expect(readFileSync(later.buttons[2]!.image).toString()).toBe('png:c');
    expect(readdirSync(cfg.iconDir).every((n) => /^k-[0-9a-f]{16}\.png$/.test(n))).toBe(true);
  });

  it('turns a press on the control socket into a key event, and ignores positions that are not ours', async () => {
    const events: SurfaceEvent[] = [];
    surface.onEvent((e) => events.push(e));
    await surface.start();
    expect(existsSync(controlPath)).toBe(true);
    await sendControl({ type: 'press', index: 3 }, controlPath);
    await sendControl({ type: 'press', index: 12 }, controlPath);
    await new Promise((r) => setTimeout(r, 50));
    expect(events.filter((e) => e.type === 'press')).toEqual([{ type: 'press', id: 'd200:3' }]);
  });

  it('rejects a press when the service is not running', async () => {
    await expect(
      sendControl({ type: 'press', index: 0 }, join(dir, 'none.sock')),
    ).rejects.toThrow();
  });
});
