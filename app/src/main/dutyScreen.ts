/**
 * The game's Journal open on its Duty tab, told by looking at the screen: once the duty board is
 * loaded, opening it again sends nothing the app can read (its `41 8D` comes as it closes,
 * 2026-11-26), so the duty window opens as the tab is seen. Nothing to learn and in any language:
 * the screen's top band is looked at a few times a second while the game is in front and you are not
 * fighting, the Journal's title and which of its tabs is lit read off it (shared/journalTab.ts).
 *
 * Closed by its X while the tab is up, the window waits for the tab to go and come back.
 */
import { screen, type Display } from 'electron'
import { isDutyTab, JOURNAL_BAND, journalSaid, lookAtJournal } from '../shared/journalTab.ts'
import { lastGrey, screenGrey } from './screenGrey.ts'
import { log } from './tracker.ts'
import { overlayBounds, shownOverlayBounds } from './windows.ts'

/** The picture: half the display's size (the tabs' letters still a few spots wide). */
const SCALE = 0.5
/** A look this often: the window opens and closes within it, about (600 felt slow, 2026-12-04). */
const EVERY_MS = 250
/** Looks in a row without the tab before it is gone (about half a second). */
const GONE_AFTER = 2

let timer: NodeJS.Timeout | null = null
let busy = false
let up = false
let misses = 0
/** The last look logged, and the last reason not to look: a look every few seconds is, and every change of reason. */
let loggedAt = 0
let lastWhyNot: string | null = null
/** A look in the log every this long, the tab or not: what the screen gave (2026-12-04: none seen, nothing said). */
const LOG_EVERY_MS = 5_000

export interface DutyScreenWatch {
  /** Why the screen is not looked at now (the game not in front, a fight...), or null when it is. */
  notLooking: () => string | null
  seen: () => void
  gone: () => void
}

/** The display the game is on: the Unified HUD's, else the primary. */
function gameDisplay(): Display {
  const hud = overlayBounds('unified')
  return hud ? screen.getDisplayMatching(hud) : screen.getPrimaryDisplay()
}

export function watchDutyScreen(w: DutyScreenWatch): void {
  timer ??= setInterval(() => void look(w), EVERY_MS)
}

async function look(w: DutyScreenWatch): Promise<void> {
  if (busy) return
  const whyNot = w.notLooking()
  if (whyNot !== lastWhyNot) {
    lastWhyNot = whyNot
    log(whyNot ? `duty screen: not looking, ${whyNot}` : 'duty screen: looking')
  }
  if (whyNot) return
  busy = true
  const started = Date.now()
  try {
    const display = gameDisplay()
    const size = { width: Math.round(display.size.width * SCALE), height: Math.round(display.size.height * SCALE) }
    const pic = await screenGrey(display, size, shownOverlayBounds(), JOURNAL_BAND)
    if (!pic) {
      if (Date.now() - loggedAt >= LOG_EVERY_MS) {
        loggedAt = Date.now()
        log('duty screen: no picture of the screen')
      }
      return
    }
    const l = lookAtJournal(pic, size.height)
    if (Date.now() - loggedAt >= LOG_EVERY_MS) {
      loggedAt = Date.now()
      log(`duty screen: ${journalSaid(l)} (${pic.width}x${pic.height} of ${size.width}x${size.height}, ${Date.now() - started} ms, the copy ${lastGrey.copyMs} ms by the ${lastGrey.how})`)
    }
    if (isDutyTab(l, up)) {
      misses = 0
      if (!up) {
        up = true
        log(`duty screen: the Duty tab seen (${journalSaid(l)})`)
        w.seen()
      }
    } else if (up) {
      log(`duty screen: the Duty tab missed (${journalSaid(l)}), ${misses + 1} of ${GONE_AFTER}`)
      if (++misses >= GONE_AFTER) {
        up = false
        w.gone()
      }
    }
  } catch (err) {
    // No picture this time (the screen locked, a display going away): the next look tries again.
    if (Date.now() - loggedAt >= LOG_EVERY_MS) {
      loggedAt = Date.now()
      log(`duty screen: ${String(err)}`)
    }
  } finally {
    busy = false
  }
}
