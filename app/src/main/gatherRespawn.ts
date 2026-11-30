// Gathering spots' respawns (shared/gatherRespawn.ts): each spot depleted near you, each one seen back,
// and the respawn delays learnt from them, kept in userData/gather-respawn.json. And the spots the game
// shows now (in view: the maps' sure ones), and how far it shows them (the farthest seen from where you
// surely were). Told to the maps (`gather:spots`) as they change, and every 30 s (a depleted spot's time
// come, a spot back no more new).
import { broadcast } from './broadcast.ts'
import { dataFile } from './dataFile.ts'
import { log, tracker } from './tracker.ts'
import { pveInstance } from '../shared/sessions.ts'
import { VIEW_RANGE } from '../shared/gatherAbsent.ts'
import { gatherMap } from './gatherMap.ts'
import { BACK_SHOWN_MS, shownSpots, spotDepleted, spotSeen, respawnDelay, type GatherSpots, type RespawnState, type SpotAt } from '../shared/gatherRespawn.ts'

const file = dataFile('gather-respawn.json', 3000)
let state: RespawnState = { depleted: [], delays: {} }
/** The spots seen back lately (BACK_SHOWN_MS). */
let back: (SpotAt & { at: number })[] = []
/** The spots in view now, by object (the engine's ids), with their resource. */
const live = new Map<number, SpotAt & { name: string | null }>()
let shown = ''
/** The range seen beyond this is no view (a misplaced position): left out. */
const VIEW_MAX = 20_000

function tell(): void {
  const spots = gatherRespawn.spots()
  const json = JSON.stringify(spots)
  if (json === shown) return
  shown = json
  broadcast('gather:spots', spots)
}

export const gatherRespawn = {
  spots: (): GatherSpots => ({
    ...shownSpots(state, back, Date.now()),
    live: [...live.values()].map((s): GatherSpots['live'][number] => [s.zone, s.x, s.y, s.name]),
    viewRange: Math.max(VIEW_RANGE, state.viewSeen ?? 0),
  }),
}

export function startGatherRespawn(): void {
  const saved = file.read() as RespawnState | null
  if (saved && Array.isArray(saved.depleted) && saved.delays) state = saved
  const keep = (next: RespawnState): void => {
    state = next
    file.save(() => state)
  }
  // A (re)started engine knows none in view.
  tracker.onEvent('ready', () => {
    live.clear()
    tell()
  })
  // Where you surely are: the farthest spot in view, the view range at least.
  tracker.onEvent('spotsInView', (ev) => {
    const far = Math.max(0, ...(ev.spots ?? []).map(([x, y]) => Math.hypot(x - ev.position[0], y - ev.position[1])))
    if (far <= (state.viewSeen ?? 0) || far > VIEW_MAX) return
    keep({ ...state, viewSeen: Math.round(far) })
    log(`gathering spots: seen ${Math.round(far)} units away (the view range at least)`)
    tell()
  })
  tracker.onEvent('spotGone', (ev) => {
    if (ev.id != null) live.delete(ev.id)
    if (!ev.depleted || ev.world === null || pveInstance(ev.world)) return
    keep(spotDepleted(state, { zone: ev.world, template: ev.template, x: ev.position[0], y: ev.position[1] }, Date.now()))
    tell()
  })
  tracker.onEvent('spot', (ev) => {
    if (ev.world === null) return
    const spot = { zone: ev.world, template: ev.template, x: ev.position[0], y: ev.position[1] }
    if (ev.id != null) {
      // Another zone: the last one's spots are not in view any more.
      for (const [id, s] of live) if (s.zone !== spot.zone) live.delete(id)
      live.set(ev.id, { ...spot, name: gatherMap.nameAt(spot.template, spot.zone, spot.x, spot.y) })
    }
    if (pveInstance(ev.world)) return tell()
    const now = Date.now()
    const before = respawnDelay(state, ev.template)
    const seen = spotSeen(state, spot, ev.created ?? null, now)
    if (seen.state !== state) {
      keep(seen.state)
      const delay = respawnDelay(state, ev.template)
      if (JSON.stringify(delay) !== JSON.stringify(before)) log(`gathering spot ${ev.template}: respawns in ${Math.round((delay?.from ?? 0) / 1000)} to ${Math.round((delay?.by ?? 0) / 1000)} s (${state.delays[ev.template]?.length} seen)`)
    }
    if (seen.back) {
      back = [...back.filter((b) => now - b.at < BACK_SHOWN_MS), { ...spot, at: now }]
      log(`gathering spot ${ev.template} back at ${spot.x}, ${spot.y}`)
    }
    tell()
  })
  setInterval(tell, 30_000)
}
