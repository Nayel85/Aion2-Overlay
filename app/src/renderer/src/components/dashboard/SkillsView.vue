<script setup lang="ts">
// The Skills page: a character's skills read against what the best players of the class run
// (shared/build.ts, classBuilds.ts). The actives in the order to raise them, each with its level
// on a bar marked at the speciality steps (8, 12, 16, 20) and the level worth reaching, and the
// specialities to equip at the step it is at (one slot at 8, two at 12, three at 20), theirs
// checked against them, the next step's change below; the stigmas the best slot; the passives.
import EmptyState from '@/components/ui/EmptyState.vue'
import CharacterChips from '@/components/CharacterChips.vue'
import Segmented from '@/components/ui/Segmented.vue'
import PageHeader from '@/components/ui/PageHeader.vue'
import SkillIcon from '@/components/SkillIcon.vue'
import SkillTip from '@/components/SkillTip.vue'
import SpecShield from '@/components/SpecShield.vue'
import { useStored } from '@/lib/now.ts'
import { t } from '@/lib/i18n.ts'
import { bridge } from '@/lib/bridge.ts'
import { useApp } from '@/stores/app.ts'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import type { CharSheet } from '@shared/charSheet.ts'
import { skillAdvice, skillName, type SkillAdvice, type SkillDetails, type SpecStep } from '@shared/build.ts'
import { BUILDS_SOURCE, classBuild, skillGuide, specPicks, specSlots } from '@shared/classBuilds.ts'
import { SKILL_POINTS, skillPointPlan } from '@shared/skillPoints.ts'
import { stigmaChoice, stigmaCost, stigmaPlan, stigmaRoles, stigmaSources, type StigmaRole } from '@shared/stigmaSteps.ts'

const store = useApp()
const view = useStored<{ who: string | null; profile: number | null }>('skills.view', { who: null, profile: null }, (raw) => ({ who: null, profile: null, ...(raw as object) }) as { who: string | null; profile: number | null })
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
/**
 * The profile shown: one picked, else the one you are in. A profile is its own actives, passives,
 * stigmas and specialities; none known yet, the sheet's (the last read).
 */
const profileShown = computed(() => {
  const kept = sheet.value?.profiles
  const pick = view.value.profile !== null && kept?.list[view.value.profile] ? view.value.profile : kept?.active
  return pick && kept?.list[pick] ? { n: pick, ...kept.list[pick]! } : null
})
// Switching profile in game shows the new one: a profile picked here holds only until then.
watch(
  () => sheet.value?.profiles?.active,
  (now, was) => {
    if (now !== was) view.value.profile = null
  },
)
/** The shown profile's actives' and passives' base levels against their build's targets: what to move. */
const skillPoints = computed(() => {
  const list = profileShown.value?.skills ?? sheet.value?.skills?.list ?? []
  const plan = skillPointPlan(className.value, list.filter((s) => s.skill % 10_000 === 0), SKILL_POINTS)
  return plan ? { ...plan, moves: plan.picks.filter((p) => p.to !== p.base).sort((a, b) => b.delta - a.delta) } : null
})
/** The shown profile's skill and stigma points, against the most any profile spends (each has the same to spend). */
const profilePoints = computed(() => {
  const all = Object.values(sheet.value?.profiles?.list ?? {})
  const p = profileShown.value
  if (!p) return []
  const out: { label: string; spent: number; total: number }[] = []
  if (p.skillSpent != null) out.push({ label: 'Skill points', spent: p.skillSpent, total: SKILL_POINTS })
  if (p.spent != null) out.push({ label: 'Stigma points', spent: p.spent, total: Math.max(...all.map((x) => x.spent ?? 0)) })
  return out
})
const profileOptions = computed(() =>
  Object.keys(sheet.value?.profiles?.list ?? {})
    .map(Number)
    .sort((a, b) => a - b)
    .map((n) => ({ id: n, label: t('Profile {n}', { n }), marked: sheet.value?.profiles?.active === n })),
)
const levels = computed(() => {
  const by = new Map<number, number>()
  for (const s of profileShown.value?.skills ?? sheet.value?.skills?.list ?? []) by.set(root(s.skill), Math.max(by.get(root(s.skill)) ?? 0, s.level))
  return by
})
const specsPicked = computed(() => new Map((profileShown.value?.specialities ?? sheet.value?.specialities?.list ?? []).map((s) => [root(s.skill), s.slots.map(([, id]) => id)])))
const rows = computed(() => skillAdvice(className.value, levels.value, (s) => info.value.get(s) ?? null, specsPicked.value))
const actives = computed(() => rows.value.filter((r) => r.kind === 'active' && r.equipped >= 0.5))
const stigmas = computed(() => rows.value.filter((r) => r.kind === 'stigma' && r.equipped >= 0.05))
const stigmaCore = computed(() => stigmas.value.slice(0, build.value?.stigmaSlots ?? 0))
const stigmaOther = computed(() => stigmas.value.slice(build.value?.stigmaSlots ?? 0))
const passives = computed(() => rows.value.filter((r) => r.kind === 'passive'))

// ---- the skill profiles' stigmas: levels and points ----------------------------------------------

const stigmaIds = computed(() => new Set(rows.value.filter((r) => r.kind === 'stigma').map((r) => r.skill)))
/** Each profile seen: its stigmas' levels and the points spent there; the total, the most any spends (each has the same). */
const profiles = computed(() => {
  const kept = sheet.value?.profiles
  const list = Object.entries(kept?.list ?? {})
    .map(([n, p]) => {
      const stigmas = p.skills.filter((s) => s.skill % 10_000 === 0 && stigmaIds.value.has(s.skill) && s.baseLevel > 0).sort((a, b) => b.baseLevel - a.baseLevel)
      return { n: Number(n), active: kept?.active === Number(n), stigmas, spent: p.spent ?? stigmas.reduce((x, s) => x + stigmaCost(s.baseLevel), 0) }
    })
    .sort((a, b) => a.n - b.n)
  const total = Math.max(0, ...list.map((p) => p.spent))
  // Each profile's points spent the way the guide's steps are worth most, for the profile's use.
  const planned = list.map((p) => {
    const role = roleOf(p.n)
    const levelOf = new Map(p.stigmas.map((s) => [s.skill, s.baseLevel]))
    // For its use, the stigmas to slot (the ones slotted keep their levels, the others from 0) and
    // the ones to take out; no use: the ones slotted, their levels for the steps.
    const choice = role ? stigmaChoice(className.value, role) : []
    const advised = choice.length && !showCurrent.value.has(p.n)
    const rows = advised ? choice.map((skill) => ({ skill, baseLevel: levelOf.get(skill) ?? 0 })) : p.stigmas.map((s) => ({ skill: s.skill, baseLevel: s.baseLevel }))
    // Reset: as it is, nothing advised.
    const plan = showCurrent.value.has(p.n) || !role ? null : stigmaPlan(className.value, rows.map((s) => ({ skill: s.skill, level: s.baseLevel })), total, role)
    const to = new Map(plan?.picks.map((x) => [x.skill, x]) ?? [])
    const out = advised ? p.stigmas.filter((s) => !choice.includes(s.skill)) : []
    return { ...p, rows, advised, out, plan, to }
  })
  return { list: planned, total }
})
/** The profiles reset: shown as they are, nothing advised (a use picked shows its advice again). */
const showCurrent = ref(new Set<number>())
const setCurrent = (n: number, on: boolean): void => {
  const next = new Set(showCurrent.value)
  if (on) next.add(n)
  else next.delete(n)
  showCurrent.value = next
}
/** Each character's profiles' use, as you set it (their stigmas weigh by it). */
const roles = useStored<Record<string, Record<number, StigmaRole>>>('skills.roles', {})
const roleOf = (n: number): StigmaRole | null => roles.value[picked.value?.[0] ?? '']?.[n] ?? null
const setRole = (n: number, role: StigmaRole | null): void => {
  const id = picked.value?.[0]
  if (!id) return
  const mine = { ...(roles.value[id] ?? {}) }
  if (role) mine[n] = role
  else delete mine[n]
  roles.value = { ...roles.value, [id]: mine }
}
const ROLE_LABEL: Record<StigmaRole, string> = { solo: 'Solo', group: 'Group', tank: 'Tank', heal: 'Heal', pvp: 'PvP' }
const roleChoices = computed(() => stigmaRoles(className.value))
// Each source by its site: a link's host, else a title's first word (YouTube, Inven, Timesaver...).
const stigmaGuides = computed(() =>
  stigmaSources(className.value)
    .map((u) => (/^https?:/.test(u) ? new URL(u).hostname.replace(/^www\./, '') : (u.split(/[\s(]/)[0] ?? u)))
    .filter((h, i, all) => !!h && all.indexOf(h) === i),
)
/** A step's effect and worth, for the title of a stigma's line. */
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
      // Below the first step no slot is open: its options are for later (Lv. 2 of 8, nothing to take yet).
      const soon = view.ahead && now.has(s.option) ? (view.now?.level ?? null) : null
      const state = soon !== null ? 'later' : now.has(s.option) ? (yours ? 'ok' : 'take') : yours && !view.ahead ? 'drop' : laterAt(s.option) ? 'later' : 'none'
      return { ...s, yours, locked: mine < s.level, state, at: soon ?? laterAt(s.option), share: shares.get(s.option) ?? 0 }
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
      <CharacterChips :model-value="picked?.[0] ?? null" class="mb-3" :all="false" :characters="characters.map(([id, c]) => ({ id, name: c.name }))" @update:model-value="(view.who = $event as string), (view.profile = null)" />
      <!-- The profile shown, the one you are in in the accent colour: each its own skills, stigmas and specialities. -->
      <div v-if="profileOptions.length" class="mb-3 flex flex-wrap items-center gap-3 text-xs">
        <Segmented :model-value="profileShown?.n ?? null" size="sm" :options="profileOptions" @update:model-value="view.profile = $event as number" />
        <!-- The shown profile's points: spent of the total (the most any profile spends), the free ones marked. -->
        <span v-for="pts in profilePoints" :key="pts.label" class="flex items-center gap-1.5">
          <span class="text-darker">{{ t(pts.label) }}</span>
          <span class="tabular-nums">{{ pts.spent }} / {{ pts.total }}</span>
          <span v-if="pts.total > pts.spent" class="rounded bg-yellow/15 px-1 text-[10px] tabular-nums text-yellow">{{ t('{n} free', { n: pts.total - pts.spent }) }}</span>
        </span>
      </div>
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
            <SkillTip v-for="r in actives" :key="r.skill" :skill="r.skill" :level="r.level ?? 1" kind="active"><div class="rounded-xl border border-card bg-card/30 p-3">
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
            </div></SkillTip>
          </div>
        </section>

        <!-- Stigmas. -->
        <section class="mb-6">
          <h2 class="mb-2 text-sm font-semibold">{{ t('Stigmas') }} <span class="font-normal text-darker">· {{ t('{n} slots', { n: build.stigmaSlots }) }}</span></h2>
          <div class="flex flex-wrap gap-2">
            <SkillTip v-for="r in stigmaCore" :key="r.skill" :skill="r.skill" :level="r.level ?? r.target ?? 1" kind="stigma"><div class="flex w-40 flex-col items-center gap-1 rounded-xl border border-card bg-card/40 p-2.5 text-center">
              <SkillIcon :code="r.skill" :size="40" />
              <div class="w-full truncate text-xs font-medium">{{ skillName(r.skill) }}</div>
              <span :class="['rounded px-1.5 text-[10px]', r.equipped >= 0.9 ? 'bg-accent/15 text-accent' : 'bg-dark text-darker']">{{ r.equipped >= 0.9 ? t('Taken by all') : t('{share} of the best', { share: pct(r.equipped) }) }}</span>
              <span class="text-[11px] tabular-nums" :class="r.level === null ? 'text-darker' : r.target && r.level < r.target ? 'text-yellow' : 'text-green'">
                {{ r.level !== null ? t('Lv. {n}', { n: r.level }) : '—' }}<template v-if="r.target"> / {{ r.target }}</template>
              </span>
            </div></SkillTip>
          </div>
          <!-- Your profiles: each its stigmas, the points spent, the points left. -->
          <div v-if="profiles.list.length" class="mt-3 flex flex-wrap gap-2">
            <div v-for="p in profiles.list" :key="p.n" :class="['w-60 rounded-xl border p-2.5 text-xs', p.active ? 'border-accent/50 bg-accent/5' : 'border-card']">
              <div class="mb-1.5 flex items-baseline gap-2">
                <span class="font-semibold">{{ t('Profile {n}', { n: p.n }) }}</span>
                <span v-if="p.active" class="rounded bg-accent/15 px-1 text-[10px] text-accent">{{ t('Active') }}</span>
                <span class="ml-auto tabular-nums text-darker">{{ p.spent }} / {{ profiles.total }}</span>
                <span v-if="profiles.total > p.spent" class="rounded bg-yellow/15 px-1 text-[10px] tabular-nums text-yellow">{{ t('{n} free', { n: profiles.total - p.spent }) }}</span>
              </div>
              <!-- What the profile is for: its stigmas weigh by it. -->
              <div v-if="roleChoices.length" class="mb-1.5 flex flex-wrap gap-1">
                <button
                  v-for="r in roleChoices"
                  :key="r"
                  type="button"
                  :class="['rounded px-1.5 py-0.5 text-[10px]', roleOf(p.n) === r ? 'bg-accent/20 text-accent' : 'bg-dark text-darker hover:text-default']"
                  @click="setRole(p.n, roleOf(p.n) === r ? null : r), setCurrent(p.n, false)"
                >
                  {{ t(ROLE_LABEL[r]) }}
                </button>
                <button
                  type="button"
                  :class="['ml-auto rounded px-1.5 py-0.5 text-[10px]', showCurrent.has(p.n) ? 'bg-accent/20 text-accent' : 'bg-dark text-darker hover:text-default']"
                  :title="t('The profile\'s stigmas as they are, nothing advised.')"
                  @click="setCurrent(p.n, !showCurrent.has(p.n))"
                >
                  {{ t('Reset') }}
                </button>
              </div>
              <div v-if="!p.stigmas.length && roleChoices.length && !p.rows.length" class="mb-1 text-[10px] text-darker">{{ t('No stigma slotted: pick a use for the ones to slot.') }}</div>
              <SkillTip v-for="s in p.rows" :key="s.skill" :skill="s.skill" :level="s.baseLevel || p.to.get(s.skill)?.to || 1" kind="stigma"><div class="flex items-center gap-1.5 py-0.5">
                <SkillIcon :code="s.skill" :size="18" />
                <span class="min-w-0 flex-1 truncate">{{ skillName(s.skill) }}</span>
                <span v-if="s.baseLevel === 0" class="rounded bg-accent/15 px-1 text-[10px] text-accent">{{ t('To slot') }}</span>
                <span v-else class="tabular-nums" :class="s.baseLevel >= 20 ? 'text-green' : 'text-default'">{{ t('Lv. {n}', { n: s.baseLevel }) }}</span>
                <!-- The level the guide's steps want it at. -->
                <template v-if="p.to.get(s.skill) && p.to.get(s.skill)!.to !== s.baseLevel">
                  <span :class="p.to.get(s.skill)!.to > s.baseLevel ? 'text-green' : 'text-red'">{{ p.to.get(s.skill)!.to > s.baseLevel ? '▲' : '▼' }}</span>
                  <span class="tabular-nums font-semibold" :class="p.to.get(s.skill)!.to > s.baseLevel ? 'text-green' : 'text-red'">{{ p.to.get(s.skill)!.to }}</span>
                </template>
              </div></SkillTip>
              <!-- Slotted, not for its use: to take out (its points go to the others). -->
              <SkillTip v-for="s in p.out" :key="'out' + s.skill" :skill="s.skill" :level="s.baseLevel" kind="stigma"><div class="flex items-center gap-1.5 py-0.5 text-darker">
                <SkillIcon :code="s.skill" :size="18" class="opacity-50" />
                <span class="min-w-0 flex-1 truncate line-through">{{ skillName(s.skill) }}</span>
                <span class="tabular-nums">{{ t('Lv. {n}', { n: s.baseLevel }) }}</span>
                <span class="rounded bg-red/15 px-1 text-[10px] text-red">{{ t('Take out') }}</span>
              </div></SkillTip>
              <div v-if="p.plan && p.plan.left > 0" class="mt-1 text-[10px] text-darker">{{ t('{n} points with no step worth them', { n: p.plan.left }) }}</div>
            </div>
          </div>
          <p v-if="profiles.list.length && stigmaGuides.length" class="mt-1 text-[10px] text-darker">{{ t('▲▼ the level the steps worth it want, from the class guides ({sites}); hover a stigma for its steps.', { sites: stigmaGuides.join(', ') }) }}</p>
          <p class="mt-1 text-[10px] text-darker">{{ t('Switch to each profile in game once with the overlay open: the game tells a profile\'s stigmas only as you switch to it.') }}</p>
          <div v-if="stigmaOther.length" class="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
            <span class="text-darker">{{ t('Also taken:') }}</span>
            <span v-for="r in stigmaOther" :key="r.skill" class="flex items-center gap-1 rounded-md bg-dark px-1.5 py-0.5">
              <SkillIcon :code="r.skill" :size="16" />{{ skillName(r.skill) }} <span class="text-darker">{{ pct(r.equipped) }}</span>
            </span>
          </div>
        </section>

        <!-- Skill points: the actives' and passives' base levels to move for their build's level. -->
        <section v-if="skillPoints && skillPoints.moves.length" class="mb-6">
          <h2 class="mb-1 text-sm font-semibold">{{ t('Skill points') }} <span class="font-normal text-darker">· {{ t('to move for the levels the build wants') }}</span></h2>
          <p class="mb-2 text-[10px] text-darker">{{ t('Base level from points (at most 10), against the level the best players run it at, with what your boards, cards and gear already give.') }}</p>
          <div class="grid grid-cols-[repeat(auto-fill,minmax(17rem,1fr))] gap-1.5">
            <SkillTip v-for="m in skillPoints.moves" :key="m.skill" :skill="m.skill" :level="m.level" :kind="m.kind"><div class="flex items-center gap-2 rounded-lg border border-card px-2 py-1.5 text-xs">
              <SkillIcon :code="m.skill" :size="24" />
              <div class="min-w-0 flex-1">
                <div class="truncate font-medium">{{ skillName(m.skill) }}</div>
                <div class="text-[10px] tabular-nums text-darker">{{ t('Lv. {n}', { n: m.level }) }} · {{ m.target ? t('Target {n}', { n: m.target }) : t('not raised') }}</div>
              </div>
              <span class="tabular-nums">{{ t('Base {from} → {to}', { from: m.base, to: m.to }) }}</span>
              <span :class="['rounded px-1.5 text-[10px] tabular-nums', m.delta > 0 ? 'bg-green/15 text-green' : 'bg-red/15 text-red']">{{ m.delta > 0 ? t('+{n} points', { n: m.delta }) : t('{n} points freed', { n: -m.delta }) }}</span>
            </div></SkillTip>
          </div>
        </section>

        <!-- Passives. -->
        <section class="mb-4">
          <h2 class="mb-2 text-sm font-semibold">{{ t('Passives') }} <span class="font-normal text-darker">· {{ t('in the order to raise them') }}</span></h2>
          <div class="grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-2">
            <SkillTip v-for="r in passives" :key="r.skill" :skill="r.skill" :level="r.level ?? 1" kind="passive"><div class="rounded-lg border border-card px-2 py-1.5 text-xs">
              <div class="flex items-center gap-2">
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
            </div></SkillTip>
          </div>
        </section>

        <p class="text-[10px] text-darkest">{{ t('Top {n} players of the class, {source}, {date}; specialities read from {k} of their fights.', { n: BUILDS_SOURCE.top, source: BUILDS_SOURCE.source, date: BUILDS_SOURCE.updatedAt, k: build.specs.players }) }}</p>
      </template>
    </template>
  </div>
</template>
