/**
 * Each of your characters' sheet (shared/charSheet.ts), as the game sends it: its stats on every
 * zone entry, its skills, specialities and genus boards too, its titles as it logs in. Copied as
 * the code aion2lab.dev's build optimizer reads (the Characters page).
 *
 * Whose a part is: the character `33 36` names next (the titles come before it, at the login), or
 * the one in the world now; the character selection screen starts over. Going from one character
 * to the next, the next one's come before it is named, the selection screen not told (Nayell's
 * combat power 4 s before its `33 36`, taken as Nayel's, 2026-12-08): what comes is held a moment,
 * and a character named meanwhile takes it.
 *
 * Kept across restarts in `<userData>/char-sheets.json`.
 */
import { app, clipboard } from 'electron'
import { gzipSync } from 'node:zlib'
import { characterId, ncsoftRegion } from '../shared/characters.ts'
import { SHEET_CODE_PREFIX, sheetExport, type CharSheet, type CharSheets } from '../shared/charSheet.ts'
import { serverName } from '../shared/servers.ts'
import { broadcast } from './broadcast.ts'
import { characterStore } from './characters.ts'
import { dataFile } from './dataFile.ts'
import { log, tracker } from './tracker.ts'

let sheets: CharSheets = {}
/** The character in the world: null from the selection screen until `33 36` names one. */
let owner: string | null = null
/** What came while no one was named: theirs once named. */
let pending: CharSheet = {}
/** The combat power told while no one was named: the characters' store's once named (it keeps it, not the sheet). */
let pendingPower: { value: number; at: number } | null = null
/**
 * Your buffs now (the buffs overlay's, while it is on): kept with the stats, the export says them. A
 * fight's only, as Abyss Logs lists them: none of Nayoul's 29 passives, set bonuses and account
 * rewards (Abyss Tier Rewards) were in its export.
 */
let buffs: number[] = []
/** What comes is held this long: a character named meanwhile is its own (the next one's come 3-4 s before it). */
const HOLD_MS = 8_000
/** The parts and combat power held, the character in the world when they came. */
let held: { owner: string; part: CharSheet; power: { value: number; at: number } | null } | null = null
let heldTimer: ReturnType<typeof setTimeout> | null = null
/** Longer than this, an effect is an account's, not a fight's (the buffs overlay's rule). */
const ACCOUNT_BUFF_MS = 24 * 3_600_000

const file = dataFile('char-sheets.json', 2_000)

/** The parts held: the character in the world's after all. */
function release(): void {
  if (heldTimer) clearTimeout(heldTimer)
  heldTimer = null
  const h = held
  held = null
  if (!h) return
  if (Object.keys(h.part).length) store(h.owner, h.part)
  if (h.power) characterStore.combatPower(h.owner, h.power.value, h.power.at)
}
/** A part or the combat power come: held a moment (HOLD_MS) for the character in the world, or for the one named next. */
function hold(part: CharSheet, power: { value: number; at: number } | null): void {
  if (!owner) {
    pending = { ...pending, ...part }
    if (power) pendingPower = power
    return
  }
  if (held && held.owner !== owner) release()
  held = { owner, part: { ...held?.part, ...part }, power: power ?? held?.power ?? null }
  if (heldTimer) clearTimeout(heldTimer)
  heldTimer = setTimeout(release, HOLD_MS)
}
const keep = (part: CharSheet): void => hold(part, null)

function store(owner: string, part: CharSheet): void {
  sheets = { ...sheets, [owner]: { ...sheets[owner], ...part } }
  file.save(() => sheets)
  // Its code can be copied now: the Characters page shows its button.
  // Its code can be copied now (the Characters page); its specialities changed (the Skills and Inventory pages).
  if (part.stats || part.specialities) broadcast('charsheet:changed', charSheets.seen())
}

/**
 * A speciality picked in game (`07 39`): its slots set in the list last read (held or kept), the
 * others as they were. Kept at once while you play: no login's parts are waiting for their owner.
 */
function pickSpeciality(skill: number, slots: [number, number][], at: number): void {
  if (!owner) return
  const list = (held?.owner === owner ? held.part.specialities : undefined) ?? sheets[owner]?.specialities
  if (!list) return
  const was = list.list.find((s) => s.skill === skill)?.slots ?? []
  const set = new Map(was)
  for (const [slot, id] of slots) {
    if (id) set.set(slot, id)
    else set.delete(slot)
  }
  const picked = { skill, slots: [...set].sort((a, b) => a[0] - b[0]) as [number, number][] }
  const part = { specialities: { at, list: [...list.list.filter((s) => s.skill !== skill), picked] } }
  if (held?.owner === owner) keep(part)
  else store(owner, part)
  log(`character sheet: speciality ${slots.map(([slot, id]) => `${skill} slot ${slot} = ${id}`).join(', ')}`)
}

export const charSheets = {
  /** A character's sheet as last read; null when never. */
  get: (id: string): CharSheet | null => sheets[id] ?? null,
  /** When each character's stats were last read, by id: whose code can be copied. */
  seen: (): Record<string, number> => Object.fromEntries(Object.entries(sheets).flatMap(([id, s]) => (s.stats ? [[id, s.stats.at]] : []))),
  /** A character's code, copied to the clipboard; null when their stats were never read. */
  copy(id: string): string | null {
    const sheet = sheets[id]
    const c = characterStore.all()[id]
    if (!sheet || !c) return null
    const json = sheetExport(
      sheet,
      { name: c.name, className: c.className, level: c.level, gearScore: c.gearScore, combatPower: c.combatPower, server: c.server, serverName: serverName(c.server), region: ncsoftRegion(c.server) },
      `Nayel Overlay ${app.getVersion()}`,
      Date.now(),
    )
    if (!json) return null
    const code = SHEET_CODE_PREFIX + gzipSync(Buffer.from(JSON.stringify(json))).toString('base64url')
    clipboard.writeText(code)
    log(`character sheet: ${c.name}'s code copied (${code.length} characters)`)
    return code
  },
}

export function startCharSheets(): void {
  sheets = (file.read() as CharSheets | null) ?? {}
  tracker.onEvent('characterList', () => {
    release()
    owner = null
    pending = {}
    pendingPower = null
  })
  tracker.onEvent('me', (ev) => {
    const id = characterId(ev.server, ev.name)
    // Another character: what was held is its own; the same one (a zone change): the held go to it anyway.
    if (held) {
      pending = { ...held.part, ...pending }
      pendingPower = pendingPower ?? held.power
      held = null
      if (heldTimer) clearTimeout(heldTimer)
      heldTimer = null
    }
    owner = id
    const was = pending
    pending = {}
    if (Object.keys(was).length) store(owner, was)
    if (pendingPower) characterStore.combatPower(owner, pendingPower.value, pendingPower.at)
    pendingPower = null
  })
  tracker.onEvent('buffs', (ev) => {
    buffs = (ev.buffs ?? []).filter((b) => !b.debuff && !b.passive && b.endsAt !== null && b.endsAt - b.startedAt < ACCOUNT_BUFF_MS).map((b) => b.id)
  })
  tracker.onEvent('sheet', (ev) => {
    const at = ev.ts ?? Date.now()
    switch (ev.part) {
      case 'stats':
        return keep({ stats: { at, values: ev.stats, buffs } })
      case 'skills':
        return keep({ skills: { at, list: ev.skills } })
      case 'specialities':
        return keep({ specialities: { at, list: ev.specialities } })
      case 'speciality':
        return pickSpeciality(ev.skill, ev.slots, at)
      case 'titles':
        return keep({ titles: { at, owned: ev.owned, worn: ev.worn } })
      case 'genus':
        return keep({ genus: { at, preset: ev.preset, boards: ev.boards } })
      case 'combatPower':
        return hold({}, { value: ev.value, at })
      case 'daevanionNodes':
        return keep({ daevanionNodes: { at, boards: ev.boards } })
      case 'daevanionPoints':
        return keep({ daevanionPoints: { at, spent: ev.spent } })
      case 'daevanionLeft':
        return keep({ daevanionLeft: { at, left: ev.left } })
    }
  })
}
