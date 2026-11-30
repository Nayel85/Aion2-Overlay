// The gathering map, corrected by the spots the game shows (shared/gatherFit.ts): each spot in view
// (the engine's `spot`) kept in userData/gather-seen.json as [template, x, y] by zone, its resource told
// by its kind (main/gather.ts: learnt from gatherings, or voted by the map). Each zone's fit and the
// spots the map lacks are told to the windows (`gather:fixes`) and read here for the votes.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { broadcast } from './broadcast.ts'
import { dataFile } from './dataFile.ts'
import { log } from './tracker.ts'
import { FITS_SEED, fitZone, fixMap, type GatherFixes, type NamedPoint } from '../shared/gatherFit.ts'

/** The same spot seen again: as near as this (it comes back where it was). */
const SAME_AT = 50

type MapData = { types: { name: string; zones: Record<string, [number, number][]> }[] }
type Seen = Record<string, [template: number, x: number, y: number][]>

const file = dataFile('gather-seen.json', 3000)
let seen: Seen | null = null
let map: MapData | null = null
let fixes: GatherFixes | null = null
let flat: [string, number, number, number][] | null = null
/** A spot's kind -> its resource's name, when known (main/gather.ts). */
let nameOf: (template: number) => string | null = () => null

function all(): Seen {
  seen ??= (file.read() as Seen | null) ?? {}
  return seen
}

/** The map as imported (maps/gatherables.json), read once. */
function rawMap(): MapData {
  if (map) return map
  try {
    map = JSON.parse(readFileSync(join(__dirname, '../renderer/maps/gatherables.json'), 'utf8')) as MapData
  } catch (e) {
    log(`gathering map: not read (${String(e)})`)
    map = { types: [] }
  }
  return map
}

function compute(): GatherFixes {
  const next: GatherFixes = { fits: { ...FITS_SEED }, seen: {} }
  for (const [zone, list] of Object.entries(all())) {
    const named = list.flatMap(([t, x, y]): NamedPoint[] => {
      const name = nameOf(t)
      return name ? [[name, x, y]] : []
    })
    if (!named.length) continue
    next.seen[zone] = named
    const points = rawMap().types.flatMap((t) => (t.zones[zone] ?? []).map(([x, y]): NamedPoint => [t.name, x, y]))
    const fit = fitZone(points, named)
    if (fit) next.fits[zone] = fit
  }
  return next
}

export const gatherMap = {
  /** Where each spot's resource comes from; read again as kinds are learnt (`changed`). */
  start(names: (template: number) => string | null): void {
    nameOf = names
  },
  fixes(): GatherFixes {
    fixes ??= compute()
    return fixes
  },
  /** The map's points corrected, flat: [name, zone, x, y]. */
  points(): [string, number, number, number][] {
    flat ??= fixMap(rawMap(), gatherMap.fixes()).types.flatMap((t) =>
      Object.entries(t.zones).flatMap(([zone, list]) => list.map(([x, y]): [string, number, number, number] => [t.name, Number(zone), x, y])),
    )
    return flat
  },
  /** A spot in view: kept if new. */
  spot(template: number, world: number, x: number, y: number): void {
    const list = (all()[world] ??= [])
    if (list.some(([t, sx, sy]) => t === template && Math.hypot(sx - x, sy - y) < SAME_AT)) return
    list.push([template, x, y])
    file.save(() => all())
    gatherMap.changed()
  },
  /** Something it reads changed (a spot, a kind learnt): computed again and told. */
  changed(): void {
    const before = fixes
    fixes = compute()
    if (JSON.stringify(before) === JSON.stringify(fixes)) return
    flat = null
    const fitted = Object.keys(fixes.fits).filter((z) => !before?.fits[z])
    if (fitted.length) log(`gathering map: zone ${fitted.join(', ')} fitted on the spots seen`)
    broadcast('gather:fixes', fixes)
  },
}
