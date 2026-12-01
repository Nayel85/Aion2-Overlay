/**
 * A picture of a display, as the screen watchers take it (screenGrey.ts for the shop and duty
 * board, gameMap.ts for the game's minimap and the game map's slow way): Electron's screen
 * thumbnail, a fresh one each time. One taken lately at least as big is shared rather than taken
 * again: the watchers look a few times a second each, and once is enough.
 *
 * Not the screen capture stream (getDisplayMedia): on the owner's PC it would not start, and the
 * game crashed while it was tried (2026-12-01); these thumbnails have run with the game for weeks.
 *
 * Each picture is some 13 MB held outside JavaScript's heap, which does not count it: left to
 * themselves they piled up between two collections, the main process going from 150 to 640 MB and
 * back (2026-12-01, the minimap followed and the duty board watched). A collection is asked for
 * after them, now and then, so they go as soon as they are used.
 */
import { desktopCapturer, type Display, type NativeImage } from 'electron'
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'

/** A picture this recent is shared. */
const SHARE_MS = 150
/** The pictures let go of at most this often. */
const COLLECT_EVERY_MS = 1_000

/** V8's collector, which Node keeps to itself unless asked for at the start. */
const collect: (() => void) | null = (() => {
  try {
    setFlagsFromString('--expose_gc')
    const gc: unknown = runInNewContext('gc')
    return typeof gc === 'function' ? (gc as () => void) : null
  } catch {
    return null
  }
})()
let collectAt = 0
let collectTimer: NodeJS.Timeout | null = null
/** Once the pictures taken are used (soon after, not at once). */
function collectSoon(): void {
  if (!collect || collectTimer) return
  collectTimer = setTimeout(() => {
    collectTimer = null
    collectAt = Date.now()
    collect()
  }, Math.max(300, COLLECT_EVERY_MS - (Date.now() - collectAt)))
}

let last: { display: number; width: number; height: number; at: number; shot: Promise<NativeImage | null> } | null = null

export function screenShot(display: Display, size: { width: number; height: number }): Promise<NativeImage | null> {
  const now = Date.now()
  if (last && last.display === display.id && now - last.at < SHARE_MS && last.width >= size.width && last.height >= size.height) return last.shot
  const shot = desktopCapturer
    .getSources({ types: ['screen'], thumbnailSize: size })
    .then((sources) => {
      const image = (sources.find((s) => s.display_id === String(display.id)) ?? sources[0])?.thumbnail
      return image && !image.isEmpty() ? image : null
    })
    .catch(() => null)
  last = { display: display.id, width: size.width, height: size.height, at: now, shot }
  collectSoon()
  return shot
}
