/**
 * Which way you are going, for the maps' arrow: the game tells where you are, never which way you
 * face, so it is the way you last moved, from one place to the next a step apart (the game's
 * minimap read off the screen gives a place a few times a second: main/gameMap.ts). Kept while you
 * stand; dropped on a jump (a teleport, a zone load) until you move again.
 */
import { ref, watch, type Ref } from 'vue'

/** Moved this far (the game's units, about 1.5 m) since the last place it was taken from: a new way. */
const STEP = 150
/** Farther than this at once: a teleport, not a step. */
const JUMP = 5_000

/** The way you are going, in degrees on the map (0 east, 90 south: an SVG rotation), null while not known. */
export function useHeading(position: () => [number, number] | null): Ref<number | null> {
  const heading = ref<number | null>(null)
  let from: [number, number] | null = null
  watch(position, (p) => {
    if (!p) return
    if (!from) return void (from = p)
    const dx = p[0] - from[0]
    // The map's y grows north; the screen's, south.
    const dy = from[1] - p[1]
    const d = Math.hypot(dx, dy)
    if (d < STEP) return
    from = p
    heading.value = d > JUMP ? null : (Math.atan2(dy, dx) * 180) / Math.PI
  })
  return heading
}
