# STARK OS

**Tu sistema personal de inteligencia.** PWA en español pensada primero para iPhone: inteligencia informativa y empresarial, formación y posicionamiento profesional, con JARVIS como asistente.

Proyecto personal de Roberth Matos Escobar. **Todos los derechos reservados.** El código es visible, pero no se concede licencia para copiarlo, modificarlo ni redistribuirlo.

## Estado

| Versión | Contenido | Estado |
|---|---|---|
| 0.1 · Foundations | Identidad Midnight Titanium, navegación, PWA, passkeys, recurso público y privado de prueba | Publicada (4 dic 2026) |
| 0.2 · Intelligence | 127 fuentes aprobadas, ediciones reales traducidas, imágenes de los medios, tarjetas reversibles, radar por región y tema, buscador | Publicada (4 dic 2026) |
| 0.3 · Live | Seis ediciones diarias (05:00, 08:30, 12:00, 15:30, 19:00, 23:30 de Lima) con doble reloj y aviso por ntfy | En despliegue |
| 0.4 – 1.0 | Academia, JARVIS, CAENE, sincronización, consolidación | Pendiente |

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

## Alertas

STARK OS avisa por [ntfy](https://ntfy.sh) a un tema privado guardado como secreto `NTFY_TOPIC` (nunca en el código). Hoy avisa de: CI fallida en `main`, despliegue publicado y despliegue fallido. La tarea **Alerta de prueba** comprueba el canal. Los avisos nunca contienen datos personales. Las alertas de noticias y las preferencias llegan con las ediciones.

## Despliegue

Solo manual (`Desplegar` en Actions) y con aprobación en el entorno `produccion`, que guarda `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` y `ENROLL_CODE`.
