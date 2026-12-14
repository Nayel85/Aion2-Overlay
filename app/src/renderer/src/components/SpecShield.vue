<script setup lang="ts">
// A skill speciality's mark, as the game's Specialty window draws them: a shield in its option's
// colour (1 green, 2 blue, 3 gold, 4 red, 5 purple: kept far apart to tell at a glance), lit from
// above, its rim darker, an emblem inside; dimmed while locked.
import { computed, useId } from 'vue'

const props = defineProps<{ option: number; size?: number; dim?: boolean }>()
const TONES: [string, string, string][] = [
  ['#6ee7b7', '#059669', '#064e3b'],
  ['#93c5fd', '#2563eb', '#1e3a8a'],
  ['#fde68a', '#d4a106', '#713f12'],
  ['#fca5a5', '#dc2626', '#7f1d1d'],
  ['#d8b4fe', '#9333ea', '#4c1d95'],
]
const tone = computed(() => TONES[(props.option - 1) % TONES.length] ?? TONES[0]!)
const id = useId()
const px = computed(() => `${props.size ?? 16}px`)
</script>

<template>
  <svg viewBox="0 0 24 24" :style="{ width: px, height: px }" :class="['shrink-0', dim ? 'opacity-30 grayscale' : '']">
    <defs>
      <linearGradient :id="`g${id}`" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" :stop-color="tone[0]" />
        <stop offset="1" :stop-color="tone[1]" />
      </linearGradient>
    </defs>
    <path d="M12 1.5 20.5 4.6v6.2c0 5.3-3.6 9.1-8.5 11.7-4.9-2.6-8.5-6.4-8.5-11.7V4.6z" :fill="`url(#g${id})`" :stroke="tone[2]" stroke-width="1.4" stroke-linejoin="round" />
    <path d="M12 4.4 17.8 6.5v4.3c0 3.7-2.4 6.4-5.8 8.3-3.4-1.9-5.8-4.6-5.8-8.3V6.5z" fill="none" stroke="#fff" stroke-opacity=".45" stroke-width="1" stroke-linejoin="round" />
    <path d="M12 8.2 13.3 10.9 16.2 11.3 14.1 13.3 14.6 16.2 12 14.8 9.4 16.2 9.9 13.3 7.8 11.3 10.7 10.9z" fill="#fff" fill-opacity=".85" />
  </svg>
</template>
