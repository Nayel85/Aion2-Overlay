/**
 * A character's sheet as the game sends it (engine/src/tracker/sheet.rs): every stat, the skills'
 * levels and specialities, the titles, the Daevanion genus boards. Exported as Abyss Logs exports
 * it (`ABYSS_CHAR_V2:` and its JSON, gzip, base64url), the code aion2lab.dev's build optimizer
 * reads: the same names (sheetTables.ts, Abyss Logs' own), the same fields. Read against Abyss
 * Logs' export of the same moment (the owner's 2026-12-03 login, Nayel): the same JSON, but for
 * what the site does not read (pets, wings, skins, pantheon).
 */
import table from './abnormals.json' with { type: 'json' }
import { SHEET_TABLES } from './sheetTables.ts'
import { SKILLS } from './skills.ts'
import { skillRoot } from './skillId.ts'

const ABNORMALS = (table as unknown as { abnormals: Record<string, [name: string | null]> }).abnormals
/** A buff's name: the buffs' table, else its skill's (Salvation's 17270248 is in the first under no name). */
const buffName = (id: number): string => ABNORMALS[String(id)]?.[0] ?? SKILLS[String(skillRoot(id))] ?? ''

export interface SheetSkill {
  skill: number
  level: number
  baseLevel: number
}

export interface SheetGenusLine {
  slot: number
  /** 1 Common, 2 Rare, 3 Legend, 4 Unique, 5 Epic; 0 for an empty slot. */
  grade: number
  /** 0 for an empty slot. */
  stat: number
  value: number
  locked: boolean
  active: boolean
}

export interface SheetGenus {
  /** 2 Cogni, 3 Fera, 4 Natura, 5 Varian, 6 Special. */
  kind: number
  level: number
  presets: { preset: number; lines: SheetGenusLine[] }[]
}

/** What the game sent of a character's sheet, each part when it last came. */
/** A skill profile: its skills' levels, and the stigma points spent there (null until the game tells). */
export interface SkillProfile {
  at: number
  skills: SheetSkill[]
  spent: number | null
  /** The skill points (actives and passives) spent there (null until the game tells). */
  skillSpent?: number | null
  /** Its specialities (a profile has its own: the game sends them all again as you switch). */
  specialities?: { skill: number; slots: [slot: number, id: number][] }[]
}

export interface CharSheet {
  /** [stat, raw value]: a percent ×100. */
  stats?: { at: number; values: [number, number][]; buffs?: number[] }
  skills?: { at: number; list: SheetSkill[] }
  specialities?: { at: number; list: { skill: number; slots: [slot: number, id: number][] }[] }
  titles?: { at: number; owned: number[]; worn: [category: number, title: number][] }
  genus?: { at: number; preset: number; boards: SheetGenus[] }
  /** The Daevanion boards' open nodes, as the last login told them (never again before the next). */
  daevanionNodes?: { at: number; boards: { board: number; nodes: number[] }[] }
  /** The points spent from each pool (1 the white boards', 2 Ariel's, 3 Azphel's), as last told. */
  daevanionPoints?: { at: number; spent: [pool: number, points: number][] }
  /** The points each pool earned from its crystals (DAEVANION_BASE more for its total), as last told. */
  daevanionEarned?: { at: number; earned: [pool: number, points: number][] }
  /**
   * The skill profiles (1 to 3) as each was last seen: its skills and the stigma points spent there.
   * The game sends a profile's skills only as you switch to it (`90 E2`, then `00 51`, `05 51`) and
   * the one you are in at login: each is known once switched to. `active`: the one you are in.
   */
  profiles?: { active: number | null; list: Record<string, SkillProfile> }
  /** The skill and stigma points last told (`05 51`), by pool: held with the rest, then the profile you are in's. */
  skillPoints?: { at: number; spent: [pool: number, points: number][] }
}

/** Every character's sheet, by `characterId`. */
export type CharSheets = Record<string, CharSheet>

/** Who the sheet is of, as the export names them. */
export interface SheetOwner {
  name: string
  className: string | null
  level: number | null
  gearScore: number | null
  combatPower: number | null
  server: number
  serverName: string | null
  region: string | null
}

const GRADES = ['None', 'Common', 'Rare', 'Legend', 'Unique', 'Epic']
const iso = (ms: number | undefined): string | undefined => (ms === undefined ? undefined : new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z'))

/** A stat as the export has it: its value shown (raw / scale), its name and key. */
function stat(id: number, raw: number): { name: string; row: { value: number; percent: boolean; raw: number; id: number; key: string } } | null {
  const s = SHEET_TABLES.stats[String(id)]
  if (!s) return null
  const [name, key, scale, percent] = s
  return { name, row: { value: Math.round((raw / scale) * 1e4) / 1e4, percent, raw, id, key } }
}

/**
 * The two stats aion2lab rates from the sheet's totals (its ratings read only these): Accuracy, the
 * weapon's and the bonus raised by Accuracy increase; Critical Hit, raised by Critical Hit increase.
 * Abyss Logs' figures to the digit (828.94, 943.167 of the export).
 */
function calculated(raw: Map<number, number>): Record<string, { value: number; percent: false }> {
  const out: Record<string, { value: number; percent: false }> = {}
  const r = (id: number): number => raw.get(id) ?? 0
  const round = (v: number): number => Math.round(v * 1e4) / 1e4
  if (raw.has(318) || raw.has(104)) out['Accuracy'] = { value: round((r(318) + r(104)) * (1 + r(427) / 10_000)), percent: false }
  if (raw.has(128)) out['Critical Hit'] = { value: round(r(128) * (1 + r(429) / 10_000)), percent: false }
  return out
}

/** The export's JSON: null without the stats (aion2lab needs Attack among them). */
export function sheetExport(sheet: CharSheet, who: SheetOwner, meter: string, now: number): object | null {
  if (!sheet.stats) return null
  const raw = new Map(sheet.stats.values)
  const stats: Record<string, unknown> = {}
  for (const [id, value] of sheet.stats.values) {
    const s = stat(id, value)
    if (s && !(s.name in stats)) stats[s.name] = s.row
  }
  const picked = new Map((sheet.specialities?.list ?? []).map((s) => [s.skill, s.slots]))
  // The skills a class has, by their root id (a multiple of 10,000), as Abyss Logs lists them: some
  // come only as a variant of it (Salvation as 17270147, Blessing of Regeneration as 17320010).
  const roots = new Map<number, SheetSkill>()
  for (const s of sheet.skills?.list ?? []) {
    const root = skillRoot(s.skill)
    if (SKILLS[String(root)] && (s.skill === root || !roots.has(root))) roots.set(root, s)
  }
  const skills = [...roots]
    .sort((a, b) => a[0] - b[0])
    .map(([root, s]) => ({
      id: root,
      name: SKILLS[String(root)],
      level: s.level,
      baseLevel: s.baseLevel,
      specialities: (picked.get(root) ?? []).map(([slot, id]) => ({ slot, id, text: SHEET_TABLES.specialities[String(id)] ?? '' })),
    }))
  const genus = sheet.genus && {
    preset: sheet.genus.preset,
    insights: sheet.genus.boards.map((g) => ({
      genus: SHEET_TABLES.genus[String(g.kind)] ?? String(g.kind),
      level: g.level,
      exp: 0,
      presets: g.presets.map((p) => ({
        preset: p.preset,
        lines: p.lines.map((l) => {
          const s = l.stat ? stat(l.stat, l.value) : null
          return s
            ? { slot: l.slot, empty: false, stat: s.name, value: s.row.value, percent: s.row.percent, raw: l.value, id: l.stat, key: s.row.key, grade: GRADES[l.grade] ?? 'None', locked: l.locked, activated: l.active }
            : { slot: l.slot, empty: true, stat: '', value: 0, percent: false, raw: 0, id: 0, key: '', grade: 'None', locked: false, activated: l.active }
        }),
      })),
    })),
  }
  const title = (id: number): { id: number; name: string; grade: string; category: string } | null => {
    const t = SHEET_TABLES.titles[String(id)]
    return t ? { id, name: t[0], grade: t[1], category: t[2] } : null
  }
  const titles = sheet.titles && {
    worn: null,
    equipped: sheet.titles.worn.flatMap(([category, id]) => {
      const t = title(id)
      return t ? [{ category: SHEET_TABLES.titleCategories[String(category)] ?? t.category, id, name: t.name }] : []
    }),
    owned: sheet.titles.owned.flatMap((id) => title(id) ?? []),
  }
  const updatedAt = Object.fromEntries(
    (['stats', 'skills', 'specialities', 'genus', 'titles'] as const).flatMap((k) => (sheet[k] ? [[k, iso(sheet[k]!.at)]] : [])),
  )
  return {
    format: 'abysslogs-character',
    version: 2,
    meter,
    build: 'global',
    copiedAt: iso(now),
    updatedAt,
    character: {
      name: who.name,
      class: who.className ?? '',
      level: who.level ?? 0,
      gearScore: who.gearScore ?? 0,
      combatPower: who.combatPower ?? 0,
      server: who.serverName ?? String(who.server),
      serverId: who.server,
      region: who.region ?? '',
    },
    stats,
    calculatedStats: calculated(raw),
    skills,
    ...(genus ? { genus } : {}),
    ...(titles ? { titles } : {}),
    buffs: (sheet.stats.buffs ?? []).map((id) => ({ id, name: buffName(id) })),
  }
}

export const SHEET_CODE_PREFIX = 'ABYSS_CHAR_V2:'
