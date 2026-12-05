/**
 * Markers on the game's own map: a transparent, click-through window over the part of the screen
 * where you keep the game's map open (picked once, by dragging a box). The window's page captures
 * that part of the screen, finds the zone's map on it (renderer/src/workers/mapVision.ts) and draws
 * the markers where they fall on it, following the game's map as it is zoomed and moved.
 *
 * The window is always kept out of screen captures (Windows' "exclude from capture"): its own
 * markers must never be in the picture it matches, so they never show in recordings either.
 * The approach (capture a region, match it against the zone's map image, draw over it) is
 * problem-xyz's Aion 2 - Map Overlay's, with the author's leave; the code is this app's own.
 *
 * The same watches the game's minimap (`minimapVision`): it is always north up and centred on you,
 * so where it is found on the zone map is where you are, told to the engine as you move
 * (renderer/src/pages/GameMapPage.vue). Each is a `watcher`, with its own window, region and state.
 */
import { BrowserWindow, desktopCapturer, screen, session, shell } from 'electron'
import { join } from 'node:path'
import { broadcast, send } from './broadcast.ts'
import { game } from './game.ts'
import { copyScreen } from './screenCopy.ts'
import { screenShot } from './screenShot.ts'
import { settings } from './settings.ts'
import { gameMapLogPath, glog } from './gameMapLog.ts'
import { keepTransparent, load, gameMapHidden, panelVisible } from './windows.ts'
import { gameMapChanged, type GameMapState, type VisionKind } from '../shared/gameMap.ts'
import type { Rect } from '../shared/settings.ts'

const alive = (w: BrowserWindow | null): w is BrowserWindow => !!w && !w.isDestroyed()

const PREFS: Electron.WebPreferences = {
  preload: join(__dirname, '../preload/index.js'),
  sandbox: true,
  contextIsolation: true,
  nodeIntegration: false,
  backgroundThrottling: false,
  spellcheck: false,
}

/** The windows' pages, and the map log's prefix, by watcher. */
const PAGES: Record<VisionKind, { page: string; pick: string; log: string }> = {
  gameMap: { page: 'gamemap', pick: 'regionpick', log: '' },
  minimapVision: { page: 'minimapvision', pick: 'regionpickminimap', log: 'minimap: ' },
}

function watcher(kind: VisionKind) {
  const { page, pick: pickPage, log: prefix } = PAGES[kind]
  const say = (line: string): void => glog(prefix + line)
  let overlay: BrowserWindow | null = null
  let picker: BrowserWindow | null = null
  let awake = false
  let state: GameMapState = { status: 'off', world: null, inliers: 0, ms: 0 }
  const statusListeners = new Set<(status: GameMapState['status'], was: GameMapState['status']) => void>()

  /** The display the region is on, as the page needs it to cut the region out of the screen. */
  function regionDisplay(): { bounds: Rect; scaleFactor: number } | null {
    const region = settings.get(kind).region
    if (!region) return null
    const d = screen.getDisplayMatching(region)
    return { bounds: d.bounds, scaleFactor: d.scaleFactor }
  }

  /**
   * On, with a region, and the game running (the app may stay awake without it: Settings → Sleep while
   * Aion 2 is closed off); for the game's minimap, only while our minimap shows. No pictures for nothing.
   */
  function wanted(): boolean {
    const { enabled, region } = settings.get(kind)
    return enabled && !!region && game.running() && (kind !== 'minimapVision' || settings.get('minimap').enabled)
  }

  function createOverlay(): void {
    const { region } = settings.get(kind)
    if (gameMapHidden() || !awake || !wanted() || !region || alive(overlay)) return
    const win = new BrowserWindow({
      ...region,
      show: false,
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      focusable: false,
      skipTaskbar: true,
      hasShadow: false,
      alwaysOnTop: true,
      webPreferences: PREFS,
    })
    overlay = win
    keepTransparent(win)
    win.setAlwaysOnTop(true, 'screen-saver')
    win.setIgnoreMouseEvents(true)
    // Never in the picture it matches (nor in recordings).
    win.setContentProtection(true)
    win.once('ready-to-show', () => {
      if (!alive(win)) return
      win.showInactive()
      const b = win.getBounds()
      if (b.x !== region.x || b.y !== region.y || b.width !== region.width || b.height !== region.height) say(`overlay window is ${b.width}x${b.height} at ${b.x},${b.y}, not where asked`)
    })
    win.on('closed', () => {
      if (overlay === win) overlay = null
    })
    load(win, page)
    say(`watching ${region.width}x${region.height} at ${region.x},${region.y}`)
  }

  function closeOverlay(): void {
    if (alive(overlay)) overlay.destroy()
    overlay = null
    setState({ status: 'off', world: null, inliers: 0, ms: 0 })
  }

  function setState(next: GameMapState, withPreview = true): void {
    const was = state.status
    state = next
    // Map V2 shows the game map's; the minimap's is asked for (`gamemap:get`).
    if (kind === 'gameMap') broadcast('gamemap:state', withPreview && panelVisible() ? state : { ...state, preview: undefined }, ['panel'])
    if (next.status !== was) for (const fn of statusListeners) fn(next.status, was)
  }

  return {
    state: (): GameMapState => state,
    display: regionDisplay,
    /** Whether this frame is the watcher's window's (the screen capture is for those only). */
    owns: (frame: { processId: number; routingId: number } | null | undefined): boolean =>
      alive(overlay) && frame?.processId === overlay.webContents.mainFrame.processId && frame?.routingId === overlay.webContents.mainFrame.routingId,
    /** Its status changing (found, lost): the merchant window closes when the game's map comes back. */
    onStatus(fn: (status: GameMapState['status'], was: GameMapState['status']) => void): () => void {
      statusListeners.add(fn)
      return () => statusListeners.delete(fn)
    },
    requestPreview(): void {
      if (panelVisible()) send(overlay, 'gamemap:preview', true)
    },

    /** Drag a box around the game's map: a dimmed layer over the display the pointer is on. */
    pick(): void {
      if (alive(picker)) return picker.focus()
      const d = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
      say(
        `picking on display ${d.id} ${d.bounds.width}x${d.bounds.height} at ${d.bounds.x},${d.bounds.y}, ${d.scaleFactor * 100}% ` +
          `(displays: ${screen.getAllDisplays().map((x) => `${x.id} ${x.bounds.width}x${x.bounds.height} at ${x.bounds.x},${x.bounds.y} ${x.scaleFactor * 100}%`).join('; ')})`,
      )
      const win = new BrowserWindow({
        ...d.bounds,
        show: false,
        frame: false,
        transparent: true,
        backgroundColor: '#00000000',
        resizable: false,
        movable: false,
        skipTaskbar: true,
        hasShadow: false,
        alwaysOnTop: true,
        webPreferences: PREFS,
      })
      picker = win
      keepTransparent(win)
      win.setAlwaysOnTop(true, 'screen-saver')
      win.once('ready-to-show', () => {
        if (!alive(win)) return
        win.show()
        win.focus()
      })
      win.on('closed', () => {
        if (picker === win) picker = null
      })
      load(win, pickPage)
    },

    /** The box dragged on the picker, in its own coordinates; null when it was cancelled. */
    setRegion(box: Rect | null, view: { width: number; height: number } | null = null): void {
      const origin = alive(picker) ? picker.getBounds() : null
      if (alive(picker)) picker.destroy()
      picker = null
      if (!box || !origin) return
      // The box is in the picker page's pixels: scaled by how big the page really was against the
      // window (they differ when Windows sizes the window otherwise than asked, on a scaled display).
      const kx = view && view.width > 0 ? origin.width / view.width : 1
      const ky = view && view.height > 0 ? origin.height / view.height : 1
      const region = {
        x: Math.round(origin.x + box.x * kx),
        y: Math.round(origin.y + box.y * ky),
        width: Math.round(box.width * kx),
        height: Math.round(box.height * ky),
      }
      const d = screen.getDisplayMatching(region)
      say(
        `region ${region.width}x${region.height} at ${region.x},${region.y}: box ${Math.round(box.width)}x${Math.round(box.height)} at ${Math.round(box.x)},${Math.round(box.y)} ` +
          `on the picker ${origin.width}x${origin.height} at ${origin.x},${origin.y} (page ${view ? `${view.width}x${view.height}` : '?'}), ` +
          `display ${d.id} ${d.bounds.width}x${d.bounds.height} at ${d.bounds.x},${d.bounds.y}, ${d.scaleFactor * 100}%`,
      )
      closeOverlay()
      settings.set(kind, { ...settings.get(kind), region, enabled: true })
      createOverlay()
    },

    /**
     * Start over (Map V2's button): a new window, so a new screen capture and a new search from
     * scratch. The zone's detail is kept, so this takes a second or so.
     */
    restart(): void {
      say('restarted by hand')
      closeOverlay()
      createOverlay()
    },

    /** A line from the overlay's page for the map log. */
    log(line: string): void {
      say(`overlay: ${line.slice(0, 500)}`)
    },

    /**
     * The region as a picture, w × h, RGBA: the slow way, for when the screen capture stream gives
     * no pictures (Windows sometimes stops feeding it after hours), and the only way for the game's
     * minimap. The engine's copy of the region alone (screenCopy.ts, a few milliseconds), else a
     * fresh capture of the whole screen (screenShot.ts, some 400 ms), so it does not get stuck the
     * way the stream does.
     */
    async grab(w: number, h: number): Promise<{ width: number; height: number; rgba: Uint8Array } | null> {
      const region = settings.get(kind).region
      if (!region || !(w >= 16 && h >= 16 && w <= 2048 && h <= 2048)) return null
      const copied = await copyScreen(region, w, h, true)
      if (copied) return { width: w, height: h, rgba: copied }
      const d = screen.getDisplayMatching(region)
      // At most the display's own size (its DIPs, not its pixels): enough to match on, a third less to
      // hold, and the duty board's size, so one picture serves both (screenShot.ts).
      const scale = Math.min(1, Math.max(w / region.width, h / region.height))
      const size = { width: Math.ceil(d.bounds.width * scale), height: Math.ceil(d.bounds.height * scale) }
      const shot = await screenShot(d, size)
      if (!shot) return null
      const k = shot.getSize().width / d.bounds.width
      const cut = shot
        .crop({ x: Math.round((region.x - d.bounds.x) * k), y: Math.round((region.y - d.bounds.y) * k), width: Math.round(region.width * k), height: Math.round(region.height * k) })
        .resize({ width: w, height: h, quality: 'good' })
      const { width, height } = cut.getSize()
      // The bitmap is BGRA: swapped to RGBA, the picture's order.
      const rgba = cut.toBitmap()
      for (let i = 0; i < rgba.length; i += 4) {
        const b = rgba[i]!
        rgba[i] = rgba[i + 2]!
        rgba[i + 2] = b
      }
      return rgba.length === width * height * 4 ? { width, height, rgba } : null
    },

    /** What the overlay's page last said about the game's map (shown on the Map page). */
    report(next: GameMapState): void {
      // Kept for the log: what changed, and what went wrong (each error once).
      if (next.status !== state.status || next.detail !== state.detail || next.capture !== state.capture) say(`${next.status}, capture ${next.capture ?? '?'}, ${next.detail ?? '?'} map${next.world ? `, zone ${next.world}` : ''}`)
      if (next.error && next.error.at !== state.error?.at) say(`${next.error.text}`)
      const merged = { ...next, preview: next.preview === undefined ? state.preview : next.preview }
      const changed = gameMapChanged(next, state)
      if (changed || next.preview !== undefined) setState(merged, next.preview !== undefined)
      else state = merged
    },

    /** The game is up (or not): the overlay goes with the other overlays. */
    setAwake(on: boolean): void {
      awake = on
      if (on) createOverlay()
      else closeOverlay()
    },

    /** Settings changed: open, close or move the overlay to match. */
    apply(): void {
      const { region } = settings.get(kind)
      if (gameMapHidden() || !wanted() || !region) return closeOverlay()
      if (alive(overlay)) {
        const b = overlay.getBounds()
        if (b.x !== region.x || b.y !== region.y || b.width !== region.width || b.height !== region.height) overlay.setBounds(region)
        return
      }
      createOverlay()
    },
  }
}

/** Markers on the game's map. */
export const gameMap = watcher('gameMap')
/** Where you are, from the game's minimap. */
export const minimapVision = watcher('minimapVision')
/** The one a window speaks for (its pages say which: the game map's when they do not). */
export const visionOf = (kind: unknown): ReturnType<typeof watcher> => (kind === 'minimapVision' ? minimapVision : gameMap)

/** The map log, opened in the text editor (both watchers write to it). */
export function openGameMapLog(): void {
  glog('log opened from Map V2')
  void shell.openPath(gameMapLogPath())
}
/** Map V2's status changing (found, lost): the merchant window closes when the game's map comes back. */
export const onGameMapStatus = gameMap.onStatus

/** The game is up (or not): the overlays go with the other overlays. */
export function setGameMapAwake(on: boolean): void {
  gameMap.setAwake(on)
  minimapVision.setAwake(on)
}

/** Settings changed: open, close or move the overlays to match. */
export function applyGameMap(): void {
  gameMap.apply()
  minimapVision.apply()
}

export function startGameMap(): void {
  // The game started or closed: the watchers with it.
  game.onChange(() => applyGameMap())
  // The overlay's page asks for the screen its region is on; nothing else in the app captures it.
  session.defaultSession.setDisplayMediaRequestHandler(
    (request, callback) => {
      // By the window, not the frame object: the frame may be handed over as another object.
      const from = (['gameMap', 'minimapVision'] as const).find((k) => visionOf(k).owns(request.frame))
      const fromOverlay = !!from
      const region = from ? settings.get(from).region : null
      if (!fromOverlay || !region) {
        glog(`screen capture asked for ${fromOverlay ? 'with no region picked' : 'by another window'}: refused`)
        return callback({})
      }
      const display = screen.getDisplayMatching(region)
      void desktopCapturer
        .getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } })
        .then((sources) => {
          const source = sources.find((s) => s.display_id === String(display.id)) ?? sources[0]
          glog(
            `screen capture: display ${display.id} (${display.bounds.width}x${display.bounds.height} at ${display.bounds.x},${display.bounds.y}, ${display.scaleFactor * 100}%), ` +
              `screens offered ${sources.map((s) => `${s.display_id || '?'} "${s.name}"`).join(', ') || 'none'}, using ${source ? `${source.display_id || '?'} "${source.name}"` : 'none'}`,
          )
          callback(source ? { video: source } : {})
        })
        .catch((err: unknown) => {
          glog(`no screen to capture: ${String(err)}`)
          callback({})
        })
    },
    { useSystemPicker: false },
  )
}
