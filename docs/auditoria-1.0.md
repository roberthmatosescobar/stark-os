# Auditoría 1.0 de STARK OS · parte técnica

Fecha: 11 de diciembre de 2026 · Versión auditada: 0.15.1 → corregida en 0.15.2.

Esta es la parte técnica de la auditoría. La 1.0 se declara cuando, además, el propietario confirme las pruebas en su iPhone (lista al final).

## Seguridad

| Punto | Resultado |
|---|---|
| Vulnerabilidades conocidas en dependencias (`npm audit`, producción y desarrollo) | 0 |
| Secretos en el repositorio (tokens de GitHub, Telegram, Google, claves API) | Ninguno encontrado |
| Rutas privadas | Todas pasan por una sola puerta que exige sesión con passkey (`/api/private/*`) |
| Peticiones que cambian datos | Todas comprueban el mismo origen (defensa CSRF) además de la cookie `SameSite=Strict` |
| Cookie de sesión | `__Host-`, `HttpOnly`, `Secure`, `SameSite=Strict` |
| Webhook de Telegram | Exige la cabecera secreta, comparada en tiempo constante |
| SQL | Siempre con parámetros; las columnas dinámicas salen de listas fijas del código, nunca del usuario |
| Intentos de acceso | Límite de 10 fallos por IP cada 15 minutos y registro de auditoría |
| Cabeceras | CSP estricta (`script-src 'self'`), `X-Frame-Options: DENY`, `nosniff`, `no-referrer`, `Permissions-Policy` restrictiva; respuestas privadas `no-store` |
| HTTPS | El dominio `workers.dev` está en la lista HSTS precargada de los navegadores |
| Contenido privado en el paquete público | Ninguno (revisión automática `scan:leaks` en cada verificación y despliegue) |

Nota para el laboratorio de voz: la política actual bloquea el micrófono (`microphone=()`); habrá que permitirlo solo para el propio sitio (`microphone=(self)`) cuando se construya.

## Rendimiento

Mediana de 3 mediciones de Lighthouse 12 en modo móvil, en este entorno de pruebas (las cifras absolutas varían con la máquina; la comparación es lo que importa).

| Página | Antes (0.15.1) | Después (0.15.2) |
|---|---|---|
| Inicio: primer contenido visible | 2.2 s | 1.8 s |
| Inicio: peso transferido | 285 KiB | 205 KiB |
| ARC: primer contenido visible | 2.2 s | 1.9 s |
| JavaScript inicial (gzip) | 175 KB | 81 KB |

Cambios: cada página se carga al visitarla (salvo Inicio), y la foto de la nota principal se pide con prioridad en vez de en diferido. El service worker sigue guardando todas las páginas: se comprobó que, sin conexión, se abren páginas nunca visitadas.

## Accesibilidad

Revisión con axe-core (WCAG 2.0, 2.1 y 2.2 nivel AA y buenas prácticas) en 18 páginas, en modo oscuro y claro, al ancho del iPhone. Lighthouse: 100 en accesibilidad.

| Hallazgo | Corrección |
|---|---|
| El nombre accesible del logo no coincidía con su texto visible | Nombre accesible alineado con el texto que se ve |
| Saltos de nivel de títulos en Radar, CAENE y Casos | Títulos de sección añadidos o corregidos |
| Enlaces dentro de texto que solo se distinguían por el color | Enlaces siempre subrayados |
| Contraste de color | Sin incidencias |

## Pruebas pendientes en el iPhone (propietario)

- La alerta de ARC abre el pendiente.
- Atajo de Compartir desde Safari.
- Modo avión: Inicio, Mis guardados y una página no visitada.
- JARVIS con una pregunta real.
- Passkey en Safari y un código de recuperación.
- Diagnóstico de la Academia.
