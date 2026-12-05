// 0.6 Corporate: sección pública por área, vigilancia privada e informes semanales.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
// @ts-expect-error módulo JS de pruebas
import { startServer } from "../server.mjs";
import {
  semanaLima,
  tocaInformeDominical,
  validarInforme,
} from "../../worker/caene";

type Estado = {
  gemini: { url: string; key: string; cuerpo: any }[];
  geminiModo: string;
};
let server: {
  url: string;
  stop: () => void;
  crearSesion: () => string;
  ediciones: Estado;
};
let cookie = "";
const llamar = (path: string, init: RequestInit = {}, conSesion = true) =>
  fetch(server.url + path, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      Origin: server.url,
      ...(conSesion ? { Cookie: cookie } : {}),
      ...(init.headers ?? {}),
    },
  }).then(async (r) => ({
    status: r.status,
    headers: r.headers,
    body: (await r.json().catch(() => null)) as any,
  }));
const enviar = (path: string, body: unknown, metodo = "POST") =>
  llamar(path, { method: metodo, body: JSON.stringify(body) });

beforeAll(async () => {
  server = await startServer(8798);
  await llamar("/api/public/edicion", {}, false);
  cookie = server.crearSesion();
}, 120_000);
afterAll(() => server?.stop());

describe("CAENE público", () => {
  it("sirve las cuatro áreas y oportunidades, sin ids inventados", async () => {
    const r = await llamar("/api/public/caene", {}, false);
    expect(r.status).toBe(200);
    const s = r.body.secciones;
    expect(Object.keys(s).sort()).toEqual([
      "administrativo",
      "financiero",
      "legal",
      "oportunidades",
      "tecnologico",
    ]);
    expect(s.legal.map((a: any) => a.id)).toEqual([
      "4e1ce115ecb2972c",
      "686a69aebeda3db0",
    ]);
    expect(s.administrativo.map((a: any) => a.id)).not.toContain(
      "ffffffffffffffff",
    );
    expect(s.oportunidades[0].titulo).toMatch(/ProInnóvate/);
  });

  it("las notas extra de CAENE entran a la búsqueda, pero no al radar", async () => {
    const b = await llamar("/api/public/buscar?q=ProInnóvate", {}, false);
    expect(
      b.body.resultados.some((a: any) => a.id === "cae0e0e0e0e0e0e1"),
    ).toBe(true);
    const radar = await llamar("/api/public/radar", {}, false);
    expect(
      radar.body.articulos.some((a: any) => a.id === "cae0e0e0e0e0e0e1"),
    ).toBe(false);
  });
});

describe("CAENE privado", () => {
  it("vigilancia e informes requieren sesión y mismo origen", async () => {
    expect((await llamar("/api/private/caene", {}, false)).status).toBe(401);
    expect(
      (
        await llamar("/api/private/caene/vigilados", {
          method: "POST",
          body: '{"nombre":"Indecopi","tipo":"regulador"}',
          headers: { Origin: "https://malicioso.example" },
        })
      ).status,
    ).toBe(403);
  });

  it("vigila una organización y encuentra notas del archivo", async () => {
    expect(
      (
        await enviar("/api/private/caene/vigilados", {
          nombre: "Indecopi",
          tipo: "nada",
        })
      ).status,
    ).toBe(400);
    const r = await enviar("/api/private/caene/vigilados", {
      nombre: "Indecopi",
      tipo: "regulador",
    });
    expect(r.status).toBe(201);
    expect(r.body.vigilados[0]).toMatchObject({
      nombre: "Indecopi",
      tipo: "regulador",
    });
    expect(
      r.body.coincidencias.some(
        (c: any) =>
          c.articulo.id === "4e1ce115ecb2972c" &&
          c.nombres.includes("Indecopi"),
      ),
    ).toBe(true);
    expect(
      (
        await enviar("/api/private/caene/vigilados", {
          nombre: "indecopi",
          tipo: "socio",
        })
      ).status,
    ).toBe(409);
    // La lista privada nunca aparece en rutas públicas.
    const pub = await llamar("/api/public/caene", {}, false);
    expect(JSON.stringify(pub.body)).not.toMatch(/regulador/);
  });

  it("informe con Gemini: valida citas y nunca envía la vigilancia", async () => {
    await enviar("/api/private/caene/vigilados", {
      nombre: "ZetaCorpPrivada",
      tipo: "competidor",
    });
    server.ediciones.geminiModo = "informe";
    server.ediciones.gemini.length = 0;
    const r = await enviar("/api/private/caene/informes/financiero", {});
    expect(r.status).toBe(200);
    expect(r.body.motor).toBe("gemini");
    const inf = r.body.informe;
    expect(inf.hallazgos.map((h: any) => h.texto)).toEqual([
      "La recaudación creció.",
      "Indecopi ajusta multas.",
    ]);
    expect(inf.hallazgos[1].fuentes).toEqual([2]);
    expect(inf.fuentes.length).toBeGreaterThanOrEqual(2);
    const enviado = JSON.stringify(server.ediciones.gemini[0].cuerpo);
    expect(enviado).not.toMatch(/ZetaCorpPrivada|competidor/i);
    // Regenerar de inmediato está limitado.
    expect(
      (await enviar("/api/private/caene/informes/financiero", {})).status,
    ).toBe(429);
    expect(
      (await enviar("/api/private/caene/informes/marketing", {})).status,
    ).toBe(404);
  });

  it("sin cuota responde el motor esencial con las notas del área", async () => {
    server.ediciones.geminiModo = "cuota";
    const r = await enviar("/api/private/caene/informes/tecnologico", {});
    expect(r.body.motor).toBe("esencial");
    expect(r.body.informe.hallazgos.length).toBeGreaterThan(0);
    const estado = await llamar("/api/private/caene");
    expect(Object.keys(estado.body.informes).sort()).toEqual([
      "financiero",
      "tecnologico",
    ]);
    expect(estado.body.informes.financiero.actual).toBe(true);
    server.ediciones.geminiModo = "ok";
  });

  it("borra una organización vigilada", async () => {
    const e = await llamar("/api/private/caene");
    for (const v of e.body.vigilados.slice(1))
      await llamar(`/api/private/caene/vigilados/${v.id}`, {
        method: "DELETE",
      });
    const r = await llamar(
      `/api/private/caene/vigilados/${e.body.vigilados[0].id}`,
      { method: "DELETE" },
    );
    expect(r.body.vigilados).toEqual([]);
    expect(r.body.coincidencias).toEqual([]);
  });
});

describe("utilidades CAENE", () => {
  it("semana ISO y domingo en hora de Lima", () => {
    expect(semanaLima(new Date("2026-12-05T12:00:00Z"))).toBe("2026-W49");
    expect(semanaLima(new Date("2027-01-01T12:00:00Z"))).toBe("2026-W53");
    // Domingo 6 de diciembre, 06:59 y 07:00 en Lima.
    expect(tocaInformeDominical(new Date("2026-12-06T11:59:00Z"))).toBe(false);
    expect(tocaInformeDominical(new Date("2026-12-06T12:00:00Z"))).toBe(true);
    expect(tocaInformeDominical(new Date("2026-12-07T12:00:00Z"))).toBe(false);
  });
  it("descarta informes sin hallazgos citados", () => {
    expect(validarInforme("no es json", 3)).toBeNull();
    expect(
      validarInforme(
        JSON.stringify({
          resumen: "x",
          hallazgos: [{ texto: "a", fuentes: [9] }],
        }),
        3,
      ),
    ).toBeNull();
    const ok = validarInforme(
      "```json\n" +
        JSON.stringify({
          resumen: "r",
          hallazgos: [
            { texto: "a", fuentes: [1] },
            { texto: "b", fuentes: [2] },
          ],
        }) +
        "\n```",
      3,
    );
    expect(ok?.hallazgos.length).toBe(2);
  });
});

describe("normativa de IA", () => {
  it("publica las novedades detectadas y descarta enlaces inválidos", async () => {
    const r = await llamar("/api/public/normativa-ia", {}, false);
    expect(r.status).toBe(200);
    expect(r.body.novedades.map((n: any) => n.titulo)).toEqual(["Aprueban lineamientos de prueba sobre inteligencia artificial"]);
  });
});
