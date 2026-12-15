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
import { SHEET_CODE_PREFIX, sheetExport, type CharSheet, type CharSheets, type SheetSkill, type SkillProfile } from '../shared/charSheet.ts'
import { serverName } from '../shared/servers.ts'
import { broadcast } from './broadcast.ts'
import { characterStore } from './characters.ts'
import { dataFile } from './dataFile.ts'
import { log, tracker } from './tracker.ts'

let sheets: CharSheets = {}
/** The character in the world: null from the selection screen until `33 36` names one. */
let owner: string | null = null
/**
 * The skill profile switched to, and whose (null: not switched yet, as at login). Another character
 * in the world is not in it: its data comes 3-4 s before its name, so a profile is only written once
 * the data is known to be whose (in store), never straight from an event (Nayell's specialities went
 * into Nayel's profile 3 that way, 2026-12-15).
 */
let profileNow: number | null = null
let profileOwner: string | null = null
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
  if (part.skills || part.specialities || part.skillPoints) syncProfile(owner, part)
  if (part.stats || part.specialities || part.profiles || part.skills) broadcast('charsheet:changed', charSheets.seen())
}

/**
 * What a character's skills, specialities and points stored are: the profile switched to's (when it
 * is this character's), else, skills read at login, the one kept with the same levels' (the profile
 * you are in), its specialities and points with them.
 */
function syncProfile(id: string, part: CharSheet): void {
  const kept = sheets[id]?.profiles
  // Switched to in the world: that profile, kept or not yet; else one kept, found as said.
  const switched = profileOwner === id ? profileNow : null
  let active = switched
  if (!active && part.skills) {
    const match = Object.entries(kept?.list ?? {}).filter(([, p]) => sameLevels(p.skills, part.skills!.list))
    if (match.length === 1) active = Number(match[0]![0])
  }
  if (!active && !part.skills) active = kept?.active ?? null
  if (!active || (!switched && !kept?.list[active])) return
  const stigmas = part.skillPoints?.spent.find(([pool]) => pool === STIGMA_POOL)?.[1]
  const skills = part.skillPoints?.spent.find(([pool]) => pool === SKILL_POOL)?.[1]
  setProfile(id, active, (p) => ({
    ...p,
    at: Math.max(p.at, part.skills?.at ?? 0, part.specialities?.at ?? 0, part.skillPoints?.at ?? 0),
    ...(part.skills ? { skills: part.skills.list } : {}),
    ...(part.specialities ? { specialities: part.specialities.list } : {}),
    ...(stigmas !== undefined ? { spent: stigmas } : {}),
    ...(skills !== undefined ? { skillSpent: skills } : {}),
  }))
}

/** A character's profiles with another class's skills in them (the bug above): dropped, read again as switched to. */
function sanitize(all: CharSheets): CharSheets {
  const cls = (list: { skill: number }[]): number | null => {
    const n = new Map<number, number>()
    for (const s of list) n.set(Math.floor(s.skill / 1e6), (n.get(Math.floor(s.skill / 1e6)) ?? 0) + 1)
    return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
  }
  return Object.fromEntries(
    Object.entries(all).map(([id, s]) => {
      const own = cls(s.skills?.list ?? [])
      if (!s.profiles || own === null) return [id, s]
      const list = Object.fromEntries(Object.entries(s.profiles.list).filter(([, p]) => cls(p.skills) === own && (!p.specialities || cls(p.specialities) === own)))
      return [id, { ...s, profiles: { ...s.profiles, list, active: s.profiles.active !== null && list[s.profiles.active] ? s.profiles.active : null } }]
    }),
  )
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
  // The profile you are in has it too (picked in the world: its character's, a login's burst not).
  const active = profileOwner === owner ? (profileNow ?? sheets[owner]?.profiles?.active ?? null) : null
  if (!held && active && sheets[owner]?.profiles?.list[active]) {
    setProfile(owner, active, (p) => {
      const mine = p.specialities ?? list.list
      return { ...p, specialities: [...mine.filter((s) => s.skill !== skill), picked] }
    })
  }
  log(`character sheet: speciality ${slots.map(([slot, id]) => `${skill} slot ${slot} = ${id}`).join(', ')}`)
}

/** The pool of `05 51` the stigma points are in. */
const STIGMA_POOL = 2
/** The pool of `05 51` the actives' and passives' points are in (Defiance raised 1 to 8: 370 to 383). */
const SKILL_POOL = 1
const sameLevels = (a: SheetSkill[], b: SheetSkill[]): boolean =>
  a.length === b.length && a.every((s) => b.some((x) => x.skill === s.skill && x.baseLevel === s.baseLevel))

/** A skill's level changed in game (a stigma raised or reset): in the sheet's list and the profile you are in. */
function setSkillLevel(skill: SheetSkill, at: number): void {
  // Raised in the world, not a login's burst (whose is not known yet).
  if (!owner || held || profileOwner !== owner) return
  const put = (list: SheetSkill[]): SheetSkill[] => [...list.filter((s) => s.skill !== skill.skill), skill]
  const sheet = sheets[owner]
  if (sheet?.skills) store(owner, { skills: { at, list: put(sheet.skills.list) } })
  const active = profileNow ?? sheet?.profiles?.active ?? null
  if (active && sheets[owner]?.profiles?.list[active]) setProfile(owner, active, (p) => ({ ...p, at, skills: put(p.skills) }))
}
/** A profile of the owner's, changed and kept, the one switched to as the active. */
function setProfile(id: string, profile: number, change: (p: SkillProfile) => SkillProfile): void {
  const was = sheets[id]?.profiles ?? { active: null, list: {} }
  const p = change(was.list[profile] ?? { at: 0, skills: [], spent: null })
  store(id, { profiles: { active: profile, list: { ...was.list, [profile]: p } } })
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
  sheets = sanitize((file.read() as CharSheets | null) ?? {})
  tracker.onEvent('characterList', () => {
    release()
    owner = null
    profileNow = null
    profileOwner = null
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
    if (profileOwner !== id) profileNow = null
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
      case 'skillLevel':
        return setSkillLevel({ skill: ev.skill, level: ev.level, baseLevel: ev.baseLevel }, at)
      case 'skillProfile':
        // Switched in the world: the character in it's (no other's data comes then).
        profileNow = ev.profile
        profileOwner = owner
        return
      case 'skillPoints':
        // Sent on a switch and on each level raised or reset, and at login: held like the rest.
        return keep({ skillPoints: { at, spent: ev.spent } })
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
      case 'daevanionEarned':
        return keep({ daevanionEarned: { at, earned: ev.earned } })
    }
  })
}
