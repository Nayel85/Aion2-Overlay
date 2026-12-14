/**
 * What a character's boss fights say of its Critical Hit and Accuracy (main/combatProfile.ts): the
 * crit rate of its plain skills, the share of its damage Critical Hit can still raise, how often it
 * is parried or blocked. The game caps the crit rate at 50%, less the target's Critical Hit Resist
 * (its tooltip): a character critting 50% on bosses gains little from more; one never parried or
 * blocked gains nothing from more Accuracy. Out of stagger (a broken boss takes only crits 5 s), Nayel
 * 30% on bosses (50% on the training dummy: their resist), Nayoul and Nayell 48-49% (14 days to
 * 2026-12-13); none of them parried 1% of the time.
 */
import CRIT_SPECS from './critSpecs.json' with { type: 'json' }

export interface CombatProfile {
  /** Boss fights of the last PROFILE_DAYS read. */
  fights: number
  /** Hits of its plain skills: the crit rate's sample. */
  hits: number
  /** The crit rate of its plain skills (no speciality making them crit, no DoT); null with too few hits. */
  critRate: number | null
  /** The share of its damage Critical Hit can raise: not a DoT, not a skill that always crits. */
  critShare: number | null
  /** How often its hits were parried or blocked; null with too few hits. */
  parried: number | null
}

export const PROFILE_DAYS = 14
/** Fewer hits than this tell nothing. */
export const PROFILE_MIN_HITS = 500

/** The specialities making a skill crit ('always') or crit more ('more'): [skill root, kind, the other skill made to crit]. */
export const CRIT_SPEC = CRIT_SPECS as unknown as Record<string, [skill: number, kind: 'always' | 'more', other?: string]>

/** The game's crit rate cap. */
export const CRIT_CAP = 0.5
/**
 * Under this crit rate on bosses, Critical Hit counts in full; from CRIT_AT_CAP, CRIT_CAPPED of it.
 * The cap is 50% less the boss's resist: Nayoul and Nayell sit at 48-49% out of stagger on the
 * same bosses, raising their Critical Hit or not.
 */
const CRIT_FULL_UNDER = 0.4
const CRIT_AT_CAP = 0.47
const CRIT_CAPPED = 0.2
/** Parried or blocked less than this: Accuracy counts ACCURACY_USELESS of itself in PvE. */
const PARRIED_UNDER = 0.01
const ACCURACY_USELESS = 0.2

/** What Critical Hit is worth to the character in PvE, against its full worth: how far under the cap, on the damage it can raise. */
export function critFactor(p: CombatProfile | null): number {
  if (!p || p.critRate === null) return 1
  const room = p.critRate <= CRIT_FULL_UNDER ? 1 : p.critRate >= CRIT_AT_CAP ? CRIT_CAPPED : 1 - ((p.critRate - CRIT_FULL_UNDER) / (CRIT_AT_CAP - CRIT_FULL_UNDER)) * (1 - CRIT_CAPPED)
  return room * (p.critShare ?? 1)
}

/** What Accuracy is worth to the character in PvE, against its full worth. */
export const accuracyFactor = (p: CombatProfile | null): number => (p && p.parried !== null && p.parried < PARRIED_UNDER ? ACCURACY_USELESS : 1)

/** What the profile says, for a line under the advice: null when its fights tell nothing. */
export function profileSummary(p: CombatProfile | null): { crit: number | null; critCounts: number; parried: number | null; accuracyCounts: number } | null {
  if (!p || (p.critRate === null && p.parried === null)) return null
  return { crit: p.critRate, critCounts: critFactor(p), parried: p.parried, accuracyCounts: accuracyFactor(p) }
}

/** The gear and manastone stats (shugo's names) not worth taking for the character in PvE: crit at the cap, Accuracy never needed. */
export function uselessStats(p: CombatProfile | null): Set<string> {
  const out = new Set<string>()
  if (critFactor(p) < 0.5) out.add('critical')
  if (accuracyFactor(p) < 1) (out.add('accuracy'), out.add('weaponaccuracy'))
  return out
}
