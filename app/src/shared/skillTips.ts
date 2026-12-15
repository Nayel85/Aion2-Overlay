// A skill's in-game tooltip at a level, and its specializations (a stigma's step bonuses), from
// skillTips.json (scripts/skillTips.ts: MetaBot's skill pages, read from the global client).
import table from './skillTips.json' with { type: 'json' }
import { skillRoot } from './skillId.ts'

interface Tip {
  text: string
  values: number[][]
  texts?: Record<string, string>
  cooldown: string | null
  specs: { id: number; level: number | null; text: string }[]
  usage?: { players: number; of: number; level: number | null }
}
const DATA = table as unknown as Record<string, Tip>

/** A piece of a tooltip: plain text, a number that grows with the level, or a skill named in brackets. */
export type TipPart = { kind: 'text' | 'value' | 'skill'; text: string }
export interface SkillTip {
  /** Its paragraphs, each its parts. */
  paragraphs: TipPart[][]
  cooldown: string | null
  /** The highest level the tooltip knows (25 for most). */
  max: number
  specs: { id: number; level: number | null; text: string }[]
}

const fmt = (n: number): string => (Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100))

/** Its tooltip at a level (1 at least, its highest at most); null when not known. */
export function skillTip(skill: number, level: number): SkillTip | null {
  const t = DATA[String(skillRoot(skill))]
  if (!t) return null
  const max = Math.max(1, ...t.values.map((v) => v.length), ...Object.keys(t.texts ?? {}).map(Number))
  const l = Math.min(max, Math.max(1, level))
  const own = t.texts?.[String(l)]
  const parts = (s: string, values: boolean): TipPart[] =>
    s.split(/(\{\d+\}|\[[^\]]+\])/).filter(Boolean).map((p) => {
      const v = /^\{(\d+)\}$/.exec(p)
      if (v && values) return { kind: 'value', text: fmt(t.values[Number(v[1])]?.[l - 1] ?? t.values[Number(v[1])]?.at(-1) ?? 0) }
      if (/^\[.+\]$/.test(p)) return { kind: 'skill', text: p.slice(1, -1) }
      return { kind: 'text', text: p }
    })
  const paragraphs = (own ?? t.text).split(/\n+/).map((p) => parts(p, !own))
  return { paragraphs, cooldown: t.cooldown, max, specs: t.specs }
}

/**
 * The share of its class's top players who use it, and their average level: MetaBot's 5,000 a class
 * (level 45, highest combat power, recomputed every 6 hours, after the 25 Nov 2026 patch). A stigma
 * in any of their profiles (they count 6-7 a player, 5 slots a profile). Null when not known.
 */
export function skillUsage(skill: number): { share: number; level: number | null } | null {
  const u = DATA[String(skillRoot(skill))]?.usage
  return u && u.of > 0 ? { share: u.players / u.of, level: u.level } : null
}
