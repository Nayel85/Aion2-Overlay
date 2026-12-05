import assert from 'node:assert/strict'
import test from 'node:test'
import type { Recipe } from '../src/shared/recipeBook.ts'
import { recipeCost } from '../src/shared/recipeCost.ts'

/** A sword from 2 ores and a hilt, 500 Kina to craft, a 25% proc to its better twin. */
const row: Recipe = {
  id: 1,
  craft: 'blacksmithing',
  kind: 'sword',
  mastery: { grade: 'beginner', level: 10 },
  kina: 500,
  product: { item: 100, quantity: 1, name: 'Sword', grade: 21, icon: null, level: null },
  proc: { item: 101, quantity: 1, name: 'Splendent Sword', grade: 31, icon: null, level: null },
  procChance: 0.25,
  inputs: [
    { item: 200, quantity: 2, name: 'Ore', grade: 11, icon: null, level: null },
    { item: 300, quantity: 1, name: 'Hilt', grade: 11, icon: null, level: null },
  ],
  successRates: null,
  race: null,
}
const prices: Record<number, number> = { 100: 10_000, 101: 30_000, 200: 1_000, 300: 2_000 }

test('a craft costs what you lack, or it all; it sells for its product, a proc at its chance', () => {
  // One ore already in the bags.
  const c = recipeCost(row, new Map([[200, { bag: 1, warehouse: 0, account: 0 }]]), (i) => prices[i] ?? null)
  assert.equal(c.all, 500 + 2 * 1_000 + 2_000)
  assert.equal(c.missing, 500 + 1 * 1_000 + 2_000)
  assert.equal(c.sale, 0.75 * 10_000 + 0.25 * 30_000)
  assert.equal(c.profit, 15_000 - 3_500)
  assert.equal(c.margin, (15_000 - 3_500) / 3_500)
  assert.deepEqual(c.unpriced, [])
})

test('a price not known leaves its totals out, never guessed', () => {
  const c = recipeCost(row, new Map([[300, { bag: 0, warehouse: 0, account: 1 }]]), (i) => (i === 300 ? null : (prices[i] ?? null)))
  // The hilt is had: buying what you lack still adds up; buying it all does not.
  assert.equal(c.missing, 500 + 2 * 1_000)
  assert.equal(c.all, null)
  assert.deepEqual(c.unpriced, [300])
  const noSale = recipeCost(row, new Map(), (i) => (i === 101 ? null : (prices[i] ?? null)))
  assert.equal(noSale.sale, null)
  assert.equal(noSale.profit, null)
})

test('crafted 3 times: three times the needs, what you have taken once', () => {
  // One ore had: 6 needed, 5 lacking.
  const c = recipeCost(row, new Map([[200, { bag: 0, warehouse: 1, account: 0 }]]), (i) => prices[i] ?? null, 3)
  assert.equal(c.missing, 3 * 500 + 5 * 1_000 + 3 * 2_000)
  assert.equal(c.all, 3 * (500 + 2 * 1_000 + 2_000))
  assert.equal(c.sale, 3 * 15_000)
})

test('one that can fail: it sells at its success, by your mastery over the one it asks', () => {
  const risky: Recipe = { ...row, successRates: [0.6, 0.7, 0.8] }
  const at = (mastery: number | null) => recipeCost(risky, new Map(), (i) => prices[i] ?? null, 1, mastery)
  assert.equal(at(null).success, 0.6)
  assert.equal(at(11).success, 0.7)
  assert.equal(at(99).success, 0.8)
  assert.equal(at(11).sale, 0.7 * 15_000)
  assert.equal(at(11).all, 4_500)
})
