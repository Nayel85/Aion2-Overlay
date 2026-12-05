/**
 * Finding a small grey picture (a template: the Journal's title) in a bigger one (the screen's
 * corner), at any size: normalized cross-correlation, 1 where it is the same up to brightness and
 * contrast, 0 where nothing alike. Pure: main/dutyScreen.ts gives it the screen's pictures.
 */

export interface Grey {
  width: number
  height: number
  /** Row by row; -1 where nothing is to be read (the app's own windows). */
  spots: ArrayLike<number>
}

/** A template ready to compare: its values less their mean, and their spread. */
export interface Prepared {
  width: number
  height: number
  values: Float32Array
  norm: number
}

/** A picture at another size: each new spot the mean of the old ones it covers. */
export function resize(src: Grey, width: number, height: number): Grey {
  const out = new Float32Array(width * height)
  const sx = src.width / width
  const sy = src.height / height
  for (let y = 0; y < height; y++) {
    const y0 = Math.floor(y * sy)
    const y1 = Math.max(y0 + 1, Math.floor((y + 1) * sy))
    for (let x = 0; x < width; x++) {
      const x0 = Math.floor(x * sx)
      const x1 = Math.max(x0 + 1, Math.floor((x + 1) * sx))
      let sum = 0
      let n = 0
      for (let yy = y0; yy < y1 && yy < src.height; yy++)
        for (let xx = x0; xx < x1 && xx < src.width; xx++) {
          sum += Math.max(0, src.spots[yy * src.width + xx]!)
          n++
        }
      out[y * width + x] = n ? sum / n : 0
    }
  }
  return { width, height, spots: out }
}

export function prepare(t: Grey): Prepared {
  const n = t.width * t.height
  let mean = 0
  for (let i = 0; i < n; i++) mean += Math.max(0, t.spots[i]!)
  mean /= n
  const values = new Float32Array(n)
  let sq = 0
  for (let i = 0; i < n; i++) {
    values[i] = Math.max(0, t.spots[i]!) - mean
    sq += values[i]! * values[i]!
  }
  return { width: t.width, height: t.height, values, norm: Math.sqrt(sq) }
}

/** How alike the template is to the picture with its top left at (x, y): -1 to 1; 0 off the picture or flat. */
export function ncc(pic: Grey, t: Prepared, x: number, y: number): number {
  if (x < 0 || y < 0 || x + t.width > pic.width || y + t.height > pic.height || t.norm === 0) return 0
  let sum = 0
  let sumSq = 0
  let cross = 0
  for (let ty = 0; ty < t.height; ty++) {
    const row = (y + ty) * pic.width + x
    const trow = ty * t.width
    for (let tx = 0; tx < t.width; tx++) {
      const p = Math.max(0, pic.spots[row + tx]!)
      sum += p
      sumSq += p * p
      cross += p * t.values[trow + tx]!
    }
  }
  const n = t.width * t.height
  const spread = sumSq - (sum * sum) / n
  return spread > 0 ? cross / (Math.sqrt(spread) * t.norm) : 0
}

/** The best place for the template within `area` of the picture (its top left there). */
export function search(pic: Grey, t: Prepared, area: { x: number; y: number; width: number; height: number }): { x: number; y: number; score: number } {
  let best = { x: 0, y: 0, score: -1 }
  const xEnd = Math.min(pic.width, area.x + area.width) - t.width
  const yEnd = Math.min(pic.height, area.y + area.height) - t.height
  for (let y = Math.max(0, area.y); y <= yEnd; y++)
    for (let x = Math.max(0, area.x); x <= xEnd; x++) {
      const score = ncc(pic, t, x, y)
      if (score > best.score) best = { x, y, score }
    }
  return best
}
