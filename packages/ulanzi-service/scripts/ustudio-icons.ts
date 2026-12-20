import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Resvg } from '@resvg/resvg-js';
import { KeyTheme, attentionInfo, renderInfoKey, renderKey } from '../../core/src/index.ts';

/**
 * Writes the Ulanzi Studio plugin's icons (the action list and the keys before the service draws them), drawn by the
 * key renderer in the Graphite theme. Run: node scripts/ustudio-icons.ts, from packages/ulanzi-service.
 */
function main(): void {
  const out = join(
    import.meta.dirname,
    '../../ustudio-plugin/com.ulanzi.ulanzistudio.orcaagent.ulanziPlugin/resources',
  );
  const look = { size: 144 as const, theme: KeyTheme.Graphite };
  const svgs: Record<string, string> = {
    pane: renderKey({ state: 'unmapped', stale: false, label: '', line2: '' }, look),
    status: renderInfoKey(
      { heading: 'STATUS', value: '…', caption: 'orca-agent-ulanzi', tone: 'neutral' } as never,
      look,
    ),
    attention: renderInfoKey(attentionInfo(0, 'idle' as never, 0, {} as never), look),
    icon: renderKey(
      { state: 'working', stale: false, label: 'Orca agents', line2: 'working', agent: 'claude' },
      look,
    ),
  };
  for (const [name, svg] of Object.entries(svgs))
    writeFileSync(
      join(out, `${name}.png`),
      new Resvg(svg, { fitTo: { mode: 'width', value: 196 }, font: { loadSystemFonts: true } })
        .render()
        .asPng(),
    );
}

main();
