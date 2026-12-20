import { chmodSync, lstatSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { deckDataDir } from '@orca-agent-deck/adapter-bridge';

export const defaultSettingsPath = (): string => join(deckDataDir(), 'settings.json');

/**
 * The service's own settings (key theme, high contrast, host aliases), kept in a private file: on the Stream Deck
 * they lived in the host app's global settings. A missing, damaged or foreign file reads as empty.
 */
export function readSettings(path: string = defaultSettingsPath()): Record<string, unknown> {
  try {
    const st = lstatSync(path);
    if (!st.isFile()) return {};
    if (process.platform !== 'win32' && (st.uid !== process.getuid?.() || (st.mode & 0o077) !== 0))
      return {};
    const raw = JSON.parse(readFileSync(path, 'utf8')) as unknown;
    return raw !== null && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

/** Stores the whole settings object (0600, through a rename). */
export function writeSettings(
  all: Record<string, unknown>,
  path: string = defaultSettingsPath(),
): void {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const tmp = `${path}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(all, null, 2), { mode: 0o600 });
  chmodSync(tmp, 0o600);
  renameSync(tmp, path);
}
