// What the status command and the status bar button say about the link to the deck service.

/** The bridge state in words. */
export const stateLabel = {
  connected: 'Orca plugin connected',
  connecting: 'Connecting to the deck service',
  'b-not-running': 'deck service not running',
  disconnected: 'Disconnected from the deck service',
};

/** One-line status for the command toast, within Orca's 200 character limit; ends with the log file. */
export function statusSummary({ state, deck, seen, tracked, ago, versionNote = null }) {
  const link = !deck
    ? 'no deck service link'
    : `deck service ${deck.connected ? 'connected' : 'not connected'}, ${deck.devices.length} device(s)`;
  const tail = ' Log: ~/.orca-ulanzi/plugin-a.log';
  const update = versionNote ? 'Update Agent Deck for Ulanzi. ' : '';
  const body = `${update}${stateLabel[state] ?? state}. ${link}. Events ${seen.status} (${seen.forwarded} fwd), last ${ago(seen.lastAt)}; ${tracked} pane(s).`;
  return body.slice(0, 200 - tail.length) + tail;
}

/** The status bar button's id in the manifest (`contributes.statusBarItems`). */
export const STATUS_ITEM = 'deck';
const SERVICE_START = 'systemctl --user start orca-agent-ulanzi';
const SHORTCUT = 'Cmd+Option+U, Ctrl+Alt+U';

/** The status bar button's texts per language (the deck's `appearance.language`; English when B names none). */
const TEXT = {
  en: {
    update: 'Update Agent Deck',
    updateTip: 'The Orca plugin and the deck service are from different releases: update both',
    offline: 'Deck offline',
    offlineTip: `Agent Deck: the deck service is not running (${SERVICE_START})`,
    noDeck: 'No Ulanzi deck',
    noDeckTip: 'Agent Deck: the deck service shows no Ulanzi deck with Agent Deck keys',
    urgent: (n) => `${n} need you`,
    urgentTip: (n) =>
      `Agent Deck: ${n === 1 ? '1 pane needs' : `${n} panes need`} you. Click to open the panel`,
    openTip: `Open Agent Deck: the panel to map terminal panes to Ulanzi deck keys (shortcut: ${SHORTCUT} on Windows and Linux)`,
  },
  pt: {
    update: 'Atualize o Agent Deck',
    updateTip: 'O plugin do Orca e o serviço do deck são de versões diferentes: atualize os dois',
    offline: 'Deck offline',
    offlineTip: `Agent Deck: o serviço do deck não está rodando (${SERVICE_START})`,
    noDeck: 'Sem deck Ulanzi',
    noDeckTip:
      'Agent Deck: o serviço do deck não mostra nenhum deck Ulanzi com teclas do Agent Deck',
    urgent: (n) => (n === 1 ? '1 precisa de você' : `${n} precisam de você`),
    urgentTip: (n) =>
      `Agent Deck: ${n === 1 ? '1 terminal precisa' : `${n} terminais precisam`} de você. Clique para abrir o painel`,
    openTip: `Abrir o Agent Deck: o painel que liga terminais às teclas do deck Ulanzi (atalho: ${SHORTCUT} no Windows e Linux)`,
  },
  es: {
    update: 'Actualice Agent Deck',
    updateTip:
      'El plugin de Orca y el servicio del deck son de versiones distintas: actualice ambos',
    offline: 'Deck sin conexión',
    offlineTip: `Agent Deck: el servicio del deck no está en ejecución (${SERVICE_START})`,
    noDeck: 'Sin deck Ulanzi',
    noDeckTip:
      'Agent Deck: el servicio del deck no muestra ningún deck Ulanzi con teclas de Agent Deck',
    urgent: (n) => (n === 1 ? '1 te necesita' : `${n} te necesitan`),
    urgentTip: (n) =>
      `Agent Deck: ${n === 1 ? '1 terminal te necesita' : `${n} terminales te necesitan`}. Haga clic para abrir el panel`,
    openTip: `Abrir Agent Deck: el panel que asigna terminales a las teclas del deck Ulanzi (atajo: ${SHORTCUT} en Windows y Linux)`,
  },
};

/**
 * The status bar button (`contributes.statusBarItems`, id `deck`): it always runs Open panel (the Agent Deck
 * panel), and its text says when that cannot work, else how many panes need you (`urgent`, what the Attention key
 * counts). Null while connecting, so a reconnect does not flicker. `deckConnected`, `urgent` and `language` are from
 * the last `deckState` of this connection; before one, `deckConnected` is what `helloAck` said.
 */
export function statusBarItem(status) {
  const item = itemFor(status);
  if (!item) return null;
  const { bell, ...rest } = item;
  // Every item names its icon, so the bell of a count goes back to the manifest's `link`. Orca 1.4.248 and later take
  // `icon` in `statusBar.update`; should one not, return `rest` and the button keeps its manifest icon.
  return { ...rest, icon: bell ? 'bell' : 'link' };
}

function itemFor({ state, deck, versionNote = null, deckConnected = null, urgent = 0, language }) {
  const t = TEXT[language] ?? TEXT.en;
  if (versionNote) return { text: t.update, tone: 'warning', tooltip: t.updateTip };
  if (state === 'connecting') return null;
  if (state !== 'connected') return { text: t.offline, tone: 'warning', tooltip: t.offlineTip };
  if (!(deckConnected ?? deck?.connected ?? false))
    return { text: t.noDeck, tone: 'warning', tooltip: t.noDeckTip };
  if (urgent > 0)
    return { text: t.urgent(urgent), tone: 'warning', tooltip: t.urgentTip(urgent), bell: true };
  return { text: 'Agent Deck', tone: 'neutral', tooltip: t.openTip };
}
