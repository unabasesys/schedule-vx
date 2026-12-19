export function uid() {
  return Math.random().toString(36).slice(2, 10)
}

export function esc(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/**
 * Add N days to a date string.
 * @param {string} dateStr   - ISO date "YYYY-MM-DD"
 * @param {number} n         - days to add (negative = subtract)
 * @param {'calendar'|'business'} dayType
 * @param {Set<string>|null} holidayDates - active project holiday dates to skip in business mode
 */
export function addDays(dateStr, n, dayType = 'calendar', holidayDates = null) {
  let d = new Date(dateStr + 'T12:00:00')
  if (dayType === 'calendar') {
    d.setDate(d.getDate() + n)
  } else {
    let added = 0
    const step = n >= 0 ? 1 : -1
    while (added < Math.abs(n)) {
      d.setDate(d.getDate() + step)
      const dow = d.getDay()
      const ds  = ymd(d)
      if (dow !== 0 && dow !== 6 && (!holidayDates || !holidayDates.has(ds))) added++
    }
  }
  return ymd(d)
}

export function subtractDays(dateStr, n, dayType = 'calendar', holidayDates = null) {
  return addDays(dateStr, -n, dayType, holidayDates)
}

/**
 * Achica una imagen (File) a `max` px por lado y la devuelve como data URL WebP (PNG si
 * el navegador no codifica WebP). Para logos chicos que viajan dentro del documento.
 */
export function imageFileToSmallDataUrl(file, max = 128) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('read'))
    reader.onload = () => {
      const img = new Image()
      img.onerror = () => reject(new Error('decode'))
      img.onload = () => {
        const scale  = Math.min(1, max / Math.max(img.width, img.height))
        const canvas = document.createElement('canvas')
        canvas.width  = Math.max(1, Math.round(img.width  * scale))
        canvas.height = Math.max(1, Math.round(img.height * scale))
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height)
        let url = canvas.toDataURL('image/webp', 0.9)
        if (!url.startsWith('data:image/webp')) url = canvas.toDataURL('image/png')
        resolve(url)
      }
      img.src = reader.result
    }
    reader.readAsDataURL(file)
  })
}

/**
 * Fin de un evento: LA regla, la misma en calendario, PDF, Eventos, el modal, las
 * dependencias y el Daily. Hasta nov-2026 cada vista tenía la suya (unas sin feriados,
 * otras contando siempre el día de inicio) y el mismo evento terminaba en fechas
 * distintas según dónde se mirara.
 *
 * - Un día → termina en su fecha, sea hábil o no.
 * - Días corridos → inicio + (n − 1).
 * - Días hábiles → n días hábiles; el inicio cuenta SOLO si es hábil (un evento que
 *   empieza en feriado o fin de semana no "gasta" ese día). Igual que el PDF.
 *
 * @param {string} start  YYYY-MM-DD
 * @param {number} duration
 * @param {'calendar'|'business'} dayType
 * @param {Set<string>|null} holidayDates  feriados activos del calendario del evento
 */
export function eventEndDate(start, duration, dayType = 'calendar', holidayDates = null) {
  if (!start) return start
  const n = Math.max(1, Number(duration) || 1)
  if (n === 1) return start
  if (dayType !== 'business') return addDays(start, n - 1)
  let count = isBusinessDay(start, holidayDates) ? 1 : 0
  let current = start
  while (count < n) {
    current = addDays(current, 1)
    if (isBusinessDay(current, holidayDates)) count++
  }
  return current
}

/**
 * Inversa de eventEndDate para el modal: cuántos días tiene el rango [from, to].
 * En hábiles cuenta solo los hábiles (mínimo 1).
 */
export function durationFromRange(from, to, dayType = 'calendar', holidayDates = null) {
  if (!from || !to || to < from) return 1
  if (dayType !== 'business') {
    const diffMs = new Date(to + 'T12:00:00') - new Date(from + 'T12:00:00')
    return Math.round(diffMs / 86400000) + 1
  }
  let count = 0, current = from
  while (current <= to) {
    if (isBusinessDay(current, holidayDates)) count++
    current = addDays(current, 1)
  }
  return Math.max(1, count)
}

/**
 * Años de feriados que hacen falta para calcular los eventos: el de cada inicio y el
 * SIGUIENTE, porque un evento de fin de año termina en enero y el 1-ene es feriado.
 * Cargar solo los años de inicio dejaba fuera ese 1-ene.
 */
export function holidayYearsFor(events, extraYears = []) {
  const years = new Set(extraYears)
  for (const e of events || []) {
    if (!e?.date) continue
    const y = Number(e.date.slice(0, 4))
    years.add(y); years.add(y + 1)
  }
  if (!years.size) years.add(new Date().getFullYear())
  return [...years]
}

/**
 * Return true if a date string falls on a valid business day.
 * @param {string} dateStr
 * @param {Set<string>|null} holidayDates - active holiday dates to treat as non-working
 */
export function isBusinessDay(dateStr, holidayDates = null) {
  if (!dateStr) return false
  const dow = new Date(dateStr + 'T12:00:00').getDay()
  return dow !== 0 && dow !== 6 && (!holidayDates || !holidayDates.has(dateStr))
}

/**
 * Return the nearest valid business day to dateStr.
 * Rules per spec:
 *   Saturday  → search backward (Friday direction) first
 *   Sunday    → search forward  (Monday direction) first
 *   Weekday holiday → alternate backward / forward from the date
 * @param {string} dateStr
 * @param {Set<string>|null} holidayDates
 */
export function nearestBusinessDay(dateStr, holidayDates = null) {
  if (isBusinessDay(dateStr, holidayDates)) return dateStr

  function offset(d, n) {
    const dt = new Date(d + 'T12:00:00')
    dt.setDate(dt.getDate() + n)
    return ymd(dt)
  }

  const dow = new Date(dateStr + 'T12:00:00').getDay()

  if (dow === 6) {
    // Saturday → backward first
    for (let i = 1; i <= 14; i++) {
      const d = offset(dateStr, -i)
      if (isBusinessDay(d, holidayDates)) return d
    }
  } else if (dow === 0) {
    // Sunday → forward first
    for (let i = 1; i <= 14; i++) {
      const d = offset(dateStr, i)
      if (isBusinessDay(d, holidayDates)) return d
    }
  } else {
    // Weekday holiday → alternate backward / forward
    for (let i = 1; i <= 14; i++) {
      const prev = offset(dateStr, -i)
      if (isBusinessDay(prev, holidayDates)) return prev
      const next = offset(dateStr, i)
      if (isBusinessDay(next, holidayDates)) return next
    }
  }
  return dateStr // fallback
}

/**
 * "YYYY-MM-DD" for a Date, read in the LOCAL calendar.
 *
 * Never use `toISOString().split('T')[0]` for this: that reads the date in UTC, so a
 * Date built from local parts comes back shifted a day whenever the local clock and
 * UTC disagree about which day it is — which is most of every evening in the Americas.
 * The date strings in this app ARE the user's calendar days, so they have to be read
 * the way the user reads them.
 */
export function ymd(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function isoToday() {
  return ymd(new Date())
}

const MONTHS_SHORT_ES = ['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic']
const MONTHS_SHORT_EN = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']

/**
 * When something happened, phrased the way a person would say it: relative while
 * that still carries information ("hace 4 min"), absolute once it doesn't
 * ("el 3 jun, 14:20" beats "hace 5 días" when you're deciding whether to trust
 * what's on your screen). Returns '' for a missing or unparseable value, so
 * callers can render nothing rather than "Invalid Date".
 */
export function fmtWhen(value, en = false) {
  if (!value) return ''
  const d = new Date(value)
  if (isNaN(d.getTime())) return ''

  const mins = Math.floor((Date.now() - d.getTime()) / 60000)
  if (mins < 0)   return ''                                     // clock skew — say nothing
  if (mins < 1)   return en ? 'just now'     : 'recién'
  if (mins < 60)  return en ? `${mins} min ago` : `hace ${mins} min`
  const hrs = Math.floor(mins / 60)
  if (hrs < 24)   return en ? `${hrs}h ago`  : `hace ${hrs} h`

  // The preposition belongs here, not at the call sites: every caller drops this
  // into a sentence ("Ana guardó este calendario ___", "Actualizado ___ por Ana")
  // and only the absolute form needs one.
  const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  return en
    ? `on ${MONTHS_SHORT_EN[d.getMonth()]} ${d.getDate()}, ${time}`
    : `el ${d.getDate()} ${MONTHS_SHORT_ES[d.getMonth()]}, ${time}`
}

/**
 * Participants of a daily event, each with the role (`title`) the directory has for
 * them — "Ana Pérez · Productora". The role is looked up at render time instead of
 * being baked into the saved `participants` string, so changing a cargo in Contacts
 * updates every event that person is in.
 *
 * Order matches what the event stored: linked contacts first, then ad-hoc names.
 * Anyone whose contact can't be resolved (deleted from the directory, or the
 * directory hasn't loaded yet) is recovered from the saved string, so a participant
 * never disappears just because we couldn't look them up.
 *
 * @param {object} item          - daily event
 * @param {object} contactById   - map of contact id → contact
 * @param {object} [contactByName] - map of lowercased name → contact, or null if
 *                                 ambiguous; used to give legacy events their roles
 * @returns {Array<{name: string, role: string}>}
 */
export function participantEntries(item, contactById = {}, contactByName = {}) {
  const ids   = Array.isArray(item?.participantIds)   ? item.participantIds   : []
  const extra = Array.isArray(item?.participantNames) ? item.participantNames : []
  const saved = String(item?.participants || '').split(',').map(s => s.trim()).filter(Boolean)

  const roleFor = (name) => contactByName?.[String(name || '').trim().toLowerCase()]?.title || ''

  const out  = []
  const seen = new Set()
  const push = (name, role) => {
    if (!name) return
    out.push({ name, role: role || '' })
    seen.add(name)
  }

  for (const id of ids) {
    const c = contactById?.[id]
    if (c?.name) push(c.name, c.title)
  }
  for (const n of extra) push(n, roleFor(n))
  for (const n of saved) if (!seen.has(n)) push(n, roleFor(n))

  return out
}

/**
 * The order of a day in a call sheet. The clock decides first; inside the same slot
 * the manual order the user dragged into place decides.
 *
 * Several events starting at the same time is normal on a shoot (three 11:00 makeup
 * calls, say), so the tiebreaker has to be something the user controls rather than
 * whatever order the events happened to be created in. Events that nobody has dragged
 * have no `order` and all tie at 0 — Array#sort is stable, so those days keep exactly
 * the order they had before this existed.
 *
 * Both the screen and the printed call sheet sort through here, on purpose: an order
 * you can drag is worthless if the PDF prints a different one.
 */
export function sortDailyItems(items = []) {
  const P = { 'All Day': 0, 'AM': 1, 'PM': 4, 'TBD': 5 }
  const bucket = (i) => (i.timeType === 'specific_time' ? 2 : (P[i.timeLabel] ?? 5))
  return [...items].sort((a, b) => {
    const ab = bucket(a), bb = bucket(b)
    if (ab !== bb) return ab - bb
    if (ab === 2) {
      const byClock = (a.specificTime || '').localeCompare(b.specificTime || '')
      if (byClock) return byClock
    }
    return (a.order ?? 0) - (b.order ?? 0)
  })
}

/** True when two daily events sit in the same time slot — same clock time, or same label. */
export function sameDailySlot(a, b) {
  if (!a || !b) return false
  if ((a.timeType || '') !== (b.timeType || '')) return false
  if (a.timeType === 'specific_time') return (a.specificTime || '') === (b.specificTime || '')
  return (a.timeLabel || '') === (b.timeLabel || '')
}

/**
 * Lowercased name → contact, but only for names that belong to exactly one contact.
 * Two people called "Ana" make the name useless as a key, and guessing which cargo
 * to print is worse than printing none.
 */
export function contactsByUniqueName(contacts = []) {
  const m = {}
  for (const c of contacts) {
    const k = String(c?.name || '').trim().toLowerCase()
    if (!k) continue
    m[k] = k in m ? null : c
  }
  return m
}

export function toDisplayTemp(c, unit) {
  return unit === 'F' ? Math.round(c * 9 / 5 + 32) : c
}

export function tempSymbol(unit) {
  return unit === 'F' ? '°F' : '°C'
}

/**
 * Convert HH:MM from one IANA timezone to another for a given calendar date.
 * Returns 'HH:MM' (24h) or null on error.
 */
export function convertTimezone(dateStr, timeHHMM, fromTz, toTz) {
  if (!dateStr || !timeHHMM || !fromTz || !toTz || fromTz === toTz) return timeHHMM
  try {
    const [y, mo, d] = dateStr.split('-').map(Number)
    const [h, mi]    = timeHHMM.split(':').map(Number)
    const naiveUTC   = new Date(Date.UTC(y, mo - 1, d, h, mi, 0))
    const shown = new Intl.DateTimeFormat('en-US', {
      timeZone: fromTz, hour: '2-digit', minute: '2-digit', hour12: false,
    }).format(naiveUTC)
    const [shRaw, sm] = shown.split(':').map(Number)
    const sh      = shRaw === 24 ? 0 : shRaw  // Intl returns "24:00" for midnight
    const diffMin = (h * 60 + mi) - (sh * 60 + sm)
    const realUTC  = new Date(naiveUTC.getTime() + diffMin * 60000)
    return new Intl.DateTimeFormat('en-US', {
      timeZone: toTz, hour: '2-digit', minute: '2-digit', hour12: false,
    }).format(realUTC)
  } catch { return null }
}

/** Format HH:MM (24h) as "h:MM AM/PM" */
export function fmt12h(timeHHMM) {
  if (!timeHHMM) return ''
  const [h, m] = timeHHMM.split(':').map(Number)
  const period = h >= 12 ? 'PM' : 'AM'
  const h12    = h % 12 || 12
  return `${h12}:${String(m).padStart(2, '0')} ${period}`
}

/**
 * Build a human-readable sentence describing an event's dependency.
 * Used by the calendar bar tooltip and the event edit modal.
 *
 * @param {object} ev          - the dependent event (has .name, .nameEN, .dep)
 * @param {object|null} refEv  - the base event ev.dep.eventId points to (null if missing)
 * @param {'es'|'en'} lang
 * @returns {string} a one-line explanation
 */
export function describeDependency(ev, refEv, lang = 'es') {
  const isEN = lang === 'en'
  const dep  = ev?.dep
  if (!dep?.eventId) return isEN ? 'No dependency' : 'Sin dependencia'

  const thisName = eventDisplayName(ev, isEN ? 'en' : 'es')
  if (!refEv) {
    return isEN
      ? `"${thisName}" depends on a deleted or inactive event`
      : `"${thisName}" depende de un evento eliminado o desactivado`
  }

  const refName  = eventDisplayName(refEv, isEN ? 'en' : 'es')
  const days     = dep.days    ?? 1
  // Day type comes from the event's own config, not the dep
  const dayType  = ev.durDayType || 'calendar'
  const anchor   = dep.anchor  || 'start'
  const rel      = dep.relation || 'after'
  const paused   = !dep.active

  if (isEN) {
    const anchorLabel = anchor === 'end' ? 'ends' : 'starts'
    const head = paused ? `(Paused) "${thisName}" would start` : `"${thisName}" starts`
    if (rel === 'same' || days === 0) {
      return `${head} the same day "${refName}" ${anchorLabel}`
    }
    const dayLabel = days === 1 ? 'day' : 'days'
    const relLabel = rel === 'after' ? 'after' : 'before'
    return `${head} ${days} ${dayLabel} ${relLabel} "${refName}" ${anchorLabel}`
  } else {
    const anchorLabel = anchor === 'end' ? 'termine' : 'comience'
    const head = paused ? `(Pausada) "${thisName}" empezaría` : `"${thisName}" empieza`
    if (rel === 'same' || days === 0) {
      return `${head} el mismo día en que "${refName}" ${anchorLabel}`
    }
    const dayLabel = days === 1 ? 'día' : 'días'
    const relLabel = rel === 'after' ? 'después de que' : 'antes de que'
    return `${head} ${days} ${dayLabel} ${relLabel} "${refName}" ${anchorLabel}`
  }
}

// ── Nombres de evento bilingües ──────────────────────────────────────────────
// Un evento guarda name (ES) y nameEN. Si el usuario solo escribió el nombre en un
// idioma, el otro debe mostrar ESE mismo texto ("Shoot Day 1" en ambos), nunca el
// placeholder con que se creó ("Nuevo evento" / "New event").
const PLACEHOLDER_EVENT_NAMES = new Set(['nuevo evento', 'new event'])
export function isPlaceholderEventName(s) {
  return !String(s || '').trim() || PLACEHOLDER_EVENT_NAMES.has(String(s).trim().toLowerCase())
}
export function eventDisplayName(ev, lang) {
  if (!ev) return ''
  const mine  = lang === 'en' ? ev.nameEN : ev.name
  const other = lang === 'en' ? ev.name   : ev.nameEN
  if (isPlaceholderEventName(mine) && !isPlaceholderEventName(other)) return other
  return mine || other || ''
}
// Campos a guardar cuando el usuario escribe `val` como nombre en `lang`. El otro
// idioma se actualiza también si no tenía traducción propia (vacío, placeholder o
// igual al nombre anterior); si ya tenía una traducción distinta, se respeta.
export function eventNameFields(ev, val, lang) {
  const key = lang === 'en' ? 'nameEN' : 'name'
  const otherKey = lang === 'en' ? 'name' : 'nameEN'
  const fields = { [key]: val, nameCustomized: true }
  const other = ev?.[otherKey]
  if (!ev || isPlaceholderEventName(other) || other === ev[key] || other === eventDisplayName(ev, lang)) fields[otherKey] = val
  return fields
}

// ── Código del calendario (link combinado de Google Calendar) ──────────────────
// Máx. 3 letras o números, en mayúsculas: marca cada evento en Google ("[W27] Shoot
// Day 1"). GEMELO de `normCode` / `suggestCode` en back/helpers/ical.js: si cambia la
// regla, cambia en los dos (el back usa la sugerencia cuando no hay código guardado).
export function normProjectCode(s) {
  return String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3)
}

// Wendy's 2027 → W27 · Valspar → VAL. Inicial + año si hay un año 20xx en el cliente o
// el nombre; si no, las tres primeras letras del cliente (o del nombre).
export function suggestProjectCode(project = {}) {
  const letters = String(project.client || project.name || '').normalize('NFD')
    .replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '')
  const year = `${project.client || ''} ${project.name || ''}`.match(/\b20(\d{2})\b/)
  if (!letters) return year ? 'C' + year[1] : 'CAL'
  if (year) return letters[0] + year[1]
  return letters.slice(0, 3)
}

// El código que de verdad se usa: el guardado o, si no hay, la sugerencia.
export function projectCode(project = {}) {
  return normProjectCode(project.code) || suggestProjectCode(project)
}
