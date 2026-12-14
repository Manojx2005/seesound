// Terminal output helpers for phone access over local HTTPS (QR code and certificate acceptance steps). Pure.
import { renderUnicodeCompact } from 'uqr';

/** Renders a compact Unicode QR code suitable for terminal output. */
export function qrText(url) {
  return renderUnicodeCompact(url, { border: 1 });
}

/** Step-by-step instructions to accept the self-signed HTTPS certificate on a phone. */
export function certificateSteps(host = '<LAN-IP>') {
  return [
    '  First time on this Wi-Fi (self-signed HTTPS certificate):',
    '    iPhone (Safari):  "This Connection Is Not Private" -> Show Details -> "visit this website" -> Visit Website.',
    `    Android (Chrome): "Your connection is not private" -> Advanced -> "Proceed to ${host} (unsafe)".`,
    '  Your phone and this computer must be on the same Wi-Fi network.',
    '  On first run, Windows Firewall may ask to allow Node.js on Private networks.',
    '  Guest or school Wi-Fi with client isolation blocks device-to-device connections.',
  ].join('\n');
}

/** Terminal banner printed when local HTTPS phone mode is ready. */
export function lanBanner({ ar, app, qr, host }) {
  const indentedQr = qr.split('\n').map((line) => `    ${line}`).join('\n');
  return [
    '',
    '  Phone (https, local Wi-Fi — self-signed certificate):',
    `    AR camera:  ${ar}`,
    `    App:        ${app}`,
    '',
    '  Scan for AR camera:',
    indentedQr,
    '',
    certificateSteps(host),
    '',
    '  Ctrl+C stops the server.',
    '',
  ].join('\n');
}
