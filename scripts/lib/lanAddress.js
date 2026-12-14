// Selecting a LAN IPv4 address for phone testing on the same Wi-Fi. Pure.

const VIRTUAL_INTERFACE = /vEthernet|WSL|VirtualBox|VMware|Hyper-V|Docker|Loopback|Tailscale|ZeroTier|utun|bridge/i;

function isPrivate172(address) {
  const parts = address.split('.').map(Number);
  return parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31;
}

function addressRank(address) {
  if (address.startsWith('192.168.')) return 0;
  if (address.startsWith('10.')) return 1;
  if (isPrivate172(address)) return 2;
  return 3;
}

/**
 * Picks the best non-internal, non-virtual IPv4 LAN address from os.networkInterfaces(),
 * preferring 192.168.x.x > 10.x.x.x > 172.16-31.x.x > other IPv4, or null if none is found.
 */
export function pickLanAddress(interfaces) {
  const candidates = [];
  for (const [name, entries] of Object.entries(interfaces ?? {})) {
    if (VIRTUAL_INTERFACE.test(name) || !Array.isArray(entries)) continue;
    for (const entry of entries) {
      const isIpv4 = entry?.family === 'IPv4' || entry?.family === 4;
      if (!isIpv4 || entry.internal || !entry.address || entry.address.startsWith('169.254.')) continue;
      candidates.push({ address: entry.address, rank: addressRank(entry.address) });
    }
  }
  candidates.sort((a, b) => a.rank - b.rank);
  return candidates[0]?.address ?? null;
}

/** Builds the App and AR URLs for a given host, port and scheme. */
export function phoneUrls(host, port = 5173, scheme = 'https') {
  const base = `${scheme}://${host}:${port}`;
  return { app: `${base}/`, ar: `${base}/ar.html` };
}
