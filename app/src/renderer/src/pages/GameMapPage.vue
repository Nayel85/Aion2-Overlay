<script setup lang="ts">
// Markers on the game's own map (main/gameMap.ts): this window lies over the part of the screen
// picked for it, click-through and out of screen captures. It takes pictures of that part of the
// screen, has the vision worker find your zone's map on them (workers/mapVision.ts), and draws the
// markers where they fall: gatherables, your tracked pets' spawns, Hidden Cubes, enemies and you.
// With the game's map closed (or another one open) nothing matches, and nothing is drawn.
//
// As `#/minimapvision` it watches the game's minimap instead (main/gameMap.ts `minimapVision`): north
// up and centred on you, so the zone map's point under this window's centre is where you are, told
// to the engine as you move. Nothing is drawn then.
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { bridge } from '@/lib/bridge.ts'
import { gatherLayers, spotLabel, spotProgress, useGatherables, useSpotMarks } from '@/lib/gatherables.ts'
import { useNow } from '@/lib/now.ts'
import { mapImage, nearbyPets, PET_COLORS, project, unproject, useSpawns , useCurrentWorld } from '@/lib/spawns.ts'
import { useApp } from '@/stores/app.ts'
import MapVision from '@/workers/mapVision.ts?worker'
import { gameMapChanged, detailGroupAt, visionKindOf, type GameMapState } from '@shared/gameMap.ts'
import type { InvokeResult } from '@shared/ipc.ts'
import { isLargeCube } from '@shared/tracker.ts'
import { minimapCone, type Cone } from '@shared/minimapCone.ts'
import { minimapRings } from '@shared/minimapRings.ts'
import { drawSkull } from '@/lib/skull.ts'

/** The game's map, or the game's minimap (this window's page says which). */
const kind = visionKindOf(location.hash)
const minimap = kind === 'minimapVision'
/**
 * Pictures are taken at most this often, and one at a time (a slow match makes it slower, nothing
 * piles up): the minimap, always there, 8 times a second since the engine copies it in milliseconds
 * (250 before, 2026-12-04).
 */
const FRAME_MS = minimap ? 125 : 120
/**
 * The map not found for IDLE_AFTER_MS (the game's map closed, as it mostly is): a picture only every
 * IDLE_FRAME_MS, and the screen captured at IDLE_FPS, so the overlay leaves the game alone. Opened,
 * the map is found within a second or so, and it is back to full speed.
 */
const IDLE_AFTER_MS = 3_000
const IDLE_FRAME_MS = 1_000
/**
 * The minimap is always there: lost, it is being found again (or was misread), not closed, so it is
 * looked for at full speed this long before resting. At a picture a second it took 2-3 s to be found
 * again (2026-12-04).
 */
const MINIMAP_IDLE_AFTER_MS = 10_000
/** When the map was last placed: resting from IDLE_AFTER_MS after (the minimap starting at full speed). */
let placedSeenAt = minimap ? Date.now() : 0
const FPS = { on: 10, idle: 2 }
/**
 * The slow way never more often than this: the engine's copy of the region (a few milliseconds) as
 * often as the stream's; 500 while it was a whole screen's thumbnail (400 ms each, the minimap
 * followed twice a second, 2026-12-04).
 */
const SLOW_FRAME_MS = FRAME_MS
/** And made at most this big across (the match needs no more). */
const PICTURE_PX = 720
/** A picture the worker has not answered in this long is given up on (it never should). */
const WAIT_MS = 5_000
/** A match older than this (or than three pictures take, on a slow computer): the map is gone (closed, or the game hidden). */
const STALE_MS = 900

const store = useApp()
const api = bridge()
const spawns = useSpawns()
const gather = useGatherables()
const cfg = computed(() => store.settings.gameMap)
/** The part of the screen watched. */
const region = computed(() => store.settings[kind].region)
const canvas = ref<HTMLCanvasElement | null>(null)

// The zone: yours, else the last one known.
const { worldId, world } = useCurrentWorld(() => store.nearby)

// ---- vision ---------------------------------------------------------------------------------

const worker = new MapVision()
/** The sizes the map was found at, per zone (the worker's KNOWN_SCALES), kept between runs. */
const SCALES_KEY = `${kind}.scales`
try {
  worker.postMessage({ type: 'scales', known: JSON.parse(localStorage.getItem(SCALES_KEY) ?? '{}') })
} catch {
  // None kept: they are learned again.
}
/** The zone map the worker has: its key and size, and whether it is the game's full detail. */
const reference = ref<{ key: string; width: number; height: number; detail: boolean } | null>(null)
/** The full detail of the zone, while it is being had (downloaded once, then kept). */
const detail = ref<'shipped' | 'loading' | 'ready'>('shipped')
/** The last match, zone map pixels → this window's CSS pixels, and when it was made. */
const placed = ref<{ m: number[]; at: number } | null>(null)
let busy = false
/** When the picture in flight was sent: one not answered in WAIT_MS is given up on. */
let sentAt = 0
let lastInliers = 0
let lastScore: number | undefined
let lastMs = 0
let lastMode = ''
/** The last thing that went wrong, for Map V2 and the log. */
const lastError = ref<{ at: number; text: string } | null>(null)
function fail(text: string): void {
  lastError.value = { at: Date.now(), text }
  note(text)
}
/** A line for the map log (main/gameMapLog.ts). */
const note = (line: string): void => void api.invoke('gamemap:log', line, kind)
/** The screen capture's state, and the pictures taken (Map V2 shows them). */
const capture = ref<'starting' | 'on' | 'slow' | 'failed'>('starting')
let pictures = 0
/** Window CSS pixels per picture pixel, for the picture in flight. */
let cssPerPicture = 1

worker.onmessage = (e: MessageEvent): void => {
  const msg = e.data
  if (msg.key && ['detailError', 'reference'].includes(msg.type) && msg.key !== world.value?.key) return
  if (msg.type === 'reference') {
    if (msg.detail && reference.value && placed.value) {
      const ratio = reference.value.width / msg.width
      placed.value = { ...placed.value, m: placed.value.m.map((v, i) => i === 2 || i === 5 ? v : v * ratio) }
    }
    reference.value = msg.error ? null : { key: msg.key, width: msg.width, height: msg.height, detail: !!msg.detail }
    note(msg.error ? `zone map ${msg.key} not loaded: ${msg.error}` : `zone map ${msg.key} ${msg.detail ? 'detail' : 'basic'} ready, ${msg.width}x${msg.height}`)
    if (msg.detail) {
      detail.value = 'ready'
      detailPending = false
    }
    return
  }
  if (msg.type === 'features') return void api.invoke('gamemap:saveFeatures', msg.key, msg.data, msg.col, msg.row)
  if (msg.type === 'scales') {
    try {
      const all = JSON.parse(localStorage.getItem(SCALES_KEY) ?? '{}') as Record<string, number[]>
      delete all[msg.key]
      // The latest last, the oldest zones dropped past a few hundred.
      const keys = Object.keys(all).slice(-299)
      localStorage.setItem(SCALES_KEY, JSON.stringify(Object.fromEntries([...keys.map((k) => [k, all[k]]), [msg.key, msg.scales]])))
    } catch {
      // Not kept: learned again next time.
    }
    return
  }
  if (msg.type === 'detailError') {
    detailPending = false
    note(`zone map ${msg.key} detail not made: ${msg.error}`)
    detail.value = 'shipped'
    return
  }
  busy = false
  sentAt = 0
  snapSoon()
  if (msg.key !== reference.value?.key) return
  lastInliers = msg.inliers
  lastScore = msg.score
  lastMs = msg.ms
  lastMode = msg.mode
  modes.set(msg.mode, (modes.get(msg.mode) ?? 0) + 1)
  if (msg.error) fail(msg.error)
  if (msg.matrix) {
    const k = cssPerPicture
    const [a, b, c, d, e2, f] = msg.matrix as number[]
    const m = [a! * k, b! * k, c! * k, d! * k, e2! * k, f! * k]
    if (placed.value && m.every((v, i) => v === placed.value!.m[i])) placed.value.at = Date.now()
    else placed.value = { m, at: Date.now() }
    if (minimap) tellPlace()
  }
}

/** The zone map's point (0..1 across and down) under this window's centre, by the last match. */
function centreOnMap(): [number, number] | null {
  const ref = reference.value
  if (!ref || !placed.value) return null
  const [a, b, c, d, e, f] = placed.value.m as [number, number, number, number, number, number]
  const x = innerWidth / 2 - c
  const y = innerHeight / 2 - f
  const det = a * e - b * d
  return det ? [(e * x - b * y) / det / ref.width, (a * y - d * x) / det / ref.height] : null
}

/**
 * The game's units one of the screen's own pixels spans on the found map (the minimap's zoom): what
 * the game's rings around you are in metres (2026-12-04, matched against how far spots show).
 */
function unitsPerScreenPixel(): number | null {
  const css = unitsPerCssPixel()
  return css === null ? null : css / (display?.scaleFactor ?? 1)
}

/** The game's units one of this window's pixels spans on the found map. */
function unitsPerCssPixel(): number | null {
  const ref = reference.value
  const w = world.value
  if (!ref || !w || !placed.value) return null
  const [a, b, , d, e] = placed.value.m as [number, number, number, number, number, number]
  // The window's pixels per reference pixel, then the reference's units per pixel.
  const css = Math.sqrt(Math.abs(a * e - b * d))
  const [x0, y0] = unproject(w, [0.5, 0.5])
  const [x1, y1] = unproject(w, [0.5 + 1 / ref.width, 0.5])
  return css ? Math.hypot(x1 - x0, y1 - y0) / css : null
}

/**
 * The game's minimap's rings around you (shared/minimapRings.ts), in game units: measured on each
 * picture while the minimap is placed (its scale known), the last RING_SAMPLES kept, each ring the
 * median of the measures near it once there are RING_ENOUGH, and told when they changed. Fixed on the
 * ground, the same at every zoom: once known, the app keeps them (main/inView.ts).
 */
const RING_SAMPLES = 120
/** Measures near each other before a ring is told: a few wrong ones (a misplaced map, its scale wrong) are not enough. */
const RING_ENOUGH = 20
/** Measured only while followed surely: this long since the map was last looked for again. */
const RING_SURE_MS = 5_000
let lostAt = 0
const RING_TELL_MS = 10_000
const ringSamples: number[] = []
let ringsToldAt = 0
function measureRings(data: Uint8ClampedArray, w: number, h: number, css: number): void {
  const unitsPerCss = unitsPerCssPixel()
  // Only while surely followed: a misplaced map's scale gave rings of 2,300 to 9,900 units in the Abyss (2026-12-05).
  if (unitsPerCss === null || !placed.value || Date.now() - placed.value.at > 1_000 || lastMode !== 'follow' || (lastScore ?? 0) < 0.5 || Date.now() - lostAt < RING_SURE_MS) return
  for (const r of minimapRings(data, w, h)) ringSamples.push(r * css * unitsPerCss)
  if (ringSamples.length > RING_SAMPLES) ringSamples.splice(0, ringSamples.length - RING_SAMPLES)
  if (Date.now() - ringsToldAt < RING_TELL_MS) return
  // Measures within 10% of each other: one ring, its median.
  const sorted = [...ringSamples].sort((a, b) => a - b)
  const rings: number[] = []
  let group: number[] = []
  const close = (): void => {
    if (group.length >= RING_ENOUGH) rings.push(group[Math.floor(group.length / 2)]!)
    group = []
  }
  for (const r of sorted) {
    if (group.length && r > group[0]! * 1.1) close()
    group.push(r)
  }
  close()
  if (!rings.length) return
  ringsToldAt = Date.now()
  void api.invoke('minimapvision:rings', rings)
}

/**
 * The minimap's place this far from where the engine has you (game units), for this long, is the
 * picture matched somewhere else: the engine leaves out a place too far from the last exact one (a
 * gathering, a cast), and the map, still following that wrong place, is looked for again around you.
 */
const ASTRAY_UNITS = 5_000
const ASTRAY_MS = 1_500
let astraySince = 0
/**
 * The engine's place can be the old one too: a teleport is not told until the server sends where you
 * are again (2026-12-06, the Abyss: the map found where you were, left out, looked for around the old
 * place half a minute). Found again where it was left out, within ASTRAY_AGAIN_MS, the engine's place
 * is the stale one: not used (to judge the map, to look for it) until it changes.
 */
const ASTRAY_AGAIN_MS = 60_000
let astray: { at: number; x: number; y: number } | null = null
let stale: [number, number] | null = null
/** Where the engine has you, unless found stale. */
function engineAt(): [number, number] | null {
  const at = store.nearby.position
  return at && !(stale && at[0] === stale[0] && at[1] === stale[1]) ? at : null
}

/** The game's minimap is centred on you: where its centre falls is where you are. */
function tellPlace(): void {
  const w = world.value
  const uv = centreOnMap()
  if (!w || !uv || worldId.value === null || uv.some((v) => v < 0 || v > 1)) return
  const [x, y] = unproject(w, uv)
  const at = engineAt()
  if (at && Math.hypot(at[0] - x, at[1] - y) > ASTRAY_UNITS) {
    astraySince ||= Date.now()
    if (Date.now() - astraySince >= ASTRAY_MS) {
      astraySince = 0
      const away = Math.round(Math.hypot(at[0] - x, at[1] - y) / 100)
      if (astray && Date.now() - astray.at < ASTRAY_AGAIN_MS && Math.hypot(astray.x - x, astray.y - y) < ASTRAY_UNITS) {
        astray = null
        stale = [at[0], at[1]]
        note(`found again ${away} m from where the engine has you: its place is an old one (a teleport), not used until it changes`)
      } else {
        astray = { at: Date.now(), x, y }
        placed.value = null
        worker.postMessage({ type: 'lost' })
        lostAt = Date.now()
        ringSamples.length = 0
        note(`followed ${away} m from where you are: looked for again`)
        return
      }
    }
  } else astraySince = 0
  void api.invoke('minimapvision:place', x, y, worldId.value)
}
let detailGroup = ''
let groupOrigin: [number, number] | null = null
let detailPending = false
let retryDetailAt = 0
watch(
  world,
  (w) => {
    if (!w || reference.value?.key === w.key) return
    detailGroup = ''
    groupOrigin = null
    retryDetailAt = 0
    detailPending = false
    reference.value = null
    placed.value = null
    detail.value = 'shipped'
    worker.postMessage({ type: 'reference', key: w.key, url: new URL(mapImage(w), location.href).href })
  },
  { immediate: true },
)

/** The game's own map of the zone at full detail, for the worker to follow the map on instead. */
async function loadDetail(): Promise<void> {
  const w = world.value
  const ref = reference.value
  if (!w || !ref || ref.key !== w.key || detailPending || detailGroup === 'whole' || Date.now() < retryDetailAt) return
  let uv = store.nearby.position ? project(w, store.nearby.position) : null
  // A map panned away from the player needs detail at the centre of the viewport.
  if (placed.value && Date.now() - placed.value.at < IDLE_AFTER_MS) uv = centreOnMap() ?? uv
  if (!uv) return
  const [, , cols, rows] = w.sectors
  const col = detailGroupAt(uv[0], cols, groupOrigin?.[0])
  const row = detailGroupAt(uv[1], rows, groupOrigin?.[1])
  const group = `${w.key}:${col}:${row}`
  if (group === detailGroup) return
  detailPending = true
  detailGroup = group
  groupOrigin = [col, row]
  detail.value = 'loading'
  const got = await api.invoke('gamemap:detail', w.key, cols, rows, col, row).catch(() => null)
  if (detailGroup !== group) return
  if (!got) {
    detailPending = false
    detailGroup = ''
    retryDetailAt = Date.now() + 30_000
    detail.value = ref.detail ? 'ready' : 'shipped'
    return
  }
  if (got.kind === 'features') {
    if (got.whole) detailGroup = 'whole'
    worker.postMessage({ type: 'detail', key: w.key, features: got.data }, [got.data])
  } else {
    worker.postMessage({ type: 'detail', key: w.key, col, row, cols, rows, tiles: got.tiles }, got.tiles.map((t) => t.data))
  }
}

// ---- capture ----------------------------------------------------------------------------------

const video = document.createElement('video')
video.muted = true
// On the page (a near-invisible speck in the corner): a video off the page may never call back with
// its frames, which is how a stuck capture is told from a working one.
Object.assign(video.style, { position: 'fixed', left: '0', top: '0', width: '2px', height: '2px', opacity: '0.01', pointerEvents: 'none' })
document.body.appendChild(video)
let stream: MediaStream | null = null
let display: { bounds: { x: number; y: number; width: number; height: number }; scaleFactor: number } | null = null
const picture = new OffscreenCanvas(1, 1)
const pictureCtx = picture.getContext('2d', { willReadFrequently: true })!

/** A step that never ends (Windows not answering the capture request) is given up on. */
function within<T>(ms: number, what: string, job: Promise<T>, releaseLate?: (value: T) => void): Promise<T> {
  let expired = false
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      expired = true
      reject(new Error(`${what}: no answer in ${ms / 1000} s`))
    }, ms)
    job.then((value) => {
      clearTimeout(timer)
      if (expired) releaseLate?.(value)
      else resolve(value)
    }, (error) => {
      clearTimeout(timer)
      reject(error)
    })
  })
}

/** When the stream last gave a picture: one that stops giving them is started again. */
let frameAt = 0
function onFrame(): void {
  frameAt = Date.now()
  video.requestVideoFrameCallback(onFrame)
}
video.requestVideoFrameCallback(onFrame)
/** The stream gives no pictures: they are taken the slow way (main/gameMap.ts grab) meanwhile. */
let slow = false
/** Stream failures in a row: the first tried again at once (FIRST_RETRY_MS), and after three, the slow way. */
let failures = 0
const FIRST_RETRY_MS = 1_500
/** A capture is being started: no new one until it is done. */
let starting = false

async function startCapture(): Promise<void> {
  if (!slow) capture.value = 'starting'
  for (const track of stream?.getTracks() ?? []) track.stop()
  stream = null
  video.srcObject = null
  display = await api.invoke('gamemap:display', kind)
  const region = regionNow()
  note(
    `capture: asking for the screen; region ${region ? `${region.width}x${region.height} at ${region.x},${region.y}` : 'none'}, ` +
      `display ${display ? `${display.bounds.width}x${display.bounds.height} at ${display.bounds.x},${display.bounds.y}, ${display.scaleFactor * 100}%` : 'none'}, window ${window.innerWidth}x${window.innerHeight} at ${window.devicePixelRatio * 100}%`,
  )
  stream = await within(8_000, 'the screen capture request', navigator.mediaDevices.getDisplayMedia({ video: { frameRate: FPS.on }, audio: false }),
    (late) => late.getTracks().forEach((track) => track.stop()))
  fps = FPS.on
  const track = stream.getVideoTracks()[0]
  const s = track?.getSettings()
  note(`capture: got the screen, ${s?.width ?? '?'}x${s?.height ?? '?'} at ${s?.frameRate ?? '?'} fps ("${track?.label ?? '?'}")`)
  // The screen capture can end under us (a display or resolution change): start it again.
  const mine = stream
  track?.addEventListener('ended', () => {
    if (stream !== mine) return
    fail('the screen capture ended: starting it again')
    setTimeout(() => void retryCapture(), 1000)
  })
  video.srcObject = stream
  await within(5_000, 'playing the screen capture', video.play())
  // Playing is not enough: a stuck capture plays a 2×2 nothing. A real picture of the screen, or it failed.
  const asked = Date.now()
  while (video.videoWidth < 16 || frameAt < asked) {
    if (Date.now() - asked > 3_000) throw new Error(`the screen capture gives no pictures (${video.videoWidth}x${video.videoHeight})`)
    await new Promise((r) => setTimeout(r, 100))
  }
  note(`capture: playing, video ${video.videoWidth}x${video.videoHeight}${slow ? ': back from the slow way' : ''}`)
  slow = false
  failures = 0
  capture.value = 'on'
}

/** Start the capture; failed, try again in a while (logged each time), the slow way meanwhile. */
async function retryCapture(): Promise<void> {
  if (starting) return
  starting = true
  try {
    await startCapture()
  } catch (err) {
    for (const track of stream?.getTracks() ?? []) track.stop()
    stream = null
    video.srcObject = null
    // The first failure is tried again at once, still "starting": a window opened as the last one
    // closed (the region picked again) asks for the screen while the last one's capture of it is
    // still letting go, and Windows plays the new one only a moment later.
    if (++failures === 1) {
      note(`capture: ${String(err)}; trying again`)
      setTimeout(() => void retryCapture(), FIRST_RETRY_MS)
      return
    }
    fail(`no screen capture: ${String(err)}`)
    if (failures >= 3 && !slow) {
      slow = true
      note('capture: the stream gives no pictures, taking them the slow way meanwhile')
    }
    capture.value = slow ? 'slow' : 'failed'
    setTimeout(() => void retryCapture(), slow ? 60_000 : 10_000)
  } finally {
    starting = false
  }
}

/** The slow way from the start, the stream never asked for. */
async function startSlow(): Promise<void> {
  display = await api.invoke('gamemap:display', kind)
  slow = true
  capture.value = 'slow'
  note('capture: the slow way only')
}

/** A small JPEG of what the overlay sees, for Map V2 (now and then). */
const thumb = new OffscreenCanvas(1, 1)
let preview: string | null = null
async function makePreview(): Promise<void> {
  if (!picture.width || picture.width < 2) return
  const k = Math.min(1, 220 / Math.max(picture.width, picture.height))
  thumb.width = Math.round(picture.width * k)
  thumb.height = Math.round(picture.height * k)
  thumb.getContext('2d')!.drawImage(picture, 0, 0, thumb.width, thumb.height)
  const blob = await thumb.convertToBlob({ type: 'image/jpeg', quality: 0.7 })
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let bin = ''
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]!)
  preview = `data:image/jpeg;base64,${btoa(bin)}`
}

/** When the last picture was taken. */
let snapAt = 0
/** What the last pictures' copies took (ms), for the timings in the log. */
const grabMs: number[] = []
let soonTimer: ReturnType<typeof setTimeout> | null = null
/**
 * The next picture as soon as the last is done: FRAME_MS after the last one was taken, or now. Not
 * on the interval's next tick: a picture taking a little longer than FRAME_MS waited a whole tick
 * more, and the minimap ran at 4 a second, not 8 (2026-12-05). The interval stays, in case.
 */
function snapSoon(): void {
  if (soonTimer) return
  soonTimer = setTimeout(() => {
    soonTimer = null
    snap()
  }, Math.max(0, snapAt + FRAME_MS - Date.now()))
}
/** The screen capture's frame rate, as last asked. */
let fps = FPS.on
function setFps(want: number): void {
  const track = stream?.getVideoTracks()[0]
  if (!track || want === fps) return
  fps = want
  track.applyConstraints({ frameRate: want }).catch(() => undefined)
}

/** The part of the screen watched, as now set. */
const regionNow = (): { x: number; y: number; width: number; height: number } | null => region.value

/** This part of the screen, as a picture for the worker. */
function snap(): void {
  void loadDetail()
  const region = regionNow()
  if (busy && Date.now() - sentAt > WAIT_MS) {
    fail('the worker did not answer: going on without it')
    busy = false
  }
  if (busy || !reference.value || !display || !region) return
  // Gone a while: fewer pictures, and fewer frames of the screen.
  if (placed.value) placedSeenAt = Math.max(placedSeenAt, placed.value.at)
  const idle = Date.now() - placedSeenAt > (minimap ? MINIMAP_IDLE_AFTER_MS : IDLE_AFTER_MS)
  setFps(idle ? FPS.idle : FPS.on)
  if (Date.now() - snapAt < (slow ? Math.max(SLOW_FRAME_MS, idle ? IDLE_FRAME_MS : 0) : idle ? IDLE_FRAME_MS : 0)) return
  snapAt = Date.now()
  if (slow) return void grab(region)
  // A stream that stopped giving pictures (Windows does, after hours): started again.
  if (capture.value === 'on' && Date.now() - frameAt > 15_000 && !starting) {
    fail('the screen capture stopped giving pictures: starting it again')
    capture.value = 'failed'
    void retryCapture()
    return
  }
  if (capture.value !== 'on' || video.videoWidth < 16) return
  const perDip = video.videoWidth / display.bounds.width
  const sx = (region.x - display.bounds.x) * perDip
  const sy = (region.y - display.bounds.y) * perDip
  const sw = region.width * perDip
  const sh = region.height * perDip
  const fit = Math.min(1, PICTURE_PX / Math.max(sw, sh))
  const w = Math.max(1, Math.round(sw * fit))
  const h = Math.max(1, Math.round(sh * fit))
  if (picture.width !== w || picture.height !== h) {
    picture.width = w
    picture.height = h
  }
  pictureCtx.drawImage(video, sx, sy, sw, sh, 0, 0, w, h)
  if (!pictures++) note(`first picture: ${w}x${h} from ${Math.round(sw)}x${Math.round(sh)} at ${Math.round(sx)},${Math.round(sy)} of the ${video.videoWidth}x${video.videoHeight} screen`)
  send(w, h, pictureCtx.getImageData(0, 0, w, h).data, region.width / w)
}

/** The region the slow way: a fresh picture of the screen from the app, cut down to the region. */
async function grab(region: { width: number; height: number }): Promise<void> {
  const fit = Math.min(1, PICTURE_PX / (Math.max(region.width, region.height) * (display?.scaleFactor ?? 1)))
  const w = Math.max(16, Math.round(region.width * (display?.scaleFactor ?? 1) * fit))
  const h = Math.max(16, Math.round(region.height * (display?.scaleFactor ?? 1) * fit))
  busy = true
  sentAt = Date.now()
  let got: InvokeResult<'gamemap:grab'> = null
  const grabbing = performance.now()
  try {
    got = await api.invoke('gamemap:grab', w, h, kind)
  } catch (err) {
    fail(`slow capture: ${String(err)}`)
  }
  grabMs.push(performance.now() - grabbing)
  if (grabMs.length > 500) grabMs.shift()
  busy = false
  if (!got || !slow) {
    snapSoon()
    return
  }
  const data = new Uint8ClampedArray(got.rgba.buffer, got.rgba.byteOffset, got.rgba.byteLength).slice()
  // Shown on Map V2 like a stream picture.
  if (picture.width !== got.width || picture.height !== got.height) {
    picture.width = got.width
    picture.height = got.height
  }
  pictureCtx.putImageData(new ImageData(data, got.width, got.height), 0, 0)
  if (!pictures++) note(`first picture (slow way): ${got.width}x${got.height}`)
  send(got.width, got.height, data, region.width / got.width)
}

/**
 * The camera's cone on the minimap (shared/minimapCone.ts), to the maps: when it turned a few degrees,
 * and gone only after a few pictures without it (one missed on bright ground does not blink it).
 */
const CONE_TURN = 3
const CONE_GONE_AFTER = 4
let coneSent: Cone | null = null
let coneMisses = 0
function tellCone(cone: Cone | null): void {
  if (!cone) {
    if (coneSent && ++coneMisses >= CONE_GONE_AFTER) {
      coneSent = null
      void api.invoke('minimapvision:camera', null)
    }
    return
  }
  coneMisses = 0
  const turned = coneSent ? Math.abs(((cone.angle - coneSent.angle + 540) % 360) - 180) : 360
  if (turned < CONE_TURN) return
  coneSent = cone
  void api.invoke('minimapvision:camera', cone)
}

/** A picture to the worker, with where you are. */
function send(w: number, h: number, data: Uint8ClampedArray<ArrayBuffer>, css: number): void {
  cssPerPicture = css
  // The minimap is centred on you: the camera's cone read off it before the picture goes to the worker.
  if (minimap) {
    tellCone(minimapCone(data, w, h))
    measureRings(data, w, h, css)
  }
  busy = true
  sentAt = Date.now()
  // Where you are on the zone map: a lost map is looked for around you first (it opens on you).
  const pos = engineAt()
  const ref = reference.value
  const player = pos && world.value && ref ? project(world.value, pos).map((v, i) => v * (i ? ref.height : ref.width)) : null
  worker.postMessage({ type: 'frame', key: ref?.key, width: w, height: h, rgba: data, player }, [data.buffer])
}

// ---- drawing ----------------------------------------------------------------------------------

const icons = new Map<string, HTMLImageElement>()
function icon(src: string): HTMLImageElement {
  let img = icons.get(src)
  if (!img) {
    img = new Image()
    img.src = src
    img.onload = draw
    icons.set(src, img)
  }
  return img
}

const now = ref(Date.now())
const found = computed(() => !!placed.value && now.value - placed.value.at < Math.max(slow ? 3 * STALE_MS : STALE_MS, 3 * lastMs))

/** Tracked pets with spawns here: pinned, then those around you; each its colour. */
const pets = computed(() => {
  const data = spawns.value
  if (!data || !cfg.value.pets) return []
  const ids = [...new Set([...store.settings.hud.pinned, ...nearbyPets(store.nearby, data).map((n) => n.pet)])].filter((id) => !store.hiddenPet(id))
  return ids
    .map((id, i) => ({
      color: PET_COLORS[i % PET_COLORS.length]!,
      points: (data.pets[id] ?? []).flatMap((d) => d.worlds.filter((w) => w.world === worldId.value).flatMap((w) => w.points)),
    }))
    .filter((p) => p.points.length)
})
const gatherables = computed(() => (cfg.value.gatherables ? gatherLayers(gather.value, worldId.value, store.settings.gatherables.pinned, store.inView.objects) : []))
const spots = useSpotMarks(() => worldId.value, () => cfg.value.gatherables && store.settings.gatherables.respawnRings)
// A depleted spot's time left, by the minute.
const spotsNow = useNow(15_000, () => spots.value.some((s) => s.from !== null))

function draw(): void {
  const el = canvas.value
  if (!el) return
  const dpr = window.devicePixelRatio || 1
  const W = window.innerWidth
  const H = window.innerHeight
  if (el.width !== Math.round(W * dpr) || el.height !== Math.round(H * dpr)) {
    el.width = Math.round(W * dpr)
    el.height = Math.round(H * dpr)
  }
  const ctx = el.getContext('2d')!
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, W, H)
  // The minimap's window only watches.
  if (minimap) return
  // The part of the screen watched (Map V2 → Show the watched area): to see it lies on the map.
  if (cfg.value.showArea) {
    ctx.setLineDash([8, 5])
    ctx.lineWidth = 2
    ctx.strokeStyle = found.value ? '#30a46c' : '#3b82f6'
    ctx.strokeRect(1, 1, W - 2, H - 2)
    ctx.setLineDash([])
    ctx.font = '600 11px Inter Variable, Segoe UI, sans-serif'
    ctx.textAlign = 'left'
    const label = `${W}×${H} · ${found.value ? 'map found' : capture.value === 'on' ? 'looking' : capture.value === 'slow' ? 'looking (slow capture)' : `capture ${capture.value}`}`
    ctx.fillStyle = 'rgba(0,0,0,0.7)'
    ctx.fillRect(4, 4, ctx.measureText(label).width + 10, 18)
    ctx.fillStyle = '#ffffff'
    ctx.fillText(label, 9, 17)
  }
  const w = world.value
  const r = reference.value
  if (!found.value || !w || !r || r.key !== w.key) return
  const [a, b, c, d, e, f] = placed.value!.m as [number, number, number, number, number, number]
  const scale = Math.hypot(a, d)
  const at = (p: [number, number]): [number, number] => {
    const [u, v] = project(w, p)
    const x = u * r.width
    const y = v * r.height
    return [a * x + b * y + c, d * x + e * y + f]
  }
  const inside = ([x, y]: [number, number], pad: number): boolean => x > -pad && y > -pad && x < W + pad && y < H + pad

  // Gatherables: their icons, a little bigger as the map zooms in.
  const size = Math.min(26, Math.max(12, 8 + scale * 4))
  for (const layer of gatherables.value) {
    const img = icon(layer.icon)
    if (!img.complete) continue
    for (const p of layer.points) {
      const [x, y] = at(p)
      if (!inside([x, y], size)) continue
      // On a dark disc, seen on any ground. In view: full size, a thick white ring. The map's places not seen
      // there now (recharging, or not known): smaller, faint, a thin dashed ring.
      const s = layer.dim ? size * 0.7 : size
      ctx.globalAlpha = 1
      ctx.beginPath()
      ctx.arc(x, y, s / 2 + 1, 0, Math.PI * 2)
      ctx.fillStyle = layer.dim ? 'rgba(17, 24, 39, 0.35)' : 'rgba(17, 24, 39, 0.85)'
      ctx.fill()
      ctx.lineWidth = layer.dim ? 1 : 2.2
      ctx.strokeStyle = layer.dim ? 'rgba(156, 163, 175, 0.7)' : '#ffffff'
      ctx.setLineDash(layer.dim ? [2, 1.5] : [])
      ctx.stroke()
      ctx.setLineDash([])
      ctx.globalAlpha = layer.dim ? 0.45 : 1
      ctx.drawImage(img, x - s / 2, y - s / 2, s, s)
    }
  }
  ctx.globalAlpha = 1
  // Gathering spots: depleted ones ringed with their way back and time left, those just back ringed green.
  ctx.font = '600 11px Inter Variable, Segoe UI, sans-serif'
  ctx.textAlign = 'center'
  for (const s of spots.value) {
    const [x, y] = at(s.position)
    if (!inside([x, y], size + 10)) continue
    ctx.beginPath()
    if (s.state === 'back') {
      ctx.arc(x, y, size / 2 + 3, 0, Math.PI * 2)
      ctx.strokeStyle = '#4ade80'
      ctx.lineWidth = 3
      ctx.stroke()
      continue
    }
    // A grey ring (dashed while its delay is not known), its arc filling as it comes back: amber, green once it may be.
    const progress = spotProgress(s, spotsNow.value)
    const r = size / 2 + 2
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.strokeStyle = '#6b7280'
    ctx.lineWidth = 3
    ctx.setLineDash(progress === null ? [4, 3] : [])
    ctx.stroke()
    ctx.setLineDash([])
    if (progress !== null && progress > 0) {
      ctx.beginPath()
      ctx.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + progress * Math.PI * 2)
      ctx.strokeStyle = s.from !== null && s.from <= spotsNow.value ? '#4ade80' : '#f59e0b'
      ctx.stroke()
    }
    const label = spotLabel(s, spotsNow.value)
    if (label === null) continue
    ctx.lineWidth = 3
    ctx.strokeStyle = 'rgba(0,0,0,0.85)'
    ctx.strokeText(label, x, y + size / 2 + 11)
    ctx.fillStyle = '#e5e7eb'
    ctx.fillText(label, x, y + size / 2 + 11)
  }
  // Pets' spawns: dots in their colour.
  for (const pet of pets.value) {
    ctx.fillStyle = pet.color
    ctx.strokeStyle = '#09090b'
    ctx.lineWidth = 1.5
    for (const p of pet.points) {
      const [x, y] = at(p)
      if (!inside([x, y], 6)) continue
      ctx.beginPath()
      ctx.arc(x, y, 4.5, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
    }
  }
  // Hidden Cubes: golden diamonds; a Large Hidden Cube bigger and violet, outlined in gold.
  if (cfg.value.cubes) {
    for (const cube of store.cubes) {
      const [x, y] = at(cube.position)
      const k = isLargeCube(cube) ? 1.5 : 1
      if (!inside([x, y], 10 * k)) continue
      ctx.beginPath()
      ctx.moveTo(x, y - 9 * k)
      ctx.lineTo(x + 8 * k, y)
      ctx.lineTo(x, y + 9 * k)
      ctx.lineTo(x - 8 * k, y)
      ctx.closePath()
      ctx.fillStyle = k > 1 ? '#a855f7' : '#fbbf24'
      ctx.strokeStyle = k > 1 ? '#fbbf24' : '#78350f'
      ctx.lineWidth = 2
      ctx.fill()
      ctx.stroke()
    }
  }
  // Where you last died, in this zone: a skull.
  const death = store.pvpStats.death
  if (death && death.place.world === worldId.value) {
    const [x, y] = at(death.place.position)
    if (inside([x, y], 20)) drawSkull(ctx, x, y, 22)
  }
  // Enemies: pins with their names, red when they can attack you, grey when not (PvP off, outside the Abyss).
  if (cfg.value.enemies) {
    ctx.font = '600 11px Inter Variable, Segoe UI, sans-serif'
    ctx.textAlign = 'center'
    for (const enemy of store.enemies) {
      if (!enemy.position) continue
      const [x, y] = at(enemy.position)
      if (!inside([x, y], 40)) continue
      ctx.beginPath()
      ctx.arc(x, y - 14, 6, Math.PI * 0.85, Math.PI * 2.15)
      ctx.lineTo(x, y)
      ctx.closePath()
      const threat = store.isThreat(enemy)
      ctx.fillStyle = threat ? '#ef4444' : '#9ca3af'
      ctx.strokeStyle = threat ? '#450a0a' : '#1f2937'
      ctx.lineWidth = 1.5
      ctx.fill()
      ctx.stroke()
      ctx.lineWidth = 3
      ctx.strokeStyle = 'rgba(0,0,0,0.85)'
      ctx.strokeText(enemy.name, x, y - 24)
      ctx.fillStyle = threat ? '#fecaca' : '#e5e7eb'
      ctx.fillText(enemy.name, x, y - 24)
    }
  }
}
watch([() => placed.value?.m, found, gatherables, spots, spotsNow, pets, () => store.cubes, () => store.enemies, () => store.pvpStats.death, cfg, capture], draw)

// ---- the loop, and what the Map page shows ------------------------------------------------------

let reported: GameMapState | null = null
let reportedAt = 0
/** The timings (ms, pictures) sent this often at least, for the Map page. */
const TIMINGS_EVERY_MS = 2_000
/** And in the map's log this often: what a match takes, and the pictures a second it allows. */
const TIMINGS_LOG_MS = 30_000
let timingsLoggedAt = 0
let timingsPictures = 0
function report(): void {
  const at = Date.now()
  if (at - timingsLoggedAt >= TIMINGS_LOG_MS) {
    if (timingsLoggedAt) {
      const scale = minimap ? unitsPerScreenPixel() : null
      const copy = grabMs.length ? `, ${Math.round(grabMs.reduce((a, b) => a + b, 0) / grabMs.length)} ms a copy` : ''
      grabMs.length = 0
      note(`timing: ${lastMs} ms a match${copy}, ${((1000 * (pictures - timingsPictures)) / (at - timingsLoggedAt)).toFixed(1)} pictures a second${scale ? `, ${scale.toFixed(1)} game units a screen pixel` : ''}`)
    }
    timingsLoggedAt = at
    timingsPictures = pictures
  }
  const state: GameMapState = {
    status: !world.value ? 'nomap' : found.value ? 'found' : 'searching',
    world: worldId.value,
    inliers: found.value ? lastInliers : 0,
    score: found.value && lastScore !== undefined ? Math.round(lastScore * 100) : undefined,
    ms: lastMs,
    detail: detail.value,
    mode: lastMode,
    // A plain copy: a reactive one cannot be sent to the app (and every report after the first problem failed).
    error: lastError.value ? { ...lastError.value } : null,
    capture: capture.value,
    pictures,
  }
  // The dashboard requests the preview only while inspecting this map. Otherwise only what tells
  // something (main's own test), and the timings every few seconds: not each picture, 4 a second.
  const withPreview = preview !== null
  const now = Date.now()
  if (!withPreview && !gameMapChanged(state, reported) && now - reportedAt < TIMINGS_EVERY_MS) return
  reported = state
  reportedAt = now

  api.invoke('gamemap:report', withPreview ? { ...state, preview } : state, kind).catch((err: unknown) => {
    // Said once: Map V2 shows nothing new while this fails.
    if (!reportFailed) note(`report to Map V2 failed: ${String(err)}`)
    reportFailed = true
  })
  preview = null
}
let reportFailed = false
let encoding = false
const stopPreview = api.on('gamemap:preview', async () => {
  if (encoding) return
  encoding = true
  try {
    await makePreview()
    report()
  } catch {
    // Another request follows while visible.
  } finally {
    encoding = false
  }
})

/** Once a minute in the map log: how it went. */
const modes = new Map<string, number>()
let statsTimer: ReturnType<typeof setInterval> | null = null
function logStats(): void {
  const list = [...modes.entries()].map(([m, n]) => `${m} ${n}`).join(', ')
  note(`last minute: ${list || 'no pictures'}; capture ${capture.value}, ${detail.value} map, zone ${worldId.value ?? '?'}`)
  modes.clear()
}

let snapTimer: ReturnType<typeof setInterval> | null = null
let tickTimer: ReturnType<typeof setInterval> | null = null
onMounted(() => {
  snapTimer = setInterval(snap, FRAME_MS)
  tickTimer = setInterval(() => {
    now.value = Date.now()
    report()
  }, 250)
  note(`overlay opened (${window.innerWidth}x${window.innerHeight})`)
  // Once the settings are in: the region is the overlay's own, and the log should say which.
  // The game's minimap only ever the slow way (main/screenShot.ts): the stream would not start on
  // the owner's PC, and the game crashed while it was tried.
  const start = minimap ? (): void => void startSlow() : (): void => void retryCapture()
  if (store.ready) start()
  else {
    const stop = watch(
      () => store.ready,
      (ok) => {
        if (!ok) return
        stop()
        start()
      },
    )
  }
  statsTimer = setInterval(logStats, 60_000)
})
onBeforeUnmount(() => {
  if (snapTimer) clearInterval(snapTimer)
  if (soonTimer) clearTimeout(soonTimer)
  if (statsTimer) clearInterval(statsTimer)
  if (tickTimer) clearInterval(tickTimer)
  for (const track of stream?.getTracks() ?? []) track.stop()
  stopPreview()
  worker.terminate()
  video.remove()
})
</script>

<template>
  <canvas ref="canvas" class="pointer-events-none fixed inset-0 size-full" />
</template>
