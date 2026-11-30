/**
 * Gathering spots' respawns. The game tells a spot depleted (the engine's `spotGone`, `depleted`: by
 * you or anyone near) and, when one comes into view, when it (re)spawned (`spot`, `created`, the
 * server's clock). So a depleted spot seen again tells its kind's respawn delay (its creation less its
 * depletion); and one whose creation is now, in view, has just come back: told as such a moment.
 * Instances are left out: their spots are created as you enter, not respawned.
 *
 * Kept in the main process (main/gatherRespawn.ts), shown on the maps (lib/gatherables.ts).
 */

export interface SpotAt {
  zone: number
  template: number
  x: number
  y: number
}
/** A spot depleted at `at`, not seen back yet. */
export interface Depleted extends SpotAt {
  at: number
}

export interface RespawnState {
  /** The farthest a spot was seen from you, where you surely were (a gathering): the view range at least. */
  viewSeen?: number
  depleted: Depleted[]
  /** By template: its respawn delays seen (ms), the last DELAYS_KEPT. */
  delays: Record<string, number[]>
}

/**
 * What the maps show: [zone, x, y, depleted at, back from, back by (its kind's delays: null while not
 * known)]; back: [zone, x, y, at].
 */
export interface GatherSpots {
  depleted: [zone: number, x: number, y: number, at: number, from: number | null, by: number | null][]
  back: [zone: number, x: number, y: number, at: number][]
  /** The spots the game shows now (in view), with their resource's name (null: not known). */
  live: [zone: number, x: number, y: number, name: string | null][]
  /** How far the game shows them, as seen (VIEW_RANGE at least). */
  viewRange: number
}

/** The same spot: as near as this (it comes back where it was). */
const SAME_AT = 50
/** Created this recently as it shows: just come back, in view (not one walked up to). */
export const JUST_BACK_MS = 15_000
/** A spot back is told this long. */
export const BACK_SHOWN_MS = 120_000
/** A depletion not seen back after this long is forgotten (respawned meanwhile, out of view). */
export const DEPLETED_KEPT_MS = 12 * 3_600_000
const DELAYS_KEPT = 20
/**
 * Back sooner than this is no respawn: the owner's of 2026-11-30 saw a log spot "back" 3.6 s after it
 * was depleted (the spot replaced as it was emptied, not regrown), the others 33 s to 11 min.
 */
export const MIN_RESPAWN_MS = 60_000

const same = (a: SpotAt, b: SpotAt): boolean => a.zone === b.zone && a.template === b.template && Math.hypot(a.x - b.x, a.y - b.y) < SAME_AT

/**
 * A kind's respawn delay, random (the game says nothing of it, the guides neither): from the shortest
 * seen to the longest but the top fifth. A spot depleted again by someone out of your view between makes
 * a delay seen longer than it is, never shorter: the longest ones are the least sure.
 */
export const respawnDelay = (state: RespawnState, template: number): { from: number; by: number } | null => {
  const d = (state.delays[template] ?? []).filter((v) => v >= MIN_RESPAWN_MS).sort((a, b) => a - b)
  return d.length ? { from: d[0]!, by: d[Math.floor((d.length - 1) * 0.8)]! } : null
}

/** A spot depleted. */
export function spotDepleted(state: RespawnState, spot: SpotAt, now: number): RespawnState {
  const depleted = state.depleted.filter((d) => !same(d, spot) && now - d.at < DEPLETED_KEPT_MS)
  return { ...state, depleted: [...depleted, { ...spot, at: now }] }
}

/**
 * A spot in view, (re)spawned at `created`: no longer depleted; its kind's delay learnt if it was;
 * `back` if it has just come back.
 */
export function spotSeen(state: RespawnState, spot: SpotAt, created: number | null, now: number): { state: RespawnState; back: boolean } {
  const was = state.depleted.find((d) => same(d, spot))
  // Back right after it was depleted: no respawn, still depleted.
  if (was && created !== null && created > was.at && created - was.at < MIN_RESPAWN_MS) return { state, back: false }
  const back = created !== null && now - created < JUST_BACK_MS && created <= now + 5_000
  if (!was) return { state, back }
  let delays = state.delays
  if (created !== null && created > was.at) {
    delays = { ...delays, [spot.template]: [...(delays[spot.template] ?? []), created - was.at].slice(-DELAYS_KEPT) }
  } else if (created !== null) {
    // Seen with its creation before the depletion: the depletion was not this one's.
    return { state, back: false }
  }
  return { state: { delays, depleted: state.depleted.filter((d) => d !== was) }, back }
}

/** What the maps show now: the depleted spots (each with when it should be back), the spots just back. */
export function shownSpots(state: RespawnState, back: (SpotAt & { at: number })[], now: number): Pick<GatherSpots, 'depleted' | 'back'> {
  return {
    depleted: state.depleted.flatMap((d): GatherSpots['depleted'] => {
      const delay = respawnDelay(state, d.template)
      // Its time come: back by now, out of view; no more shown as depleted.
      if (delay && d.at + delay.by <= now) return []
      return [[d.zone, d.x, d.y, d.at, delay && d.at + delay.from, delay && d.at + delay.by]]
    }),
    back: back.filter((b) => now - b.at < BACK_SHOWN_MS).map((b) => [b.zone, b.x, b.y, b.at]),
  }
}
