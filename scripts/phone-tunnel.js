// npm run dev:phone: starts the dev server and a Cloudflare quick tunnel to it, then prints the https
// addresses to open on the phone. Ctrl+C stops both.
// The tunnel URL is public (anyone who has it can open the page) and changes on every run.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { cloudflaredCommand, findTunnelUrl } from './lib/tunnelUrl.js';

const PORT = 5173; // must match TUNNEL_PORT in vite.config.js
const viteBin = join(dirname(createRequire(import.meta.url).resolve('vite/package.json')), 'bin', 'vite.js');

const vite = spawn(process.execPath, [viteBin, '--mode', 'tunnel'], { stdio: 'inherit' });
const cloudflared = spawn(cloudflaredCommand({ exists: existsSync }), ['tunnel', '--no-autoupdate', '--url', `http://localhost:${PORT}`]);

let shown = false;
function watch(chunk) {
  // cloudflared logs everything to stderr; pass on only its problems (e.g. "status 429" = rate limited, retry later).
  String(chunk).split('\n').filter((line) => /\bERR\b|failed/i.test(line)).forEach((line) => console.error(`  cloudflared: ${line.trim()}`));
  const url = !shown && findTunnelUrl(chunk);
  if (!url) return;
  shown = true;
  console.log(`\n  Phone (https, via Cloudflare):\n    App:        ${url}/\n    AR camera:  ${url}/ar.html\n\n  The tunnel can take ~10 s to answer the first time. Ctrl+C stops it.\n`);
}
cloudflared.stdout.on('data', watch);
cloudflared.stderr.on('data', watch);

cloudflared.on('error', (error) => {
  console.error(`\n  Could not start cloudflared (${error.message}).\n  Install it with: winget install --id Cloudflare.cloudflared\n  or set CLOUDFLARED to its full path.\n`);
  vite.kill();
  process.exitCode = 1;
});

const stopAll = () => {
  cloudflared.kill();
  vite.kill();
};
cloudflared.on('exit', (code) => {
  if (code) console.error(`  cloudflared exited with code ${code}.`);
  vite.kill();
});
vite.on('exit', () => cloudflared.kill());
process.on('SIGINT', stopAll);
process.on('SIGTERM', stopAll);
