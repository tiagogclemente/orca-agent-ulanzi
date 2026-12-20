import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Resvg } from '@resvg/resvg-js';
import {
  KeyTheme,
  LANGUAGES,
  Language,
  attentionInfo,
  deckText,
  renderInfoKey,
  renderKey,
  statusInfo,
  type DeckState,
  type KeyModel,
} from '../../core/src/index.ts';
import { BACK_SVG } from '../src/service.ts';

/** Where the Orca plugin's listing images live (`orca-plugin/orca-plugin.json`). */
const IMAGES = join(import.meta.dirname, '../../../orca-plugin/images');
const FONT = 'Helvetica, Arial, Liberation Sans, DejaVu Sans, sans-serif';
const BG = '#121317';

/** Made-up panes for the pictures: one of each state, local and remote, several agents. */
const PANES: KeyModel[] = [
  { state: 'working', label: 'agent-ulanzi/main', line2: 'working', agent: 'claude' },
  { state: 'needs_input', label: 'api: fix auth token', line2: 'needs you', agent: 'codex' },
  { state: 'completed', label: 'docs site', line2: 'done', agent: 'claude', focused: true },
  {
    state: 'awaiting_reply',
    label: 'infra/terraform',
    line2: 'asks you',
    agent: 'claude',
    host: 'devbox',
  },
  {
    state: 'working',
    label: 'web: checkout flow',
    line2: 'working',
    agent: 'cursor',
    host: 'gpu-01',
  },
  { state: 'idle', label: 'scratch', line2: 'idle' },
  { state: 'error', label: 'billing tests', line2: 'error', agent: 'aider' },
  { state: 'cancelled', label: 'release notes', line2: 'stopped', agent: 'pi' },
  { state: 'working', label: 'pi via ssh build box', line2: 'working', agent: 'pi', host: 'build' },
  { state: 'unmapped', label: '', line2: '' },
];

/** Ids of the rounded clips, one per key drawn. */
let clips = 0;

/**
 * A key SVG as an `<image>` of `px` pixels at (x, y), with the rounded corners of a real key. It is rasterised first so
 * every key keeps its own fonts and clip.
 */
function keyImage(svg: string, x: number, y: number, px: number): string {
  const id = `k${clips++}`;
  const png = new Resvg(svg, {
    fitTo: { mode: 'width', value: px },
    font: { loadSystemFonts: true },
  })
    .render()
    .asPng();
  return (
    `<clipPath id="${id}"><rect x="${x}" y="${y}" width="${px}" height="${px}" rx="${px * 0.12}"/></clipPath>` +
    `<image clip-path="url(#${id})" x="${x}" y="${y}" width="${px}" height="${px}" href="data:image/png;base64,${png.toString('base64')}"/>`
  );
}

/**
 * The D200 as the ulanzi-daemon driver lays it out: 13 keys (Status, Attention, ten panes, Back) and the wide strip in
 * the last two cells, drawn at (x, y) with keys of `key` pixels.
 */
function d200(theme: KeyTheme, x: number, y: number, key: number): string {
  const gap = Math.round(key * 0.17);
  const look = { size: 144 as const, theme };
  const svgs = [
    renderInfoKey(
      statusInfo({ mode: 'live', version: '1.4.316', unsupported: false, hostsDown: 0 }),
      look,
    ),
    renderInfoKey(attentionInfo(2, 'needs_input'), look),
    ...PANES.map((p, i) => renderKey({ ...p, keyNumber: String(i + 3) }, look)),
    BACK_SVG,
  ];
  const cell = (i: number) => ({
    cx: x + (i % 5) * (key + gap),
    cy: y + Math.floor(i / 5) * (key + gap),
  });
  const keys = svgs.map((svg, i) => keyImage(svg, cell(i).cx, cell(i).cy, key)).join('');
  const strip = cell(13);
  const icon = readFileSync(join(IMAGES, 'icon.png')).toString('base64');
  const w = key * 2 + gap;
  const iconPx = Math.round(key * 0.62);
  const stripSvg =
    `<rect x="${strip.cx}" y="${strip.cy}" width="${w}" height="${key}" rx="${key * 0.12}" fill="#0e1016"/>` +
    `<image x="${strip.cx + key * 0.22}" y="${strip.cy + (key - iconPx) / 2}" width="${iconPx}" height="${iconPx}" href="data:image/png;base64,${icon}"/>` +
    `<text x="${strip.cx + key * 0.22 + iconPx + key * 0.16}" y="${strip.cy + key * 0.47}" font-family="${FONT}" font-size="${key * 0.2}" font-weight="700" fill="#f2f3f5">Orca</text>` +
    `<text x="${strip.cx + key * 0.22 + iconPx + key * 0.16}" y="${strip.cy + key * 0.68}" font-family="${FONT}" font-size="${key * 0.14}" font-weight="700" fill="#9aa0aa">agents</text>`;
  const pad = gap * 1.6;
  const body = `<rect x="${x - pad}" y="${y - pad}" width="${5 * key + 4 * gap + 2 * pad}" height="${3 * key + 2 * gap + 2 * pad}" rx="${key * 0.3}" fill="#1b1d22" stroke="#2a2d33" stroke-width="3"/>`;
  return body + keys + stripSvg;
}

/** A full picture: the deck under a "ULANZI D200" heading, `w` by `h` pixels. */
function deckPicture(theme: KeyTheme, w: number, h: number): string {
  const key = 250;
  const deckW = 5 * key + 4 * Math.round(key * 0.17);
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="${BG}"/>` +
    `<text x="${w / 2}" y="110" text-anchor="middle" font-family="${FONT}" font-size="64" font-weight="800" letter-spacing="4" fill="#3a3d44">ULANZI D200</text>` +
    d200(theme, (w - deckW) / 2, 230, key) +
    `</svg>`
  );
}

/** The listing cover, 1920 by 960: the deck on the left and three lines on what the plugin does. */
function cover(): string {
  const lines = [
    'Live state for every agent',
    'Press a key to jump to its pane',
    'Your attention where it matters',
  ];
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="960"><rect width="100%" height="100%" fill="${BG}"/>` +
    d200(KeyTheme.Graphite, 90, 146, 200) +
    `<text x="1345" y="330" font-family="${FONT}" font-size="64" font-weight="800" fill="#f2f3f5">Your agents,</text>` +
    `<text x="1345" y="410" font-family="${FONT}" font-size="64" font-weight="800" fill="#f2f3f5">one glance away</text>` +
    lines
      .map(
        (l, i) =>
          `<circle cx="1355" cy="${502 + i * 62}" r="7" fill="#3ccf7a"/><text x="1385" y="${512 + i * 62}" font-family="${FONT}" font-size="32" fill="#b9bdc5">${l}</text>`,
      )
      .join('') +
    `<text x="1345" y="${700}" font-family="${FONT}" font-size="26" fill="#6b7079">on a Ulanzi D200</text></svg>`
  );
}

/** Writes `svg` as a PNG in the plugin's images folder. */
function write(name: string, svg: string): void {
  const png = new Resvg(svg, { font: { loadSystemFonts: true } }).render().asPng();
  writeFileSync(join(IMAGES, name), png);
  console.log(`wrote orca-plugin/images/${name}`);
}

/** The states the Agent Deck panel's legend explains, with the caption their key shows. */
export const LEGEND: { state: DeckState; caption: string; focused?: boolean }[] = [
  { state: 'needs_input', caption: 'needs you' },
  { state: 'awaiting_reply', caption: 'asks you' },
  { state: 'error', caption: 'error' },
  { state: 'working', caption: 'working' },
  { state: 'completed', caption: 'done' },
  { state: 'idle', caption: 'idle' },
  { state: 'cancelled', caption: 'stopped' },
  { state: 'unreachable', caption: 'host down' },
  { state: 'working', caption: 'working', focused: true },
];

/** File name of a legend picture in orca-plugin/images/legend, as the panel builds it. */
export const legendFile = (theme: KeyTheme, e: (typeof LEGEND)[number]): string =>
  `${theme}-${e.focused ? 'focused' : e.state}.png`;

/**
 * One small key per legend state, theme and language, for the Agent Deck panel: English in orca-plugin/images/legend,
 * the other languages in a folder of their own (`legend/pt`), as the panel builds the path.
 */
function legend(): void {
  for (const lang of LANGUAGES) {
    const dir = join(IMAGES, 'legend', lang === Language.English ? '' : lang);
    mkdirSync(dir, { recursive: true });
    for (const theme of [KeyTheme.Classic, KeyTheme.Graphite, KeyTheme.Jewel])
      for (const e of LEGEND) legendKey(join(dir, legendFile(theme, e)), theme, e, lang);
  }
  console.log('wrote orca-plugin/images/legend');
}

/** One legend picture: the key of `e` in `theme`, its caption in `lang`, 96 px wide. */
function legendKey(
  path: string,
  theme: KeyTheme,
  e: (typeof LEGEND)[number],
  lang: Language,
): void {
  const svg = renderKey(
    { state: e.state, label: '', line2: deckText(e.caption, lang), focused: e.focused ?? false },
    { size: 144, theme },
  );
  const png = new Resvg(svg, {
    fitTo: { mode: 'width', value: 96 },
    font: { loadSystemFonts: true },
  })
    .render()
    .asPng();
  writeFileSync(path, png);
}

/**
 * Draws the Orca plugin's listing images with the service's own key renderer: the cover and the deck in the Graphite
 * and Jewel themes. The panes are made up. Run from packages/ulanzi-service: node scripts/showcase.ts
 */
function main(): void {
  write('cover.png', cover());
  write('deck.png', deckPicture(KeyTheme.Graphite, 1920, 1200));
  write('deck-jewel.png', deckPicture(KeyTheme.Jewel, 1920, 1200));
  legend();
}

main();
