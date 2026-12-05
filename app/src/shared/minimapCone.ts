/**
 * Which way the camera looks, read off the game's minimap: it draws the camera's view as a cone from
 * you (the minimap's middle), its two edges thin near-white rays, the inside no brighter than the
 * ground (sand, rock: the inside cannot tell it). Each ray brighter than the angles around it, the
 * two some 115 degrees apart: the camera looks between them, the narrower way. The minimap stays
 * north up, so its angles are the map's (0 east, 90 south, as lib/heading.ts and the SVG have them).
 * From the owner's 2026-12-04 minimap: edges at 344 and 99 degrees, +92 and +56 over the angles
 * around, grey (their colours within 6-14 of each other).
 */

/** The rays are read from this share of the picture's height out from its middle, to this. */
const FROM = 0.18
const TO = 0.48
/** Brighter than the angles within this many degrees around, by this much: an edge. */
const AROUND = 15
const EDGE = 30
/** The second edge: at least this share of the first's contrast (fainter on bright ground). */
const SECOND = 0.5
/** An edge is near white: its colours this close at most (the ground is coloured). */
const GREY = 60
/** The cone's opening, in degrees: the two edges this far apart. */
const OPENING = { min: 80, max: 150 }

export interface Cone {
  /** Where the camera looks, in degrees on the map (0 east, 90 south). */
  angle: number
  /** The cone's opening, in degrees. */
  width: number
}

/** The camera's cone on a minimap picture (RGBA, row by row, you in its middle); null when its edges are not clear. */
export function minimapCone(rgba: ArrayLike<number>, width: number, height: number): Cone | null {
  const cx = width / 2
  const cy = height / 2
  const r0 = Math.max(2, Math.round(height * FROM))
  const r1 = Math.round(height * TO)
  const bright = new Float32Array(360)
  const colour = new Float32Array(360)
  for (let a = 0; a < 360; a++) {
    const cos = Math.cos((a * Math.PI) / 180)
    const sin = Math.sin((a * Math.PI) / 180)
    let b = 0
    let c = 0
    let n = 0
    for (let r = r0; r <= r1; r++) {
      const x = Math.floor(cx + r * cos)
      const y = Math.floor(cy + r * sin)
      if (x < 0 || y < 0 || x >= width || y >= height) continue
      const i = (y * width + x) * 4
      const red = rgba[i]!
      const green = rgba[i + 1]!
      const blue = rgba[i + 2]!
      b += (red + green + blue) / 3
      c += Math.max(red, green, blue) - Math.min(red, green, blue)
      n++
    }
    bright[a] = n ? b / n : 0
    colour[a] = n ? c / n : 255
  }
  // Each angle against the median of those around it.
  const contrast = new Float32Array(360)
  const near: number[] = []
  for (let a = 0; a < 360; a++) {
    near.length = 0
    for (let d = -AROUND; d <= AROUND; d++) near.push(bright[(a + d + 360) % 360]!)
    near.sort((x, y) => x - y)
    contrast[a] = bright[a]! - near[AROUND]!
  }
  const edge = (a: number): boolean => colour[a]! <= GREY
  let first = -1
  for (let a = 0; a < 360; a++) if (edge(a) && (first < 0 || contrast[a]! > contrast[first]!)) first = a
  if (first < 0 || contrast[first]! < EDGE) return null
  let second = -1
  for (let a = 0; a < 360; a++) {
    const apart = Math.min(Math.abs(a - first), 360 - Math.abs(a - first))
    if (apart < OPENING.min || apart > OPENING.max || !edge(a)) continue
    if (second < 0 || contrast[a]! > contrast[second]!) second = a
  }
  if (second < 0 || contrast[second]! < Math.max(EDGE / 2, contrast[first]! * SECOND)) return null
  // Between them, the narrower way.
  let d = second - first
  if (d > 180) d -= 360
  if (d < -180) d += 360
  return { angle: (first + d / 2 + 360) % 360, width: Math.abs(d) }
}
