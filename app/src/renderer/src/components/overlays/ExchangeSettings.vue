<script setup lang="ts">
// The Kina chests window: their prices on the market's exchange over time (pages/ExchangePage.vue),
// opened as the market opens in game (its `61 E2`), from questlog.gg's prices.
import { computed } from 'vue'
import OverlayWindowSettings from '@/components/OverlayWindowSettings.vue'
import SettingRow from '@/components/SettingRow.vue'
import Toggle from '@/components/Toggle.vue'
import Section from '@/components/ui/Section.vue'
import { useApp } from '@/stores/app.ts'

const store = useApp()
const cfg = computed(() => store.settings.exchange)
const set = (patch: Partial<typeof cfg.value>): void => void store.set('exchange', { ...cfg.value, ...patch })
</script>

<template>
  <Section bare>
    <SettingRow label="Show as you open the market" hint="As you open the market in game, the Kina chests' prices on the exchange show over the game, with their chart over time; it closes as you close the market, move or fight, or with its X.">
      <Toggle :model-value="cfg.overlay" @update:model-value="set({ overlay: $event })" />
    </SettingRow>
    <OverlayWindowSettings overlay="exchange" setting="exchange" :opacity-min="null" />
  </Section>
</template>
