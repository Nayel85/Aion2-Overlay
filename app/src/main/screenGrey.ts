/**
 * A grey picture of a display, as the screen watchers look at it (shopScreen.ts, dutyScreen.ts): the
 * whole display shrunk to `width` × `height` spots, its top `band` share only if asked, each spot's
 * grey 0-255, and -1 where a `hole` is (this app's own windows: what is under them is not the game's).
 *
 * Copied by the engine (screenCopy.ts, a few milliseconds); Electron's screen thumbnail (screenShot.ts)
 * when the engine cannot, which takes some 400 ms.
 */
import type { Display, Rectangle } from 'electron'
import { copyScreen } from './screenCopy.ts'
import { screenShot } from './screenShot.ts'

export interface GreyPicture {
  width: number
  height: number
  spots: Int16Array
}

/** The thumbnail's grey: the top `rows` of a `width` × `height` picture of the display. */
async function thumbnailGrey(display: Display, width: number, height: number, rows: number): Promise<Uint8Array | null> {
  const shot = await screenShot(display, { width: width * 2, height: height * 2 })
  if (!shot) return null
  const bgra = shot.resize({ width, height, quality: 'good' }).toBitmap()
  if (bgra.length !== width * height * 4) return null
  const grey = new Uint8Array(width * rows)
  for (let i = 0; i < width * rows; i++) grey[i] = Math.round(0.114 * bgra[i * 4]! + 0.587 * bgra[i * 4 + 1]! + 0.299 * bgra[i * 4 + 2]!)
  return grey
}

/** How the last picture was had: by the engine or the thumbnail, and in how long (ms), for the watchers' logs. */
export const lastGrey = { how: '', copyMs: 0 }

export async function screenGrey(display: Display, size: { width: number; height: number }, holes: Rectangle[], band = 1): Promise<GreyPicture | null> {
  const { width, height } = size
  const b = display.bounds
  const rows = Math.max(1, Math.round(height * band))
  const part = { x: b.x, y: b.y, width: b.width, height: Math.round((b.height * rows) / height) }
  const started = Date.now()
  const copied = await copyScreen(part, width, rows)
  const grey = copied ?? (await thumbnailGrey(display, width, height, rows))
  lastGrey.how = copied ? 'engine' : 'thumbnail'
  lastGrey.copyMs = Date.now() - started
  if (!grey) return null
  // A spot's worth around each hole too: the spots its edge cuts through change with it.
  const padX = b.width / width
  const padY = b.height / height
  const spots = new Int16Array(width * rows)
  for (let y = 0; y < rows; y++) {
    const sy = b.y + ((y + 0.5) * b.height) / height
    for (let x = 0; x < width; x++) {
      const sx = b.x + ((x + 0.5) * b.width) / width
      const inHole = holes.some((h) => sx >= h.x - padX && sx < h.x + h.width + padX && sy >= h.y - padY && sy < h.y + h.height + padY)
      spots[y * width + x] = inHole ? -1 : grey[y * width + x]!
    }
  }
  return { width, height: rows, spots }
}
