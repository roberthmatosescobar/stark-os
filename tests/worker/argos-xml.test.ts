// ARGOS · comprobantes desde el XML (UBL 2.1) que llega por correo en un ZIP. Datos sintéticos: los únicos RUC
// reales son los de las empresas emisoras, que ya están en el código público (EMISORES).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { zipSync, strToU8 } from 'fflate';
// @ts-expect-error módulo JS de pruebas
import { startServer, TEST_ARGOS_MAIL_TOKEN } from '../server.mjs';
import { EMISORES } from '../../worker/argos-calculo';
import { leerUbl, nombreEs, pdfDe } from '../../worker/argos-ubl';
import { createHash } from 'node:crypto';
// @ts-expect-error módulo JS de la herramienta de la laptop
import { xmlsDeComprobantes } from '../../herramientas/argos-mail/xml-comprobantes.mjs';

const RUC_CC = EMISORES.CC.ruc;
const factura = (o: { serie?: string; numero?: string; fecha?: string; emisor?: string; cliente?: string; total?: string; igv?: string; moneda?: string; tipo?: string } = {}) => `<?xml version="1.0" encoding="UTF-8"?>
<Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2" xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2" xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2" xmlns:ext="urn:oasis:names:specification:ubl:schema:xsd:CommonExtensionComponents-2">
  <ext:UBLExtensions><ext:UBLExtension><ext:ExtensionContent><ds:Signature Id="SIGN"><cbc:ID>FIRMA-NO-ES-EL-ID</cbc:ID></ds:Signature></ext:ExtensionContent></ext:UBLExtension></ext:UBLExtensions>
  <cbc:UBLVersionID>2.1</cbc:UBLVersionID>
  <cbc:CustomizationID>2.0</cbc:CustomizationID>
  <cbc:ID>${o.serie ?? 'E001'}-${o.numero ?? '00000325'}</cbc:ID>
  <cbc:IssueDate>${o.fecha ?? '2026-12-20'}</cbc:IssueDate>
  <cbc:InvoiceTypeCode listID="0101">${o.tipo ?? '01'}</cbc:InvoiceTypeCode>
  <cbc:DocumentCurrencyCode>${o.moneda ?? 'PEN'}</cbc:DocumentCurrencyCode>
  <cac:Signature><cbc:ID>SIGN</cbc:ID><cac:SignatoryParty><cac:PartyIdentification><cbc:ID>99999999999</cbc:ID></cac:PartyIdentification></cac:SignatoryParty></cac:Signature>
  <cac:AccountingSupplierParty><cac:Party><cac:PartyIdentification><cbc:ID schemeID="6">${o.emisor ?? RUC_CC}</cbc:ID></cac:PartyIdentification><cac:PartyLegalEntity><cbc:RegistrationName><![CDATA[EMISORA]]></cbc:RegistrationName></cac:PartyLegalEntity></cac:Party></cac:AccountingSupplierParty>
  <cac:AccountingCustomerParty><cac:Party><cac:PartyIdentification><cbc:ID schemeID="6">${o.cliente ?? '20000000077'}</cbc:ID></cac:PartyIdentification><cac:PartyLegalEntity><cbc:RegistrationName>CLIENTE SINTÉTICO &amp; ASOCIADOS S.A.C.</cbc:RegistrationName></cac:PartyLegalEntity></cac:Party></cac:AccountingCustomerParty>
  <cac:TaxTotal><cbc:TaxAmount currencyID="PEN">${o.igv ?? '900.00'}</cbc:TaxAmount><cac:TaxSubtotal><cbc:TaxAmount currencyID="PEN">${o.igv ?? '900.00'}</cbc:TaxAmount></cac:TaxSubtotal></cac:TaxTotal>
  <cac:LegalMonetaryTotal><cbc:LineExtensionAmount currencyID="PEN">5000.00</cbc:LineExtensionAmount><cbc:PayableAmount currencyID="PEN">${o.total ?? '5900.00'}</cbc:PayableAmount></cac:LegalMonetaryTotal>
  <cac:InvoiceLine><cbc:ID>1</cbc:ID><cac:TaxTotal><cbc:TaxAmount currencyID="PEN">1.00</cbc:TaxAmount></cac:TaxTotal></cac:InvoiceLine>
</Invoice>`;
const notaCredito = `<?xml version="1.0" encoding="UTF-8"?>
<CreditNote xmlns="urn:oasis:names:specification:ubl:schema:xsd:CreditNote-2" xmlns:cac="urn:x" xmlns:cbc="urn:y">
  <cbc:ID>E001-00000012</cbc:ID><cbc:IssueDate>2026-12-21</cbc:IssueDate><cbc:DocumentCurrencyCode>PEN</cbc:DocumentCurrencyCode>
  <cac:DiscrepancyResponse><cbc:ReferenceID>E001-325</cbc:ReferenceID></cac:DiscrepancyResponse>
  <cac:BillingReference><cac:InvoiceDocumentReference><cbc:ID>E001-00000325</cbc:ID></cac:InvoiceDocumentReference></cac:BillingReference>
  <cac:AccountingSupplierParty><cac:Party><cac:PartyIdentification><cbc:ID>${RUC_CC}</cbc:ID></cac:PartyIdentification></cac:Party></cac:AccountingSupplierParty>
  <cac:AccountingCustomerParty><cac:Party><cac:PartyIdentification><cbc:ID>20000000077</cbc:ID></cac:PartyIdentification><cac:PartyLegalEntity><cbc:RegistrationName>CLIENTE SINTÉTICO &amp; ASOCIADOS S.A.C.</cbc:RegistrationName></cac:PartyLegalEntity></cac:Party></cac:AccountingCustomerParty>
  <cac:TaxTotal><cbc:TaxAmount currencyID="PEN">90.00</cbc:TaxAmount></cac:TaxTotal>
  <cac:LegalMonetaryTotal><cbc:PayableAmount currencyID="PEN">590.00</cbc:PayableAmount></cac:LegalMonetaryTotal>
</CreditNote>`;

describe('lectura del XML (funciones puras)', () => {
  it('lee los datos oficiales y no confunde la firma con el número', () => {
    expect(leerUbl(factura())).toEqual({
      clase: 'Invoice',
      tipoCodigo: '01',
      serie: 'E001',
      numero: 325,
      fecha: '2026-12-20',
      moneda: 'PEN',
      total: '5900.00',
      igv: '900.00',
      emisorRuc: RUC_CC,
      clienteDoc: '20000000077',
      clienteNombre: 'CLIENTE SINTÉTICO & ASOCIADOS S.A.C.',
      referencia: null,
    });
  });
  it('lee la nota de crédito y su factura de referencia', () => {
    expect(leerUbl(notaCredito)).toMatchObject({ clase: 'CreditNote', serie: 'E001', numero: 12, total: '590.00', igv: '90.00', referencia: 'E001-325' });
  });
  it('rechaza lo que no es un comprobante o trae declaraciones peligrosas', () => {
    expect(leerUbl('<Order><cbc:ID>1</cbc:ID></Order>')).toMatch(/No es una factura/);
    expect(leerUbl('<!DOCTYPE x [<!ENTITY a "b">]><Invoice/>')).toMatch(/no admitidas/);
  });
  it('enlaza el PDF del mismo correo por serie y número', () => {
    const a = 'a'.repeat(64);
    const b = 'b'.repeat(64);
    expect(pdfDe({ serie: 'E001', numero: 325 }, [{ sha: a, nombre: 'Logo.pdf' }, { sha: b, nombre: '20607075272-01-E001-00000325.pdf' }])).toBe(b);
    expect(pdfDe({ serie: 'E001', numero: 325 }, [{ sha: a, nombre: 'factura.pdf' }])).toBe(a);
    expect(pdfDe({ serie: 'E001', numero: 32 }, [{ sha: a, nombre: 'E001-325.pdf' }, { sha: b, nombre: 'otro.pdf' }])).toBeNull();
  });
  it('reconoce los nombres de PDF de SUNAT, con el número pegado al RUC', () => {
    const u = { serie: 'E001', numero: 34 };
    expect(nombreEs('FACTURAE001-3410000000001.pdf', u, '10000000001')).toBe(true);
    expect(nombreEs('FACTURAE001-3410000000001.pdf', { serie: 'E001', numero: 341 }, '10000000001')).toBe(false);
    expect(nombreEs('PDF-DOC-E001-323.pdf', { serie: 'E001', numero: 323 })).toBe(true);
    expect(nombreEs('E001-3230.pdf', { serie: 'E001', numero: 323 })).toBe(false);
  });
  it('en la laptop: saca los XML del ZIP y descarta lo demás', () => {
    const zip = zipSync({ 'E001-325.xml': strToU8(factura()), 'leeme.txt': strToU8('hola'), 'otro.xml': strToU8('<Pedido/>') });
    const xmls = xmlsDeComprobantes([
      { nombre: 'E001-325.zip', contenido: Buffer.from(zip) },
      { nombre: 'E001-325.pdf', contenido: Buffer.from('%PDF-1.4') },
      { nombre: 'roto.zip', contenido: Buffer.from('PK\u0003\u0004 dañado') },
    ]);
    expect(xmls).toHaveLength(1);
    expect(xmls[0]).toContain('E001-00000325');
  });
});

let server: any;
const mail = (ruta: string, cuerpo: unknown) =>
  fetch(server.url + ruta, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${TEST_ARGOS_MAIL_TOKEN}` }, body: JSON.stringify(cuerpo) }).then(async (r) => ({ status: r.status, body: (await r.json()) as any }));

beforeAll(async () => {
  server = await startServer(8895);
}, 120_000);
afterAll(() => server?.stop());

describe('POST /api/argos-mail/comprobantes', () => {
  it('registra la factura y la NC emitidas por CAENE, con su PDF, sin duplicar ni pisar', async () => {
    const pdf = 'c'.repeat(64);
    const r = await mail('/api/argos-mail/comprobantes', {
      items: [
        { xml: factura(), pdfs: [{ sha: pdf, nombre: 'E001-00000325.pdf' }] },
        { xml: notaCredito, pdfs: [] },
        { xml: factura({ emisor: '20000000099', serie: 'F001' }), pdfs: [] }, // factura de un proveedor
        { xml: factura({ tipo: '03', serie: 'B001' }), pdfs: [] }, // boleta
      ],
    });
    expect(r.status).toBe(200);
    expect(r.body.nuevos).toBe(2);
    expect(r.body.omitidos.map((o: any) => o.motivo)).toEqual(['No lo emitió una empresa de CAENE', 'Boleta u otro tipo: ARGOS registra facturas y notas de crédito']);
    const filas = server.sql("SELECT id, tipo, fecha, ruc, cliente, moneda, total_c, igv_c, referencia, archivo_sha, fuente FROM ar_comprobante WHERE fuente = 'correo' ORDER BY id");
    expect(filas).toEqual([
      { id: 'CC-E001-325', tipo: 'FE', fecha: '2026-12-20', ruc: '20000000077', cliente: 'CLIENTE SINTÉTICO & ASOCIADOS S.A.C.', moneda: 'PEN', total_c: 590000, igv_c: 90000, referencia: null, archivo_sha: pdf, fuente: 'correo' },
      { id: 'CC-NC-E001-12', tipo: 'NC', fecha: '2026-12-21', ruc: '20000000077', cliente: 'CLIENTE SINTÉTICO & ASOCIADOS S.A.C.', moneda: 'PEN', total_c: 59000, igv_c: 9000, referencia: 'CC-E001-325', archivo_sha: null, fuente: 'correo' },
    ]);
    // El mismo correo otra vez: repetido, no se duplica.
    const otra = await mail('/api/argos-mail/comprobantes', { items: [{ xml: factura(), pdfs: [] }] });
    expect(otra.body).toMatchObject({ nuevos: 0, repetidos: 1 });
    // Con datos distintos: no se sobrescribe, va a revisión.
    const distinta = await mail('/api/argos-mail/comprobantes', { items: [{ xml: factura({ total: '6000.00' }), pdfs: [] }] });
    expect(distinta.body).toMatchObject({ nuevos: 0, conflictos: 1 });
    expect(server.sql("SELECT total_c FROM ar_comprobante WHERE id = 'CC-E001-325'")[0].total_c).toBe(590000);
  });

  it('si el PDF llega en otro correo, lo enlaza después', async () => {
    const r = await mail('/api/argos-mail/comprobantes', { items: [{ xml: factura({ numero: '00000034', total: '1416.00', igv: '216.00' }), pdfs: [] }] });
    expect(r.body.nuevos).toBe(1);
    expect(server.sql("SELECT archivo_sha FROM ar_comprobante WHERE id = 'CC-E001-34'")[0].archivo_sha).toBeNull();
    // Llega el correo de SUNAT solo con el PDF.
    const pdf = new TextEncoder().encode('%PDF-1.4 factura sintetica 34 %%EOF');
    const sha = createHash('sha256').update(pdf).digest('hex');
    const msg = { buzon: 'socio.dos@caene.org.pe', responsable: 'Socio Dos', carpeta: 'INBOX', uid: 900, message_id: '<f34@sunat.test>', direccion: 'entrante', fecha: '2026-12-04T15:00:00Z', de_nombre: 'SUNAT', de_correo: 'webmaster@sunat.test', para: ['socio.dos@caene.org.pe'], asunto: 'Factura Electronica No. E001-34', extracto: 'Señor Contribuyente', etiquetas: ['factura'], adjuntos: [{ nombre: `FACTURAE001-34${RUC_CC}.pdf`, bytes: pdf.length, mime: 'application/pdf', sha }] };
    await mail('/api/argos-mail/mensaje', msg);
    await fetch(`${server.url}/api/argos-mail/archivo/${sha}`, { method: 'PUT', headers: { Authorization: `Bearer ${TEST_ARGOS_MAIL_TOKEN}`, 'Content-Type': 'application/pdf' }, body: pdf });
    const fin = await mail('/api/argos-mail/comprobantes', { items: [] });
    expect(fin.body.pdf_enlazados).toBe(1);
    expect(server.sql("SELECT archivo_sha FROM ar_comprobante WHERE id = 'CC-E001-34'")[0].archivo_sha).toBe(sha);
    // Lectura del histórico: ARGOS sabe qué correos ya guardados son comprobantes de SUNAT.
    const h = await mail('/api/argos-mail/xml-historico', { buzon: 'socio.dos@caene.org.pe' });
    expect(h.body.correos).toEqual([{ carpeta: 'INBOX', uid: 900 }]);
  });

  it('sin el token de ARGOS Mail no entra', async () => {
    const r = await fetch(server.url + '/api/argos-mail/comprobantes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ items: [{ xml: factura() }] }) });
    expect(r.status).toBe(401);
  });
});
