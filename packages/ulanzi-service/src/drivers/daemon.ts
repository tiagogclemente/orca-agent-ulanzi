import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { D200_COLS, D200_KEYS, D200_ROWS, type DaemonConfig } from '../config.ts';
import type { Surface, SurfaceEvent, SurfaceKey } from '../surface.ts';
import { ControlServer, type ControlMessage } from './control.ts';
import { imageName, isOurPage, pageText, positionOf, type PageKey } from './daemon-page.ts';

/** Key image files older than this and on neither of the last two pages are removed. */
const PRUNE_AFTER_MS = 60_000;

export interface DaemonSurfaceOptions {
  config: DaemonConfig;
  /** The shell command a press on page position `i` runs. */
  pressCommand: (index: number) => string;
  /** A black key image (PNG), for empty positions and the strip button. */
  blank: Buffer;
  /** The Back key's image, or a function that draws it when the page is written (it follows the language). */
  back: Buffer | (() => Buffer);
  /** Where the control socket listens; the default is in the data dir. */
  controlPath?: string;
  log?: (m: string) => void;
}

/** Writes `text` to `path` through a temporary file and a rename, so a reader never sees half a page. */
async function writeAtomic(path: string, text: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  const tmp = `${path}.${process.pid}.tmp`;
  await writeFile(tmp, text);
  await rename(tmp, path);
}

/**
 * The D200 driven by `ulanzi-daemon`: each frame becomes a page file of PNG keys whose presses run
 * `orca-agent-ulanzi press <n>`. The page is written to `pagePath`, and to `currentPath` too while the daemon shows
 * it (that file starts with our marker), where the daemon reloads it on change (it needs the reload-on-change patch;
 * without it the page updates only when the daemon restarts). Writes are spaced by `minIntervalMs`, since the
 * firmware re-uploads the whole page each time.
 */
export class DaemonSurface implements Surface {
  readonly driver = 'ulanzi-daemon' as const;
  readonly model = 'Ulanzi D200';
  readonly cols = D200_COLS;
  readonly rows = D200_ROWS;
  readonly keySize = 196;
  readonly animates = false;
  private readonly o: DaemonSurfaceOptions;
  private readonly listeners = new Set<(e: SurfaceEvent) => void>();
  private readonly images = new Map<string, Buffer>();
  private readonly control: ControlServer;
  private readonly keyList: SurfaceKey[];
  private lastText = '';
  private lastWrite = 0;
  private timer: NodeJS.Timeout | null = null;
  private writing: Promise<void> = Promise.resolve();
  private previousFiles = new Set<string>();
  private currentFiles = new Set<string>();

  constructor(o: DaemonSurfaceOptions) {
    this.o = o;
    this.control = new ControlServer((m) => this.onControl(m), o.controlPath);
    this.keyList = o.config.layout.flatMap((kind, i): SurfaceKey[] =>
      kind === 'pane' || kind === 'status' || kind === 'attention'
        ? [{ id: `d200:${i}`, kind, key: i + 1, position: positionOf(i) }]
        : [],
    );
  }

  keys(): SurfaceKey[] {
    return this.keyList;
  }

  /** The daemon gives no sign of the device: the page is drawn whether it is on screen or not. */
  connected(): boolean {
    return true;
  }

  onEvent(listener: (e: SurfaceEvent) => void): void {
    this.listeners.add(listener);
  }

  async start(): Promise<void> {
    await this.control.start();
    this.emit({ type: 'keys' });
  }

  async stop(): Promise<void> {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    await this.writing;
    await this.control.stop();
  }

  draw(frame: ReadonlyMap<string, Buffer>): Promise<void> {
    for (const [id, png] of frame) this.images.set(id, png);
    this.schedule();
    return Promise.resolve();
  }

  /** Writes the page now (the CLI's `open-page`, tests), after any write already running. */
  flush(): Promise<void> {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    return this.queueWrite();
  }

  private emit(e: SurfaceEvent): void {
    for (const l of this.listeners) l(e);
  }

  private onControl(m: ControlMessage): void {
    const k = this.keyList.find((x) => x.key === m.index + 1);
    if (k) this.emit({ type: m.type, id: k.id });
  }

  private schedule(): void {
    if (this.timer) return;
    const wait = Math.max(0, this.lastWrite + this.o.config.minIntervalMs - Date.now());
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.queueWrite();
    }, wait);
  }

  private queueWrite(): Promise<void> {
    this.writing = this.writing
      .then(() => this.write())
      .catch((e: unknown) => this.o.log?.(`page write failed: ${String(e)}`));
    return this.writing;
  }

  private async write(): Promise<void> {
    const cfg = this.o.config;
    await mkdir(cfg.iconDir, { recursive: true, mode: 0o700 });
    const files = new Set<string>();
    /** Stores a PNG under its content name, once. */
    const store = async (png: Buffer): Promise<string> => {
      const path = join(cfg.iconDir, imageName(png));
      files.add(path);
      try {
        await stat(path);
      } catch {
        await writeFile(path, png);
      }
      return path;
    };
    const blank = await store(this.o.blank);
    const keys: PageKey[] = [];
    for (let i = 0; i < D200_KEYS; i++) {
      const kind = cfg.layout[i] ?? 'empty';
      const png =
        kind === 'back' && cfg.backCommand
          ? typeof this.o.back === 'function'
            ? this.o.back()
            : this.o.back
          : this.images.get(`d200:${i}`);
      keys.push({ kind, image: png ? await store(png) : blank });
    }
    const text = pageText(keys, cfg, this.o.pressCommand, blank);
    this.lastWrite = Date.now();
    if (text === this.lastText) return;
    await writeAtomic(cfg.pagePath, text);
    if (await this.showing()) await writeAtomic(cfg.currentPath, text);
    this.lastText = text;
    this.previousFiles = this.currentFiles;
    this.currentFiles = files;
    await this.prune();
  }

  /** Whether the daemon's current page is ours (its file starts with our marker). */
  private async showing(): Promise<boolean> {
    try {
      return isOurPage(await readFile(this.o.config.currentPath, 'utf8'));
    } catch {
      return false;
    }
  }

  private async prune(): Promise<void> {
    const dir = this.o.config.iconDir;
    const keep = new Set([...this.currentFiles, ...this.previousFiles]);
    const now = Date.now();
    for (const name of await readdir(dir).catch(() => [] as string[])) {
      const path = join(dir, name);
      if (!/^k-[0-9a-f]{16}\.png$/.test(name) || keep.has(path)) continue;
      const st = await stat(path).catch(() => null);
      if (st && now - st.mtimeMs > PRUNE_AFTER_MS) await rm(path, { force: true });
    }
  }
}
