<!--
  Los tres 403 de la puerta (§8.7), cada uno con su salida.

  Aparece cuando el back cierra una app: la organización no la contrató, se venció el trial,
  o esta persona no la tiene asignada. Es una pantalla y no un toast porque no es un error
  que se arregle reintentando — hay algo concreto que hacer, y es distinto en cada caso.

  El texto principal viene del back: es el único que sabe a QUIÉN pedirle la app. Repetirlo
  acá dejaría dos versiones que se desfasan.

  ADAPTADO de Relations (dic-2026), ya no idéntico: allá "Entrar a <org>" navega a
  /relations o /leads; acá la puerta que se cierra es la de Calendar, así que cambiar
  de organización ya deja al usuario donde estaba. `esDuenoDe` va en línea porque
  Calendar no tiene `utils/roles`.
-->
<template>
  <Transition name="abm">
    <div v-if="block" class="abm-backdrop">
      <div class="abm-panel">
        <div class="abm-lock" aria-hidden="true">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <rect x="4" y="11" width="16" height="9" rx="2"/>
            <path d="M8 11V7a4 4 0 0 1 8 0v4"/>
          </svg>
        </div>

        <h2 class="abm-title">{{ title }}</h2>
        <p class="abm-body">{{ block.message }}</p>

        <!-- NUNCA UN CALLEJÓN (Jorge, 23-sep-2026: *"la idea es que el usuario logre
             tener acceso"*). Lo vio en persona: "Tu organización no tiene esta app" con
             un solo "Cerrar", la bienvenida abierta detrás y la app borrosa. Cerrar no
             arreglaba nada. Ahora cada caso ofrece lo que de verdad desbloquea, en este
             orden:

               1. Entrar a OTRA organización tuya donde esta app sí abre — lo más rápido,
                  y la causa más común (se entró con la organización equivocada).
               2. Si eres el dueño y la organización no la tiene: pedirnos activarla.
               3. Si no eres el dueño: pedírsela a quien sí puede.

             `openApps` lo calcula el back con la MISMA regla de la puerta, así que la
             organización que se ofrece es una donde la app de verdad abre. -->
        <div class="abm-actions">
          <button
            v-for="(o, i) in otras"
            :key="o._id"
            type="button"
            :class="i === 0 ? 'btn-primary' : 'btn-ghost'"
            class="abm-cta"
            :disabled="cambiando"
            @click="entrarA(o)"
          >
            {{ lang === 'en' ? `Go to ${o.name}` : `Entrar a ${o.name}` }}
          </button>

          <a v-if="pedido"
             :class="otras.length ? 'btn-ghost' : 'btn-primary'"
             class="abm-cta"
             :href="pedido.href">
            {{ pedido.label }}
          </a>
        </div>
        <p v-if="pedido?.hint" class="abm-hint">{{ pedido.hint }}</p>

        <button class="btn-ghost abm-dismiss" @click="block = null">
          {{ lang === 'en' ? 'Close' : 'Cerrar' }}
        </button>
      </div>
    </div>
  </Transition>
</template>

<script setup>
import { appLabel } from '~/utils/apps'

const esDuenoDe = (org, userId) =>
  !!org && !!userId && String(org.owner?._id || org.owner || '') === String(userId)

const block       = useAppBlock()
const globalStore = useGlobalStore()
const authStore   = useAuthStore()
const SOPORTE     = 'relations@unabase.com'

const lang  = computed(() => globalStore.lang || 'es')
const title = computed(() => {
  const t = APP_BLOCK_TITLES[lang.value] || APP_BLOCK_TITLES.es
  return t[block.value?.code] || (lang.value === 'en' ? 'Access closed' : 'Acceso cerrado')
})

const en      = computed(() => lang.value === 'en')
const nombreApp = computed(() => appLabel(block.value?.app || ''))
const org     = computed(() => authStore.organization)
const miId    = computed(() => String(authStore.user?._id || authStore.user?.id || ''))
// Respaldo: la lista de mis organizaciones ya trae `isOwner` de la actual.
const soyDueño = computed(() => esDuenoDe(org.value, miId.value) ||
  !!(authStore.organizations || []).find((o) => String(o._id) === String(org.value?._id || ''))?.isOwner)

// Las otras organizaciones mías donde esta app abre. Una lista vieja (de antes de que el
// back mandara `openApps`) no ofrece nada: mejor ninguna opción que una que no abre.
const otras = computed(() => {
  const app = block.value?.app
  const actual = String(org.value?._id || '')
  return (authStore.organizations || [])
    .filter((o) => String(o._id) !== actual && (o.openApps || []).includes(app))
    .slice(0, 3)
})

// El correo del dueño: el que manda el back en el 403 (APP_NOT_ASSIGNED) o, si no, la
// fila de dueño de la organización.
const correoDueño = computed(() => {
  if (block.value?.ownerEmail) return block.value.ownerEmail
  const o = org.value
  const fila = (o?.users || []).find((u) => u.role === 'owner' || String(u.user?._id || u.user || '') === String(o?.owner?._id || o?.owner || ''))
  return fila?.email || o?.owner?.email || ''
})

const mailto = (to, subject, body) =>
  `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`

// El pedido que corresponde a ESTE caso. `null` si no hay a quién pedirle.
const pedido = computed(() => {
  const b = block.value
  if (!b) return null
  const app = nombreApp.value
  const orgName = org.value?.name || ''
  const cerradaPorLaOrg = b.code === 'APP_NOT_ENABLED' || b.code === 'APP_TRIAL_EXPIRED'

  // Dueño de una organización sin la app: el que la activa somos nosotros.
  if (cerradaPorLaOrg && soyDueño.value) {
    return {
      label: en.value ? `Ask us to enable ${app}` : `Pedir que activemos ${app}`,
      href: mailto(SOPORTE,
        en.value ? `Enable ${app} for ${orgName}` : `Activar ${app} en ${orgName}`,
        en.value
          ? `Hi, I'm the owner of ${orgName} and I'd like to use ${app}. Can you enable it?`
          : `Hola, soy dueño de ${orgName} y quiero usar ${app}. ¿Me la pueden activar?`),
      hint: en.value ? `We usually reply the same business day.` : 'Solemos contestar el mismo día hábil.',
    }
  }
  // Cualquier otro caso: el dueño es quien puede (activarla o asignarla).
  if (!correoDueño.value) return null
  const cuerpo = cerradaPorLaOrg
    ? (en.value
        ? `Hi, I'm trying to open ${app} in ${orgName} but the organization doesn't have it enabled. Could you ask to enable it?`
        : `Hola, estoy tratando de abrir ${app} en ${orgName} pero la organización no la tiene activada. ¿Puedes pedir que la activen?`)
    : (en.value
        ? `Hi, could you assign me ${app} in ${orgName}? I can't open it.`
        : `Hola, ¿me puedes asignar ${app} en ${orgName}? No puedo abrirla.`)
  return {
    label: en.value ? 'Ask the owner' : 'Pedírsela al dueño',
    href: mailto(correoDueño.value, en.value ? `Access to ${app}` : `Acceso a ${app}`, cuerpo),
    hint: en.value ? `It goes to ${correoDueño.value}.` : `Le llega a ${correoDueño.value}.`,
  }
})

// La lista guardada puede venir de antes de que el back mandara `openApps`: se pide de
// nuevo al aparecer el candado, para no esconder una salida que sí existe.
watch(() => !!block.value, (abierto) => { if (abierto) authStore.fetchMyOrgs() })

// Cambiar de organización y abrir la app que se estaba pidiendo.
const cambiando = ref(false)
async function entrarA(o) {
  cambiando.value = true
  const app = block.value?.app
  try {
    const ok = await authStore.switchOrg(o._id)
    if (ok) {
      block.value = null
      // La puerta de Calendar: cambiar de organización ya recarga los calendarios.
      if (app && app !== 'calendar') window.location.href = useRuntimeConfig().public?.relationsUrl || '/'
    }
  } finally {
    cambiando.value = false
  }
}
</script>

<style scoped>
/* Mismas variables que el resto de los modales del sistema visual (DialogModal): sin
   colores propios, para que la pantalla del 403 no se vea como un injerto. */
.abm-backdrop {
  position: fixed; inset: 0; z-index: 1200;
  display: flex; align-items: center; justify-content: center;
  background: var(--overlay-soft); backdrop-filter: blur(2px);
  padding: 20px;
}
.abm-panel {
  width: 100%; max-width: 400px; text-align: center;
  background: var(--surface); border: 1px solid var(--border);
  border-radius: 10px; padding: 26px 24px 20px;
  display: flex; flex-direction: column; align-items: center; gap: 10px;
}
.abm-lock { color: var(--muted); }
.abm-title { font-size: 1rem; font-weight: 700; color: var(--text); margin: 0; }
.abm-body  { font-size: .82rem; line-height: 1.45; color: var(--muted); margin: 0; }
.abm-actions { display: flex; flex-direction: column; gap: 8px; width: 100%; margin-top: 6px; }
.abm-cta   { text-decoration: none; padding: 9px 16px; font-size: .8rem; text-align: center; justify-content: center; }
.abm-hint  { font-size: .72rem; color: var(--muted); margin: 0; }
.abm-dismiss { font-size: .75rem; }

.abm-enter-active, .abm-leave-active { transition: opacity .18s ease; }
.abm-enter-from,   .abm-leave-to     { opacity: 0; }
</style>
