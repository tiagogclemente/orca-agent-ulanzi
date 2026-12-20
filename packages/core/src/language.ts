/** The languages the deck keys and the Orca panel are written in. English is the one the logic produces. */
export const Language = { English: 'en', Portuguese: 'pt', Spanish: 'es' } as const;
export type Language = (typeof Language)[keyof typeof Language];
export const LANGUAGES = [Language.English, Language.Portuguese, Language.Spanish] as const;
/** English until the user picks another language: the keys read as they always did. */
export const DEFAULT_LANGUAGE: Language = Language.English;

/** Each language's own name, as the Language select lists it. */
export const LANGUAGE_NAMES: Record<Language, string> = {
  en: 'English',
  pt: 'Português',
  es: 'Español',
};

/** The language `raw` names (`pt-BR` reads as `pt`), else undefined. */
export function parseLanguage(raw: unknown): Language | undefined {
  if (typeof raw !== 'string') return undefined;
  const base = raw.toLowerCase().split(/[-_]/)[0];
  return LANGUAGES.find((l) => l === base);
}

type Words = Record<string, readonly [pt: string, es: string]>;

/**
 * The fixed texts the keys show, in English as the logic writes them. Agent names, pane names and versions are not
 * in it, so they pass through unchanged. Kept short: a caption has about 12 characters before it shrinks.
 */
const WORDS: Words = {
  empty: ['vazia', 'vacía'],
  offline: ['offline', 'sin conexión'],
  'host down': ['host fora', 'host caído'],
  idle: ['ociosa', 'inactiva'],
  working: ['trabalhando', 'trabajando'],
  'needs you': ['precisa de você', 'te necesita'],
  'asks you': ['pergunta', 'pregunta'],
  done: ['pronta', 'lista'],
  error: ['erro', 'error'],
  stopped: ['parada', 'detenida'],
  'worker needs you': ['worker pede você', 'worker te necesita'],
  Failed: ['Falhou', 'Falló'],
  'Map in Orca': ['Mapeie no Orca', 'Asigne en Orca'],
  'Orca not running': ['Orca fechado', 'Orca cerrado'],
  'not running': ['fechado', 'cerrado'],
  'unexpected Orca response': ['resposta inesperada', 'respuesta inesperada'],
  'bad response': ['resposta ruim', 'respuesta mala'],
  'hosts down': ['hosts fora', 'hosts caídos'],
  'slow updates': ['lento', 'lento'],
  'orca CLI not found': ['CLI do Orca ausente', 'falta CLI de Orca'],
  'slow link (CLI)': ['link lento (CLI)', 'enlace lento (CLI)'],
  'no panes mapped': ['nenhum painel', 'ningún panel'],
  'Update Agent Deck for Ulanzi': ['Atualize o Agent Deck', 'Actualice Agent Deck'],
  'Install the Orca plugin': ['Instale o plugin', 'Instale el plugin'],
  'tmux env missing': ['falta env do tmux', 'falta env de tmux'],
  'Node too old': ['Node antigo', 'Node antiguo'],
  'no deck': ['sem deck', 'sin deck'],
  'no pane slots': ['sem teclas', 'sin teclas'],
  ATTENTION: ['ATENÇÃO', 'ATENCIÓN'],
  'need you': ['precisam', 'te necesitan'],
  errors: ['erros', 'errores'],
  finished: ['prontas', 'listas'],
  'all calm': ['tudo calmo', 'todo en calma'],
  'press: recent': ['ver recentes', 'ver recientes'],
  Back: ['Voltar', 'Volver'],
};

/** Texts with a number or a name in them: the English pattern and the translation of what surrounds the match. */
const PATTERNS: readonly [RegExp, (m: RegExpMatchArray, l: 'pt' | 'es') => string][] = [
  [/^working (\d+)s$/, (m, l) => `${l === 'pt' ? 'trabalhando' : 'trabajando'} ${m[1]}s`],
  [/^(\d+) parallel$/, (m, l) => `${m[1]} ${l === 'pt' ? 'em paralelo' : 'en paralelo'}`],
  [/^done (\d+)m$/, (m, l) => `${l === 'pt' ? 'pronta' : 'lista'} ${m[1]}m`],
  [/^(\d+) finished$/, (m, l) => `${m[1]} ${l === 'pt' ? 'prontas' : 'listas'}`],
  [/^(\d+) (host down|hosts down)$/, (m, l) => `${m[1]} ${word(m[2] ?? '', l)}`],
  [/^Orca (.+) too old$/, (m, l) => `Orca ${m[1]} ${l === 'pt' ? 'antigo' : 'antiguo'}`],
  [/^(.+) too old$/, (m, l) => `${m[1]} ${l === 'pt' ? 'antigo' : 'antiguo'}`],
  [
    /^live(?: (.+))?$/,
    (m, l) => [l === 'pt' ? 'ao vivo' : 'en vivo', m[1]].filter(Boolean).join(' '),
  ],
  [/^slow updates (.+)$/, (m, l) => `${word('slow updates', l)} ${m[1]}`],
  [/^(.+) hooks off$/, (m, l) => `${l === 'pt' ? 'hooks do' : 'hooks de'} ${m[1]} off`],
];

const word = (text: string, l: 'pt' | 'es'): string => {
  const w = WORDS[text];
  return w ? w[l === 'pt' ? 0 : 1] : text;
};

/**
 * A key text in `lang`. The logic writes every key text in English (tests and replays read it so); the deck service
 * calls this just before it draws. A " +N" tail (panes on no key) is kept as is. Unknown text (a pane or agent name)
 * comes back unchanged.
 */
export function deckText(text: string, lang: Language): string {
  if (lang === Language.English || !text) return text;
  const plus = /^(.*?)( \+\d+)$/.exec(text);
  if (plus) return deckText(plus[1] ?? '', lang) + (plus[2] ?? '');
  if (WORDS[text]) return word(text, lang);
  for (const [re, out] of PATTERNS) {
    const m = re.exec(text);
    if (m) return out(m, lang);
  }
  return text;
}
