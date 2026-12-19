import { defineStore } from 'pinia'
import { uid, fmtWhen, holidayYearsFor } from '~/utils/helpers'
import { MASTER_TEMPLATE, DEFAULT_STAGES, DEFAULT_GROUPS, DEFAULT_CITIES, STAGE_ORDER } from '~/utils/constants'
import { usePersist } from '~/composables/usePersist'
import { useDependencyEngine } from '~/composables/useDependencyEngine'
import { useGlobalStore } from '~/stores/global'
import { useSettingsStore } from '~/stores/settings'

// ── Migration helpers ──────────────────────────────────────────────────────────
function buildMasterMaps() {
  const byId      = {}
  const byEN      = {}
  const byENStage = {}
  MASTER_TEMPLATE.forEach(t => {
    byId[t.id] = t
    if (t.nameEN) {
      byEN[t.nameEN] = t
      byENStage[t.nameEN + '|' + t.stage] = t
    }
  })
  return { byId, byEN, byENStage }
}

function fixEvent(ev, maps) {
  const { byId, byEN, byENStage } = maps
  if (ev.active == null)    ev.active    = true
  if (ev.completed == null) ev.completed = false
  if (!ev.dep) ev.dep = { active: false, eventId: '', relation: 'after', days: 1, broken: false }
  if (!ev.nameEN)     ev.nameEN     = ev.name || ''
  if (!ev.groups)     ev.groups     = []
  if (!ev.dateMode)   ev.dateMode   = 'manual'
  if (!ev.durDayType) ev.durDayType = 'calendar'
  if (ev.keyDate       == null) ev.keyDate       = false
  if (ev.internal      == null) ev.internal      = false
  if (ev.nameCustomized == null) ev.nameCustomized = false

  const stageKey = (n) => n + '|' + (ev.stage || '')
  const entry = (ev.templateId && byId[ev.templateId])
    || byENStage[stageKey(ev.name)]
    || byENStage[stageKey(ev.nameEN)]
    || byEN[ev.name]
    || byEN[ev.nameEN]

  if (entry) {
    if (!ev.templateId || !byId[ev.templateId]) ev.templateId = entry.id
    // Only normalize names from the template if the user hasn't manually edited them.
    // Once nameCustomized is true the names are independent of the master template.
    if (!ev.nameCustomized) {
      if (ev.name === entry.nameEN || ev.name === ev.nameEN) ev.name = entry.name
      ev.nameEN = entry.nameEN || entry.name
    }
  }
}

export function migrateProjects(projects, templates, lang = 'es') {
  const maps = buildMasterMaps()
  projects.forEach(proj => {
    if (!proj.stages)  proj.stages  = []
    proj.stages.forEach((s, i) => {
      if (s.order   == null) s.order   = STAGE_ORDER[s.key] ?? i
      if (s.visible == null) s.visible = true
      if (s.color   === undefined) s.color = null
    })
    // Legacy calendars with no departments field: recover only the ones their events
    // actually use, never the full production set (see createProjectDefaults).
    if (!proj.groups)  proj.groups  = groupsFromEvents(proj.events, proj.lang || lang)
    if (!proj.dailySchedule) proj.dailySchedule = []
    if (!proj.dailyConfig)   proj.dailyConfig   = { timezones: [] }
    if (!proj.holidays)         proj.holidays         = []
    if (!proj.disabledHolidays) proj.disabledHolidays = []
    if (!proj.cities)   proj.cities  = []
    if (proj.version == null)     proj.version    = 0
    if (proj.rev == null)         proj.rev         = 0
    if (proj.hasChanges == null)  proj.hasChanges  = false
    if (proj.hidden == null)      proj.hidden      = false
    if (!proj.lang)               proj.lang        = lang
    if (proj.photographer == null) proj.photographer = ''
    if (!proj.updatedAt) {
      const base = proj.createdAt || ''
      proj.updatedAt = base ? (base.includes('T') ? base : base + 'T00:00:00.000Z') : new Date().toISOString()
    } else if (/^\d{4}-\d{2}-\d{2}$/.test(proj.updatedAt)) {
      proj.updatedAt = proj.updatedAt + 'T00:00:00.000Z'
    }
    // `editedAt` = "last meaningful user edit", used for the sidebar order.
    // The server-managed `updatedAt` is unreliable for this because bulk/automated
    // saves stamp every calendar at once. Seed a missing value from createdAt so the
    // initial order is by creation (newest on top); real user edits bump it to now.
    if (!proj.editedAt) {
      const base = proj.createdAt || proj.updatedAt || ''
      proj.editedAt = base ? (base.includes('T') ? base : base + 'T00:00:00.000Z') : new Date().toISOString()
    } else if (/^\d{4}-\d{2}-\d{2}$/.test(proj.editedAt)) {
      proj.editedAt = proj.editedAt + 'T00:00:00.000Z'
    }
    ;(proj.events || []).forEach(e => fixEvent(e, maps))
  })
  ;(templates || []).forEach(tmpl => {
    if (tmpl.source == null) tmpl.source = tmpl.id === 'builtin-ips' ? 'unabase' : 'org'
    if (tmpl.active == null) tmpl.active = true
    ;(tmpl.events || []).forEach(e => fixEvent(e, maps))
  })
}

// ── Project creation helpers ──────────────────────────────────────────────────
// A calendar starts with NO departments: seeding Casting / Locaciones / Vestuario /
// Arte / Shooting Boards / Post assumes the user shoots commercials, and a law firm
// or an events agency has no use for them. Departments arrive with the template that
// needs them, or the user adds their own with the ＋ chip.
function createProjectDefaults() {
  return { stages: [], groups: [] }
}

// Departments a set of events actually references — so a calendar shows the chips its
// events need and nothing more. DEFAULT_GROUPS only supplies display names for the
// keys of the unabase production template; an unknown key shows as-is.
function groupsFromEvents(events, lang = 'es') {
  const keys = []
  ;(events || []).forEach(e => (e.groups || []).forEach(k => {
    if (k && !keys.includes(k)) keys.push(k)
  }))
  return keys.map(key => {
    const known = DEFAULT_GROUPS.find(g => g.key === key)
    return {
      id: 'g-' + key,
      key,
      name: known ? (lang === 'en' ? known.nameEN : known.name) : key,
      active: true,
    }
  })
}

function eventsFromTemplate(tmpl) {
  const idMap  = {}
  const events = tmpl.events.map((te, i) => {
    const newId = uid()
    idMap[te.id || uid()] = newId
    return {
      id: newId, templateId: te.templateId,
      name: te.name, nameEN: te.nameEN || te.name,
      // Sin copiarlo, fixEvent pisaba en la primera carga los nombres que el template traía editados.
      nameCustomized: !!te.nameCustomized,
      stage: te.stage, active: te.active !== false,
      date: '', dateMode: 'manual',
      duration: te.duration, durDayType: te.durDayType || 'calendar',
      dep: {
        active:   !!(te.dep?.active && te.dep?.eventId),
        eventId:  te.dep?.eventId  || '',
        relation: te.dep?.relation || 'after',
        days:     te.dep?.days     ?? 1,
        dayType:  te.dep?.dayType  || 'calendar',
        anchor:   te.dep?.anchor   || 'start',
        broken:   false,
      },
      notes: '', order: te.order ?? i,
      completed: false, keyDate: false, internal: false,
      groups: te.groups || [],
    }
  })
  events.forEach(e => {
    if (e.dep.eventId && idMap[e.dep.eventId]) e.dep.eventId = idMap[e.dep.eventId]
  })
  return events
}

// ── API helpers (module-level) ────────────────────────────────────────────────
const _syncTimers             = new Map()
const _dailySyncTimers        = new Map()
const _inFlight               = new Map()   // projId → tail of its write chain; serializes saves so we never send a stale baseRev
const _pendingFlush           = new Map()   // projId → { baseRev, writes } sent by an unload flush whose response we couldn't read
const _retries                = new Map()   // projId → consecutive failed writes, for retry backoff
const _creating               = new Set()   // local ids with a create POST in flight
const _createTimers           = new Map()   // local id → retry timer for a failed create
const _createRetries          = new Map()   // local id → consecutive failed creates
const _conflictDialogs        = new Set()   // projIds whose conflict dialog is open
const _unreachable            = new Set()   // projIds the API answers 404/403 for: wrong org, or access lost
const _unreachableDialogs     = new Set()   // projIds whose "wrong organization" notice is open
const _lastFreshCheck         = new Map()   // projId → ts of the last single-calendar probe
let   _lastAllCheck           = 0           // ts of the last whole-org probe
let   _freshTimer             = null        // interval that probes the open calendar
let   _freshListenersOn       = false
let   _savedFade              = null        // timer that hides the "saved" pill
let   _unloadListenerRegistered = false
let   _holidayWarnAt          = 0           // throttles the "holidays unavailable" notice
// Bumped by endSession() (logout). Every request that started before it checks this when
// it comes back and drops its answer: it belongs to an account that is no longer here.
let   _session                = 0

const isMongoId = (id) => /^[0-9a-f]{24}$/i.test(id || '')

// ── Which calendars THIS tab edited and the server hasn't confirmed ───────────
//
// projId → edit counter. Present = edited here since the last write the server
// accepted for it; gone = the server has everything this tab did to it.
//
// save() used to resend every calendar with `hasChanges`, and that flag is not "unsaved"
// (see hasUnsyncedWork below): only "Nueva Versión" clears it, so in practice it is true
// on every calendar in use. One edit anywhere rewrote ALL of them, and the server bumps
// `rev` on each write even when nothing changed. A teammate editing one of those other
// calendars then got a 409 "X guardó este calendario" for a save X never made, their
// screen adopted the server copy, the event they had just added was gone, and so was its
// local backup. Now save() sends only what was really edited here.
//
// A counter and not a flag so a write can tell whether the calendar was edited AGAIN
// while it was on the wire: it only clears the mark if the count is the one it sent.
const _edited = new Map()
const _markEdited = (projId) => {
  if (projId) _edited.set(projId, (_edited.get(projId) || 0) + 1)
}

// ── Local backup of unsaved work ──────────────────────────────────────────────
//
// Until now this store kept everything in memory and nowhere else. That was fine
// while "the save failed" meant "the network blinked", but it is not fine at all
// when a save can fail for hours: on 19-Aug-2026 a tab held four hours of edits that
// no retry could ever land (the session's organization had changed underneath it, so
// every PUT 404'd), and closing that tab would have destroyed all of it. The unload
// flush is not a safety net either — it uses `keepalive`, whose 64 KB quota is shared
// across all in-flight requests, and one real calendar serializes to ~50 KB, so a
// flush of two or more silently sends nothing.
//
// So: every time an edit arms a save, the project also goes to localStorage, and it
// stays there until the server confirms the write. Cheap, synchronous, and it survives
// a closed tab, a crash and a reload.
const BACKUP_PREFIX = 'ub_cal_unsaved_'

const _backupWrite = (proj, orgId) => {
  if (typeof localStorage === 'undefined' || !proj || !isMongoId(proj.id)) return
  const { hidden: _h, conflicted: _c, ...clean } = proj
  const record = JSON.stringify({
    orgId:   orgId || null,
    rev:     proj.rev ?? 0,
    savedAt: new Date().toISOString(),
    project: clean,
  })
  try {
    localStorage.setItem(BACKUP_PREFIX + proj.id, record)
  } catch {
    // Quota. Drop every OTHER backup and keep this one: the calendar being edited
    // right now is the one whose loss would hurt, and a backup we failed to write
    // is indistinguishable from no backup at all.
    try {
      _backupKeys().forEach(k => { if (k !== BACKUP_PREFIX + proj.id) localStorage.removeItem(k) })
      localStorage.setItem(BACKUP_PREFIX + proj.id, record)
    } catch { /* nothing more we can do here */ }
  }
}

const _backupKeys = () => {
  if (typeof localStorage === 'undefined') return []
  const keys = []
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i)
    if (k && k.startsWith(BACKUP_PREFIX)) keys.push(k)
  }
  return keys
}

const _backupClear = (projId) => {
  if (typeof localStorage === 'undefined') return
  try { localStorage.removeItem(BACKUP_PREFIX + projId) } catch { /* ignore */ }
}

// A write must go to the organization that owns the DOCUMENT, which is not always the
// one the session is using: /auth/renew adopts whatever org is current for the account
// on the server, and that changes whenever the user switches org in any other unabase
// app — under a page that is already open, with calendars from the old org still on
// screen. Sending the session's org there made the API answer "Proyecto no encontrado"
// for a calendar that was sitting right in front of the user.
const _orgHeader = (proj) =>
  proj?.organization ? { Organization: String(proj.organization) } : {}

// Compares what a user would call "the same calendar", ignoring the bookkeeping the
// server and this session own: rev/updatedAt move on their own, and hidden/conflicted
// are per-tab UI state that never belonged to the document.
const _sameContent = (a, b) => {
  const strip = (o) => {
    const { rev: _r, updatedAt: _u, editedAt: _e, revAt: _ra, revBy: _rb,
            hidden: _h, conflicted: _c, baseRev: _br, ...rest } = o || {}
    return JSON.stringify(rest)
  }
  return strip(a) === strip(b)
}

const _backupRead = (projId) => {
  if (typeof localStorage === 'undefined') return null
  try {
    const raw = localStorage.getItem(BACKUP_PREFIX + projId)
    return raw ? JSON.parse(raw) : null
  } catch { return null }
}

// Runs `fn` after every write already queued for this project has finished, and hands
// back a promise that settles when THIS write is done.
//
// Writes have to be serialized: each one sends `baseRev` and adopts the rev the server
// assigns, so two in parallel means the second carries a stale guard and 409s against
// its own sibling. That part was already handled — but by bailing out and re-arming a
// timer, which meant `await syncProjectNow()` could resolve without having written
// anything. Queuing keeps the serialization AND makes awaiting mean something, which is
// what the print pages rely on.
// Archivar, eliminar y las plantillas cambian la pantalla al tiro y avisan al servidor
// después. Si el servidor falla, antes solo quedaba una línea en la consola: el
// calendario eliminado reaparecía al recargar, o la plantilla nunca existió, y nadie
// se enteraba. Este aviso lo dice, y quien llama deshace el cambio en pantalla.
// Un 404 no cuenta como falla: lo que se quería borrar ya no estaba.
const _failNotice = (es, en) => {
  try {
    const isEn = useGlobalStore().lang === 'en'
    useNuxtApp().$toast(isEn ? en : es, { type: 'error' })
  } catch { /* toast unavailable */ }
}

const _queueWrite = (projId, fn) => {
  // .catch on the tail: one failed write must not poison the writes behind it.
  const run  = (_inFlight.get(projId) || Promise.resolve()).catch(() => {}).then(fn)
  const tail = run.catch(() => {})
  _inFlight.set(projId, tail)
  // Drop the entry once idle, so `_inFlight.has()` keeps meaning "a write is pending".
  tail.then(() => { if (_inFlight.get(projId) === tail) _inFlight.delete(projId) })
  return run
}

// "This tab is holding work the server doesn't have yet."
//
// Do NOT use `hasChanges` for this. That one is a product flag — "edited since the
// last PUBLISHED PDF version" — it drives the `v0*` asterisk and the New Version
// button, it's stored in Mongo, and it's cleared in exactly one place (bumpVersion).
// So it stays true for the entire life of a calendar in use, which is why reading it
// as "unsaved" silently disabled the freshness sync on every real calendar.
//
// `_retries` belongs here too: after 6 failed attempts _onWriteFailed stops re-arming,
// so there are unsaved edits with no pending timer to point at them.
const hasUnsyncedWork = (projId) =>
  _edited.has(projId) ||
  _inFlight.has(projId) ||
  _syncTimers.has(projId) ||
  _dailySyncTimers.has(projId) ||
  _retries.has(projId) ||
  // `_unreachable` belongs here for the same reason `_retries` does, only more so:
  // that path deliberately cancels every timer and clears the retry count, so without
  // this line a calendar the server refuses would look perfectly synced — and the
  // freshness probe would then adopt the server's older copy right over the edits.
  _unreachable.has(projId)

const normalizeDoc = (doc) => {
  if (!doc) return doc
  const id = doc._id?.toString?.() || doc._id || doc.id
  return { ...doc, id }
}

// ── Store ─────────────────────────────────────────────────────────────────────
export const useProjectsStore = defineStore('projects', {
  state: () => ({
    projects:   [],
    templates:  [],
    selectedId: null,
    loadings: { create: false, copy: false },
    migrationPending: false,
    cloudLoading: false,
    // Save feedback. Until now every write failure was a console.warn, so if the
    // API went down the user kept working for half an hour believing their work
    // was saved. 'error' means there are unsaved changes and we're retrying.
    // 'conflict' is its own state: unlike 'error' it is NOT retrying — it waits for
    // the user to decide, so the pill must not promise a retry that never comes.
    saveState: 'idle',   // 'idle' | 'saving' | 'saved' | 'error' | 'conflict'
    // Who last saved each calendar on the SERVER, and when: projId → { revAt, name }.
    // Kept out of the project documents on purpose — those get replaced wholesale
    // when we adopt a fresh copy, and this has to survive that.
    lastUpdate: {},
  }),

  getters: {
    currentProject: (s) => s.projects.find(p => p.id === s.selectedId) || null,

    // "Last saved <when> by <who>" for the open calendar, or null when we've never
    // seen a write (a brand-new calendar) — in which case the header shows nothing.
    currentLastUpdate: (s) => s.lastUpdate[s.selectedId] || null,

    localOnlyProjects: (s) => s.projects.filter(p => !isMongoId(p.id)),

    // Plain (non-factory) getter — Pinia correctly tracks s.projects and proj.updatedAt
    // as reactive dependencies. Re-evaluates whenever any project's updatedAt changes,
    // which propagates down to filteredProjects and then to the sidebar computed.
    projectsSortedByUpdated: (s) => [...s.projects].sort((a, b) => {
      // Order by last meaningful user edit (editedAt), falling back to the
      // server timestamp / creation date only when editedAt is absent.
      const ta = Date.parse(a.editedAt || a.updatedAt || a.createdAt || '') || 0
      const tb = Date.parse(b.editedAt || b.updatedAt || b.createdAt || '') || 0
      if (tb !== ta) return tb - ta
      return (b.id || '').localeCompare(a.id || '')
    }),

    // Regular function (not arrow) so 'this' accesses the store's other getters.
    // Accessing this.projectsSortedByUpdated in the outer scope registers it as a
    // Pinia-level dependency — when the sorted list changes, this getter re-evaluates
    // and returns a new inner function, causing AppSidebar's computed to re-run.
    filteredProjects(s) {
      const sorted = this.projectsSortedByUpdated
      return (filter, search = '') => {
        let list = sorted.filter(p => p.isActive !== false)
        if (filter === 'archived') {
          list = sorted.filter(p => p.status === 'archived')
        } else if (filter === 'active') {
          list = sorted.filter(p => p.status !== 'archived' && p.isActive !== false)
        }
        if (search) {
          const q = search.toLowerCase()
          list = list.filter(p =>
            (p.name         || '').toLowerCase().includes(q) ||
            (p.client       || '').toLowerCase().includes(q) ||
            (p.agency       || '').toLowerCase().includes(q) ||
            (p.director     || '').toLowerCase().includes(q) ||
            (p.photographer || '').toLowerCase().includes(q) ||
            (p.ep           || '').toLowerCase().includes(q)
          )
        }
        return list
      }
    },

    sortedEvents: () => (proj, filter = 'all', filterKey = false, _lang = 'es') => {
      if (!proj) return []
      const stageOrderMap = {}
      ;(proj.stages || []).forEach(s => { stageOrderMap[s.key] = s.order ?? STAGE_ORDER[s.key] ?? 99 })
      let evs = [...proj.events]
      if (filter === 'active')    evs = evs.filter(e => e.active)
      if (filter === 'conflicts') evs = evs.filter(e => e.active && e.dep?.broken)
      if (filterKey)              evs = evs.filter(e => e.keyDate)
      evs.sort((a, b) => {
        const so = (stageOrderMap[a.stage] ?? 99) - (stageOrderMap[b.stage] ?? 99)
        if (so !== 0) return so
        return (a.order ?? 0) - (b.order ?? 0)
      })
      return evs
    },
  },

  actions: {
    init() {
      const globalStore   = useGlobalStore()
      const authStore     = useAuthStore()

      // UI state — safe to keep locally
      const { getSidebarCollapsed, getView, getGuideHidden } = usePersist()
      globalStore.sidebarCollapsed = getSidebarCollapsed()
      globalStore.currentView      = getView()
      globalStore.guideHidden      = getGuideHidden()

      // Preferences come from the user's schedulePrefs (returned with auth session)
      const prefs = authStore.user?.schedulePrefs || {}
      globalStore.lang       = prefs.lang       || (() => {
        const bl = (typeof navigator !== 'undefined' ? navigator.language : '') || ''
        return bl.toLowerCase().startsWith('es') ? 'es' : 'en'
      })()
      globalStore.weekStart  = prefs.weekStart  || 'sun'
      globalStore.tempUnit   = prefs.tempUnit   || 'C'
      globalStore.dateFormat = prefs.dateFormat || 'DD/MM/AA'

      if (authStore?.isLoggedIn) {
        // Projects, templates and org data always come from the server
        this.loadFromApi()
      }
    },

    async loadFromApi() {
      const authStore = useAuthStore()
      if (!authStore?.isLoggedIn) return
      this.cloudLoading = true
      const session = _session
      try {
        const api = useApi()
        const [apiProjects, apiTemplates] = await Promise.all([
          api.get('/projects'),
          api.get('/schedule-templates'),
        ])
        if (session !== _session) return   // logged out while this was loading

        const normProjects  = apiProjects.map(normalizeDoc)
        const normTemplates = apiTemplates.map(normalizeDoc)
        const globalStore   = useGlobalStore()

        // Apply per-user calendar visibility prefs — each user decides what they see
        const visibilityMap = authStore.user?.schedulePrefs?.calendarVisibility || {}
        normProjects.forEach(p => {
          const pref = visibilityMap[p.id] ?? visibilityMap[p.uid]
          p.hidden = pref !== undefined ? pref : false
        })

        migrateProjects(normProjects, normTemplates, globalStore.lang)

        // Preserve local updatedAt when it's newer than the server's value.
        // This prevents an auth-refresh reload from clobbering unsaved local edits
        // and reverting the sidebar sort order before the debounced sync fires.
        normProjects.forEach(serverProj => {
          const localProj = this.projects.find(p => p.id === serverProj.id)
          if (localProj && localProj.updatedAt > (serverProj.updatedAt || '')) {
            serverProj.updatedAt = localProj.updatedAt
          }
          // Same guard for editedAt so a reload before the debounced sync fires
          // can't revert the sidebar order after a fresh local edit.
          if (localProj && (localProj.editedAt || '') > (serverProj.editedAt || '')) {
            serverProj.editedAt = localProj.editedAt
          }
        })

        // API is the single source of truth — replace local state entirely, except
        // for calendars whose create POST hasn't landed yet: they only exist in
        // memory, so wiping the list here deleted them while a retry was pending.
        const pendingCreates = this.projects.filter(
          p => !isMongoId(p.id) && (_creating.has(p.id) || _createTimers.has(p.id))
        )
        this.projects = [...pendingCreates, ...normProjects]
        // The "edited here" marks pointed at the copies just replaced. Whatever of that
        // work survives comes back through the backups below, which mark it again.
        for (const id of [..._edited.keys()]) if (isMongoId(id)) _edited.delete(id)

        // Built-in IPS template is always bundled locally (never stored per-org in the API)
        const ipsTemplate = this.templates.find(t => t.source === 'unabase')
        this.templates = [
          ...(ipsTemplate ? [ipsTemplate] : []),
          ...normTemplates,
        ]

        // Give back anything this browser is still holding that the server never got.
        // Has to run here: the assignment above replaced the whole list, so without
        // this a reload after a failed save just showed the server's older copy as if
        // nothing had happened.
        this._restoreUnsavedBackups()

        // Open the most recently edited active calendar when there's no selection
        // (every page load starts here — selectedId is not persisted).
        //
        // Sorts by the SAME key as the sidebar (`projectsSortedByUpdated` → editedAt,
        // "last meaningful user edit"). It used to sort by `updatedAt`, which the server
        // deliberately does NOT bump on save (dao.update runs with timestamps:false, so
        // saving doesn't reshuffle the list). That made `updatedAt` mean "last written to
        // Mongo for any reason", so a reload opened a calendar nobody had touched in weeks
        // while the one at the top of the sidebar sat there unselected.
        if (!this.selectedId || !this.projects.find(p => p.id === this.selectedId)) {
          const active = this.projectsSortedByUpdated.filter(
            p => p.status !== 'archived' && p.isActive !== false
          )
          if (active[0]) this.selectedId = active[0].id
        }

        this.migrationPending = false

        // "Last saved by X" comes free with this read — /projects carries revAt/revBy.
        normProjects.forEach(p => this._noteLastUpdate(p))

        try { this.seedInitialData() } catch(e) { console.warn('seedInitialData error', e) }
        this._registerUnloadFlush()
        this._registerFreshnessWatch()
      } catch (err) {
        console.warn('loadFromApi failed:', err)
      } finally {
        this.cloudLoading = false
      }
    },

    // ── Freshness: an open calendar must not silently fall behind ──────────────
    //
    // The app read from the server exactly once, at startup. A tab left open while
    // a teammate saved kept its stale `rev` forever and found out at the worst
    // possible moment: hours later, after the user had already edited on top of old
    // data, when the save came back 409. So ask on the way IN — when the user
    // returns to the calendar — instead of discovering it on the way out.
    //
    //  • Nothing moved         → NOTHING happens. No dialog, no toast, no spinner.
    //                            Someone who works alone never sees a trace of this.
    //  • Moved, nothing unsaved→ adopt the fresh copy and say who saved it.
    //  • Moved, unsaved edits  → leave it alone. Adopting here would be the same
    //                            data loss by the back door; the write path's own
    //                            409 guard owns that case.
    async checkFreshness(projId, { force = false } = {}) {
      const authStore = useAuthStore()
      if (!authStore?.isLoggedIn) return
      const id = projId || this.selectedId
      if (!isMongoId(id)) return
      const proj = this.projects.find(p => p.id === id)
      if (!proj || proj.conflicted) return

      // focus/visibilitychange arrive in bursts; one probe every few seconds is plenty.
      const last = _lastFreshCheck.get(id) || 0
      if (!force && Date.now() - last < 5000) return
      _lastFreshCheck.set(id, Date.now())

      let info
      try {
        info = await useApi().get(`/projects/${id}/rev`, _orgHeader(proj))
      } catch {
        return   // offline or transient. Staying quiet is right: the write path still guards.
      }

      const live = this.projects.find(p => p.id === id)
      if (!live || live.conflicted) return

      // Record who holds the current server version no matter what we do next — the
      // header shows it, and it's true even in the case where we can't adopt.
      if (info?.revAt) {
        this.lastUpdate = {
          ...this.lastUpdate,
          [id]: { revAt: info.revAt, name: this._resolveUserName(info.revBy), userId: info.revBy?.id || null },
        }
      }

      if ((info?.rev ?? 0) <= (live.rev ?? 0)) return   // up to date — say nothing

      // Unsaved work in the tab: don't touch it.
      if (hasUnsyncedWork(id)) return

      // Only claim it was updated once it actually was — the adopt does its own GET,
      // and that request can fail after this point.
      const adopted = await this._adoptServerProject(id, null, { quiet: true })
      if (adopted) this._announceUpdate(id)
    },

    // One request that answers for EVERY calendar, not just the open one: the combined
    // Calendar view renders several at a time, so their events are on screen and can be
    // just as stale. Being a single request no matter how many calendars the org has is
    // what makes it cheap enough to also serve as the periodic tick.
    async checkAllFreshness({ force = false } = {}) {
      const authStore = useAuthStore()
      if (!authStore?.isLoggedIn) return

      if (!force && Date.now() - _lastAllCheck < 5000) return
      _lastAllCheck = Date.now()

      let rows
      try {
        rows = await useApi().get('/projects/revs')
      } catch {
        return   // offline or transient — the write path still guards
      }

      for (const row of rows || []) {
        const id   = String(row?.id || '')
        const live = this.projects.find(p => p.id === id)
        if (!live || live.conflicted) continue

        if (row.revAt) this._noteLastUpdate({ id, revAt: row.revAt, revBy: row.revBy })

        if ((row.rev ?? 0) <= (live.rev ?? 0)) continue
        if (hasUnsyncedWork(id)) continue

        const adopted = await this._adoptServerProject(id, null, { quiet: true })
        if (adopted) this._announceUpdate(id)
      }
    },

    // Says a calendar caught up — and only when that is worth saying: never for one the
    // user isn't looking at (a toast per calendar would be noise, and breaking the
    // silence rule is worse than the problem it solves), and never for the user's own
    // write arriving from another tab.
    _announceUpdate(projId) {
      if (projId !== this.selectedId) return
      const authStore = useAuthStore()
      const info = this.lastUpdate[projId]
      const me   = authStore.user?._id || authStore.user?.id
      if (info?.userId && String(info.userId) === String(me)) return

      const en  = useGlobalStore().lang === 'en'
      const who = info?.name
      try {
        useNuxtApp().$toast(
          who
            ? (en ? `Updated with ${who}'s changes.` : `Actualizado con los cambios de ${who}.`)
            : (en ? "Updated with your team's latest changes." : 'Actualizado con los últimos cambios del equipo.'),
          { type: 'info' },
        )
      } catch { /* toast unavailable */ }
    },

    // Records "last saved by X at Y" from a full project document, where `revBy` is a
    // bare id (only the /rev probe populates it). Cheap enough to call on every read.
    _noteLastUpdate(doc) {
      if (!doc?.id || !doc.revAt) return
      const userId = doc.revBy?._id || doc.revBy?.id || doc.revBy || null
      // The /rev probe populates the user, so it can resolve a name even when the org
      // member list isn't loaded; a full-document read only carries the id. Don't let
      // the poorer source erase what the better one already found.
      const prev = this.lastUpdate[doc.id]
      const name = this._resolveUserName(userId ? { id: userId } : null)
        || (prev && String(prev.userId) === String(userId) ? prev.name : '')
      this.lastUpdate = {
        ...this.lastUpdate,
        [doc.id]: { revAt: doc.revAt, name, userId },
      }
    },

    // Prefer the org member list already in memory (it has real names); fall back to
    // whatever the API sent so we never show a raw id.
    _resolveUserName(revBy) {
      if (!revBy) return ''
      try {
        const settingsStore = useSettingsStore()
        const hit = (settingsStore.users || []).find(u => String(u.id) === String(revBy.id))
        if (hit?.name)  return hit.name
        if (hit?.email) return hit.email
      } catch { /* settings store unavailable */ }
      return revBy.name || revBy.email || ''
    },

    // Probe on the way back to the calendar, plus a slow tick so a tab left in the
    // foreground is never more than ~20s behind. Only while the tab is visible:
    // a backgrounded tab has nobody reading it. Both use the whole-org probe — one
    // request either way, so there's no reason to cover less than everything on screen.
    _registerFreshnessWatch() {
      if (_freshListenersOn || typeof window === 'undefined') return
      _freshListenersOn = true

      const probe = () => {
        if (document.visibilityState !== 'visible') return
        this.checkAllFreshness()
      }
      window.addEventListener('focus', probe)
      window.addEventListener('visibilitychange', probe)
      if (_freshTimer) clearInterval(_freshTimer)
      _freshTimer = setInterval(probe, 20000)
    },

    // Debounced PUT for a single project to the API
    _scheduleSyncProject(projId) {
      // Arming a PUT means there is work here the server doesn't have yet. Marked before
      // the id check: a calendar still being created keeps the mark under its local id,
      // and _apiCreateProject carries it over to the server id.
      _markEdited(projId)
      if (!isMongoId(projId)) return
      const proj = this.projects.find(p => p.id === projId)
      if (proj?.conflicted) return   // autosave paused until the user reloads
      // On disk before anything else: from here until the server confirms the write,
      // this edit exists in exactly two places, and one of them is a browser tab.
      // Keyed to the org the CALENDAR belongs to, not the session's current one —
      // those two can differ, and that difference is what makes the save fail.
      _backupWrite(proj, proj?.organization)
      if (_syncTimers.has(projId)) clearTimeout(_syncTimers.get(projId))
      _syncTimers.set(projId, setTimeout(() => {
        _syncTimers.delete(projId)
        this._putProject(projId)
      }, 1500))
    },

    // Immediate sync — flushes any pending debounce first. Await this before
    // opening the print pages: they re-fetch the project from the API, so a
    // debounced sync still in flight makes the PDF render stale data
    // (classic symptom: PDF one version behind the app).
    //
    // Awaiting this really means "the server has my current state". It used to be
    // possible for it to resolve having written nothing at all: if any write was in
    // flight, _putProject re-armed a 400ms timer and returned immediately, so the
    // print tab opened against the previous revision — the exact PDF-one-version-behind
    // symptom this function exists to prevent. Also drains a pending daily PATCH so
    // the queue below is genuinely empty when we return.
    //
    // And when this tab has nothing pending for the calendar, it writes nothing: the
    // server already has its state, and a PUT anyway would only bump `rev` and hand
    // whoever else has it open a conflict for a save nobody made (opening the draft PDF
    // did exactly that). A write already on the wire may be carrying everything, so that
    // one is awaited first and only what is still unconfirmed after it gets a PUT.
    async syncProjectNow(projId) {
      if (!isMongoId(projId)) return
      let armed = false
      if (_syncTimers.has(projId)) {
        clearTimeout(_syncTimers.get(projId))
        _syncTimers.delete(projId)
        armed = true
      }
      if (_dailySyncTimers.has(projId)) {
        clearTimeout(_dailySyncTimers.get(projId))
        _dailySyncTimers.delete(projId)
        armed = true
      }
      if (!armed) {
        await _inFlight.get(projId)
        if (!_edited.has(projId)) return
      }
      await this._putProject(projId)
    },

    // The single writer for project PUTs. Carries baseRev (optimistic
    // concurrency), adopts the server-assigned rev on success, and on a 409
    // conflict hands off to the conflict flow instead of overwriting.
    //
    // Queued per project (see _queueWrite) rather than skipped-and-retried, so every
    // caller's promise resolves only after ITS write has been through the server, and
    // each write still reads `rev` after the previous one adopted it.
    _putProject(projId) {
      if (!isMongoId(projId)) return Promise.resolve()
      return _queueWrite(projId, () => this._doPutProject(projId))
    },

    async _doPutProject(projId) {
      const proj = this.projects.find(p => p.id === projId)
      if (!proj || proj.conflicted) return

      this.saveState = 'saving'
      // Which edit this payload carries. Taken together with the payload, before the await.
      const sentEdit = _edited.get(projId)
      const session  = _session
      try {
        const { hidden: _hidden, conflicted: _conflicted, ...payload } = proj
        payload.baseRev = proj.rev ?? 0
        const updated = normalizeDoc(await useApi().put(`/projects/${projId}`, payload, _orgHeader(proj)))
        if (session !== _session) return
        const live = this.projects.find(p => p.id === projId)
        if (live) {
          live.rev = updated.rev
          if ((updated.updatedAt || '') > (live.updatedAt || '')) live.updatedAt = updated.updatedAt
        }
        // Edited again while this was on the wire: that edit armed its own PUT and keeps
        // the mark until IT lands.
        if (_edited.get(projId) === sentEdit) _edited.delete(projId)
        // We are now the last writer — say so immediately instead of leaving the header
        // crediting the previous one until the next 20s probe.
        this._noteLastUpdate(updated)
        this._onWriteOk(projId)
      } catch (e) {
        // Logged out meanwhile (a 401 does that itself): no dialog, and above all no retry
        // timer that would fire with whoever signs in next.
        if (session !== _session) return
        if (e.status === 409) {
          await this._handleConflict(projId, e.data?.project)
        } else {
          this._onWriteFailed(projId, e)
        }
      }
    },

    // ── Write outcome: surface it, and retry instead of dropping the edit ───────
    _onWriteOk(projId) {
      _retries.delete(projId)
      _unreachable.delete(projId)
      // The server confirmed the write, so the local copy has no job left to do.
      _backupClear(projId)
      // Another calendar stuck in a conflict still has unsaved work — a successful
      // write here must not paint over that.
      if (this.projects.some(p => p.conflicted)) { this.saveState = 'conflict'; return }
      if (_syncTimers.size || _dailySyncTimers.size || _creating.size || _createTimers.size) {
        this.saveState = 'saving'
        return
      }
      this.saveState = 'saved'
      // Fade the confirmation away so the pill isn't permanent furniture; 'error'
      // never auto-hides, because that one the user needs to keep seeing.
      if (_savedFade) clearTimeout(_savedFade)
      _savedFade = setTimeout(() => {
        if (this.saveState === 'saved') this.saveState = 'idle'
      }, 2500)
    },

    // A failed save used to be a console.warn with no retry, so the edit was gone
    // and the UI looked normal. Retry with backoff and keep the state visible.
    _onWriteFailed(projId, err) {
      console.warn('Project sync failed:', projId, err?.message)
      // 404 and 403 are not "the network blinked" — they are "this calendar is not
      // reachable with the organization this session is currently using" (it belongs
      // to another one) or "this account lost access to it". No number of retries
      // fixes either, and pretending otherwise is what turned a wrong-org session
      // into four hours of edits behind a pill that promised a retry that could never
      // succeed. Say what actually happened and stop.
      if (err?.status === 404 || err?.status === 403) {
        this._onWriteUnreachable(projId, err)
        return
      }
      this.saveState = 'error'
      const attempt = (_retries.get(projId) || 0) + 1
      _retries.set(projId, attempt)
      if (attempt > 6) return   // give up re-arming; the next user edit tries again
      const delay = Math.min(30000, 1000 * 2 ** (attempt - 1))   // 1s → 30s
      if (_syncTimers.has(projId)) clearTimeout(_syncTimers.get(projId))
      _syncTimers.set(projId, setTimeout(() => {
        _syncTimers.delete(projId)
        this._putProject(projId)
      }, delay))
    },

    // Someone else saved this calendar first. Pause autosave immediately (so
    // nothing clobbers their work) and let the user choose: load the fresh
    // server version, or keep editing locally without saving.
    //
    // The dialog cannot be dismissed. It used to be a plain choice dialog, where
    // Esc *and* Enter both resolved to something that wasn't 'reload' — so a reflex
    // keypress silently took the "keep mine, stop saving" branch and every later
    // edit in the session was quietly discarded.
    async _handleConflict(projId, serverProject) {
      const proj = this.projects.find(p => p.id === projId)
      if (!proj) return

      proj.conflicted = true
      this.saveState = 'conflict'   // autosave is paused: there ARE unsaved changes
      if (_syncTimers.has(projId)) { clearTimeout(_syncTimers.get(projId)); _syncTimers.delete(projId) }
      // Also drop any pending daily PATCH: it would fire after the conflict is
      // resolved, write the just-adopted server data straight back and bump rev,
      // handing every other editor a spurious conflict.
      if (_dailySyncTimers.has(projId)) { clearTimeout(_dailySyncTimers.get(projId)); _dailySyncTimers.delete(projId) }

      if (_conflictDialogs.has(projId)) return   // already asking; don't stack dialogs
      _conflictDialogs.add(projId)

      const globalStore = useGlobalStore()
      const en = globalStore.lang === 'en'
      const { alert } = useDialog()

      // Who got here first, so the notice can name them instead of saying "someone".
      const who = this._resolveUserName(
        serverProject?.revBy ? { id: serverProject.revBy?._id || serverProject.revBy } : null,
      ) || this.lastUpdate[projId]?.name || ''
      const when = fmtWhen(serverProject?.revAt || this.lastUpdate[projId]?.revAt, en)

      // ONE way out, on purpose. This used to offer "Keep mine (stop saving)" as a
      // peer option, and it read like the prudent choice — so people picked it after
      // twenty edits, kept working, and lost the entire session: there is no
      // localStorage behind this store, so those edits lived in the tab and nowhere
      // else. On a shared calendar the server copy wins; that was agreed the moment
      // the calendar was shared. All the user has to do here is find out.
      const attribution = who
        ? (en ? `${who} saved this calendar${when ? ` ${when}` : ''}.` : `${who} guardó este calendario${when ? ` ${when}` : ''}.`)
        : (en ? `Someone else saved this calendar${when ? ` ${when}` : ''}.` : `Otra persona guardó este calendario${when ? ` ${when}` : ''}.`)

      try {
        await alert({
          title: en ? 'This calendar moved on' : 'Este calendario avanzó',
          body: en
            ? `${attribution} Your view is being updated to their version, so you don't keep working on top of an old copy.`
            : `${attribution} Tu vista se actualiza a esa versión, para que no sigas trabajando sobre una copia vieja.`,
          confirmLabel: en ? 'OK' : 'Entendido',
        })
      } finally {
        _conflictDialogs.delete(projId)
      }

      // Only one outcome, including any dismissal we didn't foresee: get back in sync
      // with the server and resume saving.
      await this._adoptServerProject(projId, serverProject)
    },

    // Reopens the conflict dialog for a paused calendar (from the header pill).
    // Always re-reads the server copy: by now the version carried by the original
    // 409 may itself be out of date.
    resolveConflict(projId) {
      const id = projId || this.selectedId
      const proj = this.projects.find(p => p.id === id) || this.projects.find(p => p.conflicted)
      if (!proj?.conflicted) return
      return this._handleConflict(proj.id, null)
    },

    // The API says this calendar is not there (404) or not allowed (403). Both are
    // terminal. The write path already sends the calendar's OWN organization, so this
    // is no longer a wrong-header problem: the calendar was deleted, or this account
    // lost access to it. Retrying cannot change either outcome.
    //
    // What stops here is only the retry loop and the pill that promised it. The edits
    // stay on screen and in localStorage — on 19-Aug-2026 a tab sat for four hours
    // showing "Unsaved — retrying" while the retries had already given up, and the
    // work existed nowhere but that tab.
    _onWriteUnreachable(projId, err) {
      _unreachable.add(projId)
      if (_syncTimers.has(projId))      { clearTimeout(_syncTimers.get(projId));      _syncTimers.delete(projId) }
      if (_dailySyncTimers.has(projId)) { clearTimeout(_dailySyncTimers.get(projId)); _dailySyncTimers.delete(projId) }
      _retries.delete(projId)
      this.saveState = 'unreachable'

      const proj = this.projects.find(p => p.id === projId)
      if (proj) _backupWrite(proj, proj.organization)

      if (_unreachableDialogs.has(projId)) return   // already asking; don't stack dialogs
      _unreachableDialogs.add(projId)

      const en = useGlobalStore().lang === 'en'
      const { alert } = useDialog()
      const name = proj?.name || (en ? 'this calendar' : 'este calendario')
      alert({
        title: en ? "This calendar can't be saved" : 'Este calendario no se puede guardar',
        body: en
          ? `The server no longer has "${name}" for your account — it may have been deleted, or your access removed (error ${err?.status || '?'}). Nothing you typed is lost: it is still on screen, and a copy is kept in this browser. Save anything you need elsewhere before closing this tab.`
          : `El servidor ya no tiene "${name}" para tu cuenta — puede que lo hayan borrado, o que te hayan quitado el acceso (error ${err?.status || '?'}). Nada de lo que escribiste se perdió: sigue en pantalla y hay una copia guardada en este navegador. Guarda en otra parte lo que necesites antes de cerrar esta pestaña.`,
        confirmLabel: en ? 'OK' : 'Entendido',
      }).finally(() => _unreachableDialogs.delete(projId))
    },

    // The session ended (logout, or a 401 that logged it out). Nothing of that account may
    // keep running in the tab: a retry timer firing after someone else signs in here sent
    // the previous account's calendar with the NEW account's token, and the list of
    // calendars stayed in memory until the next load. Whatever was unsaved stays in the
    // localStorage backups, which the next load offers back (only if the server copy did
    // not move in between). Writes already on the wire finish on the server, and their
    // answers are dropped (see `_session`).
    endSession() {
      _session++
      for (const t of _syncTimers.values())      clearTimeout(t)
      for (const t of _dailySyncTimers.values()) clearTimeout(t)
      for (const t of _createTimers.values())    clearTimeout(t)
      _syncTimers.clear()
      _dailySyncTimers.clear()
      _createTimers.clear()
      _retries.clear()
      _createRetries.clear()
      _unreachable.clear()
      _pendingFlush.clear()
      _lastFreshCheck.clear()
      _edited.clear()
      this.$reset()
    },

    // The account's active organization changed under a page that is already running:
    // a switch from the org menu, an accepted invitation, or — the one that actually
    // bit — /auth/renew adopting whichever org is current for the account on the
    // server, which changes whenever the user switches org in ANY other unabase app.
    //
    // Everything in `projects` belongs to the previous organization and has to be
    // replaced by the new org's calendars. Order matters: loadFromApi() overwrites the
    // whole list, so anything still unsaved when it runs is gone — which is precisely
    // the loss this method exists to prevent. Land the pending writes first (they
    // carry their own calendar's organization, so they still reach the right place),
    // and only then swap the list.
    async onOrgChanged() {
      const pending = this.projects.filter(p => isMongoId(p.id) && hasUnsyncedWork(p.id))

      // On disk before anything else — every step after this one can fail.
      pending.forEach(p => _backupWrite(p, p.organization))

      for (const proj of pending) {
        if (_syncTimers.has(proj.id))      { clearTimeout(_syncTimers.get(proj.id));      _syncTimers.delete(proj.id) }
        if (_dailySyncTimers.has(proj.id)) { clearTimeout(_dailySyncTimers.get(proj.id)); _dailySyncTimers.delete(proj.id) }
        // _doPutProject swallows its own errors, so a rejection here is not the signal.
        // A surviving backup is: _onWriteOk is the only thing that clears one.
        await this._putProject(proj.id).catch(() => {})
      }
      const stranded = pending.filter(p => _backupRead(p.id)).map(p => p.name)

      _unreachable.clear()
      this.projects  = []
      this.templates = []
      this.saveState = 'idle'
      // The contacts directory is per organization too, and nothing used to empty it: the
      // new organization's calendars showed the previous one's people.
      useContactsStore().reset({ reload: true })
      await this.loadFromApi()

      if (stranded.length) {
        const en = useGlobalStore().lang === 'en'
        useDialog().alert({
          title: en ? 'Unsaved work kept aside' : 'Trabajo sin guardar puesto a resguardo',
          body: en
            ? `The organization changed, and these calendars had edits the server never accepted: ${stranded.join(', ')}. A copy is kept in this browser and will be offered back the next time you open the organization they belong to.`
            : `Cambió la organización y estos calendarios tenían ediciones que el servidor nunca aceptó: ${stranded.join(', ')}. Se guardó una copia en este navegador y se te va a ofrecer de vuelta la próxima vez que entres a la organización a la que pertenecen.`,
          confirmLabel: en ? 'OK' : 'Entendido',
        })
      }
    },

    // Re-apply edits kept in localStorage that never reached the server — a tab closed
    // mid-failure, a crash, a session that ended in the wrong organization.
    //
    // Only when it is unambiguous. The backup's rev must still match the server's: if
    // the calendar moved on in between, re-applying would erase whoever wrote it, so
    // the copy stays on disk and the user is told rather than surprised.
    _restoreUnsavedBackups() {
      const staleBefore = Date.now() - 7 * 24 * 60 * 60 * 1000
      const restored    = []
      const heldBack    = []

      for (const key of _backupKeys()) {
        const projId = key.slice(BACKUP_PREFIX.length)
        const rec    = _backupRead(projId)
        if (!rec?.project)                              { _backupClear(projId); continue }
        // Housekeeping: a backup nobody claimed in a week is not coming back, and
        // localStorage is a shared 5 MB budget across every unabase app on this origin.
        if (!(Date.parse(rec.savedAt || '') > staleBefore)) { _backupClear(projId); continue }

        const live = this.projects.find(p => p.id === projId)
        // Not in this org's list. It may well belong to another organization the user
        // has — leave it alone, this same method runs again when they open that one.
        if (!live) continue

        if (_sameContent(rec.project, live)) { _backupClear(projId); continue }
        if ((rec.rev ?? 0) !== (live.rev ?? 0)) { heldBack.push(live.name); continue }

        // Keep the fields that belong to THIS session rather than to the backup:
        // `hidden` is a per-user visibility pref the server just applied, and `id` is
        // the normalized one the rest of the store indexes by.
        Object.assign(live, rec.project, { id: live.id, hidden: live.hidden })
        restored.push(live.name)
        this._scheduleSyncProject(projId)
      }

      if (!restored.length && !heldBack.length) return
      const en = useGlobalStore().lang === 'en'
      const parts = []
      if (restored.length) {
        parts.push(en
          ? `Edits that never reached the server were put back and are saving now: ${restored.join(', ')}.`
          : `Se repusieron ediciones que nunca llegaron al servidor y se están guardando: ${restored.join(', ')}.`)
      }
      if (heldBack.length) {
        parts.push(en
          ? `These moved on the server while your copy was waiting, so nothing was overwritten — the copy is still in this browser: ${heldBack.join(', ')}.`
          : `Estos avanzaron en el servidor mientras tu copia esperaba, así que no se sobrescribió nada — la copia sigue en este navegador: ${heldBack.join(', ')}.`)
      }
      useDialog().alert({
        title: en ? 'Recovered unsaved work' : 'Se recuperó trabajo sin guardar',
        body: parts.join(' '),
        confirmLabel: en ? 'OK' : 'Entendido',
      })
    },

    // Replace the local copy of a project with the authoritative server copy.
    // `quiet` skips the save-state bump: adopting because the calendar moved ahead
    // is not a save, and flashing "Saved" for it would be a lie.
    // Resolves true only when the local copy really was replaced, so callers can avoid
    // announcing an update that didn't happen.
    async _adoptServerProject(projId, serverProject, { quiet = false } = {}) {
      const idx = this.projects.findIndex(p => p.id === projId)
      if (idx === -1) return false
      const globalStore = useGlobalStore()

      const finish = (doc) => {
        migrateProjects([doc], [], globalStore.lang)
        doc.hidden     = this.projects[idx]?.hidden ?? false   // per-user, not part of the shared doc
        doc.conflicted = false
        this.projects[idx] = doc
        // The local edits were replaced by the server copy, so there is nothing of ours
        // left to send. Leaving the mark would make the next save() rewrite this calendar.
        _edited.delete(projId)
        this._noteLastUpdate(doc)
        _retries.delete(projId)
        if (!quiet) this._onWriteOk(projId)   // we're back in sync with the server
        else if (this.saveState === 'conflict' && !this.projects.some(p => p.conflicted)) {
          this.saveState = 'idle'
        }
      }

      if (serverProject) {
        finish(normalizeDoc(serverProject))
        return true
      }

      try {
        finish(normalizeDoc(await useApi().get(`/projects/${projId}`, _orgHeader(this.projects[idx]))))
        return true
      } catch (e) {
        console.warn('Reload after conflict failed:', e.message)
        // The conflict notice just told the user their view was being updated, and it
        // wasn't. Say so: the calendar stays paused and the header pill is the way back
        // in. The quiet (freshness) caller says nothing — it was never asked for — and
        // reads the `false` instead.
        if (!quiet) {
          const en = useGlobalStore().lang === 'en'
          try {
            useNuxtApp().$toast(
              en ? "Couldn't load the latest version. Nothing is being saved — click \"Unsaved\" in the header to try again."
                 : 'No se pudo cargar la versión más reciente. Nada se está guardando: hacé clic en "Sin guardar" en la cabecera para reintentar.',
              { type: 'error' },
            )
          } catch { /* toast unavailable */ }
        }
        return false
      }
    },

    // Flushes pending debounced syncs when the page is hidden or unloading.
    //
    // Two very different situations, handled differently on purpose:
    //  • Tab switch / app backgrounded (visibilitychange → hidden): the page stays
    //    alive, so we go through the normal writers. They carry baseRev, ADOPT the
    //    server's new rev, serialize against in-flight saves and surface genuine
    //    conflicts. Using fire-and-forget here used to leave the local rev one
    //    behind every time the user changed tabs — the next save then 409'd and the
    //    user got a phantom "someone else saved" dialog and lost work.
    //  • Real unload (pagehide): the page can die mid-request, so we must use
    //    keepalive fetches and cannot read the response. We record what we sent and
    //    reconcile if the page turns out to survive (bfcache restore, mobile resume).
    _registerUnloadFlush() {
      if (_unloadListenerRegistered) return
      _unloadListenerRegistered = true

      const config = useRuntimeConfig()
      const BASE   = config.public.apiUrl

      const flush = (isUnloading) => {
        if (!isUnloading) {
          const putting = new Set(_syncTimers.keys())
          for (const [projId, timer] of [..._syncTimers]) {
            clearTimeout(timer)
            _syncTimers.delete(projId)
            this._putProject(projId)
          }
          for (const [projId, timer] of [..._dailySyncTimers]) {
            clearTimeout(timer)
            _dailySyncTimers.delete(projId)
            // The PUT above already carries dailySchedule + dailyConfig, so a PATCH
            // for the same project is a second write that only advances rev again and
            // hands every other editor a phantom conflict. Same rule _scheduleSyncDaily
            // applies when a PUT is already pending.
            if (!putting.has(projId)) this._patchDaily(projId)
          }
          return
        }

        let token = '', orgId = ''
        try {
          const authStore = useAuthStore()
          token = authStore.token || ''
          orgId = authStore.organization?._id || ''
        } catch { /* auth store unavailable */ }

        const headers = {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` }  : {}),
          ...(orgId ? { Organization: orgId }               : {}),
        }

        // Remember baseRev + how many writes we fired per project, so a surviving
        // page can tell "my flush landed" from "someone else saved".
        // `edit` = which edit the flush carried (see `_edited`), so a page that survives
        // can clear the mark only if nothing was edited after it.
        const note = (projId, baseRev) => {
          const prev = _pendingFlush.get(projId)
          if (prev) { prev.writes += 1; prev.edit = _edited.get(projId) }
          else _pendingFlush.set(projId, { baseRev, writes: 1, edit: _edited.get(projId) })
        }

        const flushedPut = new Set()
        for (const [projId, timer] of [..._syncTimers]) {
          clearTimeout(timer)
          _syncTimers.delete(projId)
          const proj = this.projects.find(p => p.id === projId)
          if (!proj || proj.conflicted) continue
          const { hidden: _h, conflicted: _c, ...payload } = proj
          payload.baseRev = proj.rev ?? 0   // carries the guard: a stale flush is rejected, never clobbers
          note(projId, payload.baseRev)
          flushedPut.add(projId)
          // `keepalive` caps ALL in-flight keepalive bodies at 64 KB combined, and one
          // real calendar serializes to ~50 KB — so a flush of two or more fails
          // outright, with no response to read and nothing to retry. That is exactly
          // why _scheduleSyncProject already put each of these in localStorage: this
          // request is best-effort, the local copy is the actual safety net.
          fetch(`${BASE}/projects/${projId}`, {
            method: 'PUT', keepalive: true, headers: { ...headers, ..._orgHeader(proj) },
            body: JSON.stringify(payload),
          }).catch(() => {})
        }

        for (const [projId, timer] of [..._dailySyncTimers]) {
          clearTimeout(timer)
          _dailySyncTimers.delete(projId)
          const proj = this.projects.find(p => p.id === projId)
          if (!proj || proj.conflicted) continue
          // Here we can't await, so a PATCH alongside the PUT above races it with the
          // SAME baseRev — the server accepts whichever lands first and rejects the
          // other, silently dropping half the flush. The PUT already carries the daily
          // data, so it wins and the PATCH is skipped.
          if (flushedPut.has(projId)) continue
          note(projId, proj.rev ?? 0)
          fetch(`${BASE}/projects/${projId}/daily`, {
            method: 'PATCH', keepalive: true, headers: { ...headers, ..._orgHeader(proj) },
            body: JSON.stringify({
              dailySchedule: proj.dailySchedule,
              dailyConfig:   proj.dailyConfig,
              baseRev:       proj.rev ?? 0,   // carries the guard: a stale flush is rejected, never clobbers
            }),
          }).catch(() => {})
        }
      }

      if (typeof window !== 'undefined') {
        window.addEventListener('pagehide', () => flush(true))
        window.addEventListener('pageshow', () => this._reconcileFlushed())
        window.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'hidden') flush(false)
          else this._reconcileFlushed()
        })
      }
    },

    // After an unload flush the page may come back alive (bfcache restore, mobile
    // app resume). We couldn't read those responses, so ask the server where the
    // rev landed:
    //   server === baseRev + writes → our flush landed; adopt the rev so the next
    //                                 save doesn't 409 against our own write.
    //   server === baseRev          → nothing landed; re-arm the save instead of
    //                                 silently dropping the user's last edits.
    //   anything else               → someone else wrote too; leave rev alone and
    //                                 let the guard surface a real conflict.
    async _reconcileFlushed() {
      if (!_pendingFlush.size) return
      for (const [projId, { baseRev, writes, edit }] of [..._pendingFlush]) {
        _pendingFlush.delete(projId)
        const proj = this.projects.find(p => p.id === projId)
        if (!proj || proj.conflicted || !isMongoId(projId)) continue
        try {
          const fresh = await useApi().get(`/projects/${projId}`, _orgHeader(proj))
          const serverRev = fresh?.rev ?? 0
          const live = this.projects.find(p => p.id === projId)
          if (!live || live.conflicted) continue
          if (serverRev === baseRev + writes) {
            live.rev = serverRev
            // It landed: the server has that edit, so save() must not send it again.
            if (_edited.get(projId) === edit) _edited.delete(projId)
          }
          else if (serverRev === baseRev) this._scheduleSyncProject(projId)
        } catch { /* offline — leave state as is; the guard still protects us */ }
      }
    },

    // Debounced PATCH for daily-only changes — does NOT bump updatedAt on the server.
    //
    // Defers to a pending full-project PUT: every daily mutation also sets
    // hasChanges and calls save(), and that PUT already carries dailySchedule and
    // dailyConfig. Firing both was a redundant second write that (a) advanced rev
    // twice per edit, so a teammate's next save 409'd with a phantom "someone else
    // saved" conflict, and (b) during an unload flush raced the PUT with the same
    // baseRev, so whichever the server handled second was silently discarded.
    _scheduleSyncDaily(projId) {
      if (!isMongoId(projId)) return
      if (_syncTimers.has(projId) || _inFlight.has(projId)) return
      const proj = this.projects.find(p => p.id === projId)
      if (proj?.conflicted) return   // autosave paused until the user reloads
      if (_dailySyncTimers.has(projId)) clearTimeout(_dailySyncTimers.get(projId))
      _dailySyncTimers.set(projId, setTimeout(() => {
        _dailySyncTimers.delete(projId)
        this._patchDaily(projId)
      }, 1500))
    },

    // The single writer for daily PATCHes. Mirrors _putProject: carries baseRev
    // (optimistic concurrency), adopts the server-assigned rev on success, and
    // on a 409 hands off to the conflict flow. Goes through the SAME per-project
    // queue as _putProject, so a project PUT and a daily PATCH are serialized and
    // never race each other into a self-inflicted conflict.
    _patchDaily(projId) {
      if (!isMongoId(projId)) return Promise.resolve()
      return _queueWrite(projId, () => this._doPatchDaily(projId))
    },

    async _doPatchDaily(projId) {
      const proj = this.projects.find(p => p.id === projId)
      if (!proj || proj.conflicted) return

      this.saveState = 'saving'
      const session = _session
      try {
        const updated = await useApi().patch(`/projects/${projId}/daily`, {
          dailySchedule: proj.dailySchedule,
          dailyConfig:   proj.dailyConfig,
          baseRev:       proj.rev ?? 0,
        }, _orgHeader(proj))
        if (session !== _session) return
        const live = this.projects.find(p => p.id === projId)
        if (live && updated?.rev != null) live.rev = updated.rev
        // Same as _putProject: a daily edit bumps rev, so we are the last writer now.
        // The PATCH response isn't normalized, so hand over the id explicitly.
        if (updated) this._noteLastUpdate({ ...updated, id: projId })
        this._onWriteOk(projId)
      } catch (e) {
        if (session !== _session) return   // same as _doPutProject
        if (e.status === 409) {
          await this._handleConflict(projId, e.data?.project)
        } else {
          this._onWriteFailed(projId, e)
        }
      }
    },

    async _saveCalendarVisibilityPref(projectId, hidden) {
      const authStore = useAuthStore()
      if (!authStore?.isLoggedIn) return
      const current = authStore.user?.schedulePrefs?.calendarVisibility || {}
      const updated = { ...current, [projectId]: hidden }
      if (authStore.user?.schedulePrefs) {
        authStore.user.schedulePrefs.calendarVisibility = updated
      }
      try {
        await useApi().put('/users/me', { schedulePrefs: { calendarVisibility: updated } })
      } catch (e) {
        console.warn('Calendar visibility sync failed:', e.message)
      }
    },

    seedInitialData() {
      const ipsId = 'builtin-ips'
      const existing = this.templates.find(t => t.id === ipsId || t.uid === ipsId || t.source === 'unabase')
      if (!existing) {
        const master = MASTER_TEMPLATE.map((te, i) => ({
          id: uid(), templateId: te.id,
          name: te.name, nameEN: te.nameEN || te.name,
          stage: te.stage, active: true,
          date: '', dateMode: 'manual',
          duration: te.days || 1, durDayType: 'calendar',
          dep: { active: false, eventId: '', relation: 'after', days: 1, broken: false },
          notes: '', order: i,
          completed: false, keyDate: false,
          groups: te.groups || [],
        }))
        const tmpl = {
          id: ipsId,
          uid: ipsId,
          source: 'unabase',
          active: true,
          name: 'Integrated Production Schedule',
          client: '',
          events: master,
          stages: DEFAULT_STAGES.map(s => ({ id: 's-' + s.key, key: s.key, name: s.name, active: true })),
          groups: DEFAULT_GROUPS.map(g => ({ id: 'g-' + g.key, key: g.key, name: g.name, active: true })),
          useCount: 0,
          createdAt: new Date().toISOString().split('T')[0],
        }
        this.templates.unshift(tmpl)
        // No save() either: this adds a TEMPLATE, and save() only syncs projects — the
        // built-in one is bundled locally and never stored per-org. All the call did was
        // re-arm a PUT for every calendar with `hasChanges` (see selectProject; since
        // 1-nov-2026 save() only resends calendars edited in this tab, see `_edited`).
      }
    },

    // `projId` = the calendar this edit touched. It is marked as edited and gets a PUT.
    // Any OTHER calendar gets one only if it was edited here and is stuck with nothing
    // pending (its retries ran out): that is the "the next edit tries again" promise of
    // _onWriteFailed. A calendar nobody touched in this tab is never rewritten from here.
    //
    // Without an id (settings, templates, deleting a calendar) nothing new is marked.
    save(projId = null) {
      if (projId) _markEdited(projId)
      try {
        const authStore = useAuthStore()
        if (authStore?.isLoggedIn) {
          this.projects
            .filter(p => _edited.has(p.id) && isMongoId(p.id) && !p.conflicted)
            .forEach(p => {
              // Already on its way (timer armed or write in flight): re-arming would only
              // send the same thing twice.
              if (p.id !== projId && (_syncTimers.has(p.id) || _inFlight.has(p.id))) return
              this._scheduleSyncProject(p.id)
            })
          // A calendar whose create never landed has no server id, so the sync above
          // skips it forever. Re-attempt the create instead of losing the calendar.
          this.projects
            .filter(p => !isMongoId(p.id) && !_creating.has(p.id) && !_createTimers.has(p.id))
            .forEach(p => this._apiCreateProject(p.id))
        }
      } catch { /* auth store may not be available during init */ }
    },

    selectProject(id) {
      this.selectedId = id
      // Opening a calendar is exactly the moment to find out whether it moved on.
      this.checkFreshness(id)
      const globalStore = useGlobalStore()
      const proj = this.projects.find(p => p.id === id)
      if (proj) {
        const dates = (proj.events || []).map(e => e.date).filter(Boolean).sort()
        if (dates.length) {
          const earliest = new Date(dates[0] + 'T00:00:00')
          globalStore.calYear  = earliest.getFullYear()
          globalStore.calMonth = earliest.getMonth()
        }
      }
      // Deliberately no save(): selecting a calendar is not an edit. save() used to re-arm
      // a PUT for every project whose `hasChanges` is set — which, since that flag is
      // only cleared by bumpVersion, means practically all of them. So a click in the
      // sidebar rewrote whole documents and bumped their rev with nothing edited,
      // which then made every teammate's tab stale and handed them a conflict out of
      // thin air. Real edits schedule their own sync; this doesn't need to. (Every
      // other edit had the same problem until 1-nov-2026; see `_edited`.)
    },

    createProject(data) {
      const globalStore = useGlobalStore()
      const lang = globalStore.lang
      const { stages, groups } = createProjectDefaults()

      let events = []
      const tmpl = data.templateId ? this.templates.find(t => t.id === data.templateId) : null
      if (tmpl) {
        tmpl.useCount = (tmpl.useCount || 0) + 1
        events = eventsFromTemplate(tmpl)
        if (tmpl.stages?.length) {
          stages.push(...tmpl.stages.map(s => ({ ...s, id: uid() })))
        }
        // Departments come from the template — its own list, or failing that the ones
        // its events reference. A calendar built from scratch gets none.
        if (tmpl.groups?.length) {
          groups.push(...tmpl.groups.map(g => ({ ...g, id: uid() })))
        } else {
          groups.push(...groupsFromEvents(events, lang))
        }
        // Notify API of template use (fire-and-forget)
        const authStore = useAuthStore()
        if (authStore?.isLoggedIn && isMongoId(tmpl.id)) {
          useApi().patch(`/schedule-templates/${tmpl.id}/used`).catch(() => {})
        }
      }

      const localId = uid()
      const proj = {
        id: localId,
        uid: localId,
        client:       data.client       || '',
        // Código para el link combinado de Google Calendar ("[W27] …"). Si no viene,
        // se sugiere desde el cliente/nombre (utils/helpers.js).
        code:         normProjectCode(data.code) || suggestProjectCode(data),
        clientLogo:   data.clientLogo   || '',
        agency:       data.agency       || '',
        name:         data.name         || '',
        director:     data.director     || '',
        photographer: data.photographer || '',
        ep:             data.ep             || '',
        agencyProducer: data.agencyProducer || '',
        status:         data.status         || 'competing',
        color:        data.color        || '#06CCB4',
        lang,
        weekStart:    globalStore.weekStart || 'sun',
        tempUnit:     globalStore.tempUnit  || 'C',
        createdAt:    new Date().toISOString().split('T')[0],
        updatedAt:    new Date().toISOString(),
        editedAt:     new Date().toISOString(),
        version:      0,
        hasChanges:   false,
        stages,
        groups,
        holidays: (() => {
          const settingsStore = useSettingsStore()
          return (settingsStore.orgDefaultHolidays || []).map(c => ({ countryCode: c.countryCode, name: c.name }))
        })(),
        disabledHolidays: [],
        cities: data.city
          ? [{ name: data.city.name, lat: data.city.lat, lon: data.city.lon, weatherData: {}, sunrise: '', sunset: '' }]
          : (() => {
              const settingsStore = useSettingsStore()
              const base = (settingsStore.orgCities?.length ? settingsStore.orgCities : DEFAULT_CITIES)
              return base.map(c => ({ name: c.name, lat: c.lat, lon: c.lon, weatherData: {}, sunrise: '', sunset: '' }))
            })(),
        events,
        dailySchedule: [],
        dailyConfig: { timezones: [] },
        isActive: true,
      }
      this.projects.unshift(proj)
      this.selectProject(proj.id)
      this.save()

      // Sync to API in background
      this._apiCreateProject(proj.id)

      return proj
    },

    // Creates the calendar on the API and swaps its local id for the server one.
    //
    // A failed create used to be a bare console.warn. The calendar kept its local
    // id, and every writer skips non-Mongo ids (`isMongoId` guard), so nothing ever
    // retried: the calendar looked completely normal and then vanished on reload,
    // events and all. Now it retries with backoff and reports through saveState.
    async _apiCreateProject(localId) {
      const authStore = useAuthStore()
      if (!authStore?.isLoggedIn) return
      if (_creating.has(localId)) return   // one POST at a time, or we'd create duplicates
      const proj = this.projects.find(p => p.id === localId)
      if (!proj || isMongoId(proj.id)) return

      if (_createTimers.has(localId)) { clearTimeout(_createTimers.get(localId)); _createTimers.delete(localId) }
      _creating.add(localId)
      this.saveState = 'saving'
      const sentEdit = _edited.get(localId)   // same idea as in _doPutProject
      const session  = _session
      try {
        const created = normalizeDoc(await useApi().post('/projects', { ...proj }))
        // Logged out meanwhile: the list is empty because the session ended, not because
        // the user deleted this calendar, so the "deleted while in flight" branch below
        // must not run (it would delete the new calendar on the server).
        if (session !== _session) return
        const live = this.projects.find(p => p.id === localId)
        if (!live) {
          // Deleted while the POST was in flight — undo it on the server, otherwise
          // the calendar reappears on the next reload.
          if (isMongoId(created.id)) {
            useApi().delete(`/projects/${created.id}`).catch(() => {})
          }
        } else {
          // Adopt only the server-owned fields. Assigning the whole response over the
          // local copy discarded anything the user typed while the POST was in flight.
          live.id  = created.id
          live.uid = created.uid || live.uid
          live.rev = created.rev ?? 0
          if (created.createdAt) live.createdAt = created.createdAt
          if ((created.updatedAt || '') > (live.updatedAt || '')) live.updatedAt = created.updatedAt
          // Follow the selection instead of jumping to whatever sits at the top of
          // the list: the user may have switched calendars while the POST ran.
          if (this.selectedId === localId) this.selectedId = created.id
          // Edits made during the POST aren't on the server yet. The mark was kept under
          // the local id; it moves to the server id with the PUT that sends them.
          // `hasChanges` stays as a second net: on a calendar this new it can only mean
          // it was edited, and one extra PUT is cheaper than a lost edit.
          const editedDuringPost = _edited.get(localId) !== sentEdit
          _edited.delete(localId)
          if (editedDuringPost || live.hasChanges) this._scheduleSyncProject(live.id)
        }
        _createRetries.delete(localId)
        this._onWriteOk(localId)
      } catch (e) {
        if (session !== _session) return
        this._onCreateFailed(localId, e)
      } finally {
        _creating.delete(localId)
      }
    },

    _onCreateFailed(localId, err) {
      console.warn('Failed to create project on API:', err?.message)
      this.saveState = 'error'
      const attempt = (_createRetries.get(localId) || 0) + 1
      _createRetries.set(localId, attempt)
      if (attempt > 6) return   // stop re-arming; the next user edit tries again via save()
      const delay = Math.min(30000, 1000 * 2 ** (attempt - 1))   // 1s → 30s
      if (_createTimers.has(localId)) clearTimeout(_createTimers.get(localId))
      _createTimers.set(localId, setTimeout(() => {
        _createTimers.delete(localId)
        this._apiCreateProject(localId)
      }, delay))
    },

    updateProject(id, data) {
      const proj = this.projects.find(p => p.id === id)
      if (!proj) return
      Object.assign(proj, data)
      proj.hasChanges = true
      proj.updatedAt = proj.editedAt = new Date().toISOString()
      this.save(id)
    },

    // Visual-only preference — does NOT activate the version asterisk
    setProjectLang(id, lang) {
      const proj = this.projects.find(p => p.id === id)
      if (!proj) return
      proj.lang = lang
      this.save(id)
    },

    // Código del calendario (link combinado de Google Calendar). Como el idioma, es una
    // marca de visualización: no activa el asterisco de versión.
    setProjectCode(id, code) {
      const proj = this.projects.find(p => p.id === id)
      if (!proj) return
      const norm = normProjectCode(code)
      if ((proj.code || '') === norm) return
      proj.code = norm
      this.save(id)
    },

    setProjectWeekStart(id, weekStart) {
      const proj = this.projects.find(p => p.id === id)
      if (!proj) return
      proj.weekStart = weekStart
      this.save(id)
    },

    setProjectTempUnit(id, tempUnit) {
      const proj = this.projects.find(p => p.id === id)
      if (!proj) return
      proj.tempUnit = tempUnit
      this.save(id)
    },

    deleteProject(id) {
      // Cancel a pending create first, or the retry would resurrect the calendar
      // the user just deleted.
      if (_createTimers.has(id)) { clearTimeout(_createTimers.get(id)); _createTimers.delete(id) }
      _createRetries.delete(id)
      _edited.delete(id)   // nothing left to send for a calendar that no longer exists
      const proj = this.projects.find(p => p.id === id)   // its organization, for the DELETE below
      const prevSelected = this.selectedId
      this.projects = this.projects.filter(p => p.id !== id)
      if (this.selectedId === id) {
        const remaining = this.projects
          .filter(p => p.status !== 'archived')
          .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''))
        this.selectedId = remaining.length ? remaining[0].id : null
      }
      this.save()

      const authStore = useAuthStore()
      if (authStore?.isLoggedIn && isMongoId(id)) {
        // Con la organización DEL calendario, como el PUT y el archivar: con la de la
        // sesión (cambiada en otra pestaña) el back respondía 404 y el calendario
        // reaparecía al recargar.
        useApi().delete(`/projects/${id}`, _orgHeader(proj)).catch(e => {
          console.warn('delete project API failed:', e.message)
          if (e.status === 404 || !proj) return
          // Vuelve a la lista: seguía existiendo en el servidor y reaparecería al recargar.
          if (!this.projects.some(p => p.id === id)) this.projects.push(proj)
          if (this.selectedId === null || this.selectedId === undefined) this.selectedId = prevSelected
          this.save()
          _failNotice(
            'No se pudo eliminar el calendario. Revisa la conexión e inténtalo de nuevo.',
            "Couldn't delete the calendar. Check your connection and try again.",
          )
        })
      }
    },

    // Eliminados de la organización activa (DeletedCalendarsModal). Lanza si falla: la
    // ventana muestra el error y el botón de reintentar.
    async fetchDeletedProjects() {
      const list = await useApi().get('/projects/deleted')
      return (list || []).map(d => ({ ...d, id: String(d.id) }))
    },

    // Recupera un calendario eliminado y lo pone de vuelta en la lista, visible y
    // seleccionado si no está archivado. Pasa por migrateProjects como cualquier
    // calendario que llega del servidor.
    async restoreProject(id) {
      const doc  = await useApi().patch(`/projects/${id}/restore`, {})
      const proj = normalizeDoc(doc)
      proj.hidden = false
      migrateProjects([proj], [], useGlobalStore().lang)
      this.projects = [...this.projects.filter(p => p.id !== proj.id), proj]
      // Si tenía el ojo cerrado al eliminarlo, esa preferencia lo volvía a esconder
      // al recargar. Recuperarlo es querer verlo.
      this._saveCalendarVisibilityPref(proj.id, false)
      // selectProject y no selectedId a secas: así salta al mes de sus eventos y
      // revisa si hay una versión más nueva.
      if (proj.status !== 'archived') this.selectProject(proj.id)
      return proj
    },

    archiveProject(id) {
      const proj = this.projects.find(p => p.id === id)
      if (!proj) return
      const prevStatus = proj.status
      if (proj.status === 'archived') {
        proj.status = 'competing'
        proj.updatedAt = proj.editedAt = new Date().toISOString()
        this.selectedId = id
      } else {
        proj.status = 'archived'
        if (this.selectedId === id) {
          const next = this.projects
            .filter(p => p.id !== id && p.status !== 'archived' && p.isActive !== false)
            .sort((a, b) => {
              const ta = a.updatedAt || a.createdAt || ''
              const tb = b.updatedAt || b.createdAt || ''
              return tb > ta ? 1 : tb < ta ? -1 : 0
            })[0]
          this.selectedId = next ? next.id : null
        }
      }
      this.save()

      const authStore = useAuthStore()
      if (authStore?.isLoggedIn && isMongoId(id)) {
        // Send the state we just switched to — the endpoint used to always archive,
        // so "restore" archived the calendar again on the server.
        const archived = proj.status === 'archived'
        // Archiving advances `rev` on the server (since 1-nov-2026), so it is a write like
        // any other: it goes through the same per-calendar queue, or a PUT already on the
        // wire would come back 409 against our own archive. Its new `rev` is adopted only
        // when it is exactly ours + 1: anything else means someone else also wrote, and
        // adopting it would let our next save overwrite their changes without a conflict.
        // In that case the freshness probe or the 409 brings the server copy in.
        _queueWrite(id, async () => {
          const before = this.projects.find(p => p.id === id)?.rev ?? 0
          const session = _session
          const res = await useApi().patch(`/projects/${id}/archive`, { archived }, _orgHeader(proj))
          if (session !== _session) return
          const live = this.projects.find(p => p.id === id)
          if (live && Number.isInteger(res?.rev) && res.rev === before + 1) live.rev = res.rev
          if (res?.revAt) this._noteLastUpdate({ id, revAt: res.revAt, revBy: res.revBy })
        }).catch(e => {
          console.warn('archive API failed:', e.message)
          if (e.status === 404) return
          const live = this.projects.find(p => p.id === id)
          // Solo si nadie lo movió después (p. ej. otro clic de archivar/restaurar).
          if (live && live.status === (archived ? 'archived' : 'competing')) { live.status = prevStatus; this.save() }
          _failNotice(
            archived ? 'No se pudo archivar el calendario. Revisa la conexión e inténtalo de nuevo.'
                     : 'No se pudo restaurar el calendario. Revisa la conexión e inténtalo de nuevo.',
            archived ? "Couldn't archive the calendar. Check your connection and try again."
                     : "Couldn't restore the calendar. Check your connection and try again.",
          )
        })
      }
    },

    // Feed para suscribirse desde Google/Apple/Outlook. No es una edición del calendario
    // (no toca hasChanges ni rev): el servidor guarda solo el token y lo devuelve.
    // Link combinado: todos los calendarios activos de la organización en una sola
    // suscripción (uno por persona). Devuelve el token o null.
    async fetchFeedAll() {
      const res = await useApi().get('/projects/feed-all')
      return res?.token || null
    },
    async setFeedAll(active) {
      const res = await useApi().patch('/projects/feed-all', { active: !!active })
      return res?.token || null
    },

    async setFeed(id, active) {
      const proj = this.projects.find(p => p.id === id)
      if (!proj) return null
      // Recién creado y todavía sin id del servidor: no hay a quién pedirle el link.
      // Se lanza para que la ventana muestre el aviso en vez de no hacer nada.
      if (!isMongoId(id)) throw Object.assign(new Error('El calendario todavía no se guardó'), { code: 'NOT_SAVED' })
      const res = await useApi().patch(`/projects/${id}/feed`, { active: !!active }, _orgHeader(proj))
      const live = this.projects.find(p => p.id === id)
      if (live) live.feedToken = res?.feedToken || null
      return res?.feedToken || null
    },

    toggleVisible(id) {
      const proj = this.projects.find(p => p.id === id)
      if (!proj) return
      proj.hidden = !proj.hidden
      this._saveCalendarVisibilityPref(id, proj.hidden)
    },

    cycleStatus(id) {
      const proj = this.projects.find(p => p.id === id)
      if (!proj || proj.status === 'archived') return
      const cycle = { competing: 'awarded', awarded: 'lost', lost: 'competing' }
      proj.status = cycle[proj.status] || 'competing'
      proj.hasChanges = true
      proj.updatedAt = proj.editedAt = new Date().toISOString()
      this.save(id)
    },

    copyProject(id, opts = {}) {
      const src = this.projects.find(p => p.id === id)
      if (!src) return null

      const idMap = {}
      const newEvents = (src.events || []).map(ev => {
        const newId = uid()
        idMap[ev.id] = newId
        const copy = JSON.parse(JSON.stringify(ev))
        copy.id = newId
        if (opts.clearDates) { copy.date = ''; copy.dep = { ...copy.dep, broken: false } }
        copy.completed = false
        return copy
      })
      newEvents.forEach(e => {
        if (e.dep?.eventId && idMap[e.dep.eventId]) e.dep.eventId = idMap[e.dep.eventId]
      })

      const localId = uid()
      const proj = {
        ...JSON.parse(JSON.stringify(src)),
        id:          localId,
        uid:         localId,
        client:      opts.client       ?? src.client,
        agency:      opts.agency       ?? src.agency,
        name:        opts.name         ?? (src.name + ' (copia)'),
        director:    opts.director     ?? src.director,
        photographer:opts.photographer ?? src.photographer,
        ep:             opts.ep             ?? src.ep,
        agencyProducer: opts.agencyProducer ?? src.agencyProducer,
        events:      newEvents,
        // Código propio para la copia (si no, en Google se confunde con el original).
        code:        suggestProjectCode({ client: opts.client ?? src.client, name: opts.name ?? src.name }),
        dailySchedule: opts.clearDates ? [] : JSON.parse(JSON.stringify(src.dailySchedule || [])),
        dailyConfig: JSON.parse(JSON.stringify(src.dailyConfig || { timezones: [] })),
        version:     0, hasChanges: false,
        createdAt:   new Date().toISOString().split('T')[0],
        updatedAt:   new Date().toISOString(),
        editedAt:    new Date().toISOString(),
      }
      this.projects.unshift(proj)
      this.selectedId = proj.id
      this.save()

      // Sync copy to API in background
      this._apiCreateProject(proj.id)

      return proj
    },

    // ── Event mutations ──────────────────────────────────────────────────────

    addEvent(projId, ev) {
      const proj = this.projects.find(p => p.id === projId)
      if (!proj) return
      proj.events.push(ev)
      proj.hasChanges = true
      proj.updatedAt = proj.editedAt = new Date().toISOString()
      this.save(projId)
    },

    updateEvent(projId, evId, body) {
      const proj = this.projects.find(p => p.id === projId)
      if (!proj) return
      const ev = proj.events.find(e => e.id === evId)
      if (!ev) return
      Object.assign(ev, body)
      proj.hasChanges = true
      proj.updatedAt = proj.editedAt = new Date().toISOString()
      this.save(projId)
    },

    deleteEvent(projId, evId) {
      const proj = this.projects.find(p => p.id === projId)
      if (!proj) return
      proj.events = proj.events.filter(e => e.id !== evId)
      proj.hasChanges = true
      proj.updatedAt = proj.editedAt = new Date().toISOString()
      this.save(projId)
    },

    moveEventInList(projId, evId, targetEvId, position, targetStageKey) {
      const proj = this.projects.find(p => p.id === projId)
      if (!proj) return
      const ev = proj.events.find(e => e.id === evId)
      if (!ev) return

      ev.stage = targetStageKey

      if (!targetEvId) {
        const others = proj.events.filter(e => e.stage === targetStageKey && e.id !== evId)
        ev.order = others.reduce((max, e) => Math.max(max, e.order ?? 0), -1) + 1
      } else {
        const stageEvs = proj.events
          .filter(e => e.stage === targetStageKey && e.id !== evId)
          .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
        const targetIdx = stageEvs.findIndex(e => e.id === targetEvId)
        // No target in this stage (dropped on itself, or the target was deleted
        // mid-drag): findIndex gives -1, and splicing at -1 dropped the row one from
        // the end while renumbering every sibling — a drop that changed nothing
        // visibly reshuffled the whole stage. Append instead.
        const insertAt  = targetIdx === -1 ? stageEvs.length
                        : position === 'above' ? targetIdx : targetIdx + 1
        stageEvs.splice(insertAt, 0, ev)
        stageEvs.forEach((e, i) => { e.order = i })
      }

      proj.hasChanges = true
      proj.updatedAt = proj.editedAt = new Date().toISOString()
      this.recalcAndSave(projId)
    },

    addGroup(projId, name) {
      const proj = this.projects.find(p => p.id === projId)
      if (!proj) return
      const newGroup = { id: uid(), key: uid(), name, active: true }
      proj.groups.push(newGroup)
      proj.hasChanges = true
      proj.updatedAt = proj.editedAt = new Date().toISOString()
      this.save(projId)
      return newGroup
    },

    addStage(projId, name) {
      const proj = this.projects.find(p => p.id === projId)
      if (!proj) return
      const maxOrder = proj.stages.reduce((m, s) => Math.max(m, s.order ?? 0), -1)
      const newStage = { id: uid(), key: uid(), name, active: true, order: maxOrder + 1, color: null }
      proj.stages.push(newStage)
      proj.hasChanges = true
      proj.updatedAt = proj.editedAt = new Date().toISOString()
      this.save(projId)
      return newStage
    },

    renameStage(projId, stageId, newName) {
      const proj = this.projects.find(p => p.id === projId)
      if (!proj) return
      const stage = proj.stages.find(s => s.id === stageId)
      if (!stage || !newName?.trim()) return
      stage.name = newName.trim()
      proj.hasChanges = true
      proj.updatedAt = proj.editedAt = new Date().toISOString()
      this.save(projId)
    },

    deleteStage(projId, stageId) {
      const proj = this.projects.find(p => p.id === projId)
      if (!proj) return
      const stage = proj.stages.find(s => s.id === stageId)
      if (!stage) return
      proj.events = proj.events.filter(e => e.stage !== stage.key)
      proj.stages = proj.stages.filter(s => s.id !== stageId)
      proj.hasChanges = true
      proj.updatedAt = proj.editedAt = new Date().toISOString()
      this.save(projId)
    },

    // Swap with the *visible* neighbor: the list hides inactive stages, so
    // swapping with a hidden one looks like the arrow did nothing. Orders are
    // re-normalized with the same sort criterion the views use, which also
    // fixes stages sharing a duplicate/missing order value.
    _moveStage(projId, stageId, dir) {
      const proj = this.projects.find(p => p.id === projId)
      if (!proj) return
      const sorted = [...proj.stages]
        .sort((a, b) => (a.order ?? STAGE_ORDER[a.key] ?? 99) - (b.order ?? STAGE_ORDER[b.key] ?? 99))
      sorted.forEach((s, i) => { s.order = i })
      const visible = sorted.filter(s => s.active !== false)
      const idx  = visible.findIndex(s => s.id === stageId)
      const nIdx = dir === 'up' ? idx - 1 : idx + 1
      if (idx < 0 || nIdx < 0 || nIdx >= visible.length) return
      ;[visible[idx].order, visible[nIdx].order] = [visible[nIdx].order, visible[idx].order]
      proj.hasChanges = true
      proj.updatedAt = proj.editedAt = new Date().toISOString()
      this.save(projId)
    },

    moveStageUp(projId, stageId)   { this._moveStage(projId, stageId, 'up') },

    moveStageDown(projId, stageId) { this._moveStage(projId, stageId, 'down') },

    setStageColor(projId, stageId, color) {
      const proj = this.projects.find(p => p.id === projId)
      if (!proj) return
      const stage = proj.stages.find(s => s.id === stageId)
      if (!stage) return
      stage.color = color || null
      proj.hasChanges = true
      proj.updatedAt = proj.editedAt = new Date().toISOString()
      this.save(projId)
    },

    // Clears every stage's custom color so all events fall back to the project
    // color. Used when the user sets a calendar color while stages have their
    // own colors (they confirm the override in ProjectModal first).
    clearStageColors(projId) {
      const proj = this.projects.find(p => p.id === projId)
      if (!proj) return
      let changed = false
      ;(proj.stages || []).forEach(s => { if (s.color) { s.color = null; changed = true } })
      if (!changed) return
      proj.hasChanges = true
      proj.updatedAt = proj.editedAt = new Date().toISOString()
      this.save(projId)
    },

    toggleStageVisible(projId, stageId) {
      const proj = this.projects.find(p => p.id === projId)
      if (!proj) return
      const stage = proj.stages.find(s => s.id === stageId)
      if (!stage) return
      const wasVisible = stage.visible !== false
      stage.visible = !wasVisible
      if (wasVisible) {
        ;(proj.events || []).forEach(ev => {
          if (ev.stage === stage.key) ev.active = false
        })
      } else {
        ;(proj.events || []).forEach(ev => {
          if (ev.stage === stage.key) ev.active = true
        })
      }
      proj.hasChanges = true
      proj.updatedAt = proj.editedAt = new Date().toISOString()
      this.recalcAndSave(projId)
    },

    deleteGroup(projId, groupId) {
      const proj = this.projects.find(p => p.id === projId)
      if (!proj) return
      const grp = proj.groups.find(g => g.id === groupId)
      proj.groups = proj.groups.filter(g => g.id !== groupId)
      proj.events.forEach(ev => {
        if (ev.groups) ev.groups = ev.groups.filter(gId => gId !== groupId && gId !== grp?.key)
      })
      proj.hasChanges = true
      proj.updatedAt = proj.editedAt = new Date().toISOString()
      this.save(projId)
    },

    reorderEvents(projId, evId1, evId2) {
      const proj = this.projects.find(p => p.id === projId)
      if (!proj) return
      const ev1 = proj.events.find(e => e.id === evId1)
      const ev2 = proj.events.find(e => e.id === evId2)
      if (!ev1 || !ev2) return
      // Antes se INTERCAMBIABA `order` entre los dos. Pero `order` no es único: un evento
      // nuevo nace con order = cantidad de eventos (repetible después de borrar) y los de
      // template con su índice. Con dos órdenes iguales el intercambio no cambiaba nada y
      // arrastrar para reordenar "no funcionaba".
      //
      // Ahora: los eventos de ese día, en el orden en que se VEN (order y, a igualdad, su
      // posición en el arreglo — el mismo criterio que CalendarMonth), con el arrastrado
      // puesto en el lugar del de destino, y numerados de nuevo sin repetir.
      const day = proj.events
        .map((e, i) => ({ e, i }))
        .filter(({ e }) => e.date && e.date === ev2.date)
        .sort((a, b) => ((a.e.order ?? 0) - (b.e.order ?? 0)) || (a.i - b.i))
        .map(({ e }) => e)
      const from = day.indexOf(ev1)
      const to   = day.indexOf(ev2)
      if (from < 0 || to < 0) return
      day.splice(from, 1)
      day.splice(to, 0, ev1)
      const base = Math.min(...day.map(e => e.order ?? 0))
      day.forEach((e, k) => { e.order = base + k })
      proj.hasChanges = true
      proj.updatedAt = proj.editedAt = new Date().toISOString()
      this.save(projId)
    },

    // Recalculates dependent dates, then saves.
    //
    // Business-day math needs the holiday list, and a missing list is NOT the same
    // as "no holidays": recalculating without it puts dates on holidays and then
    // persists them, quietly corrupting a calendar that was right before. So if a
    // configured country/year isn't loaded, fetch it first; if it can't be fetched,
    // leave the dates untouched and tell the user. The already-loaded case (the
    // normal one, the calendar view prefetches) still runs synchronously — callers
    // read the recalculated dates right after this returns.
    recalcAndSave(projId) {
      const proj = this.projects.find(p => p.id === projId)
      if (!proj) return

      const holidaysStore = useHolidaysStore()
      const codes = (proj.holidays || []).map(h => h.countryCode).filter(Boolean)
      // Inicio y año siguiente: con solo los de inicio, una dependencia de un evento de
      // fin de año se calculaba sin el 1-ene y se corría sola en la edición siguiente.
      const years = holidayYearsFor(proj.events)
      const missing = []
      codes.forEach(code => years.forEach(year => {
        if (!holidaysStore.isLoaded(code, year)) missing.push([code, year])
      }))

      if (!missing.length) { this._recalcNow(projId); return }

      // Persist the edit that triggered this right away — only the derived dates wait.
      this.save(projId)
      Promise.all(missing.map(([code, year]) => holidaysStore.fetchHolidaysForYear(code, year)))
        .then(results => {
          if (results.some(r => r === null)) { this._warnHolidaysUnavailable(); return }
          this._recalcNow(projId)
        })
        .catch(() => this._warnHolidaysUnavailable())
    },

    // Holidays couldn't be loaded, so business-day dates weren't recalculated.
    // Silence here is what makes it dangerous: the user sees dates that look final.
    _warnHolidaysUnavailable() {
      const now = Date.now()
      if (now - _holidayWarnAt < 30000) return
      _holidayWarnAt = now
      const en = useGlobalStore().lang === 'en'
      try {
        useNuxtApp().$toast(
          en ? "Couldn't load the holiday list, so dates that depend on business days were left as they were. Check your connection and edit again."
             : 'No se pudo cargar la lista de feriados, así que las fechas que dependen de días hábiles quedaron como estaban. Revisa la conexión y vuelve a editar.',
          { type: 'error' },
        )
      } catch { /* toast unavailable */ }
    },

    _recalcNow(projId) {
      const proj = this.projects.find(p => p.id === projId)
      if (!proj) return
      const { recalcProject } = useDependencyEngine()

      const holidaysStore  = useHolidaysStore()
      const activeHolidayDates = holidaysStore.activeDatesFor(proj, holidayYearsFor(proj.events))

      recalcProject(proj, activeHolidayDates.size ? activeHolidayDates : null)
      this.save(projId)
    },

    updateDisabledHolidays(projId, disabledDates) {
      const proj = this.projects.find(p => p.id === projId)
      if (!proj) return
      proj.disabledHolidays = disabledDates
      proj.hasChanges = true
      proj.updatedAt = proj.editedAt = new Date().toISOString()
      this.recalcAndSave(projId)
    },

    // ── Templates ────────────────────────────────────────────────────────────

    saveAsTemplate(projId, name) {
      const proj = this.projects.find(p => p.id === projId)
      if (!proj) return
      const localId = uid()
      const tmpl = {
        id:       localId,
        uid:      localId,
        source:   'org',
        active:   true,
        name:     name || proj.name || proj.client || 'Template',
        client:   proj.client,
        events:   JSON.parse(JSON.stringify(proj.events || [])),
        stages:   JSON.parse(JSON.stringify(proj.stages || [])),
        groups:   JSON.parse(JSON.stringify(proj.groups || [])),
        useCount: 0,
        createdAt: new Date().toISOString().split('T')[0],
      }
      tmpl.events.forEach(e => { e.date = ''; e.completed = false })
      this.templates.unshift(tmpl)
      this.save()

      // Sync to API in background
      const authStore = useAuthStore()
      if (authStore?.isLoggedIn) {
        useApi().post('/schedule-templates', tmpl)
          .then(created => {
            const normalized = normalizeDoc(created)
            const idx = this.templates.findIndex(t => t.id === localId)
            if (idx !== -1) Object.assign(this.templates[idx], normalized, { id: normalized.id })
          })
          .catch(e => {
            console.warn('saveAsTemplate API failed:', e.message)
            this.templates = this.templates.filter(t => t.id !== localId)
            this.save()
            _failNotice(
              'No se pudo guardar la plantilla. Revisa la conexión e inténtalo de nuevo.',
              "Couldn't save the template. Check your connection and try again.",
            )
          })
      }

      return tmpl
    },

    toggleTemplateActive(id) {
      const tmpl = this.templates.find(t => t.id === id)
      if (!tmpl) return
      tmpl.active = !tmpl.active
      this.save()

      const authStore = useAuthStore()
      if (authStore?.isLoggedIn && isMongoId(id)) {
        useApi().put(`/schedule-templates/${id}`, { active: tmpl.active })
          .catch(e => {
            console.warn('toggleTemplateActive API failed:', e.message)
            if (e.status === 404) return
            const live = this.templates.find(t => t.id === id)
            if (live) { live.active = !live.active; this.save() }
            _failNotice(
              'No se pudo cambiar la plantilla. Revisa la conexión e inténtalo de nuevo.',
              "Couldn't update the template. Check your connection and try again.",
            )
          })
      }
    },

    deleteTemplate(id) {
      const tmpl = this.templates.find(t => t.id === id)
      if (!tmpl || tmpl.source === 'unabase') return
      this.templates = this.templates.filter(t => t.id !== id)
      this.save()

      const authStore = useAuthStore()
      if (authStore?.isLoggedIn && isMongoId(id)) {
        useApi().delete(`/schedule-templates/${id}`)
          .catch(e => {
            console.warn('deleteTemplate API failed:', e.message)
            if (e.status === 404) return
            if (!this.templates.some(t => t.id === id)) { this.templates.push(tmpl); this.save() }
            _failNotice(
              'No se pudo eliminar la plantilla. Revisa la conexión e inténtalo de nuevo.',
              "Couldn't delete the template. Check your connection and try again.",
            )
          })
      }
    },

    // ── Migration (Fase 1c) ───────────────────────────────────────────────────

    async importLocalProjects() {
      const localOnly = this.projects.filter(p => !isMongoId(p.id))
      if (!localOnly.length) { this.migrationPending = false; return { imported: 0 } }
      const api = useApi()
      const result = await api.post('/projects/import', {
        projects: localOnly.map(p => ({ ...p, uid: p.id })),
      })
      await this.loadFromApi()
      this.migrationPending = false
      return result
    },

    async importLocalTemplates() {
      const localOnly = this.templates.filter(t => !isMongoId(t.id) && t.source !== 'unabase')
      if (!localOnly.length) return { imported: 0 }
      const api = useApi()
      const result = await api.post('/schedule-templates/import', {
        templates: localOnly.map(t => ({ ...t, uid: t.id })),
      })
      await this.loadFromApi()
      return result
    },

    // ── Calendar helpers ──────────────────────────────────────────────────────

    moveCalendar(projId, days) {
      const proj = this.projects.find(p => p.id === projId)
      if (!proj) return
      function shiftDate(dateStr, n) {
        const d = new Date(dateStr + 'T12:00:00')
        d.setDate(d.getDate() + n)
        return d.toISOString().split('T')[0]
      }
      ;(proj.events || []).forEach(ev => {
        if (ev.date) ev.date = shiftDate(ev.date, days)
      })
      proj.hasChanges = true
      proj.updatedAt = proj.editedAt = new Date().toISOString()
      this.recalcAndSave(projId)
    },

    setAllDeps(projId, enabled) {
      const proj = this.projects.find(p => p.id === projId)
      if (!proj) return
      proj.events.forEach(ev => {
        if (ev.dep?.eventId) ev.dep.active = enabled
      })
      proj.hasChanges = true
      proj.updatedAt = proj.editedAt = new Date().toISOString()
      this.recalcAndSave(projId)
    },

    // markChanged() used to live here. It had no callers, and it was a trap waiting for
    // one: it marked a calendar as edited WITHOUT scheduling the sync, so
    // hasUnsyncedWork() could not see that work existed and the freshness catch-up would
    // have adopted the server copy right over it. Anything that edits a calendar has to
    // end in save() or recalcAndSave() — that's what arms the write the guard reads.

    bumpVersion(projId) {
      const proj = this.projects.find(p => p.id === projId)
      if (!proj) return
      proj.version = (proj.version ?? 0) + 1
      proj.hasChanges = false
      proj.updatedAt = proj.editedAt = new Date().toISOString()
      this.save(projId)
    },

    // ── Daily Schedule ────────────────────────────────────────────────────────

    addDailyEvent(projId, item) {
      const proj = this.projects.find(p => p.id === projId)
      if (!proj) return
      if (!proj.dailySchedule) proj.dailySchedule = []
      proj.dailySchedule.push(item)
      proj.hasChanges = true
      proj.updatedAt = proj.editedAt = new Date().toISOString()
      this.save(projId)
      this._scheduleSyncDaily(projId)
    },

    updateDailyEvent(projId, itemId, body) {
      const proj = this.projects.find(p => p.id === projId)
      if (!proj) return
      const item = (proj.dailySchedule || []).find(i => i.id === itemId)
      if (!item) return
      Object.assign(item, body)
      proj.hasChanges = true
      proj.updatedAt = proj.editedAt = new Date().toISOString()
      this.save(projId)
      this._scheduleSyncDaily(projId)
    },

    // Dragging a row rewrites `order` for the WHOLE day, not just the two rows that
    // swapped: most days have never been ordered by hand, and numbering only part of a
    // day leaves the rest sorting by accident.
    //
    // `timePatch` moves the dragged event to another time slot, which is what dropping
    // it into a different block of the day means. It rides along in the same write so
    // the row can't briefly land at the wrong time.
    reorderDailyDay(projId, date, orderedIds, timePatch = null) {
      const proj = this.projects.find(p => p.id === projId)
      if (!proj) return
      const byId = new Map((proj.dailySchedule || []).map(i => [i.id, i]))
      if (timePatch?.id) {
        const it = byId.get(timePatch.id)
        if (it) {
          it.timeType     = timePatch.timeType
          it.timeLabel    = timePatch.timeLabel
          it.specificTime = timePatch.specificTime
        }
      }
      orderedIds.forEach((id, idx) => {
        const it = byId.get(id)
        if (it) it.order = idx
      })
      proj.hasChanges = true
      proj.updatedAt = proj.editedAt = new Date().toISOString()
      this.save(projId)
      this._scheduleSyncDaily(projId)
    },

    deleteDailyEvent(projId, itemId) {
      const proj = this.projects.find(p => p.id === projId)
      if (!proj) return
      proj.dailySchedule = (proj.dailySchedule || []).filter(i => i.id !== itemId)
      proj.hasChanges = true
      proj.updatedAt = proj.editedAt = new Date().toISOString()
      this.save(projId)
      this._scheduleSyncDaily(projId)
    },

    updateDailyConfig(projId, config) {
      const proj = this.projects.find(p => p.id === projId)
      if (!proj) return
      proj.dailyConfig = { ...(proj.dailyConfig || {}), ...config }
      this._scheduleSyncDaily(projId)
    },
  },
})
