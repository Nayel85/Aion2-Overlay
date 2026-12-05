/**
 * The rings the game's minimap draws around you, thin teal circles at fixed distances on the ground
 * (they grow as the minimap zooms in: the owner's three zooms, 2026-12-04): their radii on a minimap
 * picture (RGBA, row by row, you in its middle), in the picture's pixels. Each counted as the teal
 * spots at each distance from you, against the circle's length there: a ring is a distance where
 * many are, part of it hidden (the cone, the minimap's edge) or not.
 */

/** A teal spot: green and blue well over red, and bright enough (the ground's greens are darker). */
const teal = (r: number, g: number, b: number): boolean => g > r + 25 && b > r + 15 && g > 110
/** A ring: at least this share of its circle teal (the rest hidden by the cone, an icon, the edge). */
const SHARE = 0.12
/** Rings closer than this share of their radius are one. */
const APART = 0.12
/** Not this close to you (the arrow, the disc's edge). */
const NEAREST = 10

/** The rings' radii, nearest first, in the picture's pixels: up to two, the clearest. */
export function minimapRings(rgba: ArrayLike<number>, width: number, height: number): number[] {
  const cx = width / 2
  const cy = height / 2
  const far = Math.floor(Math.hypot(cx, cy))
  const count = new Float32Array(far + 2)
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4
      if (!teal(rgba[i]!, rgba[i + 1]!, rgba[i + 2]!)) continue
      count[Math.round(Math.hypot(x + 0.5 - cx, y + 0.5 - cy))]! += 1
    }
  // Each distance's share of its circle (a ring a spot or two thick: two distances together).
  const shares: { r: number; share: number }[] = []
  for (let r = NEAREST; r < far; r++) {
    const share = (count[r]! + count[r + 1]!) / (2 * Math.PI * (r + 0.5))
    shares.push({ r: r + 0.5, share })
  }
  const rings: { r: number; share: number }[] = []
  for (const s of shares.sort((a, b) => b.share - a.share)) {
    if (s.share < SHARE || rings.length >= 2) break
    if (rings.some((ring) => Math.abs(ring.r - s.r) < ring.r * APART)) continue
    rings.push(s)
  }
  return rings.map((ring) => ring.r).sort((a, b) => a - b)
}
