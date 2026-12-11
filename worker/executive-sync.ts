// Sincronización automática de clases (0.13). PRIVADO.
// Lee los archivos «academia/clases/*.md» del repositorio privado con un token de solo lectura y los guarda en D1.
// Solo se descargan los archivos cuyo sha cambió. El contenido nunca se registra en los logs.
import type { Env } from './env';
import { analizarClase } from './executive';

const CARPETA = 'academia/clases';

export interface ResultadoSync {
  estado: 'sin_token' | 'ok' | 'error';
  revisados: number;
  cargados: string[];
  errores: { archivo: string; motivo: string }[];
  momento: string;
}

/** Guarda una clase en D1 como versión vigente (misma lógica que el importador manual). */
export async function guardarClase(env: Env, md: string, ahora = new Date().toISOString()) {
  const v = analizarClase(md);
  if (typeof v === 'string') return v;
  await env.DB.batch([
    env.DB.prepare('UPDATE ea_clase SET vigente = 0 WHERE id = ?1 AND version != ?2').bind(v.id, v.version),
    env.DB.prepare(
      `INSERT INTO ea_clase (id, version, titulo, semana, duracion, markdown, bytes, vigente, importado) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 1, ?8)
       ON CONFLICT(id, version) DO UPDATE SET titulo = excluded.titulo, semana = excluded.semana, duracion = excluded.duracion,
         markdown = excluded.markdown, bytes = excluded.bytes, vigente = 1, importado = excluded.importado`,
    ).bind(v.id, v.version, v.titulo, v.semana, v.duracion, md, new TextEncoder().encode(md).length, ahora),
  ]);
  return v;
}

export async function sincronizarClases(env: Env): Promise<ResultadoSync> {
  const momento = new Date().toISOString();
  const r: ResultadoSync = { estado: 'ok', revisados: 0, cargados: [], errores: [], momento };
  if (!env.GH_PRIVADO_TOKEN) return { ...r, estado: 'sin_token' };
  const api = env.GITHUB_API ?? 'https://api.github.com';
  const repo = env.CLASES_REPO ?? 'roberthmatosescobar/stark-os-privado';
  const cab = { Authorization: `Bearer ${env.GH_PRIVADO_TOKEN}`, 'User-Agent': 'stark-os', 'X-GitHub-Api-Version': '2022-11-28' };
  try {
    const res = await fetch(`${api}/repos/${repo}/contents/${CARPETA}`, { headers: { ...cab, Accept: 'application/vnd.github+json' } });
    if (!res.ok) throw new Error(res.status === 404 ? 'No encontré la carpeta de clases o el token no tiene acceso.' : `GitHub respondió ${res.status}.`);
    const lista = ((await res.json()) as { name: string; path: string; sha: string; type: string }[]).filter((f) => f.type === 'file' && /\.md$/i.test(f.name));
    const previos = await env.DB.prepare('SELECT archivo, sha FROM ea_fuente').all<{ archivo: string; sha: string }>();
    const conocido = new Map(previos.results.map((p) => [p.archivo, p.sha]));
    for (const f of lista) {
      r.revisados++;
      if (conocido.get(f.path) === f.sha) continue;
      const raw = await fetch(`${api}/repos/${repo}/contents/${f.path.split('/').map(encodeURIComponent).join('/')}`, {
        headers: { ...cab, Accept: 'application/vnd.github.raw' },
      });
      let resultado = 'ok';
      let id: string | null = null;
      let version: string | null = null;
      if (!raw.ok) resultado = `GitHub respondió ${raw.status}.`;
      else {
        const v = await guardarClase(env, (await raw.text()).replace(/\r\n?/g, '\n'), momento);
        if (typeof v === 'string') resultado = v;
        else ((id = v.id), (version = v.version), r.cargados.push(`${v.id} v${v.version}`));
      }
      if (resultado !== 'ok') r.errores.push({ archivo: f.name, motivo: resultado });
      await env.DB.prepare(
        `INSERT INTO ea_fuente (archivo, sha, clase_id, version, resultado, actualizado) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
         ON CONFLICT(archivo) DO UPDATE SET sha = excluded.sha, clase_id = excluded.clase_id, version = excluded.version,
           resultado = excluded.resultado, actualizado = excluded.actualizado`,
      )
        .bind(f.path, resultado === 'ok' ? f.sha : `error:${f.sha}`, id, version, resultado, momento)
        .run();
    }
  } catch (e) {
    r.estado = 'error';
    r.errores.push({ archivo: CARPETA, motivo: e instanceof Error ? e.message : 'error' });
  }
  await env.DB.prepare(
    `INSERT INTO sistema_estado (clave, valor, actualizado) VALUES ('clases_sync', ?1, ?2)
     ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor, actualizado = excluded.actualizado`,
  )
    .bind(JSON.stringify(r), momento)
    .run();
  return r;
}

export async function estadoSync(env: Env): Promise<ResultadoSync | null> {
  const f = await env.DB.prepare("SELECT valor FROM sistema_estado WHERE clave = 'clases_sync'").first<{ valor: string }>();
  return f ? (JSON.parse(f.valor) as ResultadoSync) : null;
}
