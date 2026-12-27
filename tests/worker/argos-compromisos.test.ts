// ARGOS 0.69 · Compromisos automáticos. Datos 100 % sintéticos (dominios .test, RUC ficticios, Gemini simulado).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
// @ts-expect-error módulo JS de pruebas
import {
  startServer,
  TEST_ARGOS_MAIL_TOKEN,
  TEST_ARGOS_BOT_TOKEN,
  TEST_ARGOS_CHAT,
} from "../server.mjs";
import { normalizar, validarPropuesta } from "../../worker/argos-compromisos";

describe("Validación de propuestas (pura)", () => {
  const correo = {
    fecha: "2026-12-21T10:00:00Z",
    asunto: "Cotización",
    texto: "Hola, por favor envíen la propuesta el 28 de diciembre. Gracias.",
  };
  it("exige que la cita esté en el correo y solo acepta la fecha si la cita la menciona", () => {
    expect(
      validarPropuesta(
        {
          parte: "caene",
          tipo: "entregable",
          descripcion: "Enviar la propuesta",
          fecha: "2026-12-28",
          cita: "envíen la propuesta el 28 de diciembre",
        },
        correo,
      )?.fecha,
    ).toBe("2026-12-28");
    expect(
      validarPropuesta(
        {
          parte: "caene",
          tipo: "entregable",
          descripcion: "Enviar la propuesta",
          fecha: "2026-12-28",
          cita: "por favor envíen la propuesta",
        },
        correo,
      )?.fecha,
    ).toBeNull();
    expect(
      validarPropuesta(
        {
          parte: "caene",
          tipo: "entregable",
          descripcion: "Enviar la propuesta",
          fecha: null,
          cita: "envíen el contrato firmado",
        },
        correo,
      ),
    ).toBeNull();
    expect(
      validarPropuesta(
        {
          parte: "otro",
          tipo: "entregable",
          descripcion: "Enviar la propuesta",
          cita: "envíen la propuesta",
        },
        correo,
      ),
    ).toBeNull();
    expect(
      validarPropuesta(
        {
          parte: "caene",
          tipo: "raro",
          descripcion: "Enviar la propuesta",
          fecha: "2031-01-01",
          cita: "ENVIEN la propuesta el 28",
        },
        correo,
      ),
    ).toMatchObject({ tipo: "seguimiento", fecha: null });
    expect(normalizar("  «Envíen»   LA  propuesta ")).toBe(
      "envien la propuesta",
    );
  });
});

let server: any;
let cookie = "";
const mail = (ruta: string, body: unknown) =>
  fetch(server.url + ruta, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${TEST_ARGOS_MAIL_TOKEN}`,
    },
    body: JSON.stringify(body),
  }).then((r) => r.json() as Promise<any>);
const priv = (ruta: string, init: RequestInit = {}) =>
  fetch(server.url + ruta, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      Origin: server.url,
      Cookie: cookie,
      ...(init.headers ?? {}),
    },
  }).then(async (r) => ({ status: r.status, body: (await r.json()) as any }));
const claveBot = createHash("sha256")
  .update(`stark-os:argos-telegram:${TEST_ARGOS_BOT_TOKEN}`)
  .digest("base64url");
const bot = (update: unknown) =>
  fetch(server.url + "/api/argos-telegram", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Telegram-Bot-Api-Secret-Token": claveBot,
    },
    body: JSON.stringify(update),
  });
const delBot = () =>
  server.ediciones.telegram.filter((m: any) =>
    m.url.includes(TEST_ARGOS_BOT_TOKEN),
  );
const cron = () =>
  fetch(`${server.url}/__scheduled?cron=${encodeURIComponent("*/30 * * * *")}`);
const llamadasG = () =>
  server.ediciones.gemini.filter((g: any) =>
    g.cuerpo?.contents?.[0]?.parts?.[0]?.text?.startsWith(
      "STARK-ARGOS-COMPROMISOS",
    ),
  );
// Las tareas del cron corren después de responder (waitUntil): se espera a que terminen.
const esperar = async (listo: () => Promise<boolean>, ms = 20_000) => {
  for (
    const fin = Date.now() + ms;
    Date.now() < fin;
    await new Promise((r) => setTimeout(r, 300))
  )
    if (await listo()) return;
};
const hace = (dias: number) =>
  new Date(Date.now() - dias * 864e5).toISOString();

beforeAll(async () => {
  server = await startServer(8931);
  cookie = server.crearSesion();
  await priv("/api/private/argos/importar", {
    method: "POST",
    body: JSON.stringify({
      filas: [
        {
          empresa: "CC",
          documento: "CC-E001-9",
          tipo: "FE",
          fecha: "2026-03-01",
          ruc: "20000000009",
          cliente: "Empresa Sintética S.A.",
          grupo: "G9",
          clase: "organizacion",
          moneda: "PEN",
          total: "1180",
          igv: "180",
        },
      ],
    }),
  });
  await priv("/api/private/argos/expediente", {
    method: "POST",
    body: JSON.stringify({
      grupo: "G9",
      contactos: [
        {
          id: "g9-ana",
          nombre: "Ana Sintética",
          correo: "ana@empresa9.test",
          fuente: "Prueba",
        },
      ],
    }),
  });
  const base = {
    responsable: "Socio Dos",
    carpeta: "INBOX",
    direccion: "entrante",
    de_nombre: "Ana",
    de_correo: "ana@empresa9.test",
    etiquetas: [],
    adjuntos: [],
  };
  await mail("/api/argos-mail/mensaje", {
    ...base,
    buzon: "socio.dos@caene.org.pe",
    uid: 1,
    message_id: "<c1@empresa9.test>",
    fecha: hace(1),
    para: ["socio.dos@caene.org.pe"],
    asunto: "Taller sintético",
    extracto:
      "Hola, ¿nos ayudan? Por favor envíen la cotización del taller el próximo viernes.",
  });
  // La misma copia en otro buzón: se revisa una sola vez.
  await mail("/api/argos-mail/mensaje", {
    ...base,
    buzon: "socio.tres@caene.org.pe",
    responsable: "Socio Tres",
    uid: 1,
    message_id: "<c1@empresa9.test>",
    fecha: hace(1),
    para: ["socio.tres@caene.org.pe"],
    asunto: "Taller sintético",
    extracto:
      "Hola, ¿nos ayudan? Por favor envíen la cotización del taller el próximo viernes.",
  });
  await mail("/api/argos-mail/mensaje", {
    ...base,
    buzon: "socio.dos@caene.org.pe",
    uid: 2,
    message_id: "<c2@empresa9.test>",
    fecha: hace(2),
    para: ["socio.dos@caene.org.pe"],
    asunto: "Orden sintética",
    extracto: "Les enviaremos la OC firmada. ¿Nos confirman el monto?",
  });
  await mail("/api/argos-mail/mensaje", {
    ...base,
    buzon: "socio.dos@caene.org.pe",
    uid: 3,
    message_id: "<c3@empresa9.test>",
    fecha: hace(20),
    para: ["socio.dos@caene.org.pe"],
    asunto: "Antiguo sintético",
    extracto: "¿Nos envían el informe?",
  });
}, 120_000);
afterAll(() => server?.stop());

describe("Compromisos automáticos (cron, bot y STARK OS)", () => {
  it(
    "propone solo lo que sostiene el correo, sin inventar fechas, y no repite correos",
    { timeout: 60_000 },
    async () => {
      await cron();
      await esperar(
        async () =>
          delBot().filter((m: any) =>
            m.cuerpo?.text?.includes("¿Es un compromiso?"),
          ).length >= 2,
      );
      const llamadas = llamadasG();
      expect(llamadas).toHaveLength(1);
      const prompt = llamadas[0].cuerpo.contents[0].parts[0].text as string;
      expect(prompt).toContain("CORREO 2");
      expect(prompt).not.toContain("CORREO 3"); // ni la copia ni el correo de hace 20 días
      expect(prompt).not.toContain("Antiguo sintético");
      const r = (await priv("/api/private/argos/propuestos")).body.propuestos;
      expect(
        r.map((p: any) => [p.descripcion, p.parte, p.fecha === null]).sort(),
      ).toEqual([
        ["Enviar la cotización sintética del taller", "caene", false],
        ["Recibir la OC sintética firmada", "contraparte", true],
      ]);
      // Responsable: el dueño del buzón que recibió el correo (cualquiera de las copias); la empresa no tiene responsable de CAENE.
      expect(["Socio Dos", "Socio Tres"]).toContain(
        r.find((p: any) => p.parte === "caene").responsable,
      );
      expect(
        r.find((p: any) => p.parte === "contraparte").responsable,
      ).toBeNull();
      // El bot pregunta por cada una con botones de confirmar y descartar.
      const preguntas = delBot().filter((m: any) =>
        m.cuerpo?.text?.includes("¿Es un compromiso?"),
      );
      expect(preguntas).toHaveLength(2);
      expect(JSON.stringify(preguntas[0].cuerpo.reply_markup)).toContain(
        "cp:si:pc-",
      );
      // Las propuestas no cuentan en el seguimiento hasta confirmarlas.
      const s = (await priv("/api/private/argos/seguimiento")).body;
      expect(JSON.stringify(s.compromisos ?? [])).not.toContain(
        "sintética del taller",
      );
      // Una segunda corrida no vuelve a gastar cuota.
      await cron();
      await new Promise((r) => setTimeout(r, 4000));
      expect(llamadasG()).toHaveLength(1);
    },
  );

  it("confirmar desde el bot la vuelve compromiso; descartar desde STARK OS la saca; nadie más decide", async () => {
    const r = (await priv("/api/private/argos/propuestos")).body.propuestos;
    const taller = r.find((p: any) => p.descripcion.includes("taller"));
    const oc = r.find((p: any) => p.descripcion.includes("OC"));
    const otro = {
      callback_query: {
        id: "x1",
        data: `cp:si:${taller.id}`,
        message: { chat: { id: 999 } },
      },
    };
    await bot(otro); // otro chat: se ignora
    expect(
      (await priv("/api/private/argos/propuestos")).body.propuestos,
    ).toHaveLength(2);
    await bot({
      callback_query: {
        id: "x2",
        data: `cp:si:${taller.id}`,
        message: { chat: { id: Number(TEST_ARGOS_CHAT) } },
      },
    });
    expect(delBot().at(-1).cuerpo.text).toContain("Confirmado");
    const d = await priv("/api/private/argos/propuesto", {
      method: "POST",
      body: JSON.stringify({ id: oc.id, accion: "descartar" }),
    });
    expect(d.body.estado).toBe("descartado");
    expect(
      (
        await priv("/api/private/argos/propuesto", {
          method: "POST",
          body: JSON.stringify({ id: oc.id, accion: "confirmar" }),
        })
      ).status,
    ).toBe(400);
    expect(
      (await priv("/api/private/argos/propuestos")).body.propuestos,
    ).toHaveLength(0);
    const ficha = (await priv("/api/private/argos/org/G9")).body;
    const obl = JSON.stringify(ficha);
    expect(obl).toContain("Enviar la cotización sintética del taller");
  });
});
