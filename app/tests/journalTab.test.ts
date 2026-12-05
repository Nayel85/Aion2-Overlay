import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { gunzipSync } from 'node:zlib'
import { isDutyTab, lookAtJournal } from '../src/shared/journalTab.ts'

/**
 * The owner's 2026-12-04 screenshots (2576 x 1074): the Journal open on Duty in English, on Episodes
 * in French. Their top band (journalTab.ts's) at half size, 1288 x 64 grey spots.
 */
const band = (name: string) => ({ width: 1288, height: 64, spots: gunzipSync(readFileSync(join(import.meta.dirname, 'fixtures', `${name}.grey.gz`))) })

test('the Journal on Duty is seen, in English', () => {
  const l = lookAtJournal(band('journal-en-duty'), 537)
  assert.equal(isDutyTab(l, false), true)
  assert.ok(l.title > 0.8, String(l.title))
})

test('the Journal on another tab is not, in French', () => {
  const l = lookAtJournal(band('journal-fr-episodes'), 537)
  assert.equal(isDutyTab(l, false), false)
  assert.ok(l.title > 0.6, 'still the Journal')
  assert.ok(l.tabs[0]!.name > 240 && l.tabs[2]!.name < 160, 'Episodes lit, Vocations not')
})

test('the tabs not open as bright as on the screen itself: the glow tells (2026-12-04)', () => {
  const l = { title: 0.8, tabs: [{ name: 214, glow: 59 }, { name: 216, glow: 69 }, { name: 251, glow: 251 }, { name: 217, glow: 58 }] }
  assert.equal(isDutyTab(l, false), true)
  const episodes = { title: 0.8, tabs: [{ name: 244, glow: 252 }, { name: 215, glow: 56 }, { name: 215, glow: 53 }, { name: 217, glow: 59 }] }
  assert.equal(isDutyTab(episodes, false), false)
})
