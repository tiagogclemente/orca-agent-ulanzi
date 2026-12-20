import { readFileSync } from 'node:fs';
import { connect } from 'node:net';
import { homedir } from 'node:os';
import WebSocket from 'ws';
import { KeyTracker, MAIN_UUID, PROTOCOL, discoveryCandidates, imageMessage } from './link.mjs';

/**
 * Main service of the Ulanzi Studio plugin. Ulanzi Studio starts it as `node app.js <address> <port> <language>`;
 * it relays our keys' events to the orca-agent-ulanzi service and the service's PNGs back to the keys.
 */
const [address = '127.0.0.1', port = '3906'] = process.argv.slice(2);
const RETRY_MS = 3000;
const keys = new KeyTracker();
const log = (m) => console.log(`${new Date().toISOString()} ${m}`);

let ws = null;
let service = null;
let serviceReady = false;

/** Sends to Ulanzi Studio while the socket is open. */
const toApp = (m) => {
  if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m));
};
/** Sends to the service once it welcomed us. */
const toService = (m) => {
  if (service && serviceReady) service.write(`${JSON.stringify(m)}\n`);
};

function connectApp() {
  ws = new WebSocket(`ws://${address}:${port}`);
  ws.on('open', () => {
    ws.send(JSON.stringify({ code: 0, cmd: 'connected', uuid: MAIN_UUID }));
    log(`connected to Ulanzi Studio on ${address}:${port}`);
  });
  ws.on('message', (data) => {
    let m;
    try {
      m = JSON.parse(String(data));
    } catch {
      return;
    }
    const { out, ack } = keys.handle(m);
    if (ack) toApp(ack);
    for (const o of out) toService(o);
  });
  ws.on('close', () => {
    log('Ulanzi Studio closed the connection, exiting');
    process.exit(0);
  });
  ws.on('error', (e) => log(`Ulanzi Studio socket error: ${e.message}`));
}

/** The service's port and token, from the first discovery file that reads. */
function discovery() {
  for (const path of discoveryCandidates(process.env, process.platform, homedir())) {
    try {
      const d = JSON.parse(readFileSync(path, 'utf8'));
      if (Number.isInteger(d.port) && typeof d.token === 'string') return d;
    } catch {
      /* next candidate */
    }
  }
  return null;
}

function connectService() {
  const d = discovery();
  if (!d) {
    setTimeout(connectService, RETRY_MS);
    return;
  }
  const s = connect(d.port, '127.0.0.1');
  service = s;
  serviceReady = false;
  let buf = '';
  s.setEncoding('utf8');
  s.on('connect', () =>
    s.write(
      `${JSON.stringify({ t: 'hello', token: d.token, v: PROTOCOL, plugin: 'ustudio 1.3.0' })}\n`,
    ),
  );
  s.on('data', (chunk) => {
    buf += chunk;
    let nl;
    while ((nl = buf.indexOf('\n')) >= 0) {
      let m;
      try {
        m = JSON.parse(buf.slice(0, nl));
      } catch {
        m = null;
      }
      buf = buf.slice(nl + 1);
      if (!m) continue;
      if (m.t === 'welcome') {
        serviceReady = true;
        log('connected to orca-agent-ulanzi');
        for (const a of keys.adds()) toService(a);
      } else if (m.t === 'refused') {
        log(`orca-agent-ulanzi refused the connection (${m.reason})`);
      } else if (m.t === 'image' && keys.keys.has(m.id)) {
        toApp(imageMessage(m.id, m.png));
      }
    }
  });
  s.on('error', () => {});
  s.on('close', () => {
    if (service === s) service = null;
    serviceReady = false;
    setTimeout(connectService, RETRY_MS);
  });
}

connectApp();
connectService();
