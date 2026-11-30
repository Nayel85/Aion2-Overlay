/**
 * A picture of a display, as the screen watchers take it (screenGrey.ts for the shop and duty
 * board, gameMap.ts for the game's minimap and the game map's slow way): Electron's screen
 * thumbnail, a fresh one each time. One taken lately at least as big is shared rather than taken
 * again: the watchers look a few times a second each, and once is enough.
 *
 * Not the screen capture stream (getDisplayMedia): on the owner's PC it would not start, and the
 * game crashed while it was tried (2026-12-01); these thumbnails have run with the game for weeks.
 */
import { desktopCapturer, type Display, type NativeImage } from 'electron'

/** A picture this recent is shared. */
const SHARE_MS = 150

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
  return shot
}
