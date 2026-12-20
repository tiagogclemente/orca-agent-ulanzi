import { describe, expect, it } from 'vitest';
import { attentionInfo, statusInfo } from './render.ts';
import { lineTwo, type DeckState } from './status.ts';
import { deckText, parseLanguage } from './language.ts';

/** Every key text the logic writes, so a new English text without a translation fails here. */
const STATES: DeckState[] = [
  'unmapped',
  'offline',
  'unreachable',
  'idle',
  'working',
  'needs_input',
  'awaiting_reply',
  'completed',
  'error',
  'cancelled',
];

describe('deckText', () => {
  it('leaves English as the logic wrote it', () => {
    expect(deckText('needs you', 'en')).toBe('needs you');
  });

  it('translates every pane state line to Portuguese and Spanish', () => {
    const same = { pt: new Set(['offline']), es: new Set(['error']) };
    for (const s of STATES) {
      const en = lineTwo(s, { elapsedMs: 12_000 });
      for (const l of ['pt', 'es'] as const)
        expect(same[l].has(en) || deckText(en, l) !== en, `${l}: ${en}`).toBe(true);
    }
    expect(deckText('working 12s', 'pt')).toBe('trabalhando 12s');
    expect(deckText('done 7m', 'es')).toBe('lista 7m');
    expect(deckText('2 parallel', 'pt')).toBe('2 em paralelo');
    expect(deckText('worker needs you', 'es')).toBe('worker te necesita');
  });

  it('keeps names and the "+N" of panes on no key', () => {
    expect(deckText('claude', 'pt')).toBe('claude');
    expect(deckText('need you +2', 'pt')).toBe('precisam +2');
    expect(deckText('3 finished +1', 'es')).toBe('3 listas +1');
    expect(deckText('live 1.4.316', 'pt')).toBe('ao vivo 1.4.316');
    expect(deckText('Orca 1.2 too old', 'es')).toBe('Orca 1.2 antiguo');
    expect(deckText('codex hooks off', 'pt')).toBe('hooks do codex off');
  });

  it('translates the Status and Attention keys in every state', () => {
    const infos = [
      statusInfo({ mode: 'down', version: null, unsupported: false, hostsDown: 0 }),
      statusInfo({ mode: 'live', version: '1.2', unsupported: true, hostsDown: 0 }),
      statusInfo({
        mode: 'live',
        version: '1',
        unsupported: false,
        badResponse: true,
        hostsDown: 0,
      }),
      statusInfo({ mode: 'live', version: '1', unsupported: false, hostsDown: 2 }),
      statusInfo({ mode: 'degraded', version: '1', unsupported: false, hostsDown: 0 }),
      attentionInfo(2, 'error', 1),
      attentionInfo(1, 'needs_input'),
      attentionInfo(0, null, 0, { tier: 2, finished: 3 }),
      attentionInfo(0, null, 0, { tier: 3 }),
    ];
    for (const i of infos)
      for (const text of [i.caption, i.short, i.heading].filter(
        (t): t is string => !!t && t !== 'ORCA',
      ))
        expect(deckText(text, 'pt'), text).not.toBe(text);
  });
});

describe('parseLanguage', () => {
  it('reads a BCP-47 tag by its base language and refuses others', () => {
    expect(parseLanguage('pt-BR')).toBe('pt');
    expect(parseLanguage('es')).toBe('es');
    expect(parseLanguage('fr')).toBeUndefined();
    expect(parseLanguage(3)).toBeUndefined();
  });
});
