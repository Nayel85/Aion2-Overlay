// Where a profile's skill points (actives and passives) should go.
//
// A skill's base level is bought with points up to 10: 1 a level to 4, 2 to 7, 4 to 10 (21 for 10;
// Nayel's three profiles, 17 skills at 10, 2 at 8 and 3 at 1, spend exactly their 383, the game's
// `05 51`; Defiance raised 1 to 8 one level at a time: +1 +1 +1 +2 +2 +2 +4). The rest of a skill's
// level comes from the Daevanion boards, the Arcana and the gear (a guide's "base 10 + Daevanion 4 +
// Arcanas 4 + rings 2"). A skill wants the level its build raises it to (classBuilds' target): its
// points no further than what reaches it with the rest.
import { skillGuide } from './classBuilds.ts'

export const SKILL_BASE_MAX = 10
/** The skill points every character has at level 45 (the owner, 2026-12-15: no progression on them; Nayel's three profiles, 383). */
export const SKILL_POINTS = 383
/** A skill's points to reach a base level from 1 (level 1 comes free). */
export const skillCost = (base: number): number => {
  let n = 0
  for (let l = 2; l <= base; l++) n += l <= 4 ? 1 : l <= 7 ? 2 : 4
  return n
}

export interface SkillPointPick {
  skill: number
  kind: 'active' | 'passive'
  /** Its base level now, and its level with the boards', cards' and gear's. */
  base: number
  level: number
  /** The level its build raises it to (0: not raised). */
  target: number
  /** The base level to put it at, and the points that moves (+ more, - given back). */
  to: number
  delta: number
}
export interface SkillPointPlan {
  picks: SkillPointPick[]
  budget: number
  spent: number
}

/**
 * Each active's and passive's base level for its build's target: as much as reaches it with the
 * levels the boards, cards and gear give (no more: those over it are given back), at most 10. With
 * points left, the skills the most of the best players run go further toward 10; short of points,
 * the ones they run least give way first.
 */
export function skillPointPlan(className: string | null, skills: { skill: number; level: number; baseLevel: number }[], budget: number): SkillPointPlan | null {
  const guide = skillGuide(className).filter((g) => g.kind !== 'stigma')
  if (!guide.length) return null
  const rows = guide.flatMap((g) => {
    const s = skills.find((x) => x.skill === g.skill)
    if (!s) return []
    const extra = Math.max(0, s.level - s.baseLevel)
    const want = g.target === 0 ? 1 : Math.min(SKILL_BASE_MAX, Math.max(1, g.target - extra))
    return [{ g, s, want }]
  })
  // The most run first (a passive counts as always on): who gets points left and keeps them when short.
  const used = (r: (typeof rows)[number]): number => (r.g.kind === 'passive' ? 1 : r.g.equipped)
  rows.sort((a, b) => used(b) - used(a) || a.g.rank - b.g.rank)
  let spent = rows.reduce((n, r) => n + skillCost(r.want), 0)
  // Short: the least run give levels back, one at a time, down to 1.
  for (let i = rows.length - 1; spent > budget && i >= 0; i--)
    while (spent > budget && rows[i]!.want > 1) {
      spent -= skillCost(rows[i]!.want) - skillCost(rows[i]!.want - 1)
      rows[i]!.want--
    }
  // Left over: toward 10, the most run first: the skills raised to 20 first (their levels past it
  // still count), then the others, a margin for a card or a node taken off later (the boards and
  // cards come and go, the points stay).
  for (const r of [...rows.filter((x) => x.g.target >= 20), ...rows.filter((x) => x.g.target > 0 && x.g.target < 20)]) {
    while (r.want < SKILL_BASE_MAX && spent + skillCost(r.want + 1) - skillCost(r.want) <= budget) {
      spent += skillCost(r.want + 1) - skillCost(r.want)
      r.want++
    }
  }
  const picks = rows.map(({ g, s, want }) => ({
    skill: g.skill,
    kind: g.kind as 'active' | 'passive',
    base: s.baseLevel,
    level: s.level,
    target: g.target,
    to: want,
    delta: skillCost(want) - skillCost(s.baseLevel),
  }))
  return { picks, budget, spent }
}
