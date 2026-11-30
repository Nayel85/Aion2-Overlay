// Gathering spots' respawns (shared/gatherRespawn.ts): each spot depleted near you, each one seen back
// (the objects in view: main/inView.ts), and the respawn delays learnt from them, kept in
// userData/gather-respawn.json. Told to the maps (`gather:spots`) as they change, and every 30 s (a
// depleted spot's time come, a spot back no more new).
import { broadcast } from './broadcast.ts'
import { dataFile } from './dataFile.ts'
import { log, tracker } from './tracker.ts'
import { pveInstance } from '../shared/sessions.ts'
import { BACK_SHOWN_MS, shownSpots, spotDepleted, spotSeen, respawnDelay, type GatherSpots, type RespawnState, type SpotAt } from '../shared/gatherRespawn.ts'

const file = dataFile('gather-respawn.json', 3000)
let state: RespawnState = { depleted: [], delays: {} }
/** The spots seen back lately (BACK_SHOWN_MS). */
let back: (SpotAt & { at: number })[] = []
let shown = ''

function tell(): void {
  const spots = gatherRespawn.spots()
  const json = JSON.stringify(spots)
  if (json === shown) return
  shown = json
  broadcast('gather:spots', spots)
}

export const gatherRespawn = {
  spots: (): GatherSpots => shownSpots(state, back, Date.now()),
}

export function startGatherRespawn(): void {
  const saved = file.read() as RespawnState | null
  if (saved && Array.isArray(saved.depleted) && saved.delays) state = saved
  const keep = (next: RespawnState): void => {
    state = next
    file.save(() => state)
  }
  tracker.onEvent('objectOut', (ev) => {
    if (ev.kind !== 'spot' || !ev.used || ev.world === null || pveInstance(ev.world)) return
    keep(spotDepleted(state, { zone: ev.world, template: ev.template, x: ev.position[0], y: ev.position[1] }, Date.now()))
    tell()
  })
  tracker.onEvent('objectIn', (ev) => {
    if (ev.kind !== 'spot' || ev.world === null || pveInstance(ev.world)) return
    const spot = { zone: ev.world, template: ev.template, x: ev.position[0], y: ev.position[1] }
    const now = Date.now()
    const before = respawnDelay(state, ev.template)
    const seen = spotSeen(state, spot, ev.createdAt ?? null, now)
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
