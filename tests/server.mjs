// Levanta `wrangler dev` con una base D1 local y temporal, solo para pruebas.
// El código de alta es un FIXTURE de prueba; el real vive solo en los secretos del despliegue.
import { spawn, execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const TEST_ENROLL_CODE = 'fixture-alta-0001-prueba';
// Bot y chat de prueba (FIXTURES): los reales viven solo en los secretos del despliegue.
export const TEST_TELEGRAM_TOKEN = 'fixture-bot-0001:prueba';
export const TEST_TELEGRAM_CHAT = '424242';
// ARGOS Mail y bot de ARGOS (FIXTURES de prueba).
export const TEST_ARGOS_MAIL_TOKEN = 'fixture-argos-mail-0001-prueba-larga-de-32';
export const TEST_ARGOS_BOT_TOKEN = 'fixture-argos-bot-0001:prueba';
export const TEST_ARGOS_CHAT = '515151';
export const TEST_REACTOR_BOT_TOKEN = 'fixture-reactor-bot-0001:prueba';
export const TEST_EXPO_BOT_TOKEN = 'fixture-expo-bot-0001:prueba';

// Edición de prueba (extracto real y público de una edición de STARK OS) servida como si fuera GitHub.
const EDICION_TEXTO = readFileSync(new URL('./fixtures/edicion.json', import.meta.url), 'utf8');
// Biblioteca de prueba (copia real de una semana generada por ingesta/biblioteca.mjs).
const BIBLIOTECA_TEXTO = readFileSync(new URL('./fixtures/biblioteca.json', import.meta.url), 'utf8');
// Imagen de prueba (degradado generado para STARK OS) para el proxy de imágenes.
export const IMAGEN_PRUEBA = readFileSync(new URL('./fixtures/imagen.jpg', import.meta.url));

function servirEdiciones(port) {
  const fixture = JSON.parse(EDICION_TEXTO.replaceAll('PUERTO', String(port)));
  // La edición de prueba siempre es «reciente» (los informes CAENE y los seguimientos miran los últimos 7 días):
  // la fecha de la edición y las de sus notas se corren juntas, conservando las distancias entre ellas.
  const desplazamiento = Date.now() - 3_600_000 - Date.parse(fixture.generado);
  fixture.generado = new Date(Date.parse(fixture.generado) + desplazamiento).toISOString();
  for (const a of fixture.articulos) if (a.publicado) a.publicado = new Date(Date.parse(a.publicado) + desplazamiento).toISOString();
  const estado = {
    respuesta: fixture,
    consultas: 0,
    fixture,
    imagenes: 0,
    disparos: [],
    gemini: [],
    geminiModo: 'ok',
    telegram: [],
    telegramModo: 'ok',
    // Lectura de fotos de REACTOR (0.44): lo que "lee" el modelo de visión simulado.
    vision: [],
    visionTexto: '',
    visionModo: 'ok',
    ntfy: [],
    clases: [],
    ingles: [],
    tts: [],
    diccionario: [],
    chronos: [],
    // Textos completos (lector 0.32): carpetas chronos/textos/<ID> y sus archivos.
    textosDirs: [],
    textos: [],
    openlibrary: [],
    whisper: [],
    whisperTexto: 'Bueno, mi propuesta es aprobar el piloto. Este, o sea, tenemos tres razones, ¿no?',
    whisperModo: 'ok',
    llm: [],
    llmModo: 'ok',
  };
  const srv = createServer((req, res) => {
    if (req.url === '/biblioteca.json') {
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(BIBLIOTECA_TEXTO);
      return;
    }
    if (req.url === '/img.jpg') {
      estado.imagenes++;
      res.writeHead(200, { 'Content-Type': 'image/jpeg' }).end(IMAGEN_PRUEBA);
      return;
    }
    if (req.url === '/falsa.html') {
      res.writeHead(200, { 'Content-Type': 'text/html' }).end('<script>alert(1)</script>'.repeat(50));
      return;
    }
    if (req.method === 'POST' && req.url?.startsWith('/v1beta/models/')) {
      let cuerpo = '';
      req
        .on('data', (d) => (cuerpo += d))
        .on('end', () => {
          estado.gemini.push({
            url: req.url,
            key: req.headers['x-goog-api-key'],
            cuerpo: JSON.parse(cuerpo || '{}'),
          });
          if (estado.geminiModo === 'cuota') return res.writeHead(429).end('{}');
          // Conversación, cierre y diccionario de inglés: respuestas fijas en JSON.
          const textoPrompt = JSON.parse(cuerpo || '{}')?.contents?.[0]?.parts?.[0]?.text ?? '';
          const fijo = (obj) =>
            res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(obj) }] } }] }));
          if (textoPrompt.startsWith('STARK-ENGLISH-CONVERSACION')) return fijo({ respuesta: 'Nice to meet you, Roberth. Where are you from?', terminado: false });
          if (textoPrompt.startsWith('STARK-ENGLISH-CIERRE'))
            return fijo({
              bien: 'Te presentaste con frases completas.',
              objetivo_cumplido: true,
              errores: [{ dijiste: 'I from Lima', mejor: "I'm from Lima.", por_que: 'Falta el verbo to be.' }],
              frases_utiles: [{ en: 'What do you do?', es: '¿A qué te dedicas?' }],
              siguiente: 'Haz una pregunta de vuelta.',
            });
          if (textoPrompt.startsWith('STARK-ENGLISH-SEMANA')) return fijo({ texto: 'Semana medida: estudiaste lo que indican tus cifras.', foco: 'Dale más tiempo a escuchar.' });
          if (textoPrompt.startsWith('STARK-ENGLISH-DICCIONARIO')) return fijo({ es: 'billetera, cartera' });
          // Corrección de inglés: JSON con marcas (autocorrección) y versión corregida.
          if ((JSON.parse(cuerpo || '{}')?.contents?.[0]?.parts?.[0]?.text ?? '').startsWith('STARK-ENGLISH-CORRECCION'))
            return res.writeHead(200, { 'Content-Type': 'application/json' }).end(
              JSON.stringify({
                candidates: [
                  {
                    content: {
                      parts: [
                        {
                          text: JSON.stringify({
                            bien: 'Usaste I am y from.',
                            marcas: [{ fragmento: 'I from Lima', tipo: 'gramatica', pista: 'Falta el verbo to be.' }],
                            corregido: "Hello, I'm Roberth. I'm from Lima.",
                            explicacion: 'En inglés el verbo to be no se omite.',
                            siguiente: 'Repite usando I am en cada frase.',
                          }),
                        },
                      ],
                    },
                  },
                ],
              }),
            );
          // EXPO: borradores de marca personal y estructura de charla.
          if (textoPrompt.startsWith('STARK-EXPO-POST')) {
            const texto =
              estado.geminiModo === 'expo_cade'
                ? 'Esta semana CADE organizó un evento y vale la pena mirarlo, porque la conversación sobre inteligencia artificial cambió de tono, ya no se trata de probar herramientas sino de rediseñar procesos con datos ordenados y con dueños claros, y eso exige liderazgo antes que tecnología. ¿Qué proceso medirías primero?'
                : 'Lo más importante de IA de esta semana no fue un lanzamiento, fue un cambio de conversación, las empresas que avanzan ya no hablan de herramientas sino de procesos, de datos ordenados y de dueños claros, y eso se nota en las noticias que leí estos días, desde la adopción en banca hasta los nuevos marcos de gobernanza, que piden a los directorios entender riesgos antes de escalar, mi lectura es simple, la ventaja no estará en quien compre primero sino en quien ordene primero su casa. ¿Qué proceso de tu organización ordenarías antes de automatizarlo?\n\n#IA #Liderazgo';
            return res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ candidates: [{ content: { parts: [{ text: texto }] } }] }));
          }
          const expoJson = {
            'STARK-CALIDAD': { criterios: [
              { nombre: 'Gancho claro', ok: true, nota: 'La primera línea engancha.' },
              { nombre: 'Una sola idea central', ok: true, nota: 'Una idea.' },
              { nombre: 'Evidencia o experiencia propia', ok: false, nota: 'Falta un dato o caso.' },
              { nombre: 'Opinión marcada como opinión', ok: true, nota: 'Bien.' },
              { nombre: 'Inventado', ok: true, nota: 'Se descarta.' },
            ], resumen: 'Buen gancho; falta evidencia.' },
            'STARK-SIMPREG': { preguntas: [
              { texto: '¿Cuánto cuesta implementar esto en una empresa mediana de prueba?', tipo: 'costo' },
              { texto: '¿Qué pasa con los datos personales de mis clientes sintéticos?', tipo: 'riesgo' },
              { texto: 'corta', tipo: 'x' },
              { texto: '¿Cuánto cuesta implementar esto en una empresa mediana de prueba?', tipo: 'costo' },
            ] },
            'STARK-SIMEVAL': { puntajes: { directo: 3, evidencia: 2, limites: 4, claridad: 3, mensaje: 2 }, comentario: 'Respondes directo; falta un caso propio.', mejor: 'Depende del proceso. En nuestro caso [dato a completar].', seguimiento: '¿Y si no tengo datos ordenados?' },
            'STARK-CONSEJO': { lecturas: [
              { mentor: 'mollick', marco: 'La frontera irregular', lectura: 'Prueba la herramienta en tres tareas reales antes de decidir; lo que funcione en una no garantiza la otra.', pregunta: '¿Qué probaste esta semana?', fuente: 'coint' },
              { mentor: 'ng', marco: 'Pilotos que ganan impulso', lectura: 'Elige un piloto pequeño con resultado visible en pocos meses para ganar apoyo de los socios.', pregunta: '¿Cuál es el piloto?', fuente: 'playbook' },
              { mentor: 'inventado', marco: 'Nada', lectura: 'Este mentor no existe y debe descartarse por completo.', pregunta: '', fuente: 'x' },
              { mentor: 'clark', marco: 'Marco que no existe', lectura: 'Un marco que no es de la lista y debe descartarse siempre.', pregunta: '', fuente: 'lg' },
              { mentor: 'agrawal', marco: 'Anatomía de una decisión', lectura: 'La fuente no es suya y por eso esta lectura se descarta aunque el marco exista.', pregunta: '', fuente: 'coint' },
            ], coinciden: 'Empezar pequeño y medir.', difieren: 'Cuánto explorar antes de decidir.', siguiente_paso: 'Medir una tarea esta semana.' },
            'STARK-RADAR': { temas: [{ tema: 'Retorno de la IA', ids: [1, 2] }, { tema: 'Primeros pasos', ids: [3, 999] }] },
            'STARK-CAPTURA': { items: [{ tipo: 'pendiente', titulo: 'Llamar al gremio de prueba', frente: 'red', cuando: '2030-01-07T10:00' }] },
            'STARK-CIERRE': { items: [
              { tipo: 'logro', titulo: 'Di una clase de prueba', frente: 'escenario', cuando: null },
              { tipo: 'pendiente', titulo: 'Enviar el resumen de prueba', frente: 'trayectoria', cuando: '2030-01-08T09:00' },
              { tipo: 'desconocido', titulo: 'Se descarta', frente: 'x', cuando: null },
            ] },
            'STARK-EXPO-ENCUESTA': { preguntas: [
              { texto: 'Sector de tu empresa', tipo: 'opcion', dimension: 'Perfil', opciones: ['Minería', 'Banca', 'Retail'] },
              { texto: 'Cargo', tipo: 'opcion', dimension: 'Perfil', opciones: ['Gerencia', 'Dirección'] },
              { texto: 'Mi empresa tiene una estrategia de IA aprobada', tipo: 'escala', dimension: 'Estrategia', opciones: [] },
              { texto: 'Usamos IA en procesos clave', tipo: 'escala', dimension: 'Uso actual', opciones: [] },
              { texto: 'Tenemos reglas claras sobre el uso de IA', tipo: 'escala', dimension: 'Gobernanza', opciones: [] },
              { texto: '¿Cuál es tu principal barrera?', tipo: 'texto', dimension: 'Barreras', opciones: [] },
            ] },
            'STARK-EXPO-PERFIL': { titulares: ['Ayudo a líderes a llevar la IA del chat a los resultados del negocio', 'IA aplicada a los negocios para gerentes que deciden', 'Transformación empresarial con IA, con criterio y gobernanza'], acerca: 'Trabajo con líderes de empresa que quieren pasar de probar herramientas a rediseñar procesos con inteligencia artificial, con datos ordenados, dueños claros y reglas de uso que protejan a la organización. Cofundé una organización educativa y desde ahí conecto a jóvenes y ejecutivos con lo que está cambiando en la gestión. Si lideras un equipo y quieres conversar sobre cómo empezar, escríbeme.', destacados: ['Tu charla insignia', 'El post con más conversación', 'Tu newsletter mensual'] },
            'STARK-EXPO-CARRUSEL': { diapositivas: [
              { titulo: 'La ventaja es ordenar primero', texto: 'Quien ordena sus procesos antes de automatizar avanza más rápido que quien compra primero.' },
              { titulo: 'Las herramientas no bastan', texto: 'Sin datos ordenados y dueños claros, ningún asistente mueve la aguja.' },
              { titulo: 'Gobernanza antes de escalar', texto: 'Los directorios necesitan entender los riesgos antes de crecer.' },
              { titulo: 'Mi lectura', texto: 'Ordena tu casa y luego automatiza. ¿Qué proceso ordenarías primero?' },
            ] },
          };
          for (const [prefijo, cuerpo] of Object.entries(expoJson))
            if (textoPrompt.startsWith(prefijo))
              return res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(cuerpo) }] } }] }));
          // Compromisos de ARGOS: una buena, una con cita inventada, una con fecha que el correo no dice y una fuera de rango.
          // Preguntas libres de ARGOS: el plan según la pregunta; la redacción sin cifras, o con una inventada si se pide.
          if (textoPrompt.startsWith('STARK-ARGOS-PREGUNTA-PLAN')) {
            const p = textoPrompt.split('Pregunta: ').pop();
            if (/contrato/.test(p)) return fijo({ consultas: [{ h: 'documentos', a: { consulta: 'contrato Sintética Dos' } }] });
            if (/pendiente/.test(p)) return fijo({ consultas: [{ h: 'pendientes', a: { persona: p.includes('Nadie') ? 'Nadie' : 'Soci' } }] });
            if (/\bOC\b/.test(p)) return fijo({ consultas: [{ h: 'documentos', a: { consulta: 'OC Sintética Dos' } }] });
            if (/SEMANA/.test(p)) return fijo({ consultas: [{ h: 'correos', a: { persona: 'Socio Tres', desde: new Date(Date.now() - 53 * 36e5).toISOString().slice(0, 10) } }] });
            if (/FALLBACK/.test(p)) return fijo({ consultas: [{ h: 'correos', a: { persona: 'Sintética Dos' } }] });
            if (/escribi/.test(p)) return fijo({ consultas: [{ h: 'correos', a: { consulta: 'Sintética Dos', persona: 'Socio Tres' } }] });
            if (/pag[oó]/.test(p)) return fijo({ consultas: [{ h: 'pagos', a: { empresa: 'Sintética Dos' } }], fuera: null });
            if (/m[aá]s a[nñ]os/.test(p)) return fijo({ consultas: [{ h: 'ranking', a: { metrica: 'anios_seguidos', limite: 3 } }], fuera: null });
            if (p.includes('Marca Sintética')) return fijo({ consultas: [{ h: 'facturas', a: { empresa: 'Marca Sintética', limite: 3 } }], fuera: null });
            return fijo({ consultas: [{ h: 'facturas', a: { empresa: 'Sintética Dos', limite: 3 } }], fuera: null });
          }
          if (textoPrompt.startsWith('STARK-ARGOS-PREGUNTA-RESPUESTA')) {
            const texto = textoPrompt.includes('INVENTA') ? 'Facturó S/ 999,999.00 en total.' : 'Según ARGOS, la primera del ranking es la que más años lleva.';
            return res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ candidates: [{ content: { parts: [{ text: texto }] } }] }));
          }
          if (textoPrompt.startsWith('STARK-ARGOS-COMPROMISOS')) {
            const en3 = new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10);
            // El número de correo sale de dónde está la cita (como haría el modelo); las citas inventadas usan el 1.
            const bloques = textoPrompt.split('### CORREO ').slice(1);
            const n = (cita) => {
              const i = bloques.findIndex((b) => b.includes(cita));
              return i >= 0 ? Number(bloques[i].split('\n')[0]) : 1;
            };
            const items = [
              { parte: 'caene', tipo: 'entregable', descripcion: 'Enviar la cotización sintética del taller', fecha: en3, cita: 'envíen la cotización del taller el próximo viernes' },
              { parte: 'caene', tipo: 'cobro', descripcion: 'Cobrar algo inventado', fecha: en3, cita: 'esta frase no está en el correo' },
              { parte: 'contraparte', tipo: 'documento', descripcion: 'Recibir la OC sintética firmada', fecha: en3, cita: 'Les enviaremos la OC firmada' },
              { parte: 'caene', tipo: 'documento', descripcion: 'Enviar el contrato sintético firmado', fecha: null, cita: 'envíen el contrato sintético firmado' },
            ].map((x) => ({ n: n(x.cita), ...x }));
            return fijo({ compromisos: [...items, { n: 9, parte: 'caene', tipo: 'entregable', descripcion: 'Correo que no existe', fecha: null, cita: 'nada de nada aquí' }] });
          }
          if (textoPrompt.startsWith('STARK-EXPO-MEDIO') || textoPrompt.startsWith('STARK-EXPO-FICHA')) {
            const texto = textoPrompt.startsWith('STARK-EXPO-MEDIO')
              ? 'Asunto: Propuesta de columna sobre inteligencia artificial en la gerencia\n\nEstimado equipo, les escribo para proponer una columna sobre cómo las empresas peruanas pueden pasar de probar herramientas a rediseñar procesos con inteligencia artificial, un tema que hoy preocupa a gerentes de todos los sectores. Mi ángulo es práctico, desde la experiencia de liderar equipos. Propongo una columna de unas 700 palabras que puedo entregar en 7 días. Quedo atento.'
              : 'Ejecutivo peruano que ayuda a líderes a llevar la inteligencia artificial del chat a los resultados del negocio. Habla a gerentes y alta dirección. Su charla insignia muestra dónde la IA agrega valor real en una empresa y qué decisiones debe tomar un líder para empezar con orden, datos y reglas claras. Formatos disponibles según la duración que necesite el evento.';
            return res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ candidates: [{ content: { parts: [{ text: texto }] } }] }));
          }
          if (textoPrompt.startsWith('STARK-EXPO-ESTRUCTURA'))
            return res
              .writeHead(200, { 'Content-Type': 'application/json' })
              .end(JSON.stringify({ candidates: [{ content: { parts: [{ text: '1. Apertura con gancho (3 min)\n2. El mito del chat (7 min)\n3. Interacción con el público (5 min)\n4. Cierre con llamado a la acción (5 min)' }] } }] }));
          // Borradores de LinkedIn: uno que respeta las cifras de la fuente y otro que inventa una.
          if (estado.geminiModo === 'post' || estado.geminiModo === 'post_inventado') {
            const texto =
              'Un banco peruano redujo en 40% el tiempo de atención con inteligencia artificial, según Gestión.\n\n' +
              'Lo interesante no es la herramienta, sino el rediseño del proceso que hubo detrás. Sin datos ordenados y sin un dueño del proceso, ningún asistente virtual mueve la aguja.\n\n' +
              (estado.geminiModo === 'post_inventado' ? 'Además, el 87% de los clientes quedó satisfecho.\n\n' : '') +
              '¿Qué proceso de tu organización medirías primero antes de automatizarlo?\n\n#IA #TransformacionDigital';
            return res
              .writeHead(200, { 'Content-Type': 'application/json' })
              .end(JSON.stringify({ candidates: [{ content: { parts: [{ text: texto }] } }] }));
          }
          if (estado.geminiModo === 'informe')
            return res.writeHead(200, { 'Content-Type': 'application/json' }).end(
              JSON.stringify({
                candidates: [
                  {
                    content: {
                      parts: [
                        {
                          text: JSON.stringify({
                            resumen: 'Semana con cambios tributarios y regulatorios relevantes [1].',
                            hallazgos: [
                              {
                                texto: 'La recaudación creció.',
                                fuentes: [1],
                              },
                              {
                                texto: 'Indecopi ajusta multas.',
                                fuentes: [2, 99],
                              },
                              {
                                texto: 'Cita fuera de rango.',
                                fuentes: [99],
                              },
                            ],
                            oportunidades: [{ texto: 'Fondos abiertos.', fuentes: [3] }],
                            riesgos: [],
                            propuestas: [
                              {
                                titulo: 'Taller de cumplimiento',
                                detalle: 'Organizar un taller.',
                                fuentes: [2],
                              },
                            ],
                          }),
                        },
                      ],
                    },
                  },
                ],
              }),
            );
          res.writeHead(200, { 'Content-Type': 'application/json' }).end(
            JSON.stringify({
              candidates: [
                {
                  content: {
                    parts: [{ text: 'Respuesta de prueba basada en la nota [1].' }],
                  },
                },
              ],
            }),
          );
        });
      return;
    }
    // Telegram simulado: registra cada llamada al bot y responde como la API real.
    if (req.method === 'POST' && req.url?.startsWith('/bot')) {
      let cuerpo = '';
      req
        .on('data', (d) => (cuerpo += d))
        .on('end', () => {
          const metodo = req.url.split('/').pop();
          let datos;
          try {
            datos = JSON.parse(cuerpo || '{}');
          } catch {
            // Archivo enviado (multipart): se anota el nombre del documento.
            datos = { multipart: true, archivo: (cuerpo.match(/filename="([^"]+)"/) || [])[1] ?? null, bytes: cuerpo.length };
          }
          estado.telegram.push({ url: req.url, metodo, cuerpo: datos });
          if (estado.telegramModo === 'error') return res.writeHead(502).end('{}');
          res
            .writeHead(200, { 'Content-Type': 'application/json' })
            .end(
              JSON.stringify({
                ok: true,
                result:
                  metodo === 'sendMessage'
                    ? { message_id: estado.telegram.length }
                    : metodo === 'getFile'
                      ? { file_id: JSON.parse(cuerpo || '{}').file_id, file_path: 'photos/file_1.jpg', file_size: 4 }
                      : true,
              }),
            );
        });
      return;
    }
    // Descarga de archivos de Telegram simulada: bytes de una imagen JPEG ficticia.
    if (req.method === 'GET' && req.url?.startsWith('/file/bot')) {
      return res.writeHead(200, { 'Content-Type': 'image/jpeg' }).end(Buffer.from([0xff, 0xd8, 0xff, 0xd9]));
    }
    // Modelo de visión simulado (REACTOR · pagos desde una foto).
    if (req.method === 'POST' && req.url === '/vision') {
      let cuerpo = '';
      req
        .on('data', (d) => (cuerpo += d))
        .on('end', () => {
          estado.vision.push(JSON.parse(cuerpo || '{}'));
          if (estado.visionModo === 'cuota') return res.writeHead(429).end('{}');
          res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ response: estado.visionTexto }));
        });
      return;
    }
    // Repositorio privado de clases simulado (API de contenidos de GitHub).
    if (req.method === 'GET' && req.url?.startsWith('/repos/') && req.url.includes('/contents/')) {
      if (req.headers.authorization !== 'Bearer token-privado-de-prueba') return res.writeHead(401).end('{}');
      const ruta = decodeURIComponent(req.url.split('/contents/')[1].split('?')[0]);
      if (ruta === 'academia/ingles')
        return res
          .writeHead(200, { 'Content-Type': 'application/json' })
          .end(JSON.stringify(estado.ingles.map((c) => ({ name: c.path.split('/').pop(), path: c.path, sha: c.sha, type: 'file' }))));
      if (ruta === 'chronos/libros')
        return res
          .writeHead(200, { 'Content-Type': 'application/json' })
          .end(JSON.stringify(estado.chronos.map((c) => ({ name: c.path.split('/').pop(), path: c.path, sha: c.sha, type: 'file' }))));
      if (ruta === 'chronos/textos')
        return estado.textosDirs.length
          ? res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(estado.textosDirs.map((d) => ({ name: d.path.split('/').pop(), path: d.path, sha: d.sha, type: 'dir' }))))
          : res.writeHead(404).end('{}');
      if (ruta === 'academia/clases')
        return res
          .writeHead(200, { 'Content-Type': 'application/json' })
          .end(JSON.stringify(estado.clases.map((c) => ({ name: c.path.split('/').pop(), path: c.path, sha: c.sha, type: 'file' }))));
      const c = [...estado.clases, ...estado.ingles, ...estado.chronos, ...estado.textos].find((x) => x.path === ruta);
      return c ? res.writeHead(200, { 'Content-Type': 'text/plain' }).end(c.contenido) : res.writeHead(404).end('{}');
    }
    // Whisper simulado (laboratorio de voz): devuelve un texto fijo y registra el tamaño del audio recibido.
    if (req.method === 'POST' && req.url === '/whisper') {
      let cuerpo = '';
      req
        .on('data', (d) => (cuerpo += d))
        .on('end', () => {
          const d = JSON.parse(cuerpo || '{}');
          estado.whisper.push({ language: d.language, bytes: Math.floor(((d.audio ?? '').length * 3) / 4) });
          if (estado.whisperModo === 'cuota') return res.writeHead(429).end('{}');
          res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ text: estado.whisperTexto, ...(estado.whisperSegmentos ? { segments: estado.whisperSegmentos } : {}) }));
        });
      return;
    }
    // Modelo de lenguaje simulado (JARVIS en Chronos): responde citando el primer fragmento y guarda lo que recibió.
    if (req.method === 'POST' && req.url === '/llm') {
      let cuerpo = '';
      req
        .on('data', (d) => (cuerpo += d))
        .on('end', () => {
          const d = JSON.parse(cuerpo || '{}');
          estado.llm.push(d);
          if (estado.llmModo === 'cuota') return res.writeHead(429).end('{}');
          res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ response: 'Según la ficha, la idea central es la del fragmento [1].' }));
        });
      return;
    }
    // Wikcionario y Wikipedia simulados (ficha de consulta del lector).
    if (req.method === 'GET' && req.url.startsWith('/wikcionario/api.php')) {
      const pagina = new URL(req.url, 'http://x').searchParams.get('page');
      const json = (o) => res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(o));
      const wiki = {
        todos: '== {{lengua|es}} ==\n=== Forma flexiva ===\n==== {{forma adjetivo|es}} ====\n;1: {{f.adj2|todo|masculino plural}}.\n',
        todo: "== {{lengua|es}} ==\n{{pron-graf}}\n=== Etimología ===\n{{etimología|la|totus|todo entero}}.\n=== {{adjetivo indefinido|es}} ===\n;1 {{csem|cantidad}}: Que se toma [[entero]] o en su [[totalidad|conjunto]].\n;2: Usado para ''intensificar''.<ref>Fuente</ref>\n=== Traducciones ===\n{{t|en|a1=all}}\n== {{lengua|pt}} ==\n=== {{adjetivo|pt}} ===\n;1: Inteiro.\n",
      }[pagina];
      return wiki ? json({ parse: { title: pagina, wikitext: wiki } }) : json({ error: { code: 'missingtitle' } });
    }
    if (req.method === 'GET' && req.url.startsWith('/wikipedia/page/summary/')) {
      const t = decodeURIComponent(req.url.split('/page/summary/')[1].split('?')[0]);
      if (t === 'Galileo_Galilei')
        return res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ type: 'standard', title: 'Galileo Galilei', extract: 'Astrónomo sintético de prueba.', content_urls: { mobile: { page: 'https://es.m.wikipedia.org/wiki/Galileo_Galilei' } } }));
      return res.writeHead(404).end('{}');
    }
    // Open Library simulado (ISBN, autor y portada).
    if (req.method === 'GET' && req.url.startsWith('/openlibrary/')) {
      estado.openlibrary.push(req.url);
      const json = (o, st = 200) => res.writeHead(st, { 'Content-Type': 'application/json' }).end(JSON.stringify(o));
      if (req.url === '/openlibrary/isbn/9780000000002.json')
        return json({ title: 'Libro de prueba', number_of_pages: 240, publishers: ['Editorial Prueba'], publish_date: '2020', authors: [{ key: '/authors/OL1A' }] });
      if (req.url === '/openlibrary/authors/OL1A.json') return json({ name: 'Autora de Prueba' });
      // Búsqueda de obras (libros mencionados): un título sintético conocido; el resto, sin resultados.
      if (req.url.startsWith('/openlibrary/search.json')) {
        const q = new URL(req.url, 'http://x').searchParams;
        if ((q.get('title') ?? '').startsWith('Obra sintética conocida'))
          return json({ docs: [{ key: '/works/OL123W', title: 'Known Synthetic Work', author_name: ['Autora Real Sintética'], first_publish_year: 1999, publisher: ['Editorial Uno'], editions: { docs: [{ title: 'Obra sintética conocida', publisher: ['Editorial en español'], isbn: ['9780000000002'] }] } }] });
        return json({ docs: [] });
      }
      if (req.url.startsWith('/openlibrary/covers/b/isbn/9780000000002-L.jpg'))
        return res.writeHead(200, { 'Content-Type': 'image/jpeg' }).end(Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(2000, 7)]));
      return json({ error: 'notfound' }, 404);
    }
    // Diccionario simulado (formato de Free Dictionary API).
    if (req.method === 'GET' && req.url.startsWith('/diccionario/api/v2/entries/en/')) {
      const palabra = decodeURIComponent(req.url.split('/').pop());
      estado.diccionario.push(palabra);
      if (palabra === 'zzzz') return res.writeHead(404, { 'Content-Type': 'application/json' }).end(JSON.stringify({ title: 'No Definitions Found' }));
      return res.writeHead(200, { 'Content-Type': 'application/json' }).end(
        JSON.stringify([
          {
            word: palabra,
            phonetics: [
              { text: '/ˈwɔː.lɪt/', audio: `https://api.dictionaryapi.dev/media/pronunciations/en/${palabra}-uk.mp3` },
              { text: '/ˈwɑː.lɪt/', audio: `https://api.dictionaryapi.dev/media/pronunciations/en/${palabra}-us.mp3` },
            ],
            meanings: [
              { partOfSpeech: 'noun', definitions: [{ definition: 'A small case for money and cards.', example: 'My wallet is in my bag.' }] },
              { partOfSpeech: 'verb', definitions: [{ definition: 'To put into a wallet.' }] },
            ],
          },
        ]),
      );
    }
    // Voz en inglés simulada (Workers AI): devuelve un MP3 falso en base64 y cuenta las llamadas.
    if (req.method === 'POST' && req.url === '/tts') {
      let cuerpo = '';
      req
        .on('data', (d) => (cuerpo += d))
        .on('end', () => {
          estado.tts.push(JSON.parse(cuerpo || '{}'));
          res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ audio: Buffer.concat([Buffer.from('ID3'), Buffer.alloc(397, 7)]).toString('base64') }));
        });
      return;
    }
    // ntfy simulado.
    if (req.method === 'POST' && req.url === '/ntfy') {
      let cuerpo = '';
      req
        .on('data', (d) => (cuerpo += d))
        .on('end', () => {
          estado.ntfy.push(JSON.parse(cuerpo || '{}'));
          res.writeHead(200, { 'Content-Type': 'application/json' }).end('{}');
        });
      return;
    }
    if (req.method === 'POST' && req.url?.startsWith('/repos/')) {
      let cuerpo = '';
      req
        .on('data', (d) => (cuerpo += d))
        .on('end', () => {
          estado.disparos.push({
            url: req.url,
            auth: req.headers.authorization,
            cuerpo: JSON.parse(cuerpo || '{}'),
          });
          res.writeHead(204).end();
        });
      return;
    }
    estado.consultas++;
    if (estado.respuesta === 'error') {
      res.writeHead(503).end('caído');
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(estado.respuesta));
  });
  return new Promise((resolve) => srv.listen(port, '127.0.0.1', () => resolve({ estado, cerrar: () => srv.close() })));
}

export async function startServer(port) {
  const url = `http://localhost:${port}`;
  const ediciones = await servirEdiciones(port + 1000);
  // Un servidor anterior en el mismo puerto daría resultados falsos: se detiene la prueba.
  const busy = await fetch(`${url}/api/public/health`).then(
    () => true,
    () => false,
  );
  if (busy) throw new Error(`El puerto ${port} ya está ocupado por otro servidor`);
  const persist = mkdtempSync(join(tmpdir(), 'stark-d1-'));
  const root = new URL('..', import.meta.url).pathname;
  writeFileSync(join(root, '.dev.vars'), `ENROLL_CODE=${TEST_ENROLL_CODE}\nGH_DISPATCH_TOKEN=token-de-prueba\nGEMINI_API_KEY=clave-de-prueba\nTELEGRAM_BOT_TOKEN=${TEST_TELEGRAM_TOKEN}\nTELEGRAM_CHAT_ID=${TEST_TELEGRAM_CHAT}\nNTFY_TOPIC=tema-de-prueba-fixture-0001\nGH_PRIVADO_TOKEN=token-privado-de-prueba\nARGOS_MAIL_TOKEN=${TEST_ARGOS_MAIL_TOKEN}\nARGOS_TELEGRAM_TOKEN=${TEST_ARGOS_BOT_TOKEN}\nARGOS_TELEGRAM_CHAT=${TEST_ARGOS_CHAT}\nREACTOR_TELEGRAM_TOKEN=${TEST_REACTOR_BOT_TOKEN}\nEXPO_TELEGRAM_TOKEN=${TEST_EXPO_BOT_TOKEN}\n`);
  const env = { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' };
  // Cerca de la medianoche de Lima (UTC−5), el Worker corre con el reloj atrasado hasta las 23:45 del día anterior:
  // las pruebas mueven bloques hasta 50 minutos al pasado y luego miran el día de hoy. Las pruebas usan el mismo desfase.
  const minutosLima = Math.floor(((Date.now() - 5 * 3_600_000) % 86_400_000) / 60_000);
  const desfase = minutosLima < 70 ? -(minutosLima + 15) * 60_000 : 0;
  // Configuración de pruebas: la misma, sin el enlace de Workers AI (en local exige conectarse a Cloudflare).
  const config = 'wrangler.pruebas.jsonc';
  writeFileSync(
    join(root, config),
    readFileSync(join(root, 'wrangler.jsonc'), 'utf8')
      .split('\n')
      .filter((l) => !/^\s*"ai":/.test(l))
      .join('\n'),
  );
  for (const base of ['stark-os-db', 'stark-os-archivos-1', 'stark-os-archivos-2', 'stark-os-archivos-3', 'stark-os-archivos-4'])
    execFileSync('npx', ['wrangler', 'd1', 'migrations', 'apply', base, '--local', '--persist-to', persist, '-c', config], {
      cwd: root,
      env,
      stdio: 'ignore',
    });
  const child = spawn(
    'npx',
    [
      'wrangler',
      'dev',
      '-c',
      config,
      '--port',
      String(port),
      '--ip',
      '127.0.0.1',
      '--persist-to',
      persist,
      '--test-scheduled',
      '--var',
      `EDICION_URL:http://127.0.0.1:${port + 1000}/ultima.json`,
      '--var',
      `BIBLIOTECA_URL:http://127.0.0.1:${port + 1000}/biblioteca.json`,
      '--var',
      `GITHUB_API:http://127.0.0.1:${port + 1000}`,
      '--var',
      `GEMINI_API:http://127.0.0.1:${port + 1000}`,
      '--var',
      `TELEGRAM_API:http://127.0.0.1:${port + 1000}`,
      '--var',
      `NTFY_URL:http://127.0.0.1:${port + 1000}/ntfy`,
      '--var',
      'AVISOS_PRESUPUESTO:off',
      '--var',
      `WHISPER_API:http://127.0.0.1:${port + 1000}`,
      '--var',
      `DICCIONARIO_API:http://127.0.0.1:${port + 1000}/diccionario`,
      '--var',
      `OPENLIBRARY_API:http://127.0.0.1:${port + 1000}/openlibrary`,
      '--var',
      `WIKCIONARIO_API:http://127.0.0.1:${port + 1000}/wikcionario/api.php`,
      '--var',
      `WIKIPEDIA_API:http://127.0.0.1:${port + 1000}/wikipedia`,
      '--var',
      `OPENLIBRARY_COVERS:http://127.0.0.1:${port + 1000}/openlibrary/covers`,
      '--var',
      `DESFASE_RELOJ_MS:${desfase}`,
    ],
    {
      cwd: root,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: true, // grupo de procesos propio: al detenerlo se apagan también wrangler y workerd
    },
  );
  for (let i = 0; i < 120; i++) {
    try {
      const res = await fetch(`${url}/api/public/health`);
      if (res.ok) break;
    } catch {
      /* todavía arrancando */
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  /** Crea una sesión del propietario directamente en el D1 local (las pruebas de API no tienen autenticador). */
  function crearSesion() {
    const token = randomBytes(32).toString('base64url');
    const hash = createHash('sha256').update(token).digest('base64url');
    const ahora = new Date();
    const vence = new Date(ahora.getTime() + 86_400_000).toISOString();
    execFileSync(
      'npx',
      [
        'wrangler',
        'd1',
        'execute',
        'stark-os-db',
        '--local',
        '--persist-to',
        persist,
        '-c',
        config,
        '--command',
        `INSERT INTO session (id_hash, created_at, expires_at, last_seen_at, method) VALUES ('${hash}', '${ahora.toISOString()}', '${vence}', '${ahora.toISOString()}', 'passkey')`,
      ],
      { cwd: root, stdio: 'ignore' },
    );
    return `__Host-stark_sid=${token}`;
  }

  /** Ejecuta SQL en el D1 local (solo pruebas: por ejemplo, mover una hora hacia atrás). */
  function sql(comando, base = 'stark-os-db') {
    const salida = execFileSync(
      'npx',
      ['wrangler', 'd1', 'execute', base, '--local', '--persist-to', persist, '-c', config, '--json', '--command', comando],
      { cwd: root, encoding: 'utf8' },
    );
    return JSON.parse(salida)[0]?.results ?? [];
  }

  return {
    url,
    /** Ms que el reloj del Worker va corrido respecto del real (0 casi siempre). */
    desfase,
    /** La hora del Worker, para que las pruebas calculen fechas igual que él. */
    ahora: () => Date.now() + desfase,
    crearSesion,
    sql,
    ediciones: ediciones.estado,
    fixture: ediciones.estado.fixture,
    stop() {
      ediciones.cerrar();
      try {
        process.kill(-child.pid, 'SIGTERM');
      } catch {
        child.kill('SIGTERM');
      }
      rmSync(join(root, '.dev.vars'), { force: true });
      rmSync(persist, { recursive: true, force: true });
    },
  };
}
