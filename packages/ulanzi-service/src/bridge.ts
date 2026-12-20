import {
  BridgeServer,
  BridgeStatusFeed,
  PluginInstallProbe,
} from '@orca-agent-deck/adapter-bridge';
import { makeExec } from '@orca-agent-deck/adapter-cli';

/** `asleep` = the Orca plugin connected earlier and Orca idled its worker (normal). `missing` = never connected. */
export type OrcaPluginState = 'connected' | 'asleep' | 'missing' | 'outdated';

/** An outdated Orca plugin retries every 30 s at most; one missed retry still counts. */
const OUTDATED_MS = 90_000;

/**
 * The bridge to the Orca plugin (plugin A): a unix socket in the data dir that A finds through `bridge.json`. It only
 * makes status changes arrive sooner and carries the Orca panel's requests; the deck works without it, from polling.
 */
export class OrcaBridge {
  readonly server: BridgeServer;
  readonly feed: BridgeStatusFeed;
  private started = false;
  private readonly probe = new PluginInstallProbe((args) => makeExec()(args));
  private readonly log: (m: string) => void;

  constructor(
    deck: () => { connected: boolean; devices: { model: string; keys: number }[] },
    log: (m: string) => void,
  ) {
    this.log = log;
    this.server = new BridgeServer({ deck, log });
    this.feed = new BridgeStatusFeed(this.server);
  }

  /** Starts the bridge once. A failure never takes the deck down: it works without A. */
  async start(): Promise<void> {
    if (this.started) return;
    try {
      await this.server.start();
      this.started = true;
    } catch (e) {
      this.log(`bridge not started: ${String(e)}`);
    }
  }

  async stop(): Promise<void> {
    this.started = false;
    await this.server.stop();
  }

  /**
   * Whether the Orca plugin is there. Orca starts its worker on the first event, so "never connected" is not
   * "missing" until Orca says it is not installed.
   */
  state(): OrcaPluginState | null {
    if (!this.started) return null;
    if (this.feed.connected) return 'connected';
    if (this.server.outdatedPeerAt && Date.now() - this.server.outdatedPeerAt < OUTDATED_MS)
      return 'outdated';
    if (this.feed.hasBridge) return 'asleep';
    void this.probe.refresh();
    if (this.probe.installed === null) return null;
    return this.probe.installed ? 'asleep' : 'missing';
  }

  version(): string | null {
    return this.server.connection?.pluginVersion ?? null;
  }
}
