// The objects in view the overlay follows, one list for all (shared/tracker.ts `InView`): the Hidden
// Cubes and the gathering spots, as the engine tells each one coming and going (`objectIn`,
// `objectOut`, `objects`). And how far the game shows them: the farthest one seen from where you surely
// were (`objectsInView`, a gathering's place), kept in userData/view-range.json. Told to the windows
// (`tracker:inView`): the cubes and the gathering spots are its two kinds.
import { broadcast } from './broadcast.ts'
import { dataFile } from './dataFile.ts'
import { log, tracker } from './tracker.ts'
import { gatherMap } from './gatherMap.ts'
import { VIEW_RANGE, type InView, type InViewObject } from '../shared/tracker.ts'
import type { EngineEvents } from './engineEvents.ts'

/** Seen farther than this is no view (a misplaced position): left out. */
const VIEW_MAX = 20_000

const rangeFile = dataFile('view-range.json')
const ringsFile = dataFile('view-rings.json')
const objects = new Map<number, InViewObject>()
let seen = 0
let rings: number[] = []

function tell(): void {
  broadcast('tracker:inView', inView.get())
}

/** An object as the engine tells it, kept: when first heard of (the same one again keeps it), its zone, its resource. */
function keep(o: EngineEvents['objectIn'], zone: number | null): InViewObject {
  const name = o.kind === 'spot' && zone !== null ? gatherMap.nameAt(o.template, zone, o.position[0], o.position[1]) : null
  return { id: o.id, kind: o.kind, template: o.template, zone, position: o.position, height: o.height, createdAt: o.createdAt ?? null, seenAt: objects.get(o.id)?.seenAt ?? Date.now(), name }
}

export const inView = {
  get: (): InView => ({ objects: [...objects.values()], viewRange: Math.max(VIEW_RANGE, seen), rings }),
  /** The game's minimap's rings as measured (game units): kept, and told to the maps when they changed. */
  setRings(next: number[]): void {
    const clean = next.filter((r) => Number.isFinite(r) && r > 500 && r < VIEW_MAX).map(Math.round).sort((a, b) => a - b).slice(0, 2)
    if (clean.length === rings.length && clean.every((r, i) => Math.abs(r - rings[i]!) < r * 0.02)) return
    rings = clean
    ringsFile.save(() => ({ rings }))
    log(`in view: the minimap's rings at ${rings.join(' and ')} units`)
    tell()
  },
}

export function startInView(): void {
  seen = (rangeFile.read() as { seen?: number } | null)?.seen ?? 0
  rings = (ringsFile.read() as { rings?: number[] } | null)?.rings ?? []
  // A (re)started engine knows none in view.
  tracker.onEvent('ready', () => {
    objects.clear()
    tell()
  })
  // All of them (a snapshot), or none (another zone).
  tracker.onEvent('objects', (ev) => {
    const zone = tracker.nearby().world
    const next = (ev.objects ?? []).map((o) => keep({ ...o, world: zone }, zone))
    objects.clear()
    for (const o of next) objects.set(o.id, o)
    tell()
  })
  tracker.onEvent('objectIn', (ev) => {
    // Another zone: the last one's are not in view any more.
    for (const [id, o] of objects) if (o.zone !== ev.world) objects.delete(id)
    if (ev.kind === 'cube' && !objects.has(ev.id)) log(`hidden cube ${ev.id} (template ${ev.template}) at ${ev.position.join(', ')}`)
    objects.set(ev.id, keep(ev, ev.world))
    tell()
  })
  tracker.onEvent('objectOut', (ev) => {
    if (objects.delete(ev.id)) tell()
  })
  // Where you surely are: the farthest object in view, the view range at least.
  tracker.onEvent('objectsInView', (ev) => {
    const far = Math.max(0, ...(ev.objects ?? []).map((o) => Math.hypot(o.position[0] - ev.position[0], o.position[1] - ev.position[1])))
    if (far <= seen || far > VIEW_MAX) return
    seen = Math.round(far)
    rangeFile.save(() => ({ seen }))
    log(`in view: an object ${seen} units away (the view range at least)`)
    tell()
  })
}
