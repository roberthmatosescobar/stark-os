# STARK OS

**Tu sistema personal de inteligencia.** PWA en español pensada primero para iPhone: inteligencia informativa y empresarial, formación y posicionamiento profesional, con JARVIS como asistente.

Proyecto personal de Roberth Matos Escobar. **Todos los derechos reservados.** El código es visible, pero no se concede licencia para copiarlo, modificarlo ni redistribuirlo.

## Estado

| Versión | Contenido | Estado |
|---|---|---|
| 0.1 · Foundations | Identidad Midnight Titanium, navegación, PWA, passkeys, recurso público y privado de prueba | Publicada (4 dic 2026) |
| 0.2 · Intelligence | 127 fuentes aprobadas, ediciones reales traducidas, imágenes de los medios, tarjetas reversibles, radar por región y tema, buscador | Publicada (4 dic 2026) |
| 0.3 · Live | Seis ediciones diarias con doble reloj, aviso por ntfy, seguimientos y guardados | Publicada |
| 0.4 – 0.9 | Academia de IA, JARVIS, CAENE, Casos, Ideas y Biblioteca | Publicadas |
| 0.10 · Avisos | Motor de avisos compartido: ARC por Telegram (ida y vuelta) y avisos de la Academia por ntfy; reintentos, respaldo y vigía | En revisión |

## Arquitectura

- **Interfaz:** React + TypeScript + Vite + Tailwind, servida como recursos estáticos.
- **Servidor:** Cloudflare Worker (`worker/`) con base D1. Plan gratuito, sin medio de pago.
- **Acceso privado:** passkeys (WebAuthn) verificadas en el Worker; sesión en cookie `__Host-` con `HttpOnly`, `Secure` y `SameSite=Strict`.
- **Privacidad:** ningún dato personal vive en este repositorio. Lo privado está en D1 y las credenciales en los secretos de GitHub y Cloudflare. El service worker nunca guarda en caché `/api/private` ni `/api/auth`.
- **Ediciones (0.2):** el workflow **Edición** ejecuta `ingesta/edicion.mjs` en Actions: lee las fuentes de `fuentes/fuentes.json` (feeds, búsqueda en Google News, sitemap e índices respetando `robots.txt`), resuelve los enlaces de Google News al medio original, clasifica por tema y región, une la misma noticia de varios medios, puntúa y elige con cupos por región. Confirma la instantánea pública en `ediciones/` (archivo y respaldo). El Worker la pasa a D1 cada 30 minutos (Cron Trigger) y sirve `/api/public/edicion`, `/radar`, `/buscar` (texto completo, sin tildes) y `/ediciones`. Si una fuente o GitHub falla, se conserva la última edición válida y la app lo indica.
- **Traducción:** opcional con el nivel gratuito de Gemini (secreto `GEMINI_API_KEY`), solo con titulares y extractos públicos. Sin clave, las notas salen en su idioma original.
- **Buscadores:** el sitio se sirve con `noindex` mientras el propietario no decida abrirlo.

## Desarrollo local

```bash
npm ci
npm run build          # tipos, build y service worker
npm run scan:leaks     # comprueba que el build no contenga datos privados
npm test               # ingesta + API contra un Worker local con D1 temporal
node ingesta/edicion.mjs --salida /tmp/ediciones   # una edición real (necesita red abierta)
npm run test:e2e       # iPhone 13 Pro Max con passkey virtual (requiere Chrome)
```

Los datos de prueba están marcados como **Fixture de prueba**.

## STARK Executive Academy (0.13)

Programa de formación del fundador (comunicación, voz, argumentación, ventas y negociación), separado de la STARK Academy de IA. Ruta: **Explorar → STARK Executive Academy**.

- **Centro de control:** clase actual y siguiente, estado de cada clase y **tiempo real de estudio** (solo Pomodoros hechos dentro del Aula; el tiempo planificado no cuenta).
- **Ruta:** semana 1 (SEA-001 a SEA-008) y malla de 12 meses con sus hitos (metas, no logros).
- **Clases automáticas:** cada 30 minutos el Worker lee `academia/clases/*.md` del repositorio **privado** `stark-os-privado` con un token de solo lectura (secreto `GH_PRIVADO_TOKEN`) y guarda en D1 solo lo que cambió, validando encabezado, código, versión y agenda de 180 min. Una versión nueva pasa a ser la vigente. **El contenido vive solo en D1 y en el repositorio privado**; nunca en este repositorio. Que llegue una clase no marca actividades como hechas. «Revisar ahora» fuerza una revisión.
- **Aula:** secciones navegables, Markdown seguro (sin HTML ni scripts), diagramas Mermaid dibujados con componentes propios, agenda con casillas, gráficos, tamaño del efecto, selector 15/30/60 s, simulador de decisión (intérprete aritmético mínimo), casillas persistentes, entregables con contador, prompts copiables para ChatGPT/Claude, estado de la clase (completada, en revisión, requiere refuerzo), apuntes privados por sección y ⏱️ Pomodoro asociado a la clase.
- API privada: `/api/private/executive`, `/sincronizar`, `/importar` (respaldo), `/clase/:id`, `/clase/:id/progreso` y `/clase/:id/nota`. Migración `0016_executive.sql`.

**Pomodoro 0.13:** duración libre (1–180 min), series de hasta 12 pomodoros que se encadenan solos con sus descansos, **pausa** (el tiempo en pausa no cuenta y el aviso se reprograma), botones Pausa · Terminar ya y, en pausa, Continuar · Detener (también en Telegram), arco de avance rojo con marcas al estilo Focus To-Do, **reloj a pantalla completa** en negro con dígitos tipo flip (vertical 2 × 2, horizontal en fila, pantalla siempre encendida si el navegador lo permite), selección de tarea por área y ajustes con confirmación.

## Pomodoro y Reportes de ARC (0.12)

- **⏱️ Pomodoro** desde la cabecera de ARC o desde cada pendiente («▶ Iniciar Pomodoro»). El reloj vive en el servidor: se puede cerrar la app y, al terminar, el motor avisa por Telegram con botones (☕ Descanso · ⏱️ Otro Pomodoro · ✓ Terminé este pendiente). Descanso largo cada N pomodoros. «Terminar ya» registra el tiempo real; «Descartar» no cuenta.
- **Pomodoros estimados y hechos** por pendiente (⏱️ hechos/estimados en la lista y en el detalle).
- **📊 Reportes** por día, semana o mes: tiempo de enfoque, pomodoros y pendientes completados (con variación frente al período anterior), barras por día (con vista de tabla), reparto por área, en qué pendientes se fue el tiempo y **meta semanal** (por ejemplo, 26 h).
- Telegram: `/pomodoro [en qué]`, `/descanso`, `/reporte`.
- API privada: `/api/private/pomodoro` (estado), `/iniciar`, `/terminar`, `/ajustes` (PUT) y `/reporte?desde=&hasta=`. Migración `0015_pomodoro.sql`.

## ARC en STARK OS (0.11): lo mejor de Focus To-Do y Todoist

Pantalla `/arc` (entrada desde JARVIS), privada con passkey:

- **Vencidos · Hoy · Próximo · Hechos.** Vencidos reúne lo que pasó su hora sin marcarse como hecho y, debajo, lo anotado sin fecha (sin avisos). Hoy muestra arriba las **Vencidas** con **Reprogramar** (a hoy o a mañana, a la misma hora). Próximo tiene la franja de la semana y un + en cada día. Hechos lista los últimos 100 completados; tocar el círculo los devuelve a la lista.
- **Botón +** en lenguaje natural, con vista previa de lo que ARC entendió: `mañana 10:00 Llamar a BCP #CorpCAENE !alta | llevar la factura`. La fecha escrita manda sobre la fecha de la vista desde la que se abrió.
- **Prioridad** alta, media, baja o sin prioridad (`!alta`, `!media`, `!baja`, también en Telegram): colorea el círculo. **Temas** con su color, **subtareas**, **nota**, aviso previo y repetición, todo editable.
- **Buscar y filtrar por tema.**
- Telegram (0.11.3, más claro): avisos con todo el detalle y una pregunta final; `/hoy`, `/semana` y `/pendientes` agrupados (Vencidos, Hoy, Mañana, Esta semana, Sin fecha) con un botón ✓ por número; flujo guiado con «Paso N de M»; menú de comandos con descripciones (se configura en el despliegue).

API nueva (privada): `PATCH /api/private/avisos/:id`, `POST /api/private/avisos/interpretar`, `POST /api/private/avisos/reprogramar`, `/api/private/avisos/:id/subtareas[/:sid]` y la acción `reabrir`. Migración `0014_arc_tareas.sql` (reconstruye `aviso` sin perder filas: fecha opcional, prioridad, completado; tabla `aviso_subtarea`).

## Motor de avisos y ARC (0.10)

- **ARC** (Asistente de Recordatorios y Compromisos de JARVIS) vive en **Telegram**, que es de ida y vuelta. Le escribes qué quieres recordar y te guía con botones: tema, día, hora, aviso previo, repetición y observaciones; al final muestra un resumen con «Guardar», «Cambiar» o «Cancelar». Nada se guarda sin tu confirmación.
- **Atajo rápido** en una línea: `20/12 16:45 Factura auspiciador X #CorpCAENE | preguntar por la orden`. También entiende «hoy», «mañana» o un día de la semana al inicio, y horas como `4:45 pm`.
- **Temas** (sin importar mayúsculas ni tildes): 💎 `#Personal` (Jade), 📘 `#Estudios` (Zafiro), 🏛️ `#CorpCAENE` (Cobre), 🎓 `#CaeneEducacion` (Amatista), 🤝 `#ELE` (Champán). `#Trabajo` pregunta la empresa.
- **Aviso previo**: a la hora, 15 min, 1 h, 1 día o lo que escribas («45 min», «1 día y 15 min»; hasta 3). Los avisos previos traen «Hecho»; el de la hora trae «Hecho», «Pospón 1 h» y «Mañana 9:00». Los seguimientos (diario, semanal o días hábiles) vuelven hasta que los cierras.
- Comandos: `/nuevo`, `/pendientes`, `/cancelar`, `/prueba`, `/estado`, `/ayuda`.
- Los avisos de la **Academia** y las alertas de la app salen por **ntfy**, que es solo de ida y nunca lleva datos sensibles.
- El **motor** corre cada minuto (Cron Trigger) con reserva antes de enviar (sin avisos dobles), reintentos con espera creciente y, tras 5 fallos, una alerta sin detalles. Si un pendiente de ARC no se confirma en 30 minutos, llega un aviso discreto por ntfy.
- El **vigía** (workflow horario) consulta `/api/public/motor`, que solo publica la hora de la última vuelta, y avisa por ntfy si el motor se detuvo.
- El bot solo atiende el chat privado guardado en `TELEGRAM_CHAT_ID` y exige la cabecera secreta del webhook, derivada del token. Los mensajes no se registran en los logs.

### Activar Telegram (una sola vez)

1. En Telegram, habla con **@BotFather**, envía `/newbot` y elige un nombre. Te dará un token.
2. En GitHub → Settings → Environments → `produccion`, crea el secreto `TELEGRAM_BOT_TOKEN` con ese token y ejecuta **Desplegar**.
3. Escribe `/start` a tu bot: te responderá con el número de tu chat. Guárdalo como secreto `TELEGRAM_CHAT_ID` en el mismo entorno y vuelve a ejecutar **Desplegar**.
4. Escribe `/prueba` al bot: en un minuto te llega un aviso con botones. `/estado` muestra cómo está el motor.

## Alertas

STARK OS avisa por [ntfy](https://ntfy.sh) a un tema privado guardado como secreto `NTFY_TOPIC` (nunca en el código). Hoy avisa de: CI fallida en `main`, despliegue publicado y despliegue fallido. La tarea **Alerta de prueba** comprueba el canal. Los avisos nunca contienen datos personales. Las alertas de noticias y las preferencias llegan con las ediciones.

## Despliegue

Solo manual (`Desplegar` en Actions) y con aprobación en el entorno `produccion`, que guarda `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` y `ENROLL_CODE`.
