<template>
  <div class="preview-shell">
    <DialogModal />

    <!-- ── Screen-only top bar ──────────────────────────────────── -->
    <div class="preview-top">
      <div class="preview-brand">unabase <em>Calendar</em></div>
      <div class="preview-meta">{{ printTypeLabel }} · PDF preview · A4 landscape · 297 × 210 mm</div>
      <button class="preview-print-btn" :class="{ loading: downloading }" @click="downloadPdf" :disabled="downloading">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
          <polyline points="7 10 12 15 17 10"/>
          <line x1="12" y1="15" x2="12" y2="3"/>
        </svg>
        {{ downloading ? (isEN ? 'Generating…' : 'Generando…') : (isEN ? 'Download PDF' : 'Descargar PDF') }}
      </button>
    </div>

    <!-- ── Holidays unavailable — screen only, never part of the PDF ──── -->
    <div v-if="holidaysFailed" class="preview-warn">
      <span>
        {{ isEN
          ? "Couldn't load the holiday list, so holidays are missing and business-day dates in this PDF may be wrong."
          : 'No se pudo cargar la lista de feriados: no aparecen en el PDF y las fechas por días hábiles pueden estar equivocadas.' }}
      </span>
      <button class="preview-warn-btn" :disabled="retryingHolidays" @click="retryHolidays">
        {{ retryingHolidays ? (isEN ? 'Retrying…' : 'Reintentando…') : (isEN ? 'Retry' : 'Reintentar') }}
      </button>
    </div>

    <!-- ── Not found ────────────────────────────────────────────── -->
    <div v-if="loading" class="preview-empty">
      Cargando proyecto...
    </div>
    <div v-else-if="loadError || !project" class="preview-empty">
      No se pudo cargar el proyecto. Cerrá esta pestaña y volvé a abrir el PDF desde el calendario.
    </div>

    <!-- ── Pages ────────────────────────────────────────────────── -->
    <template v-else-if="project">
      <div
        v-for="(page, pageIdx) in pages"
        :key="pageIdx"
        class="page"
      >
        <!-- Page header -->
        <div class="page-head">
          <div class="wordmark">
            <img v-if="orgLogo" :src="orgLogo" class="org-logo" alt="logo" />
            <div class="logo">{{ orgWordmark.first }}<em v-if="orgWordmark.last"> {{ orgWordmark.last }}</em></div>
            <div class="wordmark-divider"></div>
            <div class="product">{{ isEN ? 'Production Schedule' : 'Calendario de Producción' }}</div>
          </div>
          <!-- Logo del cliente (opcional), centrado en la cabecera de cada página. -->
          <img v-if="project.clientLogo" :src="project.clientLogo" class="client-logo" alt="" />
          <div class="doc-info">
            <div>
              <span class="doc-project-label">Project</span>
              &nbsp;
              <span class="doc-project-title">{{ project.name || project.client }}</span>
            </div>
            <div class="doc-version" :class="{ 'doc-version--draft': isDraft }">
              {{ versionLabel }}
            </div>
            <div v-if="lastUpdatedStr" class="doc-last-updated">
              <span class="doc-project-label">{{ isEN ? 'Last updated' : 'Última actualización' }}</span>
              &nbsp;<span class="doc-date">{{ lastUpdatedStr }}</span>
            </div>
          </div>
        </div>

        <!-- Calendars stack (one per month on this page) -->
        <div class="calendars" :data-count="page.months.length">
          <div
            v-for="(monthData, mi) in page.months"
            :key="mi"
            class="calendar"
          >
            <!-- Calendar header (project info line) -->
            <div class="cal-head">
              <div class="swatch" :style="{ background: project.color || '#D64545' }"></div>
              <div class="month-label">
                {{ monthData.monthName }}&nbsp;<span class="year">{{ monthData.year }}</span>
              </div>
              <div class="cal-sep"></div>
              <div class="info-row">
                <div
                  v-for="f in infoFields"
                  v-show="f.v"
                  :key="f.k"
                  class="field"
                >
                  <span class="k">{{ f.k }}</span>
                  <span class="v">{{ f.v }}</span>
                </div>
              </div>
            </div>

            <!-- Month grid -->
            <div class="cal-body">
              <div class="month-grid">

                <!-- Day-of-week header -->
                <div class="dow-row">
                  <div
                    v-for="(d, i) in DOW_LABELS"
                    :key="i"
                    :class="['dow', i >= 5 ? 'weekend' : '']"
                  >{{ d }}</div>
                </div>

                <!-- Week rows -->
                <div
                  v-for="(week, wi) in monthData.weeks"
                  :key="wi"
                  class="week-row"
                >
                  <!-- Day cells -->
                  <div
                    v-for="(day, di) in week.days"
                    :key="di"
                    :class="[
                      'day',
                      day.isWeekend ? 'weekend' : '',
                      day.isOut     ? 'out'     : '',
                      day.isToday   ? 'today'   : '',
                      day.isHoliday ? 'holiday' : '',
                    ]"
                  >
                    <!-- Day number -->
                    <div class="num">
                      <span>{{ day.date }}</span>
                      <span v-if="day.isFirstOfMonth" class="month-tag">{{ day.monthAbbr }}</span>
                    </div>

                    <!-- Pills at their computed tops (multi-day bars run through the gaps),
                         then the room the bars take below them, then holidays in gray -->
                    <div
                      v-if="day.pointEvents.length"
                      class="ev-stack ev-stack--placed"
                    >
                      <template v-for="ev in day.pointEvents" :key="ev._id">
                        <div
                          v-if="ev.type === 'holiday' && day.laneReserve > 0 && ev === day.pointEvents.find(e => e.type === 'holiday')"
                          :style="{ height: day.laneReserve + 'px', flexShrink: '0' }"
                        ></div>
                        <div
                          class="pill"
                          :style="{ ...pillStyle(ev), marginTop: ev._gap + 'px', ...(ev._h ? { height: ev._h + 'px', boxSizing: 'border-box', flexShrink: '0' } : {}) }"
                        >
                          <span v-if="ev.keyDate" class="pill-star">★</span>
                          <span class="pill-text" :class="{ 'pill-holiday': ev.type === 'holiday' }" :style="ev._lines ? { WebkitLineClamp: ev._lines } : null">{{ ev.label }}</span>
                          <span v-if="ev.type !== 'holiday' && stageSq(ev.stage)" class="stage-sq" :style="{ background: stageSq(ev.stage) }"></span>
                        </div>
                      </template>
                    </div>
                    <div
                      v-if="day.hiddenCount && day.laneReserve > 0 && !day.pointEvents.some(e => e.type === 'holiday')"
                      :style="{ height: day.laneReserve + 'px', flexShrink: '0' }"
                    ></div>

                    <!-- Events that didn't fit in the cell — printed as a count so the
                         PDF never claims a day is emptier than it is -->
                    <div v-if="day.hiddenCount" class="ev-more">
                      +{{ day.hiddenCount }} {{ isEN ? 'more' : 'más' }}
                    </div>
                  </div>

                  <!-- Span overlay -->
                  <div class="span-layer">
                    <div
                      v-for="(span, si) in week.spans"
                      :key="si"
                      :class="[
                        'span',
                        span.continuesLeft  ? 'continues-left'  : '',
                        span.continuesRight ? 'continues-right' : '',
                      ]"
                      :style="spanBarStyle(span)"
                    >
                      <span v-if="span.continuesLeft"  class="arrow">←</span>
                      <span v-if="span.keyDate" class="span-star">★</span>
                      <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1;">{{ span.label }}</span>
                      <span v-if="stageSq(span.stage)" class="stage-sq stage-sq--span" :style="{ background: stageSq(span.stage) }"></span>
                      <span v-if="span.continuesRight" class="arrow" style="margin-left:auto;">→</span>
                    </div>
                  </div>

                </div><!-- /week-row -->
              </div><!-- /month-grid -->
            </div><!-- /cal-body -->
          </div><!-- /calendar -->
        </div><!-- /calendars -->

        <!-- Page footer -->
        <div class="page-foot">
          <div class="foot-left">Calendar by <span class="foot-url">unabase.com</span></div>
          <div class="foot-center">Confidential · For production use only</div>
          <div class="page-num">{{ pad(pageIdx + 1) }}<span class="page-sep">/</span>{{ pad(pages.length) }}</div>
        </div>

      </div><!-- /page -->
    </template>

  </div>
</template>

<script setup>
definePageMeta({ layout: false })

useHead({
  link: [
    { rel: 'preconnect', href: 'https://fonts.googleapis.com' },
    { rel: 'preconnect', href: 'https://fonts.gstatic.com', crossorigin: '' },
    {
      rel: 'stylesheet',
      href: 'https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,300;0,9..144,400;0,9..144,500;0,9..144,600;1,9..144,300;1,9..144,400;1,9..144,500&family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap',
    },
  ],
})

// ── Constants ─────────────────────────────────────────────────────────────────
const MONTH_FULL_ES = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre']
const MONTH_FULL_EN = ['January','February','March','April','May','June','July','August','September','October','November','December']
const MONTH_ABBR_ES = ['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic']
const MONTH_ABBR_EN = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']

// DOW labels per lang × weekStart
const DOW_MON_ES = ['Lun','Mar','Mié','Jue','Vie','Sáb','Dom']
const DOW_MON_EN = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun']
const DOW_SUN_ES = ['Dom','Lun','Mar','Mié','Jue','Vie','Sáb']
const DOW_SUN_EN = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat']

// Stage → event category (determines solid vs tinted)
const STAGE_SOLID = { sht: true }   // shoot stages get the full project color

// stage key → semantic slot (for solid detection)
const STAGE_TYPE = {
  bid:  'preprod',
  pre:  'preprod',
  sht:  'shoot',
  vpst: 'post',
  spst: 'post',
}

// ── Route & data ───────────────────────────────────────────────────────────────
const route     = useRoute()
const projectId = computed(() => route.params.id)
const isDraft   = computed(() => route.query.draft === '1')
// The calendar's own organization, sent by the tab that opened this one (ShareDropdown).
// The session here comes from localStorage and can belong to another organization, so the
// calendar is asked for with ITS organization, like every other request about it in the
// app. Only a Mongo id gets through: it goes into a header. Without it (an old link), the
// session's, as before.
const docOrg    = computed(() => (/^[0-9a-f]{24}$/i.test(String(route.query.org || '')) ? String(route.query.org) : ''))
// Internal vs client export: when ?type=internal, locked/internal events are
// included in the PDF; otherwise (client, the default) they're hidden.
const includeInternal = computed(() => route.query.type === 'internal')
// "Desde hoy": ?from=YYYY-MM-DD deja fuera lo que terminó antes de esa fecha (no lo borra
// del calendario). Un evento en curso se imprime recortado desde esa fecha.
const fromDate = computed(() => (/^\d{4}-\d{2}-\d{2}$/.test(String(route.query.from || '')) ? String(route.query.from) : ''))

const project          = ref(null)
const orgName          = ref('Mi Productora')
const orgLogo          = ref('')
const lang             = ref('es')
const weekStartCfg     = ref('sun')
const dateFormat       = ref('DD/MM/AA')
const loading          = ref(true)
const loadError        = ref(false)
const resolvedHolidays = ref([]) // { date, items: { name, localName, countryCode }[] }[] — one per date
// The holiday list drives which dates count as business days, so when it can't be
// loaded the bars in this PDF are wrong — and there is nothing on the page to say so.
const holidaysFailed   = ref(false)
const retryingHolidays = ref(false)

// Resolves holiday dates from the calendar's country codes. Non-fatal for the render,
// but a failure is reported on screen (never printed) so nobody sends a client a PDF
// whose business-day dates ignored the holidays.
async function loadHolidays(proj) {
  const holidaysStore = useHolidaysStore()
  const countryCodes  = (proj.holidays || []).map(h => h.countryCode).filter(Boolean)
  if (!countryCodes.length) { holidaysFailed.value = false; return }

  const years = new Set(
    // Inicio y año siguiente (holidayYearsFor): con solo los de inicio, un evento que
    // cruza a enero no veía el 1-ene y la página de enero salía sin Año Nuevo.
    holidayYearsFor(proj.events)
  )
  if (!years.size) years.add(new Date().getFullYear())
  const disabled = new Set(proj.disabledHolidays || [])
  const holMap   = new Map()
  let failed     = false

  try {
    await Promise.all(
      countryCodes.flatMap(cc =>
        [...years].map(async (year) => {
          const hols = await holidaysStore.fetchHolidaysForYear(cc, year)
          if (Array.isArray(hols)) {
            hols.forEach(h => {
              if (disabled.has(h.date)) return
              if (!holMap.has(h.date)) holMap.set(h.date, { date: h.date, items: [] })
              holMap.get(h.date).items.push(h)
            })
          } else {
            failed = true   // null = couldn't load, NOT "this country has no holidays"
          }
        })
      )
    )
  } catch (e) {
    console.warn('print: failed to load holidays', e)
    failed = true
  }

  resolvedHolidays.value = [...holMap.values()]
  holidaysFailed.value   = failed
}

async function retryHolidays() {
  if (retryingHolidays.value || !project.value) return
  retryingHolidays.value = true
  try { await loadHolidays(project.value) } finally { retryingHolidays.value = false }
}

onMounted(async () => {
  const authStore     = useAuthStore()
  const settingsStore = useSettingsStore()
  const holidaysStore = useHolidaysStore()

  authStore.init()

  const prefs = authStore.user?.schedulePrefs || {}
  lang.value         = prefs.lang       || 'es'
  weekStartCfg.value = prefs.weekStart  || 'sun'
  dateFormat.value   = prefs.dateFormat || 'DD/MM/AA'

  if (!authStore.isLoggedIn) {
    loadError.value = true
    loading.value   = false
    return
  }

  try {
    const [proj] = await Promise.all([
      useApi().get(`/projects/${projectId.value}`, docOrg.value ? { Organization: docOrg.value } : {}),
      settingsStore.fetchOrg(docOrg.value || null).catch(e => console.warn('print: fetchOrg failed', e)),
    ])
    project.value = proj
    // Inheritance chain, same as in-app: calendar → org default → user prefs
    if (settingsStore.orgWeekStart) weekStartCfg.value = settingsStore.orgWeekStart
    if (proj.lang)      lang.value         = proj.lang
    if (proj.weekStart) weekStartCfg.value = proj.weekStart
    // The session's organization is only a fallback when it IS the calendar's: otherwise a
    // calendar without a logo would print the logo of another organization.
    const sameOrg = !docOrg.value || docOrg.value === String(authStore.organization?._id || '')
    orgName.value = settingsStore.studioName || (sameOrg ? authStore.organization?.name : '') || 'Mi Productora'
    orgLogo.value = settingsStore.logo || (sameOrg ? authStore.organization?.imgUrl : '') || ''

    await loadHolidays(proj)
  } catch (e) {
    console.warn('print: failed to load project', e)
    loadError.value = true
  } finally {
    loading.value = false
  }
})

// ── Locale helpers ─────────────────────────────────────────────────────────────
const isEN       = computed(() => lang.value === 'en')
// Same two words the Share panel uses — one concept, one name.
const printTypeLabel = computed(() =>
  includeInternal.value
    ? (isEN.value ? 'Internal' : 'Interno')
    : (isEN.value ? 'Client' : 'Cliente')
)
const MONTH_FULL = computed(() => isEN.value ? MONTH_FULL_EN : MONTH_FULL_ES)
const MONTH_ABBR = computed(() => isEN.value ? MONTH_ABBR_EN : MONTH_ABBR_ES)
const DOW_LABELS = computed(() => {
  if (weekStartCfg.value === 'sun') return isEN.value ? DOW_SUN_EN : DOW_SUN_ES
  return isEN.value ? DOW_MON_EN : DOW_MON_ES
})
// Weekend column indices depend on week start
// mon-start → Sat=5, Sun=6; sun-start → Sun=0, Sat=6
const weekendCols = computed(() =>
  weekStartCfg.value === 'sun' ? [0, 6] : [5, 6]
)

// ── Color helpers (derive from project color) ──────────────────────────────────
function hexToRgb(hex) {
  const h = hex.replace('#', '')
  return {
    r: parseInt(h.slice(0, 2), 16),
    g: parseInt(h.slice(2, 4), 16),
    b: parseInt(h.slice(4, 6), 16),
  }
}
// Mix hex color with white at given strength (0=white, 1=full color)
function tint(hex, strength = 0.14) {
  try {
    const { r, g, b } = hexToRgb(hex)
    const mix = (c) => Math.round(c + (255 - c) * (1 - strength))
    return `rgb(${mix(r)},${mix(g)},${mix(b)})`
  } catch { return '#eee' }
}
// Darken hex by a factor (for readable text on tint bg)
function darken(hex, factor = 0.65) {
  try {
    const { r, g, b } = hexToRgb(hex)
    const d = (c) => Math.round(c * factor)
    return `rgb(${d(r)},${d(g)},${d(b)})`
  } catch { return '#333' }
}

// ── Version label ──────────────────────────────────────────────────────────────
const versionLabel = computed(() => {
  const v   = project.value?.version ?? 0
  const hasChanges = project.value?.hasChanges ?? false
  if (isDraft.value) {
    return isEN.value
      ? `Draft v${v}${hasChanges ? '*' : ''}`
      : `Borrador v${v}${hasChanges ? '*' : ''}`
  }
  return isEN.value ? `Version ${v}` : `Versión ${v}`
})

// ── Today ──────────────────────────────────────────────────────────────────────
const todayDate = new Date()
const todayYmd  = ymd(todayDate)
// Format a Date object according to the org's dateFormat setting
function fmtDateObj(d) {
  const dd = String(d.getDate()).padStart(2, '0')
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const yy = String(d.getFullYear()).slice(2)
  return dateFormat.value === 'MM/DD/AA' ? `${mm}/${dd}/${yy}` : `${dd}/${mm}/${yy}`
}

// Format a YYYY-MM-DD string according to the org's dateFormat setting
function fmtDateStr(s) {
  if (!s) return ''
  const [y, m, day] = s.split('-')
  const dd = day.padStart(2, '0')
  const mm = m.padStart(2, '0')
  const yy = y.slice(2)
  return dateFormat.value === 'MM/DD/AA' ? `${mm}/${dd}/${yy}` : `${dd}/${mm}/${yy}`
}

const todayStr = computed(() => fmtDateObj(todayDate))

// ── Last updated ───────────────────────────────────────────────────────────────
// project.updatedAt is an ISO string; extract YYYY-MM-DD part for formatting.
const lastUpdatedStr = computed(() => {
  const iso = project.value?.updatedAt
  if (!iso) return ''
  try {
    const ymdPart = iso.split('T')[0]  // → 'YYYY-MM-DD'
    return fmtDateStr(ymdPart)
  } catch { return '' }
})

// ── Org wordmark (last word in italic) ────────────────────────────────────────
const orgWordmark = computed(() => {
  const parts = orgName.value.trim().split(/\s+/)
  if (parts.length <= 1) return { first: parts[0] || '', last: '' }
  return { first: parts.slice(0, -1).join(' '), last: parts[parts.length - 1] }
})

// ── Project info fields ────────────────────────────────────────────────────────
const infoFields = computed(() => {
  if (!project.value) return []
  const p = project.value
  return [
    { k: isEN.value ? 'Client'        : 'Cliente',         v: p.client        || '' },
    { k: isEN.value ? 'Agency'        : 'Agencia',         v: p.agency        || '' },
    { k: isEN.value ? 'Director'      : 'Director',        v: p.director      || '' },
    { k: isEN.value ? 'Photographer'  : 'Fotógrafo',       v: p.photographer  || '' },
    { k: isEN.value ? 'Exec Producer'    : 'Prod. Ejecutivo',   v: p.ep             || '' },
    { k: isEN.value ? 'Agency Producer' : 'Prod. de Agencia',  v: p.agencyProducer || '' },
  ].filter(f => f.v)
})

// ── Helper: date utilities ─────────────────────────────────────────────────────
function ymd(d) {
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`
}
function parseYmd(s) {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}
function colIndex(d) {
  // Column index 0..6 based on weekStart setting
  return weekStartCfg.value === 'sun'
    ? d.getDay()                 // Sun=0, Mon=1, …, Sat=6
    : (d.getDay() + 6) % 7      // Mon=0, Tue=1, …, Sun=6
}
function startOfCalendarGrid(year, month) {
  const first  = new Date(year, month, 1)
  const offset = colIndex(first)
  return new Date(year, month, 1 - offset)
}
function daysBetween(a, b) {
  return Math.round((b - a) / (24 * 60 * 60 * 1000))
}
function addDaysSimple(dateStr, n) {
  const d = new Date(dateStr + 'T12:00:00')
  d.setDate(d.getDate() + n)
  return ymd(d)
}
function pad(n) {
  return String(n).padStart(2, '0')
}

// ── Business day segment builder (mirrors CalendarMonth.vue segmentation logic) ─
// Returns [{start, end}, ...] — one segment per consecutive business-day run.
// A 6-BD event Mon→Mon (skipping Sat-Sun) yields [{Mon–Fri}, {Mon}].
function buildBusinessSegments(startDate, n, holidayDates) {
  const segments = []
  const d = new Date(startDate + 'T12:00:00')
  let added = 0
  let segStart = null
  let segLast  = null

  while (added < n) {
    const ds  = ymd(d)
    const dow = d.getDay()
    const isBD = dow !== 0 && dow !== 6 && (!holidayDates || !holidayDates.has(ds))

    if (isBD) {
      if (!segStart) segStart = ds
      segLast = ds
      added++
      if (added === n) {
        segments.push({ start: segStart, end: segLast })
        segStart = null
        break
      }
    } else {
      if (segStart) {
        segments.push({ start: segStart, end: segLast })
        segStart = null
        segLast  = null
      }
    }
    d.setDate(d.getDate() + 1)
  }

  if (segStart) segments.push({ start: segStart, end: segLast })
  return segments
}

// ── Calendar-day end date (simple) ────────────────────────────────────────────
function calendarEnd(dateStr, dur) {
  return addDaysSimple(dateStr, dur - 1)
}

// ── Map project events → handoff format ───────────────────────────────────────
const exportEvents = computed(() => {
  if (!project.value) return []
  const p      = project.value
  const result = []

  // Build set of active holiday dates for business-day calculations
  // resolvedHolidays already has disabled ones filtered out (done in onMounted)
  const holidayDates = new Set(resolvedHolidays.value.map(h => h.date))

  // Stage keys that are OFF or deactivated — same rule the calendar view applies.
  // Without it, an event created into a hidden stage (its own `active` flag is still
  // true, because only the OFF cascade clears it) was invisible in the app but
  // printed in the client's PDF.
  const hiddenStageKeys = new Set(
    (p.stages || [])
      .filter(s => s.visible === false || s.active === false)
      .map(s => s.key)
  )

  const from = fromDate.value

  // Project events
  for (const ev of p.events || []) {
    if (!ev.active || !ev.date || (!includeInternal.value && ev.internal)) continue
    if (hiddenStageKeys.has(ev.stage)) continue
    const label   = eventDisplayName(ev, isEN.value ? 'en' : 'es') || (isEN.value ? '(No title)' : '(Sin título)')
    const type    = STAGE_TYPE[ev.stage] || 'preprod'
    const dur     = ev.duration || 1
    const isBusiness = ev.durDayType === 'business'

    if (dur > 1 && isBusiness) {
      // Split into separate segments per consecutive business-day run
      // so span bars never cross weekends or holidays visually.
      const segs = buildBusinessSegments(ev.date, dur, holidayDates)
      segs.forEach((seg, si) => {
        if (from && seg.end < from) return
        const clipped = from && seg.start < from
        result.push({
          kind: 'span', type, stage: ev.stage, start: clipped ? from : seg.start, end: seg.end, label,
          _id: ev.id + '_s' + si, keyDate: !!ev.keyDate, evStart: ev.date, order: ev.order ?? 0,
          _forceContLeft:  si > 0 || clipped,       // viene de segmento anterior (o de antes de "desde")
          _forceContRight: si < segs.length - 1,    // continúa en segmento siguiente
        })
      })
    } else if (dur > 1) {
      const end = calendarEnd(ev.date, dur)
      if (from && end < from) continue
      const clipped = from && ev.date < from
      result.push({ kind: 'span', type, stage: ev.stage, start: clipped ? from : ev.date, end, label, _id: ev.id, keyDate: !!ev.keyDate, evStart: ev.date, order: ev.order ?? 0, ...(clipped ? { _forceContLeft: true } : {}) })
    } else {
      if (from && ev.date < from) continue
      result.push({ kind: 'point', type, stage: ev.stage, date: ev.date, label, _id: ev.id, keyDate: !!ev.keyDate, evStart: ev.date, order: ev.order ?? 0 })
    }
  }

  // Holidays — resolved dates from country codes (disabled ones already excluded)
  for (const h of resolvedHolidays.value) {
    if (from && h.date < from) continue
    const label = holidayLabel(h.items, lang.value)
    result.push({ kind: 'point', type: 'holiday', date: h.date, label: label || 'Holiday', _id: 'hol-' + h.date })
  }

  return result
})

// ── Compute months range from events ──────────────────────────────────────────
const projectMonths = computed(() => {
  const evs = exportEvents.value
  if (!evs.length) return []

  const dates = []
  for (const ev of evs) {
    if (ev.kind === 'point' && ev.type !== 'holiday') dates.push(ev.date)
    if (ev.kind === 'span') { dates.push(ev.start); dates.push(ev.end) }
  }
  if (!dates.length) return []

  dates.sort()
  const first = dates[0]
  const last  = dates[dates.length - 1]

  const [fy, fm] = first.split('-').map(Number)
  const [ly, lm] = last.split('-').map(Number)

  const months = []
  let y = fy, m = fm - 1  // 0-indexed month
  while (y < ly || (y === ly && m <= lm - 1)) {
    months.push({ year: y, month: m })
    m++
    if (m > 11) { m = 0; y++ }
  }
  return months
})

// How many lines a pill label will occupy (1–3). Once the cells are on screen the
// text is measured against the real pill width, word by word, the way the browser
// wraps it: pills now have a fixed height (a span bar can sit right below one), so
// a guess that comes up short would clip the label.
let measureCtx = null
function estimatePillLines(label, keyDate = false, hasSq = false) {
  const text = label || ''
  const cellW = pillTextW.value
  if (cellW && typeof document !== 'undefined') {
    measureCtx ||= document.createElement('canvas').getContext('2d')
    if (measureCtx) {
      measureCtx.font = "500 9.5px 'Inter', -apple-system, sans-serif"
      // Star (8px + 3px gap) and stage square (6px + 3px gap) eat into the text width;
      // 2px of slack for subpixel rounding.
      const w = cellW - (keyDate ? 11 : 0) - (hasSq ? 9 : 0) - 2
      let lines = 1, cur = 0
      const space = measureCtx.measureText(' ').width
      for (const word of text.split(/\s+/).filter(Boolean)) {
        let ww = measureCtx.measureText(word).width
        if (cur > 0 && cur + space + ww <= w) { cur += space + ww; continue }
        if (cur > 0) { lines++; cur = 0 }
        // A word longer than the line breaks (word-break: break-word).
        while (ww > w) { lines++; ww -= w }
        cur = ww
      }
      return Math.min(3, Math.max(1, lines))
    }
  }
  const charsPerLine = keyDate ? 20 : 23
  return Math.min(3, Math.max(1, Math.ceil(text.length / charsPerLine)))
}

// ── How much fits in a day cell ────────────────────────────────────────────────
// Cell height comes from the page layout (fixed A4 page ÷ number of week rows), not
// from its contents, so it can be measured once and trusted. It has to be measured:
// the old fixed budget of "6 lines" was more than a cell actually holds, and `.day`
// clips its overflow, so events the algorithm counted as fitting were rendered
// completely below the fold and disappeared from the client's PDF without a trace.
const PILL_LINE_H = 12.35   // .pill: 9.5px font × 1.3 line-height
const PILL_PAD_V  = 5.5     // .pill: 2.5px top + 3px bottom
const STACK_GAP   = 1.5     // .ev-stack gap
const STACK_PAD_T = 2       // .ev-stack padding-top
const MORE_H      = 12.2    // .ev-more: 8.5px × 1.25 + 1.5px padding-top
const LANE_H      = 19      // span-bar lane pitch, mirrors spanBarStyle()

// Keyed by how many week rows the month has: a 6-row month gets shorter cells than a
// 5-row one, so one global number would over-fill half the pages of a long calendar.
const cellAvailByWeeks = ref({})
// Text width inside a pill (cell inner width minus the pill's 6px side padding).
const pillTextW = ref(0)
let   measurePasses = 0

// px for the stack when nothing has been measured yet (the old 6-line estimate).
const FALLBACK_AVAIL = STACK_PAD_T + 6 * (PILL_LINE_H + PILL_PAD_V) + 5 * STACK_GAP

function availFor(weekCount) {
  const m = cellAvailByWeeks.value
  return m[weekCount] ?? m[Object.keys(m)[0]] ?? FALLBACK_AVAIL
}

// Returns true once there were cells to measure.
function measureCells() {
  if (measurePasses > 3) return true   // guard: a surprise resize must not loop forever
  const next = { ...cellAvailByWeeks.value }
  let changed = false

  const grids = document.querySelectorAll('.month-grid')
  grids.forEach(grid => {
    const rows = grid.querySelectorAll('.week-row')
    const cell = rows[0]?.querySelector('.day')
    if (!cell) return
    const cs    = getComputedStyle(cell)
    const num   = cell.querySelector('.num')
    const inner = cell.clientHeight - parseFloat(cs.paddingTop || 0) - parseFloat(cs.paddingBottom || 0)
    const avail = inner - (num ? num.getBoundingClientRect().height : 15) - 2   // the two 1px flex gaps
    if (!(avail > 0)) return
    if (Math.abs((next[rows.length] ?? -1) - avail) > 0.5) { next[rows.length] = avail; changed = true }
    const textW = cell.clientWidth - parseFloat(cs.paddingLeft || 0) - parseFloat(cs.paddingRight || 0) - 12
    if (textW > 0 && Math.abs(pillTextW.value - textW) > 0.5) { pillTextW.value = textW; changed = true }
  })

  // Cell height comes from the page layout, not from the contents, so this settles
  // on the first pass instead of oscillating.
  if (changed) { measurePasses++; cellAvailByWeeks.value = next }
  return grids.length > 0
}

// The pages live behind an async boundary, so they aren't in the DOM yet even on a
// post-flush watcher. Retry until there's something to measure. Deliberately timers
// and not requestAnimationFrame: this page is opened in a background tab, where rAF
// can be throttled to a standstill and the budget would stay at its estimate.
function scheduleMeasure(tries = 20) {
  if (typeof window === 'undefined') return
  setTimeout(() => {
    if (!measureCells() && tries > 0) scheduleMeasure(tries - 1)
  }, 30)
}

// Called right before the PDF capture: whatever happened with timers, the cells are
// on screen now, so measure and let the re-fit render before html2canvas reads it.
async function ensureMeasured() {
  for (let i = 0; i < 5; i++) {
    if (measureCells()) break
    await new Promise(r => setTimeout(r, 60))
  }
  await nextTick()
}

// ── Lane algorithm (verbatim from handoff render.js) ──────────────────────────
function buildWeekData(weekDates, allEvents, currentMonth, weekCount = 5) {
  const weekStart = weekDates[0]
  const weekEnd   = weekDates[6]

  // Collect span events overlapping this week
  const weekSpans = []
  for (const ev of allEvents) {
    if (ev.kind !== 'span') continue
    const s = parseYmd(ev.start)
    const e = parseYmd(ev.end)
    if (e < weekStart || s > weekEnd) continue
    const clipStart = s < weekStart ? weekStart : s
    const clipEnd   = e > weekEnd   ? weekEnd   : e
    weekSpans.push({
      ...ev,
      startCol:       daysBetween(weekStart, clipStart),
      endCol:         daysBetween(weekStart, clipEnd),
      continuesLeft:  ev._forceContLeft  ?? s < weekStart,
      continuesRight: ev._forceContRight ?? e > weekEnd,
    })
  }

  // ── Vertical placement: same order as the calendar on screen ──
  // The app stacks a week's events by start date and then by their manual order, a
  // one-day event and a multi-day bar alike, and lets an event fill the first gap
  // that fits. The print used to put every multi-day bar on top and the one-day
  // events under them, so "Remote Callbacks" (one day) printed below "Talent
  // Approval" (two days) even though it comes first on the 29th (Jorge, 23/12/2026).
  // Bars are 17px + 2px gap (LANE_H); pills vary with their line count, so this
  // places by height instead of by lane: each event goes at the lowest top where it
  // overlaps nothing already placed in any of its days.
  const weekPoints = []
  weekDates.forEach((date, d) => {
    const dateStr = ymd(date)
    for (const ev of allEvents) {
      if (ev.kind !== 'point' || ev.type === 'holiday' || ev.date !== dateStr) continue
      const h = STACK_PAD_T + estimatePillLines(ev.label, ev.keyDate, !!stageSq(ev.stage)) * PILL_LINE_H + PILL_PAD_V
      weekPoints.push({ ...ev, startCol: d, endCol: d, h })
    }
  })
  const items = [
    ...weekSpans.map(sp => ({ ref: sp, start: sp.evStart || sp.start, order: sp.order ?? 0, from: sp.startCol, to: sp.endCol, h: LANE_H, len: sp.endCol - sp.startCol })),
    ...weekPoints.map(pt => ({ ref: pt, start: pt.evStart || pt.date, order: pt.order ?? 0, from: pt.startCol, to: pt.endCol, h: pt.h, len: 0 })),
  ].sort((x, y) => (x.start < y.start ? -1 : x.start > y.start ? 1 : 0) || x.order - y.order || y.len - x.len)

  const placed = Array.from({ length: 7 }, () => [])   // per day: [top, bottom) taken
  for (const it of items) {
    const cols = []
    for (let c = it.from; c <= it.to; c++) cols.push(c)
    const candidates = [0, ...cols.flatMap(c => placed[c].map(r => r[1]))].sort((x, y) => x - y)
    const top = candidates.find(t => cols.every(c => placed[c].every(([pt, pb]) => t + it.h <= pt || t >= pb)))
    it.ref.top = top
    for (const c of cols) placed[c].push([top, top + it.h, it.ref.kind === 'span'])
  }

  // Build day cell data
  const days = weekDates.map((date, d) => {
    const dateStr     = ymd(date)
    const dayEvents    = allEvents.filter(ev => ev.kind === 'point' && ev.date === dateStr)
    const isHolidayDay = dayEvents.some(e => e.type === 'holiday')

    // Pills of this day, top to bottom. One that would end below the cell is not
    // printed; it is counted in "+N", and room is kept for that line.
    const avail = availFor(weekCount)
    const pills = weekPoints.filter(pt => pt.startCol === d).sort((x, y) => x.top - y.top)
    let fitted = pills.filter(pt => pt.top + pt.h <= avail)
    if (fitted.length < pills.length) fitted = pills.filter(pt => pt.top + pt.h <= avail - MORE_H)
    const hiddenCount = pills.length - fitted.length

    // In the cell the pills flow one after another: each one's margin is the gap
    // down to its top (where a bar may run through), its height the computed one.
    let cursor = 0
    const placedPills = fitted.map(pt => {
      const gap = pt.top + STACK_PAD_T - cursor
      cursor = pt.top + pt.h
      return { ...pt, _gap: Math.max(0, gap), _h: pt.h - STACK_PAD_T, _lines: Math.round((pt.h - STACK_PAD_T - PILL_PAD_V) / PILL_LINE_H) }
    })
    const holidays = dayEvents.filter(e => e.type === 'holiday')
      .map((e, i) => ({ ...e, _gap: i === 0 && !placedPills.length ? STACK_PAD_T : STACK_GAP }))

    return {
      date:           date.getDate(),
      dateStr,
      isWeekend:      weekendCols.value.includes(d),
      isOut:          date.getMonth() !== currentMonth,
      isToday:        dateStr === todayYmd,
      isFirstOfMonth: date.getDate() === 1,
      monthAbbr:      MONTH_ABBR.value[date.getMonth()],
      isHoliday:      isHolidayDay,
      pointEvents:    [...placedPills, ...holidays],
      hiddenCount,
      // Room the bars take below the last pill, so "+N" and holidays don't sit under one.
      laneReserve:    Math.max(0, Math.max(0, ...placed[d].filter(r => r[2]).map(r => r[1])) - cursor),
    }
  })

  return { days, spans: weekSpans }
}

// ── Build pages ────────────────────────────────────────────────────────────────
const pages = computed(() => {
  const months = projectMonths.value
  if (!months.length) return []

  // One month per page (handoff spec)
  return months.map(({ year, month }) => {
    const gridStart = startOfCalendarGrid(year, month)
    const rows      = []

    for (let w = 0; w < 6; w++) {
      const weekDates = []
      for (let d = 0; d < 7; d++) {
        const date = new Date(gridStart)
        date.setDate(gridStart.getDate() + w * 7 + d)
        weekDates.push(date)
      }

      // Stop once a row has no day of this month left in it.
      //
      // This used to test the END of the week and the START of the NEXT one, which is
      // outside the month for the row that holds the last days of almost every month —
      // so that row was dropped: June's page ended on the 27th, August's on the 29th,
      // and an event on Aug 30–31 was in no page at all. The last days were only
      // visible in the leading row of the following month's page, and for the final
      // month of a calendar, nowhere.
      if (weekDates.every(d => d.getMonth() !== month)) break

      rows.push(weekDates)
    }

    // Row count first: it sets the height of every cell in this month, which is what
    // decides how many events fit before the cell clips them.
    const weeks = rows.map(weekDates => buildWeekData(weekDates, exportEvents.value, month, rows.length))

    return {
      months: [{
        year,
        month,
        monthName: MONTH_FULL.value[month],
        weeks,
      }],
    }
  })
})

// Measure the cells once they're on screen, so the per-cell event budget above is the
// real one instead of an estimate. 'post' matters: the pages don't exist in the DOM
// until after the render this fires from.
watch(pages, () => scheduleMeasure(), { flush: 'post', immediate: true })

// ── Style helpers — stage color when set, project color as fallback ────────────
// Cuadradito de etapa: solo si la etapa tiene color propio distinto al del calendario.
function stageSq(stageKey) {
  const c = stageColorByKey.value[stageKey]
  return c && c !== project.value?.color ? c : null
}
const stageColorByKey = computed(() => {
  const map = {}
  for (const s of project.value?.stages || []) if (s.color) map[s.key] = s.color
  return map
})

// Fondo de un evento clave (★): el color de la etapa/calendario (igual que en pantalla,
// también para entregas), oscurecido para que destaque.
function keyBg(stageKey) {
  return darken(project.value?.color || '#2A4F9E', 0.72)
}

function typeStyle(type, stageKey) {
  // Color madre: siempre el del calendario. La etapa va como cuadradito (stageSq).
  const hex = project.value?.color || '#2A4F9E'

  if (type === 'holiday') return { bg: '#e8e8e8', fg: '#888888', dot: '#aaaaaa', solid: false }
  if (type === 'delivery') return { bg: '#111111', fg: '#ffffff', dot: '#111111', solid: true }

  // shoot → full stage/project color (solid)
  if (type === 'shoot') return { bg: hex, fg: '#ffffff', dot: hex, solid: true }

  // all other types → light tint bg, darkened stage/project color for text/dot
  const fg  = darken(hex, 0.70)
  const bg  = tint(hex, 0.14)
  const dot = hex
  return { bg, fg, dot, solid: false }
}

function pillStyle(ev) {
  const s = typeStyle(ev.type, ev.stage)
  // Evento clave (★): color de la etapa/calendario más intenso, no negro.
  if (ev.keyDate) return { background: keyBg(ev.stage), color: '#fff' }
  return { background: s.bg, color: s.fg }
}

function spanBarStyle(span) {
  const left  = (span.startCol / 7) * 100
  const width = ((span.endCol - span.startCol + 1) / 7) * 100
  const top   = 24 + span.top

  if (span.keyDate) {
    return {
      left:       `calc(${left}% + 3px)`,
      width:      `calc(${width}% - 6px)`,
      top:        `${top}px`,
      background: keyBg(span.stage),
      color:      '#fff',
    }
  }

  const s    = typeStyle(span.type, span.stage)
  const base = {
    left:       `calc(${left}% + 3px)`,
    width:      `calc(${width}% - 6px)`,
    top:        `${top}px`,
    background: s.bg,
    color:      s.fg,
  }
  if (!s.solid) base.borderLeft = `2px solid ${s.dot}`
  return base
}

// ── PDF download ───────────────────────────────────────────────────────────────
const downloading = ref(false)

async function downloadPdf() {
  if (downloading.value || !project.value) return
  downloading.value = true

  try {
    await ensureMeasured()   // never capture a page whose cells were fitted by guess
    const [{ default: html2canvas }, { default: jsPDF }] = await Promise.all([
      import('html2canvas'),
      import('jspdf'),
    ])

    // Build filename: OrgName_Client_Agency_Project_Version
    const slug = (s) => (s || '').trim().replace(/\s+/g, '_')
    const parts = [
      slug(orgName.value),
      slug(project.value.client),
      slug(project.value.agency),
      slug(project.value.name),
      slug(versionLabel.value),
    ].filter(Boolean)
    const filename = parts.join('_') + '.pdf'

    const pageEls = document.querySelectorAll('.page')
    const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' })

    for (let i = 0; i < pageEls.length; i++) {
      if (i > 0) pdf.addPage()
      const canvas = await html2canvas(pageEls[i], {
        scale: 3,
        useCORS: true,
        backgroundColor: '#ffffff',
        logging: false,
        allowTaint: true,
        imageTimeout: 0,
        onclone(clonedDoc) {
          clonedDoc.querySelectorAll('img').forEach(img => {
            img.style.filter = 'none'
            img.style.mixBlendMode = 'normal'
            img.style.imageRendering = 'high-quality'
          })
        },
      })
      // Render to PNG (lossless — no JPEG compression artifacts on text/images)
      const imgData = canvas.toDataURL('image/png')
      pdf.addImage(imgData, 'PNG', 0, 0, 297, 210, '', 'FAST')
    }

    pdf.save(filename)
  } catch (err) {
    console.error('PDF download failed:', err)
    useDialog().alert({
      title: isEN.value ? 'PDF generation failed' : 'Error al generar el PDF',
      body:  isEN.value ? 'Please try again.'      : 'Intentá de nuevo.',
    })
  } finally {
    downloading.value = false
  }
}
</script>

<style>
/* ── Reset + base ─────────────────────────────────────────────── */
*, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

:root {
  --ink:       #111111;
  --ink-2:     #2b2b2b;
  --muted:     #6b6b6b;
  --muted-2:   #9a9a9a;
  --line:      #d9d9d9;
  --line-soft: #ececec;
  --paper:     #ffffff;
}

html, body {
  height: auto !important;
  overflow: visible !important;
  background: #e7e5e0;
  font-family: 'Inter', -apple-system, sans-serif;
  color: var(--ink);
  -webkit-font-smoothing: antialiased;
  font-feature-settings: "ss01", "cv11", "tnum";
}

/* ── Preview shell ────────────────────────────────────────────── */
.preview-shell {
  padding: 40px 24px 80px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 28px;
}

/* ── Screen-only top bar ──────────────────────────────────────── */
.preview-top {
  width: 100%;
  max-width: 1123px;
  display: flex;
  align-items: baseline;
  gap: 16px;
  padding: 0 4px;
}
.preview-brand {
  font-family: 'Fraunces', serif;
  font-weight: 500;
  font-size: 22px;
  letter-spacing: -0.01em;
}
.preview-brand em { font-style: italic; font-weight: 400; color: var(--muted); }

/* Warning strip — screen only (hidden in @media print, and html2canvas only
   captures .page elements, so it can never end up in the client's PDF) */
.preview-warn {
  width: 100%; max-width: 1123px;
  display: flex; align-items: center; gap: 12px;
  padding: 9px 14px; border-radius: 8px;
  background: rgba(224, 82, 82, .1);
  border: 1px solid rgba(224, 82, 82, .4);
  color: #b93b3b; font-size: 12.5px; line-height: 1.45;
}
.preview-warn-btn {
  margin-left: auto; flex-shrink: 0;
  padding: 5px 12px; border-radius: 6px;
  border: 1px solid rgba(224, 82, 82, .5);
  background: #fff; color: #b93b3b;
  font-size: 12px; font-weight: 600; font-family: inherit; cursor: pointer;
}
.preview-warn-btn:hover:not(:disabled) { background: rgba(224, 82, 82, .08); }
.preview-warn-btn:disabled { opacity: .6; cursor: default; }
.preview-meta {
  font-size: 11px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--muted);
  flex: 1;
}
.preview-print-btn {
  display: flex; align-items: center; gap: 6px;
  padding: 8px 18px;
  background: var(--ink); color: #fff;
  border: none; border-radius: 7px;
  font-family: 'Inter', sans-serif; font-size: 12px; font-weight: 600;
  cursor: pointer; letter-spacing: 0.01em;
  transition: opacity .15s;
}
.preview-print-btn:hover { opacity: .82; }
.preview-print-btn.loading { opacity: .6; cursor: wait; }

.preview-empty {
  font-size: 14px; color: var(--muted); padding: 60px;
}

/* ── Page (A4 landscape) ──────────────────────────────────────── */
.page {
  width: 1123px;
  height: 794px;
  background: var(--paper);
  box-shadow:
    0 1px 1px rgba(0,0,0,.04),
    0 20px 40px -10px rgba(0,0,0,.12),
    0 40px 80px -20px rgba(0,0,0,.08);
  padding: 22px 30px 18px;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

/* ── Page header ─────────────────────────────────────────────── */
.page-head {
  position: relative;
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--ink);
  margin-bottom: 10px;
  flex-shrink: 0;
}
.wordmark { display: flex; align-items: center; gap: 10px; }
.client-logo {
  position: absolute; left: 50%; bottom: 8px; transform: translateX(-50%);
  height: 38px; width: auto; max-width: 150px; object-fit: contain;
}
.org-logo {
  height: 32px; width: auto; max-width: 120px; object-fit: contain; flex-shrink: 0;
}
.wordmark .logo {
  font-family: 'Fraunces', serif;
  font-weight: 500; font-size: 22px;
  letter-spacing: -0.02em; line-height: 1;
}
.wordmark .logo em { font-style: italic; font-weight: 400; }
.wordmark-divider { width: 1px; height: 16px; background: var(--line); align-self: center; }
.wordmark .product {
  font-size: 11px; letter-spacing: 0.12em; text-transform: uppercase;
  color: var(--muted); font-weight: 500;
}
.doc-info {
  display: flex; align-items: baseline; gap: 24px;
  font-size: 10.5px; letter-spacing: 0.08em; text-transform: uppercase;
  color: var(--muted); font-weight: 500;
}
.doc-project-label { color: var(--muted-2); }
.doc-project-title {
  color: var(--ink); font-weight: 500;
  letter-spacing: -0.005em; text-transform: none; font-size: 12px;
}
.doc-version { color: var(--ink); }
.doc-version--draft { color: #c04040; }
.doc-date {
  font-family: 'JetBrains Mono', monospace;
  letter-spacing: 0.02em; text-transform: none;
}
.doc-last-updated {
  display: flex; align-items: baseline; gap: 0;
  white-space: nowrap;
}

/* ── Calendars stack ─────────────────────────────────────────── */
.calendars {
  flex: 1; display: flex; flex-direction: column; gap: 10px; min-height: 0;
}
.calendars[data-count="1"] .calendar { flex: 1; }
.calendars[data-count="2"] .calendar { flex: 1; }
.calendars[data-count="3"] .calendar { flex: 1; }

/* ── Single calendar ─────────────────────────────────────────── */
.calendar {
  display: flex; flex-direction: column; min-height: 0;
  border-top: 0.5px solid var(--ink);
  padding-top: 8px; overflow: hidden;
}
.calendar:first-child { border-top: none; padding-top: 0; }

/* Project info line */
.cal-head {
  display: flex; align-items: center;
  padding: 0 0 6px;
  font-size: 10.5px; letter-spacing: 0.02em;
  flex-shrink: 0;
}
.cal-head .swatch {
  width: 18px; height: 18px; border-radius: 4px; flex-shrink: 0; margin-right: 12px;
}
.cal-head .month-label {
  font-family: 'Fraunces', serif;
  font-weight: 500; font-size: 32px;
  letter-spacing: -0.025em; line-height: 1;
  color: var(--ink); margin-right: 4px; white-space: nowrap;
}
.cal-head .month-label .year {
  font-style: italic; font-weight: 400; color: var(--muted); margin-left: 6px;
}
.cal-sep {
  width: 1px; height: 14px; background: var(--line); margin: 0 14px; flex-shrink: 0;
}
.info-row {
  display: flex; align-items: center; flex: 1; overflow: hidden; min-width: 0;
}
.field {
  display: flex; align-items: baseline; gap: 6px;
  padding-right: 14px; white-space: nowrap;
  overflow: hidden; text-overflow: ellipsis; flex-shrink: 0;
}
.field + .field { border-left: 1px solid var(--line); padding-left: 14px; }
.field .k {
  font-size: 8px; letter-spacing: 0.12em; text-transform: uppercase;
  color: var(--muted-2); font-weight: 500;
}
.field .v { font-size: 10.5px; color: var(--ink); font-weight: 500; letter-spacing: -0.005em; }

/* ── Calendar body / grid ────────────────────────────────────── */
.cal-body { flex: 1; display: flex; flex-direction: column; min-height: 0; }

.month-grid {
  display: flex; flex-direction: column;
  flex: 1; min-height: 0;
  border-left: 0.5px solid var(--line);
  border-top: 0.5px solid var(--line);
  overflow: hidden;
}

.dow-row { display: grid; grid-template-columns: repeat(7, 1fr); flex-shrink: 0; }
.dow {
  padding: 5px 8px 6px;
  font-size: 9.5px; letter-spacing: 0.14em; text-transform: uppercase;
  color: var(--muted); font-weight: 500;
  border-right: 0.5px solid var(--line);
  border-bottom: 0.5px solid var(--ink);
  background: #fff;
}
.dow.weekend { color: var(--muted-2); }

.week-row {
  display: grid; grid-template-columns: repeat(7, 1fr);
  position: relative; flex: 1; min-height: 0;
}

.day {
  border-right: 0.5px solid var(--line);
  border-bottom: 0.5px solid var(--line);
  padding: 5px 7px 6px;
  overflow: hidden; display: flex; flex-direction: column;
  background: #fff; gap: 1px; min-height: 0;
}
.day.out      { background: #fbfbfb; }
.day.out .num { color: #c9c9c9; }
.day.weekend:not(.out) { background: #fcfcfc; }
.day.holiday  {
  background: repeating-linear-gradient(135deg, #fff 0 6px, #f3f3f3 6px 7px);
}
.day.today .num span:first-child {
  display: inline-flex; align-items: center; justify-content: center;
  width: 18px; height: 18px; border-radius: 50%;
  background: var(--ink); color: #fff;
  font-size: 11px;
}

.day .num {
  font-family: 'Fraunces', serif;
  font-size: 15px; font-weight: 400; line-height: 1;
  color: var(--ink); letter-spacing: -0.02em;
  margin-bottom: 3px;
  display: flex; align-items: baseline; gap: 5px; flex-shrink: 0;
}
.month-tag {
  font-family: 'Inter', sans-serif;
  font-size: 7.5px; letter-spacing: 0.1em; text-transform: uppercase;
  color: var(--muted-2); font-weight: 500;
}

/* Event pills */
.ev-stack {
  display: flex; flex-direction: column; gap: 1.5px;
  padding-top: 2px;
}
/* Tops come from the layout in buildWeekData (margin-top per pill). */
.ev-stack--placed { gap: 0; padding-top: 0; }
.pill {
  font-size: 9.5px; line-height: 1.3;
  padding: 2.5px 6px 3px; border-radius: 2.5px;
  font-weight: 500; letter-spacing: -0.005em;
  display: flex; align-items: flex-start; gap: 3px;
}
.stage-sq {
  width: 6px; height: 6px; border-radius: 1.5px; flex-shrink: 0;
  margin-left: auto; margin-top: 3px; box-shadow: 0 0 0 0.75px #fff;
  -webkit-print-color-adjust: exact; print-color-adjust: exact;
}
.stage-sq--span { margin-top: 0; align-self: center; margin-left: 4px; }
.pill-text {
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
  word-break: break-word;
}
.pill-holiday { font-style: italic; }
.ev-more {
  font-size: 8.5px; line-height: 1.25; font-weight: 600;
  color: #8a94a0; padding: 1.5px 6px 0;
}
.pill .dot { width: 4px; height: 4px; border-radius: 50%; flex-shrink: 0; margin-top: 3px; }
.pill-star { font-size: 8px; flex-shrink: 0; margin-top: 2px; color: #F5C518; line-height: 1; }
.span-star { font-size: 8px; flex-shrink: 0; color: #F5C518; line-height: 1; margin-right: 2px; }

/* Span bars */
.span-layer { position: absolute; inset: 0; pointer-events: none; }
.span {
  position: absolute; height: 17px;
  font-size: 10px; line-height: 17px; padding: 0 6px;
  border-radius: 2.5px; white-space: nowrap; overflow: hidden;
  font-weight: 600; letter-spacing: 0.01em;
  display: flex; align-items: center; gap: 4px;
}
.span.continues-left  { border-top-left-radius: 0;  border-bottom-left-radius: 0;  padding-left: 4px; }
.span.continues-right { border-top-right-radius: 0; border-bottom-right-radius: 0; padding-right: 4px; }
.span .arrow { font-size: 9px; opacity: .7; flex-shrink: 0; }

/* ── Page footer ─────────────────────────────────────────────── */
.page-foot {
  margin-top: 8px; padding-top: 6px;
  border-top: 1px solid var(--ink); flex-shrink: 0;
  display: flex; align-items: baseline; justify-content: space-between;
  position: relative;
  font-size: 8px; letter-spacing: 0.06em; color: var(--muted);
}
.foot-left {
  font-family: 'Fraunces', serif; font-style: italic;
  font-size: 8.5px; letter-spacing: 0; color: var(--ink); font-weight: 400;
}
.foot-url {
  font-family: 'JetBrains Mono', monospace; font-style: normal;
  color: var(--muted); font-size: 7.5px; letter-spacing: 0.02em;
}
.foot-center {
  position: absolute; left: 50%; transform: translateX(-50%);
  text-transform: uppercase; font-size: 7px; letter-spacing: 0.15em;
}
.page-num {
  font-family: 'JetBrains Mono', monospace;
  font-size: 8px; letter-spacing: 0.02em; color: var(--ink);
}
.page-sep { color: var(--muted-2); margin: 0 2px; }

/* ── Print ───────────────────────────────────────────────────── */
@page { size: A4 landscape; margin: 0; }

@media print {
  html, body { background: #fff; }
  .preview-shell { padding: 0; gap: 0; background: #fff; }
  .preview-top   { display: none; }
  .preview-warn  { display: none; }
  .page {
    box-shadow: none;
    page-break-after: always;
    width: 297mm;
    height: 210mm;
  }
  .page:last-child { page-break-after: auto; }
}
</style>
