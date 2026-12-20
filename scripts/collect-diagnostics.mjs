// Writes orca-ulanzi-diagnostics-<time>.txt for a bug report: versions, setup facts and the last log
// lines of both plugins. Tokens, home paths and e-mail addresses are removed. Plain Node, no
// dependencies, so it also runs as a downloaded single file: `node collect-diagnostics.mjs`.
/* global process, console */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const LINES = 300;

/** Removes secrets and personal data from one block of text. */
export function redact(text, home = homedir()) {
  return (
    text
      .replaceAll(home, '~')
      .replace(/\/Users\/[^/\s"']+/g, '/Users/<user>')
      .replace(/("?(?:auth)?token"?\s*[:=]\s*"?)[^"\s,}]+/gi, '$1<redacted>')
      // Long opaque strings are secrets; UUIDs (pane keys, worktree ids) are not and help debugging.
      .replace(/\b(?![0-9a-f]{8}-[0-9a-f]{4}-)[A-Za-z0-9+/_-]{32,}={0,2}/gi, '<redacted>')
      .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '<email>')
  );
}

const run = (cmd, args) => {
  try {
    return execFileSync(cmd, args, { encoding: 'utf8', timeout: 5000 }).trim();
  } catch {
    return 'n/a';
  }
};
const tail = (file) => {
  try {
    return readFileSync(file, 'utf8').split('\n').slice(-LINES).join('\n');
  } catch {
    return `(not found: ${file})`;
  }
};

function collect() {
  const home = homedir();
  const orcaBin = join(home, '.config/orca/linux-orca-cli-shim/orca');
  let aVersion = 'not installed';
  try {
    const list = JSON.parse(run(orcaBin, ['plugin', 'list', '--json'])).result.plugins;
    const a = list.find((p) => p.pluginKey?.endsWith('.agent-ulanzi'));
    if (a) aVersion = `${a.version} (${a.pluginKey})`;
  } catch {
    // orca CLI missing or Orca not running
  }
  let config = '(defaults)';
  try {
    config = readFileSync(join(home, '.orca-ulanzi', 'config.json'), 'utf8');
  } catch {
    // no config file: defaults
  }

  return [
    `Agent Deck for Ulanzi diagnostics, ${new Date().toISOString()}`,
    '',
    `OS: ${run('uname', ['-sr'])} (${process.arch})`,
    `orca CLI: ${run(orcaBin, ['--version'])}`,
    `Orca plugin: ${aVersion}`,
    `Node: ${process.version}`,
    `service: ${run('systemctl', ['--user', 'is-active', 'orca-agent-ulanzi'])}`,
    `ulanzi-daemon: ${run('systemctl', ['--user', 'is-active', 'ulanzi-daemon'])}`,
    `tmux update-environment: ${run('tmux', ['show-options', '-g', 'update-environment'])
      .split('\n')
      .map((l) => l.split(/\s+/).slice(1).join(' ') || l)
      .join(' ')}`,
    '',
    '== config.json ==',
    config,
    '',
    `== service log (last ${LINES} lines) ==`,
    run('journalctl', [
      '--user',
      '-u',
      'orca-agent-ulanzi',
      '-n',
      String(LINES),
      '--no-pager',
      '-o',
      'short-iso',
    ]),
    '',
    `== Orca plugin log (last ${LINES} lines) ==`,
    tail(join(home, '.orca-ulanzi', 'plugin-a.log')),
    '',
  ].join('\n');
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const out = `orca-ulanzi-diagnostics-${new Date().toISOString().replace(/[:.]/g, '-')}.txt`;
  writeFileSync(out, redact(collect()));
  console.log(`Wrote ${out}. Read it before attaching it to an issue.`);
}
