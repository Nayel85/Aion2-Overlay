import assert from 'node:assert/strict'
import test from 'node:test'
import { applyFit, fitZone, fixMap, type NamedPoint, type ZoneFit } from '../src/shared/gatherFit.ts'

// Verteron's, fitted on the owner's 64 spots of 2026-11-22..30.
const TRUE: ZoneFit = [0.999135, 0.000279, -118.5, -0.000727, 1.001289, 222]
// A map of two resources over a zone, the points 2000 units apart.
const MAP: NamedPoint[] = []
for (let i = 0; i < 12; i++) for (let j = 0; j < 12; j++) MAP.push([(i + j) % 2 ? 'Odyle' : 'Ruby Gemstone', -120_000 + i * 20_000, -170_000 + j * 25_000])
const seenOf = (points: NamedPoint[]): NamedPoint[] => points.map(([n, x, y]) => [n, ...applyFit(TRUE, x, y)])

test("a zone's points fitted onto the spots seen: every point moved, seen or not", () => {
  const fit = fitZone(MAP, seenOf(MAP.filter((_, i) => i % 9 === 0)))
  assert.ok(fit)
  for (const [, x, y] of MAP) {
    const [fx, fy] = applyFit(fit, x, y)
    const [tx, ty] = applyFit(TRUE, x, y)
    assert.ok(Math.hypot(fx - tx, fy - ty) <= 2, `${x}, ${y}: ${fx}, ${fy} for ${tx}, ${ty}`)
  }
})

test('too few spots, or all in a line: no fit', () => {
  assert.equal(fitZone(MAP, seenOf(MAP.slice(0, 5))), null)
  assert.equal(fitZone(MAP, seenOf(MAP.filter(([, x]) => x === -120_000))), null)
})

test('a spot of another resource is not paired with a point', () => {
  // Every spot named the other resource: none near its own, nothing to fit.
  const swapped = seenOf(MAP).map(([n, x, y]): NamedPoint => [n === 'Odyle' ? 'Ruby Gemstone' : 'Odyle', x, y])
  assert.equal(fitZone(MAP, swapped), null)
})

test('the map fitted, and a spot it lacks added to its resource (a dungeon has none)', () => {
  const data: { types: { name: string; zones: Record<string, [number, number][]> }[] } = { types: [{ name: 'Odyle', zones: { '1010': [[0, 0]] } }, { name: 'Ruby Gemstone', zones: {} }] }
  const fixed = fixMap(data, {
    fits: { '1010': TRUE },
    seen: { '1010': [['Odyle', -118, 222], ['Odyle', 5_000, 5_000]], '600022': [['Ruby Gemstone', 10, 20]] },
    absent: [],
  })
  assert.deepEqual(fixed.types[0]!.zones, { '1010': [[-118, 222], [5_000, 5_000]] })
  assert.deepEqual(fixed.types[1]!.zones, { '600022': [[10, 20]] })
  assert.equal(fixMap(data, null), data)
})

test('a point not there is left out', () => {
  const data: { types: { name: string; zones: Record<string, [number, number][]> }[] } = { types: [{ name: 'Odyle', zones: { '1010': [[0, 0], [9_000, 9_000]] } }] }
  const fixed = fixMap(data, { fits: {}, seen: {}, absent: ['1010|Odyle|9000|9000'] })
  assert.deepEqual(fixed.types[0]!.zones, { '1010': [[0, 0]] })
})
