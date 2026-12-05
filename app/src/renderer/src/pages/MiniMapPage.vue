<script setup lang="ts">
// The map overlay: your zone around you, following you, with the spawns of your tracked pets (the
// ones pinned in the collection, and those whose soul monsters are around you), and the Hidden
// Cubes in view as golden cubes. Moved by its header; the wheel or the +/- buttons zoom (remembered); dragging the map
// looks around, and it follows you again a few seconds later (or at once, with the circle between them).
// Always shown while it is on: it keeps the last zone it knew (the zone a tracker started mid-session
// guesses from the monsters around you, gone when you fly up), and says so while it knows none.
// The minimize button shrinks it to its header (the zone and the cubes in view). Its bottom-right
// corner resizes it (a double-click there makes it the default square again); hovering the map shows
// a slider for its opacity.
import { BOSS_NPCS } from '@/lib/petSources.ts'
import { useOverlay } from '@/lib/overlay.ts'
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import CloseButton from '@/components/CloseButton.vue'
import CollapseButton from '@/components/CollapseButton.vue'
import ResizeGrip from '@/components/ResizeGrip.vue'
import PetIcon from '@/components/PetIcon.vue'
import WorldMap, { type MapLayer } from '@/components/WorldMap.vue'
import { clampTo, cornerResize } from '@/lib/cornerResize.ts'
import { plural, t } from '@/lib/i18n.ts'
import { gatherLayers, useGatherables, useSpotMarks } from '@/lib/gatherables.ts'
import { useHeading } from '@/lib/heading.ts'
import { displayName } from '@/lib/petDb.ts'
import { nearbyPets, PET_COLORS, useSpawns , useCurrentWorld } from '@/lib/spawns.ts'
import { windowDrag } from '@/lib/windowDrag.ts'
import { useApp } from '@/stores/app.ts'
import { MINIMAP_HEIGHT, MINIMAP_WIDTH, SETTINGS_DEFAULTS, type Settings } from '@shared/settings.ts'
import { blankPet, isLargeCube } from '@shared/tracker.ts'
import { oddsColor } from '@shared/enemyOdds.ts'

/** The map overlay follows you rather than fitting anything. */
const NO_FOCUS: [number, number][] = []

const store = useApp()
// Measured, shown and placed as every overlay (lib/overlay.ts).
const { report, placing } = useOverlay('minimap')
const map = ref<InstanceType<typeof WorldMap> | null>(null)
const cfg = computed(() => store.settings.minimap)
const spawns = useSpawns()

/** The zone you are in, else the last one known: a guess from the monsters around you comes and goes. */
/** Being placed with no zone known: Verteron, as a sample to place it by, as every overlay has. */
const sampleWorld = computed(() => {
  const worlds = spawns.value?.worlds ?? {}
  const id = Object.keys(worlds).find((k) => worlds[k]!.name === 'Verteron') ?? Object.keys(worlds)[0]
  return id === undefined ? null : Number(id)
})
const { worldId, world } = useCurrentWorld(() => store.nearby, () => (placing.value ? sampleWorld.value : null))

/**
 * Tracked pets with spawns in this zone: pinned ones (all of them), then those whose soul monsters
 * are around you; each its colour, the colours going round again past the palette.
 */
const tracked = computed(() => {
  const data = spawns.value
  if (!data) return []
  const here = (id: number): boolean => (data.pets[id] ?? []).some((d) => d.worlds.some((w) => w.world === worldId.value))
  const ids = [...store.settings.hud.pinned, ...nearbyPets(store.nearby, data).map((n) => n.pet)]
  return [...new Set(ids)]
    .filter((id) => !store.hiddenPet(id) && here(id))
    .map((id, i) => ({ id, color: PET_COLORS[i % PET_COLORS.length]! }))
})

const layers = computed<MapLayer[]>(() =>
  tracked.value.flatMap(({ id, color }) =>
    (spawns.value?.pets[id] ?? []).flatMap((d) => {
      const w = d.worlds.find((x) => x.world === worldId.value)
      return w ? [{ key: `${id}-${d.npc}`, points: w.points, color, active: false, pet: id, boss: BOSS_NPCS.has(d.npc) }] : []
    }),
  ),
)
/** The legend: the tracked pets (all with spawns in this zone). */
const legend = tracked
const cubes = computed(() => store.cubes)
const largeCubes = computed(() => store.cubes.filter(isLargeCube).length)
/** Gatherables around you (Map page → Gatherables): the pinned ones, or all. */
const gather = useGatherables()
const icons = computed(() => (cfg.value.gatherables ? gatherLayers(gather.value, worldId.value, store.settings.gatherables.pinned, store.inView.objects) : []))
const heading = useHeading(() => store.nearby.position)
const spots = useSpotMarks(() => worldId.value, () => cfg.value.gatherables && store.settings.gatherables.respawnRings)
/** Enemy players in view whose place is known: red pins, grey with their PvP off outside the Abyss (PvP page, Enemies nearby). */
const enemyPins = computed(() =>
  store.settings.enemies.mapPins
    ? store.enemies.flatMap((e) => {
        if (!e.position) return []
        const r = store.oddsOf(e)
        return [{ name: e.name, position: e.position, threat: store.isThreat(e), color: r === null ? undefined : oddsColor(r) }]
      })
    : [],
)
/** Where you last died, when it was in this zone. */
const death = computed(() => {
  const d = store.pvpStats.death
  return d && d.place.world === worldId.value ? d.place.position : null
})
const pet = (id: number) => store.pets.find((p) => p.id === id) ?? blankPet(id)

const drag = windowDrag({ overlay: 'minimap' })
const setZoom = (zoom: number): void =>
  void store.set('minimap', { ...cfg.value, zoom: Math.min(40, Math.max(1, zoom)) })
const set = (patch: Partial<Settings['minimap']>): void => void store.set('minimap', { ...cfg.value, ...patch })
const toggleCollapsed = (): void => set({ collapsed: !cfg.value.collapsed })

/** The size while its corner is being dragged; the saved one otherwise. */
const live = ref<{ size: number; height: number | null } | null>(null)
const width = computed(() => live.value?.size ?? cfg.value.size)
const mapHeight = computed(() => (live.value ? live.value.height : cfg.value.height) ?? width.value)
/** Drag the corner: the width, and the map's height once it moves up or down (not while minimized). */
const onGrip = cornerResize({
  start: () => ({ width: width.value, height: mapHeight.value }),
  move: (size, vertical) => {
    const tall = !cfg.value.collapsed && (vertical || cfg.value.height !== null)
    live.value = { size: clampTo(size.width, MINIMAP_WIDTH), height: tall ? clampTo(size.height, MINIMAP_HEIGHT) : null }
  },
  end: () => {
    if (live.value) set(cfg.value.collapsed ? { size: live.value.size } : live.value)
    live.value = null
  },
})
const resetSize = (): void => set({ size: SETTINGS_DEFAULTS.minimap.size, height: null })

/** The opacity slider, while it is dragged: applied live, saved on release. */
const liveOpacity = ref<number | null>(null)
const opacity = computed(() => liveOpacity.value ?? cfg.value.opacity)
function saveOpacity(): void {
  if (liveOpacity.value !== null) set({ opacity: liveOpacity.value })
  liveOpacity.value = null
}
/** The + and - buttons: a step of 1.5 times either way. */
const ZOOM_STEP = 1.5

/** Tell main how big the window is. */
watch([world, width, mapHeight, () => cfg.value.collapsed, () => legend.value.length], () => void nextTick(report))

onMounted(() => {
  report()
})
</script>

<template>
  <div class="inline-block">
    <div ref="root" class="inline-block">
      <div
        class="group relative m-1.5 overflow-hidden rounded-lg border border-card bg-darker shadow-card"
        :style="{ width: `${width}px`, opacity }"
      >
        <header class="flex cursor-move items-center gap-1.5 px-2 py-1 text-[11px]" :title="t('Drag to move')" @pointerdown="drag.onPointerDown">
          <span class="truncate font-semibold text-dark">{{ world?.name ?? t('Map') }}</span>
          <span class="flex-1" />
          <span v-if="largeCubes" class="shrink-0 rounded-full bg-purple-500/20 px-1.5 font-semibold text-purple-300">
            {{ largeCubes === 1 ? t('Large Hidden Cube') : t('{n} Large Hidden Cubes', { n: largeCubes }) }}
          </span>
          <span v-if="store.cubes.length > largeCubes" class="shrink-0 rounded-full bg-yellow/15 px-1.5 font-semibold text-yellow">
            {{ plural(store.cubes.length - largeCubes, '{n} cube', '{n} cubes') }}
          </span>
          <span v-if="!store.nearby.position && !cfg.collapsed" class="shrink-0 text-darkest">{{ t('where you are: unknown') }}</span>
          <CollapseButton :collapsed="cfg.collapsed" class="-my-0.5" @toggle="toggleCollapsed" />
          <CloseButton class="-my-0.5 -mr-1" @close="set({ enabled: false })" />
        </header>
        <p v-if="!world && !cfg.collapsed" class="px-2 pb-2 text-[11px] text-darker">
          {{ t("Your zone isn't known yet: change zone (or teleport) and the map shows it.") }}
        </p>
        <template v-else-if="!cfg.collapsed && world">
        <div class="relative" :style="{ height: `${mapHeight}px` }">
          <div class="absolute right-1.5 top-1.5 z-10 flex flex-col overflow-hidden rounded-md border border-black/40 bg-black/60 text-white shadow">
            <button
              type="button"
              class="flex size-6 items-center justify-center hover:bg-white/15 disabled:opacity-40"
              :title="t('Zoom in')"
              :disabled="cfg.zoom >= 40"
              @pointerdown.stop
              @dblclick.stop
              @click="setZoom(cfg.zoom * ZOOM_STEP)"
            >
              <svg viewBox="0 0 16 16" class="size-3.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">
                <path d="M8 3.5v9M3.5 8h9" />
              </svg>
            </button>
            <button
              type="button"
              class="flex size-6 items-center justify-center border-t border-white/15 hover:bg-white/15 disabled:opacity-40"
              :title="t('Centre on me')"
              :disabled="!store.nearby.position"
              @pointerdown.stop
              @dblclick.stop
              @click="map?.recentre()"
            >
              <svg viewBox="0 0 16 16" class="size-3.5" fill="none" stroke="currentColor" stroke-width="1.6">
                <circle cx="8" cy="8" r="4.5" />
                <circle cx="8" cy="8" r="1.5" fill="currentColor" stroke="none" />
              </svg>
            </button>
            <button
              type="button"
              class="flex size-6 items-center justify-center border-t border-white/15 hover:bg-white/15 disabled:opacity-40"
              :title="t('Zoom out')"
              :disabled="cfg.zoom <= 1"
              @pointerdown.stop
              @dblclick.stop
              @click="setZoom(cfg.zoom / ZOOM_STEP)"
            >
              <svg viewBox="0 0 16 16" class="size-3.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">
                <path d="M3.5 8h9" />
              </svg>
            </button>
          </div>
          <WorldMap
            ref="map"
            :world="world"
            :layers="layers"
            :focus="NO_FOCUS"
            :you="store.nearby.position"
            :heading="cfg.heading ? heading : null"
            :camera="store.camera"
            :rings="store.inView.rings"
            :cube-names="false"
            :cubes="cubes"
            :icons="icons"
            :spots="spots"
            :view-range="cfg.viewCircle ? store.inView.viewRange : null"
            :enemies="enemyPins"
            :death="death"
            :follow="cfg.zoom"
            :hint="false"
            class="!rounded-none"
            @zoom="setZoom"
          />
          <!-- Its opacity, while the pointer is over the map. -->
          <label
            :class="[
              'absolute bottom-1.5 left-1.5 z-10 flex items-center gap-1.5 rounded-md border border-black/40 bg-black/60 px-1.5 py-1 text-white shadow transition-opacity',
              liveOpacity !== null ? 'opacity-100' : 'opacity-0 group-hover:opacity-100',
            ]"
            :title="t('Opacity')"
            @pointerdown.stop
            @dblclick.stop
            @wheel.stop
          >
            <svg viewBox="0 0 16 16" class="size-3.5 shrink-0" fill="none" stroke="currentColor" stroke-width="1.5">
              <circle cx="8" cy="8" r="5.5" />
              <path d="M8 2.5v11a5.5 5.5 0 0 0 0-11z" fill="currentColor" stroke="none" />
            </svg>
            <input
              type="range"
              min="0.3"
              max="1"
              step="0.05"
              :value="opacity"
              class="h-1 w-20 cursor-pointer accent-[var(--accent)]"
              @input="liveOpacity = Number(($event.target as HTMLInputElement).value)"
              @change="saveOpacity"
            />
            <span class="w-7 text-right text-[10px] tabular-nums">{{ Math.round(opacity * 100) }}%</span>
          </label>
        </div>
        <div v-if="legend.length" class="flex flex-wrap gap-x-2 gap-y-1 px-2 py-1.5">
          <span v-for="lg in legend" :key="lg.id" class="flex min-w-0 items-center gap-1 text-[11px] text-dark" :title="displayName(pet(lg.id))">
            <span class="size-2 shrink-0 rounded-full" :style="{ background: lg.color }" />
            <PetIcon :id="lg.id" :size="14" />
            <span class="max-w-[88px] truncate">{{ displayName(pet(lg.id)) }}</span>
          </span>
        </div>
        </template>
        <ResizeGrip :active="!!live" @grab="onGrip" @reset="resetSize" />
      </div>
    </div>
  </div>
</template>
