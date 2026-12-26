# ARGOS Mail

Lee cada día, **en solo lectura**, los buzones corporativos de CAENE en SiteGround y envía a ARGOS (STARK OS) solo lo empresarial.

- Entra con **tu sesión de administrador de SiteGround** (la inicias tú una vez con `npm run iniciar-sesion`; la sesión queda solo en esta laptop).
- Abre cada buzón con «Acceder a Webmail» y descarga los correos por la vía de Roundcube que **no los marca como leídos** (probado el 23/12/2026 en un buzón de prueba: 5 de 5 siguieron sin leer, 0 cambios en 44).
- Antes y después de cada buzón compara los «sin leer» de cada carpeta. Si alguno baja, **se detiene** y te avisa por el bot de ARGOS.
- Lee **Entrada, Enviados y las carpetas de empresas**. **Nunca** Spam, Papelera, Borradores ni carpetas con nombres sospechosos.
- No mueve, borra, responde ni cambia configuraciones. No abre adjuntos: solo calcula su huella y sube PDF, Word, Excel e imágenes.
- Lo personal (sin empresas ni documentos) **no sale de la laptop**.
- Reanuda donde quedó y nunca duplica (estado local + lo que ya tiene ARGOS).

## Instalar (Windows)

1. Instala Node.js LTS desde https://nodejs.org
2. En esta carpeta: `powershell -ExecutionPolicy Bypass -File .\instalar.ps1`
3. Completa `config.json` (token, siteId y buzones). **No compartas este archivo ni lo subas a ningún repositorio.**
4. `npm run iniciar-sesion`, luego `npm run simular`, luego `npm run leer`.

Queda programado todos los días a las 13:00 y a las 18:00 (si la laptop estaba apagada, corre apenas se encienda). Si SiteGround cierra la sesión, el bot de ARGOS te avisa: repite `npm run iniciar-sesion`.

## Respaldo cifrado en Google Drive (semanal)

- Después de cada lectura, una vez por semana, el lector guarda en tu carpeta de **Google Drive para escritorio**
  (`G:\Mi unidad\ARGOS-respaldo`, o la que pongas en `config.json` → `"respaldo": { "carpeta": "..." }`):
  - `datos-AAAA-MM-DD.argos`: todas las tablas de ARGOS (se guardan las 8 últimas semanas).
  - `archivos\<huella>.argos`: cada PDF, una sola vez.
- Todo va **cifrado en la laptop** (AES-256-GCM). La clave se crea sola en `config.json` (`clave_respaldo`) y **nunca** sale de la laptop.
  Guárdala en tu gestor de contraseñas: sin ella no se pueden abrir los respaldos.
- Comandos: `node argos-mail.mjs --ver-clave` (muestra la clave), `--respaldo` (respalda ahora), `--restaurar` (descifra el último respaldo en `restaurado\`).

## Facturas desde el XML (0.45)

Cuando un correo trae el XML de una factura o nota de crédito (suelto o dentro de un ZIP, como el que te envías al emitir), ARGOS Mail lo descomprime **en memoria**, toma solo los `.xml` pequeños y manda su texto a STARK OS. Allí se registran en los comprobantes de ARGOS con fuente «correo», enlazados al PDF del mismo correo. Solo entran los emitidos por las empresas de CAENE: lo repetido no se duplica y lo que no coincide va a revisión. Requiere `npm install` (se agregó `fflate`).

## ARGOS, el que todo lo ve (0.46)

- Para cada correo empresarial se guarda también **lo que dice** (sin la cita de los correos anteriores) y la
  **lista de todos sus adjuntos** (nombre y tamaño; los archivos siguen en el correo, solo los PDF útiles se copian).
- Los correos leídos antes de esta versión se completan solos, de a pocos (300 por buzón en cada lectura,
  configurable con `"rellenoTexto"` en `config.json`), por la misma vía de solo lectura.
- Luego puedes preguntar en el bot de ARGOS o en JARVIS: «¿cuál fue la última comunicación de EY?»,
  «/correo DRU becarios». ARGOS responde con fecha, buzón, remitente, destinatarios, asunto, el texto y los adjuntos.

## Hilo con una empresa (0.47)

- En el bot de ARGOS: `/hilo Primax` (o «hazme el mapeo de la comunicación con Primax este año»). Junta, en orden,
  los correos de **todos los buzones** con cualquier persona de esa empresa (por dominio y por sus contactos en ARGOS),
  con quién escribió a quién, de qué trató, sus adjuntos y la etapa (propuesta, documentos, contrato, OC, factura, pago),
  más las facturas y abonos registrados en ARGOS.

## Adjuntos de Office y descarga (0.48)

- Además de los PDF, ARGOS guarda los **Word, Excel y PowerPoint** de los correos empresariales (hasta 15 MB cada uno),
  comprobando que de verdad sean archivos de Office. Los de correos ya leídos se completan solos, de a pocos.
- En el bot de ARGOS, cada correo trae «descargar» junto a cada archivo y el botón **📎 Enviarme los adjuntos**:
  el bot te manda los archivos al chat, desde donde puedes abrirlos, guardarlos o reenviarlos.
- El botón **📄 Correo completo** muestra el texto entero cuando es largo.
