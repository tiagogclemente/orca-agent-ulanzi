import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_LAYOUT, D200_KEYS, loadConfig, parseConfig } from './config.ts';

let dir: string;
beforeEach(() => (dir = mkdtempSync(join(tmpdir(), 'cfg-'))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('config', () => {
  /** A user with no config file gets the ulanzi-daemon driver and the D200 layout. */
  it('defaults to ulanzi-daemon with Status, Attention, ten panes and Back', () => {
    const c = loadConfig(join(dir, 'missing.json'));
    expect(c.driver).toBe('ulanzi-daemon');
    expect(c.daemon.layout).toEqual(DEFAULT_LAYOUT);
    expect(c.daemon.layout).toHaveLength(D200_KEYS);
    expect(c.daemon.layout.filter((k) => k === 'pane')).toHaveLength(10);
    expect(c.daemon.currentPath).toBe(join(homedir(), '.config/ulanzi/_current.yaml'));
    expect(c.ustudio.port).toBe(47913);
  });

  it('expands ~ in paths and keeps what the file sets', () => {
    const c = parseConfig({
      driver: 'u-studio',
      daemon: { pagePath: '~/x/page.yaml', stripImage: '~/strip.png', backCommand: 'echo back' },
      ustudio: { port: 50000 },
    });
    expect(c.driver).toBe('u-studio');
    expect(c.daemon.pagePath).toBe(join(homedir(), 'x/page.yaml'));
    expect(c.daemon.stripImage).toBe(join(homedir(), 'strip.png'));
    expect(c.daemon.backCommand).toBe('echo back');
    expect(c.ustudio.port).toBe(50000);
  });

  /** A layout of the wrong size would shift every key: refused with the field named. */
  it('refuses a layout that is not 13 keys, naming the field', () => {
    const path = join(dir, 'c.json');
    writeFileSync(path, JSON.stringify({ daemon: { layout: ['pane'] } }));
    expect(() => loadConfig(path)).toThrow(/daemon\.layout/);
  });

  it('refuses a file that is not JSON, naming the file', () => {
    const path = join(dir, 'c.json');
    writeFileSync(path, '{ nope');
    expect(() => loadConfig(path)).toThrow(path);
  });

  it('refuses an unknown driver', () => {
    expect(() => parseConfig({ driver: 'stream-deck' })).toThrow();
  });
});
