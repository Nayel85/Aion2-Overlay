import assert from 'node:assert/strict'
import test from 'node:test'
import { ABSENT_AFTER, absent, checkView, VISIT_GAP_MS, type CheckedPoint, type PointChecks } from '../src/shared/gatherAbsent.ts'

const HERE: CheckedPoint = { key: '1010|Odyle|0|0', x: 0, y: 0 }
const FAR: CheckedPoint = { key: '1010|Odyle|9000|0', x: 9_000, y: 0 }

test('a point near you with no spot at it, on three visits a while apart: not there', () => {
  let c: PointChecks = {}
  for (let i = 0; i < ABSENT_AFTER; i++) {
    c = checkView(c, [HERE, FAR], [1_000, 0], [], i * VISIT_GAP_MS)
    assert.equal(absent(c[HERE.key]), i === ABSENT_AFTER - 1)
  }
  // Too far to tell.
  assert.equal(c[FAR.key], undefined)
})

test('missed again within a visit: the same visit (a depleted spot)', () => {
  let c = checkView({}, [HERE], [0, 0], [], 0)
  c = checkView(c, [HERE], [0, 0], [], 60_000)
  c = checkView(c, [HERE], [0, 0], [], 120_000)
  assert.deepEqual(c[HERE.key], { misses: [0] })
})

test('a spot seen at a point: there for good, even one missed before', () => {
  let c: PointChecks = {}
  for (let i = 0; i < ABSENT_AFTER; i++) c = checkView(c, [HERE], [0, 0], [], i * VISIT_GAP_MS)
  c = checkView(c, [HERE], [0, 0], [[120, -40]], 10 * VISIT_GAP_MS)
  assert.deepEqual(c[HERE.key], { seen: true })
  const same = checkView(c, [HERE], [0, 0], [], 20 * VISIT_GAP_MS)
  assert.equal(same, c, 'nothing changed: the same checks')
})
