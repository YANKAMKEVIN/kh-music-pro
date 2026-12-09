import jsQR from 'jsqr';
import { describe, expect, it } from 'vitest';
import { qrMatrix, remoteLink } from '../../src/ui/qr';

/** Rend la matrice en image (4 px par module, marge de 4 modules) et la fait lire par un lecteur indépendant. */
function decode(text: string): string | null {
  const m = qrMatrix(text), n = m.length, px = 4, side = (n + 8) * px, img = new Uint8ClampedArray(side * side * 4).fill(255);
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
    const r = Math.floor(y / px) - 4, c = Math.floor(x / px) - 4;
    if (r >= 0 && c >= 0 && r < n && c < n && m[r][c]) { const i = (y * side + x) * 4; img[i] = img[i + 1] = img[i + 2] = 0; }
  }
  return jsQR(img, side, side)?.data ?? null;
}

describe('QR code de la télécommande', () => {
  it('adresse ouverte par le QR code : page de la télécommande et code', () => {
    expect(remoteLink('http://192.168.1.23:8765/', '0042')).toBe('http://192.168.1.23:8765/remote.html?pin=0042');
    expect(remoteLink('http://10.0.0.5:51234', '9999')).toBe('http://10.0.0.5:51234/remote.html?pin=9999');
  });
  it('se lit vraiment, pour des adresses courtes et longues', () => {
    for (const u of ['http://10.0.0.5:8765/remote.html?pin=0001', 'http://192.168.100.200:65535/remote.html?pin=1234', 'http://172.16.254.254:8765/remote.html?pin=9876'])
      expect(decode(u)).toBe(u);
  });
  it('reste petit (lisible de loin) : 33 modules au plus pour une adresse du réseau local', () => {
    expect(qrMatrix('http://192.168.100.200:65535/remote.html?pin=1234').length).toBeLessThanOrEqual(33);
  });
});
