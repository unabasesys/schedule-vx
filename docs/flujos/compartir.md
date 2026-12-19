# Flujo: Compartir un calendario

Todo sale del botón **Compartir** del header (`components/modals/ShareDropdown.vue`).
Está desactivado mientras el calendario no tenga al menos un evento activo con fecha.

El menú tiene tres secciones.

---

## 1. PDF del calendario

- **Para:** Cliente (oculta los eventos internos, con candado) o Interno (los incluye).
- **Rango:** Todo, o Desde hoy (deja fuera lo que ya terminó; no lo borra).
- **Borrador:** abre la vista previa sin avanzar la versión.
- **Versión / Nueva versión:** si hay cambios (`hasChanges`), avanza la versión y abre
  el PDF oficial. Oculto en calendarios archivados.

Antes de abrir la pestaña se fuerza el guardado (`syncProjectNow`), porque las páginas
de impresión (`pages/print/[id].vue`) vuelven a leer el calendario del servidor. Detalle
en `exportar-pdf.md`.

## 2. Suscribirse en otra app (Google Calendar, Apple, Outlook)

Un link que se pega una vez en la app de calendario y después se actualiza solo.

- **Activar:** casilla "Link de suscripción" → `PATCH /api/projects/:id/feed {active:true}`.
  El servidor genera un token propio (`feedToken`, 40 caracteres) y la app arma
  `<API>/projects/feed/<token>.ics`.
- **Botones:** Copiar · Google Calendar (abre `calendar.google.com/calendar/r?cid=webcal://…`)
  · Apple / Outlook (link `webcal://`, abre la app del sistema).
- **Qué entrega** (`back/helpers/ical.js`): lo mismo que el PDF para cliente. Solo eventos
  activos con fecha, sin internos ni etapas apagadas, sin notas ni Daily. Nombre en el
  idioma del calendario con la regla bilingüe, ★ en fechas clave, y los eventos en días
  hábiles partidos en tramos con los feriados del calendario.
- **Desactivar:** pide confirmación; borra el token y los suscritos dejan de recibir
  cambios. Reactivar genera **otro** link.
- También se corta si el calendario se elimina o si la organización deja de tener Calendar.
- Google vuelve a leer el link cada varias horas: los cambios no son instantáneos allá.
- El token es **distinto** del link de compartir (`shareToken`), que entrega el documento
  completo (incluido el Daily). Activar uno no activa el otro.

## 3. PDF del Daily Schedule

Rango de fechas Desde / Hasta y Para (Cliente / Interno) → `pages/print-daily/[id].vue`.

---

## Link público de solo lectura (sin pantalla todavía)

El back tiene `PATCH /:id/share` y `GET /share/:token` (recorte para cliente, sin
internos ni identificadores del servidor), pero hoy **ninguna pantalla del front lo usa**.
La versión antigua (Supabase, `pages/share`) ya no existe.
