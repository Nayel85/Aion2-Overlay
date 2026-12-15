<script setup lang="ts">
// A skill's in-game tooltip on hover, the game's way: its name and kind, its cooldown, its text at
// the level (the numbers that grow with it lit), and for a stigma its steps' bonuses, the ones its
// level opens lit.
import { computed, ref } from 'vue'
import { skillName } from '@shared/build.ts'
import { skillTip } from '@shared/skillTips.ts'
import SkillIcon from '@/components/SkillIcon.vue'
import { t } from '@/lib/i18n.ts'

const props = defineProps<{ skill: number; level: number; kind?: 'active' | 'passive' | 'stigma' }>()
const tip = computed(() => skillTip(props.skill, props.level))
const KIND: Record<string, string> = { active: 'Active skill', passive: 'Passive skill', stigma: 'Stigma skill' }

const at = ref<{ x: number; y: number } | null>(null)
const W = 340
function show(e: MouseEvent): void {
  // Its box: the content's (this wrapper has none of its own).
  const el = (e.currentTarget as HTMLElement).firstElementChild ?? (e.target as HTMLElement)
  const r = el.getBoundingClientRect()
  const x = r.right + 8 + W > window.innerWidth ? Math.max(8, r.left - 8 - W) : r.right + 8
  at.value = { x, y: r.top }
}
const panel = ref<HTMLElement | null>(null)
// Kept inside the window: moved up once its height is known.
const top = computed(() => {
  if (!at.value) return 0
  const h = panel.value?.offsetHeight ?? 0
  return Math.max(8, Math.min(at.value.y, window.innerHeight - h - 8))
})
</script>

<template>
  <div class="contents" @mouseenter="show" @mouseleave="at = null">
    <slot />
  </div>
  <Teleport to="body">
    <div
      v-if="at && tip"
      ref="panel"
      class="pointer-events-none fixed z-50 rounded-md border border-[#6b5a3a] bg-gradient-to-b from-[#1c1a17] to-[#0e0d0c] p-3 text-xs leading-relaxed text-[#d8d2c4] shadow-[0_8px_24px_rgba(0,0,0,0.7)]"
      :style="{ left: `${at.x}px`, top: `${top}px`, width: `${W}px` }"
    >
      <!-- Head: icon, name, kind and level. -->
      <div class="flex items-center gap-2.5 border-b border-[#6b5a3a]/60 pb-2">
        <div class="rounded border border-[#8a7448] p-px"><SkillIcon :code="skill" :size="38" /></div>
        <div class="min-w-0 flex-1">
          <div class="truncate text-sm font-semibold text-[#f1d48a]">{{ skillName(skill) }}</div>
          <div class="text-[11px] text-[#a39a86]">
            <template v-if="kind">{{ t(KIND[kind]!) }} · </template>{{ t('Lv. {n}', { n: Math.min(Math.max(level, 1), tip.max) }) }}
          </div>
        </div>
        <div v-if="tip.cooldown" class="text-right text-[11px] text-[#a39a86]">
          <div>{{ t('Cooldown') }}</div>
          <div class="tabular-nums text-[#d8d2c4]">{{ tip.cooldown }}</div>
        </div>
      </div>
      <!-- Its text at the level. -->
      <div class="space-y-1.5 pt-2">
        <p v-for="(para, i) in tip.paragraphs" :key="i">
          <template v-for="(part, k) in para" :key="k">
            <span v-if="part.kind === 'value'" class="font-semibold text-[#7fd36b]">{{ part.text }}</span>
            <span v-else-if="part.kind === 'skill'" class="text-[#f1d48a]">[{{ part.text }}]</span>
            <template v-else>{{ part.text }}</template>
          </template>
        </p>
      </div>
      <!-- A stigma's steps: what each opens. -->
      <div v-if="kind === 'stigma' && tip.specs.length" class="mt-2.5 border-t border-[#6b5a3a]/60 pt-2">
        <div class="mb-1 text-[11px] font-semibold text-[#c9b27a]">{{ t('Steps') }}</div>
        <div v-for="s in tip.specs" :key="s.id" class="flex items-baseline gap-2" :class="s.level !== null && level >= s.level ? 'text-[#d8d2c4]' : 'text-[#6f6858]'">
          <span class="w-10 shrink-0 tabular-nums" :class="s.level !== null && level >= s.level ? 'text-[#7fd36b]' : ''">{{ s.level !== null ? t('Lv. {n}', { n: s.level }) : '◆' }}</span>
          <span>{{ s.text }}</span>
        </div>
      </div>
    </div>
  </Teleport>
</template>
