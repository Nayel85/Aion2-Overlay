// A skill's id: its family (`14080000`, Burst Arrow) and a variant in its last four digits (a
// speciality's option, `14080030`; a chain's step). The sheet, the cards and the guides name a skill
// by its family.

/** A skill's family id: its variant's digits dropped. */
export const skillRoot = (id: number): number => Math.floor(id / 10_000) * 10_000
/** A family id itself, not one of its variants. */
export const isSkillRoot = (id: number): boolean => id % 10_000 === 0
/** Each skill's level by its family (the highest any of its variants is at). */
export function levelsByRoot(list: { skill: number; level: number }[]): Map<number, number> {
  const by = new Map<number, number>()
  for (const s of list) by.set(skillRoot(s.skill), Math.max(by.get(skillRoot(s.skill)) ?? 0, s.level))
  return by
}
