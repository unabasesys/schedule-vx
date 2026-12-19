<template>
  <Teleport to="body">
    <div class="modal-backdrop" @click.self="$emit('close')">
      <div class="modal gc-modal">
        <h2>{{ L.title }}</h2>
        <p class="gc-sub">{{ L.sub }}</p>

        <div v-if="loading" class="gc-state">{{ L.loading }}</div>
        <div v-else-if="loadError" class="gc-state gc-state--error">
          {{ L.loadError }}
          <button class="btn-ghost" @click="load">{{ L.retry }}</button>
        </div>

        <template v-else>
          <label class="gc-toggle">
            <input type="checkbox" :checked="!!token" :disabled="busy" @change="onToggle" />
            <span>{{ L.toggle }}</span>
          </label>

          <template v-if="token">
            <div class="gc-url-row">
              <input class="gc-input gc-url" :value="feedUrl" readonly @focus="$event.target.select()" />
              <button class="gc-btn" @click="copy">{{ copied ? L.copied : L.copy }}</button>
            </div>
            <div class="gc-actions">
              <a class="btn-primary gc-link" :href="googleUrl" target="_blank" rel="noopener">{{ L.openGoogle }}</a>
              <a class="btn-ghost gc-link" :href="webcalUrl">Apple / Outlook</a>
            </div>
          </template>
          <p class="gc-note">{{ token ? L.noteOn : L.noteOff }}</p>

          <!-- Los calendarios que entran, con su código editable acá mismo. -->
          <div class="gc-list-title">{{ L.listTitle }}</div>
          <div v-if="!active.length" class="gc-state">{{ L.empty }}</div>
          <ul v-else class="gc-list">
            <li v-for="p in active" :key="p.id" class="gc-item">
              <span class="gc-dot" :style="{ background: p.color || 'var(--accent)' }"></span>
              <span class="gc-name">{{ [p.client, p.name].filter(Boolean).join(' – ') || L.untitled }}</span>
              <input
                class="gc-input gc-code" :class="{ 'gc-code--clash': clashes.has(projectCode(p)) }"
                maxlength="3" :value="projectCode(p)"
                :title="clashes.has(projectCode(p)) ? L.clash : L.codeHint"
                @change="onCode(p, $event)"
              />
            </li>
          </ul>
          <p v-if="clashes.size" class="gc-note gc-note--warn">{{ L.clash }}</p>
        </template>

        <div class="modal-actions">
          <button class="btn-ghost" @click="$emit('close')">{{ L.close }}</button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
// Link combinado para Google Calendar: todos los calendarios activos de la organización
// en una sola suscripción, cada evento con el código de su calendario delante
// ("[W27] Shoot Day 1"). Es personal (uno por persona y organización) y se corta solo
// si la persona sale de la organización. El back lo arma en GET /projects/feed-all/:token.
defineEmits(['close'])

const projectsStore = useProjectsStore()
const globalStore   = useGlobalStore()
const config        = useRuntimeConfig()

const LABELS = {
  es: {
    title: 'Conectar con Google Calendar',
    sub: 'Un solo link con todos tus calendarios activos. Cada evento lleva el código de su calendario delante, por ejemplo [W27] Shoot Day 1. Los calendarios nuevos aparecen solos y los archivados salen.',
    loading: 'Cargando…', loadError: 'No se pudo cargar el estado del link.', retry: 'Reintentar',
    toggle: 'Link con todos mis calendarios',
    copy: 'Copiar', copied: 'Copiado', openGoogle: 'Abrir en Google Calendar',
    noteOff: 'Actívalo para ver todos tus calendarios en Google Calendar, Apple Calendar u Outlook.',
    noteOn: 'Es personal: no lo compartas (muestra los eventos de todos los calendarios, sin los internos ni las notas). Google tarda unas horas en reflejar los cambios.',
    listTitle: 'Calendarios incluidos y su código',
    empty: 'No hay calendarios activos.', untitled: '(Sin nombre)',
    codeHint: 'Máximo 3 letras o números',
    clash: 'Hay calendarios con el mismo código: en Google no se van a distinguir.',
    offTitle: '¿Desactivar el link?', offBody: 'Google dejará de recibir tus calendarios. Si lo vuelves a activar, el link será otro y tendrás que agregarlo de nuevo.',
    offOk: 'Desactivar', cancel: 'Cancelar',
    error: 'No se pudo cambiar el link. Revisa la conexión e inténtalo de nuevo.',
    close: 'Cerrar',
  },
  en: {
    title: 'Connect to Google Calendar',
    sub: 'One link with all your active calendars. Each event starts with its calendar code, e.g. [W27] Shoot Day 1. New calendars show up on their own and archived ones drop out.',
    loading: 'Loading…', loadError: "Couldn't load the link status.", retry: 'Retry',
    toggle: 'Link with all my calendars',
    copy: 'Copy', copied: 'Copied', openGoogle: 'Open in Google Calendar',
    noteOff: 'Turn it on to see all your calendars in Google Calendar, Apple Calendar or Outlook.',
    noteOn: "It's personal: don't share it (it shows the events of every calendar, without internal ones or notes). Google takes a few hours to pick up changes.",
    listTitle: 'Included calendars and their code',
    empty: 'No active calendars.', untitled: '(Untitled)',
    codeHint: 'Up to 3 letters or numbers',
    clash: "Some calendars share a code: they won't be told apart in Google.",
    offTitle: 'Turn off the link?', offBody: "Google will stop getting your calendars. If you turn it back on, the link will be different and you'll have to add it again.",
    offOk: 'Turn off', cancel: 'Cancel',
    error: "Couldn't change the link. Check your connection and try again.",
    close: 'Close',
  },
}
const L = computed(() => LABELS[globalStore.lang] ?? LABELS.es)

const loading   = ref(true)
const loadError = ref(false)
const busy      = ref(false)
const copied    = ref(false)
const token     = ref(null)

async function load() {
  loading.value = true
  loadError.value = false
  try { token.value = await projectsStore.fetchFeedAll() }
  catch { loadError.value = true }
  finally { loading.value = false }
}
onMounted(load)

const feedUrl   = computed(() =>
  token.value ? `${String(config.public.apiUrl || '').replace(/\/+$/, '')}/projects/feed-all/${token.value}.ics` : '')
// webcal:// abre la app de calendario del sistema; Google recibe la misma dirección en `cid`.
const webcalUrl = computed(() => feedUrl.value.replace(/^https?:\/\//, 'webcal://'))
const googleUrl = computed(() =>
  `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcalUrl.value)}`)

async function onToggle(e) {
  const turnOn = e.target.checked
  e.target.checked = !!token.value   // la casilla la manda el servidor
  if (!turnOn) {
    const ok = await useDialog().confirm({
      title: L.value.offTitle, body: L.value.offBody,
      confirmLabel: L.value.offOk, cancelLabel: L.value.cancel,
    })
    if (!ok) return
  }
  busy.value = true
  try { token.value = await projectsStore.setFeedAll(turnOn) }
  catch { try { useNuxtApp().$toast(L.value.error, { type: 'error' }) } catch { /* sin toast */ } }
  finally { busy.value = false }
}

async function copy() {
  try {
    await navigator.clipboard.writeText(feedUrl.value)
    copied.value = true
    setTimeout(() => { copied.value = false }, 1800)
  } catch { /* sin permiso de portapapeles: el campo queda seleccionable a mano */ }
}

// Los mismos que entran en el link: todo lo que no está archivado.
const active = computed(() => projectsStore.projects.filter(p => p.status !== 'archived'))

const clashes = computed(() => {
  const seen = new Map()
  active.value.forEach(p => { const c = projectCode(p); seen.set(c, (seen.get(c) || 0) + 1) })
  return new Set([...seen].filter(([, n]) => n > 1).map(([c]) => c))
})

function onCode(p, e) {
  const norm = normProjectCode(e.target.value)
  // Vacío vuelve a la sugerencia: nunca queda sin código.
  projectsStore.setProjectCode(p.id, norm)
  e.target.value = projectCode(projectsStore.projects.find(x => x.id === p.id) || p)
}
</script>

<style scoped>
.gc-modal { max-width: 520px; }
.gc-sub { font-size: .74rem; color: var(--muted); line-height: 1.45; margin: -6px 0 14px; }
.gc-state { font-size: .78rem; color: var(--muted); text-align: center; padding: 14px 0; }
.gc-state--error { display: flex; flex-direction: column; align-items: center; gap: 8px; }
.gc-toggle {
  display: flex; align-items: center; gap: 8px; margin-bottom: 10px;
  font-size: .8rem; font-weight: 600; color: var(--text); cursor: pointer;
}
.gc-toggle input { accent-color: var(--accent); }
.gc-input {
  background: var(--surface-2); border: 1.5px solid var(--border); border-radius: 6px;
  padding: 5px 9px; font-size: .78rem; color: var(--text);
}
.gc-input:focus { outline: none; border-color: var(--accent); }
.gc-url-row { display: flex; gap: 6px; margin-bottom: 8px; }
.gc-url { flex: 1; min-width: 0; font-size: .68rem; }
.gc-btn {
  padding: 4px 12px; border: 1.5px solid var(--border); border-radius: 6px;
  background: transparent; color: var(--muted); font-size: .72rem; font-weight: 600; cursor: pointer;
}
.gc-btn:hover { border-color: var(--text); color: var(--text); }
.gc-actions { display: flex; gap: 8px; }
.gc-link { flex: 1; text-align: center; text-decoration: none; padding: 7px 12px; font-size: .76rem; }
.gc-note { font-size: .7rem; color: var(--muted); line-height: 1.45; margin: 8px 0 0; }
.gc-note--warn { color: var(--warning); }
.gc-list-title {
  margin-top: 16px; padding-top: 12px; border-top: 1px solid var(--border);
  font-size: .7rem; font-weight: 700; color: var(--muted); text-transform: uppercase; letter-spacing: .05em;
}
.gc-list { list-style: none; margin: 6px 0 0; padding: 0; max-height: 240px; overflow-y: auto; }
.gc-item { display: flex; align-items: center; gap: 10px; padding: 6px 0; border-bottom: 1px solid var(--border); }
.gc-item:last-child { border-bottom: none; }
.gc-dot { width: 10px; height: 10px; border-radius: 2px; flex-shrink: 0; }
.gc-name { flex: 1; min-width: 0; font-size: .8rem; color: var(--text); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.gc-code { width: 58px; text-align: center; text-transform: uppercase; font-weight: 700; letter-spacing: .06em; padding: 3px 6px; }
.gc-code--clash { border-color: var(--warning); }
</style>
