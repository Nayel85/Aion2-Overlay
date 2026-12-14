/**
 * The duty board (shared/duty.ts): today's, as the engine reads it as you open it, reroll it or take
 * a mission (`dutyBoard`); every board seen, for what a new one is worth; what each reroll cost, from
 * your Kina as you reroll. Kept in `<userData>/duty.json`, sent to the windows as it changes.
 *
 * The board sent as you log in is the day before's until you open it: one past its time is left out.
 */
import type { EngineEvents } from './engineEvents.ts'
import { dataFile } from './dataFile.ts'
import { broadcast } from './broadcast.ts'
import { log, tracker } from './tracker.ts'
import { wantPrices } from './market.ts'
import { boardTaken, DUTY_SLOTS, dutyServerFull, NO_DUTY, sameBoard, type DutyBoard, type DutyMission, type DutyState } from '../shared/duty.ts'

const SAVE_AFTER_MS = 2000
/** Boards kept to average over. */
const HISTORY_MAX = 500
/** A board with fewer offered missions is one being taken from: not a new offer. */
const FULL_OFFER = 10
/** A Kina spend this close to a reroll's board is its cost. */
const COST_WITHIN_MS = 5000
/** The balances read a moment after the board: they may come after it. */
const COST_AFTER_MS = 3000

let state: DutyState = NO_DUTY
const file = dataFile('duty.json', SAVE_AFTER_MS)
/** Kina and bound Kina as last seen, and what was spent lately (a reroll's cost). */
const balance: { kina: number | null; boundKina: number | null } = { kina: null, boundKina: null }
let spent: { at: number; amount: number }[] = []

function load(): void {
  const saved = file.read() as Partial<DutyState> | null
  state = saved ? { board: saved.board ?? null, history: saved.history ?? [], rerollCosts: rising(saved.rerollCosts ?? {}), taken: saved.taken ?? {} } : NO_DUTY // none yet
}

/**
 * The costs learned, each reroll dearer than the one before: one dearer than the next was another
 * spend (the 1st learned 415,848 Kina against the 2nd's 2,500, 2026-12-08: a character switch's
 * balances taken as spent). Left out, it is learned again.
 */
function rising(costs: Record<number, number>): Record<number, number> {
  const kept = Object.fromEntries(Object.entries(costs).filter(([n, cost]) => !(cost >= (costs[Number(n) + 1] ?? Infinity))))
  const dropped = Object.keys(costs).filter((n) => !(n in kept))
  if (dropped.length) log(`duty: reroll ${dropped.join(', ')}'s cost left out, dearer than the next one's`)
  return kept
}

/** Every reward of the board and the boards seen: their market prices asked for. */
const askPrices = (): void => wantPrices([...new Set([state.board, ...state.history].flatMap((b) => b?.missions.flatMap((m) => m.rewards.map((r) => r.item)) ?? []))])

function changed(): void {
  askPrices()
  broadcast('duty:changed', state)
  file.save(() => state)
}

/** The server of the character playing (`33 36`): whose day the missions taken count for. */
let server: number | null = null

export const dutyStore = {
  get: (): DutyState => state,
  /** Every mission of the day taken on the server playing, whichever character took them. */
  dayFull: (now: number): boolean => dutyServerFull(state, server, now),
}

/**
 * Missions taken on the server playing today, kept with the board's reset as their end: those seen
 * taken, and the game's own count (`count`, the board's: every character's, the app on or off).
 */
function countTaken(quests: number[], until: number | null, count?: number): void {
  if (server === null || until === null || until <= Date.now()) return
  const day = state.taken?.[server]
  const today = day && day.until === until ? day : null
  const was = today?.quests ?? []
  const next = [...new Set([...was, ...quests])]
  const counted = Math.max(today?.count ?? 0, count ?? 0)
  if (next.length === was.length && counted === (today?.count ?? 0)) return
  // Days past dropped as one is written.
  const taken = Object.fromEntries(Object.entries(state.taken ?? {}).filter(([, d]) => d.until > Date.now()))
  state = { ...state, taken: { ...taken, [server]: { until, quests: next, ...(counted ? { count: counted } : {}) } } }
  log(`duty: ${Math.max(next.length, counted)} of ${DUTY_SLOTS} missions taken today on server ${server}`)
}

/**
 * A reroll's board: the spend nearest it is its cost, and no other's. Not all spent about then: two
 * rerolls a few seconds apart were added up (the 5th learned 49,000 Kina, its 35,000 and the 4th's
 * 14,000, 2026-12-03).
 */
function learnCost(board: DutyBoard): void {
  setTimeout(() => {
    const near = spent.filter((s) => Math.abs(s.at - board.at) <= COST_WITHIN_MS).sort((a, b) => Math.abs(a.at - board.at) - Math.abs(b.at - board.at))[0]
    if (!near) return log(`duty: reroll ${board.rerolls}'s cost not seen`)
    spent = spent.filter((s) => s !== near)
    const cost = near.amount
    state = { ...state, rerollCosts: rising({ ...state.rerollCosts, [board.rerolls]: cost }) }
    log(`duty: reroll ${board.rerolls} cost ${cost} Kina`)
    changed()
  }, COST_AFTER_MS)
}

export function startDuty(): void {
  load()
  const onBalance = (which: 'kina' | 'boundKina') => (ev: EngineEvents['kina']): void => {
    const now = ev.balance
    const before = balance[which]
    if (before !== null && now < before) spent = [...spent.filter((s) => Date.now() - s.at < COST_WITHIN_MS * 2), { at: Date.now(), amount: before - now }]
    balance[which] = now
  }
  tracker.onEvent('kina', onBalance('kina'))
  tracker.onEvent('boundKina', onBalance('boundKina'))
  // A mission taken: off the offer, into a slot, before the board comes again (if it does).
  // Another character: its balances are not the last one's less a spend.
  tracker.onEvent('me', (ev) => {
    server = ev.server
    balance.kina = null
    balance.boundKina = null
    spent = []
  })
  tracker.onEvent('dutyTaken', (ev) => {
    const board = state.board
    const quest = ev.quest
    if (!board || !board.missions.some((m) => m.quest === quest && m.place === 0)) return
    const next = { ...board, missions: board.missions.map((m) => (m.quest === quest && m.place === 0 ? { ...m, place: ev.place } : m)) }
    // The game's count of the day, one more.
    if (board.dayTaken !== undefined) next.dayTaken = board.dayTaken + 1
    state = { ...state, board: next }
    log(`duty: mission ${quest} taken`)
    countTaken([quest], board.expires, next.dayTaken)
    changed()
  })
  tracker.onEvent('dutyBoard', (ev) => {
    const now = Date.now()
    const expires = ev.expires ?? null
    if (expires !== null && expires <= now) return log(`duty: a board past its time (${new Date(expires).toISOString()}) left out`)
    const missions = (ev.missions ?? []).map(
      (m): DutyMission => ({ quest: m.quest, place: m.place, rewards: m.rewards.map((r) => ({ item: r.item, amount: r.amount, chance: r.chance / 100_000_000 })) }),
    )
    const board: DutyBoard = { at: now, rerolls: ev.rerolls, expires, missions, ...(ev.taken !== undefined ? { dayTaken: ev.taken } : {}) }
    const before = state.board
    // The next reroll of the same board: not another character's (its own count) nor one missed.
    if (before && before.expires === expires && board.rerolls === before.rerolls + 1) learnCost(board)
    const offered = missions.filter((m) => m.place === 0).length
    const known = state.history.slice(-50).some((b) => sameBoard(b, board))
    const history = offered >= FULL_OFFER && !known ? [...state.history, board].slice(-HISTORY_MAX) : state.history
    state = { ...state, board, history }
    // Its missions taken count for the server's day (a login's board comes before `33 36`: the server is the last one's, mostly the same).
    countTaken(missions.filter((m) => m.place > 0).map((m) => m.quest), expires, ev.taken)
    log(`duty: board read, ${missions.length - offered} taken, ${boardTaken(board)} of ${DUTY_SLOTS} today, ${offered} offered, ${board.rerolls} rerolls${known ? '' : ' (new)'}`)
    changed()
  })
}
