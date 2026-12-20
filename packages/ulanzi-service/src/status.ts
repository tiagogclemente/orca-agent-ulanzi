import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import {
  attentionInfo,
  doctorInfo,
  runChecks,
  statusInfo,
  tmuxMissingVars,
  type DeckController,
  type DoctorFacts,
  type InfoModel,
} from '@orca-agent-deck/core';
import { resolveOrcaBinCached, type ResolvedBin } from '@orca-agent-deck/adapter-cli';
import type { OrcaPluginState } from './bridge.ts';

let bin: ResolvedBin | undefined;
void resolveOrcaBinCached().then((b) => (bin = b));

/** A systemd user service starts with a minimal PATH, so tmux is looked for where it is usually installed. */
const TMUX = ['/opt/homebrew/bin/tmux', '/usr/local/bin/tmux', '/usr/bin/tmux'].find((p) =>
  existsSync(p),
);
const TMUX_TTL_MS = 60_000;
let tmux: { missing: string[] | null; at: number } = { missing: null, at: 0 };

/** Re-reads tmux's update-environment; no tmux or no server running = not checked (null). */
export function readTmux(): Promise<void> {
  if (!TMUX) return Promise.resolve();
  return new Promise((done) =>
    execFile(TMUX, ['show-options', '-g', 'update-environment'], { timeout: 2000 }, (err, out) => {
      tmux = { missing: err ? null : tmuxMissingVars(out), at: Date.now() };
      done();
    }),
  );
}

export interface PluginLink {
  state(): OrcaPluginState | null;
  version(): string | null;
}

/**
 * Setup doctor facts. The deck host and device checks are left out (`host`, `devices`): they speak of the Stream
 * Deck apps, and the service reports its own driver in `orca-agent-ulanzi status`.
 */
export function doctorFacts(c: DeckController, plugin: PluginLink): DoctorFacts {
  if (Date.now() - tmux.at > TMUX_TTL_MS) {
    tmux.at = Date.now();
    void readTmux();
  }
  const o = c.overview();
  return {
    orcaRunning: o.mode !== 'down',
    orcaVersion: o.version,
    orcaUnsupported: o.unsupported,
    orcaResponseBad: o.badResponse,
    binSource: bin?.source ?? null,
    binReason: bin?.reason,
    liveLink: o.mode === 'down' ? null : o.fast ? 'socket' : 'cli',
    hostsDown: o.mode === 'down' ? null : o.hostsDownNames,
    mappedSlots: c.mappedSlotCount(),
    orcaPlugin: plugin.state(),
    orcaPluginVersion: plugin.version(),
    tmuxMissing: tmux.missing,
    nodeVersion: process.version,
  };
}

/** The Status key: the worst setup check, else Orca's health. */
export function statusModel(c: DeckController, plugin: PluginLink): InfoModel {
  const o = c.overview();
  return doctorInfo(runChecks(doctorFacts(c, plugin)), {
    mode: o.mode === 'live' ? 'live' : 'degraded',
    version: o.version,
    hostsDown: o.hostsDown,
    orcaPlugin: plugin.state(),
  });
}

/**
 * The Attention key: panes that need you, else finished panes not read yet, else calm. A failed setup check (Orca off
 * or too old) takes it over, since a page may have no Status key.
 */
export function attentionModel(c: DeckController): InfoModel {
  const o = c.overview();
  if (o.mode === 'down' || o.unsupported || o.badResponse)
    return { ...statusInfo(o), heading: 'ATTENTION' };
  return attentionInfo(o.urgent, o.topState, o.offDeck, {
    tier: o.attentionTier,
    finished: o.finished,
    finishedOffDeck: o.finishedOffDeck,
  });
}
