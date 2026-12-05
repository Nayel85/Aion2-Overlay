<script setup lang="ts">
// A zone map with spawn points: the zone image and an SVG layer of dots in one 1000x1000 "map
// space", moved and scaled as one. Wheel zooms around the pointer, dragging pans, and the view
// fits whatever `focus` is (the selected monster's spawns) whenever it changes. With `follow` (a
// zoom), it keeps you in the middle instead, at that zoom, until you drag it; a double-click or 10 s
// later it follows again. Hidden Cubes draw as golden cubes, gatherables as their icons.
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { spotLabel, spotProgress, type IconLayer, type SpotMark } from '@/lib/gatherables.ts'
import { useNow } from '@/lib/now.ts'
import { useSmoothPoint, useSmoothPoints } from '@/lib/smoothPoint.ts'
import { mapImage, project, type World } from '@/lib/spawns.ts'
import { petIcon, petInfo } from '@/lib/petDb.ts'
import { t } from '@/lib/i18n.ts'
import { isLargeCube, type Cube } from '@shared/tracker.ts'
import type { Cone } from '@shared/minimapCone.ts'
import SkullMark from '@/components/SkullMark.vue'

export interface MapLayer {
  key: string | number
  points: [number, number][]
  color: string
  active: boolean
  /** The pet whose soul monsters these are: its portrait over each group of them. */
  pet?: number
  /** Its monster is a boss (lib/petSources.ts): its spawns and portrait ringed in red. */
  boss?: boolean
}

const props = defineProps<{
  world: World
  layers: MapLayer[]
  focus: [number, number][]
  you?: [number, number] | null
  /** Which way you are going (degrees on the map, lib/heading.ts): an arrow on you, as in the game. */
  heading?: number | null
  /** Which way the camera looks (the game's minimap's cone, shared/minimapCone.ts): its two edges from you, as in the game. */
  camera?: Cone | null
  /** The game's minimap's rings around you (game units, shared/tracker.ts InView): drawn as it draws them, in place of the view circle. */
  rings?: number[]
  /** Hidden Cubes in view: golden cubes, a Large Hidden Cube bigger and violet. */
  cubes?: Cube[]
  /** A Large Hidden Cube's name under it (not on the minimap: its header says it). */
  cubeNames?: boolean
  /** Gatherables: each place as its icon, the name on hover. */
  icons?: IconLayer[]
  /** Gathering spots depleted (greyed, with when they are back) or just back (a green ring, pulsing). */
  spots?: SpotMark[]
  /** A circle around you this far (the game's units): how far the game shows things. */
  viewRange?: number | null
  /** Enemy players in view: red pins (grey when they cannot attack you), the name on hover. */
  /** Enemy players: `color` how they compare with you (shared/enemyOdds.ts), grey when they cannot attack you. */
  enemies?: { name: string; position: [number, number]; threat: boolean; color?: string }[]
  /** Where you last died, in this zone: a skull. */
  death?: [number, number] | null
  /** Keep you in the middle at this zoom (times the whole zone's): the map overlay. */
  follow?: number
  /** The help line at the bottom (off in the small map overlay). */
  hint?: boolean
}>()
const emit = defineEmits<{ zoom: [zoom: number] }>()

const SIZE = 1000
const box = ref<HTMLElement | null>(null)
const view = ref({ k: 1, x: 0, y: 0 })
const loaded = ref(false)
// Another zone: loading its image again.
watch(
  () => props.world.key,
  () => (loaded.value = false),
)

/** The rings around you, in the map's pixels. */
const ringsR = computed(() =>
  you.value && youXY.value && props.rings?.length
    ? props.rings.map((r) => {
        const [x, y] = project(props.world, [you.value![0] + r, you.value![1]]).map((v) => v * SIZE)
        return Math.hypot(x! - youXY.value![0]!, y! - youXY.value![1]!)
      })
    : [],
)

/** Your disc's radius and the cone's rays' reach, in screen pixels. */
const DISC = 15
const CONE_REACH = 90
/** This map's own ids for its gradients (more than one map on a page). */
const uid = `worldmap-${Math.random().toString(36).slice(2, 8)}`
/** A point `r` out at `deg` from east (the cone drawn pointing east, rotated to the camera). */
const at = (r: number, deg: number): string => `${(r * Math.cos((deg * Math.PI) / 180)).toFixed(2)} ${(r * Math.sin((deg * Math.PI) / 180)).toFixed(2)}`
/** The cone beyond the disc, between its edges. */
function coneFill(width: number): string {
  const h = width / 2
  return `M${at(DISC, -h)} L${at(CONE_REACH, -h)} A${CONE_REACH} ${CONE_REACH} 0 0 1 ${at(CONE_REACH, h)} L${at(DISC, h)} A${DISC} ${DISC} 0 0 0 ${at(DISC, -h)} Z`
}
/** The disc. */
const discFill = (): string => `M${at(DISC, 0)} A${DISC} ${DISC} 0 1 1 ${at(DISC, 180)} A${DISC} ${DISC} 0 1 1 ${at(DISC, 0)} Z`
/** The disc's ring but where the cone opens: from one edge round the back to the other. */
function ringOutside(width: number): string {
  const h = width / 2
  return `M${at(DISC, h)} A${DISC} ${DISC} 0 ${width < 180 ? 1 : 0} 1 ${at(DISC, -h)}`
}

/** You as drawn: gliding to each new place (lib/smoothPoint.ts), the map following with you. */
const you = useSmoothPoint(() => props.you)
const youXY = computed(() => (you.value ? project(props.world, you.value).map((v) => v * SIZE) : null))
/** The enemies as drawn: each gliding to where it was last seen (lib/smoothPoint.ts). */
const enemyAt = useSmoothPoints(() => (props.enemies ?? []).map((e) => ({ key: e.name, at: e.position })), 250)
const enemyXY = computed(() =>
  (props.enemies ?? []).map((e) => ({ name: e.name, threat: e.threat, color: e.color, xy: project(props.world, enemyAt.value.get(e.name) ?? e.position).map((v) => v * SIZE) as [number, number] })),
)
// A depleted spot's time left, by the minute.
const now = useNow(15_000, () => !!props.spots?.some((s) => s.from !== null))
const spotXY = computed(() =>
  (props.spots ?? []).map((s) => ({
    state: s.state,
    label: spotLabel(s, now.value),
    progress: spotProgress(s, now.value),
    // Past when it can be back: maybe back already.
    maybe: s.from !== null && s.from <= now.value,
    xy: project(props.world, s.position).map((v) => v * SIZE) as [number, number],
  })),
)
const iconXY = computed(() =>
  (props.icons ?? []).map((l) => ({
    ...l,
    xy: l.points.map((p) => project(props.world, p).map((v) => v * SIZE) as [number, number]),
  })),
)
/** The view circle's radius on the map, from the zone's scale where you are. */
const viewR = computed(() => {
  if (!you.value || !props.viewRange || !youXY.value) return null
  const [x, y] = project(props.world, [you.value[0] + props.viewRange, you.value[1]]).map((v) => v * SIZE)
  return Math.hypot(x! - youXY.value[0]!, y! - youXY.value[1]!)
})
/** A depleted spot's ring: its circumference, for the arc of its way back. */
const ringC = (r: number): number => 2 * Math.PI * r
/**
 * A gatherable's icon, in screen pixels: small over the whole zone (hundreds of them), full size
 * zoomed in. 6 px at the zone's own size, 18 px from about 8 times it.
 */
const iconPx = computed(() => {
  const { w, h } = boxSize()
  const ratio = view.value.k / (Math.min(w, h) / SIZE)
  return Math.min(18, Math.max(6, 4.5 + ratio * 1.7))
})
/**
 * The pets' portraits: one over each group of their soul monsters' spawns (the points within a few
 * dozen screen pixels of each other, so zooming in parts them), ringed in the pet's colour (grey for
 * the ones you still need). Its name on hover.
 */
const PET_PX = { active: 40, other: 34 }
/**
 * The portrait clicked: its pet alone on the map (the rest hidden, but where you are), its spawns lit
 * up and its name over the portrait; a click elsewhere on the map, or on it again, shows all again.
 */
const picked = ref<{ key: string; pet: number } | null>(null)
const pickPet = (m: { key: string; pet: number }): void => void (picked.value = picked.value?.key === m.key ? null : { key: m.key, pet: m.pet })
/** Drawn while a pet is picked: only it. */
const shownLayers = computed(() => (picked.value ? projected.value.filter((l) => l.pet === picked.value!.pet) : projected.value))
const petMarkers = computed(() => {
  const { w, h } = boxSize()
  const reach = 36 / (Math.min(w, h) / SIZE) / view.value.k
  const byPet = new Map<number, { color: string; active: boolean; xy: [number, number][]; boss: boolean[] }>()
  for (const l of shownLayers.value) {
    if (l.pet === undefined) continue
    const e = byPet.get(l.pet) ?? { color: l.color, active: l.active, xy: [], boss: [] }
    e.xy.push(...l.xy)
    e.boss.push(...l.xy.map(() => l.boss === true))
    byPet.set(l.pet, e)
  }
  const out: { key: string; pet: number; icon: string; name: string; color: string; active: boolean; boss: boolean; at: [number, number] }[] = []
  for (const [pet, e] of byPet) {
    const icon = petIcon(pet)
    if (!icon) continue
    // Bosses apart from the others: a boss's spot is its own marker.
    const groups: { boss: boolean; xy: [number, number][] }[] = []
    e.xy.forEach((p, k) => {
      const boss = e.boss[k]!
      const near = groups.find((g) => g.boss === boss && Math.hypot(g.xy[0]![0] - p[0], g.xy[0]![1] - p[1]) < reach)
      if (near) near.xy.push(p)
      else groups.push({ boss, xy: [p] })
    })
    groups.forEach(({ boss, xy: g }, i) => {
      const at: [number, number] = [g.reduce((n, p) => n + p[0], 0) / g.length, g.reduce((n, p) => n + p[1], 0) / g.length]
      const name = petInfo(pet)?.name ?? `#${pet}`
      out.push({ key: `${pet}-${i}`, pet, icon, name: boss ? `${name} (${t('boss')})` : name, color: e.color, active: e.active, boss, at })
    })
  }
  // The tracked ones over the others.
  return out.sort((a, b) => Number(a.active) - Number(b.active))
})
const deathXY = computed(() => (props.death ? (project(props.world, props.death).map((v) => v * SIZE) as [number, number]) : null))
const cubeXY = computed(() => (props.cubes ?? []).map((c) => ({ xy: project(props.world, c.position).map((v) => v * SIZE) as [number, number], large: isLargeCube(c) })))
/** A golden cube's three faces, centred on 0,0, at `r` map units across. */
function cubeFaces(r: number): { top: string; left: string; right: string } {
  const p = (x: number, y: number): string => `${x * r},${y * r}`
  return {
    top: [p(0, -1), p(0.9, -0.5), p(0, 0), p(-0.9, -0.5)].join(' '),
    left: [p(-0.9, -0.5), p(0, 0), p(0, 1), p(-0.9, 0.5)].join(' '),
    right: [p(0.9, -0.5), p(0, 0), p(0, 1), p(0.9, 0.5)].join(' '),
  }
}

/** When the map was last dragged by hand: following waits a while after. */
let draggedAt = 0
const FOLLOW_PAUSE_MS = 10_000
/** You in the middle, at the `follow` zoom. */
function centre(force = false): void {
  if (!zoom.value || !youXY.value) return
  if (!force && Date.now() - draggedAt < FOLLOW_PAUSE_MS) return
  const { w, h } = boxSize()
  const k = (Math.min(w, h) / SIZE) * zoom.value
  view.value = { k, x: w / 2 - youXY.value[0]! * k, y: h / 2 - youXY.value[1]! * k }
}
/** The follow zoom as shown: the wheel changes it at once, and it is saved (emitted) a moment later. */
const zoom = ref(props.follow)
watch(
  () => props.follow,
  (z) => {
    // A zoom still being saved is newer than this one.
    if (z && z !== zoom.value && !saveTimer) zoomTo(z)
  },
)
let saveTimer: ReturnType<typeof setTimeout> | null = null
/** Follow at zoom `z`: around you, or around the middle of the view while where you are is not known. */
function zoomTo(z: number): void {
  zoom.value = z
  if (youXY.value) return centre(true)
  const { w, h } = boxSize()
  const { k, x, y } = view.value
  const k2 = (Math.min(w, h) / SIZE) * z
  view.value = { k: k2, x: w / 2 - ((w / 2 - x) / k) * k2, y: h / 2 - ((h / 2 - y) / k) * k2 }
}
watch(youXY, () => centre())
const followTimer = setInterval(() => centre(), 2000)
const projected = computed(() =>
  props.layers.map((l) => ({ ...l, xy: l.points.map((p) => project(props.world, p).map((v) => v * SIZE) as [number, number]) })),
)

function boxSize(): { w: number; h: number } {
  const r = box.value?.getBoundingClientRect()
  return { w: r?.width || 400, h: r?.height || 300 }
}

/** Fit the focus points (or the whole zone) into the box, with a margin. */
function fit(): void {
  if (zoom.value && youXY.value) {
    draggedAt = 0
    return centre(true)
  }
  const { w, h } = boxSize()
  const pts = props.focus.map((p) => project(props.world, p).map((v) => v * SIZE))
  let [x0, y0, x1, y1] = [0, 0, SIZE, SIZE]
  if (pts.length) {
    x0 = Math.min(...pts.map((p) => p[0]!))
    x1 = Math.max(...pts.map((p) => p[0]!))
    y0 = Math.min(...pts.map((p) => p[1]!))
    y1 = Math.max(...pts.map((p) => p[1]!))
    // Never closer than a ninth of the zone, so a single spawn keeps some context around it.
    const minSpan = SIZE / 9
    const cx = (x0 + x1) / 2
    const cy = (y0 + y1) / 2
    const span = Math.max(x1 - x0, y1 - y0, minSpan) * 1.35
    ;[x0, x1, y0, y1] = [cx - span / 2, cx + span / 2, cy - span / 2, cy + span / 2]
  }
  const k = Math.min(w / (x1 - x0), h / (y1 - y0))
  view.value = { k, x: w / 2 - ((x0 + x1) / 2) * k, y: h / 2 - ((y0 + y1) / 2) * k }
}

function onWheel(e: WheelEvent): void {
  e.preventDefault()
  const r = box.value!.getBoundingClientRect()
  const px = e.clientX - r.left
  const py = e.clientY - r.top
  const { k, x, y } = view.value
  const { w, h } = boxSize()
  const minK = Math.min(w, h) / SIZE / 1.5
  const next = Math.min(40, Math.max(minK, k * Math.exp(-e.deltaY * 0.0015)))
  if (zoom.value) {
    // Following: the zoom changes around you (around the middle while where you are is not known),
    // straight away, and is remembered once the wheel stops.
    const base = Math.min(w, h) / SIZE
    zoomTo(Math.min(40, Math.max(1, next / base)))
    if (saveTimer) clearTimeout(saveTimer)
    saveTimer = setTimeout(() => {
      saveTimer = null
      emit('zoom', zoom.value!)
    }, 300)
    return
  }
  // Keep the map point under the pointer where it is.
  view.value = { k: next, x: px - ((px - x) / k) * next, y: py - ((py - y) / k) * next }
}

function onPointerDown(e: PointerEvent): void {
  if (e.button !== 0) return
  picked.value = null
  const el = e.currentTarget as HTMLElement
  el.setPointerCapture(e.pointerId)
  const start = { ...view.value, px: e.clientX, py: e.clientY }
  const move = (ev: PointerEvent): void => {
    draggedAt = Date.now()
    view.value = { k: start.k, x: start.x + ev.clientX - start.px, y: start.y + ev.clientY - start.py }
  }
  const up = (ev: PointerEvent): void => {
    el.releasePointerCapture(ev.pointerId)
    el.removeEventListener('pointermove', move)
    el.removeEventListener('pointerup', up)
  }
  el.addEventListener('pointermove', move)
  el.addEventListener('pointerup', up)
}

// Following, only a new zone fits the view again (its redraws as you move must not undo a zoom).
watch(() => props.world.key, fit)
watch(() => props.focus, () => !zoom.value && fit())
let observer: ResizeObserver | null = null
onMounted(() => {
  fit()
  // The panel grows when a map opens: fit again once the box has its new size.
  // Following without knowing where you are, only the first size fits it (a window drag can nudge it).
  let sized = false
  observer = new ResizeObserver(() => {
    if (!zoom.value || youXY.value || !sized) fit()
    sized = true
  })
  if (box.value) observer.observe(box.value)
})
onBeforeUnmount(() => {
  observer?.disconnect()
  clearInterval(followTimer)
  if (saveTimer) clearTimeout(saveTimer)
})

/** Back on you now, following again (after a drag that looked around). */
function recentre(): void {
  draggedAt = 0
  centre(true)
}

defineExpose({ fit, recentre })
</script>

<template>
  <div
    ref="box"
    class="relative h-full w-full cursor-grab touch-none overflow-hidden rounded-lg bg-[#c9bfa6] active:cursor-grabbing"
    @wheel="onWheel"
    @pointerdown="onPointerDown"
    @dblclick="fit"
  >
    <div
      class="absolute left-0 top-0 origin-top-left"
      :style="{ width: `${SIZE}px`, height: `${SIZE}px`, transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})` }"
    >
      <img
        :src="mapImage(world)"
        alt=""
        draggable="false"
        class="absolute inset-0 size-full select-none"
        @load="loaded = true"
      />
      <svg :viewBox="`0 0 ${SIZE} ${SIZE}`" class="absolute inset-0 size-full overflow-visible">
        <!-- Inactive layers first, so the selected monster's dots draw on top. -->
        <template v-for="layer in [...shownLayers].sort((a, b) => Number(a.active) - Number(b.active))" :key="layer.key">
          <circle
            v-for="(p, i) in layer.xy"
            :key="i"
            :cx="p[0]"
            :cy="p[1]"
            :r="(picked ? 7 : layer.boss ? 6.5 : layer.active ? 5.5 : 3.5) / view.k"
            :fill="picked && !layer.active ? '#facc15' : layer.color"
            :fill-opacity="picked || layer.active || layer.boss ? 0.95 : 0.55"
            :stroke="layer.boss ? '#ef4444' : picked ? '#ffffff' : '#09090b'"
            :stroke-width="(layer.boss ? 2.5 : picked ? 2 : layer.active ? 1.5 : 1) / view.k"
          />
        </template>
        <!-- The pets: their portraits over their soul monsters' spawns. -->
        <defs>
          <clipPath id="pet-portrait" clipPathUnits="objectBoundingBox"><circle cx="0.5" cy="0.5" r="0.5" /></clipPath>
        </defs>
        <g
          v-for="m in petMarkers"
          :key="`pet-${m.key}`"
          :transform="`translate(${m.at[0]} ${m.at[1]})`"
          class="cursor-pointer"
          @pointerdown.stop="pickPet(m)"
        >
          <title>{{ m.name }}</title>
          <!-- A boss: a red ring around its own. -->
          <circle v-if="m.boss" :r="(m.active ? PET_PX.active : PET_PX.other) / 2 / view.k + 3.5 / view.k" fill="none" stroke="#ef4444" :stroke-width="2.5 / view.k" />
          <circle :r="(m.active ? PET_PX.active : PET_PX.other) / 2 / view.k" fill="#09090b" :stroke="m.color" :stroke-width="2.5 / view.k" />
          <image
            :href="m.icon"
            :x="-(m.active ? PET_PX.active : PET_PX.other) / 2 / view.k"
            :y="-(m.active ? PET_PX.active : PET_PX.other) / 2 / view.k"
            :width="(m.active ? PET_PX.active : PET_PX.other) / view.k"
            :height="(m.active ? PET_PX.active : PET_PX.other) / view.k"
            clip-path="url(#pet-portrait)"
            :opacity="m.active ? 1 : 0.85"
          />
        </g>
        <!-- Gatherables: their icons on a dark disc, seen on any ground; under the cubes and pins. In view: full size,
             a thick white ring. The map's places not seen there now: smaller, faint, a thin dashed ring. -->
        <g v-for="layer in picked ? [] : iconXY" :key="`icon-${layer.key}`">
          <g v-for="(p, i) in layer.xy" :key="i">
            <circle
              :cx="p[0]"
              :cy="p[1]"
              :r="((layer.dim ? iconPx * 0.7 : iconPx) / 2 + 1) / view.k"
              fill="#111827"
              :fill-opacity="layer.dim ? 0.35 : 0.85"
              :stroke="layer.dim ? '#9ca3af' : '#ffffff'"
              :stroke-opacity="layer.dim ? 0.7 : 1"
              :stroke-width="(layer.dim ? 1 : 2.2) / view.k"
              :stroke-dasharray="layer.dim ? `${2 / view.k} ${1.5 / view.k}` : undefined"
            />
            <image
              :href="layer.icon"
              :x="p[0] - (layer.dim ? iconPx * 0.7 : iconPx) / 2 / view.k"
              :y="p[1] - (layer.dim ? iconPx * 0.7 : iconPx) / 2 / view.k"
              :width="(layer.dim ? iconPx * 0.7 : iconPx) / view.k"
              :height="(layer.dim ? iconPx * 0.7 : iconPx) / view.k"
              :opacity="layer.dim ? 0.45 : 1"
            ><title>{{ layer.name }}</title></image>
          </g>
        </g>
        <!-- Gathering spots: depleted ones (their icon dimmed) ringed with their way back and time left, those just back ringed green. -->
        <g v-for="(s, i) in picked ? [] : spotXY" :key="`spot-${i}`" :transform="`translate(${s.xy[0]} ${s.xy[1]})`">
          <template v-if="s.state === 'depleted'">
            <!-- A grey ring (dashed while its delay is not known), its arc filling as it comes back: amber, green once it may be. -->
            <circle
              :r="(iconPx / 2 + 2) / view.k"
              fill="none"
              stroke="#6b7280"
              :stroke-width="2.5 / view.k"
              :stroke-dasharray="s.progress === null ? `${3 / view.k} ${2 / view.k}` : undefined"
            />
            <circle
              v-if="s.progress !== null"
              :r="(iconPx / 2 + 2) / view.k"
              fill="none"
              :stroke="s.maybe ? '#4ade80' : '#f59e0b'"
              :stroke-width="2.5 / view.k"
              :stroke-dasharray="`${ringC((iconPx / 2 + 2) / view.k) * s.progress} ${ringC((iconPx / 2 + 2) / view.k)}`"
              transform="rotate(-90)"
            />
            <text
              v-if="s.label"
              :y="(iconPx / 2 + 9) / view.k"
              text-anchor="middle"
              :font-size="10 / view.k"
              font-weight="600"
              fill="#e5e7eb"
              stroke="#111827"
              :stroke-width="2.5 / view.k"
              paint-order="stroke"
            >{{ s.label }}</text>
          </template>
          <circle v-else class="spot-back" :r="(iconPx / 2 + 3) / view.k" fill="none" stroke="#4ade80" :stroke-width="2.5 / view.k" />
        </g>
        <!-- Hidden Cubes: golden cubes; a Large Hidden Cube bigger, violet, outlined in gold, its name under it. -->
        <g v-for="(c, i) in picked ? [] : cubeXY" :key="`cube-${i}`" :transform="`translate(${c.xy[0]} ${c.xy[1]})`">
          <template v-if="c.large">
            <polygon :points="cubeFaces(14 / view.k).top" fill="#e9d5ff" stroke="#fbbf24" :stroke-width="1.5 / view.k" />
            <polygon :points="cubeFaces(14 / view.k).left" fill="#a855f7" stroke="#fbbf24" :stroke-width="1.5 / view.k" />
            <polygon :points="cubeFaces(14 / view.k).right" fill="#6b21a8" stroke="#fbbf24" :stroke-width="1.5 / view.k" />
            <text
              v-if="cubeNames !== false"
              :y="26 / view.k"
              text-anchor="middle"
              :font-size="11 / view.k"
              font-weight="600"
              fill="#e9d5ff"
              stroke="#111827"
              :stroke-width="2.5 / view.k"
              paint-order="stroke"
            >{{ t('Large Hidden Cube') }}</text>
          </template>
          <template v-else>
            <polygon :points="cubeFaces(9 / view.k).top" fill="#fde68a" stroke="#78350f" :stroke-width="1 / view.k" />
            <polygon :points="cubeFaces(9 / view.k).left" fill="#f59e0b" stroke="#78350f" :stroke-width="1 / view.k" />
            <polygon :points="cubeFaces(9 / view.k).right" fill="#b45309" stroke="#78350f" :stroke-width="1 / view.k" />
          </template>
        </g>
        <!--
          Enemy players as the game's minimap draws them: a small red triangle pointing down, ringed dark
          (its 2026-12-05 minimap), on where they stand; grey when they cannot attack you.
        -->
        <g v-for="(e, i) in picked ? [] : enemyXY" :key="`enemy-${i}`" :transform="`translate(${e.xy[0]} ${e.xy[1]}) scale(${1 / view.k})`">
          <title>{{ e.name }}</title>
          <path d="M-5 -3.5 L5 -3.5 L0 5 Z" :fill="e.threat ? (e.color ?? '#ea5a3c') : '#9ca3af'" :stroke="e.threat ? '#2a0d08' : '#1f2937'" stroke-width="1.3" stroke-linejoin="round" />
        </g>
        <!-- Where you last died: a skull. -->
        <SkullMark v-if="deathXY && !picked" :at="deathXY" :size="22 / view.k"><title>{{ t('Where you last died') }}</title></SkullMark>
        <!-- The clicked one's name, over everything. -->
        <template v-for="m in petMarkers" :key="`pet-name-${m.key}`">
          <text
            v-if="picked?.key === m.key"
            :x="m.at[0]"
            :y="m.at[1] - (m.active ? PET_PX.active : PET_PX.other) / 2 / view.k - 5 / view.k"
            text-anchor="middle"
            :font-size="13 / view.k"
            font-weight="600"
            fill="#fff"
            stroke="#09090b"
            :stroke-width="3.5 / view.k"
            paint-order="stroke"
            class="pointer-events-none select-none"
          >{{ m.name }}</text>
        </template>
        <!-- You: a ring with a dot (and the way you are going), drawn last so nothing covers it. -->
        <!-- The view circle: how far the game shows the spots around you. -->
        <!-- The game's minimap's rings: thin teal circles, as it draws them. -->
        <circle v-for="(r, i) in youXY ? ringsR : []" :key="`ring-${i}`" :cx="youXY![0]" :cy="youXY![1]" :r="r" fill="none" stroke="#5eead4" stroke-opacity="0.75" :stroke-width="1.5 / view.k" />
        <circle v-if="youXY && viewR && !ringsR.length" :cx="youXY[0]" :cy="youXY[1]" :r="viewR" fill="#60a5fa" fill-opacity="0.06" stroke="#60a5fa" stroke-opacity="0.6" :stroke-width="1.5 / view.k" :stroke-dasharray="`${6 / view.k} ${4 / view.k}`" />
        <!--
          You, as the game's minimap draws you: the arrow, the way you are going (a dot while not known).
          Under it the camera's view when known: a light disc and the cone one shape, ringed white around
          the disc but where the cone opens, its two edges light rays out from the disc.
        -->
        <defs>
          <!-- The cone's glow: gold, strong by you and gone at its reach; the disc's, the same warmer. -->
          <radialGradient :id="`${uid}-cone`" gradientUnits="userSpaceOnUse" cx="0" cy="0" :r="CONE_REACH">
            <stop offset="0" stop-color="#f7cf72" stop-opacity="0.6" />
            <stop offset="0.45" stop-color="#f2c460" stop-opacity="0.3" />
            <stop offset="1" stop-color="#eebb55" stop-opacity="0" />
          </radialGradient>
          <radialGradient :id="`${uid}-disc`" gradientUnits="userSpaceOnUse" cx="0" cy="0" :r="DISC">
            <stop offset="0" stop-color="#fbe6b0" stop-opacity="0.85" />
            <stop offset="1" stop-color="#f3cf7a" stop-opacity="0.7" />
          </radialGradient>
        </defs>
        <g v-if="youXY" :transform="`translate(${youXY[0]} ${youXY[1]}) scale(${1 / view.k})`">
          <g v-if="camera" :transform="`rotate(${camera.angle})`">
            <path :d="coneFill(camera.width)" :fill="`url(#${uid}-cone)`" />
            <path :d="discFill()" :fill="`url(#${uid}-disc)`" />
            <path :d="ringOutside(camera.width)" fill="none" stroke="#ffffff" stroke-width="2" />
            <path
              v-for="side in [-1, 1]"
              :key="side"
              :transform="`rotate(${(side * camera.width) / 2})`"
              :d="`M${DISC} 0 L${CONE_REACH} 0`"
              stroke="#ffffff"
              stroke-opacity="0.95"
              stroke-width="2"
            />
          </g>
          <!-- The game's arrow, traced (its 2026-12-04 minimap): pointing north, turned to the way you go. -->
          <g v-if="heading !== null && heading !== undefined" :transform="`rotate(${heading + 90}) scale(0.8)`">
            <path d="M0 -12.5 Q2.2 -2 11 10.5 Q4.8 4 0 3.8 Q-4.8 4 -11 10.5 Q-2.2 -2 0 -12.5 Z" fill="#f6f8fb" stroke="#2a3140" stroke-width="1.2" stroke-linejoin="round" />
            <path d="M0 -12.5 Q2.2 -2 11 10.5 Q4.8 4 0 3.8 Z" fill="#cfdcee" />
            <path d="M0 -3.2 L2.3 0.6 L0 3 L-2.3 0.6 Z" fill="#3a4458" />
            <path d="M0 -3.2 L2.3 0.6 L0 3 Z" fill="#8fb6e6" />
          </g>
          <circle v-else r="3.5" fill="#eef2f8" stroke="#1d2330" stroke-width="1.4" />
        </g>
      </svg>
    </div>
    <div v-if="!loaded" class="absolute inset-0 flex items-center justify-center text-xs text-black/60">{{ t('Loading map…') }}</div>
    <div v-if="hint !== false" class="pointer-events-none absolute bottom-1.5 right-2 rounded bg-black/55 px-1.5 py-0.5 text-[10px] text-white/80">
      {{ t('scroll to zoom · drag to pan · double-click to fit') }}
    </div>
  </div>
</template>

<style scoped>
/* A spot just back: its ring pulsing, to catch the eye. */
.spot-back {
  animation: spot-back 1.2s ease-in-out infinite;
}
@keyframes spot-back {
  50% {
    opacity: 0.25;
  }
}
</style>
