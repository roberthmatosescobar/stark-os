import type { Env } from './env';
import { handleAuth } from './auth/routes';
import { getSession } from './auth/session';
import { error, json } from './http/headers';
import { dispararEdicion, rutasInteligencia, sincronizar } from './inteligencia';
import { rutasAcademia, rutasGuardados, rutasSeguimientos } from './seguimientos';
import { rutasJarvis } from './jarvis';
import { rutasConectado } from './conectado';
import { rutasIdeas } from './ideas';
import { rutasBiblioteca } from './biblioteca';
import { informesDominicales, rutasCaene, rutasCaenePublicas } from './caene';
import { ejecutarMotor, estadoMotor, rutasAvisos } from './avisos';
import { rutasPomodoro } from './pomodoro';
import { rutasExecutive } from './executive';
import { rutasAula } from './aula';
import { sincronizarClases } from './executive-sync';
import { rutaTelegram } from './telegram';
import { rutasVoz } from './voz';
import { rutasIaLab } from './ia-lab';
import { rutasReactor } from './reactor';
import { rutasArgos } from './argos';
import { rutasArgosMail } from './argos-mail';
import { motorArgosBot, rutaArgosTelegram } from './argos-bot';
import { rutaReactorTelegram } from './reactor-foto';
import { moverAlAlmacen } from './argos-almacen';
import { accionesExpo, avisosExpo, rutasExpo } from './expo';
import { rutaExpoTelegram } from './expo-bot';
import { rutasIndicePublico } from './expo-indice';
import { avisoBriefing, rutaCalendario, rutasRitmo } from './ritmo';
import { analizarCompromisos } from './argos-compromisos';
import { avisoFrescura } from './argos-frescura';
import { avisoMark, rutasMark } from './mark';
import { avisoCierre, rutasCaptura } from './captura';
import { rutasCasos } from './casos';
import { rutasRadar } from './radar';
import { rutasConsejo } from './consejo';
import { rutasCaeneIa } from './caene-ia';
import { rutasSimulador } from './simulador';
import { rutasMapa } from './mapa';
import { rutasEscalera } from './escalera';
import { avisoRevisionSemanal, rutasRevision } from './revision';
import { pregenerarAudios, rutasIngles, sincronizarIngles } from './ingles';
import { avisosIngles, resumenSemanalAuto } from './ingles-extra';
import { resumenChronosAuto, rutasChronos, sincronizarChronos } from './chronos';
import { relojDePruebas } from './lib/reloj';

async function handlePublic(request: Request, env: Env, ctx: ExecutionContext, path: string): Promise<Response> {
  if (request.method !== 'GET') return error(405, 'method_not_allowed', 'public', 'Método no permitido.');
  if (path === '/api/public/health') {
    // ?d1=1 comprueba también la base (una lectura mínima) y dice si falla por el límite diario del plan gratuito.
    if (new URL(request.url).searchParams.get('d1') === '1') {
      let d1 = 'ok';
      try {
        await env.DB.prepare('SELECT 1').first();
      } catch (err) {
        const m = err instanceof Error ? err.message : '';
        d1 = /limit|exceed|quota|daily/i.test(m) ? `limite: ${m.replace(/[^\w .:,()-]/g, '').slice(0, 160)}` : 'error';
      }
      return json({ ok: true, version: env.APP_VERSION, time: new Date().toISOString(), d1 }, { surface: 'public' });
    }
    return json({ ok: true, version: env.APP_VERSION, time: new Date().toISOString() }, { surface: 'public' });
  }
  if (path === '/api/public/motor') return estadoMotor(env);
  if (path === '/api/public/fixture') {
    const row = await env.DB.prepare('SELECT id, title, summary, category FROM fixture_public LIMIT 1').first();
    // Serializador explícito: solo campos públicos.
    return json({ ok: true, fixture: true, item: row }, { surface: 'public' });
  }
  const inteligencia = await rutasInteligencia(request, env, ctx, path);
  if (inteligencia) return inteligencia;
  const caene = await rutasCaenePublicas(env, path);
  if (caene) return caene;
  const biblio = await rutasBiblioteca(request, env, ctx, path);
  if (biblio) return biblio;
  return error(404, 'not_found', 'public', 'Ruta no encontrada.');
}

async function handlePrivate(request: Request, env: Env, path: string): Promise<Response> {
  const session = await getSession(request, env);
  if (!session) return error(401, 'unauthenticated', 'private', 'Necesitas iniciar sesión con tu passkey.');
  const seguimientos =
    (await rutasSeguimientos(request, env, path)) ??
    (await rutasGuardados(request, env, path)) ??
    (await rutasAcademia(request, env, path)) ??
    (await rutasJarvis(request, env, path)) ??
    (await rutasCaene(request, env, path)) ??
    (await rutasConectado(request, env, path)) ??
    (await rutasIdeas(request, env, path)) ??
    (await rutasAvisos(request, env, path)) ??
    (await rutasPomodoro(request, env, path)) ??
    (await rutasExecutive(request, env, path)) ??
    (await rutasAula(request, env, path)) ??
    (await rutasVoz(request, env, path)) ??
    (await rutasIaLab(request, env, path)) ??
    (await rutasReactor(request, env, path)) ??
    (await rutasIngles(request, env, path)) ??
    (await rutasChronos(request, env, path)) ??
    (await rutasArgos(request, env, path)) ??
    (await rutasRadar(request, env, path)) ??
    (await rutasConsejo(request, env, path)) ??
    (await rutasCaeneIa(request, env, path)) ??
    (await rutasSimulador(request, env, path)) ??
    (await rutasMapa(request, env, path)) ??
    (await rutasEscalera(request, env, path)) ??
    (await rutasExpo(request, env, path)) ??
    (await rutasRitmo(request, env, path)) ??
    (await rutasMark(request, env, path)) ??
    (await rutasCaptura(request, env, path)) ??
    (await rutasCasos(request, env, path)) ??
    (await rutasRevision(request, env, path));
  if (seguimientos) return seguimientos;
  if (request.method !== 'GET') return error(405, 'method_not_allowed', 'private', 'Método no permitido.');
  if (path === '/api/private/whoami') {
    const keys = await env.DB.prepare('SELECT COUNT(*) AS n FROM passkey_credential').first<{ n: number }>();
    const codes = await env.DB.prepare('SELECT COUNT(*) AS n FROM recovery_code WHERE used_at IS NULL').first<{ n: number }>();
    return json(
      {
        ok: true,
        owner: 'propietario',
        session: {
          createdAt: session.createdAt,
          expiresAt: session.expiresAt,
          method: session.method,
        },
        passkeys: keys?.n ?? 0,
        recoveryCodesLeft: codes?.n ?? 0,
      },
      { surface: 'private' },
    );
  }
  if (path === '/api/private/fixture') {
    const row = await env.DB.prepare('SELECT id, note FROM fixture_private LIMIT 1').first();
    return json({ ok: true, fixture: true, item: row }, { surface: 'private' });
  }
  return error(404, 'not_found', 'private', 'Ruta no encontrada.');
}

const CRON_SINCRONIZAR = '*/30 * * * *';
const CRON_MOTOR = '* * * * *';

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    relojDePruebas(env);
    const path = new URL(request.url).pathname;
    try {
      if (path.startsWith('/api/public/')) return await handlePublic(request, env, ctx, path);
      if (path.startsWith('/api/private/')) return await handlePrivate(request, env, path);
      if (path.startsWith('/api/auth/')) return await handleAuth(request, env, path);
      if (path === '/api/telegram') return await rutaTelegram(request, env);
      if (path === '/api/argos-telegram') return await rutaArgosTelegram(request, env);
      if (path === '/api/reactor-telegram') return await rutaReactorTelegram(request, env);
      if (path === '/api/expo-telegram') return await rutaExpoTelegram(request, env, accionesExpo(env));
      if (path.startsWith('/api/indice/')) return await rutasIndicePublico(request, env, path);
      if (path.startsWith('/api/calendario/')) return await rutaCalendario(request, env, path);
      if (path.startsWith('/api/argos-mail/')) return (await rutasArgosMail(request, env, path))!;
      if (path.startsWith('/api/')) return error(404, 'not_found', 'public', 'Ruta no encontrada.');
      return env.ASSETS.fetch(request);
    } catch (err) {
      console.error(
        JSON.stringify({
          level: 'error',
          path,
          message: err instanceof Error ? err.message : 'unknown',
        }),
      );
      return error(500, 'internal_error', path.startsWith('/api/public/') ? 'public' : 'private', 'Error interno.');
    }
  },

  // «* * * * *»: motor de avisos (ARC y Academia). «*/30»: revisa si hay edición nueva y la pasa a D1 (y el domingo
  // prepara los informes CAENE). Los otros dos lanzan las seis ediciones (ver wrangler.jsonc).
  async scheduled(controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    relojDePruebas(env);
    if (controller.cron === CRON_MOTOR) {
      // La mudanza de PDF corre aparte: si la base principal está llena, los otros pasos fallan, y justo esta libera espacio.
      ctx.waitUntil(
        moverAlAlmacen(env).catch((err) =>
          console.error(JSON.stringify({ level: 'error', evento: 'mudanza_pdf', detalle: err instanceof Error ? err.message : 'error' })),
        ),
      );
      ctx.waitUntil(
        ejecutarMotor(env)
          .then(() => avisosIngles(env))
          .then(() => motorArgosBot(env))
          .then(() => undefined)
          .catch((err) =>
            console.error(JSON.stringify({ level: 'error', evento: 'motor_avisos', detalle: err instanceof Error ? err.message : 'error' })),
          ),
      );
    } else if (controller.cron === CRON_SINCRONIZAR) {
      // Cada tarea corre aunque la anterior falle (antes, un fallo en las noticias saltaba Chronos, clases y resúmenes).
      const tareas: [string, () => Promise<unknown>][] = [
        ['edicion', () => sincronizar(env)],
        ['informes_caene', () => informesDominicales(env)],
        ['clases', () => sincronizarClases(env)],
        ['ingles', () => sincronizarIngles(env)],
        ['chronos', () => sincronizarChronos(env)],
        ['chronos_resumen', () => resumenChronosAuto(env)],
        ['audios', () => pregenerarAudios(env)],
        ['resumen_semanal', () => resumenSemanalAuto(env)],
        ['revision_semanal', () => avisoRevisionSemanal(env)],
        ['expo', () => avisosExpo(env)],
        ['ritmo', () => avisoBriefing(env)],
        ['cierre', () => avisoCierre(env)],
        ['mark', () => avisoMark(env)],
        ['compromisos', () => analizarCompromisos(env)],
        ['frescura', () => avisoFrescura(env)],
      ];
      ctx.waitUntil(
        (async () => {
          for (const [evento, tarea] of tareas)
            await tarea().catch((err) => console.error(JSON.stringify({ level: 'warn', evento: `cron_${evento}`, detalle: err instanceof Error ? err.message : 'error' })));
        })(),
      );
    } else ctx.waitUntil(dispararEdicion(env).then(() => undefined));
  },
} satisfies ExportedHandler<Env>;
