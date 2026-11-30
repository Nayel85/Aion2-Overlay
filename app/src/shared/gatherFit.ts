/**
 * The gathering map corrected by the spots the game shows (the engine's `spot`: each one in view, where
 * it really is). The map's points (maps/gatherables.json, imported from Lokthar's site) are off by a
 * zone-wide stretch: Verteron's 64 spots seen on 2026-11-22..30 were 200 to 460 units from their
 * points, and an affine fit of the points onto them left none more than 1 unit off. So each zone where
 * enough spots were seen gets its fit (every point moved, seen or not), and a spot with no point of its
 * resource near is added (a dungeon's, a point the map missed). A point seen not there is left out
 * (shared/gatherAbsent.ts).
 *
 * Computed in the main process (main/gatherMap.ts), applied by everyone that reads the map with `fixMap`.
 */

import { pointKey } from './gatherAbsent.ts'

/** x' = a x + b y + c, y' = d x + e y + f: a zone's points onto the game's. */
export type ZoneFit = [a: number, b: number, c: number, d: number, e: number, f: number]
/** A spot seen or a map point: its resource's name (the map's, questlog's) and where. */
export type NamedPoint = [name: string, x: number, y: number]

export interface GatherFixes {
  /** By zone (world id): the fit of its points, when enough spots were seen there. */
  fits: Record<string, ZoneFit>
  /** By zone: every spot seen, its resource known. */
  seen: Record<string, NamedPoint[]>
  /** The points not there, by key (shared/gatherAbsent.ts `pointKey`). */
  absent: string[]
}

/**
 * The fits known before any spot is seen: Verteron's, on the owner's 64 spots of 2026-11-22..30 (each
 * then within 1 unit of its point). A zone fitted on the player's spots takes theirs.
 */
export const FITS_SEED: Record<string, ZoneFit> = {
  '1010': [0.999135, 0.000279, -118.48, -0.000727, 1.001289, 222.0],
}

/** Spots matched before a zone is fitted: fewer could be fitted to a wrong pairing. */
export const FIT_MIN = 6
/** A spot this near its resource's nearest point, before the fit: that point. */
const MATCH_RAW = 800
/** And after a first fit, the pairs read again this near (the fit left them ~1 unit off). */
const MATCH_FIT = 150
/** A spot seen with no point of its resource this near, once fitted: one the map lacks. */
export const NEW_AT = 300

export const applyFit = (fit: ZoneFit | undefined, x: number, y: number): [number, number] =>
  fit ? [Math.round(fit[0] * x + fit[1] * y + fit[2]), Math.round(fit[3] * x + fit[4] * y + fit[5])] : [x, y]

/** Each seen spot paired with its resource's nearest point (moved by `fit`), nearer than `within`. */
function pairs(points: NamedPoint[], seen: NamedPoint[], fit: ZoneFit | undefined, within: number): [x: number, y: number, sx: number, sy: number][] {
  const out: [number, number, number, number][] = []
  for (const [name, sx, sy] of seen) {
    let best: [number, number, number] | null = null
    for (const [n, x, y] of points) {
      if (n !== name) continue
      const [fx, fy] = applyFit(fit, x, y)
      const d = Math.hypot(fx - sx, fy - sy)
      if (d < within && (!best || d < best[2])) best = [x, y, d]
    }
    if (best) out.push([best[0], best[1], sx, sy])
  }
  return out
}

/** Least squares of [x, y, 1] onto `t`, centred for precision: [a, b, c]; null if the points are on a line. */
function solve(p: [number, number, number, number][], t: 2 | 3): [number, number, number] | null {
  const n = p.length
  const mx = p.reduce((s, q) => s + q[0], 0) / n
  const my = p.reduce((s, q) => s + q[1], 0) / n
  const mt = p.reduce((s, q) => s + q[t], 0) / n
  let xx = 0, xy = 0, yy = 0, xt = 0, yt = 0
  for (const q of p) {
    const x = q[0] - mx, y = q[1] - my, v = q[t] - mt
    xx += x * x; xy += x * y; yy += y * y; xt += x * v; yt += y * v
  }
  const det = xx * yy - xy * xy
  if (det <= 1e-9 * xx * yy) return null
  const a = (xt * yy - yt * xy) / det
  const b = (yt * xx - xt * xy) / det
  return [a, b, mt - a * mx - b * my]
}

function fitPairs(p: [number, number, number, number][]): ZoneFit | null {
  if (p.length < FIT_MIN) return null
  const fx = solve(p, 2)
  const fy = solve(p, 3)
  if (!fx || !fy) return null
  const fit: ZoneFit = [...fx, ...fy]
  // A stretch, not another map: a wrong pairing would ask for more.
  const near1 = (v: number): boolean => Math.abs(v - 1) < 0.02
  return near1(fit[0]) && near1(fit[4]) && Math.abs(fit[1]) < 0.02 && Math.abs(fit[3]) < 0.02 ? fit : null
}

/** A zone's fit of its points onto the spots seen there; null while too few match. */
export function fitZone(points: NamedPoint[], seen: NamedPoint[]): ZoneFit | null {
  if (seen.length < FIT_MIN || !points.length) return null
  const first = fitPairs(pairs(points, seen, undefined, MATCH_RAW))
  return first && fitPairs(pairs(points, seen, first, MATCH_FIT))
}

/** The map's data with its points fitted, those not there left out, and the spots it lacks added to their resource. */
export function fixMap<T extends { types: { name: string; zones: Record<string, [number, number][]> }[] }>(data: T, fixes: GatherFixes | null): T {
  if (!fixes) return data
  const gone = new Set(fixes.absent)
  return {
    ...data,
    types: data.types.map((t) => {
      const zones: Record<string, [number, number][]> = {}
      for (const [zone, list] of Object.entries(t.zones)) {
        zones[zone] = list.filter(([x, y]) => !gone.has(pointKey(zone, t.name, x, y))).map(([x, y]) => applyFit(fixes.fits[zone], x, y))
      }
      for (const [zone, seen] of Object.entries(fixes.seen)) {
        const list = (zones[zone] ??= [])
        for (const [name, x, y] of seen) {
          if (name === t.name && !list.some(([px, py]) => Math.hypot(px - x, py - y) < NEW_AT)) list.push([x, y])
        }
        if (!list.length) delete zones[zone]
      }
      return { ...t, zones }
    }),
  }
}
