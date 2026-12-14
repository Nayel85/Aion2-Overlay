/**
 * A character's combat profile (shared/combatProfile.ts) from its boss fights of the last days (the
 * meter's `<data folder>/history/auto_<id>_<ms>.json`): its crit rate on bosses, the share of its
 * damage Critical Hit can raise, how often it is parried or blocked. The hits on a staggered boss
 * (STAGGER_MS after each break: all crits) and its skills whose equipped
 * speciality makes them crit (its sheet's, shared/critSpecs.json: Condemnation on targets with Earth
 * Punishment, Noble Aura's +200) and its DoTs left out of the rate. Read when asked, kept a minute.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { charSheets } from './charSheet.ts'
import { dataDir } from './storage.ts'
import { log } from './tracker.ts'
import { CRIT_SPEC, PROFILE_DAYS, PROFILE_MIN_HITS, type CombatProfile } from '../shared/combatProfile.ts'

interface FightSkill {
  actorId: number
  code: number
  name: string
  dmg: number
  time: number
  crit: number
  parry: number
  shieldBlock: number
}
interface Fight {
  isTrain?: boolean
  durationMs?: number
  /** The boss's stagger gauge windows: each break staggers it STAGGER_MS, every hit then a crit. */
  stagger?: { result: string }[]
  actors?: { actorId: number; nickname: string; serverId: number }[]
  details?: { skills?: FightSkill[] }
}

/** A skill critting this often on that many hits always crits, speciality or not (Ranger's Arrow Scattershot, 99%). */
const ALWAYS_RATE = 0.9
const ALWAYS_HITS = 50
/**
 * A boss broken out of its stagger gauge takes only crits this long: 92-100% of the hits in the 5 s
 * after a break, 44-58% from the 6th on (Nayoul's, Nayell's, three party members', all the owner's
 * packet logs to 2026-12-13: `nayel-engine stagger`). Their share of a fight is taken off its hits
 * and crits, as a share of its time: the fights keep their breaks, not when each hit landed.
 */
const STAGGER_MS = 5_000
const KEEP_MS = 60_000
const kept = new Map<string, { at: number; profile: CombatProfile }>()

const root = (code: number): number => Math.floor(code / 10_000) * 10_000
/** "Debilitating Mark - DOT" → "Debilitating Mark". */
const base = (name: string): string => name.replace(/ - .*$/, '')

function compute(id: string): CombatProfile {
  const [server, name] = [Number(id.split(':')[0]), id.slice(id.indexOf(':') + 1)]
  // The specialities equipped: the skills they make crit, or crit more.
  const always = new Set<string | number>()
  const more = new Set<number>()
  for (const s of charSheets.get(id)?.specialities?.list ?? [])
    for (const [, spec] of s.slots) {
      const c = CRIT_SPEC[String(spec)]
      if (!c) continue
      if (c[1] === 'more') more.add(c[0])
      else always.add(c[2] ?? c[0])
    }
  const dir = join(dataDir(), 'history')
  const since = Date.now() - PROFILE_DAYS * 86_400_000
  const per = new Map<string, { root: number; hits: number; crits: number; dmg: number; sure: number; dot: boolean }>()
  let fights = 0
  let hitsAll = 0
  let parried = 0
  let files: string[] = []
  try {
    files = readdirSync(dir).filter((f) => f.startsWith('auto_') && Number(f.match(/_(\d+)\.json$/)?.[1] ?? 0) >= since)
  } catch {
    // No fight yet.
  }
  for (const f of files) {
    let fight: Fight
    try {
      fight = JSON.parse(readFileSync(join(dir, f), 'utf8')) as Fight
    } catch {
      continue
    }
    if (fight.isTrain) continue
    const me = fight.actors?.find((a) => a.nickname === name && a.serverId === server)
    if (!me) continue
    fights++
    const breaks = (fight.stagger ?? []).filter((w) => w.result === 'break').length
    const staggered = Math.min(1, (breaks * STAGGER_MS) / Math.max(1, fight.durationMs ?? 0))
    for (const s of fight.details?.skills ?? []) {
      if (s.actorId !== me.actorId) continue
      const dot = /DOT/i.test(s.name)
      const r = per.get(s.name) ?? { root: root(s.code), hits: 0, crits: 0, dmg: 0, sure: 0, dot }
      // The hits on a staggered boss: all crits, whatever the crit rate.
      const sure = s.time * staggered
      r.hits += s.time - sure
      r.crits += Math.max(0, s.crit - sure)
      r.dmg += s.dmg
      r.sure += s.dmg * staggered
      per.set(s.name, r)
      if (!dot) ((hitsAll += s.time), (parried += s.parry + s.shieldBlock))
    }
  }
  let hits = 0
  let crits = 0
  let dmg = 0
  let critable = 0
  for (const [skill, r] of per) {
    dmg += r.dmg
    const sure = always.has(r.root) || always.has(base(skill)) || (r.hits >= ALWAYS_HITS && r.crits / r.hits >= ALWAYS_RATE)
    if (r.dot || r.crits === 0 || sure) continue
    critable += r.dmg - r.sure
    if (more.has(r.root)) continue
    hits += r.hits
    crits += r.crits
  }
  return {
    fights,
    hits,
    critRate: hits >= PROFILE_MIN_HITS ? crits / hits : null,
    critShare: dmg > 0 && hits >= PROFILE_MIN_HITS ? critable / dmg : null,
    parried: hitsAll >= PROFILE_MIN_HITS ? parried / hitsAll : null,
  }
}

export function combatProfile(id: string): CombatProfile {
  const have = kept.get(id)
  if (have && Date.now() - have.at < KEEP_MS) return have.profile
  let profile: CombatProfile
  try {
    profile = compute(id)
  } catch (e) {
    log(`combat profile: ${id}: ${(e as Error).message}`)
    profile = { fights: 0, hits: 0, critRate: null, critShare: null, parried: null }
  }
  kept.set(id, { at: Date.now(), profile })
  log(`combat profile: ${id}: ${profile.fights} boss fights, crit ${profile.critRate === null ? '?' : (profile.critRate * 100).toFixed(1)}% on ${profile.hits} hits, critable ${profile.critShare === null ? '?' : (profile.critShare * 100).toFixed(0)}%, parried ${profile.parried === null ? '?' : (profile.parried * 100).toFixed(1)}%`)
  return profile
}
