<script setup lang="ts">
// The Kina chests on the market's exchange, over the game as the market opens (main/index.ts), in a
// window of its own as the duty board's: moved by its header, closed by its X until the next time.
// Each chest's price now (its cheapest, its week's median, its change) and a chart of them over 7 or
// 30 days or all, on your server's exchange or your region's world one: as a price for a million Kina
// by default, so the three compare at a glance (the cheapest Kina lit). questlog.gg's prices.
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { bridge } from '@/lib/bridge.ts'
import { dateTime, shortDate, weekday } from '@/lib/format.ts'
import { gradeClass } from '@/lib/grades.ts'
import { t } from '@/lib/i18n.ts'
import { useStored } from '@/lib/now.ts'
import { useOverlay } from '@/lib/overlay.ts'
import { compact } from '@shared/format.ts'
import { CHEST_RANGES, KINA_CHESTS, NO_CHESTS, perMillion, type ChestMarketId, type ChestRange, type ChestsState } from '@shared/kinaChests.ts'

// Being placed: the chests as last fetched are its sample, none asked for.
const { report, drag, placing } = useOverlay('exchange')

const state = ref<ChestsState>(NO_CHESTS)
let off: (() => void) | null = null
const range = useStored<ChestRange>('exchange-range', '30d', (raw) => (CHEST_RANGES.includes(raw as ChestRange) ? (raw as ChestRange) : '30d'))
const market = useStored<ChestMarketId>('exchange-market', 'server', (raw) => (raw === 'world' ? 'world' : 'server'))
const perM = useStored('exchange-per-million', true, (raw) => raw !== false)
onMounted(async () => {
  off = bridge().on('chests:changed', (s) => (state.value = s))
  state.value = await bridge().invoke('chests:get')
  if (!placing.value) void bridge().invoke('chests:want', range.value)
  report()
})
onBeforeUnmount(() => off?.())
watch(range, (r) => !placing.value && void bridge().invoke('chests:want', r))

const name = (kina: number): string => (kina >= 1_000_000 ? `${kina / 1_000_000}M` : `${kina / 1_000}K`)
const chests = computed(() =>
  KINA_CHESTS.map((c) => {
    const s = state.value.chests.find((x) => x.item === c.item)
    const now = s?.now[market.value] ?? null
    return { ...c, label: name(c.kina), now, points: s?.history[range.value]?.[market.value] ?? [] }
  }),
)
/** The chest giving Kina the cheapest now (its lowest price for a million). */
const cheapest = computed(() => {
  const priced = chests.value.filter((c) => c.now?.minPrice)
  return priced.length ? priced.reduce((a, b) => (perMillion(b.now!.minPrice, b.kina)! < perMillion(a.now!.minPrice, a.kina)! ? b : a)).item : null
})

// ---- the chart: each chest's lowest price at each moment, for a million Kina or as it is ----------
const W = 480
const H = 150
const PAD = { left: 40, right: 8, top: 8, bottom: 18 }
const value = (price: number, kina: number): number => (perM.value ? perMillion(price, kina)! : price)
const lines = computed(() => chests.value.map((c) => ({ ...c, values: c.points.map((p) => [p[0], value(p[1], c.kina)] as const) })))
const bounds = computed(() => {
  const all = lines.value.flatMap((l) => l.values)
  if (!all.length) return null
  const xs = all.map((v) => v[0])
  const ys = all.map((v) => v[1])
  const [y0, y1] = [Math.min(...ys), Math.max(...ys)]
  const pad = (y1 - y0) * 0.08 || y1 * 0.05 || 1
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.max(0, y0 - pad), y1: y1 + pad }
})
const sx = (x: number): number => {
  const b = bounds.value!
  return PAD.left + ((x - b.x0) / (b.x1 - b.x0 || 1)) * (W - PAD.left - PAD.right)
}
const sy = (y: number): number => {
  const b = bounds.value!
  return PAD.top + (1 - (y - b.y0) / (b.y1 - b.y0 || 1)) * (H - PAD.top - PAD.bottom)
}
const path = (values: readonly (readonly [number, number])[]): string => values.map(([x, y], i) => `${i ? 'L' : 'M'}${sx(x).toFixed(1)},${sy(y).toFixed(1)}`).join('')
const ticks = computed(() => {
  const b = bounds.value
  if (!b) return { x: [], y: [] }
  const y = [0, 0.5, 1].map((k) => b.y0 + (b.y1 - b.y0) * k)
  const x = [0, 0.5, 1].map((k) => b.x0 + (b.x1 - b.x0) * k)
  return { x, y }
})
const date = (ms: number): string =>
  range.value === '7d' ? weekday(ms) : shortDate(ms)

/** Under the pointer: the moment nearest, each chest's value then. */
const hover = ref<number | null>(null)
function onMove(e: PointerEvent): void {
  const b = bounds.value
  const svg = e.currentTarget as SVGSVGElement
  if (!b) return
  const r = svg.getBoundingClientRect()
  const x = ((e.clientX - r.left) / r.width) * W
  hover.value = b.x0 + ((x - PAD.left) / (W - PAD.left - PAD.right)) * (b.x1 - b.x0)
}
const at = computed(() => {
  const h = hover.value
  if (h === null || !bounds.value) return null
  const near = lines.value.map((l) => {
    const v = l.values.reduce<(typeof l.values)[number] | null>((a, p) => (!a || Math.abs(p[0] - h) < Math.abs(a[0] - h) ? p : a), null)
    return { label: l.label, grade: l.grade, v }
  })
  const x = near.find((n) => n.v)?.v?.[0]
  return x === undefined ? null : { x, near }
})

const price = (n: number | null | undefined): string => (n === null || n === undefined ? '–' : compact(Math.round(n)))
const change = (n: number | null | undefined): string => (n === null || n === undefined ? '–' : `${n >= 0 ? '+' : ''}${Math.round(n * 100)}%`)
const tone = (n: number | null | undefined): string => (!n ? 'text-darker' : n > 0 ? 'text-red' : 'text-green')
const chip = (on: boolean): string[] => ['rounded px-1.5 py-0.5', on ? 'bg-accent/25 text-default' : 'text-darker hover:text-default']
const close = (): void => void bridge().invoke('exchange:close')

watch([chests, perM, market, range], () => void nextTick(report), { deep: true })
</script>

<template>
  <div class="inline-block">
    <div ref="root" class="inline-block">
      <div class="m-1.5 w-[500px] rounded-lg border border-accent/40 bg-darker/95 shadow-card">
        <header class="flex cursor-move items-center gap-2 border-b border-card px-3 py-2" :title="t('Drag to move')" @pointerdown="drag.onPointerDown">
          <span class="size-1.5 rounded-full bg-accent" />
          <span class="text-[11px] font-semibold uppercase tracking-wide text-accent">{{ t('Kina chests') }}</span>
          <div class="ml-auto flex items-center gap-0.5 text-[11px]" @pointerdown.stop>
            <button v-for="m in (['server', 'world'] as const)" :key="m" type="button" :class="chip(market === m)" @click="market = m">
              {{ m === 'server' ? t('Your server') : t('World market') }}
            </button>
          </div>
          <button
            type="button"
            class="flex size-6 items-center justify-center rounded text-darker hover:bg-dark hover:text-default"
            :title="t('Close (it opens again with the market)')"
            @pointerdown.stop
            @click="close"
          >
            <svg viewBox="0 0 16 16" class="size-3.5" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4 4l8 8M12 4l-8 8" stroke-linecap="round" /></svg>
          </button>
        </header>

        <!-- Each chest now: its cheapest, for a million Kina, its week's median, its change. -->
        <div class="grid grid-cols-[minmax(0,1.3fr)_repeat(5,minmax(0,1fr))] gap-x-2 gap-y-1 px-3 pt-2 text-[11px] tabular-nums">
          <span class="text-darker">{{ t('Chest') }}</span>
          <span class="text-darker">{{ t('Cheapest') }}</span>
          <span class="text-darker">{{ t('For 1M Kina') }}</span>
          <span class="text-darker">{{ t('Median 7 d') }}</span>
          <span class="text-darker">24 h</span>
          <span class="text-darker">7 d</span>
          <template v-for="c in chests" :key="c.item">
            <span class="flex items-center gap-1.5" :title="t('{n} listed', { n: c.now?.listings ?? 0 })">
              <span :class="['font-semibold', gradeClass(c.grade)]">{{ c.label }}</span>
              <span v-if="cheapest === c.item" class="rounded bg-green/20 px-1 text-[9px] font-semibold text-green">{{ t('best') }}</span>
            </span>
            <span class="font-semibold">{{ price(c.now?.minPrice) }}</span>
            <span :class="cheapest === c.item ? 'font-semibold text-green' : ''">{{ price(perMillion(c.now?.minPrice ?? null, c.kina)) }}</span>
            <span>{{ price(c.now?.median7d) }}</span>
            <span :class="tone(c.now?.change24h)">{{ change(c.now?.change24h) }}</span>
            <span :class="tone(c.now?.change7d)">{{ change(c.now?.change7d) }}</span>
          </template>
        </div>

        <!-- Over time: the range, as a price for 1M Kina or the chest's own. -->
        <div class="flex items-center gap-1 px-3 pt-2.5 text-[11px]">
          <button v-for="r in CHEST_RANGES" :key="r" type="button" :class="chip(range === r)" @click="range = r">{{ r === 'all' ? t('All') : r === '7d' ? t('7 days') : t('30 days') }}</button>
          <button type="button" :class="['ml-auto', ...chip(perM)]" :title="t('Each chest\'s price for a million Kina: the three compare')" @click="perM = !perM">{{ t('For 1M Kina') }}</button>
        </div>
        <div class="relative px-2 pb-2">
          <svg v-if="bounds" :viewBox="`0 0 ${W} ${H}`" class="w-full" @pointermove="onMove" @pointerleave="hover = null">
            <g class="text-darkest" stroke="currentColor" stroke-width="0.5">
              <line v-for="y in ticks.y" :key="`gy${y}`" :x1="PAD.left" :x2="W - PAD.right" :y1="sy(y)" :y2="sy(y)" />
            </g>
            <g class="fill-current text-darker" font-size="9">
              <text v-for="y in ticks.y" :key="`ty${y}`" :x="PAD.left - 4" :y="sy(y) + 3" text-anchor="end">{{ price(y) }}</text>
              <text v-for="(x, i) in ticks.x" :key="`tx${x}`" :x="sx(x)" :y="H - 4" :text-anchor="i === 0 ? 'start' : i === 2 ? 'end' : 'middle'">{{ date(x) }}</text>
            </g>
            <path v-for="l in lines" :key="l.item" :d="path(l.values)" :class="gradeClass(l.grade)" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linejoin="round" />
            <line v-if="at" :x1="sx(at.x)" :x2="sx(at.x)" :y1="PAD.top" :y2="H - PAD.bottom" class="text-dark" stroke="currentColor" stroke-width="0.6" stroke-dasharray="2 2" />
          </svg>
          <div v-else class="py-8 text-center text-xs text-darker">{{ t('Prices coming…') }}</div>
          <!-- The moment under the pointer. -->
          <div v-if="at" class="pointer-events-none absolute right-3 top-1 rounded border border-card bg-darker/95 px-2 py-1 text-[10px] tabular-nums">
            <div class="text-darker">{{ dateTime(at.x) }}</div>
            <div v-for="n in at.near" :key="n.label" class="flex justify-between gap-3">
              <span :class="gradeClass(n.grade)">{{ n.label }}</span><span>{{ n.v ? price(n.v[1]) : '–' }}</span>
            </div>
          </div>
        </div>
        <div class="border-t border-card px-3 py-1 text-[10px] text-darker">{{ t('Exchange prices from questlog.gg.') }}</div>
      </div>
    </div>
  </div>
</template>
