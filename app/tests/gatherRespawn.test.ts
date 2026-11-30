import assert from 'node:assert/strict'
import test from 'node:test'
import { DEPLETED_KEPT_MS, MIN_RESPAWN_MS, respawnDelay, shownSpots, spotDepleted, spotSeen, type RespawnState } from '../src/shared/gatherRespawn.ts'

const ODYLE = { zone: 1010, template: 1_500_000, x: -124_720, y: -106_720 }
const empty: RespawnState = { depleted: [], delays: {} }

test('a depleted spot seen again tells its kind respawn delay, and is no more depleted', () => {
  const s = spotDepleted(empty, ODYLE, 1_000_000)
  assert.deepEqual(shownSpots(s, [], 1_000_000).depleted, [[1010, -124_720, -106_720, 1_000_000, null, null]])
  // Back in view a while later, (re)spawned 5 minutes after its depletion.
  const seen = spotSeen(s, { ...ODYLE, x: ODYLE.x + 3 }, 1_300_000, 2_000_000)
  assert.equal(seen.back, false, 'walked up to, not seen coming back')
  assert.deepEqual(respawnDelay(seen.state, ODYLE.template), { from: 300_000, by: 300_000 })
  assert.deepEqual(seen.state.depleted, [])
})

test('a spot created as it shows has just come back', () => {
  const s = spotDepleted(empty, ODYLE, 1_000_000)
  const seen = spotSeen(s, ODYLE, 1_300_000, 1_300_400)
  assert.equal(seen.back, true)
  // Even one not seen depleted (by someone else, out of view).
  assert.equal(spotSeen(empty, ODYLE, 1_300_000, 1_301_000).back, true)
  assert.equal(spotSeen(empty, ODYLE, 1_300_000, 1_400_000).back, false)
})

test("a depleted spot is shown with its time back, a range (random), until it comes; another kind's delay is not its", () => {
  // Five delays seen: from the shortest to the longest but the top fifth (a spot gathered meanwhile, out of view).
  let s: RespawnState = { depleted: [], delays: { '1500000': [400_000, 300_000, 360_000, 900_000, 330_000] } }
  s = spotDepleted(s, ODYLE, 1_000_000)
  s = spotDepleted(s, { ...ODYLE, template: 1_500_022, x: 0 }, 1_000_000)
  assert.deepEqual(shownSpots(s, [], 1_100_000).depleted, [[1010, -124_720, -106_720, 1_000_000, 1_300_000, 1_400_000], [1010, 0, -106_720, 1_000_000, null, null]])
  // Its time come: back by now, out of view.
  assert.deepEqual(shownSpots(s, [], 1_400_000).depleted.length, 1)
})

test('seen with its creation before the depletion: not the one depleted; old depletions forgotten', () => {
  const s = spotDepleted(empty, ODYLE, 1_000_000)
  const seen = spotSeen(s, ODYLE, 900_000, 1_000_500)
  assert.equal(seen.state, s)
  const later = spotDepleted(s, { ...ODYLE, x: 0 }, 1_000_000 + DEPLETED_KEPT_MS)
  assert.equal(later.depleted.length, 1)
})

test('back right after it was depleted is no respawn: still depleted, no delay learnt', () => {
  const s = spotDepleted(empty, ODYLE, 1_000_000)
  const seen = spotSeen(s, ODYLE, 1_003_625, 1_004_000)
  assert.equal(seen.state, s)
  assert.equal(seen.back, false)
  // And one kept before is left out.
  assert.deepEqual(respawnDelay({ depleted: [], delays: { '1500000': [3_625, MIN_RESPAWN_MS, 120_000] } }, ODYLE.template), { from: MIN_RESPAWN_MS, by: MIN_RESPAWN_MS })
})
