// Imports the share of the best players of each class with each Daevanion node open, as Shugo.GG
// has it (`/data/builds/boards/global-<class>.json`, read in a browser: their site refuses scripts).
// Usage: node scripts/import-daevanion-picks.mjs <saved.json>, the file
// { source, updatedAt, classes: { <class>: { <board>: { players, nodes: [[node, share]] } } } }.
// Writes src/shared/daevanionPicks.json: { source, updatedAt, classes: { <Class>: { players, nodes: { <node>: share } } } }.
import { readFileSync, writeFileSync } from 'node:fs'

const raw = JSON.parse(readFileSync(process.argv[2], 'utf8'))
const name = (c) => c[0].toUpperCase() + c.slice(1)
const out = { source: raw.source, updatedAt: raw.updatedAt, classes: {} }
for (const [cls, boards] of Object.entries(raw.classes)) {
  const nodes = {}
  let players = 0
  for (const b of Object.values(boards)) {
    players = Math.max(players, b.players)
    for (const [id, share] of b.nodes) nodes[id] = Math.round(share * 100) / 100
  }
  out.classes[name(cls)] = { players, nodes }
}
writeFileSync(new URL('../src/shared/daevanionPicks.json', import.meta.url), JSON.stringify(out))
console.log(Object.entries(out.classes).map(([c, v]) => `${c} ${Object.keys(v.nodes).length} nodes, ${v.players} players`).join('\n'))
