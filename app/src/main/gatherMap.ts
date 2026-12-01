// The gathering map, corrected by the spots the game shows (shared/gatherFit.ts): each spot in view
// (the engine's `spot`) kept in userData/gather-seen.json as [template, x, y] by zone, its resource told
// by its kind (main/gather.ts: learnt from gatherings, or voted by the map). Each zone's fit and the
// spots the map lacks are told to the windows (`gather:fixes`) and read here for the votes. And the
// points not there (shared/gatherAbsent.ts), from the spots in view where you are (the engine's
// `objectsInView`), each point's checks kept in userData/gather-checks.json.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { broadcast } from './broadcast.ts'
import { dataFile } from './dataFile.ts'
import { log } from './tracker.ts'
import { applyFit, FITS_SEED, fitZone, fixMap, type GatherFixes, type NamedPoint } from '../shared/gatherFit.ts'
import { absent, checkView, pointKey, type CheckedPoint, type PointChecks } from '../shared/gatherAbsent.ts'

/** The same spot seen again: as near as this (it comes back where it was). */
const SAME_AT = 50

type MapData = { types: { name: string; zones: Record<string, [number, number][]> }[] }
type Seen = Record<string, [template: number, x: number, y: number][]>

const file = dataFile('gather-seen.json', 3000)
const checksFile = dataFile('gather-checks.json', 5000)
let seen: Seen | null = null
let checks: PointChecks | null = null
/** Each zone's points, fitted, for the checks (none in a zone not fitted). */
const zonePoints = new Map<number, CheckedPoint[]>()
let map: MapData | null = null
let fixes: GatherFixes | null = null
let flat: [string, number, number, number][] | null = null
/** A spot's kind -> its resource's name, when known (main/gather.ts). */
let nameOf: (template: number) => string | null = () => null

function all(): Seen {
  seen ??= (file.read() as Seen | null) ?? {}
  return seen
}
function allChecks(): PointChecks {
  checks ??= (checksFile.read() as PointChecks | null) ?? {}
  return checks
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
  const next: GatherFixes = { fits: { ...FITS_SEED }, seen: {}, absent: Object.keys(allChecks()).filter((k) => absent(allChecks()[k])) }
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
  /** Where you surely are, and the spots in view there: the points near you checked. */
  view(world: number, position: [number, number], spots: [number, number][]): void {
    let points = zonePoints.get(world)
    if (!points) {
      const fit = gatherMap.fixes().fits[world]
      points = fit
        ? rawMap().types.flatMap((t) => (t.zones[world] ?? []).map(([x, y]): CheckedPoint => {
            const [fx, fy] = applyFit(fit, x, y)
            return { key: pointKey(world, t.name, x, y), x: fx, y: fy }
          }))
        : []
      zonePoints.set(world, points)
    }
    const before = allChecks()
    const next = checkView(before, points, position, spots, Date.now())
    if (next === before) return
    checks = next
    checksFile.save(() => allChecks())
    const gone = Object.keys(next).filter((k) => absent(next[k]) && !absent(before[k]))
    const back = Object.keys(next).filter((k) => !absent(next[k]) && absent(before[k]))
    if (gone.length || back.length) {
      log(`gathering map: ${gone.length} point(s) not there (${gone.join(', ')}), ${back.length} back`)
      gatherMap.changed()
    }
  },
  /** A spot's resource: its kind's, else the nearest point's of the map (its kind not known yet). */
  nameAt(template: number, zone: number, x: number, y: number): string | null {
    const known = nameOf(template)
    if (known) return known
    let best: [string, number] | null = null
    for (const [name, z, px, py] of gatherMap.points()) {
      if (z !== zone) continue
      const d = Math.hypot(px - x, py - y)
      if (d < 800 && (!best || d < best[1])) best = [name, d]
    }
    return best?.[0] ?? null
  },
  /** Every spot seen, by zone: [kind, x, y]. */
  seen: (): [number, number, number, number][] => Object.entries(all()).flatMap(([zone, list]) => list.map(([t, x, y]): [number, number, number, number] => [t, Number(zone), x, y])),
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
    zonePoints.clear()
    const fitted = Object.keys(fixes.fits).filter((z) => !before?.fits[z])
    if (fitted.length) log(`gathering map: zone ${fitted.join(', ')} fitted on the spots seen`)
    broadcast('gather:fixes', fixes)
  },
}
