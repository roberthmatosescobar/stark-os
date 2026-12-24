// ARGOS · Propuestas comerciales livianas. Datos sintéticos.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { deflateSync } from 'node:zlib';
// @ts-expect-error módulo JS de pruebas
import { startServer, TEST_ARGOS_MAIL_TOKEN } from '../server.mjs';
// @ts-expect-error módulo JS del lector
import { aligerarPdf, seAligera as reglaLaptop } from '../../herramientas/argos-mail/optimizar.mjs';
import { seAligera } from '../../worker/argos-propuestas';

const casos: [string, string, string, boolean][] = [
  ['Propuesta CAENE - Auspicio ELE 2027.pdf', 'Auspicio', 'saliente', true],
  ['Propuesta CAENE - Auspicio ELE 2027.pdf', 'Auspicio', 'entrante', false],
  ['Cotizacion programa ejecutivo.pdf', '', 'saliente', true],
  ['CAENE_Brochure.pdf', 'Propuesta de auspicio XII ELE', 'saliente', true],
  ['BROCHURE ELE24 - CAENE.pdf', '', 'entrante', true],
  ['ESTUDIO NACIONAL - CAENE DATA.pdf', '', 'entrante', true],
  ['Informe general.pdf', 'Informe CAENE Data 2025', 'saliente', true],
  ['Estudio de mercado.pdf', 'Estudio del cliente', 'entrante', false],
  ['E001-313.pdf', 'Propuesta y factura', 'saliente', false],
  ['Factura propuesta.pdf', '', 'saliente', false],
  ['Contrato propuesta firmada.pdf', '', 'saliente', false],
  ['Constancia de detraccion.pdf', '', 'entrante', false],
  ['OC 4500123.pdf', 'Propuesta aprobada', 'saliente', false],
  ['Propuesta.docx', 'Propuesta', 'saliente', false],
  ['Agenda.pdf', 'Reunión', 'saliente', false],
];
const huella = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');

/** PDF sintético con una imagen pesada (sin ruido de nombres reales). */
function pdfPesado(): Buffer {
  const w = 1600,
    h = 1600;
  const px = Buffer.alloc(w * h * 3);
  for (let i = 0; i < px.length; i++) px[i] = (i * 2654435761) >>> 24; // patrón difícil de comprimir
  const img = deflateSync(px, { level: 1 });
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 612] /Resources << /XObject << /Im 4 0 R >> >> /Contents 5 0 R >>',
    null,
    null,
  ];
  const partes: Buffer[] = [Buffer.from('%PDF-1.4\n')];
  const pos: number[] = [];
  let largo = partes[0].length;
  const add = (b: Buffer) => {
    partes.push(b);
    largo += b.length;
  };
  objs.forEach((o, i) => {
    pos.push(largo);
    if (i === 3) {
      add(Buffer.from(`4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /Length ${img.length} >>\nstream\n`));
      add(img);
      add(Buffer.from('\nendstream\nendobj\n'));
    } else if (i === 4) {
      const c = 'q 612 0 0 612 0 0 cm /Im Do Q';
      add(Buffer.from(`5 0 obj\n<< /Length ${c.length} >>\nstream\n${c}\nendstream\nendobj\n`));
    } else add(Buffer.from(`${i + 1} 0 obj\n${o}\nendobj\n`));
  });
  const xref = largo;
  add(Buffer.from(`xref\n0 6\n0000000000 65535 f \n${pos.map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`));
  return Buffer.concat(partes);
}

describe('Propuestas (puro)', () => {
  it('propuestas enviadas, brochures y estudios de CAENE Data; nunca facturas, OC, contratos ni constancias; misma regla en laptop y servidor', () => {
    for (const [n, a, d, esperado] of casos) {
      expect(seAligera(n, a, d), `${n} ${d}`).toBe(esperado);
      expect(reglaLaptop(n, a, d), `${n} ${d}`).toBe(esperado);
    }
  });
  it('aligera un PDF pesado (y devuelve null si no vale la pena)', async () => {
    const pesado = pdfPesado();
    const liviano = await aligerarPdf(pesado);
    expect(liviano).not.toBeNull();
    expect(liviano.subarray(0, 4).toString()).toBe('%PDF');
    expect(liviano.length).toBeLessThan(pesado.length * 0.5);
    expect(await aligerarPdf(Buffer.from('%PDF-1.4 no es un pdf de verdad'))).toBeNull();
  }, 60_000);
});

let server: any;
let cookie = '';
const mail = (ruta: string, cuerpo: unknown) =>
  fetch(server.url + ruta, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${TEST_ARGOS_MAIL_TOKEN}` }, body: JSON.stringify(cuerpo) }).then(async (r) => ({ status: r.status, body: (await r.json()) as any }));
const subir = (b: Uint8Array, nombre: string, extra: Record<string, string> = {}) =>
  fetch(`${server.url}/api/argos-mail/archivo/${huella(b)}`, { method: 'PUT', body: b, headers: { Authorization: `Bearer ${TEST_ARGOS_MAIL_TOKEN}`, 'Content-Type': 'application/pdf', 'X-Nombre': encodeURIComponent(nombre), ...extra } });
const enviado = (uid: number, sha: string, nombre: string, extra: Record<string, unknown> = {}) =>
  mail('/api/argos-mail/mensaje', { buzon: 'socio.uno@caene.org.pe', carpeta: 'INBOX.Sent', uid, message_id: `<s${uid}@caene.test>`, direccion: 'saliente', fecha: '2026-12-01T15:00:00Z', de_correo: 'socio.uno@caene.org.pe', para: ['compras@sintetica.test'], asunto: 'Propuesta de auspicio', etiquetas: [], adjuntos: [{ nombre, bytes: 10, sha, ...extra }] });

beforeAll(async () => {
  server = await startServer(8882);
  cookie = server.crearSesion();
}, 120_000);
afterAll(() => server?.stop());

describe('Propuestas (API)', () => {
  it('una propuesta antigua se reemplaza por su versión liviana en todas partes; una factura nunca aparece', async () => {
    const original = new Uint8Array(Buffer.concat([Buffer.from('%PDF-1.4 '), Buffer.alloc(400_000, 7)]));
    const factura = new Uint8Array(Buffer.concat([Buffer.from('%PDF-1.4 factura '), Buffer.alloc(400_000, 8)]));
    await subir(original, 'Propuesta CAENE.pdf');
    await subir(factura, 'E001-9.pdf');
    await enviado(1, huella(original), 'Propuesta CAENE.pdf');
    await enviado(2, huella(factura), 'E001-9.pdf');
    const p = (await mail('/api/argos-mail/propuestas/pendientes', {})).body.propuestas;
    expect(p.map((x: any) => x.sha)).toEqual([huella(original)]);
    const liviano = new Uint8Array(Buffer.from('%PDF-1.4 version liviana'));
    expect((await subir(liviano, 'Propuesta CAENE.pdf', { 'X-Sha-Original': huella(original), 'X-Bytes-Original': String(original.length) })).status).toBe(200);
    expect((await mail('/api/argos-mail/propuestas/reemplazar', { viejo: huella(original), nuevo: huella(liviano) })).body.ok).toBe(true);
    expect(server.sql(`SELECT sha FROM ar_correo_adjunto WHERE correo_id LIKE '%|1'`)[0].sha).toBe(huella(liviano));
    expect(server.sql(`SELECT COUNT(*) n FROM ar_archivo WHERE sha = '${huella(original)}'`)[0].n).toBe(0);
    expect(server.sql(`SELECT optimizado, bytes_original FROM ar_archivo WHERE sha = '${huella(liviano)}'`)[0]).toEqual({ optimizado: 1, bytes_original: original.length });
    const v = await fetch(`${server.url}/api/private/argos/archivo/${huella(liviano)}`, { headers: { Cookie: cookie } });
    expect(Buffer.from(await v.arrayBuffer()).toString()).toBe('%PDF-1.4 version liviana');
    expect((await mail('/api/argos-mail/propuestas/pendientes', {})).body.propuestas).toEqual([]);
    // La misma propuesta enviada otra vez (otro correo): se reutiliza la liviana, no se duplica ni se vuelve a subir.
    const otraLiviana = huella(new Uint8Array(Buffer.from('%PDF-1.4 otra salida de ghostscript')));
    const r = (await enviado(3, otraLiviana, 'Propuesta CAENE.pdf', { sha_original: huella(original) })).body;
    expect(r.adjuntos_faltantes).toEqual([]);
    expect(server.sql(`SELECT sha FROM ar_correo_adjunto WHERE correo_id LIKE '%|3'`)[0].sha).toBe(huella(liviano));
  });
});
