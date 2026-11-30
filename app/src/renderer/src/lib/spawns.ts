/**
 * Where each pet's souls drop: the monsters that drop them, their level, and their spawn points,
 * with the zone maps to draw them on. A questlog.gg snapshot (scripts/fetch-spawns.mjs, then
 * scripts/shrink-maps.py), loaded on first use: it is only needed when a pet's map is opened.
 */
import { computed, ref, shallowRef, watch, type ComputedRef } from 'vue'
import type { Nearby } from '@shared/tracker.ts'
import { ZONES } from '@shared/zones.ts'

export interface World {
  name: string
  group: string
  key: string
  /** [x0, y0, nx, ny, size]: the zone spans x0..x0+nx*size and y0..y0+ny*size. */
  sectors: [number, number, number, number, number]
}

export interface DropperWorld {
  world: number
  /** The named region most of its spawns are in. */
  area: string | null
  points: [number, number][]
}

export interface Dropper {
  /** The monster's code: the same as the tracker reads from spawn records. */
  npc: number
  name: string
  level: number
  chance: number
  worlds: DropperWorld[]
}

export interface SpawnData {
  source: string
  fetched: string
  worlds: Record<string, World>
  pets: Record<string, Dropper[]>
}

let loading: Promise<SpawnData> | null = null

export function loadSpawns(): Promise<SpawnData> {
  loading ??= fetch('maps/spawns.json').then((r) => {
    if (!r.ok) throw new Error(`maps/spawns.json: HTTP ${r.status}`)
    return r.json() as Promise<SpawnData>
  })
  return loading
}

/** Relative, so it resolves next to index.html from the dev server and from file:// alike. */
export const mapImage = (w: World): string => `maps/${w.key}.webp`

/**
 * A spawn's place on the zone image, 0..1 from the top left: questlog.gg's map client's (its world's
 * game bounds x0..x0+nx*size and -y0..-(y0+ny*size) over the image), y stored negated. The open world's
 * zones are centred on 0, where 1 + (y0 - y)/(ny*size) said the same; the instances are not (Krao Cave).
 */
export function project(w: World, [x, y]: [number, number]): [number, number] {
  const [x0, y0, nx, ny, size] = w.sectors
  return [(x - x0) / (nx * size), -(y + y0) / (ny * size)]
}

/** The place at a point of the zone's map (0..1 across and down): `project` undone. */
export function unproject(w: World, [u, v]: [number, number]): [number, number] {
  const [x0, y0, nx, ny, size] = w.sectors
  return [x0 + u * nx * size, -v * ny * size - y0]
}

/** questlog.gg's page for a monster: its drops, and a map of where it spawns. */
export const npcUrl = (npc: number): string => `https://questlog.gg/aion-2/en/db/npc/${npc}`

/** Souls drop much less often from monsters more than this many levels below you. */
export const LEVEL_GAP = 10

export type LevelFit = 'good' | 'low' | 'high' | null

export function levelFit(monster: number, player: number | null): LevelFit {
  if (player === null) return null
  if (monster < player - LEVEL_GAP) return 'low'
  if (monster > player + 5) return 'high'
  return 'good'
}

const FACTION_GROUP: Record<'elyos' | 'asmodians', string> = { elyos: 'elyos', asmodians: 'asmodians' }

/**
 * Your side's zones first, then the Abyss, then the other side's; within that, monsters close to
 * your level before the rest, then by level.
 */
export function sortDroppers(list: Dropper[], data: SpawnData, faction: 'elyos' | 'asmodians', player: number | null): Dropper[] {
  const rank = (d: Dropper): number => {
    const groups = d.worlds.map((w) => data.worlds[w.world]?.group)
    if (groups.includes(FACTION_GROUP[faction])) return 0
    if (groups.includes('abyss')) return 1
    if (groups.length === 0) return 3
    return 2
  }
  const fit = (d: Dropper): number => ({ good: 0, high: 1, low: 2 })[levelFit(d.level, player) ?? 'good']
  return [...list].sort((a, b) => rank(a) - rank(b) || fit(a) - fit(b) || a.level - b.level || a.name.localeCompare(b.name))
}

// ---- around you ----------------------------------------------------------------------------

const shared = shallowRef<SpawnData | null>(null)

/** The spawn data as a ref, loaded on first use and shared by every component. */
export function useSpawns(): typeof shared {
  if (!shared.value) void loadSpawns().then((d) => (shared.value = d))
  return shared
}

export interface NearbyMonster {
  npc: number
  name: string
  level: number
  count: number
}

export interface NearbyPet {
  pet: number
  monsters: NearbyMonster[]
  /** Soul monsters of this pet loaded around you. */
  count: number
}

/** Which monster codes drop which pets' souls (a monster can drop more than one). */
function dropIndex(data: SpawnData): Map<number, { pet: number; d: Dropper }[]> {
  const index = new Map<number, { pet: number; d: Dropper }[]>()
  for (const [pet, list] of Object.entries(data.pets)) {
    for (const d of list) index.set(d.npc, [...(index.get(d.npc) ?? []), { pet: Number(pet), d }])
  }
  return index
}
const indexes = new WeakMap<SpawnData, ReturnType<typeof dropIndex>>()

/** The pets whose souls the monsters around you drop, most of them first. */
export function nearbyPets(near: Nearby, data: SpawnData): NearbyPet[] {
  let index = indexes.get(data)
  if (!index) indexes.set(data, (index = dropIndex(data)))
  const byPet = new Map<number, NearbyPet>()
  for (const { npc, count } of near.monsters) {
    for (const { pet, d } of index.get(npc) ?? []) {
      const entry = byPet.get(pet) ?? { pet, monsters: [], count: 0 }
      entry.monsters.push({ npc, name: d.name, level: d.level, count })
      entry.count += count
      byPet.set(pet, entry)
    }
  }
  return [...byPet.values()].sort((a, b) => b.count - a.count || a.pet - b.pet)
}

/**
 * The zone whose map shows `world`: itself, or the same dungeon in another mode (questlog maps one:
 * the Fire Temple's normal 600022, not its exploration 600021 nor its advanced 600023), the same
 * place with the same coordinates.
 */
export function mapWorld(world: number, data: SpawnData): number {
  if (data.worlds[world]) return world
  const name = ZONES[world]?.[0]
  const same = name ? Object.keys(data.worlds).find((k) => ZONES[Number(k)]?.[0] === name) : undefined
  return same === undefined ? world : Number(same)
}

/**
 * The zone you are in: the last zone load's, else the one the soul monsters around you spawn in
 * (a tracker started mid-session has not seen a zone load).
 */
export function currentWorld(near: Nearby, data: SpawnData): number | null {
  if (near.world !== null) return mapWorld(near.world, data)
  const votes = new Map<number, number>()
  for (const p of nearbyPets(near, data)) {
    for (const m of p.monsters) {
      for (const w of data.pets[p.pet]?.find((d) => d.npc === m.npc)?.worlds ?? []) {
        votes.set(w.world, (votes.get(w.world) ?? 0) + m.count)
      }
    }
  }
  return [...votes.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
}

/** questlog.gg's zone groups: the continents a pet's soul monsters can spawn on. */
export type Continent = 'elyos' | 'asmodians' | 'abyss'
export const CONTINENTS: { id: Continent; label: string }[] = [
  { id: 'elyos', label: 'Elyos' },
  { id: 'asmodians', label: 'Asmodian' },
  { id: 'abyss', label: 'Abyss' },
]

/** Each pet's continents: every zone group one of its soul monsters spawns in. */
export function petContinents(data: SpawnData): Map<number, Set<string>> {
  const out = new Map<number, Set<string>>()
  for (const [pet, droppers] of Object.entries(data.pets)) {
    const groups = new Set<string>()
    for (const d of droppers) for (const w of d.worlds) if (data.worlds[w.world]) groups.add(data.worlds[w.world]!.group)
    out.set(Number(pet), groups)
  }
  return out
}

/** Each pet's zones: every world one of its soul monsters spawns in. */
export function petWorlds(data: SpawnData): Map<number, Set<number>> {
  const out = new Map<number, Set<number>>()
  for (const [pet, droppers] of Object.entries(data.pets)) {
    out.set(Number(pet), new Set(droppers.flatMap((d) => d.worlds.map((w) => w.world)).filter((w) => data.worlds[w])))
  }
  return out
}

/**
 * How far `at` is from the nearest spawn of a pet's soul monsters in `world`, in game units; null
 * when none spawns there. `at` is in the spawn points' convention (x, -y), as Nearby reports it.
 */
export function petDistance(data: SpawnData, pet: number, world: number, at: [number, number]): number | null {
  let best: number | null = null
  for (const d of data.pets[pet] ?? []) {
    for (const w of d.worlds) {
      if (w.world !== world) continue
      for (const [x, y] of w.points) {
        const dist = Math.hypot(x - at[0], y - at[1])
        if (best === null || dist < best) best = dist
      }
    }
  }
  return best
}

/** A distance for people: the game's units are taken as centimetres (Unreal's). */
export function formatDistance(units: number): string {
  const m = units / 100
  return m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`
}

/** The tracked pets' colours on every map (Map, the map overlay, Map V2), in their order: the same pet, the same colour. */
export const PET_COLORS = ['#f76b15', '#30a46c', '#0090ff', '#e54666', '#12a594', '#ab4aba', '#8e8c99', '#ffffff']

/**
 * Your zone as a page shows it: the one you are in, else the last one known (a loading screen, a
 * moment with none), else `fallback`'s (a sample to place an overlay by); and its world.
 */
export function useCurrentWorld(near: () => Nearby, fallback: () => number | null = () => null): { worldId: ComputedRef<number | null>; world: ComputedRef<World | null> } {
  const spawns = useSpawns()
  const last = ref<number | null>(null)
  const here = computed(() => (spawns.value ? currentWorld(near(), spawns.value) : null))
  // The zone you were in is kept (never the fallback).
  watch(here, (id) => id !== null && (last.value = id))
  const worldId = computed(() => (spawns.value ? (here.value ?? last.value ?? fallback()) : null))
  const world = computed(() => (spawns.value && worldId.value !== null ? (spawns.value.worlds[worldId.value] ?? null) : null))
  return { worldId, world }
}
