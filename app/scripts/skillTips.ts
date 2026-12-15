// Builds src/shared/skillTips.json: each class skill's in-game tooltip by level and its
// specializations, from MetaBot's skill pages (read from the AION 2 global client; robots.txt allows
// them). One page a skill, 1.5 s apart. Run: node --experimental-strip-types scripts/skillTips.ts
import { writeFileSync, readFileSync, existsSync } from 'node:fs'
import { skillGuide } from '../src/shared/classBuilds.ts'
import { skillName } from '../src/shared/build.ts'

const CLASSES = ['Gladiator', 'Templar', 'Assassin', 'Ranger', 'Sorcerer', 'Spiritmaster', 'Cleric', 'Chanter']
const OUT = new URL('../src/shared/skillTips.json', import.meta.url)
const slug = (n: string): string => n.toLowerCase().replace(/['’:]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

interface Tip {
  /** The tooltip with its numbers as {0}, {1}...; each number by level (from 1). */
  text: string
  values: number[][]
  /** Its tooltip by level where the wording itself changes (rare): level → text. */
  texts?: Record<string, string>
  cooldown: string | null
  specs: { id: number; level: number | null; text: string }[]
  /** The top players of its class (MetaBot tracks 5,000 a class: level 45, highest combat power) who use it, and their average level. */
  usage?: { players: number; of: number; level: number | null }
}

function flight(html: string): string {
  return [...html.matchAll(/self\.__next_f\.push\(\[1,"((?:[^"\\]|\\.)*)"\]\)/g)].map((m) => JSON.parse(`"${m[1]}"`)).join('')
}

function parse(html: string): Tip | null {
  const t = flight(html)
  const i = t.indexOf('{"levels":[')
  if (i < 0) return null
  // The levels array: balanced brackets from its start.
  let depth = 0, j = i + 10, inStr = false
  for (; j < t.length; j++) {
    const c = t[j]
    if (inStr) { if (c === '\\') j++; else if (c === '"') inStr = false; continue }
    if (c === '"') inStr = true
    else if (c === '[') depth++
    else if (c === ']' && --depth === 0) break
  }
  const levels = JSON.parse(t.slice(i + 10, j + 1)) as { level: number; text: string; cooldown: string | null }[]
  // A number, its minus sign only where it starts one ("153-184" is a range, not -184).
  const num = /(?:(?<=^|[\s(+])-)?\d+(?:\.\d+)?/g
  const skeleton = (s: string): string => { let k = 0; return s.replace(num, () => `{${k++}}`) }
  const base = skeleton(levels[0]!.text)
  const tip: Tip = { text: base, values: [], cooldown: levels[0]!.cooldown ?? null, specs: [] }
  const texts: Record<string, string> = {}
  for (const l of levels) {
    if (skeleton(l.text) !== base) { texts[l.level] = l.text; continue }
    ;(l.text.match(num) ?? []).forEach((v, k) => ((tip.values[k] ??= [])[l.level - 1] = Number(v)))
  }
  // A number the same at every level: written in the text.
  tip.values.forEach((vals, k) => {
    if (vals.every((v) => v === vals[0])) tip.text = tip.text.replace(`{${k}}`, String(vals[0]))
  })
  const keep = tip.values.map((vals) => !vals.every((v) => v === vals[0]))
  let n = 0
  const renum = keep.map((k) => (k ? n++ : -1))
  tip.text = tip.text.replace(/\{(\d+)\}/g, (_, k) => `{${renum[Number(k)]}}`)
  tip.values = tip.values.filter((_, k) => keep[k])
  if (Object.keys(texts).length) tip.texts = texts
  for (const m of t.matchAll(/\["\$","li","(\d+)",\{"children":.*?"Specialization \d+",(null|\["[^"]*",\["\$","span",null,\{[^}]*"children":"requires skill level (\d+)"\}\]\])\]\}\],\["\$","p",null,\{"className":"[^"]*specText","children":"((?:[^"\\]|\\.)*)"/g))
    tip.specs.push({ id: Number(m[1]), level: m[3] ? Number(m[3]) : null, text: JSON.parse(`"${m[4]}"`) })
  const u = /"O1RLHa_pickVal","children":\["([\d,]+) of ([\d,]+)"(?:,\["\$","small",null,\{"children":"avg\. Lv\. ([\d.]+)"\}\])?/.exec(t)
  if (u) tip.usage = { players: Number(u[1]!.replace(/,/g, '')), of: Number(u[2]!.replace(/,/g, '')), level: u[3] ? Number(u[3]) : null }
  return tip
}

// --test <file>: parse a saved page and print it.
const test = process.argv.indexOf('--test')
if (test >= 0) {
  console.log(JSON.stringify(parse(readFileSync(process.argv[test + 1]!, 'utf8')), null, 1))
  process.exit(0)
}
const ci = process.argv.indexOf('--cache')
const cache = ci >= 0 ? process.argv[ci + 1]! : null
const out: Record<string, Tip> = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : {}
const missing: string[] = []
for (const cls of CLASSES) {
  for (const g of skillGuide(cls)) {
    const id = String(g.skill)
    if (out[id] && !process.argv.includes('--all')) continue
    const name = skillName(g.skill)
    // A name several classes share (Defiance, Survival Willpower...): its page is one class's, the
    // others' under "name-class"; the page's title says whose.
    const own = (html: string): boolean => new RegExp(`<title>[^<]*(– ${cls} |\\(${cls}\\))`).test(html)
    let html: string | null = null
    let status = 0
    let url = ''
    for (const s of [slug(name), `${slug(name)}-${cls.toLowerCase()}`]) {
      url = `https://metabot.gg/en/aion-2/skills/${s}`
      const kept = cache ? `${cache}/${s}.html` : null
      let page: string | null = kept && existsSync(kept) ? readFileSync(kept, 'utf8') : null
      status = 200
      if (page === null) {
        const res = await fetch(url, { headers: { 'User-Agent': 'NayelOverlay-skilltips/1.0' } })
        status = res.status
        page = res.ok ? await res.text() : null
        if (page && kept) writeFileSync(kept, page)
        await sleep(1500)
      }
      if (page && own(page)) { html = page; break }
    }
    const res = { status }
    const tip = html ? parse(html) : null
    if (tip) out[id] = tip
    else missing.push(`${cls} ${name} (${res.status})`)
    console.log(cls, name, tip ? `${tip.values.length} values, ${tip.specs.length} specs, used ${tip.usage?.players ?? '?'} lv ${tip.usage?.level ?? '?'}` : `MISSING ${res.status}`)
  }
}
writeFileSync(OUT, JSON.stringify(out) + '\n')
console.log('done', Object.keys(out).length, 'missing', missing.length, missing.join('; '))
