/**
 * A part of the screen copied by the engine (its grab.rs: Windows' own copy of the screen, the part
 * asked for alone, shrunk as it is copied, a few milliseconds), for every screen watcher: the duty
 * board's and the merchant's (screenGrey.ts), the game's minimap's (gameMap.ts). Electron's screen
 * thumbnail (screenShot.ts), their way before and their way still when the engine cannot, takes some
 * 400 ms whatever its size: the whole screen each time (2026-12-04).
 */
import { screen, type Rectangle } from 'electron'
import { command, log, tracker } from './tracker.ts'

/** The engine's answer waited for this long; null then (the thumbnail taken instead). */
const WAIT_MS = 1_000
/** Copies failed in a row before the engine is no longer asked (the thumbnails from then on). */
const FAILS = 5

let next = 0
const waiting = new Map<number, (data: Buffer | null) => void>()
let listening = false
let fails = 0

/**
 * The screen's `part` (in the app's coordinates, a display's DIPs) shrunk to `width` × `height`
 * spots, row by row: a grey byte each, or red, green, blue and 255 in `colour`. Null when the
 * engine cannot (not running, the copy failed, too slow).
 */
export function copyScreen(part: Rectangle, width: number, height: number, colour = false): Promise<Buffer | null> {
  if (fails >= FAILS || !tracker.running()) return Promise.resolve(null)
  if (!listening) {
    listening = true
    tracker.onEvent('grab', (ev) => {
      const done = waiting.get(ev.id)
      waiting.delete(ev.id)
      done?.(ev.data ? Buffer.from(ev.data, 'base64') : null)
    })
  }
  // The screen's own pixels (a display scaled to 125% shows 3440 x 1440 as 2752 x 1152).
  const px = screen.dipToScreenRect(null, part)
  const id = ++next
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      waiting.delete(id)
      resolve(null)
    }, WAIT_MS)
    waiting.set(id, (data) => {
      clearTimeout(timer)
      const ok = data !== null && data.length === width * height * (colour ? 4 : 1)
      fails = ok ? 0 : fails + 1
      if (fails === FAILS) log(`screen: the engine's copies failed ${FAILS} times in a row, the slow thumbnails from now on`)
      resolve(ok ? data : null)
    })
    command({ cmd: 'grab', id, x: px.x, y: px.y, width: px.width, height: px.height, outWidth: width, outHeight: height, colour })
  })
}
