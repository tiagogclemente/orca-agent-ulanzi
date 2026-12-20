import { describe, expect, it } from 'vitest';
// @ts-expect-error plain JavaScript module without types: Ulanzi Studio runs it as is
import { KeyTracker, discoveryCandidates, imageMessage, kindOf } from './link.mjs';

const PANE = 'com.ulanzi.ulanzistudio.orcaagent.pane';
const k = { uuid: PANE, key: '0_1', actionid: 'a1' };
const id = `${PANE}___0_1___a1`;

describe('KeyTracker', () => {
  it('tells the service about a new key once, and acknowledges every request', () => {
    const t = new KeyTracker();
    expect(t.handle({ cmd: 'add', ...k })).toEqual({
      out: [{ t: 'add', id, kind: 'pane', key: '0_1' }],
      ack: { cmd: 'add', ...k, code: 0 },
    });
    expect(t.handle({ cmd: 'add', ...k }).out).toEqual([]);
  });

  /** Replies of the app (with a code) are not requests: no echo, or the two would ping-pong. */
  it('ignores replies from the app', () => {
    expect(new KeyTracker().handle({ cmd: 'state', code: 0, ...k })).toEqual({
      out: [],
      ack: null,
    });
  });

  it('ignores actions of other plugins but still acknowledges them', () => {
    const r = new KeyTracker().handle({
      cmd: 'add',
      uuid: 'com.ulanzi.ulanzistudio.other.x',
      key: '1',
      actionid: 'z',
    });
    expect(r.out).toEqual([]);
    expect(r.ack).not.toBeNull();
  });

  it('passes keydown and keyup, and a run after a keydown is not a second press', () => {
    const t = new KeyTracker();
    t.handle({ cmd: 'add', ...k });
    expect(t.handle({ cmd: 'keydown', ...k }).out).toEqual([{ t: 'down', id }]);
    expect(t.handle({ cmd: 'keyup', ...k }).out).toEqual([{ t: 'up', id }]);
    expect(t.handle({ cmd: 'run', ...k }).out).toEqual([]);
  });

  it('turns a run with no keydown into a press', () => {
    const t = new KeyTracker();
    t.handle({ cmd: 'add', ...k });
    expect(t.handle({ cmd: 'run', ...k }).out).toEqual([
      { t: 'down', id },
      { t: 'up', id },
    ]);
  });

  /** A key the app shows without an `add` first (a profile loaded before the plugin) still works. */
  it('adds a key it first hears of in a key event', () => {
    expect(new KeyTracker().handle({ cmd: 'keydown', ...k }).out).toEqual([
      { t: 'add', id, kind: 'pane', key: '0_1' },
      { t: 'down', id },
    ]);
  });

  it('removes cleared keys and lists the rest for a reconnect', () => {
    const t = new KeyTracker();
    t.handle({ cmd: 'add', ...k });
    t.handle({
      cmd: 'add',
      uuid: 'com.ulanzi.ulanzistudio.orcaagent.status',
      key: '0_0',
      actionid: 's',
    });
    expect(t.handle({ cmd: 'clear', param: [k] }).out).toEqual([{ t: 'remove', id }]);
    expect(t.adds()).toEqual([
      {
        t: 'add',
        id: 'com.ulanzi.ulanzistudio.orcaagent.status___0_0___s',
        kind: 'status',
        key: '0_0',
      },
    ]);
  });
});

describe('helpers', () => {
  it('knows our three actions only', () => {
    expect(kindOf(PANE)).toBe('pane');
    expect(kindOf('com.ulanzi.ulanzistudio.orcaagent.attention')).toBe('attention');
    expect(kindOf('com.ulanzi.ulanzistudio.orcaagent')).toBeNull();
    expect(kindOf('com.ulanzi.ulanzistudio.orcaagent.other')).toBeNull();
  });

  it('builds the state message with a data URL', () => {
    const m = imageMessage(id, 'QUJD');
    expect(m.cmd).toBe('state');
    expect(m.param.statelist[0]).toMatchObject({
      uuid: PANE,
      key: '0_1',
      actionid: 'a1',
      type: 1,
      data: 'data:image/png;base64,QUJD',
    });
  });

  /** Under Wine the Linux home is on Z:, and USERNAME is the Linux user. */
  it('looks for the discovery file on Z: under Wine, in APPDATA on Windows, in the home elsewhere', () => {
    expect(
      discoveryCandidates(
        { USERNAME: 'ann', APPDATA: 'C:\\Users\\ann\\AppData\\Roaming' },
        'win32',
        'C:\\Users\\ann',
      ),
    ).toEqual([
      'Z:\\home\\ann\\.orca-ulanzi\\ustudio.json',
      'C:\\Users\\ann\\AppData\\Roaming\\orca-ulanzi\\ustudio.json',
    ]);
    expect(
      discoveryCandidates({ ORCA_ULANZI_DISCOVERY: '/x.json' }, 'darwin', '/Users/ann'),
    ).toEqual(['/x.json', '/Users/ann/.orca-ulanzi/ustudio.json']);
  });
});
