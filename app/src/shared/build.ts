/**
 * The guide on Inventory › Equipped: a character's pieces, skills and Arcana read against what the
 * best players of their class run (classBuilds.ts).
 *
 * The mechanics, as the owner put them (2026-12-13): a soul binding line's value is fixed by the
 * item and its binding rate (at 100% each line is at its most), so a line is only worth what its
 * stat is; Sync rerolls one line, any Unique piece or a Sync Stone as material, each stat at its
 * fixed odds (questlog's weights: ItemDetails.soulWeight); Transfer moves enchantment and lines to
 * another piece of the same kind, always and as often as wanted. So a piece is a base (its item
 * level) and its lines: a drop with a better base is one to transfer onto, one with more wanted
 * lines one to transfer from, any other a sacrifice for Sync.
 */
import { SOUL_SKILL_WEIGHT, STAT_CODES, soulRate, type ItemDetails } from './equipment.ts'
import type { SlotItem } from './inventory.ts'
import { itemInfo } from './itemInfo.ts'
import { SKILLS } from './skills.ts'
import { WANTED_SHARE, WANTED_SKILL_SHARE, skillCap, skillGuide, slotItems, slotLines, slotSkills, slotStones, slotTheostones, specPicks, specSlots, type SkillKind, type TargetLevel } from './classBuilds.ts'

const root = (id: number): number => Math.floor(id / 10_000) * 10_000
/** A skill's name, by any of its forms' ids (their root: a multiple of 10,000). */
export const skillName = (id: number): string => SKILLS[String(root(id))] ?? `#${id}`
/** Whether an id is a skill's root the game names. */
export const isSkill = (id: number): boolean => SKILLS[String(id)] !== undefined

/** A skill's specialities as questlog has them: each option, what it does, the skill level it opens at. */
export interface SkillDetails {
  name: string
  /** active, passive, ... */
  category: string
  specs: { id: number; option: number; level: number; text: string }[]
}

/** The most skills an Arcana carries (at +4, level 80). */
const ARCANA_SKILLS = 4
/**
 * The skills the best carry on a slot that they also raise: one they leave low (its guide's target
 * 0) is on their pieces because the slot can draw only a few, not for its levels. A Chanter's Gust
 * Rampage (54% of their Compasses, raised to 4), a Ranger's Arrow Scattershot, a Spiritmaster's
 * Rapid Scattershot (Shugo.GG, 2026-11-16).
 */
function raisedSkills(className: string | null, slot: number): { skill: number; share: number }[] {
  const target = new Map(skillGuide(className).map((g) => [g.skill, g.target]))
  return slotSkills(className, slot).filter((s) => target.get(s.skill) !== 0)
}

/** A piece of equipment (110/115 weapons, 21 armor, 31 accessories) or an Arcana (81), told by its item id. */
const head = (item: number): number => Math.floor(item / 10_000_000)
export const isGear = (item: number): boolean => [11, 21, 31].includes(head(item))
export const isArcana = (item: number): boolean => head(item) === 81
const statOf = (code: number): string => STAT_CODES[code] ?? `0x${code.toString(16)}`

// ---- a piece ---------------------------------------------------------------------------------

/** One of a piece's lines: its stat (or the skill it raises), the share of the best players who carry it on that slot, and whether that makes it wanted. */
export interface LineVerdict {
  stat: string | null
  skill: number | null
  code: number
  value: number
  share: number
  wanted: boolean
  /** A skill's place among those the best carry on that slot (1: the most carried), when it is one they want. */
  rank: number | null
}
/** Something to do on a piece; `actions` lists them the most telling first. */
export type GearNote =
  /** A line to reroll: the stat to aim at (the most carried it can draw) and its chance a Sync. */
  | { k: 'reroll'; line: LineVerdict; to: string | null; chance: number | null; toSkill: number | null }
  /** An empty Theostone slot, and the Theostone the best engrave there most. */
  | { k: 'theostone'; best: { name: string; share: number } | null }
  /** A manastone the best players seldom set there, and the one they set most. */
  | { k: 'stone'; stat: string; best: string | null }
  | { k: 'stonesEmpty'; empty: number }
  | { k: 'enchant'; at: number; max: number }
  | { k: 'amplify'; at: number; max: number }
  | { k: 'bind'; rate: number }
  /** An Arcana out of the set the best wear (its set effect lost), and that set with their share. */
  | { k: 'arcanaSet'; set: string | null; best: string; share: number }
  /** An Arcana below Unique: a Unique of its slot goes further (+5). */
  | { k: 'arcanaGrade' }
  /** An Arcana's skills the best do not carry there, and those a better card would. */
  | { k: 'arcanaWeak'; skills: number[]; wanted: number[] }
  /** An Arcana below its most: the levels left and the XP they take. */
  | { k: 'arcanaLevel'; at: number; max: number; xp: number }
  /** Soul Fuse open, and the stat to aim the new line at. */
  | { k: 'fuse'; kina: number; stones: number; stone: string; to: string | null }
/** The order they are listed in: what moves the piece most first. */
const ORDER: GearNote['k'][] = ['arcanaSet', 'arcanaGrade', 'arcanaWeak', 'arcanaLevel', 'enchant', 'reroll', 'bind', 'fuse', 'amplify', 'theostone', 'stonesEmpty', 'stone']
/** A stat the piece can draw: its value at the most, the share of the best who carry it there, its chance a Sync. */
export interface PossibleStat {
  /** The stat, or a skill's id as text for a skill line (`skill` set). */
  stat: string
  skill?: number
  most: number | null
  share: number
  chance: number | null
  has: boolean
  /** Its place among the lines the best want there, stats and skills alike (BiS #1: the most carried). */
  rank: number | null
}
export interface PieceAdvice {
  lines: LineVerdict[]
  /** The wanted stats it lacks and can draw, the most carried first, each with the chance one Sync draws it. */
  targets: { stat: string; share: number; chance: number | null }[]
  /** The chance one Sync draws any of them. */
  anyWanted: number | null
  /** The skills the best carry on that slot that it lacks, with their place among them. */
  missingSkills: { skill: number; share: number; rank: number }[]
  /** What to do on it, the most telling first. */
  actions: GearNote[]
  /** Every stat it can draw, the most carried by the best first. */
  possible: PossibleStat[]
}

/**
 * The chance one Sync draws one of `stats`: against everything the line can draw (the stats the
 * piece has not, and a skill where it can).
 */
function syncChance(d: ItemDetails, has: Set<string>, stats: string[]): number | null {
  const weights = d.soulWeight
  if (!weights || !Object.keys(weights).length) return null
  const open = Object.entries(weights).filter(([id]) => !has.has(id))
  const total = open.reduce((n, [, w]) => n + w, 0) + (d.soulSkills ? SOUL_SKILL_WEIGHT : 0)
  const good = open.filter(([id]) => stats.includes(id)).reduce((n, [, w]) => n + w, 0)
  return total ? good / total : null
}

/**
 * A worn piece read against the best players' same slot. `useless`: stats not worth it to this
 * character whatever the best players carry (shared/combatProfile.ts: crit at the cap on bosses,
 * Accuracy never needed), judged as unwanted lines and manastones.
 */
export function pieceAdvice(className: string | null, slot: number, item: SlotItem, d: ItemDetails | null, useless: Set<string> = new Set()): PieceAdvice {
  const carried = slotLines(className, slot).filter((l) => !useless.has(l.stat))
  const shareOf = (stat: string): number => carried.find((l) => l.stat === stat)?.share ?? 0
  const wantedSkills = raisedSkills(className, slot).filter((s) => s.share >= WANTED_SKILL_SHARE)
  const skillShare = (skill: number): number => raisedSkills(className, slot).find((s) => s.skill === root(skill))?.share ?? 0
  // BiS ranks: on an Arcana among its skills; on a piece among every wanted line, stats and skills
  // as one list by their share, so a skill and a stat are ranked alike (the owner, 2026-12-15).
  const arcanaPiece = isArcana(item.item)
  const ranked = [
    ...(arcanaPiece ? [] : carried.filter((l) => l.share >= WANTED_SHARE).map((l) => ({ key: l.stat, share: l.share }))),
    ...wantedSkills.map((s) => ({ key: `skill:${s.skill}`, share: s.share })),
  ].sort((a, b) => b.share - a.share)
  const rankOf = (key: string): number | null => {
    const i = ranked.findIndex((r) => r.key === key)
    return i < 0 ? null : i + 1
  }
  const skillRank = (skill: number): number | null => rankOf(`skill:${root(skill)}`)
  const soul = item.soul ?? []
  const skills = item.skills ?? []
  const lines: LineVerdict[] = [
    ...soul.map(([code, value]) => ({ stat: statOf(code), skill: null, code, value, share: shareOf(statOf(code)), wanted: shareOf(statOf(code)) >= WANTED_SHARE, rank: rankOf(statOf(code)) })),
    ...skills.map(([skill, levels]) => ({ stat: null, skill, code: skill, value: levels, share: skillShare(skill), wanted: skillShare(skill) >= WANTED_SKILL_SHARE, rank: skillRank(skill) })),
  ]
  const has = new Set(soul.map(([code]) => statOf(code)))
  const wanted = carried.filter((l) => l.share >= WANTED_SHARE).map((l) => l.stat)
  const targets = d
    ? carried.filter((l) => l.share >= WANTED_SHARE && !has.has(l.stat) && d.soulWeight?.[l.stat]).map((l) => ({ ...l, chance: syncChance(d, has, [l.stat]) }))
    : []
  const notes: GearNote[] = []
  if (d) {
    if ((d.theostoneSlots ?? 0) > 0 && !item.theostone) notes.push({ k: 'theostone', best: slotTheostones(className, slot)[0] ?? null })
    const stones = slotStones(className, slot).filter((s) => !useless.has(s.stat))
    const set = (item.stones ?? []).filter((s): s is [number, number, number] => Array.isArray(s))
    for (const [, code] of set) {
      const stat = statOf(code)
      if ((stones.find((s) => s.stat === stat)?.share ?? 0) < WANTED_SHARE) notes.push({ k: 'stone', stat, best: stones[0]?.stat ?? null })
    }
    if ((d.stoneSlots ?? 0) > set.length) notes.push({ k: 'stonesEmpty', empty: (d.stoneSlots ?? 0) - set.length })
    const enchant = item.enchant ?? 0
    const maxEnchant = d.maxEnchant ?? 0
    if (maxEnchant && enchant < maxEnchant) notes.push({ k: 'enchant', at: enchant, max: maxEnchant })
    else if (maxEnchant && (d.maxAmplify ?? 0) > enchant - maxEnchant) notes.push({ k: 'amplify', at: enchant - maxEnchant, max: d.maxAmplify ?? 0 })
    const rate = soulRate(soul, skills.length, d.soulRange)
    if (soul.length && rate !== null && rate < 100) notes.push({ k: 'bind', rate })
    // Soul Fuse: at 100%, once (a fused piece has a line more than it is made with).
    if (d.fuse && rate === 100 && d.lines && soul.length + skills.length <= d.lines) notes.push({ k: 'fuse', ...d.fuse, to: targets[0]?.stat ?? null })
  }
  const on = new Set(skills.map(([skill]) => root(skill)))
  // On a full Arcana (its four skills), a skill it lacks only where it beats the weakest it has:
  // one as carried as one it has is no better card (Gust Rampage against Defiance, both 54%).
  const weakest = isArcana(item.item) && skills.length >= ARCANA_SKILLS ? Math.min(...skills.map(([skill]) => skillShare(skill))) : 0
  const missingSkills = wantedSkills.map((s) => ({ ...s, rank: skillRank(s.skill) ?? 0 })).filter((s) => !on.has(s.skill) && s.share > weakest)
  // Each line not wanted, the least carried first, each towards the next most carried it can draw
  // (a stat; on an Arcana, a skill the best carry there).
  const drawable = targets.filter((x) => x.chance)
  let nextStat = 0
  let nextSkill = 0
  if (isArcana(item.item)) {
    // A card is as the best have it only in their set, at Unique, +5, every skill one they carry there.
    const best = bestArcanaSet(className, arcanaSlot(item.item))
    if (best && arcanaSet(item.item) !== best.set) notes.push({ k: 'arcanaSet', set: arcanaSet(item.item), best: best.set, share: best.share })
    if ((itemInfo(item.item)?.grade ?? 0) < 41) notes.push({ k: 'arcanaGrade' })
    const weak = lines.filter((l) => l.skill !== null && !l.wanted).map((l) => l.skill!)
    if (weak.length) notes.push({ k: 'arcanaWeak', skills: weak, wanted: missingSkills.map((m) => m.skill) })
    const level = arcanaLevel(item)
    if (level && level.at < level.max) notes.push({ k: 'arcanaLevel', ...level })
  }
  // An Arcana drops as it is: nothing rerolls it, only a better card replaces it.
  for (const line of isArcana(item.item) ? [] : [...lines].filter((l) => !l.wanted).sort((a, b) => a.share - b.share)) {
    if (line.skill !== null && !drawable.length) {
      notes.push({ k: 'reroll', line, to: null, chance: null, toSkill: missingSkills[nextSkill++]?.skill ?? null })
      continue
    }
    const to = drawable[nextStat++] ?? drawable[0] ?? null
    notes.push({ k: 'reroll', line, to: to?.stat ?? null, chance: to?.chance ?? null, toSkill: null })
  }
  const actions = notes.sort((a, b) => ORDER.indexOf(a.k) - ORDER.indexOf(b.k))
  const possible: PossibleStat[] = d
    ? Object.keys(d.soulWeight ?? {})
        .map((stat): PossibleStat => ({ stat, most: d.soulRange?.[stat]?.[1] ?? null, share: shareOf(stat), chance: has.has(stat) ? null : syncChance(d, has, [stat]), has: has.has(stat), rank: rankOf(stat) }))
        // The skills it can draw, the ones the best carry there: +1, their chance a Sync not known one by one.
        .concat(d.soulSkills ? raisedSkills(className, slot).filter((x) => x.share > 0).map((x) => ({ stat: String(x.skill), skill: x.skill, most: 1, share: x.share, chance: null, has: on.has(x.skill), rank: skillRank(x.skill) })) : [])
        .sort((a, b) => b.share - a.share || (b.chance ?? 0) - (a.chance ?? 0))
    : []
  return { lines, targets, anyWanted: d ? syncChance(d, has, wanted) : null, missingSkills, actions, possible }
}

/** A piece held that would do better than the one worn: a better base to transfer onto, or more wanted lines to transfer from. */
export type StockVerdict = 'base' | 'lines'
/** The lowest grade a transfer's both pieces must be: gold (Legendary), not blue (the owner, 2026-12-15). */
const TRANSFER_GRADE = 41
export function stockVerdict(className: string | null, slot: number, candidate: { item: SlotItem; d: ItemDetails }, worn: { item: SlotItem; d: ItemDetails }): StockVerdict | null {
  const takes = (s: SlotItem): boolean => (itemInfo(s.item)?.grade ?? 0) >= TRANSFER_GRADE
  if (!takes(candidate.item) || !takes(worn.item)) return null
  if ((candidate.d.itemLevel ?? 0) > (worn.d.itemLevel ?? 0)) return 'base'
  const good = (s: SlotItem): number => pieceAdvice(className, slot, s, null).lines.filter((l) => l.wanted).length
  return good(candidate.item) > good(worn.item) ? 'lines' : null
}

// ---- skills ----------------------------------------------------------------------------------

/** The specialities to equip at a skill level: as many as it can equip, the most taken among those open. */
export interface SpecStep {
  level: number
  slots: number
  options: { option: number; share: number; text: string; id: number | null }[]
}
export interface SkillAdvice {
  skill: number
  kind: SkillKind
  rank: number
  equipped: number
  /** The best players' average level, and the step it is worth raising to (0: leave it). */
  average: number
  target: TargetLevel
  /** Yours, from the character sheet; null when not known. */
  level: number | null
  /** The specialities to equip at each step it can reach (8, 12, 16, 20), each step that changes them; an active's alone. */
  steps: SpecStep[]
  /** How many of the best players' picks are read: their fights tell. */
  seen: number
  /** Your specialities equipped (questlog's ids). */
  picked: number[]
}
export function skillAdvice(className: string | null, levels: Map<number, number>, details: (skill: number) => SkillDetails | null, picked: Map<number, number[]>): SkillAdvice[] {
  return skillGuide(className).map((g) => {
    const d = details(g.skill)
    const picks = specPicks(className, g.skill)
    const steps: SpecStep[] = []
    if (g.kind === 'active' && picks && d) {
      const openAt = (option: number): number => d.specs.find((s) => s.option === option)?.level ?? 99
      for (const level of [8, 12, 16, 20]) {
        const options = picks.options
          .filter((o) => openAt(o.option) <= level)
          .slice(0, specSlots(level))
          .map((o) => {
            const s = d.specs.find((x) => x.option === o.option)
            return { option: o.option, share: o.share, text: s?.text ?? `#${o.option}`, id: s?.id ?? null }
          })
        const key = options.map((o) => o.option).join()
        if (options.length && key !== steps.at(-1)?.options.map((o) => o.option).join()) steps.push({ level, slots: specSlots(level), options })
      }
    }
    return {
      skill: g.skill,
      kind: g.kind,
      rank: g.rank,
      equipped: g.equipped,
      average: g.level,
      target: g.target,
      level: levels.get(g.skill) ?? null,
      steps,
      seen: picks?.players ?? 0,
      picked: picked.get(g.skill) ?? [],
    }
  })
}

// ---- Arcana ----------------------------------------------------------------------------------

/** The Arcana slots, worn in 41 to 45: a card's told by its id's fourth digit (8101xxxxx Chalice... 8105xxxxx Mirror). */
export const ARCANA_SLOTS: { slot: number; label: string }[] = [
  { slot: 41, label: 'Chalice' },
  { slot: 42, label: 'Parchment' },
  { slot: 43, label: 'Compass' },
  { slot: 44, label: 'Bell' },
  { slot: 45, label: 'Mirror' },
]
export const arcanaSlot = (item: number): number => 40 + (Math.floor(item / 100_000) % 10)
/**
 * What a card is worth: each level it gives a skill, by the share of the best players who carry that
 * skill on that slot (a +5 on a skill none of them want there is worth nothing).
 */
/**
 * A card's skill levels by their worth, from the levels you have without it: the Daevanion boards'
 * counted, the boards being the stable base the cards come on top of (the owner, 2026-12-15: the
 * boards are not changed every day).
 */
/** `stepsOnly`: the steps its levels reach alone, the plain levels left out. */
export function cardScore(className: string | null, item: SlotItem, levels?: Map<number, number>, worn?: SlotItem, stepsOnly = false): number {
  const wanted = raisedSkills(className, arcanaSlot(item.item))
  return (item.skills ?? []).reduce((n, [skill, add]) => {
    const share = wanted.find((s) => s.skill === root(skill))?.share ?? 0
    // A plain level counts on a skill the best want there (its line ✓); on another only its steps do
    // (the owner, 2026-12-15: Marking Shot traded for Suppressing Arrow 2 to 3, a line marked ·).
    const plain = !stepsOnly && share >= WANTED_SKILL_SHARE
    const from = baseLevel(skill, levels, worn)
    if (from === null) return n + (plain ? share * add : 0)
    return n + share * levelsWorth(className, skill, from, from + add, !plain)
  }, 0)
}

/**
 * The skill levels where something opens, by kind: an active's specialities (a slot at 8, 12 and
 * 20, options at 8, 12 and 16), a stigma's (5, 10, 15, 20: questlog's); a passive's levels are all
 * alike. A card's levels are worth most where they reach one: 19 to 20 opens a speciality, 17 to 18
 * nothing (the owner, 2026-12-15).
 */
const SKILL_STEPS: Record<SkillKind, number[]> = { active: [8, 12, 16, 20], stigma: [5, 10, 15, 20], passive: [] }
/** The level each active option opens at: 1-3 at 8, 4 at 12, 5 at 16 (questlog: Condemnation, Deadshot, Quick Slice alike). */
const OPEN_AT: Record<number, number> = { 1: 8, 2: 8, 3: 8, 4: 12, 5: 16 }
/** A step's worth against a plain level (1), for a speciality every one of the best takes. */
const STEP_WORTH = 4
/** A step's share when what the best pick there is not known (a stigma, an active not read). */
const UNKNOWN_STEP = 0.5
/** At or above this share a step is shown as one reached. */
const SHOWN_STEP = 0.25
/**
 * What reaching a level of a skill opens, as the share of the best's picks it adds: the options
 * they take with the slots open there (20: a third slot, 16: option 5...). Each step is worth what
 * its speciality is to them, not all alike (the owner, 2026-12-15); none past the level they raise
 * it to (its guide's target).
 */
function stepGain(className: string | null, skill: number, level: number): number {
  const g = skillGuide(className).find((x) => x.skill === root(skill))
  if (!g || !SKILL_STEPS[g.kind].includes(level) || level > g.target) return 0
  const picks = g.kind === 'active' ? specPicks(className, skill) : null
  if (!picks) return UNKNOWN_STEP
  const taken = (l: number): number =>
    picks.options
      .filter((o) => (OPEN_AT[o.option] ?? 99) <= l)
      .slice(0, specSlots(l))
      .reduce((n, o) => n + o.share, 0)
  return Math.max(0, taken(level) - taken(level - 1))
}
/** A card's levels on a skill: 1 a level and its steps', none past the level the build raises it to. */
function levelsWorth(className: string | null, skill: number, from: number, to: number, stepsOnly = false): number {
  const g = skillGuide(className).find((x) => x.skill === root(skill))
  const cap = g ? skillCap(g) : 20
  let n = 0
  for (let l = from + 1; l <= Math.min(to, cap); l++) n += (stepsOnly ? 0 : 1) + STEP_WORTH * stepGain(className, skill, l)
  return n
}
/** A skill's level without the card on its slot (the sheet's counts every card, piece and node); null when not known. */
function baseLevel(skill: number, levels: Map<number, number> | undefined, worn: SlotItem | undefined): number | null {
  const now = levels?.get(root(skill))
  if (now === undefined) return null
  return now - (worn?.skills?.find(([s]) => root(s) === root(skill))?.[1] ?? 0)
}
/** The steps worth it a card's levels on a skill reach, from its level without the card worn there. */
export function stepsReached(className: string | null, skill: number, add: number, levels: Map<number, number>, worn: SlotItem | undefined): number[] {
  const from = baseLevel(skill, levels, worn)
  if (from === null) return []
  return Array.from({ length: add }, (_, i) => from + i + 1).filter((l) => stepGain(className, skill, l) >= SHOWN_STEP)
}

/** An Arcana's set, from its name ("Chalice of Vigor": Vigor); its set effect comes with more cards of it worn. */
export const arcanaSet = (item: number): string | null => itemInfo(item)?.name.match(/ of (.+)$/)?.[1] ?? null
/**
 * The set most of the best wear on a slot, when most do. They mix sets for their effects, slot by
 * slot: the Clerics Vigor but on the Bell (Magic, 86%), the Rangers Vigor on Chalice and Parchment
 * and Magic on the other three (Shugo.GG, 2026-11-16).
 */
export function bestArcanaSet(className: string | null, slot: number): { set: string; share: number } | null {
  const by = new Map<string, number>()
  for (const { item, share } of slotItems(className, slot)?.items ?? []) {
    const set = arcanaSet(item)
    if (set) by.set(set, (by.get(set) ?? 0) + share)
  }
  const [best] = [...by].sort((a, b) => b[1] - a[1])
  return best && best[1] >= 0.5 ? { set: best[0], share: best[1] } : null
}
/** Why a card held beats the one worn: the best's set, more wanted skill levels (the steps they reach the most), a higher grade (it goes further), a higher god stat. */
/** `levels`: more levels that open no step, at the same grade: an alternative, not better (the owner, 2026-12-15). */
export type CardVerdict = 'set' | 'grade' | 'skills' | 'levels' | 'stat'
/** `against` beaten or not by `candidate`; `levels` (the sheet's) and `worn` (the card on the slot now) to judge the steps their levels reach. */
/** `gradeFirst`: the grade before the skills, the other way to choose (a gold card for its grade and god stat, a blue one for its steps). */
export function cardVerdict(className: string | null, candidate: SlotItem, against: SlotItem, levels?: Map<number, number>, worn: SlotItem = against, gradeFirst = false): CardVerdict | null {
  const score = cardScore(className, candidate, levels, worn) - cardScore(className, against, levels, worn)
  const steps = cardScore(className, candidate, levels, worn, true) - cardScore(className, against, levels, worn, true)
  const best = bestArcanaSet(className, arcanaSlot(against.item))?.set
  if (best) {
    const inSet = (s: SlotItem): boolean => arcanaSet(s.item) === best
    if (inSet(candidate) !== inSet(against)) return inSet(candidate) ? 'set' : null
  }
  // The steps its levels reach first, then the grade (more to come, a higher god stat, a higher item
  // level), then plain levels: a level that opens nothing does not beat a card two grades above
  // (the owner, 2026-12-15: an Uncommon offered for a Unique for Snipe 14 to 15).
  const grade = (s: SlotItem): number => itemInfo(s.item)?.grade ?? 0
  const byGrade = grade(candidate) === grade(against) ? undefined : grade(candidate) > grade(against) ? 'grade' : null
  if (gradeFirst && byGrade !== undefined) return byGrade
  if (Math.abs(steps) > 1e-9) return steps > 0 ? 'skills' : null
  if (byGrade !== undefined) return byGrade
  if (Math.abs(score) > 1e-9) return score > 0 ? 'levels' : null
  const god = (s: SlotItem): number => (s.stats ?? []).reduce((n, [, v]) => n + v, 0)
  return god(candidate) > god(against) ? 'stat' : null
}

/**
 * An Arcana's enhancement: the XP each level takes, by its grade (Common to +2, Rare +3, Epic +4,
 * Unique +5), as the guides agree (metabot.gg, aion2help.com; 2026-12). Cards are fed to it for XP:
 * the Training Arcana, and spare cards (their grade's base and the XP already put into them: a spare
 * Unique gives 2,000 at +0, 47,000 at +4, as aion2builds.com has it; the guides differ there, so an
 * estimate).
 */
const ARCANA_XP: Record<number, number[]> = {
  11: [300, 600],
  21: [600, 1_200, 2_400],
  31: [1_200, 2_400, 4_800, 9_600],
  41: [3_000, 6_000, 12_000, 24_000, 48_000],
}
const SPARE_XP: Record<number, number> = { 11: 200, 21: 400, 31: 800, 41: 2_000 }
/** The Training Arcana, by item id: the XP each gives. */
export const TRAINING_ARCANA: Record<number, number> = { 830060001: 200, 830060002: 600, 830060003: 1_500, 830060004: 3_000, 830060005: 5_000 }
const gradeSteps = (item: number): number[] | null => {
  const grade = itemInfo(item)?.grade ?? 0
  const key = Object.keys(ARCANA_XP).map(Number).filter((g) => g <= grade).pop()
  return key !== undefined ? ARCANA_XP[key]! : null
}
/** A card's level, its most, and the XP to its most (at most: what it has towards its next level is not known). */
export function arcanaLevel(item: SlotItem): { at: number; max: number; xp: number } | null {
  const steps = gradeSteps(item.item)
  if (!steps) return null
  const at = Math.min(item.enchant ?? 0, steps.length)
  return { at, max: steps.length, xp: steps.slice(at).reduce((n, x) => n + x, 0) }
}
/** The XP a card gives fed to another: a Training Arcana's, or a spare card's base and what was put into it. */
export function feedXp(item: SlotItem): number {
  const training = TRAINING_ARCANA[item.item]
  if (training) return training * item.amount
  if (!isArcana(item.item)) return 0
  const grade = itemInfo(item.item)?.grade ?? 0
  const base = SPARE_XP[Object.keys(SPARE_XP).map(Number).filter((g) => g <= grade).pop() ?? 11] ?? 0
  const put = (gradeSteps(item.item) ?? []).slice(0, item.enchant ?? 0).reduce((n, x) => n + x, 0)
  return (base + put) * item.amount
}
