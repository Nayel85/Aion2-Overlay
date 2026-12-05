/**
 * The game's Journal open on its Duty tab, read off a grey picture of the screen's top band: in any
 * language, as no word is read (Duty in English, Vocations in French). The Journal's title in the top
 * left corner (its emblem and "Journal": journalTitle.ts), and its four tabs centred at the top, the
 * one open drawn white with a blue glow under it, the others grey: the Duty tab is the third. From the
 * owner's 2026-12-04 screenshots (2576 x 1074, English on Duty, French on Episodes), at half size:
 * the open tab's brightest 250-255 and its glow 185-208, the others 138-144 and 33-45; on the screen
 * itself, the Duty tab 251 and 251, the others 214-217 and 56-69.
 */
import { JOURNAL_TITLE } from './journalTitle.ts'
import { prepare, resize, search, type Grey, type Prepared } from './templateMatch.ts'

/** The band looked at: this share of the display's height from its top (the title and the tabs). */
export const JOURNAL_BAND = 0.12
/** The tabs' centres: from the screen's middle, in shares of its height (the interface scales with it). */
const TABS = [-0.267, -0.0894, 0.0894, 0.267]
const DUTY = 2
/** A tab's name: this tall a box (shares of the height) around its centre, this high on the screen. */
const NAME_Y = 0.07
const NAME_HALF_WIDTH = 0.045
const NAME_HALF_HEIGHT = 0.016
/** The glow under the open tab: between these heights. */
const GLOW_TOP = 0.086
const GLOW_BOTTOM = 0.097
/** The title: in this corner (shares of the height), at these sizes around the expected one. */
const TITLE_CORNER = 0.25
const TITLE_SCALES = [0.9, 1, 1.1]

/** What a look found: how alike the title, and each tab's brightest and glow. */
export interface JournalLook {
  title: number
  tabs: { name: number; glow: number }[]
}

/**
 * Thresholds: to be seen, and (looser) to stay seen. The title only tells the Journal from another
 * window with tabs alike (0.84 alike in English, 0.71 in French): the lit tab tells the rest.
 */
const SEEN = { title: 0.55, name: 200, glow: 120 }
const STAY = { title: 0.45, name: 170, glow: 90 }
/**
 * Another tab with its glow this bright: the one open, so not the Duty tab. The glow tells, not the
 * name: the tabs not open are grey at 138-144 in the screenshots but 214-217 on the screen itself
 * (2026-12-04, the Duty tab missed for that), their glow at 56-69 there.
 */
const OTHER_GLOW = 120

const TITLE: Grey = { width: JOURNAL_TITLE.width, height: JOURNAL_TITLE.height, spots: Uint8Array.from(atob(JOURNAL_TITLE.grey), (c) => c.charCodeAt(0)) }
let titles: { height: number; list: Prepared[] } | null = null

/** The title's sizes for a picture `height` spots tall for the whole display. */
function titlesFor(height: number): Prepared[] {
  if (titles?.height === height) return titles.list
  const base = height / (JOURNAL_TITLE.displayHeight * JOURNAL_TITLE.scale)
  const list = TITLE_SCALES.map((s) => prepare(resize(TITLE, Math.max(4, Math.round(TITLE.width * base * s)), Math.max(4, Math.round(TITLE.height * base * s)))))
  titles = { height, list }
  return list
}

/** The share of a box's spots at or above which its top tenth starts, and their mean. */
function topTenth(pic: Grey, x0: number, y0: number, x1: number, y1: number): { max: number; mean: number } {
  const values: number[] = []
  for (let y = Math.max(0, y0); y < Math.min(pic.height, y1); y++) for (let x = Math.max(0, x0); x < Math.min(pic.width, x1); x++) values.push(pic.spots[y * pic.width + x]!)
  if (!values.length) return { max: 0, mean: 0 }
  values.sort((a, b) => a - b)
  const top = values.slice(Math.floor(values.length * 0.9))
  return { max: values[values.length - 1]!, mean: top.reduce((a, b) => a + b, 0) / top.length }
}

/**
 * The band (`pic`, the top JOURNAL_BAND of a picture `height` spots tall for the whole display) against
 * the Journal: the title's likeness, each tab's brightest and glow.
 */
export function lookAtJournal(pic: Grey, height: number): JournalLook {
  const corner = Math.round(height * TITLE_CORNER)
  let title = 0
  for (const t of titlesFor(height)) title = Math.max(title, search(pic, t, { x: 0, y: 0, width: corner, height: pic.height }).score)
  const mid = pic.width / 2
  const tabs = TABS.map((off) => {
    const x = mid + off * height
    const name = topTenth(pic, Math.round(x - NAME_HALF_WIDTH * height), Math.round((NAME_Y - NAME_HALF_HEIGHT) * height), Math.round(x + NAME_HALF_WIDTH * height), Math.round((NAME_Y + NAME_HALF_HEIGHT) * height))
    const glow = topTenth(pic, Math.round(x - 0.05 * height), Math.round(GLOW_TOP * height), Math.round(x + 0.05 * height), Math.round(GLOW_BOTTOM * height))
    return { name: name.max, glow: Math.round(glow.mean) }
  })
  return { title, tabs }
}

/** Whether a look is the Duty tab open: on less when it already was (`stayUp`). */
export function isDutyTab(l: JournalLook, stayUp: boolean): boolean {
  const need = stayUp ? STAY : SEEN
  const duty = l.tabs[DUTY]!
  return l.title >= need.title && duty.name >= need.name && duty.glow >= need.glow && l.tabs.every((t, i) => i === DUTY || t.glow < OTHER_GLOW)
}

export const journalSaid = (l: JournalLook): string =>
  `title ${l.title.toFixed(2)} alike, tabs ${l.tabs.map((t) => `${t.name}/${t.glow}`).join(' ')}`
