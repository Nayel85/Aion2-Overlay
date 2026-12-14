// Imports the skill specialities that make a skill crit or crit more, every class's (questlog's
// skill database, the app's source for specialities): "lands as a Critical Hit", "Critical Hit on
// hit", "+10% skill Critical Hit", "+200 Aura Critical Hit". A skill with one equipped does not
// tell the character's own crit rate (main/combatProfile.ts leaves it out), and gains less from
// Critical Hit. Usage: node scripts/import-crit-specs.mjs. Writes src/shared/critSpecs.json:
// { <speciality id>: [<skill root>, 'always' | 'more', <the skill it makes crit, when another's>] }.
import { readFileSync, writeFileSync } from 'node:fs'

const API = 'https://questlog.gg/aion-2/api/database/trpc'
const HEADERS = { 'user-agent': 'aion2-drop-tracker (personal pet collection tracker)', accept: 'application/json' }
const builds = JSON.parse(readFileSync(new URL('../src/shared/classBuilds.json', import.meta.url), 'utf8'))
const strip = (s) => (s ?? '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ')
const ALWAYS = /lands as a Critical Hit|Critical Hit on hit|Critical Hit on attack/
const MORE = /\+\d+%? (Skill |skill |Aura |Wind Spirit )?Critical Hit\b|Up to \+\d+% Critical Hit/i
const out = {}
for (const c of Object.values(builds.classes))
  for (const [id] of c.skills) {
    const res = await fetch(`${API}/skill.get?input=${encodeURIComponent(JSON.stringify({ language: 'en', id: String(id) }))}`, { headers: HEADERS })
    if (!res.ok) throw new Error(`${id}: HTTP ${res.status}`)
    const d = (await res.json()).result?.data
    for (const s of d?.specializations ?? []) {
      const text = strip(s.specialized)
      const kind = ALWAYS.test(text) ? 'always' : MORE.test(text) ? 'more' : null
      if (!kind) continue
      const other = text.match(/\[([^\]]+)\] lands as a Critical/)?.[1]
      out[s.id] = other && other !== d.name ? [id, kind, other] : [id, kind]
    }
    await new Promise((r) => setTimeout(r, 200))
  }
writeFileSync(new URL('../src/shared/critSpecs.json', import.meta.url), JSON.stringify(out))
console.log(Object.keys(out).length, 'specialities')
