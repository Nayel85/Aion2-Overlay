<script setup lang="ts">
// A worn piece as the game's window shows it (base stats, soul binding, lines, manastones,
// Theostone, amplification), each part read against what the best players of the class carry on
// that slot (shared/build.ts, classBuilds.ts): a line kept or to reroll, a stone or Theostone to
// change; then what to do, the most telling first; every stat the piece can draw, with the share of
// the best who carry it and its odds a Sync; and what the character holds that would do better.
import { gradeClass, gradeName } from '@/lib/grades.ts'
import { t } from '@/lib/i18n.ts'
import { bridge } from '@/lib/bridge.ts'
import SkillIcon from '@/components/SkillIcon.vue'
import ItemTile from './ItemTile.vue'
import { computed, ref, watch } from 'vue'
import { itemIcon, itemInfo, plainName } from '@shared/sessions.ts'
import { arcanaStatLine, baseLines, soulLine, soulRate, statLabel, statValue, stoneLine, stoneValue, theostoneOf, type ItemDetails } from '@shared/equipment.ts'
import { STAT_CODES } from '@shared/equipment.ts'
import { PLACES, type SlotItem } from '@shared/inventory.ts'
import { arcanaSet, arcanaSlot, cardVerdict, isArcana, stepsReached, pieceAdvice, skillName, stockVerdict, type CardVerdict, type GearNote } from '@shared/build.ts'
import { skillRoot } from '@shared/skillId.ts'
import { BUILDS_SOURCE, classBuild, guideOf, skillCap, skillGuide, slotItems, slotStones, WANTED_SHARE, WANTED_SKILL_SHARE } from '@shared/classBuilds.ts'
import { uselessStats, type CombatProfile } from '@shared/combatProfile.ts'

const props = defineProps<{
  className: string | null
  slot: number
  item: SlotItem | null
  held: { s: SlotItem; place: string }[]
  levels: Map<number, number>
  /** The XP their cards could feed an Arcana: Training Arcana, and spare cards (an estimate). */
  feed: { training: number; trainingXp: number; cards: number; cardsXp: number }
  /** Their boss fights' crit and Accuracy (shared/combatProfile.ts). */
  profile: CombatProfile | null
}>()
const useless = computed(() => uselessStats(props.profile))

const details = ref(new Map<number, ItemDetails | null>())
function ask(id: number): void {
  if (details.value.has(id)) return
  details.value = new Map(details.value).set(id, null)
  void bridge()
    .invoke('items:details', id)
    .then((d) => (details.value = new Map(details.value).set(id, d)))
}
const theo = computed(() => theostoneOf(props.item?.theostone ?? 0))
watch(
  () => [props.item, props.held, theo.value] as const,
  ([item, held, th]) => {
    if (item) ask(item.item)
    if (th) ask(th.item)
    for (const h of held) ask(h.s.item)
  },
  { immediate: true },
)

const d = computed(() => (props.item ? (details.value.get(props.item.item) ?? null) : null))
const info = computed(() => (props.item ? itemInfo(props.item.item) : undefined))
const known = computed(() => !!classBuild(props.className))
const arcana = computed(() => (props.item ? isArcana(props.item.item) : false))
const advice = computed(() => (props.item ? pieceAdvice(props.className, props.slot, props.item, d.value, useless.value) : null))
const pct = (v: number): string => `${(v * 100).toFixed(v > 0 && v < 0.1 ? 1 : 0)}%`
const syncs = (chance: number): number => Math.max(1, Math.round(1 / chance))
const name = (s: SlotItem): string => plainName(itemInfo(s.item)?.name ?? `#${s.item}`)

// ---- the window's parts ------------------------------------------------------------------------

const enchant = computed(() => props.item?.enchant ?? 0)
const maxEnchant = computed(() => d.value?.maxEnchant ?? 0)
/** The game's enchantment reads enchantment and amplification together (+16: +15 and 1 amplification). */
const shownEnchant = computed(() => (maxEnchant.value ? Math.min(enchant.value, maxEnchant.value) : enchant.value))
const amplify = computed(() => (maxEnchant.value && enchant.value > maxEnchant.value ? enchant.value - maxEnchant.value : 0))
const maxAmplify = computed(() => d.value?.maxAmplify ?? 0)
const theirs = computed(() => {
  const s = slotItems(props.className, props.slot)
  const top = s?.items[0]
  return s && top ? { name: plainName(itemInfo(top.item)?.name ?? `#${top.item}`), share: top.share, enchant: s.enchant, amplify: s.amplify } : null
})
const base = computed(() => (d.value ? baseLines(d.value, shownEnchant.value) : []))
const rate = computed(() => (props.item && d.value ? soulRate(props.item.soul ?? [], (props.item.skills ?? []).length, d.value.soulRange) : null))
/** Its lines, each with its verdict; the lines it could still have (Soul Fuse) after them. */
const lines = computed(() =>
  (advice.value?.lines ?? []).map((l) => ({
    ...l,
    label: l.skill !== null ? skillName(l.skill) : t(statLabel(l.stat!)),
    shown: l.skill !== null ? `+${l.value}` : soulLine(l.code, l.value, d.value?.soulRange).value.split('/')[0],
    // The speciality steps its levels reach for you (19 to 20: one), what makes them worth most.
    steps: l.skill !== null && props.item ? stepsReached(props.className, l.skill, l.value, props.levels, props.item) : [],
  })),
)
const lineCount = computed(() => (props.item?.soul ?? []).length + (props.item?.skills ?? []).length)
const fuseOpen = computed(() => advice.value?.actions.some((a) => a.k === 'fuse') ?? false)
/** Where each line to reroll should go: by its position among the lines. */
const rerollOf = computed(() => {
  const by = new Map<number, Extract<GearNote, { k: 'reroll' }>>()
  for (const a of advice.value?.actions ?? []) if (a.k === 'reroll') by.set(advice.value!.lines.indexOf(a.line), a)
  return by
})
const fuseTo = computed(() => {
  const f = advice.value?.actions.find((a) => a.k === 'fuse')
  return f?.k === 'fuse' ? f.to : null
})
/** A stat's value at its most on this piece ("+32", "7.30%"). */
const mostOf = (stat: string): string => {
  const most = d.value?.soulRange?.[stat]?.[1]
  return most !== undefined ? `+${statValue(stat, most)}` : ''
}
const chanceOf = (stat: string): number | null => advice.value?.targets.find((x) => x.stat === stat)?.chance ?? null
const stones = computed(() =>
  (props.item?.stones ?? [])
    .filter((s): s is [number, number, number] => Array.isArray(s))
    .map(([stone, code, rank]) => {
      const stat = STAT_CODES[code] ?? ''
      const share = useless.value.has(stat) ? 0 : (slotStones(props.className, props.slot).find((x) => x.stat === stat)?.share ?? 0)
      const v = stoneValue(stone, code, rank)
      return { ...stoneLine(stone, code, rank), share, wanted: share >= WANTED_SHARE, most: v?.text ?? null, full: v ? v.value >= v.most : false, ratio: v ? v.value / v.most : 1 }
    }),
)
const stoneSlots = computed(() => d.value?.stoneSlots ?? 0)
const bestStone = computed(() => slotStones(props.className, props.slot).filter((s) => !useless.value.has(s.stat))[0]?.stat ?? null)
const theostone = computed(() => (theo.value ? { ...theo.value, icon: itemIcon(theo.value.icon), description: details.value.get(theo.value.item)?.description ?? '' } : null))
const arcanaStats = computed(() => (props.item?.stats ?? []).map(([code, value]) => arcanaStatLine(code, value)))

/** A skill's level, yours against the one worth reaching (an Arcana's levels count towards it). */
const targets = computed(() => new Map(skillGuide(props.className).map((g) => [g.skill, g.target])))
const levelOf = (skill: number): string => {
  const root = skillRoot(skill)
  const mine = props.levels.get(root)
  const target = targets.value.get(root)
  return mine !== undefined && target ? t('Lv. {n} / {target}', { n: mine, target }) : mine !== undefined ? t('Lv. {n}', { n: mine }) : ''
}

// ---- what to do ------------------------------------------------------------------------------

function actionText(n: GearNote): string {
  switch (n.k) {
    case 'enchant': return t('Enchant: +{at} → +{max}', { at: n.at, max: n.max })
    case 'arcanaSet': return t('Not {best}: the best wear that set here ({share})', { best: n.best, share: pct(n.share) })
    case 'arcanaGrade': return t('Not Unique: a Unique goes to +5')
    case 'arcanaWeak': return t('Of no use here: {list}', { list: n.skills.map(skillName).join(', ') })
    case 'arcanaLevel': return t('Enhance +{at} → +{max}: {xp} XP', { at: n.at, max: n.max, xp: n.xp.toLocaleString('en-US') })
    case 'reroll': {
      const from = n.line.skill !== null ? skillName(n.line.skill) : t(statLabel(n.line.stat!))
      if (n.to) return t('Sync {from} → {to}', { from, to: t(statLabel(n.to)) })
      if (n.toSkill) return t('Sync {from} → {to}', { from, to: skillName(n.toSkill) })
      return t('Sync {from}', { from })
    }
    case 'bind': return t('Soul Binding at {rate}%: raise it to 100%', { rate: n.rate.toFixed(1) })
    case 'fuse': return n.to ? t('Soul Fuse: a line more, aim at {stat}', { stat: t(statLabel(n.to)) }) : t('Soul Fuse: a line more')
    case 'amplify': return t('Amplify: {at} → {max}', { at: n.at, max: n.max })
    case 'theostone': return n.best ? t('Engrave a Theostone ({name}: {share} of the best)', { name: n.best.name, share: pct(n.best.share) }) : t('Engrave a Theostone')
    case 'stonesEmpty': return t('Set {n} manastone(s)', { n: n.empty })
    case 'stone': return n.best ? t('Manastone {stat} → {best}', { stat: t(statLabel(n.stat)), best: t(statLabel(n.best)) }) : t('Manastone {stat}: seldom set here', { stat: t(statLabel(n.stat)) })
  }
}
function actionDetail(n: GearNote): string {
  if (n.k === 'reroll' && n.chance) return t('{chance} a Sync, about {n} Syncs', { chance: pct(n.chance), n: syncs(n.chance) })
  if (n.k === 'arcanaLevel') {
    const total = props.feed.trainingXp + props.feed.cardsXp
    return total >= n.xp ? t('Held: ~{xp} XP, enough', { xp: total.toLocaleString('en-US') }) : t('Held: ~{xp} XP, {short} short', { xp: total.toLocaleString('en-US'), short: (n.xp - total).toLocaleString('en-US') })
  }
  if (n.k === 'arcanaWeak') return n.wanted.length ? t('Better card: {list}', { list: n.wanted.map(skillName).join(', ') }) : ''
  if (n.k === 'fuse') return t('{stones} {stone}, {kina} Kina', { stones: n.stones, stone: n.stone, kina: n.kina.toLocaleString('en-US') })
  return ''
}


/** Why a held card beats the worn one, as a tag. */
const CARD_TAG: Record<CardVerdict, string> = { set: 'Set', grade: 'Grade', skills: 'Skills', levels: 'Alternative', stat: 'God stat' }
/** A row of a card against the worn one: yours, then this one's, up or down. */
interface CardRow {
  label: string
  /** A step row: its skill, and the step crossed (up) or lost. */
  skill?: number
  step?: number
  /** A skill already at the level its build raises it to, either card worn: its levels change nothing. */
  capped?: number
  from: string
  to: string
  up: boolean
  fromCls?: string
  toCls?: string
}
/** What they hold of the same kind that would do better: an Arcana, a card of its slot. */
const stock = computed(() => {
  const worn = props.item
  const wd = d.value
  if (worn && arcana.value) {
    // The best card held of its slot, two ways: for the steps its skills reach now, and for its grade
    // (and god stat) first; both when they differ, each with what it gains and loses against yours.
    const fits = props.held.filter(({ s }) => isArcana(s.item) && arcanaSlot(s.item) === arcanaSlot(worn.item))
    const best = (gradeFirst: boolean): (typeof fits)[number] | null =>
      fits
        .filter(({ s }) => cardVerdict(props.className, s, worn, props.levels, worn, gradeFirst))
        .reduce<(typeof fits)[number] | null>((b, c) => (!b || cardVerdict(props.className, c.s, b.s, props.levels, worn, gradeFirst) ? c : b), null)
    const picks = [best(false), best(true)].filter((x, i, all): x is (typeof fits)[number] => !!x && all.indexOf(x) === i)
    const steps = (card: SlotItem): Map<number, number[]> =>
      new Map((card.skills ?? []).map(([skill, add]) => [skillRoot(skill), stepsReached(props.className, skill, add, props.levels, worn)]))
    // A skill's level with a card on the slot: the sheet's, less the worn card's, plus this one's.
    const addOn = (card: SlotItem, skill: number): number => card.skills?.find(([x]) => skillRoot(x) === skill)?.[1] ?? 0
    const levelWith = (card: SlotItem, skill: number): number => (props.levels.get(skill) ?? 0) - addOn(worn, skill) + addOn(card, skill)
    const mine = steps(worn)
    const god = (s: SlotItem): number => (s.stats ?? []).reduce((n, [, v]) => n + v, 0)
    return picks.flatMap(({ s, place }) => {
      const verdict = cardVerdict(props.className, s, worn, props.levels) ?? cardVerdict(props.className, s, worn, props.levels, worn, true)
      if (!verdict) return []
      const a = pieceAdvice(props.className, props.slot, s, null, useless.value)
      const theirs = steps(s)
      const gains = [...theirs].flatMap(([skill, list]) => list.filter((n) => !(mine.get(skill) ?? []).includes(n)).map((n) => ({ skill, n })))
      const losses = [...mine].flatMap(([skill, list]) => list.filter((n) => !(theirs.get(skill) ?? []).includes(n)).map((n) => ({ skill, n })))
      const gw = itemInfo(worn.item)?.grade ?? 11
      const gs = itemInfo(s.item)?.grade ?? 11
      const statOf = (c: SlotItem): string => (c.stats ?? []).map(([code, value]) => `${t(arcanaStatLine(code, value).label).replace(/ \[.*\]$/, '')} ${value}`).join(', ')
      const rows: CardRow[] = [
        ...(arcanaSet(s.item) !== arcanaSet(worn.item) ? [{ label: t('Set'), from: arcanaSet(worn.item) ?? '?', to: arcanaSet(s.item) ?? '?', up: verdict === 'set' }] : []),
        // Each skill whose level differs: its level with yours and with this one, the step crossed or lost.
        ...[...new Set([...(worn.skills ?? []), ...(s.skills ?? [])].map(([x]) => skillRoot(x)))]
          .filter((skill) => levelWith(worn, skill) !== levelWith(s, skill))
          .map((skill) => {
            const up = levelWith(s, skill) > levelWith(worn, skill)
            const step = (up ? gains : losses).filter((g) => g.skill === skill).map((g) => g.n).at(-1)
            const g = guideOf(props.className, skill)
            const cap = g ? skillCap(g) : Infinity
            const capped = Math.min(levelWith(worn, skill), levelWith(s, skill)) >= cap ? cap : undefined
            return { label: skillName(skill), skill, step, capped, from: t('Lv. {n}', { n: levelWith(worn, skill) }), to: t('Lv. {n}', { n: levelWith(s, skill) }), up }
          })
          .sort((x, y) => Number(y.step !== undefined) - Number(x.step !== undefined)),
        ...(gs !== gw ? [{ label: t('Grade'), from: t(gradeName(gw)), to: t(gradeName(gs)), up: gs > gw, fromCls: gradeClass(gw), toCls: gradeClass(gs) }] : []),
        ...(god(s) !== god(worn) ? [{ label: t('God stat'), from: statOf(worn), to: statOf(s), up: god(s) > god(worn) }] : []),
      ]
      return [{
        s,
        place: PLACES.find((p) => p.id === place)?.label ?? place,
        verdict,
        // Its reason as a tag (Steps when its skills reach some), and how it differs from yours.
        card: { tag: verdict === 'skills' && gains.length ? 'Steps' : CARD_TAG[verdict], rows },
        level: null as number | null | undefined,
        good: a.lines.filter((l) => l.wanted).length,
        lines: a.lines.map((l) => ({ ...l, label: l.skill !== null ? skillName(l.skill) : t(statLabel(l.stat!)), shown: `+${l.value}` })),
      }]
    })
  }
  if (!worn || !wd?.kind) return []
  const found = props.held.flatMap(({ s, place }) => {
    const hd = details.value.get(s.item)
    if (!hd || hd.kind !== wd.kind) return []
    const verdict = stockVerdict(props.className, props.slot, { item: s, d: hd }, { item: worn, d: wd })
    if (!verdict) return []
    const a = pieceAdvice(props.className, props.slot, s, hd, useless.value)
    return [{
      s,
      place: PLACES.find((p) => p.id === place)?.label ?? place,
      verdict,
      card: null,
      level: hd.itemLevel,
      good: a.lines.filter((l) => l.wanted).length,
      lines: a.lines.map((l) => ({
        ...l,
        label: l.skill !== null ? skillName(l.skill) : t(statLabel(l.stat!)),
        shown: l.skill !== null ? `+${l.value}` : soulLine(l.code, l.value, hd.soulRange).value.split('/')[0],
      })),
    }]
  })
  // One piece per verdict: the best base (its item level, then its wanted lines and enchantment),
  // the most wanted lines; the copies of a piece held as one.
  const rank = (x: (typeof found)[number]): number => (x.verdict === 'base' ? (x.level ?? 0) * 1_000 : 0) + x.good * 100 + (x.s.enchant ?? 0)
  return (['base', 'lines'] as const).flatMap((v) => {
    const best = found.filter((x) => x.verdict === v).sort((x, y) => rank(y) - rank(x))[0]
    return best ? [best] : []
  })
})
/** The worn piece's wanted lines, to set a held one's against. */
const wornGood = computed(() => advice.value?.lines.filter((l) => l.wanted).length ?? 0)
</script>

<template>
  <!-- Its two cards laid out by the page itself: the piece stays beside the worn grid, the lines it can draw go next to it, or under when the page is narrow. -->
  <div class="contents">
  <div class="w-[27rem] shrink-0 overflow-hidden rounded-xl border border-light bg-default text-xs shadow-lg">
    <p v-if="!item" class="px-4 py-10 text-center text-darker">{{ t('Nothing worn there.') }}</p>
    <template v-else>
      <!-- Its name, grade, and amplification as the game's diamonds. -->
      <div class="flex items-start gap-3 border-b border-card bg-card/60 p-3">
        <ItemTile :slot-item="{ ...item, enchant: 0 }" :size="48" />
        <div class="min-w-0 flex-1">
          <div :class="['text-sm font-semibold leading-tight', gradeClass(info?.grade ?? 11)]">{{ shownEnchant ? `+${shownEnchant} ` : '' }}{{ name(item) }}</div>
          <div class="mt-0.5 text-darker">{{ t(gradeName(info?.grade ?? 11)) }}<template v-if="d?.kind"> · {{ d.kind }}</template><template v-if="d?.itemLevel"> · {{ t('Item Level') }} {{ d.itemLevel }}</template></div>
          <div v-if="maxAmplify" class="mt-1 flex items-center gap-1.5">
            <span class="flex gap-0.5" :title="t('Amplification {at}/{max}', { at: amplify, max: maxAmplify })">
              <span v-for="n in maxAmplify" :key="n" :class="['size-2.5 rotate-45 rounded-[1px]', n <= amplify ? 'bg-accent' : 'border border-light']" />
            </span>
            <span class="text-darker">{{ t('Amplification {at}/{max}', { at: amplify, max: maxAmplify }) }}</span>
          </div>
        </div>
      </div>

      <p v-if="!known" class="px-3 py-2 text-darker">{{ t('No guide for this class: its character sheet has not told it yet.') }}</p>

      <div class="space-y-3 p-3">
        <!-- What the best wear there. -->
        <div v-if="theirs && !arcana" class="rounded-md bg-dark/50 px-2 py-1.5 text-darker">
          {{ t('The best wear here') }}: <span class="text-default">+{{ theirs.enchant }} {{ theirs.name }}</span> ({{ pct(theirs.share) }})<template v-if="theirs.amplify">, {{ t('amplified {n}', { n: theirs.amplify }) }}</template>
        </div>

        <!-- Base stats. -->
        <div v-if="base.length">
          <div class="mb-1 font-medium tracking-wide text-darker uppercase">{{ t('Base stats') }}</div>
          <div v-for="l in base" :key="l.label" class="flex justify-between tabular-nums"><span>{{ t(l.label) }}</span><span>{{ l.value }}</span></div>
        </div>
        <div v-if="arcanaStats.length || (arcana && item)">
          <div v-if="arcana && item && arcanaSet(item.item)" class="flex justify-between"><span>{{ t('Set') }}</span><span>{{ arcanaSet(item.item) }}</span></div>
          <div v-for="(l, i) in arcanaStats" :key="i" class="flex justify-between tabular-nums"><span>{{ t(l.label) }}</span><span>{{ l.value }}</span></div>
        </div>

        <!-- Soul binding. -->
        <div v-if="rate !== null">
          <div class="flex justify-between font-medium"><span class="text-accent">{{ t('Soul Binding') }}</span><span class="tabular-nums">{{ rate.toFixed(1) }}%</span></div>
          <div class="mt-1 h-1 overflow-hidden rounded-full bg-dark"><div class="h-full rounded-full bg-yellow" :style="{ width: `${rate}%` }" /></div>
        </div>

        <!-- Lines, each against the best. -->
        <div v-if="lines.length">
          <div class="mb-1 flex justify-between font-medium tracking-wide text-darker uppercase">
            <span>{{ arcana ? t('Skills') : t('Lines') }} ({{ lineCount }}{{ d?.lines ? `/${d.lines}` : '' }})</span>
            <span v-if="known" class="normal-case">{{ t('carried by the best') }}</span>
          </div>
          <div v-for="(l, i) in lines" :key="i" :class="['flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded px-1 py-0.5 tabular-nums', l.wanted || arcana ? '' : 'bg-yellow/10']">
            <span :class="['w-3 text-center font-bold', l.wanted ? 'text-green' : arcana ? 'text-darker' : 'text-yellow']">{{ l.wanted ? '✓' : arcana ? '·' : '✗' }}</span>
            <SkillIcon v-if="l.skill !== null" :code="l.skill" :size="18" />
            <span :class="['min-w-0 flex-1 truncate', l.wanted ? 'text-green' : arcana ? 'text-darker' : 'text-yellow']">{{ l.label }}</span>
            <span v-if="l.skill !== null" class="text-[10px] text-darker">{{ levelOf(l.skill) }}</span>
            <span v-if="l.rank" class="rounded bg-accent/15 px-1 text-[10px] text-accent">{{ t('BiS #{n}', { n: l.rank }) }}</span>
            <span v-for="n in l.steps" :key="n" class="rounded bg-green px-1 text-[10px] font-bold uppercase text-black" :title="t('Without it, this skill would stay under Lv. {n}', { n })">{{ t('Step {n}', { n }) }}</span>
            <span class="w-14 text-right font-semibold">{{ l.shown }}</span>
            <span v-if="known" class="w-9 text-right text-darker">{{ pct(l.share) }}</span>
            <!-- What to put in its place. -->
            <template v-if="rerollOf.get(i)">
              <span class="basis-full" />
              <span class="w-3" />
              <span class="flex min-w-0 flex-1 items-center gap-1.5 text-[11px]">
                <span class="text-accent">→</span>
                <template v-if="rerollOf.get(i)!.to">
                  <span class="font-medium text-accent">{{ t(statLabel(rerollOf.get(i)!.to!)) }}</span>
                  <span class="text-default">{{ mostOf(rerollOf.get(i)!.to!) }}</span>
                  <span v-if="rerollOf.get(i)!.chance" class="text-darker">· {{ t('{chance} a Sync, about {n}', { chance: pct(rerollOf.get(i)!.chance!), n: syncs(rerollOf.get(i)!.chance!) }) }}</span>
                </template>
                <template v-else-if="rerollOf.get(i)!.toSkill">
                  <SkillIcon :code="rerollOf.get(i)!.toSkill!" :size="14" />
                  <span class="font-medium text-accent">{{ skillName(rerollOf.get(i)!.toSkill!) }}</span>
                </template>
                <span v-else class="text-darker">{{ t('any stat the best carry here') }}</span>
              </span>
            </template>
          </div>
          <div v-if="fuseOpen" class="flex items-center gap-2 rounded border border-dashed border-accent/50 px-1 py-0.5">
            <span class="w-3 text-center text-accent">+</span>
            <span class="flex-1 text-darker">{{ t('A line more with Soul Fuse') }}</span>
            <template v-if="fuseTo">
              <span class="text-accent">→ {{ t(statLabel(fuseTo)) }}</span>
              <span>{{ mostOf(fuseTo) }}</span>
              <span v-if="chanceOf(fuseTo)" class="text-[10px] text-darker">{{ pct(chanceOf(fuseTo)!) }}</span>
            </template>
          </div>
        </div>

        <!-- The stats the best carry there and it lacks: what to aim at. -->
        <div v-if="known && !arcana && advice?.targets.length">
          <div class="mb-1 flex justify-between font-medium tracking-wide text-darker uppercase">
            <span>{{ t('Wanted, missing') }}</span>
            <span class="normal-case">{{ t('a Sync') }}</span>
          </div>
          <div v-for="x in advice.targets" :key="x.stat" class="flex items-center gap-2 px-1 py-0.5 tabular-nums">
            <span class="w-3 text-center text-accent">○</span>
            <span class="min-w-0 flex-1 truncate">{{ t(statLabel(x.stat)) }}</span>
            <span class="w-14 text-right font-semibold">{{ mostOf(x.stat) }}</span>
            <span class="w-9 text-right text-darker">{{ pct(x.share) }}</span>
            <span class="w-24 text-right text-darker">{{ x.chance ? t('{chance}, about {n}', { chance: pct(x.chance), n: syncs(x.chance) }) : '' }}</span>
          </div>
        </div>
        <!-- An Arcana's skills the best carry there and it lacks. -->
        <div v-if="advice?.missingSkills.length">
          <div class="mb-1 font-medium tracking-wide text-darker uppercase">{{ arcana ? t('A better card would carry') : t('Missing, carried by the best') }}</div>
          <div v-for="m in advice.missingSkills" :key="m.skill" class="flex items-center gap-2 px-1 py-0.5">
            <span class="w-3" />
            <SkillIcon :code="m.skill" :size="18" />
            <span class="min-w-0 flex-1 truncate">{{ skillName(m.skill) }}</span>
            <span class="text-[10px] text-darker">{{ levelOf(m.skill) }}</span>
            <span class="rounded bg-accent/15 px-1 text-[10px] text-accent">{{ t('BiS #{n}', { n: m.rank }) }}</span>
            <span class="w-9 text-right text-darker tabular-nums">{{ pct(m.share) }}</span>
          </div>
        </div>

        <!-- Manastones. -->
        <div v-if="stoneSlots || stones.length">
          <div class="mb-1 font-medium tracking-wide text-darker uppercase">{{ t('Manastones') }} ({{ stones.length }}/{{ stoneSlots }})</div>
          <div class="grid grid-cols-2 gap-x-3 gap-y-0.5">
            <div v-for="(s, i) in stones" :key="i" class="flex items-center gap-1.5 tabular-nums">
              <span :class="['w-3 text-center font-bold', s.wanted ? 'text-green' : 'text-yellow']">{{ s.wanted ? '✓' : '✗' }}</span>
              <span :class="gradeClass(s.grade ?? 11)">{{ t(s.label) }} {{ s.value }}</span>
              <span v-if="s.most" :class="['text-[10px]', s.full ? 'text-green' : 'text-darker']" :title="t('The most this stat gets from a manastone')">/ {{ s.most }}</span>
            </div>
            <div v-for="n in Math.max(0, stoneSlots - stones.length)" :key="`e${n}`" class="flex items-center gap-1.5 text-darker">
              <span class="w-3 text-center">○</span><span>{{ bestStone ? t('empty: {stat}', { stat: t(statLabel(bestStone)) }) : t('empty') }}</span>
            </div>
          </div>
        </div>

        <!-- Theostone. -->
        <div v-if="d?.theostoneSlots">
          <div class="mb-1 font-medium tracking-wide text-darker uppercase">{{ t('Theostone') }} ({{ theostone ? 1 : 0 }}/{{ d.theostoneSlots }})</div>
          <div v-if="theostone" class="flex items-start gap-2">
            <img v-if="theostone.icon" :src="theostone.icon" alt="" class="size-6 rounded-sm" draggable="false" />
            <div>
              <div class="font-medium text-blue">{{ theostone.name }}</div>
              <div v-if="theostone.description" class="whitespace-pre-line text-darker">{{ theostone.description }}</div>
            </div>
          </div>
          <div v-else class="flex items-center gap-1.5 text-yellow"><span class="w-3 text-center font-bold">✗</span>{{ t('Empty') }}</div>
        </div>

        <!-- What to do, the most telling first. -->
        <div v-if="known && advice?.actions.length" class="rounded-lg border border-accent/30 bg-accent/5 p-2">
          <div class="mb-1 font-semibold text-accent">{{ t('To do, in order') }}</div>
          <ol class="space-y-1">
            <li v-for="(a, i) in advice.actions" :key="i" class="flex gap-2">
              <span class="w-4 shrink-0 text-right font-semibold tabular-nums text-accent">{{ i + 1 }}.</span>
              <span>
                {{ actionText(a) }}
                <span v-if="actionDetail(a)" class="block text-darker">{{ actionDetail(a) }}</span>
              </span>
            </li>
          </ol>
        </div>
        <p v-else-if="known && d" class="rounded-lg bg-green/10 px-2 py-1.5 text-green">{{ t('Nothing to do: it is as the best have it.') }}</p>


        <!-- What they hold that would do better. -->
        <div v-if="stock.length" class="border-t border-card pt-2">
          <div class="mb-1 font-medium tracking-wide text-darker uppercase">{{ stock.every((x) => x.verdict === 'levels') ? t('Held, an alternative to this one') : t('Held, better than this one') }}</div>
          <div v-for="(x, k) in stock" :key="k" class="mb-2 rounded-lg border border-accent/30 bg-accent/5 p-2 last:mb-0">
            <div class="flex items-start gap-2">
              <ItemTile :slot-item="{ ...x.s, enchant: 0, amount: 1 }" :size="32" />
              <div class="min-w-0 flex-1">
                <div class="flex items-center gap-2">
                  <span :class="['truncate font-medium', gradeClass(itemInfo(x.s.item)?.grade ?? 11)]">{{ x.s.enchant ? `+${x.s.enchant} ` : '' }}{{ name(x.s) }}</span>
                  <span class="ml-auto shrink-0 rounded bg-dark px-1.5 text-[10px] text-darker">{{ t(x.place) }}</span>
                </div>
                <div v-if="!x.card" class="text-accent">{{ x.verdict === 'base' ? t('A better base: transfer your piece onto it') : t('Better lines: transfer them to your piece') }}</div>
                <!-- A card: its reason as a tag, then yours against it, row by row (▲ green up, ▼ red down). -->
                <template v-else>
                  <span :class="['rounded px-1.5 text-[10px] font-medium', x.verdict === 'levels' ? 'bg-dark text-darker' : 'bg-accent/15 text-accent']" :title="x.verdict === 'levels' ? t('More levels, but no step reached: as good, not better') : undefined">{{ t(x.card.tag) }}</span>
                  <!-- Fixed columns: name | yours | arrow | this one | step, every row aligned. -->
                  <div v-if="x.card.rows.length" class="mt-1.5 grid grid-cols-[minmax(0,1fr)_auto_auto_auto_auto] items-stretch gap-y-0.5 text-[11px] tabular-nums">
                    <span />
                    <span class="pb-0.5 text-right text-[10px] text-darkest">{{ t('Worn') }}</span>
                    <span />
                    <span class="pb-0.5 text-[10px] text-darkest">{{ t('This one') }}</span>
                    <span />
                    <template v-for="(r, ri) in x.card.rows" :key="ri">
                      <span :class="['flex min-w-0 items-center gap-1.5 rounded-l py-1 pl-1.5', r.step ? (r.up ? 'bg-green/10' : 'bg-red/10') : '']">
                        <SkillIcon v-if="r.skill" :code="r.skill" :size="18" class="shrink-0" />
                        <span :class="['leading-tight', r.step ? 'text-default' : 'text-darker']">{{ r.label }}</span>
                      </span>
                      <span :class="['flex items-center justify-end whitespace-nowrap py-1 pl-2', r.capped ? 'text-darker' : (r.fromCls ?? 'text-default'), r.step ? (r.up ? 'bg-green/10' : 'bg-red/10') : '']">{{ r.from }}</span>
                      <span :class="['flex items-center px-1.5 py-1', r.capped ? 'text-darkest' : r.up ? 'text-green' : 'text-red', r.step ? (r.up ? 'bg-green/10' : 'bg-red/10') : '']">{{ r.up ? '▲' : '▼' }}</span>
                      <span :class="['flex items-center whitespace-nowrap py-1', r.capped ? 'text-darker' : (r.toCls ?? (r.up ? 'text-green' : 'text-red')), r.step ? (r.up ? 'bg-green/10' : 'bg-red/10') : '']">{{ r.to }}</span>
                      <span :class="['flex items-center justify-end rounded-r py-1 pl-2 pr-1.5', r.step ? (r.up ? 'bg-green/10' : 'bg-red/10') : '']">
                        <span v-if="r.step" :class="['rounded px-1 text-[10px] font-bold uppercase text-black', r.up ? 'bg-green' : 'bg-red']">{{ t('Step {n}', { n: r.step }) }}</span>
                        <span v-else-if="r.capped" class="rounded bg-dark px-1 text-[10px] text-darker" :title="t('Already at the level the build raises it to: these levels change nothing')">{{ t('Target {n}', { n: r.capped }) }}</span>
                      </span>
                    </template>
                  </div>
                </template>
                <div v-if="!x.card" class="text-[10px] text-darker">
                  <template v-if="x.verdict === 'base' && x.level">{{ t('Item Level {a}, against {b} worn', { a: x.level, b: d?.itemLevel ?? '?' }) }}</template>
                  <template v-else>{{ t('{a} wanted lines, against {b} worn', { a: x.good, b: wornGood }) }}</template>
                </div>
              </div>
            </div>
            <!-- Its own skills (lines), apart from the comparison above. -->
            <div v-if="x.lines.length" :class="['space-y-0.5 pl-10', x.card ? 'mt-2 border-t border-card pt-1.5' : 'mt-1.5']">
              <div v-if="x.card" class="mb-0.5 text-[10px] font-medium tracking-wide text-darker uppercase">{{ t('Its skills') }}</div>
              <div v-for="(l, i) in x.lines" :key="i" class="flex items-center gap-1.5 tabular-nums">
                <span :class="['w-3 text-center font-bold', l.wanted ? 'text-green' : x.card ? 'text-darker' : 'text-yellow']">{{ l.wanted ? '✓' : x.card ? '·' : '✗' }}</span>
                <SkillIcon v-if="l.skill !== null" :code="l.skill" :size="14" />
                <span :class="['min-w-0 flex-1 truncate', l.wanted ? 'text-green' : 'text-darker']">{{ l.label }}</span>
                <span v-if="l.rank" class="rounded bg-accent/15 px-1 text-[10px] text-accent">{{ t('BiS #{n}', { n: l.rank }) }}</span>
                <span class="w-12 text-right">{{ l.shown }}</span>
                <span class="w-8 text-right text-[10px] text-darker">{{ pct(l.share) }}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div class="border-t border-card px-3 py-1.5 text-[10px] text-darkest">{{ t('Top {n} players of the class, {source}, {date}', { n: BUILDS_SOURCE.top, source: BUILDS_SOURCE.source, date: BUILDS_SOURCE.updatedAt }) }}</div>
    </template>
  </div>
  <!-- Every line it can draw, always in sight beside it (the owner, 2026-12-15: the information that matters). -->
  <div v-if="item && known && advice?.possible.length" class="min-w-[17rem] max-w-[24rem] flex-1 overflow-hidden rounded-xl border border-light bg-default text-xs shadow-lg">
    <div class="border-b border-card bg-card/60 px-3 py-2 font-medium tracking-wide text-darker uppercase">{{ t('Stats it can draw ({n})', { n: advice.possible.length }) }}</div>
    <div class="p-3">
          <table class="w-full tabular-nums">
            <thead class="text-[10px] text-darker">
              <tr><th class="text-left font-normal">{{ t('Stat') }}</th><th class="text-right font-normal">{{ t('At most') }}</th><th class="w-20 text-right font-normal">{{ t('The best') }}</th><th class="text-right font-normal">{{ t('A Sync') }}</th></tr>
            </thead>
            <tbody>
              <tr v-for="p in advice.possible" :key="p.stat" :class="p.has ? 'text-darker' : ''">
                <td :class="p.share >= (p.skill ? WANTED_SKILL_SHARE : WANTED_SHARE) ? 'text-green' : ''">
                  <span class="inline-flex items-center gap-1">
                    <span class="w-3 shrink-0 text-center font-bold text-green" :title="p.has ? t('has it') : undefined">{{ p.has ? '✓' : '' }}</span>
                    <SkillIcon v-if="p.skill" :code="p.skill" :size="14" />
                    {{ p.skill ? skillName(p.skill) : t(statLabel(p.stat)) }}
                    <span v-if="p.rank" class="shrink-0 whitespace-nowrap rounded bg-accent/15 px-1 text-[10px] text-accent">{{ t('BiS #{n}', { n: p.rank }) }}</span>
                  </span>
                </td>
                <td class="text-right">{{ p.skill ? '+1' : p.most !== null ? statValue(p.stat, p.most) : '' }}</td>
                <td class="text-right">
                  <span class="inline-flex items-center justify-end gap-1">
                    <span class="h-1 w-8 overflow-hidden rounded-full bg-dark"><span class="block h-full bg-green" :style="{ width: `${p.share * 100}%` }" /></span>
                    <span class="w-8">{{ pct(p.share) }}</span>
                  </span>
                </td>
                <td class="text-right">{{ p.chance ? pct(p.chance) : '' }}</td>
              </tr>
            </tbody>
          </table>
    </div>
  </div>
  </div>
</template>
