import { copyFile, readFile, stat, writeFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defaultConfigPath, loadConfig, parseConfig, type DriverName } from './config.ts';
import { defaultControlPath, sendControl } from './drivers/control.ts';
import { isOurPage } from './drivers/daemon-page.ts';
import { defaultUStudioDiscoveryPath } from './drivers/ustudio.ts';
import { runService } from './service.ts';

const USAGE = `orca-agent-ulanzi: Orca agents on an Ulanzi deck

  orca-agent-ulanzi run                 start the service (systemd runs this)
  orca-agent-ulanzi init [--driver ulanzi-daemon|u-studio]
                                        write ~/.orca-ulanzi/config.json with the defaults
  orca-agent-ulanzi open-page           show the Orca agents page on ulanzi-daemon
  orca-agent-ulanzi press <n>           a press on page position n (0-12); the page runs it
  orca-agent-ulanzi status              config, driver and whether the service runs
`;

/** Quotes a word for `sh -c`. */
const sh = (s: string): string => `'${s.replace(/'/g, `'\\''`)}'`;

/** A log line with the time, for journald and a terminal alike. Never terminal content or tokens. */
const log = (m: string): void => console.log(`${new Date().toISOString()} ${m}`);

const exists = (p: string): Promise<boolean> =>
  stat(p).then(
    () => true,
    () => false,
  );

/** The command a daemon page runs for a press: this same CLI, on the Node that runs the service. */
function pressCommand(index: number): string {
  const self = fileURLToPath(import.meta.url);
  return `${sh(process.execPath)} ${sh(self)} press ${index}`;
}

async function run(): Promise<void> {
  const config = loadConfig();
  const svc = await runService({ config, pressCommand, log });
  const stop = (sig: string) => {
    log(`${sig}: stopping`);
    void svc.stop().finally(() => process.exit(0));
  };
  process.once('SIGTERM', () => stop('SIGTERM'));
  process.once('SIGINT', () => stop('SIGINT'));
}

async function init(args: string[]): Promise<void> {
  const path = defaultConfigPath();
  if (await exists(path)) {
    console.log(`${path} already exists; edit it instead`);
    return;
  }
  const i = args.indexOf('--driver');
  const driver = (i >= 0 ? args[i + 1] : 'ulanzi-daemon') as DriverName;
  const cfg = parseConfig({ driver });
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  await writeFile(path, `${JSON.stringify(cfg, null, 2)}\n`, { mode: 0o600 });
  console.log(`wrote ${path} (driver ${cfg.driver})`);
}

async function openPage(): Promise<void> {
  const { daemon } = loadConfig();
  if (!(await exists(daemon.pagePath)))
    throw new Error(`${daemon.pagePath} does not exist yet: start the service first`);
  await copyFile(daemon.pagePath, daemon.currentPath);
  console.log(`${daemon.currentPath} now shows the Orca agents page`);
}

async function status(): Promise<void> {
  const cfg = loadConfig();
  console.log(
    `config:  ${defaultConfigPath()}${(await exists(defaultConfigPath())) ? '' : ' (missing, defaults used)'}`,
  );
  console.log(`driver:  ${cfg.driver}`);
  if (cfg.driver === 'ulanzi-daemon') {
    const running = await exists(defaultControlPath());
    const current = await readFile(cfg.daemon.currentPath, 'utf8').catch(() => '');
    console.log(
      `service: ${running ? 'running' : 'not running'} (control socket ${defaultControlPath()})`,
    );
    console.log(`page:    ${cfg.daemon.pagePath}`);
    console.log(
      `daemon:  ${cfg.daemon.currentPath} ${isOurPage(current) ? 'shows the Orca agents page' : 'shows another page'}`,
    );
  } else {
    const d = await readFile(defaultUStudioDiscoveryPath(), 'utf8').catch(() => null);
    console.log(
      `service: ${d ? `running, port ${(JSON.parse(d) as { port: number }).port}` : 'not running'}`,
    );
  }
}

async function main(argv: string[]): Promise<void> {
  const [cmd = 'run', ...rest] = argv;
  if (cmd === 'run') return run();
  if (cmd === 'init') return init(rest);
  if (cmd === 'open-page') return openPage();
  if (cmd === 'status') return status();
  if (cmd === 'press' || cmd === 'hold') {
    const index = Number(rest[0]);
    if (!Number.isInteger(index) || index < 0)
      throw new Error(`${cmd}: give a page position, 0-12`);
    return sendControl({ type: cmd, index });
  }
  process.stdout.write(USAGE);
  if (cmd !== 'help' && cmd !== '--help') process.exitCode = 2;
}

main(process.argv.slice(2)).catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
});
