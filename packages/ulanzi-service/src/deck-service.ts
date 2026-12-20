import {
  deckLayout,
  deckText,
  driftClock,
  driftSeed,
  renderInfoKey,
  renderKey,
  spinnerAdvances,
  type DeckController,
  type InfoModel,
  type Language,
  type LayoutCell,
  type SlotView,
} from '@orca-agent-deck/core';
import type { AppearanceState } from './appearance.ts';
import { PngRenderer } from './png.ts';
import type { Surface, SurfaceKey } from './surface.ts';

/** How long a hint (a failed press, "Map in Orca") stays on a key. */
const HINT_MS = 3000;
/** Pane keys poll Orca at this pace; a push from the Orca plugin refreshes them at once. */
const PANE_POLL_MS = 2000;
/** The Status and Attention keys repaint at this pace. */
const INFO_POLL_MS = 1000;
/** Animation tick of a surface that animates (spinner, Jewel drift). */
const TICK_MS = 250;

/**
 * The Orca panel, the one place a key is mapped. While it is in view `pick` hands it a tapped key (false: it could
 * not be sent); `open` shows it at a held key's details (false: not opened), or hides the right sidebar ('hidden').
 */
export interface PanelPicker {
  selecting(): boolean;
  pick(key: number): boolean;
  open(key: number): Promise<boolean | 'hidden'>;
}

export interface DeckServiceOptions {
  surface: Surface;
  controller: () => Promise<DeckController>;
  appearance: AppearanceState;
  /** The Status key's model: worst setup check, else Orca's health. */
  statusModel: (c: DeckController) => InfoModel;
  /** The Attention key's model. */
  attentionModel: (c: DeckController) => InfoModel;
  panel?: PanelPicker;
  /** Brings Orca to the front; a no-op where the OS does not allow it. */
  raise?: () => Promise<unknown>;
  log?: (m: string) => void;
}

/** The deck as the Orca panel draws it (the `deckState` frame without its envelope). */
export interface DeckStateView {
  connected: boolean;
  model: string | null;
  cols: number;
  rows: number;
  keys: { key: number; label: string; state: string; mapped: boolean }[];
  layout: LayoutCell[];
}

/**
 * Draws the Orca panes and the Status and Attention keys on a surface and acts on its key events: a tap focuses the
 * pane (or, with the Orca panel in view, selects the key there); a hold opens the panel at the key. One instance per
 * surface; the controller is shared with the bridge.
 */
export class DeckService {
  private readonly o: Required<Omit<DeckServiceOptions, 'panel' | 'raise' | 'log'>> &
    Pick<DeckServiceOptions, 'panel'>;
  private readonly raise: () => Promise<unknown>;
  private readonly log: (m: string) => void;
  private readonly png: PngRenderer;
  private readonly views = new Map<string, SlotView>();
  private readonly hints = new Map<string, { text: string; until: number }>();
  private readonly timers: NodeJS.Timeout[] = [];
  private ctl: DeckController | undefined;
  private tick = 0;
  private spin = 0;
  private again = false;
  private running: Promise<void> | null = null;
  private painting: Promise<void> | null = null;
  private paintAgain = false;

  constructor(o: DeckServiceOptions) {
    this.o = o;
    this.raise = o.raise ?? (() => Promise.resolve());
    this.log = o.log ?? (() => {});
    this.png = new PngRenderer(o.surface.keySize);
  }

  get surface(): Surface {
    return this.o.surface;
  }

  /** Listens to the surface and starts the polls. The surface itself is started by the caller. */
  start(): void {
    const s = this.o.surface;
    s.onEvent((e) => {
      if (e.type === 'press') void this.press(e.id).catch((x) => this.fail('press', x));
      else if (e.type === 'hold') void this.hold(e.id).catch((x) => this.fail('hold', x));
      else if (e.type === 'keys') void this.keysChanged().catch((x) => this.fail('keys', x));
      else void this.repaint().catch((x) => this.fail('repaint', x));
    });
    this.timers.push(setInterval(() => void this.refresh(), PANE_POLL_MS));
    this.timers.push(
      setInterval(
        () =>
          void this.controller()
            .then((c) => c.refresh([]))
            .then(() => this.repaint())
            .catch((x) => this.fail('info refresh', x)),
        INFO_POLL_MS,
      ),
    );
    if (s.animates)
      this.timers.push(
        setInterval(() => {
          this.tick++;
          if (this.animating()) void this.repaint().catch((x) => this.fail('repaint', x));
        }, TICK_MS),
      );
    void this.keysChanged().catch((x) => this.fail('keys', x));
  }

  stop(): void {
    for (const t of this.timers) clearInterval(t);
    this.timers.length = 0;
  }

  /** A push from the Orca plugin arrived, or a mapping changed: refresh now instead of at the next poll. */
  nudge(): Promise<void> {
    return this.refresh();
  }

  /** The key number a slot has on the deck, or null. */
  keyOfSlot(slot: string): number | null {
    return this.o.surface.keys().find((k) => k.id === slot)?.key ?? null;
  }

  /** The pane slot at a 1-based key number, or null (a Status or Attention key is not a slot). */
  slotOfKey(key: number): string | null {
    return this.o.surface.keys().find((k) => k.key === key && k.kind === 'pane')?.id ?? null;
  }

  deckState(): DeckStateView {
    const s = this.o.surface;
    if (!s.connected())
      return { connected: false, model: null, cols: 0, rows: 0, keys: [], layout: [] };
    const keys = s
      .keys()
      .filter((k) => k.kind === 'pane' && k.key !== null)
      .map((k) => {
        const v = this.views.get(k.id);
        const mapped = !!v && v.state !== 'unmapped';
        return {
          key: k.key!,
          label: mapped ? v.label : '',
          state: v?.state ?? 'unmapped',
          mapped,
        };
      })
      .sort((x, y) => x.key - y.key);
    const located = s
      .keys()
      .filter((k): k is SurfaceKey & { key: number } => k.key !== null)
      .map((k) => ({
        kind: k.kind,
        coordinates: k.position ?? {
          column: (k.key - 1) % s.cols,
          row: Math.floor((k.key - 1) / s.cols),
        },
      }));
    return {
      connected: true,
      model: s.model,
      cols: s.cols,
      rows: s.rows,
      keys,
      layout: deckLayout(s.cols, s.rows, located),
    };
  }

  /** Created on first use, then shared. */
  private controller(): Promise<DeckController> {
    return this.o.controller().then((c) => (this.ctl = c));
  }

  private fail(what: string, e: unknown): void {
    this.log(`${what} failed: ${e instanceof Error ? e.message : String(e)}`);
  }

  private paneIds(): string[] {
    return this.o.surface
      .keys()
      .filter((k) => k.kind === 'pane')
      .map((k) => k.id);
  }

  /** New or moved keys: a key with a new id at a known position takes over that position's mapping. */
  private async keysChanged(): Promise<void> {
    const keys = this.o.surface.keys();
    const c = await this.controller();
    const live = new Set(keys.filter((k) => k.kind === 'pane').map((k) => k.id));
    for (const k of keys)
      if (k.kind === 'pane' && k.position)
        c.locateSlot(k.id, { device: this.o.surface.driver, ...k.position }, live);
    for (const id of [...this.views.keys()]) if (!live.has(id)) this.views.delete(id);
    await this.refresh();
  }

  /** Is anything on the deck changing with time: a spinner, a hint about to expire, Jewel's drift? */
  private animating(): boolean {
    if (this.hints.size > 0) return true;
    if (this.o.appearance.current.keyTheme === 'jewel') return true;
    for (const v of this.views.values()) if (v.state === 'working') return true;
    return false;
  }

  private refresh(): Promise<void> {
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.running = (async () => {
      try {
        do {
          this.again = false;
          const views = await (await this.controller()).refresh(this.paneIds());
          for (const [id, v] of views) this.views.set(id, v);
          await this.repaint();
        } while (this.again);
      } catch (e) {
        this.fail('refresh', e);
      } finally {
        this.running = null;
      }
    })();
    return this.running;
  }

  /**
   * A tap. On a pane key: focus the pane, or select the key in the Orca panel while it is in view. The key is drawn
   * focused at once, since a paired-server pane takes over a second to switch.
   */
  async press(id: string): Promise<void> {
    const k = this.o.surface.keys().find((x) => x.id === id);
    if (!k) return;
    const c = await this.controller();
    if (k.kind === 'status') {
      await c.refresh([]);
      return this.repaint();
    }
    if (k.kind === 'attention') {
      if ((await c.pressAttention()) === 'failed') this.hint(id, 'Failed');
      return this.refresh();
    }
    const panel = this.o.panel;
    if (panel?.selecting() && k.key !== null && panel.pick(k.key)) {
      void this.raise().catch(() => {});
      this.log(`press key ${k.key} -> opened in the Orca panel`);
      return;
    }
    const v = this.views.get(id);
    if (v && v.state !== 'unmapped') {
      this.views.set(id, { ...v, focused: true });
      void this.repaint();
    }
    const t0 = Date.now();
    const r = await c.press(id);
    this.log(`press key ${k.key ?? '?'} -> ${r} ${Date.now() - t0}ms`);
    if (r === 'failed') this.hint(id, 'Failed');
    else if (r === 'unmapped') this.hint(id, 'Map in Orca');
    await this.refresh();
  }

  /** A hold on a pane key: the Orca panel opens at this key's details. */
  async hold(id: string): Promise<void> {
    const key = this.keyOfSlot(id);
    const opened = key !== null && this.o.panel ? await this.o.panel.open(key) : false;
    if (opened === true) await this.raise().catch(() => {});
    this.log(
      `hold key ${key ?? '?'} -> ${opened === 'hidden' ? 'sidebar hidden' : opened ? 'panel opened' : 'panel not opened'}`,
    );
    if (!opened) this.hint(id, 'Map in Orca');
  }

  /** Shows `text` on a key for a moment; a surface that does not animate gets one more frame to take it away. */
  private hint(id: string, text: string): void {
    this.hints.set(id, { text, until: Date.now() + HINT_MS });
    void this.repaint();
    if (!this.o.surface.animates)
      setTimeout(() => void this.repaint().catch((x) => this.fail('repaint', x)), HINT_MS + 50);
  }

  /** Draws every key; the surface drops what did not change. Repaints that overlap run once more, never at once. */
  repaint(): Promise<void> {
    if (this.painting) {
      this.paintAgain = true;
      return this.painting;
    }
    this.painting = (async () => {
      try {
        do {
          this.paintAgain = false;
          await this.paint();
        } while (this.paintAgain);
      } finally {
        this.painting = null;
      }
    })();
    return this.painting;
  }

  private async paint(): Promise<void> {
    const s = this.o.surface;
    if (!s.connected()) return;
    const c = this.ctl ?? (await this.controller());
    const keys = s.keys();
    const now = Date.now();
    const look = this.o.appearance.options();
    const lang = this.o.appearance.current.language;
    let working = 0;
    for (const k of keys) if (this.views.get(k.id)?.state === 'working') working++;
    if (s.animates && spinnerAdvances(this.tick, working)) this.spin++;
    const t = s.animates ? driftClock(now, keys.length) : 0;
    const frame = new Map<string, Buffer>();
    let status: InfoModel | undefined;
    let attention: InfoModel | undefined;
    for (const k of keys) {
      const drift = { t, seed: driftSeed(k.id) };
      const hint = this.hints.get(k.id);
      if (hint && hint.until <= now) this.hints.delete(k.id);
      const showHint = hint && hint.until > now;
      let svg: string;
      if (k.kind === 'pane') {
        const v = this.views.get(k.id);
        if (!v) continue;
        const shown = showHint ? { ...v, label: deckText(hint.text, lang) } : v;
        svg = renderKey(
          {
            ...shown,
            line2: deckText(shown.line2, lang),
            keyNumber: k.key === null ? undefined : String(k.key),
          },
          { size: 144, spin: this.spin, drift, ...look },
        );
      } else {
        const model =
          k.kind === 'status'
            ? (status ??= this.o.statusModel(c))
            : (attention ??= this.o.attentionModel(c));
        svg = renderInfoKey(infoIn(model, lang), { size: 144, drift, ...look });
      }
      frame.set(k.id, this.png.render(svg));
    }
    await s.draw(frame);
  }
}

/** An info key's texts in `lang` (the logic writes them in English). */
function infoIn(m: InfoModel, lang: Language): InfoModel {
  if (lang === 'en') return m;
  return {
    ...m,
    caption: deckText(m.caption, lang),
    ...(m.short === undefined ? {} : { short: deckText(m.short, lang) }),
    ...(m.heading === undefined ? {} : { heading: deckText(m.heading, lang) }),
  };
}
