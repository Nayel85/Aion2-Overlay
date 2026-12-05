import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { gunzipSync } from 'node:zlib'
import { minimapCone } from '../src/shared/minimapCone.ts'

/** The owner's minimap (2026-12-04, 320 x 187 RGBA, as the engine copies it): the camera looking south-east. */
const picture = gunzipSync(readFileSync(join(import.meta.dirname, 'fixtures', 'minimap-cone.rgba.gz')))

test("the camera's cone is read off the minimap", () => {
  const cone = minimapCone(picture, 320, 187)
  assert.ok(cone)
  // Edges at 344 and 99 degrees: looking at about 41.
  assert.ok(Math.abs(cone.angle - 41.5) <= 3, String(cone.angle))
  assert.ok(cone.width > 100 && cone.width < 130, String(cone.width))
})

test('no cone on a plain picture', () => {
  const plain = new Uint8Array(320 * 187 * 4).fill(120)
  assert.equal(minimapCone(plain, 320, 187), null)
})
