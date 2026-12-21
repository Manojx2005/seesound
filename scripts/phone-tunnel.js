// npm run dev:phone: starts the dev server behind a Cloudflare quick tunnel and automatically falls back to
// local-network HTTPS (self-signed certificate + terminal QR code) if the tunnel is rate-limited or unavailable.
// Pass --lan (or run npm run dev:lan) to go straight to local-network HTTPS. Ctrl+C stops everything.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { networkInterfaces } from 'node:os';
import { dirname, join } from 'node:path';
import { pickLanAddress, phoneUrls } from './lib/lanAddress.js';
import { lanBanner, qrText } from './lib/phoneHelp.js';
import { clearPhoneUrl, phoneRecord, writePhoneUrl } from './lib/phoneUrlFile.js';
import { cloudflaredCommand, createTunnelWatcher } from './lib/tunnelUrl.js';

const PORT = 5173; // must match TUNNEL_PORT in vite.config.js
const TUNNEL_TIMEOUT_MS = 25_000;
const viteBin = join(dirname(createRequire(import.meta.url).resolve('vite/package.json')), 'bin', 'vite.js');

const FAIL_MESSAGES = Object.freeze({
  'rate-limited': 'Cloudflare refused the quick tunnel (status 429 rate limit). Falling back to local HTTPS...',
  missing: 'cloudflared is not installed. Falling back to local HTTPS... (Install with: winget install --id Cloudflare.cloudflared)',
  timeout: 'Cloudflare quick tunnel timed out. Falling back to local HTTPS...',
  error: 'Cloudflare quick tunnel reported an error. Falling back to local HTTPS...',
  exit: 'cloudflared exited before opening a tunnel. Falling back to local HTTPS...',
});

const children = new Set();
let stopping = false;

function track(child) {
  children.add(child);
  child.on('exit', () => children.delete(child));
  return child;
}

/** Tell the dev server (and so the page's AR camera QR code) which address the phone can open. */
function sharePhoneUrl(kind, appUrl) {
  try {
    writePhoneUrl(phoneRecord(kind, appUrl));
  } catch (error) {
    console.error(`  Could not save the phone address for the QR code: ${error.message}`);
  }
}

function stopAll() {
  stopping = true;
  clearPhoneUrl();
  for (const child of children) child.kill();
}

function startLan() {
  if (stopping) return;
  const host = pickLanAddress(networkInterfaces());
  if (!host) {
    console.error('\n  Could not find a local Wi-Fi IPv4 address. Connect to Wi-Fi and try again.\n');
    process.exitCode = 1;
    return;
  }
  const urls = phoneUrls(host, PORT, 'https');
  const vite = track(spawn(process.execPath, [viteBin, '--mode', 'lan'], { stdio: ['inherit', 'pipe', 'inherit'] }));
  let printed = false;
  vite.stdout.on('data', (chunk) => {
    process.stdout.write(chunk);
    if (!printed && /ready in/i.test(String(chunk))) {
      printed = true;
      console.log(lanBanner({ ar: urls.ar, app: urls.app, qr: qrText(urls.ar), host }));
      sharePhoneUrl('lan', urls.app);
    }
  });
}

function startTunnel() {
  const vite = track(spawn(process.execPath, [viteBin, '--mode', 'tunnel'], { stdio: 'inherit' }));
  const cloudflared = track(spawn(cloudflaredCommand({ exists: existsSync }), ['tunnel', '--no-autoupdate', '--url', `http://localhost:${PORT}`]));
  let fellBack = false;
  let timer = null;

  const watcher = createTunnelWatcher({
    onUrl(url) {
      clearTimeout(timer);
      sharePhoneUrl('tunnel', url);
      console.log(`\n  Phone (https, via Cloudflare):\n    App:        ${url}/\n    AR camera:  ${url}/ar.html\n\n  The tunnel can take ~10 s to answer the first time. Ctrl+C stops it.\n`);
    },
    onFail(reason) {
      clearTimeout(timer);
      if (stopping || fellBack) return;
      fellBack = true;
      console.error(`\n  ${FAIL_MESSAGES[reason] ?? FAIL_MESSAGES.error}\n`);
      cloudflared.kill();
      if (vite.exitCode !== null || vite.signalCode !== null) {
        startLan();
      } else {
        vite.once('exit', () => startLan());
        vite.kill();
      }
    },
  });

  timer = setTimeout(() => watcher.timedOut(), TUNNEL_TIMEOUT_MS);

  function watch(chunk) {
    String(chunk).split('\n').filter((line) => /\bERR\b|failed|429/i.test(line)).forEach((line) => console.error(`  cloudflared: ${line.trim()}`));
    watcher.feed(chunk);
  }
  cloudflared.stdout.on('data', watch);
  cloudflared.stderr.on('data', watch);
  cloudflared.on('error', () => watcher.fail('missing'));
  cloudflared.on('exit', (code) => {
    if (!fellBack && !stopping) watcher.exited(code);
    if (!fellBack) vite.kill();
  });
  vite.on('exit', () => {
    if (!fellBack) cloudflared.kill();
  });
}

process.on('exit', () => clearPhoneUrl());
process.on('SIGINT', stopAll);
process.on('SIGTERM', stopAll);

if (process.argv.includes('--lan')) startLan();
else startTunnel();
