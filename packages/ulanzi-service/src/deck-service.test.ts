import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DeckController, InfoModel, SlotView } from '@orca-agent-deck/core';
import { AppearanceState, GlobalSettings } from './appearance.ts';
import { DeckService, type PanelPicker } from './deck-service.ts';
import { PngRenderer } from './png.ts';
import type { Surface, SurfaceEvent, SurfaceKey } from './surface.ts';

/** A surface that keeps what it was asked to draw and lets the test fire key events. */
class FakeSurface implements Surface {
  readonly driver = 'ulanzi-daemon' as const;
  readonly model = 'Fake D200';
  readonly cols = 5;
  readonly rows = 3;
  readonly keySize = 72;
  readonly animates = false;
  frames: Map<string, Buffer>[] = [];
  private listener: (e: SurfaceEvent) => void = () => {};
  private readonly list: SurfaceKey[];
  constructor(list: SurfaceKey[]) {
    this.list = list;
  }
  keys() {
    return this.list;
  }
  connected() {
    return true;
  }
  async draw(f: ReadonlyMap<string, Buffer>) {
    this.frames.push(new Map(f));
  }
  onEvent(l: (e: SurfaceEvent) => void) {
    this.listener = l;
  }
  fire(e: SurfaceEvent) {
    this.listener(e);
  }
  async start() {}
  async stop() {}
}

const KEYS: SurfaceKey[] = [
  { id: 's', kind: 'status', key: 1, position: { column: 0, row: 0 } },
  { id: 'a', kind: 'attention', key: 2, position: { column: 1, row: 0 } },
  { id: 'p1', kind: 'pane', key: 3, position: { column: 2, row: 0 } },
  { id: 'p2', kind: 'pane', key: 4, position: { column: 3, row: 0 } },
];

const view = (state: SlotView['state'], label = 'repo/main'): SlotView => ({
  state,
  stale: false,
  label,
  line2: state,
});
const info: InfoModel = {
  heading: 'X',
  value: '0',
  caption: '',
  tone: 'neutral',
} as unknown as InfoModel;

/** Only the controller calls the service makes, recorded. */
function fakeController() {
  return {
    refresh: vi.fn(
      async (slots: string[]) =>
        new Map(slots.map((s) => [s, s === 'p1' ? view('working') : view('unmapped', '')])),
    ),
    press: vi.fn<(slot: string) => Promise<'focused'>>(async () => 'focused'),
    pressAttention: vi.fn(async () => 'focused' as const),
    locateSlot: vi.fn(() => false),
  };
}

let svc: DeckService | undefined;
afterEach(() => svc?.stop());

function make(panel?: PanelPicker) {
  const surface = new FakeSurface(KEYS);
  const c = fakeController();
  const settings = new GlobalSettings();
  settings.attach({}, () => {});
  const appearance = new AppearanceState(settings);
  appearance.load();
  svc = new DeckService({
    surface,
    controller: async () => c as unknown as DeckController,
    appearance,
    statusModel: () => info,
    attentionModel: () => info,
    ...(panel ? { panel } : {}),
  });
  return { surface, c, svc, appearance };
}

describe('DeckService', () => {
  /** The logic writes English; the service draws the language picked in the panel, and English again after. */
  it('draws the key texts in the language picked', async () => {
    const drawn: string[] = [];
    const spy = vi.spyOn(PngRenderer.prototype, 'render').mockImplementation(function (
      svg: string,
    ) {
      drawn.push(svg);
      return Buffer.from('PNG');
    });
    try {
      const { svc, appearance: look } = make();
      await look.set({ language: 'pt' });
      svc.start();
      await vi.waitFor(() => expect(drawn.some((d) => d.includes('trabalhando'))).toBe(true));
      drawn.length = 0;
      await look.set({ language: 'en' });
      await svc.repaint();
      expect(drawn.some((d) => d.includes('working'))).toBe(true);
      expect(drawn.some((d) => d.includes('trabalhando'))).toBe(false);
    } finally {
      spy.mockRestore();
    }
  });

  it('draws every key as a PNG of the key size', async () => {
    const { surface, svc } = make();
    svc.start();
    await vi.waitFor(() => expect(surface.frames.at(-1)?.size).toBe(4));
    const png = surface.frames.at(-1)!.get('p1')!;
    expect(png.subarray(1, 4).toString()).toBe('PNG');
    expect(png.readUInt32BE(16)).toBe(72);
  });

  it('routes presses: a pane focuses, Status refreshes, Attention goes to the next pane', async () => {
    const { surface, c, svc } = make();
    svc.start();
    await vi.waitFor(() => expect(c.refresh).toHaveBeenCalled());
    surface.fire({ type: 'press', id: 'p1' });
    surface.fire({ type: 'press', id: 'a' });
    const before = c.refresh.mock.calls.filter((x) => x[0].length === 0).length;
    surface.fire({ type: 'press', id: 's' });
    await vi.waitFor(() => {
      expect(c.press).toHaveBeenCalledWith('p1');
      expect(c.pressAttention).toHaveBeenCalledTimes(1);
      expect(c.refresh.mock.calls.filter((x) => x[0].length === 0).length).toBeGreaterThan(before);
    });
  });

  /** With the Orca panel in view a tap selects the key there instead of focusing the pane. */
  it('hands a tapped key to the Orca panel while it is selecting', async () => {
    const picked: number[] = [];
    const { surface, c, svc } = make({
      selecting: () => true,
      pick: (k) => (picked.push(k), true),
      open: async () => true,
    });
    svc.start();
    surface.fire({ type: 'press', id: 'p2' });
    await vi.waitFor(() => expect(picked).toEqual([4]));
    expect(c.press).not.toHaveBeenCalled();
  });

  it('opens the Orca panel at a held key', async () => {
    const open = vi.fn(async () => true as const);
    const { surface, svc } = make({ selecting: () => false, pick: () => false, open });
    svc.start();
    surface.fire({ type: 'hold', id: 'p2' });
    await vi.waitFor(() => expect(open).toHaveBeenCalledWith(4));
  });

  it('gives the Orca panel the deck: model, grid, our keys and the pane keys', async () => {
    const { c, svc } = make();
    svc.start();
    await vi.waitFor(() => expect(c.refresh).toHaveBeenCalled());
    await svc.nudge();
    const d = svc.deckState();
    expect(d).toMatchObject({ connected: true, model: 'Fake D200', cols: 5, rows: 3 });
    expect(d.keys).toEqual([
      { key: 3, label: 'repo/main', state: 'working', mapped: true },
      { key: 4, label: '', state: 'unmapped', mapped: false },
    ]);
    expect(d.layout.slice(0, 5).map((x) => x.kind)).toEqual([
      'status',
      'attention',
      'pane',
      'pane',
      'other',
    ]);
    expect(d.layout).toHaveLength(15);
    expect(svc.slotOfKey(3)).toBe('p1');
    expect(svc.slotOfKey(1)).toBeNull();
    expect(svc.keyOfSlot('p2')).toBe(4);
  });
});
