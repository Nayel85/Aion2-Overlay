/**
 * Each of your characters' sheet (shared/charSheet.ts), as the game sends it: its stats on every
 * zone entry, its skills, specialities and genus boards too, its titles as it logs in. Copied as
 * the code aion2lab.dev's build optimizer reads (the Characters page).
 *
 * Whose a part is: the character `33 36` names next (the titles come before it, at the login), or
 * the one in the world now; the character selection screen starts over.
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
/** Longer than this, an effect is an account's, not a fight's (the buffs overlay's rule). */
const ACCOUNT_BUFF_MS = 24 * 3_600_000

const file = dataFile('char-sheets.json', 2_000)

function keep(part: CharSheet): void {
  if (!owner) {
    pending = { ...pending, ...part }
    return
  }
  sheets = { ...sheets, [owner]: { ...sheets[owner], ...part } }
  file.save(() => sheets)
  // Its code can be copied now: the Characters page shows its button.
  if (part.stats) broadcast('charsheet:changed', charSheets.seen())
}

export const charSheets = {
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
    owner = null
    pending = {}
    pendingPower = null
  })
  tracker.onEvent('me', (ev) => {
    owner = characterId(ev.server, ev.name)
    const was = pending
    pending = {}
    if (Object.keys(was).length) keep(was)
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
      case 'titles':
        return keep({ titles: { at, owned: ev.owned, worn: ev.worn } })
      case 'genus':
        return keep({ genus: { at, preset: ev.preset, boards: ev.boards } })
      case 'combatPower':
        if (owner) characterStore.combatPower(owner, ev.value, at)
        else pendingPower = { value: ev.value, at }
        return
    }
  })
}
