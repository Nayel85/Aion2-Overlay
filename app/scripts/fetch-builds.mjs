// Fetches what the strongest players of each class run, from NCSoft's own character pages (the API
// aion2.plaync.com's character search and pages use): level 45 characters of each class found by
// name search in each region, their combat power, then the best ones' skills, stigmas, Arcana and
// gear, the best of those piece by piece (soul binding lines, stones). Raw, to a file:
// scripts/analyze-builds.mjs makes the app's table of it. Slow on purpose (a request at a time).
// `node scripts/fetch-builds.mjs <raw.json>`
import { existsSync, readFileSync, writeFileSync } from 'node:fs'

const OUT = process.argv[2]
if (!OUT) throw new Error('usage: node scripts/fetch-builds.mjs <raw.json>')

/** The character classes by their pcIds (a class has four: two genders, two of each). */
const CLASSES = {
  Gladiator: [5, 6, 7, 8], Templar: [9, 10, 11, 12], Ranger: [13, 14, 15, 16], Assassin: [17, 18, 19, 20],
  Spiritmaster: [21, 22, 23, 24], Sorcerer: [25, 26, 27, 28], Cleric: [29, 30, 31, 32], Chanter: [33, 34, 35, 36],
}
const REGIONS = ['eu', 'na']
const KEYWORDS = 'aeiounrslt'.split('')
const PAGES = 6
/** Level 45 characters looked at per class and region; their pages read; pieces read. */
const CANDIDATES = 120
const BUILDS = 40
const PIECES = 20
const PAUSE_MS = 250

const raw = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : { candidates: {}, info: {}, equipment: {}, items: {} }
const save = () => writeFileSync(OUT, JSON.stringify(raw))
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
async function get(url) {
  for (let tries = 0; tries < 4; tries++) {
    await sleep(PAUSE_MS * (tries + 1) ** 2)
    try {
      const res = await fetch(url, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(20_000) })
      if (res.status === 404) return null
      if (res.ok) return await res.json()
      console.log(`  ${res.status} ${url.slice(0, 120)}`)
    } catch (err) {
      console.log(`  ${String(err).slice(0, 80)}`)
    }
  }
  return null
}
const key = (c) => `${c.region}:${c.serverId}:${c.characterId}`

// 1. Level 45 characters of each class, by region.
for (const [cls, pcIds] of Object.entries(CLASSES))
  for (const region of REGIONS) {
    const id = `${cls}:${region}`
    raw.candidates[id] ??= []
    const have = new Set(raw.candidates[id].map(key))
    for (const kw of KEYWORDS) {
      if (raw.candidates[id].length >= CANDIDATES) break
      for (let page = 1; page <= PAGES; page++) {
        const j = await get(`https://api-search.plaync.com/aion2global/search/v2/character?keyword=${kw}&pcId=${pcIds.join(',')}&page=${page}&size=40&region=${region}&localeInfo=en-US`)
        for (const c of j?.list ?? []) {
          const cand = { region, serverId: c.serverId, characterId: decodeURIComponent(c.characterId), name: c.name.replace(/<[^>]*>/g, '') }
          if (c.level === 45 && !have.has(key(cand))) (have.add(key(cand)), raw.candidates[id].push(cand))
        }
        if (!j?.list?.length || j.pagination?.endPage <= page) break
      }
    }
    console.log(`${id}: ${raw.candidates[id].length} at level 45`)
    save()
  }

// 2. Their combat power.
const all = Object.entries(raw.candidates).flatMap(([id, list]) => list.map((c) => ({ ...c, cls: id.split(':')[0] })))
let n = 0
for (const c of all) {
  if (raw.info[key(c)] !== undefined) continue
  const j = await get(`https://aion2.plaync.com/api/character/info?region=${c.region}&serverId=${c.serverId}&characterId=${encodeURIComponent(c.characterId)}&lang=en-US`)
  raw.info[key(c)] = j?.profile ? { cls: c.cls, name: c.name, className: j.profile.className, combatPower: j.profile.combatPower ?? 0, level: j.profile.characterLevel } : null
  if (++n % 50 === 0) (console.log(`info ${n}/${all.length}`), save())
}
save()

// 3. The best of each class: their skills, stigmas, Arcana and gear; 4. the best of those, piece by piece.
for (const cls of Object.keys(CLASSES)) {
  const best = all
    .filter((c) => c.cls === cls && raw.info[key(c)]?.className === cls)
    .sort((a, b) => raw.info[key(b)].combatPower - raw.info[key(a)].combatPower)
    .slice(0, BUILDS)
  for (const [i, c] of best.entries()) {
    const k = key(c)
    raw.equipment[k] ??= await get(`https://aion2.plaync.com/api/character/equipment?region=${c.region}&serverId=${c.serverId}&characterId=${encodeURIComponent(c.characterId)}&lang=en-US`)
    if (i >= PIECES || !raw.equipment[k]) continue
    raw.items[k] ??= {}
    for (const e of raw.equipment[k].equipment?.equipmentList ?? []) {
      if (raw.items[k][e.slotPos] !== undefined) continue
      raw.items[k][e.slotPos] = await get(
        `https://aion2.plaync.com/api/character/equipment/item?id=${e.id}&enchantLevel=${e.enchantLevel}&characterId=${encodeURIComponent(c.characterId)}&serverId=${c.serverId}&slotPos=${e.slotPos}&lang=en&region=${c.region}`,
      )
    }
    save()
  }
  console.log(`${cls}: ${best.length} builds read`)
}
save()
console.log('done')
