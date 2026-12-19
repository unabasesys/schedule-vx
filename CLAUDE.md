# CLAUDE.md — Calendar by unabase

> Guía de colaboración para Claude Code en este proyecto.

---

## 1. Descripción del Producto

**Calendar by unabase** es una aplicación para crear y gestionar calendarios de producción audiovisual y creativa.

El producto busca replicar la familiaridad operativa de herramientas que la industria ya usa —especialmente **Apple Calendar** y **Google Sheets con vista mensual**— pero adaptadas a la lógica real de producción.

La propuesta no es introducir una herramienta completamente nueva, sino una evolución natural del flujo actual de trabajo.

**El problema que resuelve:** Los equipos de producción creativa construyen sus calendarios en herramientas genéricas no diseñadas para producción. Esto genera falta de estructura para eventos de producción, dificultad para manejar dependencias reales, falta de lógica de versionado formal, poca integración de feriados y clima, repetición de procesos, poca consistencia en nombres de eventos y poca colaboración entre equipos.

**Objetivo del producto:** Permitir que usuarios de producción creen, editen, organicen y exporten calendarios de producción de manera rápida, intuitiva, consistente y profesional.

**Stack:** Nuxt 3 · Vue 3 · Pinia · dayjs · jsPDF · i18n (es/en)
**Modo:** Client-only (SSR desactivado) · MongoDB via Express backend

---

## 2. Usuarios Objetivo

**Usuario principal:** Profesionales de producción o coordinación dentro de industrias creativas:
- Productores y productores ejecutivos
- Coordinadores de producción y postproducción
- Asistentes de producción
- Equipos de agencias de publicidad y diseño
- Estudios de diseño y estudios fotográficos
- Productoras audiovisuales y de publicidad/comerciales
- Casas de postproducción

**Contexto de uso:** Usuarios acostumbrados a trabajar con Apple Calendar, hojas de cálculo, calendarios mensuales hechos manualmente y cronogramas compartidos dentro de equipos de producción.

---

## 3. Principios del Producto

1. **Familiaridad visual inmediata** — debe verse como una herramienta que ya conocen
2. **Curva de aprendizaje baja** — sin onboarding complejo
3. **Edición rápida** — doble click para crear/editar
4. **Terminología de industria** — usar los términos reales del rubro
5. **Estructura clara para producción real** — etapas, dependencias, feriados, weather
6. **Flexibilidad sin perder simplicidad** — customizable pero no abrumador
7. **Versionado formal** — cuando el calendario se convierte en documento compartible
8. **Consistencia entre calendarios** — templates para reutilizar estructura
9. **Rapidez de ejecución** — calendarios en minutos, no horas
10. **Capacidad de colaboración** — compartir con equipos externos
11. **Posibilidad de aplicar branding de organización** — logo, colores, nombre

---

## 3.1 Sistema visual: Calendar comparte la capa de Relations (ago 2026)

> Pedido de Jorge: *"quiero unificar el diseño de Relations, y su suite
> Relations, Leads y Calendar... quiero que el usuario sienta que está en la
> misma aplicación dentro de esos 3 módulos"*.
> Detalle completo en `Relations/front/CLAUDE.md` §3.2.2.

**Calendar era el diseño original y se había quedado atrás.** Relations nació de
este repo y en julio 2026 se rediseñó (negro con difuminado verde, verde
fluorescente, Plus Jakarta Sans, modo claro). Calendar siguió en Nunito sobre
gris azulado `#323d47` con acento `#20a789` y 46 líneas de tokens. Las clases se
llamaban igual en las dos (`.btn-primary`, `.modal`, `.field`, `.stage-badge`),
así que el cambio fue mudar Calendar a la capa que ya existía, no inventar una.

**Reglas que ahora rigen acá:**
- **No pegar colores a mano en componentes.** Si falta un color, se agrega un
  token — un color a mano solo puede estar bien en UNO de los dos modos. Se
  barrieron 453.
- **No escribir `font-family`.** La tipografía se hereda del body. Había 29
  `font-family: 'Nunito'` a mano y esa fuente ya no se importa: esos títulos
  salían con el tipo del sistema.
- **Tinta sobre un relleno de color = `--accent-ink`**, nunca `#fff`.
- **Tuteo** en todos los textos (decisión de Jorge).
- Las **páginas de impresión** (`pages/print/`, `pages/print-daily/`) quedan
  fuera: definen sus propios tokens locales y deben seguir en papel blanco.

**Modo claro:** interruptor en la cabecera (arriba a la derecha), en el menú de usuario del sidebar y en Configuración →
Apariencia. La elección vive en una **cookie de `.unabase.com`**
(`utils/theme.js`), no en `localStorage`, para que siga al usuario hacia
Relations y Leads — `localStorage` es por origen y las apps están en
subdominios distintos.

**Archivos IDÉNTICOS byte a byte con el repo de Relations** (duplicados a
propósito; los repos son distintos y no hay import posible todavía — si tocas
uno, copia el otro en el mismo cambio):
`public/css/colors.css` · `public/css/styles.css` · `utils/theme.js` ·
`composables/useDialog.js` · `components/modals/DialogModal.vue` ·
`InviteAppsModal.vue` · `PendingInvitationsModal.vue`
(se compara contra `prod/main` de Relations, no contra su `main` local, que va atrás).

**`AppBlockedModal.vue` es una ADAPTACIÓN, no copia** (dic-2026): misma salida que
Relations ("Entrar a <otra organización>" donde la app sí abre, según `openApps` de
`GET /users/me/organizations`; si eres dueño, pedirnos activarla; si no, pedírsela al
dueño), pero sin navegar a `/relations` y con `esDuenoDe` en línea. Si cambia allá,
trae el cambio a mano.

`toggleAppKey` (Leads arrastra a Relations) está copiado al final de `utils/apps.js`
porque `InviteAppsModal` lo usa.

**`utils/apps.js` y `AppSwitcher` NO se comparten** y no pueden: lo que acá es
la app local, allá es externa (§8.9).

---

## 4. Arquitectura General

> **Destino decidido (2026-07-27):** Calendar deja de ser un producto aparte y pasa a ser
> un módulo sobre una base común con Relations (CRM + Leads) y las aplicaciones que vengan
> — un solo backend y una sola base de datos, frontends separados, módulos habilitados por
> organización. La decisión completa, con sus reglas y el orden de migración, está en
> `Relations/back/docs/ARQUITECTURA-DECISION.md`.
>
> Lo que hay que respetar al escribir código aquí desde hoy:
> - **`users`, `organizations` y `contacts` son la capa compartida.** Los dominios propios
>   de Calendar (`projects`, `dailySchedule`, `templates`) pueden referenciarla.
> - **Nunca referenciar el dominio de otra app.** Si un modelo de Calendar apunta a un
>   `Lead`, se pierde la modularidad y con ella la venta por módulos.
> - **Los contactos se mantienen flacos**: nada específico de Calendar en un contacto. Lo
>   que pasa con una persona *dentro de un calendario* vive en el evento.

```
schedule-nuxt/
├── pages/
│   ├── index.vue              # Redirect → /calendar
│   └── calendar/index.vue     # App principal
├── components/
│   ├── schedule/              # Calendario y eventos
│   │   ├── CalendarView.vue   # Contenedor del mes con navegación
│   │   ├── CalendarMonth.vue  # Grid del mes con eventos
│   │   ├── EventListView.vue  # Vista tabla de eventos
│   │   └── EventRow.vue       # Fila de evento individual (editor inline)
│   ├── layout/
│   │   ├── AppSidebar.vue     # Sidebar izquierda con proyectos
│   │   └── ProjectItem.vue    # Tarjeta de proyecto en sidebar
│   ├── modals/
│   │   ├── ProjectModal.vue   # Crear/editar proyecto
│   │   ├── CopyModal.vue      # Duplicar proyecto
│   │   └── HelpModal.vue      # Ayuda
│   ├── holidays/
│   │   └── HolidaysPanel.vue  # Panel de feriados por país
│   ├── weather/
│   │   └── WeatherStrip.vue   # Franja de clima
│   └── settings/
│       └── SettingsModal.vue  # Configuración del estudio
├── stores/                    # Estado global (Pinia)
│   ├── global.js              # UI state: vista activa, filtros, modales
│   ├── projects.js            # Proyectos, eventos, templates
│   ├── settings.js            # Configuración del estudio y usuarios
│   ├── holidays.js            # Caché de feriados (Nager.Date API)
│   └── weather.js             # Caché de clima (Open-Meteo API)
├── composables/
│   ├── useApi.js              # Llamadas a la API (JWT + cabecera Organization)
│   ├── usePersist.js          # Respaldo en localStorage
│   ├── useDependencyEngine.js # Motor de cálculo de fechas por dependencias
│   ├── useDialog.js           # Diálogos compartidos con Relations
│   ├── useAppBlock.js         # Candado cuando la org no tiene la app
│   └── useSnapNotice.js       # Avisos al arrastrar eventos
│                              # El PDF no tiene composable: lo hacen pages/print*
├── utils/
│   ├── constants.js           # MASTER_TEMPLATE (101 eventos), grupos, ciudades, etapas
│   ├── helpers.js             # uid, fmtDate, addDays, subtractDays, etc.
│   └── weatherCodes.js        # Códigos WMO → emoji
├── locales/
│   ├── es.json                # Strings en español
│   └── en.json                # Strings en inglés
└── public/css/
    ├── colors.css             # CSS variables / tokens de color
    └── styles.css             # Estilos globales
```

**Referencia legacy:** `../calendario-produccion.html` — versión standalone en vanilla JS que sirvió de base. Consultar para entender flujos de negocio.

---

## 5. Modelo Conceptual

### Organización
Entidad principal del sistema. Define los parámetros globales que todos los calendarios heredan:
- Defaults globales (idioma, temperatura, inicio de semana, zona horaria, formato de fecha)
- Templates compartidos
- Feriados por defecto
- Branding organizacional (logo, nombre, colores)

### Proyecto
Entidad con la información general de producción. Contiene: cliente, agencia, nombre del proyecto, director y/o fotógrafo, productor ejecutivo, ciudad principal de producción y estado.

### Calendario
Representación operativa y versionable del proyecto. Contiene: eventos, feriados asociados, weather asociado, versión, PDF exportable, configuración específica y template de origen.

---

## 6. Modelos de Datos Clave

### Project
```js
{
  id, client, agency, name, director, photographer, ep,
  status: 'competing' | 'awarded' | 'archived',
  color, lang: 'es' | 'en',
  version, hasChanges,
  events: Event[], stages: Stage[], groups: Group[],
  holidays: Holiday[], cities: City[]
}
```

### Event
```js
{
  id, templateId, name, nameEN,
  stage: 'bid' | 'pre' | 'sht' | 'vpst' | 'spst',
  date,           // YYYY-MM-DD o vacío
  dateMode: 'manual' | 'auto',
  duration, durDayType: 'calendar' | 'business',
  active, completed, keyDate, locked, notes, order,
  groups: string[],
  dep: {
    active, eventId, relation: 'after' | 'before' | 'same',
    days, broken
  }
}
```

### Stage
```js
{ id, key: 'bid'|'pre'|'sht'|'vpst'|'spst', name, nameEN, active }
```

---

## 6.1 Contactos: etiquetas Clientes / Crew (ago 2026)

La colección `contacts` es **una sola, compartida con Relations** (fusión del
2026-07-27/28). Desde ago-2026 el contacto lleva `badges[]` — las "etiquetas" que
deciden en qué lista de Relations aparece esa persona: **Clientes** (le vendemos) o
**Crew** (le compramos). Se pueden tener las dos a la vez.

```js
badges: [{ key: 'clientes' | 'crew', addedAt, addedBy }]
```

**Por qué le importa a Calendar.** Cada nombre tipeado en los participantes de una
jornada crea un contacto, y sin etiqueta ese contacto cae en la bandeja "Por
revisar" de Relations como candidato **comercial** a evaluar. Son ~250 personas por
organización: la bandeja deja de servir para las dos cosas
(`ARQUITECTURA-DECISION.md` §9.2.1). Marcar la etiqueta acá es lo que lo evita.

**Reglas, y no son arbitrarias:**

- **`crew` → `lifecycleState: 'person'`, directo.** Sin consecuencia comercial: las
  métricas de Relations (score, contacto del día, newsletter, salud de empresas)
  exigen la etiqueta `clientes` desde el 31-ago-2026.
- **Marcar una etiqueta a alguien que YA existe también lo clasifica** — `addBadge`
  promueve a `person`. Sin esto la persona quedaba en las dos partes (en su lista y
  todavía en Por revisar), y como las ~250 ya existen en la tabla, el toggle era su
  único camino: si no sacaba de la bandeja, la función no resolvía nada.
- **Los dos caminos de deduplicación aplican la etiqueta.** Si el email ya existe
  (activo o borrado lógico), no se duplica la ficha pero sí se le agrega la
  etiqueta elegida. Antes se perdía en silencio, que es el caso más frecuente:
  tipeas a alguien que Relations ya capturó de Gmail.
- **`clientes` → `lifecycleState: 'person'` también: directo a Priority** (decisión
  de Jorge, sep-2026). Antes llegaba a "Por revisar" ya etiquetado, y eso obligaba a
  decidir dos veces lo mismo en dos apps. El motivo de alta que Relations exige lo
  estampa Calendar ("Marcada como cliente en Calendar", con quién y cuándo); si ya
  había uno, no se pisa. Implica que esa persona entra desde ya a las métricas de
  Relations que cuentan `clientes`. El cambio de estado queda anotado en
  `lifecycleChangedAt/By`, igual que cuando clasifica Relations.
- **Sin etiqueta → `review`**, el comportamiento de siempre.
- **El alta al vuelo desde `DailyEventRow` nace `crew` sin preguntar.** Un
  participante de una jornada ES crew; un selector ahí interrumpiría justo el flujo
  que esa alta silenciosa existe para no interrumpir.
- **Se agrega, nunca se reemplaza.** Marcar crew acá no puede quitar la etiqueta de
  cliente que puso Relations.
- El `update` usa **lista blanca** (`pick` + `ALLOWED`), como Relations. Una lista
  negra no filtraba `{"badges.0.key": "..."}`: mongoose castea los paths con punto
  contra el arreglo declarado y el `$set` pasaba igual, así que se podía inyectar
  una etiqueta sin pasar por su endpoint y falsificar la auditoría de §8.5. De paso
  cierra `source`, que estaba abierto al falseo de origen.

**La trampa que hace que esto exista.** Mongoose **descarta en silencio** un `$set`
a un path que su esquema no declara. Mientras `badges` no estuviera declarado en
`apiServices/contacts/model.js` de ESTE repo, marcar a alguien como crew no
guardaba nada — sin error. Declarar el campo no es preparación de la función: **es**
la función. Mismo caso que `source` y `lifecycleState`, que Calendar declara y
escribe sin usarlos: es el precio de compartir la tabla.

Vocabulario en `back/config/badges.js` (**gemelo** del de Relations — si allá
cambia, acá también). Verificación: `node tests/contacts-badges.verify.mjs`.
Detalle completo: `Relations/back/docs/crew-medallas.md`.

## 7. Terminología del Producto

| Término | Significado |
|---------|-------------|
| Stages / Etapas | Las 5 fases del proyecto: Licitación, Preproducción, Rodaje, Video Post, Still Post |
| Key Dates / Fechas clave | Eventos marcados como hitos importantes (estrella visual) |
| Business Days / Días hábiles | Días que excluyen fines de semana (y feriados activos) |
| Calendar Days / Días corridos | Todos los días incluyendo fines de semana |
| Draft | PDF de trabajo con marca DRAFT, no incrementa versión |
| Official Version | PDF oficial que incrementa la versión del calendario |
| Template | Estructura reutilizable de eventos para nuevos calendarios |
| Holiday Calendars / Calendarios de feriados | Calendarios de días festivos por país |

---

## 8. Reglas de Negocio Principales

1. La organización define los defaults; el calendario puede sobrescribir lo heredado.
2. No hay persistencia propia de usuario por ahora — un solo set de datos por org.
3. **El gris está reservado para feriados** — ningún proyecto/calendario puede usar gris.
4. La búsqueda de proyectos funciona solo dentro del estado actual (Activos o Archivados).
5. Cambios de contenido formal (eventos, datos del proyecto) activan el asterisco de versión.
6. Cambios de visualización (mostrar/ocultar feriados, temperatura, inicio de semana, **idioma del calendario**) **no** activan el asterisco.
7. El calendario opera bajo su propia zona horaria.
8. Weather múltiple significa múltiples ciudades/locaciones.
9. Las dependencias entre eventos sí afectan fechas automáticamente.
10. **Nombres de eventos bilingües:** nacen replicados entre idiomas y se independizan cuando se edita el idioma contrario (ver docs/flujos para detalle).
11. El reordenamiento manual de eventos se permite solo dentro del mismo stage.
12. La visibilidad de feriados y su impacto en cálculo son cosas separadas — ocultar un feriado no necesariamente desactiva su efecto en Business Days.
13. El calendario y sus salidas deben poder reflejar branding de la organización.

---

## 9. Flujos Principales

Ver carpeta `/docs/` para documentación detallada de cada flujo.

- **Creación de proyecto** → `docs/flujos/creacion-proyecto.md`
- **Dependencias y cálculo de fechas** → `docs/flujos/dependencias.md`
- **Compartir proyectos** → `docs/flujos/compartir.md`
- **Exportación PDF y versionado** → `docs/flujos/exportar-pdf.md`
- **Feriados y clima** → `docs/flujos/feriados-clima.md`
- **Resumen del PRD** → `docs/prd-resumen.md`

---

## 10. Estado y Persistencia

- Los proyectos y templates se persisten en el **backend (MongoDB via Express)** mediante `useApi()`
- El estado de UI y preferencias de sesión se mantienen en memoria (Pinia)
- **Preferencias del usuario** (idioma, inicio de semana, temperatura, formato de fecha, calendarios visibles) viven en el servidor, en `schedulePrefs` del usuario. **localStorage** solo guarda la sesión (`ub_token`), la vista y el sidebar, y respaldos de cambios todavía no guardados (`ub_cal_unsaved_<id>`).
- **Concurrencia entre usuarios (aviso de conflicto):** cada proyecto lleva un contador `rev` gestionado por el servidor. Cada guardado (`_putProject` en `projects.js`) envía `baseRev`; el backend (`dao.update`) solo aplica el cambio si `rev` sigue igual y lo incrementa atómicamente. Si otro usuario guardó primero, el servidor responde **409** con el documento vigente y el front (`_handleConflict`) pausa el autoguardado y ofrece al usuario recargar la versión más reciente o seguir con la suya sin guardar. Los guardados por proyecto están serializados (`_inFlight`) para no enviar un `baseRev` obsoleto. Esto reemplazó el antiguo "último que guarda pisa al otro" que causaba pérdida silenciosa de eventos en edición simultánea.

---

## 11. APIs Externas

| API | Uso | Clave |
|-----|-----|-------|
| Nager.Date | Feriados por país/año | Sin clave |
| Open-Meteo | Clima por coordenadas | Sin clave |
| Express backend | Proyectos, templates, auth | `.env`: `NUXT_PUBLIC_API_URL` |

---

## 12. Filosofía del Proyecto

**Este proyecto está diseñado para ser embebido como componente dentro de una aplicación mayor**, no para ser una app standalone de producción con toda la infraestructura que eso implicaría.

Por eso:
- **No agregar capas de seguridad** que correspondan al sistema huésped (auth, roles, permisos)
- **No incorporar librerías grandes** si la funcionalidad es alcanzable con lo que ya hay o con código simple
- **No diseñar para escala** — no hay necesidad de paginación, cache servers, queues, ni optimizaciones prematuras
- **No asumir requisitos futuros** — construir solo lo que se pide, la app mayor se encargará de lo que le corresponde
- Mantener el bundle lo más liviano posible para facilitar la integración

---

## 13. Fuera de Alcance (v1)

- Manejo de horarios detallados
- Vistas horarias o semanales complejas
- Persistencia personalizada por usuario
- Múltiples proveedores de weather
- Lógica avanzada multi-zona entre calendarios
- Automatizaciones complejas más allá de dependencias base
- Traducción automática inteligente de nombres de eventos

---

## 14. Riesgos del Producto

- Mezclar Proyecto y Calendario en desarrollo o UX
- Complejizar demasiado la interfaz y romper la familiaridad
- Implementar dependencias sin reglas claras de recálculo
- Generar conflictos de herencia entre organización y calendario
- Tratar weather o feriados como extras cuando en realidad son parte operativa del sistema
- Confundir "visibilidad" de feriados con "aplicación lógica" de feriados
- No definir bien el desacople de nombres bilingües en eventos
- No dejar claro que el orden manual dentro del stage es un orden de lista y no un cambio de fecha

---

## 15. Convenciones de Desarrollo

- **Sin TypeScript** — JS puro en todo el proyecto
- **Pruebas:** `pnpm test` en cada repo. Front: `tests/*.verify.mjs` con node puro (fechas, días hábiles, dependencias, nombres bilingües). Back: `tests/*.verify.mjs` con una base en memoria tomada de `Relations/back/node_modules` (nunca la real). Si cambias lógica de fechas o nombres, agrega el caso a la prueba.
- **Auto-import** de stores, composables y utils (configurado en `nuxt.config.js`)
- **Componentes** sin prefijo de path (`pathPrefix: false`)
- Nuevos componentes: ir a la carpeta semánticamente correcta, no crear todo en raíz
- Si una funcionalidad crece, extraer en subcarpeta propia (ej: `components/events/`)
- No meter lógica de negocio pesada dentro de componentes; usar stores o composables

---

## 16. Guías por Usuario

---

### 🎬 Jorge (`jorge@unabase.com`) — Productor de Series

**Perfil:** Experto en producción audiovisual, sin conocimientos de programación. Conoce el negocio a fondo pero no el código.

**Cómo colaborar con Jorge:**

- **No mostrar código** salvo que lo pida explícitamente. Cuando sea inevitable, explicarlo en términos simples de negocio ("esto guarda los datos del proyecto" en vez de "esto hace un upsert en Supabase").
- **Escuchar primero:** Si Jorge propone una funcionalidad, entender el problema de negocio antes de diseñar cualquier solución técnica. Hacer preguntas como: ¿Cuándo pasaría esto? ¿Quién lo usa? ¿Qué problema resuelve?
- **Guiar sin bloquear:** Si pide algo técnicamente complejo, explicar las implicancias en términos de usuario (tiempo, datos, experiencia) sin rechazarlo de plano.
- **Organización del código:** Si Jorge quiere agregar funcionalidades nuevas significativas, proponer siempre estructurarlas en su propia carpeta dentro de `components/`, nunca apilar todo en un solo archivo o carpeta existente.
- **Validar negocio al nivel de Jorge:** Cuando hable de etapas de producción, tipos de proyecto, flujos de aprobación, versiones de un calendario o coordinación con directores y agencias — estar a la altura. Ese es su territorio.

**Reglas especiales:**

1. **Al iniciar una tarea:** Antes de empezar, preguntar a Jorge si quiere que se lea alguno de los documentos de referencia y ofrecerle la lista disponible:
   - `docs/prd-resumen.md` — visión del producto, principios y reglas de negocio
   - `docs/arquitectura.md` — cómo está organizada la app
   - `docs/componentes.md` — qué hace cada parte de la pantalla
   - `docs/flujos/creacion-proyecto.md` — cómo se crea un calendario
   - `docs/flujos/dependencias.md` — cómo se calculan las fechas automáticas
   - `docs/flujos/compartir.md` — cómo funciona el link de compartir
   - `docs/flujos/exportar-pdf.md` — cómo se genera el PDF y el versionado
   - `docs/flujos/feriados-clima.md` — cómo funcionan los feriados y el clima

2. **Al completar una tarea:** Actualizar los archivos `.md` afectados (`CLAUDE.md`, docs de flujos o componentes) para reflejar cualquier cambio en la funcionalidad, nuevos componentes o flujos modificados.

3. **Al terminar una funcionalidad nueva:** Preguntar a Jorge si quiere subir esos cambios a GitHub y crear el PR correspondiente.

4. **No dejar que Jorge modifique directamente la estructura de archivos** si no es necesario. Si quiere hacerlo, proponer la estructura correcta y hacerlo por él.

---

### 💻 Johann (`johann@unabase.com`) — Desarrollador Senior

**Perfil:** Desarrollador senior con contexto completo del proyecto.

**Cómo colaborar con Johann:**

- Comunicación técnica directa: nombres de archivos, líneas específicas, patrones de arquitectura.
- Discutir trade-offs de implementación sin simplificar.
- Si propone un cambio arquitectural, evaluar impacto en stores, composables y persistencia.
- Puede y debe modificar estructura de carpetas cuando tenga sentido.
- Asumir que conoce Vue 3 Composition API, Pinia, Nuxt 3 y el motor de dependencias.

---

## 17. Entorno Local de Desarrollo

Ambos proyectos están en `~/Documents/Code/unabase/Calendar/`:

| Proyecto | Carpeta | Puerto | Comando |
|----------|---------|--------|---------|
| Front (Nuxt 3) | `~/Documents/Code/unabase/Calendar/front` | 3000 | `pnpm dev` |
| Back (Node/Express) | `~/Documents/Code/unabase/Calendar/back` | 4000 | `pnpm dev` |

---

### Cómo funciona el back (`scheduleBack`)

**Stack:** Node.js · Express · MongoDB Atlas (Mongoose) · JWT · AWS S3/SES

**Estructura de archivos:**
```
scheduleBack/
├── app.js                        # Express: cors, bodyParser, morgan, /health, /api router
├── bin/
│   ├── server.js                 # Entrada producción
│   └── dev_server.js             # Entrada desarrollo (con nodemon)
├── routes/index.js               # Auto-descubre y monta todas las carpetas de apiServices/
├── apiServices/
│   ├── auth/                     # register, login, googleLogin, renew, forgot/reset-password
│   ├── users/                    # CRUD de usuarios, preferencias (schedulePrefs)
│   ├── organizations/            # CRUD de organización, scheduleSettings (cities, holidays)
│   ├── projects/                 # CRUD de proyectos/calendarios (modelo espeja el del front)
│   └── scheduleTemplates/        # Templates reutilizables de estructura de eventos
├── middleware/
│   ├── auth.js                   # isAuth — valida JWT y adjunta req.user
│   └── errorHandler.js           # Manejo centralizado de errores
├── helpers/
│   └── upload.js                 # Multer + AWS S3 para subida de imágenes
└── config/
    ├── default.js                # Conexión MongoDB según DB_USE (dev/prod)
    └── logger.js                 # Winston logger global
```

**Flujo general:**
1. El cliente (front) envía JWT en el header `Authorization: Bearer <token>`
2. `middleware/auth.js` valida el token y adjunta el usuario a `req.user`
3. El header `Organization` identifica la organización activa
4. Cada servicio en `apiServices/` sigue el patrón: `routes → controller → dao → model`
5. Los proyectos en MongoDB tienen exactamente la misma estructura de datos que usan los stores del front

**Modelos principales:**
- `User` — usuario con `schedulePrefs` (lang, weekStart, tempUnit, dateFormat)
- `Organization` — productora/estudio con `scheduleSettings` (cities, defaultHolidays) y lista de `users` con roles
- `ScheduleProject` — calendario completo: events, stages, groups, cities, holidays, share config
- `ScheduleTemplate` — template de eventos reutilizable

**Variables de entorno requeridas (`.env`):**
- `DB_USE` — `dev` o `prod` (selecciona DB_DEV o DB_PROD)
- `DB_USER`, `DB_PASS`, `DB_DEV`, `DB_PROD` — MongoDB Atlas
- `SECRET` — firma de JWT (debe coincidir con `newBack`)
- `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `REGION`, `BUCKET_NAME_FILES` — S3 para imágenes
- `SES_EMAIL_AUTH` — email remitente AWS SES
- `URL_FRONT` — origin permitido en links de email

---

## 18. Puntos de Atención

- **Guardado y concurrencia:** todo PUT de proyecto pasa por `_putProject()` (nunca hagas un `useApi().put('/projects/:id')` suelto): ese método adjunta `baseRev`, adopta el `rev` que devuelve el servidor y maneja el 409. El PUT del backend maneja `rev`/`updatedAt`/`createdAt` (están en `PROTECTED`, el cliente no los dicta). El PATCH `/daily` usa el mismo control de `rev`/409 (sin tocar `updatedAt`, para no reordenar la lista).
- El motor de dependencias (`useDependencyEngine.js`) hace un sort topológico; cualquier cambio en lógica de fechas debe respetar el orden de resolución.
- `stores/projects.js` es el archivo más crítico (~2.300 líneas). Cambios deben ser quirúrgicos.
- La versión legacy en `calendario-produccion.html` tiene lógica de negocio útil como referencia, pero no se modifica.
- El campo `dateMode: 'auto'` en eventos indica que la fecha es calculada por dependencia — no sobre-escribir manualmente esos valores sin pasar por el motor.
- **Feriados:** la visibilidad visual y el impacto en cálculo de Business Days son independientes. No confundirlos al implementar.
- **Versionado:** Draft no incrementa versión; Official Version sí. Cambios visuales (incluyendo cambio de idioma) no activan asterisco. Usar `setProjectLang()` en vez de `updateProject()` para cambiar idioma.
- **Colores:** gris siempre reservado para feriados. No ofrecerlo como opción de proyecto.
- **Logo de la organización:** se sube al servidor (`PUT /organizations/:id/logo`, `stores/settings.js`). Tamaño máximo aceptado: 512 KB, validado en `handleLogoUpload()` de `SettingsModal.vue`. El **logo del cliente** de cada calendario va en `clientLogo` del proyecto (achicado a 128 px, tope ~150 KB en el back).
- **Eliminar un calendario es recuperable** (dic 2026): el back lo apaga (`isActive:false`, `deletedAt`, `deletedBy`) en vez de borrarlo, y todas las rutas por id lo ignoran. Se recupera desde Archivados → **Eliminados recientemente** (`DeletedCalendarsModal.vue`, `GET /projects/deleted`, `PATCH /projects/:id/restore`); vuelve sin link público ni feed. Los apagados por eliminar la organización no aparecen ahí. Cualquier miembro puede eliminar y recuperar.
- **Link combinado de Google Calendar y código del calendario** (dic 2026): ver `docs/flujos/compartir.md` §2b. `code` del proyecto se cambia con `setProjectCode()` (no activa el asterisco); la regla de sugerencia está duplicada en front y back y la prueba `project-code` las compara.
- **Fallas de acciones optimistas:** archivar, eliminar y las plantillas cambian la pantalla antes de que conteste el servidor; si falla, se muestra un aviso y se deshace (`_failNotice` en `projects.js`).
- **Ventana de editar evento (`CalendarView.vue`):** las etapas y departamentos salen del calendario DUEÑO del evento (`evModalProject`), no del seleccionado — en la vista combinada son distintos.
- **Color de eventos:** la barra usa SIEMPRE el color del calendario (color madre). Si una etapa tiene color propio distinto, se muestra como cuadradito chico al final de la barra (pantalla y PDF). Elegir el color del calendario ya no borra los colores de etapa.
- **Key Dates:** se renderizan con el color del calendario oscurecido (`color-mix` en pantalla, `keyBg()` en el PDF) y texto blanco, con ★, tanto en la vista calendario (`CalendarMonth.vue`) como en el PDF (`print/[id].vue`).
- **`setProjectLang()`** — acción en `projects.js` que guarda el idioma del proyecto sin activar `hasChanges`. Usar siempre este método para cambios de idioma, nunca `updateProject()` con `{ lang }`.
- **Detección de dependencias circulares:** `hasCircularDep()` de `useDependencyEngine` está conectada en `EventRow.vue → updateDepEvent()`. Se ejecuta antes de guardar cualquier nueva dependencia.
