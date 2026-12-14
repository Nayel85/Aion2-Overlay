<script setup lang="ts">
// The Skills page: a character's skills read against what the best players of the class run
// (shared/build.ts, classBuilds.ts). The actives in the order to raise them, each with its level
// on a bar marked at the speciality steps (8, 12, 16, 20) and the level worth reaching, and the
// specialities to equip at the step it is at (one slot at 8, two at 12, three at 20), theirs
// checked against them, the next step's change below; the stigmas the best slot; the passives.
import EmptyState from '@/components/ui/EmptyState.vue'
import CharacterChips from '@/components/CharacterChips.vue'
import PageHeader from '@/components/ui/PageHeader.vue'
import SkillIcon from '@/components/SkillIcon.vue'
import SpecShield from '@/components/SpecShield.vue'
import { useStored } from '@/lib/now.ts'
import { t } from '@/lib/i18n.ts'
import { bridge } from '@/lib/bridge.ts'
import { useApp } from '@/stores/app.ts'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import type { CharSheet } from '@shared/charSheet.ts'
import { skillAdvice, skillName, type SkillAdvice, type SkillDetails, type SpecStep } from '@shared/build.ts'
import { BUILDS_SOURCE, classBuild, skillGuide, specPicks, specSlots } from '@shared/classBuilds.ts'

const store = useApp()
const view = useStored<{ who: string | null }>('skills.view', { who: null }, (raw) => ({ who: null, ...(raw as object) }) as { who: string | null })
const characters = computed(() => Object.entries(store.inventories.characters).sort((a, b) => b[1].at - a[1].at))
const picked = computed(() => characters.value.find(([id]) => id === view.value.who) ?? characters.value[0] ?? null)
const className = computed(() => (picked.value ? (store.characters[picked.value[0]]?.className ?? null) : null))
const build = computed(() => classBuild(className.value))

const sheet = ref<CharSheet | null>(null)
watch(
  () => picked.value?.[0] ?? null,
  async (id) => {
    sheet.value = null
    if (!id) return
    const s = await bridge().invoke('charsheet:get', id)
    if (picked.value?.[0] === id) sheet.value = s
  },
  { immediate: true },
)
// A speciality picked in game: read again.
const offSheet = bridge().on('charsheet:changed', () => {
  const id = picked.value?.[0]
  if (id) void bridge().invoke('charsheet:get', id).then((s) => picked.value?.[0] === id && (sheet.value = s))
})
onBeforeUnmount(offSheet)
const info = ref(new Map<number, SkillDetails | null>())
watch(
  className,
  (cls) => {
    for (const g of skillGuide(cls)) {
      if (g.kind !== 'active' || info.value.has(g.skill)) continue
      info.value = new Map(info.value).set(g.skill, null)
      void bridge()
        .invoke('skills:details', g.skill)
        .then((d) => (info.value = new Map(info.value).set(g.skill, d)))
    }
  },
  { immediate: true },
)

const root = (id: number): number => Math.floor(id / 10_000) * 10_000
const levels = computed(() => {
  const by = new Map<number, number>()
  for (const s of sheet.value?.skills?.list ?? []) by.set(root(s.skill), Math.max(by.get(root(s.skill)) ?? 0, s.level))
  return by
})
const specsPicked = computed(() => new Map((sheet.value?.specialities?.list ?? []).map((s) => [root(s.skill), s.slots.map(([, id]) => id)])))
const rows = computed(() => skillAdvice(className.value, levels.value, (s) => info.value.get(s) ?? null, specsPicked.value))
const actives = computed(() => rows.value.filter((r) => r.kind === 'active' && r.equipped >= 0.5))
const stigmas = computed(() => rows.value.filter((r) => r.kind === 'stigma' && r.equipped >= 0.05))
const stigmaCore = computed(() => stigmas.value.slice(0, build.value?.stigmaSlots ?? 0))
const stigmaOther = computed(() => stigmas.value.slice(build.value?.stigmaSlots ?? 0))
const passives = computed(() => rows.value.filter((r) => r.kind === 'passive'))
const pct = (v: number): string => `${Math.round(v * 100)}%`

// ---- an active -------------------------------------------------------------------------------

const MAX = 20
const STEPS = [8, 12, 16, 20]
function verdict(r: SkillAdvice): { text: string; cls: string } {
  if (r.target === 20) return { text: t('Raise to 20'), cls: 'bg-accent/15 text-accent' }
  if (r.target) return { text: t('{n} is enough', { n: r.target }), cls: 'bg-dark text-default' }
  return { text: t('Leave it low'), cls: 'bg-dark text-darker' }
}
/** A segment of the bar: theirs reached, the rest up to the target, past it. */
function segment(r: SkillAdvice, n: number): string {
  const mine = r.level ?? 0
  if (n <= mine) return mine >= r.target ? 'bg-green' : 'bg-yellow'
  if (n <= r.target) return 'bg-light/40'
  return 'bg-dark'
}
const optionOf = (id: number): number => Math.floor((id % 10_000) / 10)
/** The step their level is at (the first one ahead when below it), the one after, and how their picks fare. */
function specView(r: SkillAdvice): { now: SpecStep | null; ahead: boolean; next: SpecStep | null; drop: { option: number; text: string }[] } {
  const mine = r.level ?? 0
  const reached = r.steps.filter((s) => s.level <= mine)
  const now = reached.at(-1) ?? r.steps[0] ?? null
  const next = now ? (r.steps.find((s) => s.level > now.level && s.level <= Math.max(r.target, now.level)) ?? null) : null
  const want = new Set(now?.options.map((o) => o.option) ?? [])
  const d = info.value.get(r.skill)
  const drop = reached.length ? active(r).map(optionOf).filter((o) => !want.has(o)).map((o) => ({ option: o, text: d?.specs.find((s) => s.option === o)?.text ?? `#${o}` })) : []
  return { now, ahead: !reached.length, next, drop }
}
/** Their specialities in the slots their level opens: one set in a slot still locked does nothing. */
const active = (r: SkillAdvice): number[] => r.picked.slice(0, specSlots(r.level ?? 0))
const has = (r: SkillAdvice, option: number): boolean => active(r).some((id) => optionOf(id) === option)

/** The slots and when they open: one at 8, two at 12, three at 20. */
const SLOT_LEVELS = [8, 12, 20]
/**
 * The game's Specialty window for a skill: its three slots (theirs filled, the ones not open yet
 * locked with their level), then its five options, each told: theirs, to take at the step they are
 * at, to drop, one the best take at a later step, or locked; with the share of the best who take it.
 */
function specPanel(r: SkillAdvice) {
  const d = info.value.get(r.skill)
  if (!d?.specs.length) return null
  const mine = r.level ?? 0
  const view = specView(r)
  const now = new Set(view.now?.options.map((o) => o.option) ?? [])
  const shares = new Map((specPicks(className.value, r.skill)?.options ?? []).map((o) => [o.option, o.share]))
  const laterAt = (option: number): number | null => r.steps.find((s) => s.level > (view.now?.level ?? 0) && s.level <= Math.max(r.target, 8) && s.options.some((o) => o.option === option))?.level ?? null
  const options = [...d.specs]
    .sort((a, b) => a.option - b.option)
    .map((s) => {
      const yours = has(r, s.option)
      const state = now.has(s.option) ? (yours ? 'ok' : 'take') : yours && !view.ahead ? 'drop' : laterAt(s.option) ? 'later' : 'none'
      return { ...s, yours, locked: mine < s.level, state, at: laterAt(s.option), share: shares.get(s.option) ?? 0 }
    })
  const slots = SLOT_LEVELS.map((level, i) => {
    const id = r.picked[i]
    const option = id !== undefined ? optionOf(id) : null
    return { level, open: mine >= level, option, good: option !== null && now.has(option), waiting: mine < level && option !== null }
  })
  return { slots, options }
}
</script>

<template>
  <div>
    <PageHeader title="Skills" about="Your skills against what the best players of your class run: the order to raise them in, the level each is worth, the specialities to equip as their slots open, and the stigmas they slot." />
    <EmptyState v-if="!characters.length" title="No character yet." hint="With the overlay open, log in with a character from the character selection: its skills show here." />

    <template v-else>
      <CharacterChips :model-value="picked?.[0] ?? null" class="mb-3" :all="false" :characters="characters.map(([id, c]) => ({ id, name: c.name }))" @update:model-value="view.who = $event as string" />
      <p v-if="!build" class="rounded-xl border border-card px-4 py-6 text-center text-xs text-darker">{{ t('No guide for this class: its character sheet has not told it yet.') }}</p>

      <template v-else>
        <p class="mb-4 text-xs text-darker">
          {{ t('{cls}: as the top {n} run them (average {cp} Combat Power).', { cls: className ?? '', n: build.players, cp: build.combatPower.toLocaleString('en-US') }) }}
          <template v-if="!sheet?.skills"> {{ t('Log in with this character with the overlay open to see your own levels and specialities.') }}</template>
        </p>

        <!-- Actives. -->
        <section class="mb-6">
          <h2 class="mb-2 text-sm font-semibold">{{ t('Active skills') }} <span class="font-normal text-darker">· {{ t('in the order to raise them') }}</span></h2>
          <div class="grid gap-3 xl:grid-cols-2">
            <div v-for="r in actives" :key="r.skill" class="rounded-xl border border-card bg-card/30 p-3">
              <!-- Rank, icon, name, verdict; the level against the steps. -->
              <div class="flex items-center gap-2.5">
                <span class="w-5 text-right text-sm font-bold tabular-nums text-darker">{{ r.rank }}</span>
                <SkillIcon :code="r.skill" :size="40" />
                <div class="min-w-0 flex-1">
                  <div class="flex items-center gap-2">
                    <span class="truncate text-sm font-medium">{{ skillName(r.skill) }}</span>
                    <span :class="['shrink-0 rounded px-1.5 py-px text-[11px]', verdict(r).cls]">{{ verdict(r).text }}</span>
                  </div>
                  <div class="mt-1 flex items-center gap-2">
                    <div class="flex flex-1 gap-px">
                      <span v-for="n in MAX" :key="n" :class="['h-2 flex-1 first:rounded-l-sm last:rounded-r-sm', segment(r, n), STEPS.includes(n) && n < MAX ? 'mr-0.5' : '']" :title="STEPS.includes(n) ? t('Lv. {n}', { n }) : ''" />
                    </div>
                    <span class="w-24 text-right text-[11px] tabular-nums">
                      <span :class="r.level === null ? 'text-darker' : r.level >= r.target ? 'text-green' : 'text-yellow'">{{ r.level !== null ? t('Lv. {n}', { n: r.level }) : '—' }}</span>
                      <span v-if="r.target" class="text-darker"> / {{ r.target }}</span>
                    </span>
                  </div>
                </div>
              </div>

              <!-- Specialty, as the game's window. -->
              <div v-if="specPanel(r)" class="mt-3 rounded-lg bg-black/25 p-2.5 text-xs">
                <div class="mb-2 flex items-center gap-2">
                  <span class="font-medium text-darker">{{ t('Specialty') }}</span>
                  <div class="flex gap-1.5">
                    <span
                      v-for="(sl, i) in specPanel(r)!.slots"
                      :key="i"
                      :class="['flex size-8 items-center justify-center rounded-md border', !sl.open ? 'border-dark bg-dark/60' : sl.option === null ? 'border-dashed border-light' : sl.good ? 'border-green/60 bg-green/10' : 'border-yellow/60 bg-yellow/10']"
                      :title="sl.open ? '' : t('Opens at Lv. {n}', { n: sl.level })"
                    >
                      <SpecShield v-if="sl.open && sl.option !== null" :option="sl.option" :size="22" />
                      <span v-else-if="!sl.open" class="relative flex flex-col items-center leading-none text-darker" :title="sl.waiting ? t('Set, inactive until Lv. {n}', { n: sl.level }) : t('Opens at Lv. {n}', { n: sl.level })">
                        <SpecShield v-if="sl.waiting" :option="sl.option!" :size="22" dim class="absolute -top-1" />
                        <svg viewBox="0 0 16 16" class="size-3" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M5 7V5a3 3 0 0 1 6 0v2M3.5 7h9v6.5h-9z" /></svg>
                        <span class="text-[9px] tabular-nums">{{ sl.level }}</span>
                      </span>
                    </span>
                  </div>
                  <span v-if="r.seen && r.seen < 20" class="ml-auto text-[10px] text-darkest">{{ t('Read from {n} players only', { n: r.seen }) }}</span>
                </div>
                <div class="space-y-0.5">
                  <div
                    v-for="o in specPanel(r)!.options"
                    :key="o.option"
                    :class="['flex items-center gap-2 rounded px-1.5 py-1', o.state === 'take' ? 'bg-accent/10' : o.state === 'drop' ? 'bg-yellow/10' : '']"
                  >
                    <SpecShield :option="o.option" :size="18" :dim="o.locked" />
                    <span v-if="o.locked" class="w-4 shrink-0 text-[10px] font-semibold tabular-nums text-darker">{{ o.level }}</span>
                    <span :class="['min-w-0 flex-1', o.state === 'drop' ? 'text-yellow line-through' : o.yours ? 'font-medium text-blue' : o.locked ? 'text-darker' : 'text-dark']">{{ o.text }}</span>
                    <span v-if="o.state === 'ok'" class="shrink-0 rounded bg-green/15 px-1.5 text-[10px] text-green">✓ {{ t('Equipped') }}</span>
                    <span v-else-if="o.state === 'take'" class="shrink-0 rounded bg-accent/20 px-1.5 text-[10px] text-accent">+ {{ t('Take') }}</span>
                    <span v-else-if="o.state === 'drop'" class="shrink-0 rounded bg-yellow/15 px-1.5 text-[10px] text-yellow">{{ t('Drop') }}</span>
                    <span v-else-if="o.state === 'later'" class="shrink-0 rounded bg-dark px-1.5 text-[10px] text-darker">{{ t('At Lv. {n}', { n: o.at! }) }}</span>
                    <svg v-if="o.locked" viewBox="0 0 16 16" class="size-3 shrink-0 text-darker" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M5 7V5a3 3 0 0 1 6 0v2M3.5 7h9v6.5h-9z" /></svg>
                    <span class="w-8 shrink-0 text-right text-[10px] tabular-nums text-darker" :title="t('{share} of the best take it', { share: pct(o.share) })">{{ pct(o.share) }}</span>
                  </div>
                </div>
              </div>
              <p v-else-if="r.seen === 0" class="mt-2 text-[11px] text-darkest">{{ t('No speciality read for this skill') }}</p>
            </div>
          </div>
        </section>

        <!-- Stigmas. -->
        <section class="mb-6">
          <h2 class="mb-2 text-sm font-semibold">{{ t('Stigmas') }} <span class="font-normal text-darker">· {{ t('{n} slots', { n: build.stigmaSlots }) }}</span></h2>
          <div class="flex flex-wrap gap-2">
            <div v-for="r in stigmaCore" :key="r.skill" class="flex w-40 flex-col items-center gap-1 rounded-xl border border-card bg-card/40 p-2.5 text-center">
              <SkillIcon :code="r.skill" :size="40" />
              <div class="w-full truncate text-xs font-medium">{{ skillName(r.skill) }}</div>
              <span :class="['rounded px-1.5 text-[10px]', r.equipped >= 0.9 ? 'bg-accent/15 text-accent' : 'bg-dark text-darker']">{{ r.equipped >= 0.9 ? t('Taken by all') : t('{share} of the best', { share: pct(r.equipped) }) }}</span>
              <span class="text-[11px] tabular-nums" :class="r.level === null ? 'text-darker' : r.target && r.level < r.target ? 'text-yellow' : 'text-green'">
                {{ r.level !== null ? t('Lv. {n}', { n: r.level }) : '—' }}<template v-if="r.target"> / {{ r.target }}</template>
              </span>
            </div>
          </div>
          <div v-if="stigmaOther.length" class="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
            <span class="text-darker">{{ t('Also taken:') }}</span>
            <span v-for="r in stigmaOther" :key="r.skill" class="flex items-center gap-1 rounded-md bg-dark px-1.5 py-0.5">
              <SkillIcon :code="r.skill" :size="16" />{{ skillName(r.skill) }} <span class="text-darker">{{ pct(r.equipped) }}</span>
            </span>
          </div>
        </section>

        <!-- Passives. -->
        <section class="mb-4">
          <h2 class="mb-2 text-sm font-semibold">{{ t('Passives') }} <span class="font-normal text-darker">· {{ t('in the order to raise them') }}</span></h2>
          <div class="grid grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-2">
            <div v-for="r in passives" :key="r.skill" class="flex items-center gap-2 rounded-lg border border-card px-2 py-1.5 text-xs">
              <span class="w-4 text-right tabular-nums text-darker">{{ r.rank }}</span>
              <SkillIcon :code="r.skill" :size="28" />
              <div class="min-w-0 flex-1">
                <div class="truncate font-medium">{{ skillName(r.skill) }}</div>
                <div class="tabular-nums text-darker">
                  <span :class="r.level === null ? '' : r.level >= Math.round(r.average) ? 'text-green' : 'text-yellow'">{{ r.level !== null ? t('Lv. {n}', { n: r.level }) : '—' }}</span>
                  · {{ t('the best: Lv. {n}', { n: Math.round(r.average) }) }}
                </div>
              </div>
            </div>
          </div>
        </section>

        <p class="text-[10px] text-darkest">{{ t('Top {n} players of the class, {source}, {date}; specialities read from {k} of their fights.', { n: BUILDS_SOURCE.top, source: BUILDS_SOURCE.source, date: BUILDS_SOURCE.updatedAt, k: build.specs.players }) }}</p>
      </template>
    </template>
  </div>
</template>
