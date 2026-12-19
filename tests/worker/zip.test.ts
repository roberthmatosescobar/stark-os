import { describe, expect, it } from 'vitest';
import { crc32, crearZip, leerZip } from '../../src/lib/zip';

describe('respaldo ZIP (store)', () => {
  it('crc32 conocido', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });
  it('ida y vuelta con nombres UTF-8 y detecta daños', async () => {
    const a = new Uint8Array([1, 2, 3, 250]);
    const zip = await crearZip([{ nombre: 'ingles_1.m4a', datos: a }, { nombre: 'índice.json', datos: new Blob(['{"ok":true}']) }]);
    const r = await leerZip(zip);
    expect(r.map((x) => x.nombre)).toEqual(['ingles_1.m4a', 'índice.json']);
    expect([...r[0].datos]).toEqual([1, 2, 3, 250]);
    expect(new TextDecoder().decode(r[1].datos)).toBe('{"ok":true}');
    const b = new Uint8Array(await zip.arrayBuffer());
    b[31 + 'ingles_1.m4a'.length] ^= 0xff; // un byte del primer archivo
    await expect(leerZip(new Blob([b]))).rejects.toThrow(/dañado/);
    await expect(leerZip(new Blob([new Uint8Array(30)]))).rejects.toThrow(/ZIP/);
  });
});
