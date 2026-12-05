<script setup lang="ts">
// The crafting recipes, priced (shared/recipeCost.ts): every one by craft and kind, filtered (what you
// can craft now, your favourites...) and sorted, each a compact row opened for its detail: what it
// takes with what you have of it, and once priced (its button, or the shown ones' at once) what each
// ingredient costs, what crafting it N times costs buying what you lack or it all, and what it sells
// for, a proc at its chance, on your server's market and your region's world market. An ingredient
// you can craft yourself links to its recipe. Prices from questlog.gg (main/market.ts), on request.
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import PageHeader from '@/components/ui/PageHeader.vue'
import { bridge } from '@/lib/bridge.ts'
import { ago } from '@/lib/format.ts'
import { gradeClass, gradeName } from '@/lib/grades.ts'
import { t } from '@/lib/i18n.ts'
import { useNow, useStored } from '@/lib/now.ts'
import { useApp } from '@/stores/app.ts'
import { characterId } from '@shared/characters.ts'
import { serverFaction } from '@shared/servers.ts'
import { itemIcon } from '@shared/itemRef.ts'
import { formatKina } from '@shared/kina.ts'
import { marketItem, type MarketPrices } from '@shared/market.ts'
import { kindName, type Recipe } from '@shared/recipeBook.ts'
import {
  lackingOf,
  ownedCounts,
  ownedTotal,
  recipeCost,
  recipeItems,
  recipeRows,
  recipesMaking,
  serverPrice,
  worldPrice,
  type RecipeCost,
  type RecipeRow,
} from '@shared/recipeCost.ts'

const store = useApp()
const now = useNow(60_000)
/** Your faction's recipes (the other's too on request): yours from the character playing's server. */
const faction = computed(() => (store.me ? serverFaction(store.me.server) : null))
const bothFactions = useStored('recipes-both-factions', false)
const allRows = computed(() => recipeRows(bothFactions.value ? null : faction.value))

const prices = ref<MarketPrices>({})
let off: (() => void) | null = null
onMounted(async () => {
  off = bridge().on('market:changed', (p) => (prices.value = p))
  prices.value = await bridge().invoke('market:get')
})
onBeforeUnmount(() => off?.())

/** What you have, where: the character playing's bags and warehouse, the account's warehouse. */
const owned = computed(() => ownedCounts(store.inventories, store.me ? characterId(store.me.server, store.me.name) : null))
const have = (item: number): number => ownedTotal(owned.value.get(marketItem(item)))
const haveWhere = (item: number): string => {
  const o = owned.value.get(marketItem(item))
  return o ? t('Bags {a} · warehouse {b} · account {c}', { a: o.bag, b: o.warehouse, c: o.account }) : t('None')
}

// ---- what is shown, kept for next time (this window's own) ----------------------------------------
type Sort = 'grade' | 'name' | 'level' | 'mastery' | 'profit' | 'margin' | 'cost' | 'sale'
const craft = useStored('recipes-craft', '')
const kind = useStored('recipes-kind', '')
const grade = useStored('recipes-grade', 0)
const sort = useStored<Sort>('recipes-sort', 'grade')
const times = useStored('recipes-times', 1, (raw) => Math.max(1, Math.min(999, Number(raw) || 1)))
const favouriteIds = useStored<number[]>('recipes-favourites', [], (raw) => (Array.isArray(raw) ? raw.map(Number) : []))
const favourites = computed(() => new Set(favouriteIds.value))
const search = ref('')
const show = ref<'all' | 'craftable' | 'almost' | 'favourites'>('all')
const toggleFavourite = (id: number): void => {
  favouriteIds.value = favourites.value.has(id) ? favouriteIds.value.filter((f) => f !== id) : [...favouriteIds.value, id]
}

const count = (list: RecipeRow[], key: (r: RecipeRow) => string | null): [string, number][] => {
  const by = new Map<string, number>()
  for (const r of list) {
    const k = key(r)
    if (k) by.set(k, (by.get(k) ?? 0) + 1)
  }
  return [...by].sort((a, b) => a[0].localeCompare(b[0]))
}
const crafts = computed(() => count(allRows.value, (r) => r.craft))
const kinds = computed(() => count(allRows.value.filter((r) => !craft.value || r.craft === craft.value), (r) => r.kind))
const grades = computed(() => [...new Set(allRows.value.map((r) => r.product.grade))].sort((a, b) => a - b))

// ---- prices ----------------------------------------------------------------------------------------
/** The recipes asked priced (their button, or the shown ones'). */
const asked = ref(new Set<number>())
/**
 * The recipes priced: asked, or every price they need already fetched (for another recipe: an
 * ingredient's price counts in every recipe taking it). Their costs shown, and sorted by.
 */
const priced = computed(() => new Set(allRows.value.filter((r) => asked.value.has(r.id) || recipeItems(r).every((i) => prices.value[marketItem(i)])).map((r) => r.id)))
/** The items asked for, when: shown coming until their price is newer (or it failed, a while on). */
const coming = ref(new Map<number, number>())
const COMING_FOR_MS = 120_000
const isComing = (i: number): boolean => {
  const since = coming.value.get(marketItem(i))
  return since !== undefined && Date.now() - since < COMING_FOR_MS && (prices.value[marketItem(i)]?.at ?? 0) < since
}
function price(list: RecipeRow[], again = false): void {
  const next = new Set(asked.value)
  for (const r of list) next.add(r.id)
  asked.value = next
  // Its ingredients' own recipes too: what crafting them would cost.
  const makers = list.flatMap((r) => r.inputs.flatMap((i) => recipesMaking(i.item).slice(0, 1)))
  const items = [...new Set([...list, ...makers].flatMap(recipeItems))]
  // Asked again: shown coming, each until its new price (the old ones meanwhile cleared).
  const at = Date.now()
  const c = new Map(coming.value)
  for (const i of items) if (again || !prices.value[marketItem(i)]) c.set(marketItem(i), at)
  coming.value = c
  void bridge().invoke('market:want', items, again)
}
const PRICE_AT_ONCE = 20
/** Your mastery in each craft (typed in: the success of a recipe that can fail goes by it). */
const masteries = useStored<Record<string, number>>('recipes-mastery', {}, (raw) => (raw && typeof raw === 'object' ? (raw as Record<string, number>) : {}))
const masteryOf = (craft: string): number | null => masteries.value[craft] ?? null
function setMastery(craft: string, value: string): void {
  const n = Math.round(Number(value))
  const next = { ...masteries.value }
  if (value === '' || !Number.isFinite(n) || n <= 0) delete next[craft]
  else next[craft] = n
  masteries.value = next
}
/** A way of a recipe priced, on both markets, at your mastery. */
const costs = (way: Recipe): { server: RecipeCost; world: RecipeCost } => ({
  server: recipeCost(way, owned.value, serverPrice(prices.value), times.value, masteryOf(way.craft)),
  world: recipeCost(way, owned.value, worldPrice(prices.value), times.value, masteryOf(way.craft)),
})
/** Its best way on your server (the most profit): what its row shows and sorts by. */
const best = (r: RecipeRow): RecipeCost => {
  const all = r.ways.map((w) => costs(w).server)
  return all.reduce((a, b) => ((b.profit ?? -Infinity) > (a.profit ?? -Infinity) ? b : a))
}
/** A way in words: sure, or with its proc and success. */
const wayName = (w: Recipe): string =>
  w.successRates ? t('with proc, {s}% success', { s: Math.round(costs(w).server.success * 100) }) : t('sure, no proc')
const unit = (i: number, m: 'server' | 'world'): number | null => (m === 'server' ? serverPrice(prices.value) : worldPrice(prices.value))(i)
/** A price as a cell: coming (asked), blank never fetched, '–' not on that market. */
const cell = (i: number, m: 'server' | 'world', times = 1): string =>
  isComing(i) ? '…' : !prices.value[marketItem(i)] ? '' : unit(i, m) === null ? '–' : kina(unit(i, m)! * times)
/** An ingredient crafted rather than bought: each one's cost, buying all it takes (server prices); null when not known. */
const craftedEach = (m: Recipe): number | null => {
  const all = recipeCost(m, new Map(), serverPrice(prices.value)).all
  return all === null ? null : all / m.product.quantity
}
/** Still waiting for some of its prices (asked, not come yet). */
const waiting = (r: RecipeRow): boolean => recipeItems(r).some((i) => !prices.value[marketItem(i)] || isComing(i))
/** When its prices were fetched, the oldest of them. */
const pricedAt = (r: RecipeRow): number | null => {
  const ats = recipeItems(r).map((i) => prices.value[marketItem(i)]?.at).filter((a): a is number => !!a)
  return ats.length ? Math.min(...ats) : null
}

// ---- the list --------------------------------------------------------------------------------------
const lacks = (r: RecipeRow): number => r.inputs.filter((i) => lackingOf(i, owned.value, times.value) > 0).length
const shown = computed(() => {
  const q = search.value.trim().toLowerCase()
  const list = allRows.value.filter(
    (r) =>
      (!craft.value || r.craft === craft.value) &&
      (!kind.value || r.kind === kind.value) &&
      (!grade.value || r.product.grade === grade.value) &&
      (show.value !== 'favourites' || favourites.value.has(r.id)) &&
      (show.value !== 'craftable' || lacks(r) === 0) &&
      (show.value !== 'almost' || lacks(r) <= 1) &&
      (!q || r.product.name.toLowerCase().includes(q) || r.inputs.some((i) => i.name.toLowerCase().includes(q))),
  )
  const value = (r: RecipeRow, f: (c: RecipeCost) => number | null): number => (priced.value.has(r.id) ? (f(best(r)) ?? -Infinity) : -Infinity)
  const byName = (a: RecipeRow, b: RecipeRow): number => a.product.name.localeCompare(b.product.name)
  const by: Record<Sort, (a: RecipeRow, b: RecipeRow) => number> = {
    name: byName,
    grade: (a, b) => b.product.grade - a.product.grade || byName(a, b),
    level: (a, b) => (b.product.level ?? -1) - (a.product.level ?? -1) || byName(a, b),
    mastery: (a, b) => b.mastery.level - a.mastery.level || byName(a, b),
    profit: (a, b) => value(b, (c) => c.profit) - value(a, (c) => c.profit) || byName(a, b),
    margin: (a, b) => value(b, (c) => c.margin) - value(a, (c) => c.margin) || byName(a, b),
    cost: (a, b) => value(b, (c) => (c.missing === null ? null : -c.missing)) - value(a, (c) => (c.missing === null ? null : -c.missing)) || byName(a, b),
    sale: (a, b) => value(b, (c) => c.sale) - value(a, (c) => c.sale) || byName(a, b),
  }
  return [...list].sort(by[sort.value])
})
const LIMIT = 50
const limit = ref(LIMIT)
watch([craft, kind, grade, show, search], () => (limit.value = LIMIT))
const open = ref(new Set<number>())
/** Priced and opened: its button. */
function priceOne(r: RecipeRow): void {
  price([r], priced.value.has(r.id))
  open.value = new Set(open.value).add(r.id)
}
const toggle = (id: number): void => {
  const next = new Set(open.value)
  if (!next.delete(id)) next.add(id)
  open.value = next
}
/** An ingredient's recipe, opened and shown: the list filtered to it. */
function goTo(r: RecipeRow): void {
  craft.value = ''
  kind.value = ''
  grade.value = 0
  show.value = 'all'
  search.value = r.product.name
  open.value = new Set([r.id])
}

const kina = (n: number | null): string => (n === null ? '–' : formatKina(Math.round(n)))
const pct = (n: number | null): string => (n === null ? '–' : `${n >= 0 ? '+' : ''}${Math.round(n * 100)}%`)
const label = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1)
const tone = (n: number | null): string => (n === null ? 'text-darker' : n >= 0 ? 'text-green' : 'text-red')
const chip = (on: boolean): string[] => ['rounded-full border px-2.5 py-0.5 transition', on ? 'border-accent bg-accent/20 text-default' : 'border-light text-darker hover:text-default']
</script>

<template>
  <div class="space-y-3">
    <PageHeader
      title="Recipes"
      :about="t('Every crafting recipe, with what it takes and what you have of it (the character playing\'s bags and warehouse, and the account\'s). Price one: what crafting it costs buying what you lack, or buying it all, and what it sells for, a proc counted at its chance, on your server\'s market and on your region\'s world market (questlog.gg\'s prices).')"
    />

    <!-- The crafts, then the kinds of the one picked. -->
    <div class="flex flex-wrap gap-1.5 text-xs">
      <button type="button" :class="chip(!craft)" @click="(craft = ''), (kind = '')">{{ t('Every craft') }} <span class="tabular-nums text-darker">{{ allRows.length }}</span></button>
      <button v-for="[c, n] in crafts" :key="c" type="button" :class="chip(craft === c)" @click="(craft = c), (kind = '')">
        {{ t(label(c)) }} <span class="tabular-nums text-darker">{{ n }}</span>
      </button>
    </div>
    <div v-if="craft && kinds.length > 1" class="flex flex-wrap gap-1.5 text-[11px]">
      <button type="button" :class="chip(!kind)" @click="kind = ''">{{ t('Every kind') }}</button>
      <button v-for="[k, n] in kinds" :key="k" type="button" :class="chip(kind === k)" @click="kind = k">
        {{ t(kindName(k)) }} <span class="tabular-nums text-darker">{{ n }}</span>
      </button>
    </div>

    <!-- Search, filters, sort, how many crafts, pricing the shown ones. -->
    <div class="flex flex-wrap items-center gap-2 text-xs">
      <input v-model="search" type="search" :placeholder="t('Search an item…')" class="w-52 rounded-md border border-light bg-dark px-2 py-1" />
      <select v-model.number="grade" class="rounded-md border border-light bg-dark px-2 py-1">
        <option :value="0">{{ t('Every rarity') }}</option>
        <option v-for="g in grades" :key="g" :value="g">{{ t(gradeName(g)) }}</option>
      </select>
      <select v-model="show" class="rounded-md border border-light bg-dark px-2 py-1">
        <option value="all">{{ t('All recipes') }}</option>
        <option value="craftable">{{ t('Craftable now') }}</option>
        <option value="almost">{{ t('One ingredient lacking at most') }}</option>
        <option value="favourites">{{ t('Favourites') }}</option>
      </select>
      <label v-if="faction" class="flex items-center gap-1 text-darker">
        <input v-model="bothFactions" type="checkbox" />
        {{ t('Also the other faction') }}
      </label>
      <label class="flex items-center gap-1 text-darker" :title="t('How many times to craft it: what it takes, lacks and earns, all of them')">
        ×
        <input v-model.number="times" type="number" min="1" max="999" class="w-14 rounded-md border border-light bg-dark px-1.5 py-1 text-default" />
      </label>
      <span class="ml-auto text-darker">{{ t('Sort by') }}</span>
      <select v-model="sort" class="rounded-md border border-light bg-dark px-2 py-1">
        <option value="grade">{{ t('Rarity') }}</option>
        <option value="name">{{ t('Name') }}</option>
        <option value="level">{{ t('Item level') }}</option>
        <option value="mastery">{{ t('Mastery') }}</option>
        <option value="profit">{{ t('Profit (priced ones)') }}</option>
        <option value="margin">{{ t('Margin (priced ones)') }}</option>
        <option value="cost">{{ t('Cheapest (priced ones)') }}</option>
        <option value="sale">{{ t('Sale (priced ones)') }}</option>
      </select>
      <button
        type="button"
        class="rounded-md border border-light px-2.5 py-1 text-dark hover:bg-accent hover:text-white disabled:opacity-40"
        :disabled="!shown.length"
        :title="t('Ask for the prices of the first {n} shown (questlog.gg, one item at a time: a while for many)', { n: PRICE_AT_ONCE })"
        @click="price(shown.slice(0, PRICE_AT_ONCE))"
      >
        {{ t('Price the first {n}', { n: Math.min(PRICE_AT_ONCE, shown.length) }) }}
      </button>
      <span class="tabular-nums text-darker">{{ t('{n} recipes', { n: shown.length }) }}</span>
    </div>

    <div v-if="!shown.length" class="rounded-lg border border-card px-3 py-6 text-center text-sm text-darker">{{ t('No recipe as asked.') }}</div>
    <div class="space-y-1">
      <div v-for="r in shown.slice(0, limit)" :key="r.id" class="rounded-lg border border-card bg-dark/40">
        <!-- The row: the product, what it takes in short, its profit once priced. -->
        <div class="flex cursor-pointer items-center gap-2 px-3 py-1.5 hover:bg-dark/60" @click="toggle(r.id)">
          <button
            type="button"
            :class="['shrink-0 text-base leading-none', favourites.has(r.id) ? 'text-yellow' : 'text-darkest hover:text-darker']"
            :title="favourites.has(r.id) ? t('Remove from favourites') : t('Add to favourites')"
            @click.stop="toggleFavourite(r.id)"
          >
            ★
          </button>
          <img v-if="itemIcon(r.product.icon)" :src="itemIcon(r.product.icon)!" alt="" class="size-8 shrink-0 rounded" draggable="false" loading="lazy" />
          <div class="w-64 min-w-0 shrink-0">
            <div :class="['truncate text-[13px] font-semibold', gradeClass(r.product.grade)]" :title="r.product.name">
              {{ r.product.name }}<span v-if="r.product.quantity > 1" class="text-darker"> ×{{ r.product.quantity }}</span>
            </div>
            <div class="truncate text-[11px] text-darker">
              {{ t(label(r.craft)) }}<template v-if="r.kind"> · {{ t(kindName(r.kind)) }}</template>
              <template v-if="r.product.level"> · {{ t('ilvl {n}', { n: r.product.level }) }}</template>
              <template v-if="r.mastery.level"> · {{ t('mastery {n}', { n: r.mastery.level }) }}</template>
              <template v-if="r.proc"> · {{ t('proc {p}%', { p: Math.round(r.procChance * 100) }) }}</template>
              <template v-if="r.ways.length > 1"> · {{ t('or sure') }}</template>
            </div>
          </div>
          <!-- Its ingredients' icons: dimmed while you lack some. -->
          <div class="flex min-w-0 flex-1 flex-wrap items-center gap-1">
            <span v-for="i in r.inputs" :key="i.item" class="relative" :title="`${i.name}: ${have(i.item)}/${i.quantity * times}`">
              <img
                v-if="itemIcon(i.icon)"
                :src="itemIcon(i.icon)!"
                alt=""
                :class="['size-6 rounded', lackingOf(i, owned, times) ? 'opacity-40' : '']"
                draggable="false"
                loading="lazy"
              />
              <span
                :class="['absolute -bottom-1 -right-1 rounded bg-black/80 px-0.5 text-[9px] font-semibold tabular-nums', lackingOf(i, owned, times) ? 'text-red' : 'text-green']"
              >{{ i.quantity * times }}</span>
            </span>
          </div>
          <span v-if="lacks(r) === 0" class="shrink-0 rounded bg-green/20 px-1.5 text-[10px] font-semibold text-green">{{ t('craftable') }}</span>
          <span v-if="priced.has(r.id)" :class="['w-24 shrink-0 text-right text-[12px] font-semibold tabular-nums', waiting(r) ? 'animate-pulse text-darker' : tone(best(r).profit)]" :title="t('Profit, buying what you lack (its best way)')">
            {{ kina(best(r).profit) }}
          </span>
          <button
            type="button"
            class="shrink-0 rounded-md border border-light px-2.5 py-1 text-xs text-dark hover:bg-accent hover:text-white"
            :title="t('Ask for the prices of its product and ingredients (questlog.gg, one item at a time)')"
            @click.stop="priceOne(r)"
          >
            {{ priced.has(r.id) ? t('Price again') : t('Price') }}
          </button>
          <svg viewBox="0 0 16 16" :class="['size-3.5 shrink-0 text-darker transition', open.has(r.id) && 'rotate-180']" fill="none" stroke="currentColor" stroke-width="1.6"><path d="m4 6 4 4 4-4" /></svg>
        </div>

        <!-- Opened: each ingredient, what you have and lack, its price; the products; the totals. -->
        <div v-if="open.has(r.id)" class="space-y-2 border-t border-card px-3 py-2 text-[11px]">
          <div class="grid grid-cols-[minmax(0,2.4fr)_repeat(6,minmax(0,1fr))] items-center gap-x-3 gap-y-1 tabular-nums">
            <span class="text-darker">{{ t('Ingredient') }}</span>
            <span class="text-darker">{{ t('Needed') }}</span>
            <span class="text-darker">{{ t('Have') }}</span>
            <span class="text-darker">{{ t('Each (server)') }}</span>
            <span class="text-darker">{{ t('Each (world)') }}</span>
            <span class="text-darker">{{ t('Lacking, cost') }}</span>
            <span class="text-darker">{{ t('All, cost') }}</span>
            <template v-for="i in r.inputs" :key="`cost-${i.item}`">
              <span class="flex min-w-0 items-center gap-1.5">
                <img v-if="itemIcon(i.icon)" :src="itemIcon(i.icon)!" alt="" class="size-5 shrink-0 rounded" draggable="false" loading="lazy" />
                <span :class="['truncate', gradeClass(i.grade)]" :title="i.name">{{ i.name }}</span>
                <button
                  v-for="m in recipesMaking(i.item).slice(0, 1)"
                  :key="m.id"
                  type="button"
                  class="shrink-0 rounded border border-light px-1 text-[10px] text-accent hover:bg-accent hover:text-white"
                  :title="t('You can craft it: its recipe. Crafted, each costs this, buying all it takes')"
                  @click.stop="goTo(m)"
                >
                  {{ t('craft') }}<template v-if="priced.has(r.id) && craftedEach(m) !== null"> {{ kina(craftedEach(m)) }}</template>
                </button>
              </span>
              <span>{{ i.quantity * times }}</span>
              <span :class="lackingOf(i, owned, times) ? 'text-red' : 'text-green'" :title="haveWhere(i.item)">{{ have(i.item) }}</span>
              <span :class="isComing(i.item) && 'animate-pulse text-darker'">{{ cell(i.item, 'server') }}</span>
              <span :class="isComing(i.item) ? 'animate-pulse text-darker' : 'text-darker'">{{ cell(i.item, 'world') }}</span>
              <span :class="isComing(i.item) && 'animate-pulse text-darker'">{{ !lackingOf(i, owned, times) ? kina(0) : cell(i.item, 'server', lackingOf(i, owned, times)) }}</span>
              <span :class="isComing(i.item) && 'animate-pulse text-darker'">{{ cell(i.item, 'server', i.quantity * times) }}</span>
            </template>
            <template v-if="r.kina">
              <span class="text-darker">{{ t('The craft itself') }}</span>
              <span />
              <span />
              <span />
              <span />
              <span>{{ priced.has(r.id) ? kina(r.kina * times) : '' }}</span>
              <span>{{ priced.has(r.id) ? kina(r.kina * times) : '' }}</span>
            </template>
          </div>

          <!-- Its ways (sure, or can fail and proc) and your mastery, which the success goes by. -->
          <div v-if="r.ways.some((w) => w.successRates)" class="flex flex-wrap items-center gap-x-3 gap-y-1">
            <label class="flex items-center gap-1.5 text-darker">
              {{ t('Your {craft} mastery', { craft: t(label(r.craft)) }) }}
              <input
                type="number"
                min="1"
                max="200"
                :value="masteryOf(r.craft) ?? ''"
                :placeholder="String(r.mastery.level)"
                class="w-14 rounded-md border border-light bg-dark px-1.5 py-0.5 text-default"
                @click.stop
                @change="setMastery(r.craft, ($event.target as HTMLInputElement).value)"
              />
            </label>
            <span v-for="w in r.ways" :key="w.id" class="text-darker">
              {{ w.successRates ? t('Can fail and proc: {s}% success, then {p}% proc (a failure takes the ingredients).', { s: Math.round(costs(w).server.success * 100), p: Math.round(w.procChance * 100) }) : t('Sure way: never fails, never procs.') }}
            </span>
          </div>
          <!-- What it makes: the plain product, and on a proc. -->
          <div class="flex flex-wrap gap-x-4 gap-y-1">
            <span
              v-for="p in r.ways.flatMap((w) => [{ it: w.product, chance: 1 - w.procChance, sure: r.ways.length > 1 && !w.successRates }, ...(w.proc ? [{ it: w.proc, chance: w.procChance, sure: false }] : [])])"
              :key="p.it.item"
              class="flex items-center gap-1.5"
            >
              <span v-if="p.sure" class="text-darker">{{ t('Sure way:') }}</span>
              <img v-if="itemIcon(p.it.icon)" :src="itemIcon(p.it.icon)!" alt="" class="size-5 rounded" draggable="false" loading="lazy" />
              <span :class="gradeClass(p.it.grade)">{{ p.it.name }}<template v-if="p.it.quantity > 1"> ×{{ p.it.quantity }}</template></span>
              <span v-if="p.it.level" class="text-darker">{{ t('ilvl {n}', { n: p.it.level }) }}</span>
              <span class="text-darker">{{ Math.round(p.chance * 100) }}%</span>
              <span :class="['tabular-nums', isComing(p.it.item) ? 'animate-pulse text-darker' : 'text-yellow']">{{ cell(p.it.item, 'server') }}</span>
              <span v-if="cell(p.it.item, 'world')" :class="['tabular-nums text-darker', isComing(p.it.item) && 'animate-pulse']">/ {{ cell(p.it.item, 'world') }} {{ t('world') }}</span>
            </span>
          </div>

          <!-- The totals, on both markets. -->
          <div v-if="priced.has(r.id)" :class="['grid grid-cols-[auto_repeat(5,minmax(0,1fr))] gap-x-3 gap-y-0.5 border-t border-card pt-1.5 tabular-nums', waiting(r) && 'animate-pulse opacity-60']">
            <span />
            <span class="text-darker">{{ t('Buying what you lack') }}</span>
            <span class="text-darker">{{ t('Buying it all') }}</span>
            <span class="text-darker">{{ t('Sells for') }}</span>
            <span class="text-darker">{{ t('Profit') }}</span>
            <span class="text-darker">{{ t('Margin') }}</span>
            <template v-for="row in r.ways.flatMap((w) => (['server', 'world'] as const).map((m) => ({ w, m, c: costs(w)[m] })))" :key="`${row.w.id}-${row.m}`">
              <span class="text-darker">
                {{ row.m === 'server' ? t('Your server') : t('World market') }}<template v-if="r.ways.length > 1"> · {{ wayName(row.w) }}</template>
              </span>
              <span>{{ kina(row.c.missing) }}</span>
              <span>{{ kina(row.c.all) }}</span>
              <span class="text-yellow">{{ kina(row.c.sale) }}</span>
              <span :class="['font-semibold', tone(row.c.profit)]">{{ kina(row.c.profit) }}</span>
              <span :class="tone(row.c.margin)">{{ pct(row.c.margin) }}</span>
            </template>
          </div>
          <div v-if="priced.has(r.id)" class="text-darker">
            <template v-if="waiting(r)">{{ t('Prices coming…') }}</template>
            <template v-else>
              {{ t('Prices from {when} (median of 7 days, else the lowest listed).', { when: pricedAt(r) ? ago(pricedAt(r)!, now) : '?' }) }}
              <template v-if="r.ways.some((w) => costs(w).server.unpriced.length)">
                {{ t('Not on your server\'s market: {items}', { items: [...new Set(r.ways.flatMap((w) => costs(w).server.unpriced))].map((i) => r.ways.flatMap((w) => [w.product, w.proc, ...w.inputs]).find((x) => x?.item === i)?.name ?? i).join(', ') }) }}
              </template>
            </template>
          </div>
        </div>
      </div>
      <button v-if="shown.length > limit" type="button" class="w-full rounded-md border border-light py-1.5 text-xs text-dark hover:bg-dark" @click="limit += LIMIT">
        {{ t('{n} more', { n: shown.length - limit }) }}
      </button>
    </div>
  </div>
</template>
