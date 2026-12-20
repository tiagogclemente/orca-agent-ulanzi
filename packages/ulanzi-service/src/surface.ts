import type { DriverName } from './config.ts';

/** What a key of ours shows: one Orca pane, the setup checks, or the panes that need you. */
export type KeyKind = 'pane' | 'status' | 'attention';

/** One key of ours on the deck. */
export interface SurfaceKey {
  /** Stable id: the mapping store keys pane assignments by it. */
  id: string;
  kind: KeyKind;
  /** 1-based, row-major position on the deck (`keyNumber`), or null when the driver cannot tell. */
  key: number | null;
  /** Grid position, when known: lets a key with a new id inherit the mapping (`DeckController.locateSlot`). */
  position?: { column: number; row: number };
}

/** A key event, by the id of the key. A hold is reported once, while the key is still down. */
export type SurfaceEvent =
  | { type: 'press'; id: string }
  | { type: 'hold'; id: string }
  | { type: 'keys' }
  | { type: 'connection'; connected: boolean };

/**
 * A deck the service draws on, behind one of the two drivers. The service renders every key to PNG and hands the
 * whole frame over; the driver sends what changed, at the pace its deck allows.
 */
export interface Surface {
  readonly driver: DriverName;
  /** Device name for the Orca panel, e.g. "Ulanzi D200". */
  readonly model: string;
  readonly cols: number;
  readonly rows: number;
  /** Pixel size of a square key image. */
  readonly keySize: number;
  /**
   * False when each redraw is costly (the daemon re-uploads the whole page): the service then draws no spinner and
   * no Jewel drift, and redraws only on a change of state.
   */
  readonly animates: boolean;
  keys(): SurfaceKey[];
  connected(): boolean;
  /** Shows the frame: a PNG per key id. Keys left out keep their image. */
  draw(frame: ReadonlyMap<string, Buffer>): Promise<void>;
  onEvent(listener: (e: SurfaceEvent) => void): void;
  start(): Promise<void>;
  stop(): Promise<void>;
}
