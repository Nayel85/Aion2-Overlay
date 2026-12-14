<script setup lang="ts">
// A character's boss fights read for crit and Accuracy (shared/combatProfile.ts): its crit rate
// against the game's 50% cap, the share of its damage crit can raise, how often it is parried or
// blocked, and what that makes of the crit and Accuracy lines, manastones and Daevanion nodes.
import { computed } from 'vue'
import { t } from '@/lib/i18n.ts'
import { accuracyFactor, CRIT_CAP, critFactor, PROFILE_DAYS, type CombatProfile } from '@shared/combatProfile.ts'

const props = defineProps<{ profile: CombatProfile | null; loading: boolean }>()
const pct = (v: number, digits = 1): string => `${(v * 100).toFixed(digits)}%`
const crit = computed(() => (props.profile ? critFactor(props.profile) : 1))
const accuracy = computed(() => (props.profile ? accuracyFactor(props.profile) : 1))
const verdict = (f: number): { text: string; cls: string } =>
  f >= 0.9 ? { text: t('worth it'), cls: 'text-green' } : f >= 0.5 ? { text: t('worth less'), cls: 'text-yellow' } : { text: t('not worth it'), cls: 'text-red' }
</script>

<template>
  <div class="w-72 rounded-xl border border-card bg-card/40 p-3 text-xs">
    <div class="mb-2 font-medium text-darker">{{ t('On bosses, last {n} days', { n: PROFILE_DAYS }) }}</div>
    <p v-if="loading && !profile" class="text-darker">{{ t('Reading the fights…') }}</p>
    <p v-else-if="!profile || (profile.critRate === null && profile.parried === null)" class="text-darker">
      {{ t('Too few boss fights recorded for this character ({n}): fight a few bosses with the overlay open.', { n: profile?.fights ?? 0 }) }}
    </p>
    <template v-else>
      <div class="flex items-baseline justify-between py-0.5">
        <span class="text-default">{{ t('Crit rate') }}</span>
        <span class="text-default">{{ profile.critRate === null ? '?' : pct(profile.critRate) }} <span class="text-darker">/ {{ pct(CRIT_CAP, 0) }}</span></span>
      </div>
      <div v-if="profile.critRate !== null" class="mb-1 h-1.5 overflow-hidden rounded-full bg-dark">
        <div class="h-full rounded-full" :class="profile.critRate >= CRIT_CAP - 0.03 ? 'bg-red' : 'bg-green'" :style="{ width: `${Math.min(100, (profile.critRate / CRIT_CAP) * 100)}%` }" />
      </div>
      <div class="flex items-baseline justify-between py-0.5">
        <span class="text-default">{{ t('Damage crit can raise') }}</span>
        <span class="text-default">{{ profile.critShare === null ? '?' : pct(profile.critShare, 0) }}</span>
      </div>
      <div class="flex items-baseline justify-between py-0.5">
        <span class="text-default">{{ t('Parried or blocked') }}</span>
        <span class="text-default">{{ profile.parried === null ? '?' : pct(profile.parried) }}</span>
      </div>
      <div class="mt-2 border-t border-card pt-2">
        <div class="flex items-baseline justify-between py-0.5">
          <span class="text-default">{{ t('More Critical Hit') }}</span>
          <span :class="verdict(crit).cls">{{ verdict(crit).text }} ({{ pct(crit, 0) }})</span>
        </div>
        <div class="flex items-baseline justify-between py-0.5">
          <span class="text-default">{{ t('More Accuracy') }}</span>
          <span :class="verdict(accuracy).cls">{{ verdict(accuracy).text }} ({{ pct(accuracy, 0) }})</span>
        </div>
      </div>
      <p class="mt-2 text-[10px] text-darker">
        {{ t('{n} boss fights, {h} hits of skills crit is not forced on, staggered bosses left out (5 s of crits after each break). The game caps crit at 50%, less the target\'s resist. Used for gear lines, manastones and Daevanion in PvE.', { n: profile.fights, h: profile.hits.toLocaleString() }) }}
      </p>
    </template>
  </div>
</template>
