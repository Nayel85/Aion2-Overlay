/**
 * A place as drawn: gliding to each new one rather than jumping (your place comes a few times a
 * second, from the minimap or the game, and the maps moved in steps: 2026-12-04). Eased frame by
 * frame, most of the way in SMOOTH_MS; a jump too far to be walked (a teleport, another zone, a
 * misread put right) is taken at once. Still once there: no frames drawn while you do not move.
 */
import { onBeforeUnmount, ref, watch, type Ref } from 'vue'

/** Most of the way (63%) to the new place in this long. */
const SMOOTH_MS = 120
/** Farther than this (the game's units, 100 a metre): taken at once. */
const SNAP = 3_000
/** Closer than this: there. */
const THERE = 1

export function useSmoothPoint(source: () => [number, number] | null | undefined): Ref<[number, number] | null> {
  const shown = ref<[number, number] | null>(source() ?? null)
  let target: [number, number] | null = shown.value
  let frame = 0
  let last = 0

  function step(now: number): void {
    frame = 0
    if (!target || !shown.value) return
    const dt = last ? Math.min(100, now - last) : 16
    last = now
    const k = 1 - Math.exp(-dt / SMOOTH_MS)
    const [x, y] = shown.value
    const next: [number, number] = [x + (target[0] - x) * k, y + (target[1] - y) * k]
    if (Math.hypot(target[0] - next[0], target[1] - next[1]) < THERE) {
      shown.value = target
      last = 0
      return
    }
    shown.value = next
    frame = requestAnimationFrame(step)
  }

  watch(source, (p) => {
    target = p ?? null
    if (!target || !shown.value || Math.hypot(target[0] - shown.value[0], target[1] - shown.value[1]) > SNAP) {
      if (frame) cancelAnimationFrame(frame)
      frame = 0
      last = 0
      shown.value = target
      return
    }
    if (!frame) frame = requestAnimationFrame(step)
  })
  onBeforeUnmount(() => frame && cancelAnimationFrame(frame))
  return shown
}

/**
 * Several places as drawn, by key (the enemies in view), each gliding to its new one in `smoothMs`:
 * they come a few times a second (the game's `1C 37` and its steps), the pins' moves told every 250 ms. A new key is drawn where
 * it is at once, a gone one dropped; a jump too far to be walked taken at once.
 */
export function useSmoothPoints(source: () => { key: string; at: [number, number] }[], smoothMs = 400): Ref<Map<string, [number, number]>> {
  const shown = ref(new Map<string, [number, number]>())
  let targets = new Map<string, [number, number]>()
  let frame = 0
  let last = 0

  function step(now: number): void {
    frame = 0
    const dt = last ? Math.min(100, now - last) : 16
    last = now
    const k = 1 - Math.exp(-dt / smoothMs)
    let moving = false
    const next = new Map<string, [number, number]>()
    for (const [key, to] of targets) {
      const was = shown.value.get(key) ?? to
      const at: [number, number] = [was[0] + (to[0] - was[0]) * k, was[1] + (to[1] - was[1]) * k]
      if (Math.hypot(to[0] - at[0], to[1] - at[1]) < THERE) next.set(key, to)
      else {
        next.set(key, at)
        moving = true
      }
    }
    shown.value = next
    if (moving) frame = requestAnimationFrame(step)
    else last = 0
  }

  watch(
    source,
    (list) => {
      targets = new Map(list.map((p) => [p.key, p.at]))
      const next = new Map<string, [number, number]>()
      for (const [key, to] of targets) {
        const was = shown.value.get(key)
        next.set(key, !was || Math.hypot(to[0] - was[0], to[1] - was[1]) > SNAP ? to : was)
      }
      shown.value = next
      if (!frame) frame = requestAnimationFrame(step)
    },
    { immediate: true },
  )
  onBeforeUnmount(() => frame && cancelAnimationFrame(frame))
  return shown
}
