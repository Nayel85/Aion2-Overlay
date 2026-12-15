// What each stigma's steps are worth, by class, and the levels to put a profile's stigma points at.
//
// A stigma gains an effect at 5, 10, 15 and 20; its points cost 1 a level to 5, 2 to 10, 4 to 15 and
// 8 to 20 (75 in all; Nayel's profiles spent 255, 249 and 253, as the game's `05 51` says). Not every
// step is worth its points (the owner, 2026-12-15): the class guides say which are (stigmaSteps.json,
// from guidemmo.com's class guides and Inven's class boards, each class's sources listed there).
import table from './stigmaSteps.json' with { type: 'json' }
import { skillName } from './build.ts'
import { skillGuide } from './classBuilds.ts'
import { skillUsage } from './skillTips.ts'

/** A step's worth: 0 nothing, 1 minor, 2 good, 3 key. */
export type StepWorth = 0 | 1 | 2 | 3
interface StigmaEntry {
  steps: Partial<Record<'5' | '10' | '15' | '20', { effect: string; worth: StepWorth }>>
  /** Levels not worth stopping at ("6-19", "1"): the guides' "1 or 5, or straight 20". */
  avoid?: string[]
  /** Its base effect grows every level too (an aura's %, a buff's length): a level between steps is not wasted. */
  scalesPerLevel?: boolean
  note?: string
}
/** A profile's use: its stigmas weigh differently (a Cleric's Light of Protection is for no Chanter; Noble Aura not for healing). */
export type StigmaRole = 'solo' | 'group' | 'tank' | 'heal' | 'pvp'
export const STIGMA_ROLES: StigmaRole[] = ['solo', 'group', 'tank', 'heal', 'pvp']
interface ClassEntry {
  sources: string[]
  stigmas: Record<string, StigmaEntry>
  priority?: string[]
  /** By role, the stigmas it wants more (BOOST) and the ones it does without. */
  roles?: Partial<Record<StigmaRole, { boost: string[]; drop: string[]; note?: string }>>
  /**
   * By role, the order the guides raise them in when points fall short: "Name level" each, "*5" all
   * of them to 5 (Ranger's group: Vaizel's Authority 20, Bow of Blessing 15, Supporting Fire 15...).
   */
  sequences?: Partial<Record<StigmaRole, string[]>>
}
/** Its share of the best players: MetaBot's 5,000 (after the patch), else Shugo.GG's top 50 (16 Nov 2026, before it). */
const shareOf = (className: string | null, skill: number): number =>
  skillUsage(skill)?.share ?? skillGuide(className).find((g) => g.skill === Math.floor(skill / 10_000) * 10_000)?.equipped ?? 0
/** A stigma its profile's role wants: its steps worth this much more. */
const BOOST = 1.5
const DATA = table as unknown as Record<string, ClassEntry>

export const STIGMA_STEPS = [5, 10, 15, 20] as const
export const STIGMA_MAX = 20
/** Stigma slots a profile has (5 since the 25 Nov 2026 patch). */
export const STIGMA_SLOTS = 5
/** A stigma's points to reach a level from 0. */
export const stigmaCost = (level: number): number => {
  let n = 0
  for (let l = 1; l <= level; l++) n += l <= 5 ? 1 : l <= 10 ? 2 : l <= 15 ? 4 : 8
  return n
}

/** A class's guide sources (empty: no guide for it yet). */
export const stigmaSources = (className: string | null): string[] => (className ? (DATA[className]?.sources ?? []) : [])
/** The roles a class's guide weighs its stigmas for (none: one build). */
export const stigmaRoles = (className: string | null): StigmaRole[] => STIGMA_ROLES.filter((r) => !!(className && DATA[className]?.roles?.[r]))

/** A stigma's entry in its class's guide, by its id (matched on its English name). */
function entryOf(className: string | null, skill: number): StigmaEntry | null {
  const c = className ? DATA[className] : undefined
  if (!c) return null
  const name = skillName(skill).toLowerCase()
  return Object.entries(c.stigmas).find(([k]) => k.toLowerCase() === name)?.[1] ?? null
}

/** A stigma's step: its effect and worth (null when its class's guide does not say). */
export function stigmaStep(className: string | null, skill: number, level: number): { effect: string; worth: StepWorth } | null {
  return entryOf(className, skill)?.steps[String(level) as '5'] ?? null
}

/** Whether the guide says not to stop a stigma at a level. */
function avoided(className: string | null, skill: number, level: number): boolean {
  return (entryOf(className, skill)?.avoid ?? []).some((r) => {
    const [a, b] = r.split('-').map(Number)
    return level >= a! && level <= (b ?? a!)
  })
}

/** Its place in its class's order to raise them (lower first; the guide's last + 1 when not listed). */
function rankOf(className: string | null, skill: number): number {
  const order = (className ? DATA[className]?.priority : undefined) ?? []
  const i = order.findIndex((n) => n.toLowerCase() === skillName(skill).toLowerCase())
  return i < 0 ? order.length : i
}

/** A level's worth for a stigma whose effect grows every level: points left over go there, a step being worth far more. */
const PER_LEVEL = 0.05

/**
 * The stigmas to slot in a profile for its role, when it has none: the ones the guides' order for
 * the role raises, in its order, then the ones the role wants and the best players run most (none
 * the role does without).
 */
export function stigmaChoice(className: string | null, role: StigmaRole | null, slots = STIGMA_SLOTS): number[] {
  const c = className ? DATA[className] : undefined
  const pool = skillGuide(className).filter((g) => g.kind === 'stigma')
  if (!c || !pool.length) return []
  const r = role ? c.roles?.[role] : undefined
  const has = (list: string[] | undefined, skill: number): boolean => !!list?.some((n) => n.toLowerCase() === skillName(skill).toLowerCase())
  const byName = (name: string): number | undefined => pool.find((g) => skillName(g.skill).toLowerCase() === name.toLowerCase())?.skill
  const out: number[] = []
  for (const item of (role ? c.sequences?.[role] : undefined) ?? []) {
    const id = byName(item.replace(/ \d+$/, ''))
    if (id !== undefined && !out.includes(id)) out.push(id)
  }
  const rest = pool
    .filter((g) => !out.includes(g.skill) && !has(r?.drop, g.skill))
    .sort((a, b) => (has(r?.boost, b.skill) ? 1 : 0) - (has(r?.boost, a.skill) ? 1 : 0) || shareOf(className, b.skill) - shareOf(className, a.skill))
  return [...out, ...rest.map((g) => g.skill)].slice(0, slots)
}

export interface StigmaPick {
  skill: number
  now: number
  /** The level to put it at. */
  to: number
  /** The steps it reaches there worth something, with their effect. */
  steps: { level: number; effect: string; worth: StepWorth }[]
}
export interface StigmaPlan {
  picks: StigmaPick[]
  budget: number
  spent: number
  /** Points the plan leaves: no step worth anything more within them. */
  left: number
}

/**
 * The levels to put a profile's stigmas at, its points spent the way their steps are worth most:
 * each stigma at a step (1, 5, 10, 15 or 20: between them, points buy nothing), the steps' worth
 * summed, the order the guide raises them in breaking ties. A stigma slotted stays at 1 at least.
 * Null when the class has no guide.
 */
export function stigmaPlan(className: string | null, stigmas: { skill: number; level: number }[], budget: number, role: StigmaRole | null = null): StigmaPlan | null {
  if (!className || !DATA[className] || !stigmas.length) return null
  const levels = [1, ...STIGMA_STEPS]
  const scales = (skill: number): boolean => !!entryOf(className, skill)?.scalesPerLevel
  // Its worth for the profile's role, and as much as the best players of the class run it (the
  // owner, 2026-12-15: they are the ones who know; players around your Combat Power stand for nothing).
  const c = DATA[className]!
  const named = (list: string[] | undefined, skill: number): boolean => !!list?.some((n) => n.toLowerCase() === skillName(skill).toLowerCase())
  const factor = (skill: number): number => {
    const r = role ? c.roles?.[role] : undefined
    const byRole = named(r?.drop, skill) ? 0 : named(r?.boost, skill) ? BOOST : 1
    const share = shareOf(className, skill)
    return byRole * (0.5 + share)
  }
  // A level's worth: its steps' worth summed, a hair for the guide's order so ties go its way.
  const worth = (skill: number, level: number): number =>
    factor(skill) * STIGMA_STEPS.filter((s) => s <= level).reduce((n, s) => n + (stigmaStep(className, skill, s)?.worth ?? 0), 0) +
    (scales(skill) ? PER_LEVEL * level : 0) +
    (level > 1 ? 0.001 * (stigmas.length - rankOf(className, skill)) : 0)
  // The levels it has kept, the points they took buying nothing else (the owner, 2026-12-15: points
  // that free nothing worth having are better left where they are): a hair under the order's.
  const kept = (s: { level: number }, level: number): number => 0.0001 * Math.min(level, s.level)
  // The guides' order for the role first, as far as the points go: a step it cannot pay for, the
  // highest one below it it can (Wave Armor 20 short of points: 15); the knapsack spends what is
  // left on the steps' worth.
  const floor = stigmas.map(() => 1)
  let used = stigmas.length * stigmaCost(1)
  for (const item of (role ? c.sequences?.[role] : undefined) ?? []) {
    const all = item === '*5'
    const m = all ? null : item.match(/^(.+) (\d+)$/)
    const target = all ? 5 : Number(m?.[2])
    for (const want of [target, ...STIGMA_STEPS.filter((l) => l < target).reverse()]) {
      const which = stigmas.map((s, i) => (all || named([m?.[1] ?? ''], s.skill)) && floor[i]! < want ? i : -1).filter((i) => i >= 0)
      const delta = which.reduce((n, i) => n + stigmaCost(want) - stigmaCost(floor[i]!), 0)
      if (!which.length || used + delta > budget) continue
      for (const i of which) floor[i] = want
      used += delta
      break
    }
  }
  // No step worths for the class (Gladiator, Templar, Sorcerer): what is left goes a step at a
  // time, the stigma the most of the best players run first.
  if (!Object.keys(c.stigmas).length) {
    const share = (skill: number): number => shareOf(className, skill)
    const order = stigmas.map((s, i) => i).sort((x, y) => factor(stigmas[y]!.skill) - factor(stigmas[x]!.skill) || share(stigmas[y]!.skill) - share(stigmas[x]!.skill))
    for (let raised = true; raised; ) {
      raised = false
      for (const i of order) {
        const next = STIGMA_STEPS.find((l) => l > floor[i]!)
        if (!next || factor(stigmas[i]!.skill) === 0 || used + stigmaCost(next) - stigmaCost(floor[i]!) > budget) continue
        used += stigmaCost(next) - stigmaCost(floor[i]!)
        floor[i] = next
        raised = true
        break
      }
    }
  }
  // A knapsack over the stigmas: best[points] the most worth, with the levels taken.
  let best = new Map<number, { value: number; picks: number[] }>([[0, { value: 0, picks: [] }]])
  for (const [i, s] of stigmas.entries()) {
    const next = new Map<number, { value: number; picks: number[] }>()
    // The levels worth stopping it at (1 always open: a stigma slotted is at 1 at least).
    const open = (scales(s.skill) ? Array.from({ length: STIGMA_MAX }, (_, k) => k + 1) : [...levels, floor[i]!, s.level])
      .filter((l, k, all) => all.indexOf(l) === k && l >= floor[i]! && (l === floor[i] || l === s.level || l === 1 || !avoided(className, s.skill, l)))
    for (const [spent, b] of best)
      for (const l of open) {
        const cost = spent + stigmaCost(l)
        if (cost > budget) continue
        const value = b.value + worth(s.skill, l) + kept(s, l)
        const had = next.get(cost)
        if (!had || value > had.value) next.set(cost, { value, picks: [...b.picks, l] })
      }
    best = next
  }
  // The most worth; of those, the fewest points (none spent on nothing).
  const [spent, top] = [...best].reduce((a, b) => (b[1].value > a[1].value + 1e-9 || (Math.abs(b[1].value - a[1].value) <= 1e-9 && b[0] < a[0]) ? b : a))
  // Points no step's worth buys (a stigma the guides say nothing of): a step at a time to the ones
  // the role keeps, the most run first, rather than left unspent.
  const chosen = stigmas.map((_, i) => top.picks[i] ?? 1)
  let left = budget - spent
  const byShare = stigmas.map((_, i) => i).filter((i) => factor(stigmas[i]!.skill) > 0).sort((x, y) => shareOf(className, stigmas[y]!.skill) - shareOf(className, stigmas[x]!.skill))
  for (let raised = true; raised; ) {
    raised = false
    for (const i of byShare) {
      const next = STIGMA_STEPS.find((l) => l > chosen[i]!)
      const cost = next ? stigmaCost(next) - stigmaCost(chosen[i]!) : Infinity
      if (cost > left) continue
      chosen[i] = next!
      left -= cost
      raised = true
      break
    }
  }
  const picks = stigmas.map((s, i) => {
    const to = chosen[i]!
    const steps = STIGMA_STEPS.filter((l) => l <= to).flatMap((l) => {
      const st = stigmaStep(className, s.skill, l)
      return st && st.worth > 0 ? [{ level: l, ...st }] : []
    })
    return { skill: s.skill, now: s.level, to, steps }
  })
  return { picks, budget, spent: budget - left, left }
}
