<script setup lang="ts">
// Enemies nearby: players of the other faction your game has loaded around you (the engine's list,
// tracker/mod.rs), with their legion and server, and a sound when one comes into view. Clicks go
// through to the game; while the dashboard is up it shows a sample, and can be dragged into place.
// Nothing around you measures 0, and main keeps the window hidden.
import CharName from '@/components/CharName.vue'
import { useOverlay } from '@/lib/overlay.ts'
import { computed, nextTick, onMounted, watch } from 'vue'
import CollapseButton from '@/components/CollapseButton.vue'
import { t } from '@/lib/i18n.ts'
import { panelStyle } from '@/lib/overlayLook.ts'
import { useEnemyAlarm } from '@/lib/enemyAlarm.ts'
import { windowDrag } from '@/lib/windowDrag.ts'
import { useApp } from '@/stores/app.ts'
import { oddsColor, oddsWords } from '@shared/enemyOdds.ts'
import { type Enemy } from '@shared/tracker.ts'

const store = useApp()
// Measured, shown and placed as every overlay (lib/overlay.ts).
const { report } = useOverlay('enemies', () => list.value.length > 0)
const cfg = computed(() => store.settings.enemies)

const ROWS = 8
const SAMPLE = computed<Enemy[]>(() => [
  { entity: -1, name: t('Enemy player'), server: 2104, legion: t('Their legion'), pvp: true, combatPower: 123_186, gearScore: 2222, className: 'Assassin' },
  { entity: -2, name: t('Another one'), server: 2104, legion: null },
])
/** Nobody around while the dashboard is up: a sample to place it by. */
const preview = computed(() => !store.enemies.length && store.panelVisible)
const threat = (e: Enemy): boolean => store.isThreat(e)
/** Those who can attack you first. */
/** How each enemy compares with you (shared/enemyOdds.ts): their row's colour, from easy (green) to out of reach (red). */
const odds = (e: Enemy): number | null => store.oddsOf(e)
const list = computed(() => (store.enemies.length ? [...store.enemies].sort((a, b) => Number(threat(b)) - Number(threat(a))) : preview.value ? SAMPLE.value : []))

// An enemy coming into view sounds the alarm (lib/enemyAlarm.ts).
useEnemyAlarm()

const drag = windowDrag({ overlay: 'enemies' })
/** Minimized: the header only (how many). Clickable while the dashboard is up, as dragging is. */
const toggleCollapsed = (): void => void store.set('enemies', { ...cfg.value, collapsed: !cfg.value.collapsed })

watch([() => list.value.length, () => cfg.value.collapsed], () => void nextTick(report))

onMounted(() => {
  report()
})
</script>

<template>
  <div class="inline-block">
    <div ref="root" class="inline-block">
      <section
        v-if="list.length"
        :class="['text-glow m-1.5 w-[300px] rounded-lg border px-2.5 py-2', store.panelVisible && 'cursor-move']"
        :style="panelStyle(cfg.opacity, '239 68 68')"
        @pointerdown="store.panelVisible && drag.onPointerDown($event)"
      >
        <div :class="['flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-red', !cfg.collapsed && 'mb-1']">
          <span class="size-1.5 animate-pulse rounded-full bg-red" />
          {{ list.length === 1 ? t('Enemy nearby') : t('Enemies nearby · {n}', { n: list.length }) }}
          <span v-if="preview" class="ml-auto font-normal normal-case tracking-normal text-darker">{{ t('drag to move') }}</span>
          <CollapseButton v-if="store.panelVisible" :class="!preview && 'ml-auto'" :collapsed="cfg.collapsed" @toggle="toggleCollapsed" />
        </div>
        <div v-if="!cfg.collapsed" class="space-y-0.5">
          <div v-for="e in list.slice(0, ROWS)" :key="e.entity" class="flex items-baseline gap-1.5 text-[13px]">
            <span
              class="h-3 w-1 shrink-0 self-center rounded-full"
              :style="{ background: odds(e) !== null ? oddsColor(odds(e)!) : 'transparent' }"
              :title="odds(e) !== null ? t(oddsWords(odds(e)!)) : undefined"
            />
            <CharName class="shrink-0 self-center" :name="e.name" :class-name="e.className" :size="16" name-class="max-w-[150px] font-medium text-default" :name-color="odds(e) !== null ? oddsColor(odds(e)!) : undefined" />
            <span v-if="e.pvp && !e.openPvp" class="shrink-0 self-center rounded bg-red/20 px-1 text-[10px] font-semibold leading-4 text-red" :title="t('Their PvP is on: they can attack you')">PvP</span>
            <span v-if="cfg.gearScore && e.gearScore" class="shrink-0 text-[11px] font-semibold tabular-nums text-blue" :title="t('Gear score (item level)')">{{ t('ilvl {n}', { n: e.gearScore }) }}</span>
            <span
              v-if="cfg.combatPower && e.combatPower"
              class="shrink-0 text-[11px] font-semibold tabular-nums"
              :style="{ color: odds(e) !== null ? oddsColor(odds(e)!) : '#facc15' }"
              :title="`${t('Combat power')}${e.level ? `, Lv${e.level}` : ''}${odds(e) !== null ? ` · ${t(oddsWords(odds(e)!))}` : ''}`"
            >
              [{{ e.combatPower.toLocaleString('en-US') }}]
            </span>
            <span v-if="e.legion" class="ml-auto min-w-0 truncate text-[11px] text-darker">&lt;{{ e.legion }}&gt;</span>
          </div>
        </div>
        <div v-if="!cfg.collapsed && list.length > ROWS" class="mt-0.5 text-[11px] text-darker">… {{ t('{n} more', { n: list.length - ROWS }) }}</div>
      </section>
    </div>
  </div>
</template>
