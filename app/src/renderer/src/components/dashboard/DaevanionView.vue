<script setup lang="ts">
// The Daevanion page: a character's boards as the game draws them, the nodes open now, and the
// best layout for its points (shared/daevanion.ts): the nodes to take in green, to give back in
// red, what giving them back costs in Kina, and the Board Effect before and after.
import EmptyState from '@/components/ui/EmptyState.vue'
import CharacterChips from '@/components/CharacterChips.vue'
import PageHeader from '@/components/ui/PageHeader.vue'
import SkillIcon from '@/components/SkillIcon.vue'
import { useStored } from '@/lib/now.ts'
import { t } from '@/lib/i18n.ts'
import { amount, dateTime } from '@/lib/format.ts'
import { bridge } from '@/lib/bridge.ts'
import { useApp } from '@/stores/app.ts'
import { placeSlots, WORN_ARCANA } from '@shared/inventory.ts'
import { computed, ref, watch } from 'vue'
import type { CharSheet } from '@shared/charSheet.ts'
import { accuracyFactor, critFactor, profileSummary, type CombatProfile } from '@shared/combatProfile.ts'
import { skillName } from '@shared/build.ts'
import { levelsByRoot, skillRoot } from '@shared/skillId.ts'
import { skillGuide } from '@shared/classBuilds.ts'
import {
  boardEffect, boardPool, DAEVANION_BASE, defaultWeights, nodePick, nodeWorth, parseEffect, pickPlayers, PICKS_SOURCE, plan, poolMode, POOLS, skillWorth, spentBy,
  type DaevanionMap, type DaevMode, type DaevNode, type PoolId,
} from '@shared/daevanion.ts'

interface View {
  who: string | null
  board: number | null
  mode: DaevMode
  keep: boolean
  weights: Record<DaevMode, Record<string, number>>
  showWeights: boolean
}
const store = useApp()
const view = useStored<View>('daevanion.view', { who: null, board: null, mode: 'pve', keep: false, weights: { pve: {}, pvp: {} }, showWeights: false }, (raw) => ({
  who: null, board: null, mode: 'pve', keep: false, showWeights: false, ...(raw as object), weights: Object.assign({ pve: {}, pvp: {} }, (raw as View | null)?.weights),
}) as View)
const characters = computed(() => Object.entries(store.inventories.characters).sort((a, b) => b[1].at - a[1].at))
const picked = computed(() => characters.value.find(([id]) => id === view.value.who) ?? characters.value[0] ?? null)
const className = computed(() => (picked.value ? (store.characters[picked.value[0]]?.className ?? null) : null))

// ---- what is known -----------------------------------------------------------------------------

const sheet = ref<CharSheet | null>(null)
const map = ref<DaevanionMap | null>(null)
const loading = ref(false)
async function load(fresh: boolean): Promise<void> {
  const id = picked.value?.[0]
  if (!id) return
  loading.value = true
  const [s, m, p] = await Promise.all([bridge().invoke('charsheet:get', id), bridge().invoke('daevanion:get', id, fresh), bridge().invoke('combat:profile', id)])
  loading.value = false
  if (picked.value?.[0] !== id) return
  sheet.value = s
  map.value = m
  profile.value = p
}
watch(
  () => picked.value?.[0] ?? null,
  () => {
    sheet.value = null
    map.value = null
    void load(true)
  },
  { immediate: true },
)

/** The site's open nodes lag this much behind the game. */
const SITE_LAG_MS = 3 * 60_000
/** Where the open nodes come from: the game's login list when newer than the site's answer, else the site's. */
const source = computed<{ open: Set<number>; from: 'game' | 'site'; at: number } | null>(() => {
  const m = map.value
  if (!m) return null
  const game = sheet.value?.daevanionNodes
  if (game && game.at > m.at - SITE_LAG_MS) return { open: new Set(game.boards.flatMap((b) => b.nodes)), from: 'game', at: game.at }
  return { open: new Set(m.open), from: 'site', at: m.at }
})
const open = computed(() => source.value?.open ?? new Set<number>())

/** The points of each pool: spent as the game last told (else counted from the open nodes), and left to spend. */
const points = computed<Record<PoolId, { spent: number; left: number }>>(() => {
  const counted = map.value ? spentBy(map.value, open.value) : { 1: 0, 2: 0, 3: 0 }
  const told = sheet.value?.daevanionPoints
  const earned = sheet.value?.daevanionEarned
  const spent = (pool: PoolId): number => told?.spent.find(([p]) => p === pool)?.[1] ?? counted[pool]
  // Left: the pool's total (its base and what its crystals earned) less the spent; none known before a login told it.
  const left = (pool: PoolId): number => {
    const got = earned?.earned.find(([p]) => p === pool)?.[1]
    return got === undefined ? 0 : Math.max(0, DAEVANION_BASE[pool] + got - spent(pool))
  }
  const of = (pool: PoolId): { spent: number; left: number } => ({ spent: spent(pool), left: left(pool) })
  return { 1: of(1), 2: of(2), 3: of(3) }
})
/** The points the game says are spent, against the open nodes': not the same, nodes changed since the list came. */
const stale = computed(() => {
  if (!map.value || !sheet.value?.daevanionPoints) return false
  const counted = spentBy(map.value, open.value)
  return POOLS.some((p) => (sheet.value!.daevanionPoints!.spent.find(([q]) => q === p)?.[1] ?? counted[p]) !== counted[p])
})

// ---- the plan ----------------------------------------------------------------------------------

/**
 * Each skill's level without the open nodes' and the worn Arcana's (the sheet's counts both): the
 * boards are the stable base, the cards come and go on top (the owner, 2026-12-15), so a skill the
 * cards alone take to its build's level keeps its nodes; one there without both is worth no more.
 */
const skills = computed(() => {
  const list = sheet.value?.skills?.list
  if (!list || !map.value) return skillWorth(className.value)
  const fromBoards = boardEffect(map.value, open.value).skills
  const byName = new Map([...fromBoards].map(([k, v]) => [k.toLowerCase(), v]))
  const cards = WORN_ARCANA.flatMap((n) => placeSlots(store.inventories, picked.value?.[1] ?? null, 'worn')[n]?.skills ?? [])
  const levels = levelsByRoot(list)
  const level = (skill: number): number | null => {
    const now = levels.get(skillRoot(skill))
    if (now === undefined) return null
    const fromCards = cards.filter(([x]) => skillRoot(x) === skillRoot(skill)).reduce((n, [, add]) => n + add, 0)
    return now - (byName.get(skillName(skill).toLowerCase()) ?? 0) - fromCards
  }
  return skillWorth(className.value, level)
})
const weights = computed<Record<DaevMode, Record<string, number>>>(() => ({
  pve: { ...defaultWeights('pve'), ...view.value.weights.pve },
  pvp: { ...defaultWeights('pvp'), ...view.value.weights.pvp },
}))
/** What the boss fights say (shared/combatProfile.ts): crit and Accuracy count less in PvE once they no longer help. */
const profile = ref<CombatProfile | null>(null)
const summary = computed(() => profileSummary(profile.value))
const PVE_SCALED: [string, (p: CombatProfile | null) => number][] = [
  ['Critical Hit', critFactor],
  ['PvE Accuracy', accuracyFactor],
]
const used = computed<Record<DaevMode, Record<string, number>>>(() => {
  const pve = { ...weights.value.pve }
  for (const [stat, f] of PVE_SCALED) if (pve[stat] !== undefined) pve[stat] = pve[stat]! * f(profile.value)
  return { pve, pvp: weights.value.pvp }
})
const worth = (n: DaevNode, pool: PoolId): number => nodeWorth(n, used.value[poolMode(pool, view.value.mode)], skills.value, nodePick(className.value, n.id))
const budgets = computed<Record<PoolId, number>>(() => ({ 1: points.value[1].spent + points.value[1].left, 2: points.value[2].spent + points.value[2].left, 3: points.value[3].spent + points.value[3].left }))
const result = computed(() => (map.value ? plan(map.value, open.value, budgets.value, worth, view.value.keep) : null))

const boards = computed(() => map.value?.boards ?? [])
const board = computed(() => boards.value.find((b) => b.id === view.value.board) ?? boards.value[0] ?? null)
const POOL_NAME: Record<PoolId, string> = { 1: 'White boards', 2: 'Ariel', 3: 'Azphel' }
const gain = (pool: PoolId): number | null => {
  const w = result.value?.worth[pool]
  return w && w.now > 0 ? (w.after - w.now) / w.now : null
}
const boardCount = (id: number): { open: number; total: number; add: number; remove: number } => {
  const b = boards.value.find((x) => x.id === id)!
  const nodes = b.nodes.filter((n) => n.type !== 'Start')
  return {
    open: nodes.filter((n) => open.value.has(n.id)).length,
    total: nodes.length,
    add: nodes.filter((n) => result.value?.add.has(n.id)).length,
    remove: nodes.filter((n) => result.value?.remove.has(n.id)).length,
  }
}

// ---- the grid ----------------------------------------------------------------------------------

const GRADE_COLOR: Record<string, string> = { Common: '#c9ced6', Rare: '#4ea3ff', Legend: '#f0b232', Unique: '#c06bff' }
/** A node's size and the gap between two (px), and the width every board is held to: 11 nodes of 60. */
const GRID_CELL = 60
const GRID_GAP = 6
const GRID_WIDTH = 11 * GRID_CELL + 10 * GRID_GAP
const grid = computed(() => {
  const b = board.value
  if (!b) return null
  const rows = b.nodes.map((n) => n.row)
  const cols = b.nodes.map((n) => n.col)
  const span = { rows: Math.max(...rows) - Math.min(...rows) + 1, cols: Math.max(...cols) - Math.min(...cols) + 1 }
  // Every board as wide as the four white ones (11 by 11, 60 px a node): Triniel's 13 and Ariel's and
  // Azphel's 15 get smaller nodes, so the side panel stays beside them.
  const cell = Math.min(GRID_CELL, Math.floor((GRID_WIDTH - (span.cols - 1) * GRID_GAP) / span.cols))
  return { r0: Math.min(...rows), c0: Math.min(...cols), ...span, cell }
})
const skillIds = computed(() => new Map(skillGuide(className.value).map((g) => [skillName(g.skill).toLowerCase(), g.skill])))
const nodeSkill = (n: DaevNode): number | null => {
  const p = n.type === 'SkillLevel' && n.effects[0] ? parseEffect(n.effects[0]) : null
  return p ? (skillIds.value.get(p.stat.toLowerCase()) ?? null) : null
}
const SHORT: [RegExp, string][] = [
  [/^Attack Bonus/, 'ATK'], [/^PvE Attack/, 'PvE'], [/^PvP Attack/, 'PvP'], [/^Boss Attack/, 'BOSS'],
  [/Critical Damage Boost/, 'CDMG'], [/Critical Damage Tolerance/, 'CDEF'], [/Critical Hit Resist/, 'CRES'], [/Critical Hit/, 'CRIT'],
  [/Damage Boost/, 'DMG'], [/Damage Tolerance/, 'TOL'], [/Combat Speed/, 'SPD'], [/Cooldown/, 'CD'],
  [/Multi-Hit Chance/, 'MH'], [/Multi-Hit Resist/, 'MHR'], [/Status Effect Chance/, 'SE'], [/Status Effect Resist/, 'SER'],
  [/Accuracy/, 'ACC'], [/Evasion/, 'EVA'], [/Defense/, 'DEF'], [/^HP/, 'HP'], [/^MP/, 'MP'],
]
const short = (n: DaevNode): string => SHORT.find(([re]) => re.test(n.effects[0] ?? ''))?.[1] ?? '·'
/** A stat node's amount as the game words it: "+3", "+100", "+1.5%" (a node of two stats, the first). */
const amountOf = (n: DaevNode): string => {
  const p = n.effects[0] ? parseEffect(n.effects[0]) : null
  return p ? `+${p.value}${p.percent ? '%' : ''}` : ''
}
type State = 'open' | 'add' | 'remove' | 'closed'
const state = (n: DaevNode): State =>
  n.type === 'Start' ? 'open' : result.value?.add.has(n.id) ? 'add' : result.value?.remove.has(n.id) ? 'remove' : open.value.has(n.id) ? 'open' : 'closed'
const tip = (n: DaevNode): string =>
  n.type === 'Start'
    ? t('Start')
    : [n.effects.join(', '), t('{n} pts', { n: n.cost }), pickText(n), t('worth {v}', { v: worth(n, boardPool(Math.floor(n.id / 10_000))).toFixed(2) })].filter(Boolean).join(' · ')
const pickText = (n: DaevNode): string => {
  const p = nodePick(className.value, n.id)
  return p === null ? '' : t('open on {p} of the best', { p: `${Math.round(p * 100)}%` })
}

// ---- the Board Effect, before and after ---------------------------------------------------------

const effects = computed(() => {
  if (!map.value || !result.value || !board.value) return { stats: [], skills: [] }
  const pool = boardPool(board.value.id)
  const poolMap = { ...map.value, boards: map.value.boards.filter((b) => boardPool(b.id) === pool) }
  const before = boardEffect(poolMap, open.value)
  const after = boardEffect(poolMap, result.value.open)
  const stats = [...new Set([...before.stats.keys(), ...after.stats.keys()])].map((k) => ({
    name: k, before: before.stats.get(k)?.value ?? 0, after: after.stats.get(k)?.value ?? 0, percent: (before.stats.get(k) ?? after.stats.get(k))!.percent,
  }))
  const skl = [...new Set([...before.skills.keys(), ...after.skills.keys()])].map((k) => ({ name: k, before: before.skills.get(k) ?? 0, after: after.skills.get(k) ?? 0 }))
  const order = <T extends { before: number; after: number }>(a: T, b: T): number => Number(b.after !== b.before) - Number(a.after !== a.before)
  return { stats: stats.sort(order), skills: skl.sort(order) }
})
const fmt = (v: number, percent: boolean): string => `+${Math.round(v * 100) / 100}${percent ? '%' : ''}`

// ---- the weights -------------------------------------------------------------------------------

const weightRows = computed(() => Object.entries(weights.value[view.value.mode]).sort((a, b) => b[1] - a[1]))
function setWeight(stat: string, raw: string): void {
  const v = Number(raw)
  if (!Number.isFinite(v) || v < 0) return
  const mode = view.value.mode
  view.value = { ...view.value, weights: { ...view.value.weights, [mode]: { ...view.value.weights[mode], [stat]: v } } }
}
function resetWeights(): void {
  view.value = { ...view.value, weights: { ...view.value.weights, [view.value.mode]: {} } }
}
const when = (at: number): string => dateTime(at)
</script>

<template>
  <div>
    <PageHeader title="Daevanion" about="Your Daevanion boards as the game draws them, and the best layout for your points: the nodes to take in green, to give back in red, what giving them back costs, and the Board Effect before and after." />
    <EmptyState v-if="!characters.length" title="No character yet." hint="With the overlay open, log in with a character from the character selection: its boards show here." />

    <template v-else>
      <div class="mb-3 flex flex-wrap items-center gap-2">
        <CharacterChips :model-value="picked?.[0] ?? null" :all="false" :characters="characters.map(([id, c]) => ({ id, name: c.name }))" @update:model-value="view.who = $event as string" />
        <button type="button" class="ml-auto rounded-md bg-dark px-2 py-1 text-xs text-default hover:bg-card disabled:opacity-50" :disabled="loading" @click="load(true)">
          {{ loading ? t('Asking…') : t('Refresh') }}
        </button>
      </div>

      <p v-if="!map && !loading" class="rounded-xl border border-card px-4 py-6 text-center text-xs text-darker">{{ t('NCSoft\'s site did not answer for this character: its boards cannot be drawn.') }}</p>

      <template v-else-if="map && result && board && grid">
        <p class="mb-3 text-xs text-darker">
          {{ source?.from === 'game' ? t('Open nodes as the game told them at the login of {at}.', { at: when(source.at) }) : t('Open nodes as NCSoft\'s site had them at {at} (2-3 minutes behind the game).', { at: when(source!.at) }) }}
          <span v-if="stale" class="text-yellow"> {{ t('Nodes changed since: log in again, or refresh in 3 minutes.') }}</span>
        </p>

        <!-- The pools and the choices -->
        <div class="mb-3 grid gap-2 sm:grid-cols-3">
          <div v-for="pool in POOLS" :key="pool" class="rounded-lg border border-card px-3 py-2">
            <div class="flex items-baseline justify-between text-xs">
              <span class="font-medium text-default">{{ t(POOL_NAME[pool]) }}</span>
              <span class="text-darker">{{ t(poolMode(pool, view.mode) === 'pve' ? 'PvE' : 'PvP') }}</span>
            </div>
            <div class="mt-1 text-xs text-darker">
              {{ t('{spent} spent, {left} left', { spent: points[pool].spent, left: points[pool].left }) }}
            </div>
            <div class="mt-1 text-xs">
              <span v-if="gain(pool) !== null && gain(pool)! > 0.0005" class="text-green">{{ t('+{p} worth', { p: `${(gain(pool)! * 100).toFixed(1)}%` }) }}</span>
              <span v-else class="text-darker">{{ t('Already the best found') }}</span>
            </div>
          </div>
        </div>

        <div class="mb-3 flex flex-wrap items-center gap-3 text-xs">
          <div class="flex overflow-hidden rounded-md border border-card">
            <button v-for="m in (['pve', 'pvp'] as const)" :key="m" type="button" class="px-2 py-1" :class="view.mode === m ? 'bg-accent/15 text-accent' : 'text-darker hover:bg-dark'" @click="view.mode = m">
              {{ t(m === 'pve' ? 'White boards for PvE' : 'White boards for PvP') }}
            </button>
          </div>
          <label class="flex items-center gap-1.5 text-default">
            <input v-model="view.keep" type="checkbox" />
            {{ t('Give nothing back') }}
          </label>
          <span class="ml-auto text-default">
            <span class="text-green">+{{ result.add.size }}</span> ·
            <span class="text-red">−{{ result.remove.size }}</span> ·
            {{ t('{kina} Kina to give back', { kina: amount(result.kina) }) }}
          </span>
        </div>

        <!-- The boards -->
        <div class="mb-3 flex flex-wrap gap-1">
          <button
            v-for="b in boards"
            :key="b.id"
            type="button"
            class="rounded-md px-2 py-1 text-xs"
            :class="board.id === b.id ? 'bg-accent/15 text-accent' : 'bg-dark text-default hover:bg-card'"
            @click="view.board = b.id"
          >
            {{ b.name }}
            <span class="text-darker">{{ boardCount(b.id).open }}/{{ boardCount(b.id).total }}</span>
            <span v-if="boardCount(b.id).add" class="text-green"> +{{ boardCount(b.id).add }}</span>
            <span v-if="boardCount(b.id).remove" class="text-red"> −{{ boardCount(b.id).remove }}</span>
          </button>
        </div>

        <div class="flex flex-wrap items-start gap-4">
          <div class="rounded-xl border border-card bg-dark/50 p-3">
            <div class="grid gap-1.5" :style="{ gridTemplateColumns: `repeat(${grid.cols}, ${grid.cell}px)`, gridTemplateRows: `repeat(${grid.rows}, ${grid.cell}px)` }">
              <div
                v-for="n in board.nodes"
                :key="n.id"
                :title="tip(n)"
                class="relative flex items-center justify-center rounded-lg text-sm font-semibold"
                :style="{
                  gridRow: n.row - grid.r0 + 1,
                  gridColumn: n.col - grid.c0 + 1,
                  // To give back: dimmed as a node not taken, its red ring and badge left bright.
                  border: `3px solid ${n.type === 'Start' ? '#fff' : GRADE_COLOR[n.grade] ?? '#888'}${state(n) === 'remove' ? '59' : ''}`,
                  background: state(n) === 'open' ? `${GRADE_COLOR[n.grade] ?? '#888'}40` : 'transparent',
                  opacity: state(n) === 'closed' ? 0.35 : 1,
                  boxShadow: state(n) === 'add' ? '0 0 0 3px #22c55e' : state(n) === 'remove' ? '0 0 0 3px #ef4444' : 'none',
                }"
              >
                <span class="flex items-center justify-center" :style="{ opacity: state(n) === 'remove' ? 0.35 : 1 }">
                <svg v-if="n.type === 'Start'" viewBox="0 0 16 16" :style="{ width: `${grid.cell / 2}px`, height: `${grid.cell / 2}px` }" fill="#fff"><path d="M8 1.5 9.8 6h4.7l-3.8 2.9 1.5 4.6L8 10.7l-4.2 2.8 1.5-4.6L1.5 6h4.7z" /></svg>
                <SkillIcon v-else-if="nodeSkill(n)" :code="nodeSkill(n)!" :size="grid.cell - 14" />
                <span v-else-if="n.type === 'SkillLevel'" class="text-xs">SK</span>
                <span v-else class="flex flex-col items-center leading-tight" :style="{ color: GRADE_COLOR[n.grade] }">
                  <span :class="grid.cell < GRID_CELL ? 'text-[9px]' : 'text-[11px]'">{{ short(n) }}</span>
                  <span :class="['text-default', grid.cell < GRID_CELL ? 'text-[11px]' : 'text-[13px]']">{{ amountOf(n) }}</span>
                </span>
                </span>
                <span v-if="state(n) === 'add'" class="absolute -right-1.5 -top-1.5 flex size-5 items-center justify-center rounded-full bg-green text-sm font-bold text-black">+</span>
                <span v-if="state(n) === 'remove'" class="absolute -right-1.5 -top-1.5 flex size-5 items-center justify-center rounded-full bg-red text-sm font-bold text-black">−</span>
              </div>
            </div>
            <div class="mt-3 flex flex-wrap gap-4 text-xs text-darker">
              <span v-for="(c, g) in GRADE_COLOR" :key="g"><span class="inline-block size-2 rounded-sm" :style="{ background: c }" /> {{ t(g) }}</span>
              <span><span class="text-green">+</span> {{ t('to take') }}</span>
              <span><span class="text-red">−</span> {{ t('to give back') }}</span>
            </div>
          </div>

          <!-- The Board Effect of the board's pool -->
          <div class="min-w-64 flex-1 rounded-xl border border-card px-3 py-2 text-xs">
            <div class="mb-1 font-medium text-default">{{ t('Board Effect: {pool}', { pool: t(POOL_NAME[boardPool(board.id)]) }) }}</div>
            <div class="mb-1 mt-2 text-darker">{{ t('Stat Effect') }}</div>
            <div v-for="s in effects.stats" :key="s.name" class="flex justify-between gap-3 py-0.5">
              <span class="text-default">{{ s.name }}</span>
              <span :class="s.after > s.before ? 'text-green' : s.after < s.before ? 'text-red' : 'text-darker'">
                {{ fmt(s.before, s.percent) }}<template v-if="s.after !== s.before"> → {{ fmt(s.after, s.percent) }}</template>
              </span>
            </div>
            <div class="mb-1 mt-2 text-darker">{{ t('Skill Effect') }}</div>
            <div v-for="s in effects.skills" :key="s.name" class="flex justify-between gap-3 py-0.5">
              <span class="flex items-center gap-1.5 text-default">
                <SkillIcon v-if="skillIds.get(s.name.toLowerCase())" :code="skillIds.get(s.name.toLowerCase())!" :size="16" />{{ s.name }}
              </span>
              <span :class="s.after > s.before ? 'text-green' : s.after < s.before ? 'text-red' : 'text-darker'">
                +{{ s.before }}<template v-if="s.after !== s.before"> → +{{ s.after }}</template>
              </span>
            </div>
          </div>
        </div>

        <!-- The weights -->
        <div class="mt-4 rounded-xl border border-card px-3 py-2 text-xs">
          <button type="button" class="flex w-full items-center justify-between text-default" @click="view.showWeights = !view.showWeights">
            <span>{{ t('What a stat is worth ({mode}), an Attack Bonus +3 node the measure', { mode: view.mode === 'pve' ? 'PvE' : 'PvP' }) }}</span>
            <span class="text-darker">{{ view.showWeights ? '▾' : '▸' }}</span>
          </button>
          <template v-if="view.showWeights">
            <p class="mt-1 text-darker">{{ t('Per unit of the stat. A skill level is worth up to {n}, as much as the best players of the class run and raise the skill.', { n: 3 }) }}</p>
            <div class="mt-2 grid gap-x-4 gap-y-1 sm:grid-cols-2">
              <label v-for="[stat, w] in weightRows" :key="stat" class="flex items-center justify-between gap-2">
                <span class="text-default">{{ stat }}</span>
                <input type="number" step="0.01" min="0" class="w-20 rounded bg-dark px-1 py-0.5 text-right text-default" :value="Math.round(w * 1000) / 1000" @change="setWeight(stat, ($event.target as HTMLInputElement).value)" />
              </label>
            </div>
            <button type="button" class="mt-2 rounded-md bg-dark px-2 py-1 text-default hover:bg-card" @click="resetWeights">{{ t('Back to the defaults') }}</button>
          </template>
        </div>
        <p v-if="summary" class="mt-2 text-[11px] text-darker">
          {{ t('On bosses, 14 days: crit {c} (cap 50%), parried or blocked {p}. In PvE, Critical Hit counts {cf} of its worth, Accuracy {af}.', {
            c: summary.crit === null ? '?' : `${(summary.crit * 100).toFixed(1)}%`, p: summary.parried === null ? '?' : `${(summary.parried * 100).toFixed(1)}%`,
            cf: `${Math.round(summary.critCounts * 100)}%`, af: `${Math.round(summary.accuracyCounts * 100)}%` }) }}
        </p>
        <p class="mt-2 text-[11px] text-darker">
          {{ t('A node is worth 70% what the top {n} of the class choose ({source}, {date}), 30% its stats as weighed here.', { n: pickPlayers(className), source: PICKS_SOURCE.source, date: PICKS_SOURCE.updatedAt.slice(0, 10) }) }}
        </p>
      </template>
    </template>
  </div>
</template>
