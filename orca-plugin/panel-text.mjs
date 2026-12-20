/**
 * Every text of the Agent Deck panel, in English, Portuguese and Spanish. The panel speaks the language the deck
 * service stores (`deck.appearance.language`, set by the Language select); before the deck service says, it speaks
 * Orca's own language when it is one of these, else English.
 */

/** The languages of the Language select, each in its own name. */
export const LANGUAGE_OPTIONS = [
  { value: 'en', label: 'English' },
  { value: 'pt', label: 'Português' },
  { value: 'es', label: 'Español' },
];

/** The language `tag` names (a BCP-47 tag such as `pt-BR` reads as `pt`), or null for one the panel does not speak. */
export function languageOf(tag) {
  if (typeof tag !== 'string') return null;
  const base = tag.toLowerCase().split(/[-_]/)[0];
  return LANGUAGE_OPTIONS.some((o) => o.value === base) ? base : null;
}

const en = {
  /** The language's code, which also names its folder of legend pictures. */
  code: 'en',
  reasons: {
    noFocusedPane:
      'No pane is focused in Orca (it reports none on a paired server): click a terminal, or pick a pane below.',
    noSuchPane: 'That pane is gone. Pick another one.',
    deckOffline: 'The Ulanzi deck is not connected.',
    noSuchKey: 'That key is not on the deck any more.',
    occupied: 'That key already shows a pane.',
    timeout: 'The deck service did not answer.',
    offline: 'The deck service is not running.',
    update: 'Update the deck service: it is older than this one.',
  },
  failed: (why) => `The Orca plugin did not answer (${why || 'no reason given'}). Try Refresh.`,
  notDone: (reason) => `Not done (${reason}).`,
  done: {
    mapped: 'assigned',
    moved: 'moved here (the pane was on another key)',
    unmapped: 'emptied',
  },
  keyDone: (key, what) => `Key ${key} ${what}.`,
  ulanziDeck: 'Ulanzi deck',
  asking: 'Asking the deck service...',
  refresh: 'Refresh',
  theme: 'Theme',
  language: 'Language',
  legendTitle: 'Key colours',
  legend: {
    needs_input: ['Needs you', 'Waiting for your input, such as a permission.'],
    awaiting_reply: ['Asks you', 'Asked you a question and waits for the answer.'],
    error: ['Error', 'Stopped on an error.'],
    working: ['Working', 'Busy. Nothing for you to do.'],
    completed: ['Done', 'Finished its task.'],
    idle: ['Idle', 'Pane open, nothing running.'],
    cancelled: ['Stopped', 'The agent was stopped.'],
    unreachable: ['Host down', 'Its remote machine cannot be reached.'],
    focused: ['White frame', 'The pane selected in Orca now.'],
  },
  otherKinds: {
    status: 'the Agent Deck status key',
    attention: 'the Agent Deck attention key',
    other: 'not an Agent Deck key',
  },
  keyTip: (key, what) => `Key ${key}: ${what}`,
  empty: 'empty',
  Empty: 'Empty',
  remote: (host) => `Remote: ${host}`,
  unknownHost: 'unknown host',
  thisMachine: 'This machine',
  focused: 'Focused',
  lastOpened: 'Last opened from the deck',
  parallel: (working, total) => `${working} of ${total} in parallel`,
  workersWaiting: (n) => (n === 1 ? '1 worker needs you' : `${n} workers need you`),
  task: (title) => `Task: ${title}`,
  onKey: (n) => `on key ${n}`,
  needsNewer: 'The pane list needs a newer deck service: update it to choose any pane.',
  noPanes: 'Orca lists no terminal panes.',
  search: 'Search panes',
  noMatch: (q) => `No pane matches "${q}".`,
  scrollHint: (n) => `${n} panes: scroll the list for more`,
  choose: (name) => `Choose ${name}`,
  key: (n) => `Key ${n}`,
  back: 'Back',
  unmap: 'Unmap',
  useFocused: 'Use the focused pane',
};

const pt = {
  /** The language's code, which also names its folder of legend pictures. */
  code: 'pt',
  reasons: {
    noFocusedPane:
      'Nenhum terminal está em foco no Orca (num servidor pareado ele não informa): clique num terminal ou escolha um abaixo.',
    noSuchPane: 'Esse terminal não existe mais. Escolha outro.',
    deckOffline: 'O deck Ulanzi não está conectado.',
    noSuchKey: 'Essa tecla não está mais no deck.',
    occupied: 'Essa tecla já mostra um terminal.',
    timeout: 'O serviço do deck não respondeu.',
    offline: 'O serviço do deck não está rodando.',
    update: 'Atualize o serviço do deck: ele é mais antigo que este plugin.',
  },
  failed: (why) =>
    `O plugin do Orca não respondeu (${why || 'sem motivo informado'}). Tente Atualizar.`,
  notDone: (reason) => `Não foi feito (${reason}).`,
  done: {
    mapped: 'atribuída',
    moved: 'movida para cá (o terminal estava em outra tecla)',
    unmapped: 'esvaziada',
  },
  keyDone: (key, what) => `Tecla ${key} ${what}.`,
  ulanziDeck: 'Deck Ulanzi',
  asking: 'Consultando o serviço do deck...',
  refresh: 'Atualizar',
  theme: 'Tema',
  language: 'Idioma',
  legendTitle: 'Cores das teclas',
  legend: {
    needs_input: ['Precisa de você', 'Aguarda sua ação, como uma permissão.'],
    awaiting_reply: ['Pergunta', 'Fez uma pergunta e aguarda a resposta.'],
    error: ['Erro', 'Parou por um erro.'],
    working: ['Trabalhando', 'Ocupado. Nada para você fazer.'],
    completed: ['Pronto', 'Terminou a tarefa.'],
    idle: ['Ocioso', 'Terminal aberto, nada rodando.'],
    cancelled: ['Parado', 'O agente foi interrompido.'],
    unreachable: ['Host fora', 'A máquina remota não responde.'],
    focused: ['Moldura branca', 'O terminal selecionado agora no Orca.'],
  },
  otherKinds: {
    status: 'a tecla de status do Agent Deck',
    attention: 'a tecla de atenção do Agent Deck',
    other: 'não é uma tecla do Agent Deck',
  },
  keyTip: (key, what) => `Tecla ${key}: ${what}`,
  empty: 'vazia',
  Empty: 'Vazia',
  remote: (host) => `Remota: ${host}`,
  unknownHost: 'host desconhecido',
  thisMachine: 'Esta máquina',
  focused: 'Em foco',
  lastOpened: 'Último aberto pelo deck',
  parallel: (working, total) => `${working} de ${total} em paralelo`,
  workersWaiting: (n) => (n === 1 ? '1 worker precisa de você' : `${n} workers precisam de você`),
  task: (title) => `Tarefa: ${title}`,
  onKey: (n) => `na tecla ${n}`,
  needsNewer:
    'A lista de terminais precisa de um serviço do deck mais novo: atualize-o para escolher qualquer terminal.',
  noPanes: 'O Orca não lista nenhum terminal.',
  search: 'Buscar terminais',
  noMatch: (q) => `Nenhum terminal corresponde a "${q}".`,
  scrollHint: (n) => `${n} terminais: role a lista para ver mais`,
  choose: (name) => `Escolher ${name}`,
  key: (n) => `Tecla ${n}`,
  back: 'Voltar',
  unmap: 'Esvaziar',
  useFocused: 'Usar o terminal em foco',
};

const es = {
  /** The language's code, which also names its folder of legend pictures. */
  code: 'es',
  reasons: {
    noFocusedPane:
      'Ningún terminal tiene el foco en Orca (en un servidor emparejado no lo informa): haga clic en un terminal o elija uno abajo.',
    noSuchPane: 'Ese terminal ya no existe. Elija otro.',
    deckOffline: 'El deck Ulanzi no está conectado.',
    noSuchKey: 'Esa tecla ya no está en el deck.',
    occupied: 'Esa tecla ya muestra un terminal.',
    timeout: 'El servicio del deck no respondió.',
    offline: 'El servicio del deck no está en ejecución.',
    update: 'Actualice el servicio del deck: es más antiguo que este plugin.',
  },
  failed: (why) =>
    `El plugin de Orca no respondió (${why || 'sin motivo indicado'}). Pruebe Actualizar.`,
  notDone: (reason) => `No se hizo (${reason}).`,
  done: {
    mapped: 'asignada',
    moved: 'movida aquí (el terminal estaba en otra tecla)',
    unmapped: 'vaciada',
  },
  keyDone: (key, what) => `Tecla ${key} ${what}.`,
  ulanziDeck: 'Deck Ulanzi',
  asking: 'Consultando el servicio del deck...',
  refresh: 'Actualizar',
  theme: 'Tema',
  language: 'Idioma',
  legendTitle: 'Colores de las teclas',
  legend: {
    needs_input: ['Te necesita', 'Espera tu acción, como un permiso.'],
    awaiting_reply: ['Pregunta', 'Hizo una pregunta y espera la respuesta.'],
    error: ['Error', 'Se detuvo por un error.'],
    working: ['Trabajando', 'Ocupado. Nada que hacer por tu parte.'],
    completed: ['Listo', 'Terminó su tarea.'],
    idle: ['Inactivo', 'Terminal abierto, nada en ejecución.'],
    cancelled: ['Detenido', 'El agente fue detenido.'],
    unreachable: ['Host caído', 'No se alcanza su máquina remota.'],
    focused: ['Marco blanco', 'El terminal seleccionado ahora en Orca.'],
  },
  otherKinds: {
    status: 'la tecla de estado de Agent Deck',
    attention: 'la tecla de atención de Agent Deck',
    other: 'no es una tecla de Agent Deck',
  },
  keyTip: (key, what) => `Tecla ${key}: ${what}`,
  empty: 'vacía',
  Empty: 'Vacía',
  remote: (host) => `Remoto: ${host}`,
  unknownHost: 'host desconocido',
  thisMachine: 'Esta máquina',
  focused: 'Con foco',
  lastOpened: 'Último abierto desde el deck',
  parallel: (working, total) => `${working} de ${total} en paralelo`,
  workersWaiting: (n) => (n === 1 ? '1 worker te necesita' : `${n} workers te necesitan`),
  task: (title) => `Tarea: ${title}`,
  onKey: (n) => `en la tecla ${n}`,
  needsNewer:
    'La lista de terminales necesita un servicio del deck más nuevo: actualícelo para elegir cualquier terminal.',
  noPanes: 'Orca no lista ningún terminal.',
  search: 'Buscar terminales',
  noMatch: (q) => `Ningún terminal coincide con "${q}".`,
  scrollHint: (n) => `${n} terminales: desplace la lista para ver más`,
  choose: (name) => `Elegir ${name}`,
  key: (n) => `Tecla ${n}`,
  back: 'Volver',
  unmap: 'Vaciar',
  useFocused: 'Usar el terminal con foco',
};

/** Every language's texts, by `LANGUAGE_OPTIONS` value. */
export const TEXT = { en, pt, es };

/** The texts of `lang`, English for a language the panel does not speak. */
export const textFor = (lang) => TEXT[lang] ?? en;
