/**
 * How an enemy compares with you: their combat power against yours (it sums up gear, stats and the
 * rest), their gear score against yours when either combat power is not known. As a colour, from an
 * easy kill (green) through even (yellow) to out of reach (bright red): the enemies' lists and pins.
 */

export interface Strength {
  combatPower?: number | null
  gearScore?: number | null
}

/** Their strength over yours (1 even); null when neither is known on both sides. */
export function oddsRatio(enemy: Strength, you: Strength): number | null {
  if (enemy.combatPower && you.combatPower) return enemy.combatPower / you.combatPower
  if (enemy.gearScore && you.gearScore) return enemy.gearScore / you.gearScore
  return null
}

/** The colours along the ratio: easy at 0.75 or less, even at 1, out of reach at 1.3 or more. */
const STOPS: [number, [number, number, number]][] = [
  [0.75, [34, 197, 94]],
  [0.9, [163, 230, 53]],
  [1, [250, 204, 21]],
  [1.15, [251, 146, 60]],
  [1.3, [239, 68, 68]],
]

/** The ratio's colour (`rgb(...)`), the stops' blended between them. */
export function oddsColor(ratio: number): string {
  const [first] = STOPS[0]!
  const [last] = STOPS[STOPS.length - 1]!
  const r = Math.min(last, Math.max(first, ratio))
  const i = Math.max(0, STOPS.findIndex(([at]) => at >= r) - 1)
  const [a, ca] = STOPS[i]!
  const [b, cb] = STOPS[Math.min(i + 1, STOPS.length - 1)]!
  const k = b === a ? 0 : (r - a) / (b - a)
  const c = ca.map((v, j) => Math.round(v + (cb[j]! - v) * k))
  return `rgb(${c[0]}, ${c[1]}, ${c[2]})`
}

/** In words, for the hover: how much stronger or weaker than you. */
export function oddsWords(ratio: number): string {
  const pct = Math.round((ratio - 1) * 100)
  return pct === 0 ? 'as strong as you' : pct > 0 ? `${pct}% stronger than you` : `${-pct}% weaker than you`
}
