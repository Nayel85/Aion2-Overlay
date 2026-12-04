import assert from 'node:assert/strict'
import test from 'node:test'
import { sheetExport, type CharSheet } from '../src/shared/charSheet.ts'

const who = { name: 'Nayel', className: 'Cleric', level: 45, gearScore: 2362, combatPower: 130377, server: 1305, serverName: 'Yustiel', region: 'eu' }
const at = Date.parse('2026-12-03T22:49:27Z')

// Nayel's sheet (the owner's 2026-12-03 login), in part: the values are Abyss Logs' export of it.
const sheet: CharSheet = {
  stats: {
    at,
    // Attack 1291, Damage Boost 8.54%, Flight Power 6500 (raw ×100, no percent), Accuracy 221 + 543
    // raised 8.5%, Critical Hit 879 raised 7.3%, and a stat no table names.
    values: [[317, 1291], [28, 854], [298, 650_000], [318, 221], [104, 543], [427, 850], [128, 879], [429, 730], [206, -4000]],
    buffs: [17270248],
  },
  skills: {
    at,
    list: [
      { skill: 17010000, level: 14, baseLevel: 10 },
      // Salvation, only as a variant of its id; a weapon's own (not a skill of the class).
      { skill: 17270147, level: 1, baseLevel: 1 },
      { skill: 1003, level: 1, baseLevel: 1 },
    ],
  },
  specialities: { at, list: [{ skill: 17010000, slots: [[1, 17010040], [2, 17010020]] }] },
  titles: { at, owned: [13010021, 12030003], worn: [[1, 13010021], [2, 12030003]] },
  genus: {
    at,
    preset: 1,
    boards: [{ kind: 2, level: 10, presets: [{ preset: 1, lines: [{ slot: 0, grade: 5, stat: 19, value: 12, locked: true, active: true }, { slot: 1, grade: 0, stat: 0, value: 0, locked: false, active: true }] }] }],
  },
}

test("a sheet exports as Abyss Logs' export of it", () => {
  const out = sheetExport(sheet, who, 'Nayel Overlay test', at) as Record<string, any>
  assert.equal(out.format, 'abysslogs-character')
  assert.equal(out.version, 2)
  assert.deepEqual(out.stats['Attack'], { value: 1291, percent: false, raw: 1291, id: 317, key: 'WeaponFixingDamage' })
  assert.deepEqual(out.stats['Damage Boost'], { value: 8.54, percent: true, raw: 854, id: 28, key: 'AmplifyAllDamage' })
  assert.equal(out.stats['Flight Power'].value, 6500)
  assert.equal(Object.keys(out.stats).length, 8, 'the unnamed stat left out')
  assert.deepEqual(out.calculatedStats, { Accuracy: { value: 828.94, percent: false }, 'Critical Hit': { value: 943.167, percent: false } })
  assert.deepEqual(
    out.skills.map((s: { id: number; name: string; level: number }) => [s.id, s.name, s.level]),
    [[17010000, "Earth's Retribution", 14], [17270000, 'Salvation', 1]],
  )
  assert.deepEqual(out.skills[0].specialities[1], { slot: 2, id: 17010020, text: '+20% [Discharge] Chain Skill trigger chance' })
  assert.deepEqual(out.titles.equipped, [
    { category: 'Attack', id: 13010021, name: 'Unbound by Genus' },
    { category: 'Defense', id: 12030003, name: 'Saint of Verteron' },
  ])
  const cogni = out.genus.insights[0]
  assert.equal(cogni.genus, 'Cogni')
  assert.deepEqual(cogni.presets[0].lines[0], { slot: 0, empty: false, stat: 'Attack Bonus', value: 12, percent: false, raw: 12, id: 19, key: 'FixingDamage', grade: 'Epic', locked: true, activated: true })
  assert.equal(cogni.presets[0].lines[1].empty, true)
  assert.deepEqual(out.buffs, [{ id: 17270248, name: 'Salvation' }])
  assert.equal(out.character.server, 'Yustiel')
})

test('no stats read yet: nothing to export', () => {
  assert.equal(sheetExport({ titles: sheet.titles }, who, 'm', at), null)
})
