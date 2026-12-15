/**
 * What the best players of each class run (classBuilds.json: Shugo.GG's builds, the top 50 by
 * Combat Power of each class; scripts/import-class-builds.mjs), and the guide drawn from it: the
 * order to raise the skills in and the level each is worth, the specialities to take as their
 * slots open, the lines, manastones and Theostones each gear slot carries, and which skills an
 * Arcana's lines are worth on.
 *
 * Specialities: a skill's options open at skill level 8 (three of them), 12 and 16; one can be
 * equipped from level 8, two from 12, three from 20. A stigma's open by themselves; they are not
 * picked.
 */
import table from './classBuilds.json' with { type: 'json' }
import { skillRoot } from './skillId.ts'

type Pair<K> = [K, number]
interface GearSlot {
  slots: number[]
  items: Pair<number>[]
  enchant: number
  amplify: number
  lines: Pair<string>[]
  skills: Pair<number>[]
  stoneSlots: number
  stones: Pair<string>[]
  theostones: Pair<string>[]
}
interface ClassBuild {
  players: number
  combatPower: number
  itemLevel: number
  stigmaSlots: number
  /** In the order to raise them: [skill, kind, share of the players who equip it, their average level]. */
  skills: [number, string, number, number][]
  specs: { players: number; combatPower: number; skills: Record<string, [number, Pair<number>[]]> }
  gear: Record<string, GearSlot>
}
const DATA = table as unknown as { source: string; region: string; updatedAt: string; top: number; classes: Record<string, ClassBuild> }

/** Where the guide comes from, to say so where it is shown. */
export const BUILDS_SOURCE = { source: DATA.source, updatedAt: DATA.updatedAt, top: DATA.top }

export const classBuild = (className: string | null): ClassBuild | null => (className ? (DATA.classes[className] ?? null) : null)

export type SkillKind = 'active' | 'passive' | 'stigma'
/** The level a skill is worth raising to: the speciality steps (8, 12, 16, 20) the best players' average reaches. */
export type TargetLevel = 20 | 16 | 12 | 8 | 0
export function targetLevel(average: number): TargetLevel {
  return average >= 19 ? 20 : average >= 15 ? 16 : average >= 11 ? 12 : average >= 7 ? 8 : 0
}
/**
 * The level past which a skill's levels are worth nothing (the owner, 2026-12-15: no point raising
 * to 20 one the build keeps at 16): its target, 16 or under; one raised to 20 none, the best going
 * past it with the boards' and the cards' levels (Cleric's Empyrean Lord's Grace 25).
 */
export const skillCap = (g: Pick<SkillGuide, 'target'>): number => (g.target >= 20 ? Infinity : g.target)
/** The specialities a skill level can equip. */
export const specSlots = (level: number): number => (level >= 20 ? 3 : level >= 12 ? 2 : level >= 8 ? 1 : 0)

export interface SkillGuide {
  skill: number
  kind: SkillKind
  /** Its place in the order to raise them, from 1, within its kind. */
  rank: number
  /** The share of the best players who equip it (an active on the bar, a stigma in a slot; a passive is always on). */
  equipped: number
  /** Their average level. */
  level: number
  target: TargetLevel
}
/** A class's skills, in the order to raise them, each kind on its own. */
export function skillGuide(className: string | null): SkillGuide[] {
  const b = classBuild(className)
  if (!b) return []
  const rank: Record<string, number> = {}
  return b.skills.map(([skill, kind, equipped, level]) => ({
    skill,
    kind: kind as SkillKind,
    rank: (rank[kind] = (rank[kind] ?? 0) + 1),
    equipped,
    level,
    target: targetLevel(level),
  }))
}
/** A skill's entry in its class's guide, by any of its variants' ids. */
export const guideOf = (className: string | null, skill: number): SkillGuide | undefined => skillGuide(className).find((g) => g.skill === skillRoot(skill))

/**
 * A skill's specialities as the best players take them: each option's share of the players seen
 * with the skill (read from their fights: fewer than the 50), the most taken first.
 */
export function specPicks(className: string | null, skill: number): { players: number; options: { option: number; share: number }[] } | null {
  const s = classBuild(className)?.specs.skills[String(skillRoot(skill))]
  return s ? { players: s[0], options: s[1].map(([option, share]) => ({ option, share })).sort((a, b) => b.share - a.share) } : null
}
/** The options to equip with `slots` slots, among those open: the most taken. */
export function specsToTake(className: string | null, skill: number, slots: number, open: (option: number) => boolean): number[] {
  return (specPicks(className, skill)?.options ?? [])
    .filter((o) => open(o.option))
    .slice(0, slots)
    .map((o) => o.option)
}

/** The gear slot a worn slot counts as (the second earring, ring and bracelet with the first). */
function gearSlot(className: string | null, slot: number): GearSlot | null {
  const g = classBuild(className)?.gear
  if (!g) return null
  return g[String(slot)] ?? Object.values(g).find((s) => s.slots.includes(slot)) ?? null
}
/** The share of the best players who carry it at or above which a line or a manastone counts as wanted. */
export const WANTED_SHARE = 0.3
/** For a skill line (an Arcana carries four): half of them. */
export const WANTED_SKILL_SHARE = 0.5
/** The soul binding lines the best players carry on a slot, the most carried first. */
export function slotLines(className: string | null, slot: number): { stat: string; share: number }[] {
  return (gearSlot(className, slot)?.lines ?? []).map(([stat, share]) => ({ stat, share }))
}
/** Their manastones on a slot. */
export function slotStones(className: string | null, slot: number): { stat: string; share: number }[] {
  return (gearSlot(className, slot)?.stones ?? []).map(([stat, share]) => ({ stat, share }))
}
/** Their Theostones on a slot (a weapon's). */
export function slotTheostones(className: string | null, slot: number): { name: string; share: number }[] {
  return (gearSlot(className, slot)?.theostones ?? []).map(([name, share]) => ({ name, share }))
}
/** The skills they have lines on in a slot: for an Arcana, the ones its levels are worth on. */
export function slotSkills(className: string | null, slot: number): { skill: number; share: number }[] {
  return (gearSlot(className, slot)?.skills ?? []).map(([skill, share]) => ({ skill, share }))
}
/** The items they wear in a slot, the most worn first, and the enchantment and amplification most reach. */
export function slotItems(className: string | null, slot: number): { items: { item: number; share: number }[]; enchant: number; amplify: number } | null {
  const s = gearSlot(className, slot)
  return s ? { items: s.items.map(([item, share]) => ({ item, share })), enchant: s.enchant, amplify: s.amplify } : null
}
