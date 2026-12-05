import assert from 'node:assert/strict'
import test from 'node:test'
import { prepare, resize, search, type Grey } from '../src/shared/templateMatch.ts'

/** A word's strokes, bright on dark: what is looked for. */
const word: Grey = { width: 8, height: 4, spots: [0, 200, 200, 0, 0, 200, 0, 0, 0, 200, 0, 200, 0, 200, 200, 0, 0, 200, 200, 0, 0, 0, 200, 0, 0, 0, 0, 0, 200, 200, 0, 0] }

/** A dark picture with the word drawn at (x, y), its brightness times `k`. */
function scene(x: number, y: number, k: number): Grey {
  const width = 40
  const height = 12
  const spots = Array.from({ length: width * height }, (_, i) => 20 + ((i * 7) % 5))
  for (let ty = 0; ty < word.height; ty++) for (let tx = 0; tx < word.width; tx++) spots[(y + ty) * width + x + tx] = 20 + Number(word.spots[ty * word.width + tx]) * k
  return { width, height, spots }
}

test('a word is found where it is drawn, whatever its brightness', () => {
  const t = prepare(word)
  for (const k of [1, 0.5]) {
    const found = search(scene(23, 5, k), t, { x: 0, y: 0, width: 40, height: 12 })
    assert.deepEqual([found.x, found.y], [23, 5])
    assert.ok(found.score > 0.95, String(found.score))
  }
})

test('nothing like it: a low score', () => {
  const blank: Grey = { width: 40, height: 12, spots: Array.from({ length: 480 }, (_, i) => 20 + ((i * 7) % 5)) }
  assert.ok(search(blank, prepare(word), { x: 0, y: 0, width: 40, height: 12 }).score < 0.7)
})

test('a picture halved keeps its mean', () => {
  const half = resize({ width: 4, height: 2, spots: [0, 100, 50, 50, 100, 0, 50, 50] }, 2, 1)
  assert.deepEqual(Array.from(half.spots), [50, 50])
})
