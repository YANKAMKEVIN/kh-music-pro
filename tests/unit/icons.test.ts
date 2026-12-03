// Icônes du bureau : plaque arrondie sur fond transparent (scripts/make-icons.py).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { resolve } from 'node:path';

const root = resolve(__dirname, '../..');
const file = (p: string) => readFileSync(resolve(root, p));

/** Décodeur PNG minimal : RVBA 8 bits, non entrelacé. */
function png(buf: Buffer) {
  expect(buf.subarray(1, 4).toString()).toBe('PNG');
  let o = 8, w = 0, h = 0;
  const idat: Buffer[] = [];
  while (o < buf.length) {
    const len = buf.readUInt32BE(o), type = buf.subarray(o + 4, o + 8).toString(), data = buf.subarray(o + 8, o + 8 + len);
    if (type === 'IHDR') { w = data.readUInt32BE(0); h = data.readUInt32BE(4); expect(data[8]).toBe(8); expect(data[9]).toBe(6); expect(data[12]).toBe(0); }
    if (type === 'IDAT') idat.push(data);
    o += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat)), stride = w * 4, px = new Uint8Array(h * stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const a = x >= 4 ? px[y * stride + x - 4] : 0, b = y ? px[(y - 1) * stride + x] : 0, c = x >= 4 && y ? px[(y - 1) * stride + x - 4] : 0;
      const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
      const pred = f === 0 ? 0 : f === 1 ? a : f === 2 ? b : f === 3 ? (a + b) >> 1 : pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      px[y * stride + x] = (line[x] + pred) & 255;
    }
  }
  return { w, h, alpha: (x: number, y: number) => px[y * stride + x * 4 + 3] };
}

describe('icônes du bureau', () => {
  it('Mac : plaque de 824/1024 centrée, coins et marge transparents', () => {
    const i = png(file('electron/icon-mac.png'));
    expect([i.w, i.h]).toEqual([512, 512]);
    const m = 50; // 100 px de marge sur 1024 → 50 sur 512
    expect(i.alpha(0, 0)).toBe(0);
    expect(i.alpha(m + 4, m + 4)).toBeLessThan(80); // coin arrondi de la plaque
    expect(i.alpha(m - 8, 256)).toBeLessThan(40); // marge latérale (ombre à peine)
    expect(i.alpha(m + 6, 256)).toBe(255); // bord de la plaque
    expect(i.alpha(256, 256)).toBe(255);
  });
  it('Windows et Linux : même plaque arrondie, marge fine', () => {
    for (const p of ['electron/icon.png', 'build/icon-linux.png']) {
      const i = png(file(p));
      expect(i.alpha(0, 0)).toBe(0);
      expect(i.alpha(i.w - 1, i.h - 1)).toBe(0);
      expect(i.alpha(256, 20)).toBe(255);
      expect(i.alpha(256, 256)).toBe(255);
    }
  });
  it('conteneurs ICNS (1024 px) et ICO (7 tailles)', () => {
    const icns = file('build/icon.icns');
    expect(icns.subarray(0, 4).toString()).toBe('icns');
    expect(icns.includes(Buffer.from('ic10'))).toBe(true);
    const ico = file('build/icon.ico');
    expect([ico.readUInt16LE(0), ico.readUInt16LE(2), ico.readUInt16LE(4)]).toEqual([0, 1, 7]);
  });
  it('le Dock n’est pas remplacé par le carré plein du site', () => {
    const main = file('electron/main.cjs').toString();
    expect(main).not.toContain('icon-512');
    expect(main).toMatch(/!app\.isPackaged\) app\.dock\?\.setIcon\(MAC_ICON\)/);
  });
});
