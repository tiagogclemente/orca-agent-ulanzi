import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import { deckDataDir } from '@orca-agent-deck/adapter-bridge';

/** Which program drives the Ulanzi deck: the Linux `ulanzi-daemon` or Ulanzi Studio (Windows, macOS or Wine). */
export type DriverName = 'ulanzi-daemon' | 'u-studio';

/** What one position of a `ulanzi-daemon` page shows. `back` runs `daemon.backCommand`; `empty` is a blank key. */
export type DaemonKeyKind = 'pane' | 'status' | 'attention' | 'back' | 'empty';

/** Keys of a D200 page: 0-12 are square keys, row-major on a 5-column grid; 13 is the wide strip. */
export const D200_KEYS = 13;
export const D200_COLS = 5;
export const D200_ROWS = 3;

/** Status, Attention, ten pane keys, and Back to the page the user came from. */
export const DEFAULT_LAYOUT: DaemonKeyKind[] = [
  'status',
  'attention',
  ...Array<DaemonKeyKind>(10).fill('pane'),
  'back',
];

const home = homedir();
/** `~` at the start of a configured path, as the user would write it in a shell. */
const expand = (p: string): string =>
  p === '~' || p.startsWith('~/') ? join(home, p.slice(1)) : p;

const DaemonSchema = z.object({
  /** The page file `ulanzi-daemon` runs (its systemd unit's argument). */
  currentPath: z.string().default('~/.config/ulanzi/_current.yaml').transform(expand),
  /** Where the generated Orca agents page is written; `open-page` copies it over `currentPath`. */
  pagePath: z.string().default('~/.config/ulanzi/orca-agents.yaml').transform(expand),
  /** Folder for the key images the page points at (one file per distinct image, named by its hash). */
  iconDir: z.string().default('~/.cache/orca-agent-ulanzi/keys').transform(expand),
  /** Shell command of the `back` key, e.g. copying the main page over `currentPath`. Null hides the key. */
  backCommand: z.string().nullable().default(null),
  brightness: z.number().int().min(0).max(100).default(100),
  /** Image for the wide strip (key 13); null leaves the strip to the daemon (clock or stats). */
  stripImage: z
    .string()
    .nullable()
    .default(null)
    .transform((p) => (p ? expand(p) : null)),
  /**
   * Least time between two page writes. The D200 firmware replaces the whole page on each upload, so a busy deck is
   * redrawn at this pace at the most.
   */
  minIntervalMs: z.number().int().min(200).default(1000),
  layout: z
    .array(z.enum(['pane', 'status', 'attention', 'back', 'empty']))
    .length(D200_KEYS)
    .default(DEFAULT_LAYOUT),
});

const UStudioSchema = z.object({
  /** Loopback TCP port the Ulanzi Studio plugin connects to (Wine cannot reach a unix socket). */
  port: z.number().int().min(1024).max(65535).default(47913),
});

const ConfigSchema = z.object({
  driver: z.enum(['ulanzi-daemon', 'u-studio']).default('ulanzi-daemon'),
  daemon: DaemonSchema.default({}),
  ustudio: UStudioSchema.default({}),
});

export type ServiceConfig = z.infer<typeof ConfigSchema>;
export type DaemonConfig = ServiceConfig['daemon'];
export type UStudioConfig = ServiceConfig['ustudio'];

export const defaultConfigPath = (): string => join(deckDataDir(), 'config.json');

/** The service config: the file when there is one, defaults for what it leaves out. A bad file throws, with why. */
export function loadConfig(path: string = defaultConfigPath()): ServiceConfig {
  let raw: unknown = {};
  try {
    raw = JSON.parse(readFileSync(path, 'utf8'));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT')
      throw new Error(`config ${path}: ${e instanceof Error ? e.message : String(e)}`);
  }
  const r = ConfigSchema.safeParse(raw);
  if (!r.success)
    throw new Error(
      `config ${path}: ${r.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`).join('; ')}`,
    );
  return r.data;
}

/** Parses an in-memory config (tests, `orca-agent-ulanzi init`). */
export const parseConfig = (raw: unknown): ServiceConfig => ConfigSchema.parse(raw);
