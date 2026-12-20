import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

const root = join(import.meta.dirname, '..');
const read = (file: string) =>
  JSON.parse(readFileSync(join(root, file), 'utf8')) as {
    contributes: {
      commands: { id: string; when?: string }[];
      keybindings: { command: string; key: string; when?: string }[];
      panels: { entry: string }[];
    };
  };

it('every shortcut belongs to a command the plugin contributes, once per chord', () => {
  const { commands, keybindings } = read('orca-plugin/orca-plugin.json').contributes;
  const ids = new Set(commands.map((c) => c.id));
  for (const k of keybindings) {
    expect(ids.has(k.command), k.command).toBe(true);
    // A shortcut may only restate its command's `when`.
    expect(k.when ?? commands.find((c) => c.id === k.command)?.when).toBe(
      commands.find((c) => c.id === k.command)?.when,
    );
  }
  const chords = keybindings.map((k) => k.key.toLowerCase());
  expect(new Set(chords).size).toBe(chords.length);
});

it('the repository-root manifest carries the same contributions, with panel files under orca-plugin/', () => {
  const plugin = read('orca-plugin/orca-plugin.json').contributes;
  expect(read('orca-plugin.json').contributes).toEqual({
    ...plugin,
    panels: plugin.panels.map((p) => ({
      ...p,
      entry: `orca-plugin/${p.entry}`,
    })),
  });
});

/**
 * Orca reads a panel `Image` src from the folder of the manifest it installed, the repository root. A src written
 * against orca-plugin/ instead passes in a development load of that folder and breaks once installed (1.1.0 legend).
 */
it('every image the panel shows exists from the repository-root manifest', () => {
  const panel = readFileSync(join(root, 'orca-plugin/panel.jsx'), 'utf8');
  const srcs = [...panel.matchAll(/<Image\s+src=\{?[`'"]([^`'"$]+)/g)].map((m) => m[1] ?? '');
  expect(srcs.length).toBeGreaterThan(0);
  for (const src of srcs) expect(existsSync(join(root, src)), src).toBe(true);
});

/** The panel's legend shows one picture per state, theme and language (English at the top of legend/). */
it('every legend picture exists in every theme and language', () => {
  const states = ['needs_input', 'awaiting_reply', 'error', 'working', 'completed', 'idle'];
  const more = ['cancelled', 'unreachable', 'focused'];
  for (const lang of ['', 'pt/', 'es/'])
    for (const theme of ['classic', 'graphite', 'jewel'])
      for (const state of [...states, ...more]) {
        const file = `orca-plugin/images/legend/${lang}${theme}-${state}.png`;
        expect(existsSync(join(root, file)), file).toBe(true);
      }
});

/**
 * The release tag is v<version of orca-plugin.json> (scripts/ci/release-tag.sh): every file that states the version
 * says the same, and the CHANGELOG has its section, so a release is raised in one go.
 */
it('every file states the same version, and the CHANGELOG has its section', () => {
  const json = (file: string) =>
    JSON.parse(readFileSync(join(root, file), 'utf8')) as { version?: string; Version?: string };
  const version = json('orca-plugin.json').version ?? '';
  expect(version).toMatch(/^\d+\.\d+\.\d+$/);
  for (const file of [
    'orca-plugin/orca-plugin.json',
    'package.json',
    'packages/ulanzi-service/package.json',
    'packages/ustudio-plugin/package.json',
  ])
    expect(json(file).version, file).toBe(version);
  expect(
    json('packages/ustudio-plugin/com.ulanzi.ulanzistudio.orcaagent.ulanziPlugin/manifest.json')
      .Version,
  ).toBe(version);
  expect(readFileSync(join(root, 'orca-plugin/src/version.mjs'), 'utf8')).toContain(`'${version}'`);
  expect(readFileSync(join(root, 'packages/ustudio-plugin/src/app.mjs'), 'utf8')).toContain(
    `ustudio ${version}`,
  );
  expect(readFileSync(join(root, 'CHANGELOG.md'), 'utf8')).toMatch(
    new RegExp(`^## \\[${version.replaceAll('.', '\\.')}\\]`, 'm'),
  );
});
