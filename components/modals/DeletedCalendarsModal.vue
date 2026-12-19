<template>
  <Teleport to="body">
    <div class="modal-backdrop" @click.self="$emit('close')">
      <div class="modal">
        <h2>{{ L.title }}</h2>
        <p class="del-sub">{{ L.sub }}</p>

        <div v-if="loading" class="del-state">{{ L.loading }}</div>
        <div v-else-if="error" class="del-state del-state--error">
          {{ L.error }}
          <button class="btn-ghost" @click="load">{{ L.retry }}</button>
        </div>
        <div v-else-if="!items.length" class="del-state">{{ L.empty }}</div>

        <ul v-else class="del-list">
          <li v-for="it in items" :key="it.id" class="del-item">
            <span class="del-dot" :style="{ background: it.color || 'var(--accent)' }"></span>
            <div class="del-info">
              <div class="del-name">{{ [it.client, it.name].filter(Boolean).join(' – ') || L.untitled }}</div>
              <div class="del-meta">{{ meta(it) }}</div>
            </div>
            <button class="btn-primary del-btn" :disabled="restoring === it.id" @click="restore(it)">
              {{ restoring === it.id ? L.restoring : L.restore }}
            </button>
          </li>
        </ul>

        <div class="modal-actions">
          <button class="btn-ghost" @click="$emit('close')">{{ L.close }}</button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
// Calendarios eliminados de la organización activa, con el botón para recuperarlos.
// Eliminar ya no borra (el back apaga el calendario: isActive:false + deletedAt), así
// que esto es lo que le da sentido al "se puede recuperar".
const emit = defineEmits(['close', 'restored'])

const projectsStore = useProjectsStore()
const globalStore   = useGlobalStore()

const LABELS = {
  es: {
    title: 'Eliminados recientemente',
    sub: 'Los calendarios que se eliminan quedan aquí. Al recuperarlos vuelven tal como estaban, sin link público ni de suscripción.',
    loading: 'Cargando…', error: 'No se pudo cargar la lista.', retry: 'Reintentar',
    empty: 'No hay calendarios eliminados.', untitled: '(Sin nombre)',
    restore: 'Recuperar', restoring: 'Recuperando…', close: 'Cerrar',
    by: 'por', restoreError: 'No se pudo recuperar el calendario. Inténtalo de nuevo.',
    restored: 'Calendario recuperado.',
  },
  en: {
    title: 'Recently deleted',
    sub: 'Deleted calendars stay here. Restoring brings them back as they were, without a public or subscription link.',
    loading: 'Loading…', error: "Couldn't load the list.", retry: 'Retry',
    empty: 'No deleted calendars.', untitled: '(Untitled)',
    restore: 'Restore', restoring: 'Restoring…', close: 'Close',
    by: 'by', restoreError: "Couldn't restore the calendar. Please try again.",
    restored: 'Calendar restored.',
  },
}
const L = computed(() => LABELS[globalStore.lang] ?? LABELS.es)

const items     = ref([])
const loading   = ref(true)
const error     = ref(false)
const restoring = ref(null)

async function load() {
  loading.value = true
  error.value = false
  try {
    items.value = await projectsStore.fetchDeletedProjects()
  } catch {
    error.value = true
  } finally {
    loading.value = false
  }
}

function meta(it) {
  const d = it.deletedAt ? new Date(it.deletedAt) : null
  const when = d
    ? d.toLocaleDateString(globalStore.lang === 'en' ? 'en-US' : 'es-CL', { day: 'numeric', month: 'short', year: 'numeric' })
    : ''
  return [when, it.deletedBy ? `${L.value.by} ${it.deletedBy}` : ''].filter(Boolean).join(' · ')
}

async function restore(it) {
  restoring.value = it.id
  try {
    const proj = await projectsStore.restoreProject(it.id)
    items.value = items.value.filter(x => x.id !== it.id)
    try { useNuxtApp().$toast(L.value.restored, { type: 'success' }) } catch { /* toast unavailable */ }
    emit('restored', proj)
  } catch {
    try { useNuxtApp().$toast(L.value.restoreError, { type: 'error' }) } catch { /* toast unavailable */ }
  } finally {
    restoring.value = null
  }
}

onMounted(load)
</script>

<style scoped>
.del-sub { font-size: .74rem; color: var(--muted); line-height: 1.45; margin: -6px 0 14px; }
.del-state { font-size: .78rem; color: var(--muted); text-align: center; padding: 18px 0; }
.del-state--error { display: flex; flex-direction: column; align-items: center; gap: 8px; }
.del-list { list-style: none; margin: 0; padding: 0; }
.del-item {
  display: flex; align-items: center; gap: 10px; padding: 10px 0;
  border-bottom: 1px solid var(--border);
}
.del-item:last-child { border-bottom: none; }
.del-dot { width: 10px; height: 10px; border-radius: 2px; flex-shrink: 0; }
.del-info { flex: 1; min-width: 0; }
.del-name { font-size: .82rem; font-weight: 600; color: var(--text); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.del-meta { font-size: .68rem; color: var(--muted); margin-top: 2px; }
.del-btn { padding: 5px 12px; font-size: .72rem; flex-shrink: 0; }
</style>
