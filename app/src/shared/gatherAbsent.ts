/**
 * The gathering map's points that are not there. The game shows every spot near you (your captures: none
 * went out of view nearer than 3820 units), so a point near you with no spot at it is not there now:
 * depleted, or not a spot at all. Seen so on three visits a while apart (a depleted spot back between),
 * and never seen there, it is taken for none and left off the maps; a spot seen there later brings it back.
 * Only in a zone whose points are fitted (shared/gatherFit.ts): elsewhere they are off by hundreds.
 *
 * Kept in the main process (main/gatherMap.ts), applied with the fit by `fixMap`.
 */

/** How far the game shows the spots around you: none went out of view nearer (the minimap's view circle). */
export const VIEW_RANGE = 3_800
/** A point this near you is in view, surely (spots went out of view from 3820). */
export const CHECK_RANGE = 2_500
/** A spot this near a point (fitted, ~1 unit off): it is there. */
export const PRESENT_AT = 300
/** Visits closer than this are one (the same spot depleted for both). */
export const VISIT_GAP_MS = 15 * 60_000
/** Missed on this many visits, never seen: not there. */
export const ABSENT_AFTER = 3

/** A map point by its raw place (as imported): "zone|name|x|y". */
export const pointKey = (zone: string | number, name: string, x: number, y: number): string => `${zone}|${name}|${x}|${y}`

/** Each point checked: seen there (a spot), or the visits it was missed on. */
export type PointChecks = Record<string, { seen?: true; misses?: number[] }>

/** A map point: its key, and where it is once fitted. */
export interface CheckedPoint {
  key: string
  x: number
  y: number
}

/**
 * You at `position` with `spots` in view: each point in range seen, or missed on this visit. The same
 * object back when nothing changed.
 */
export function checkView(checks: PointChecks, points: CheckedPoint[], position: [number, number], spots: [number, number][], now: number): PointChecks {
  let next: PointChecks | null = null
  for (const p of points) {
    if (Math.hypot(p.x - position[0], p.y - position[1]) > CHECK_RANGE) continue
    const was = checks[p.key]
    const there = spots.some(([x, y]) => Math.hypot(x - p.x, y - p.y) < PRESENT_AT)
    if (there) {
      if (!was?.seen) (next ??= { ...checks })[p.key] = { seen: true }
      continue
    }
    if (was?.seen) continue
    const misses = was?.misses ?? []
    if (misses.length && now - misses[misses.length - 1]! < VISIT_GAP_MS) continue
    ;(next ??= { ...checks })[p.key] = { misses: [...misses, now].slice(-ABSENT_AFTER) }
  }
  return next ?? checks
}

/** Not there: missed on enough visits, never seen. */
export const absent = (c: PointChecks[string] | undefined): boolean => !c?.seen && (c?.misses?.length ?? 0) >= ABSENT_AFTER
