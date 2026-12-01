<script setup lang="ts">
// The Minimap: a small map over the game that follows you (pages/MiniMapPage.vue).
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import Button from '@/components/Button.vue'
import OverlayWindowSettings from '@/components/OverlayWindowSettings.vue'
import SettingRow from '@/components/SettingRow.vue'
import Toggle from '@/components/Toggle.vue'
import Section from '@/components/ui/Section.vue'
import { t } from '@/lib/i18n.ts'
import { bridge } from '@/lib/bridge.ts'
import { useApp } from '@/stores/app.ts'
import type { GameMapState } from '@shared/gameMap.ts'
import { SETTINGS_DEFAULTS } from '@shared/settings.ts'

const store = useApp()
const mini = computed(() => store.settings.minimap)
const set = (patch: Partial<typeof mini.value>): void => void store.set('minimap', { ...mini.value, ...patch })
const setRings = (on: boolean): void => void store.set('gatherables', { ...store.settings.gatherables, respawnRings: on })

// Following the game's minimap (main/gameMap.ts `minimapVision`): where you are as you move.
const api = bridge()
const follow = computed(() => store.settings.minimapVision)
const setFollow = (enabled: boolean): void => {
  if (enabled && !follow.value.region) return void api.invoke('gamemap:pick', 'minimapVision')
  void store.set('minimapVision', { ...follow.value, enabled })
}
const pickFollow = (): void => void api.invoke('gamemap:pick', 'minimapVision')
/** How the following goes, asked for while this is open. */
const followState = ref<GameMapState | null>(null)
const followLabel = computed(() => {
  const s = followState.value
  if (!follow.value.enabled || !follow.value.region) return null
  if (!s || s.status === 'off') return t('Waiting for the game')
  if (s.capture === 'failed') return t('No screen capture: see the map log')
  if (s.status === 'nomap') return t('No map of this zone')
  if (s.status === 'searching') return t("Looking for the game's minimap…")
  return t('Following you ({score}% alike)', { score: s.score ?? s.inliers })
})
let timer: ReturnType<typeof setInterval> | null = null
onMounted(() => {
  const ask = (): void => void api.invoke('gamemap:get', 'minimapVision').then((s) => (followState.value = s)).catch(() => undefined)
  ask()
  timer = setInterval(ask, 1_000)
})
onBeforeUnmount(() => timer && clearInterval(timer))
</script>

<template>
  <Section bare>
    <SettingRow label="Show the minimap" hint="A small map over the game that follows you, with your tracked pets' spawns and the Hidden Cubes. Scroll or use + and − to zoom.">
      <Toggle :model-value="mini.enabled" @update:model-value="set({ enabled: $event })" />
    </SettingRow>
    <SettingRow label="Size" hint="Drag the map's bottom-right corner to resize it; a double-click there resets it.">
      <div class="flex items-center gap-3">
        <span class="text-sm tabular-nums text-dark">{{ mini.size }} × {{ mini.height ?? mini.size }}</span>
        <Button size="sm" :disabled="mini.size === SETTINGS_DEFAULTS.minimap.size && mini.height === null" @click="set({ size: SETTINGS_DEFAULTS.minimap.size, height: null })">{{ t('Reset') }}</Button>
      </div>
    </SettingRow>
    <SettingRow label="Gatherables" hint="Ores, gemstones, logs and plants around you, as their icons: the ones pinned on the Gatherables page, or all of them while none is.">
      <Toggle :model-value="mini.gatherables" @update:model-value="set({ gatherables: $event })" />
    </SettingRow>
    <SettingRow
      label="Follow the game's minimap"
      hint="Where you are as you walk, ride or fly, read off the game's minimap (the screen, like a recording does: nothing of the game is touched). Keep the game's minimap shown; pick it once, the box centred on your arrow."
    >
      <div class="flex items-center gap-2">
        <span v-if="followLabel" class="text-xs text-darker">{{ followLabel }}</span>
        <Button size="sm" @click="pickFollow">{{ follow.region ? t('Pick again') : t('Pick it') }}</Button>
        <Toggle :model-value="follow.enabled && !!follow.region" @update:model-value="setFollow" />
      </div>
    </SettingRow>
    <SettingRow label="Direction arrow" hint="An arrow on you, pointing the way you are going, as on the game's minimap: from your last steps (smooth with the game's minimap followed).">
      <Toggle :model-value="mini.heading" @update:model-value="set({ heading: $event })" />
    </SettingRow>
    <SettingRow label="View circle" hint="A circle around you: how far the game shows the gathering spots (38 m at least, wider as it shows them farther). Inside it the gatherables shown bright are the game's; dimmed ones are not there now.">
      <Toggle :model-value="mini.viewCircle" @update:model-value="set({ viewCircle: $event })" />
    </SettingRow>
    <SettingRow label="Respawn rings" hint="Around the gathering spots you depleted, on every map: a ring filling up to when they should be back, with the minutes left; a green one pulsing once back.">
      <Toggle :model-value="store.settings.gatherables.respawnRings" @update:model-value="setRings" />
    </SettingRow>
    <OverlayWindowSettings overlay="minimap" setting="minimap" />
  </Section>
</template>
