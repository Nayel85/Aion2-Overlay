/**
 * Gatherable resources (ores, gemstones, logs, plants): where each one is, by zone, and its icon.
 * The data is a snapshot of Lokthar's site map (scripts/import-gatherables.mjs), in the game's
 * coordinates like the pets' spawns; only Verteron and Altgard have any so far.
 */
import { computed, shallowRef, type ComputedRef } from 'vue'
import { fixMap, type GatherFixes } from '@shared/gatherFit.ts'
import type { GatherSpots } from '@shared/gatherRespawn.ts'
import type { InViewObject } from '@shared/tracker.ts'
import { bridge } from './bridge.ts'

export type GatherKind = 'ore' | 'gem' | 'log' | 'plant'
export const GATHER_KINDS: { id: GatherKind; label: string }[] = [
  { id: 'ore', label: 'Ores' },
  { id: 'gem', label: 'Gemstones' },
  { id: 'log', label: 'Logs' },
  { id: 'plant', label: 'Plants' },
]

export interface Gatherable {
  /** A slug of its name: "orichalcum-ore". */
  id: string
  name: string
  kind: GatherKind
  /** Relative to index.html: "gather/orichalcum-ore.webp". */
  icon: string
  /** By zone (questlog.gg world id): every place it grows or can be mined. */
  zones: Record<string, [number, number][]>
}

export interface GatherData {
  source: string
  imported: string
  types: Gatherable[]
}

let loading: Promise<GatherData> | null = null
const shared = shallowRef<GatherData | null>(null)
let raw: GatherData | null = null
let fixes: GatherFixes | null = null
const show = (): void => void (raw && (shared.value = fixMap(raw, fixes)))

/**
 * The gatherables as a ref, loaded on first use and shared by every component: corrected by the
 * spots the game showed (shared/gatherFit.ts), again as one comes.
 */
export function useGatherables(): typeof shared {
  if (!loading) {
    const api = bridge()
    api.on('gather:fixes', (f) => ((fixes = f), show()))
    loading = Promise.all([
      fetch('maps/gatherables.json').then((r) => {
        if (!r.ok) throw new Error(`maps/gatherables.json: HTTP ${r.status}`)
        return r.json() as Promise<GatherData>
      }),
      api.invoke('gather:fixes').catch(() => null),
    ]).then(([d, f]) => {
      raw = d
      fixes ??= f
      show()
      return d
    })
  }
  return shared
}

/** A map layer of icons: one gatherable's places in one zone. */
export interface IconLayer {
  key: string
  icon: string
  name: string
  points: [number, number][]
  /** The map's places, not seen there now ("recharging" or not known): dimmed. The spots in view are not. */
  dim?: boolean
}

/** A spot in view at a map's place: drawn as the spot, the place left out. */
const LIVE_AT = 300

/**
 * The icon layers to draw in `world`: the pinned gatherables, or every one when none is pinned. With
 * what the game shows (`spots`): the spots in view, sure, and the map's other places dimmed, as
 * recharging (depleted, or not known).
 */
export function gatherLayers(data: GatherData | null, world: number | null, pinned: string[], inView: InViewObject[] | null = null): IconLayer[] {
  if (!data || world === null) return []
  const shown = pinned.length ? data.types.filter((g) => pinned.includes(g.id)) : data.types
  const live = inView?.filter((o) => o.kind === 'spot' && o.zone === world) ?? []
  return shown.flatMap((g): IconLayer[] => {
    const mine = live.filter((o) => o.name === g.name).map((o) => o.position)
    const places = (g.zones[world] ?? []).filter(([x, y]) => !mine.some(([lx, ly]) => Math.abs(lx - x) < LIVE_AT && Math.abs(ly - y) < LIVE_AT))
    return [
      ...(places.length ? [{ key: g.id, icon: g.icon, name: g.name, points: places, dim: inView !== null }] : []),
      ...(mine.length ? [{ key: `${g.id}-live`, icon: g.icon, name: g.name, points: mine }] : []),
    ]
  })
}

/** A gathering spot's state on the maps: depleted (when it should be back, if known), or just back. */
export interface SpotMark {
  position: [number, number]
  state: 'depleted' | 'back'
  /** When it was depleted, or came back (ms). */
  at: number
  /** Depleted: when its kind's delays say it can be back, and when it should be (ms); null while not known. */
  from: number | null
  by: number | null
}

/** A depleted spot's way to its return (0 depleted, 1 when it should be back), null while not known: its ring. */
export function spotProgress(s: SpotMark, now: number): number | null {
  if (s.by === null || s.by <= s.at) return null
  return Math.min(1, Math.max(0, (now - s.at) / (s.by - s.at)))
}

/**
 * A depleted spot's label: the minutes before it can be back to those before it should ("4-7m"), then
 * those before it should only ("<3m"); none while its kind's delays are not known.
 */
export function spotLabel(s: SpotMark, now: number): string | null {
  if (s.from === null || s.by === null) return null
  const min = (ms: number): number => Math.max(1, Math.ceil(ms / 60_000))
  if (s.from > now) return min(s.from - now) === min(s.by - now) ? `${min(s.by - now)}m` : `${min(s.from - now)}-${min(s.by - now)}m`
  return `<${min(s.by - now)}m`
}

const spots = shallowRef<GatherSpots>({ depleted: [], back: [] })
let spotsLoading = false

/** The gathering spots depleted and back (main/gatherRespawn.ts): shared by every component, told as they change. */
function useGatherSpots(): typeof spots {
  if (!spotsLoading) {
    spotsLoading = true
    const api = bridge()
    api.on('gather:spots', (s) => (spots.value = s))
    void api.invoke('gather:spots').then((s) => (spots.value = s)).catch(() => undefined)
  }
  return spots
}

/** The gathering spots depleted near you and those just back in `world`, for the maps. */
export function useSpotMarks(world: () => number | null, on: () => boolean): ComputedRef<SpotMark[]> {
  useGatherSpots()
  return computed(() => {
    const w = world()
    if (!on() || w === null) return []
    return [
      ...spots.value.depleted.filter(([z]) => z === w).map(([, x, y, at, from, by]): SpotMark => ({ position: [x, y], state: 'depleted', at, from, by })),
      ...spots.value.back.filter(([z]) => z === w).map(([, x, y, at]): SpotMark => ({ position: [x, y], state: 'back', at, from: null, by: null })),
    ]
  })
}
