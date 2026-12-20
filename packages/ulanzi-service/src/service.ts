import { randomUUID } from 'node:crypto';
import { Resvg } from '@resvg/resvg-js';
import {
  DEFAULT_LANGUAGE,
  DeckController,
  MappingStore,
  MemoryStorage,
  deckText,
  type Language,
} from '@orca-agent-deck/core';
import { makeExec } from '@orca-agent-deck/adapter-cli';
import {
  RuntimeClient,
  RuntimeUnavailableError,
  createRuntimeAdapter,
  openPluginPanel,
} from '@orca-agent-deck/adapter-runtime';
import { BridgedAdapter, PROTOCOL_VERSION } from '@orca-agent-deck/adapter-bridge';
import { makeRaiser } from '@orca-agent-deck/window-raiser';
import { AppearanceState, GlobalSettings } from './appearance.ts';
import { OrcaBridge } from './bridge.ts';
import type { ServiceConfig } from './config.ts';
import { deckPusher } from './deck-push.ts';
import { DeckService, type PanelPicker } from './deck-service.ts';
import { DaemonSurface } from './drivers/daemon.ts';
import { UStudioSurface } from './drivers/ustudio.ts';
import { FileSlotStorage, defaultMappingsPath } from './mapping-file.ts';
import { readSettings, writeSettings } from './settings-file.ts';
import { attentionModel, statusModel } from './status.ts';
import type { Surface } from './surface.ts';

/** The Orca panel of the Orca plugin (`orca-plugin.json`). */
const PANEL_ID = 'deck';
/** A hidden panel cannot say so: its `panelSelect` lapses unless the Orca plugin renews it (every second, in view). */
const PANEL_SELECT_TTL_MS = 1500;
/** How long a hold waits for the Orca plugin's `holdResult` before it just shows the panel. */
const HOLD_WAIT_MS = 1500;

/** A black key: empty positions of a daemon page and the strip's button. */
export const blankPng = (size: number): Buffer =>
  new Resvg(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><rect width="100%" height="100%" fill="#000"/></svg>`,
  )
    .render()
    .asPng();

/**
 * The Back key of a daemon page, 144 units wide: an arrow and `label`, in the Graphite colours of the other keys.
 * `label` is a fixed word from core's `deckText`, so it needs no escaping.
 */
export const backSvg = (label: string): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144"><rect width="144" height="144" fill="#202124"/><path d="M62 46 L38 70 L62 94 M40 70 H104" fill="none" stroke="#c9ccd1" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/><text x="72" y="126" text-anchor="middle" font-family="Helvetica, Arial, Liberation Sans, DejaVu Sans, sans-serif" font-size="20" font-weight="700" fill="#c9ccd1">${label}</text></svg>`;

/** The Back key in English, as the listing images show it. */
export const BACK_SVG = backSvg('Back');

/** The Back key as a PNG of `size` pixels, its word in `lang`. */
export const backPng = (size: number, lang: Language = DEFAULT_LANGUAGE): Buffer =>
  new Resvg(backSvg(deckText('Back', lang)), {
    fitTo: { mode: 'width', value: size },
    font: { loadSystemFonts: true },
  })
    .render()
    .asPng();

/** The Back key in the language `current` names when the page is written, drawn once per language. */
export function backKey(current: () => Language): () => Buffer {
  const drawn = new Map<Language, Buffer>();
  return () => {
    const lang = current();
    let png = drawn.get(lang);
    if (!png) drawn.set(lang, (png = backPng(196, lang)));
    return png;
  };
}

export interface RunOptions {
  config: ServiceConfig;
  /** The shell command a daemon page runs for a press on position `i`. */
  pressCommand: (index: number) => string;
  log: (m: string) => void;
}

/** A running service: `stop` ends it cleanly (socket files removed). */
export interface RunningService {
  surface: Surface;
  deck: DeckService;
  stop(): Promise<void>;
}

/** Builds the surface the config names; `language` gives the word of a daemon page's Back key (English if absent). */
export function makeSurface(
  o: RunOptions,
  language: () => Language = () => DEFAULT_LANGUAGE,
): Surface {
  return o.config.driver === 'u-studio'
    ? new UStudioSurface(o.config.ustudio, { log: o.log })
    : new DaemonSurface({
        config: o.config.daemon,
        pressCommand: o.pressCommand,
        blank: blankPng(196),
        back: backKey(language),
        log: o.log,
      });
}

/**
 * Starts the service: the surface of the configured driver, the bridge to the Orca plugin, and the deck loop.
 * Every Orca call goes through the runtime socket, with the CLI as the fallback, as in the Stream Deck plugin.
 */
export async function runService(o: RunOptions): Promise<RunningService> {
  const log = o.log;
  const settings = new GlobalSettings();
  const appearance = new AppearanceState(settings);
  settings.attach(readSettings(), (all) => writeSettings(all));
  appearance.load();
  const surface = makeSurface(o, () => appearance.current.language);
  const globals = settings.get() as { hostAliases?: Record<string, string> };

  const runtime = new RuntimeClient();
  const raiser = makeRaiser();
  const raise = async () => {
    const r = await raiser.raise();
    log(`raise ok=${r.ok} ms=${r.ms}${r.error ? ` error=${r.error}` : ''}`);
  };

  const bridge = new OrcaBridge(
    () => ({
      connected: surface.connected(),
      devices: surface.connected() ? [{ model: surface.model, keys: surface.keys().length }] : [],
    }),
    log,
  );

  let shared: Promise<DeckController> | undefined;
  const controller = (): Promise<DeckController> =>
    (shared ??= (async () => {
      const store = new MappingStore(
        new FileSlotStorage(defaultMappingsPath(), new MemoryStorage(), log),
      );
      for (const d of store.dedupedOnLoad)
        log(
          `mappings: pane ${d.paneKey} was on ${d.removed.length + 1} keys, kept the newest (${d.removed.length} cleared)`,
        );
      const orca = createRuntimeAdapter({
        client: runtime,
        fallback: makeExec(),
        onFallback: (r) => log(`runtime socket unusable, using CLI: ${r}`),
        onRecover: () => log('runtime socket back, CLI fallback off'),
      });
      orca.revealLocal = process.platform === 'win32';
      orca.diag = log;
      const deck = new DeckController(new BridgedAdapter(orca, bridge.feed), store, raise);
      deck.diag = log;
      deck.hostAliases = globals.hostAliases ?? {};
      return deck;
    })());

  let panelSelecting = false;
  let panelSelectAt = 0;
  const holdWaits = new Map<string, (action: 'hidden' | 'show') => void>();
  /** Asks the Orca plugin what a hold does: it hides the right sidebar while the panel is in view. */
  const askHold = (key: number): Promise<'hidden' | 'show'> => {
    const requestId = randomUUID();
    return new Promise((resolve) => {
      const done = (action: 'hidden' | 'show') => {
        clearTimeout(timer);
        holdWaits.delete(requestId);
        resolve(action);
      };
      const timer = setTimeout(() => done('show'), HOLD_WAIT_MS);
      holdWaits.set(requestId, done);
      if (!bridge.server.send({ v: PROTOCOL_VERSION, type: 'holdKey', requestId, key }))
        done('show');
    });
  };
  const panel: PanelPicker = {
    selecting: () => panelSelecting && Date.now() - panelSelectAt < PANEL_SELECT_TTL_MS,
    pick: (key) => bridge.server.send({ v: PROTOCOL_VERSION, type: 'keyPicked', key }),
    open: async (key) =>
      (await askHold(key)) === 'hidden'
        ? 'hidden'
        : openPluginPanel(runtime, PANEL_ID)
            .then(() => {
              const sent = bridge.server.send({ v: PROTOCOL_VERSION, type: 'keyPicked', key });
              if (!sent) log('open panel: unavailable (the Orca plugin is not connected)');
              return sent;
            })
            .catch((e: unknown) => {
              log(
                `open panel: ${e instanceof RuntimeUnavailableError ? 'unavailable' : 'refused'}`,
              );
              return false;
            }),
  };

  const deck = new DeckService({
    surface,
    controller,
    appearance,
    statusModel: (c) => statusModel(c, bridge),
    attentionModel,
    panel,
    raise,
    log,
  });

  const logFailure = (what: string) => (e: unknown) =>
    log(`${what} failed: ${e instanceof Error ? e.message : 'error'}`);
  const pushDeck = deckPusher(
    async () => {
      const c = await controller();
      const look = appearance.forPanel();
      return {
        ...deck.deckState(),
        panes: c.panelPanes((slot) => deck.keyOfSlot(slot)),
        attention: { urgent: c.overview().urgent },
        ...(look ? { appearance: look } : {}),
      };
    },
    (state) => bridge.server.send({ v: PROTOCOL_VERSION, type: 'deckState', ...state }),
  );
  const pushTimer = setInterval(() => void pushDeck().catch(logFailure('deck push')), 1000);

  bridge.server.on('hello', () => {
    panelSelecting = false;
    void pushDeck(true).catch(logFailure('deck push'));
  });
  bridge.server.on('disconnect', () => (panelSelecting = false));
  bridge.server.on('message', (m) => {
    if (m.type === 'requestDeck') return void pushDeck(true).catch(logFailure('deck push'));
    if (m.type === 'holdResult') return void holdWaits.get(m.requestId)?.(m.action);
    if (m.type === 'setAppearance')
      return void appearance
        .set({
          ...(m.keyTheme ? { keyTheme: m.keyTheme } : {}),
          ...(m.language ? { language: m.language } : {}),
        })
        .then(() => pushDeck())
        .catch(logFailure('appearance'));
    if (m.type === 'panelSelect') {
      panelSelecting = m.on;
      panelSelectAt = Date.now();
      return;
    }
    if (m.type === 'openPanel') {
      const { requestId } = m;
      void openPluginPanel(runtime, m.panelId)
        .then(() => ({ ok: true as const }))
        .catch((e: unknown) => {
          const reason: 'unavailable' | 'refused' =
            e instanceof RuntimeUnavailableError ? 'unavailable' : 'refused';
          log(`open panel: ${reason}`);
          return { ok: false as const, reason };
        })
        .then((r) =>
          bridge.server.send({ v: PROTOCOL_VERSION, type: 'openPanelResult', requestId, ...r }),
        );
      return;
    }
    if (m.type !== 'assignKey' && m.type !== 'unmapKey') return;
    const { requestId } = m;
    void (async () => {
      const c = await controller();
      const slot = deck.slotOfKey(m.key);
      const r =
        m.type === 'assignKey'
          ? await c.assignPane(
              slot,
              m.replace,
              surface.connected(),
              m.paneKey ?? null,
              m.hostId ?? null,
            )
          : c.unmapSlot(slot);
      bridge.server.send({
        v: PROTOCOL_VERSION,
        type: 'assignResult',
        requestId,
        ...(r.ok
          ? { ok: true as const, key: m.key, action: r.action }
          : { ok: false as const, reason: r.reason }),
      });
      await deck.nudge();
      await pushDeck(true);
    })().catch(logFailure('bridge request'));
  });
  bridge.feed.onChange(() => void deck.nudge().catch(logFailure('key refresh')));
  appearance.onChange(() => {
    void pushDeck(true).catch(logFailure('deck push'));
    void deck.repaint().catch(logFailure('key refresh'));
  });
  surface.onEvent((e) => {
    if (e.type === 'keys' || e.type === 'connection')
      void pushDeck(true).catch(logFailure('deck push'));
  });

  await surface.start();
  deck.start();
  await bridge.start();
  log(
    `service started: driver ${surface.driver}, ${surface.keys().length} keys, node ${process.version}`,
  );

  return {
    surface,
    deck,
    async stop() {
      clearInterval(pushTimer);
      deck.stop();
      await surface.stop();
      await bridge.stop();
    },
  };
}
