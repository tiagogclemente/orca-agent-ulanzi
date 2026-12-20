import { describe, expect, it } from 'vitest';
import type { OrcaAdapter, PaneInfo, PaneStatusEvent, Snapshot } from './adapter.ts';
import { DeckController, throughWorkers } from './deck.ts';
import { MappingStore } from './mapping.ts';

const pane = (paneKey: string, over: Partial<PaneInfo> = {}): PaneInfo => ({
  paneKey,
  tabId: paneKey.split(':')[0] ?? '',
  leafId: paneKey.split(':')[1] ?? '',
  hostId: 'local',
  handle: `h-${paneKey}`,
  worktreeId: 'w',
  title: `t-${paneKey}`,
  connected: true,
  agentType: 'claude',
  ...over,
});

const status = (paneKey: string, state: PaneStatusEvent['state']): PaneStatusEvent => ({
  paneKey,
  state,
  stateStartedAt: 1,
});

/**
 * A coordinator `p:1` whose agent finished, and its workers (Orca's `parentPaneKey`) in the given states; the
 * coordinator is on key s1. Workers of other vendors count the same: the link is Orca's, not the agent's.
 */
async function deckWith(
  workers: PaneStatusEvent['state'][],
  own: PaneStatusEvent['state'] = 'done',
) {
  const kids = workers.map((_, i) => pane(`w:${i}`, { agentType: i % 2 ? 'codex' : 'claude' }));
  const snap: Snapshot = {
    panes: [pane('p:1'), ...kids],
    statuses: [status('p:1', own), ...workers.map((s, i) => status(`w:${i}`, s))],
    links: kids.map((k, i) => ({
      paneKey: k.paneKey,
      parentPaneKey: 'p:1',
      taskTitle: `task ${i}`,
    })),
    omittedHostIds: [],
  };
  const adapter: OrcaAdapter = {
    health: async () => ({ orcaRunning: true, version: '1.4.0' }),
    snapshot: async () => snap,
    focus: async () => ({ ok: true }),
  };
  const d = new DeckController(adapter, new MappingStore());
  await d.refresh(['s1']);
  d.configure('s1', { paneKey: 'p:1' });
  const views = await d.refresh(['s1'], { force: true });
  return { d, view: views.get('s1') };
}

describe('workers started through Orca (parallel sessions)', () => {
  it('a finished coordinator whose workers run reads as working, with how many', async () => {
    const { view } = await deckWith(['working', 'working', 'done']);
    expect(view).toMatchObject({
      state: 'working',
      line2: '2 parallel',
      parallel: { working: 2, waiting: 0, total: 3 },
    });
  });

  it('a worker that needs the user makes the coordinator ask for the user', async () => {
    const { view } = await deckWith(['working', 'blocked']);
    expect(view).toMatchObject({ state: 'needs_input', line2: 'worker needs you' });
  });

  it('once every worker finished, the coordinator reads as done again', async () => {
    const { view } = await deckWith(['done', 'done']);
    expect(view).toMatchObject({ state: 'completed', parallel: { working: 0, total: 2 } });
  });

  it('a coordinator that works itself keeps its own state', async () => {
    const { view } = await deckWith(['blocked'], 'working');
    expect(view?.state).toBe('working');
    expect(view?.line2).toMatch(/^working \d+s$/);
  });

  it('a pane with no workers is as before', async () => {
    const { view } = await deckWith([]);
    expect(view?.state).toBe('completed');
    expect(view?.parallel).toBeUndefined();
  });

  it('the Attention key does not count the coordinator as finished while its workers run', async () => {
    const { d } = await deckWith(['working']);
    expect(d.overview()).toMatchObject({ finished: 0 });
  });

  it("the panel's pane list says the coordinator's workers and each worker's task", async () => {
    const { d } = await deckWith(['working', 'done']);
    const rows = d.listPanes();
    expect(rows.find((r) => r.paneKey === 'p:1')?.parallel).toEqual({
      working: 1,
      waiting: 0,
      total: 2,
    });
    expect(rows.find((r) => r.paneKey === 'w:1')?.task).toBe('task 1');
  });
});

describe('throughWorkers', () => {
  it('leaves busy, failed and stopped panes to their own state', () => {
    for (const own of ['working', 'needs_input', 'error', 'cancelled', 'offline'] as const)
      expect(throughWorkers(own, { working: 1, waiting: 1, total: 2 })).toBeUndefined();
  });
});
