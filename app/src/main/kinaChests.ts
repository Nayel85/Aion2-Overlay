/**
 * The Kina chests on the market's exchange (shared/kinaChests.ts), from questlog.gg: their price now
 * (`auctionHouse.getItemMarket`, its exchange rows) and over time (`auctionHouse.getItemHistory`),
 * on your server's exchange and your region's world one. Fetched as the exchange window asks (as the
 * market opens), a range not again within FRESH_MS; kept in `<userData>/kina-chests.json`.
 */
import { broadcast } from './broadcast.ts'
import { dataFile } from './dataFile.ts'
import { API, HEADERS, marketServer } from './market.ts'
import { log } from './tracker.ts'
import { worldMarket } from '../shared/market.ts'
import { KINA_CHESTS, NO_CHESTS, type ChestMarketId, type ChestNow, type ChestPoint, type ChestRange, type ChestsState } from '../shared/kinaChests.ts'

const FRESH_MS = 15 * 60_000
const PAUSE_MS = 300

const file = dataFile('kina-chests.json')
let state: ChestsState = NO_CHESTS
let working = false

export const chestsStore = { get: (): ChestsState => state }

async function call<T>(proc: string, input: object): Promise<T | null> {
  try {
    const res = await fetch(`${API}/auctionHouse.${proc}?input=${encodeURIComponent(JSON.stringify(input))}`, { headers: HEADERS, signal: AbortSignal.timeout(15_000) })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return ((await res.json()) as { result?: { data?: T } }).result?.data ?? null
  } catch (err) {
    log(`kina chests: ${proc} ${JSON.stringify(input)} not read: ${String(err)}`)
    return null
  } finally {
    await new Promise((r) => setTimeout(r, PAUSE_MS))
  }
}

interface Row extends Partial<ChestNow> {
  serverId: number
  market: string
}
const nowOf = (r: Row | undefined): ChestNow | null =>
  r
    ? {
        minPrice: r.minPrice ?? null,
        median7d: r.median7d ?? null,
        listings: r.listings ?? 0,
        low30d: r.low30d ?? null,
        high30d: r.high30d ?? null,
        change24h: r.change24h ?? null,
        change7d: r.change7d ?? null,
      }
    : null

/** The chests over `range`, fetched unless done lately (for your server: none known, nothing). */
export async function wantChests(range: ChestRange): Promise<void> {
  const server = marketServer()
  if (server === null || working) return
  const world = worldMarket(server)
  if (state.server === server && Date.now() - (state.at[range] ?? 0) < FRESH_MS) return
  working = true
  try {
    const next: ChestsState = state.server === server ? structuredClone(state) : { ...NO_CHESTS, server }
    for (const { item } of KINA_CHESTS) {
      let chest = next.chests.find((c) => c.item === item)
      if (!chest) next.chests.push((chest = { item, now: { server: null, world: null }, history: {} }))
      const rows = (await call<Row[]>('getItemMarket', { itemId: item })) ?? []
      const row = (id: number | null): Row | undefined => rows.find((r) => r.serverId === id && r.market === 'exchange')
      chest.now = { server: nowOf(row(server)), world: nowOf(row(world)) }
      const history = {} as Record<ChestMarketId, ChestPoint[]>
      for (const [m, id] of [['server', server], ['world', world]] as const) {
        const h = id === null ? null : await call<{ points?: ChestPoint[] }>('getItemHistory', { itemId: item, serverId: id, market: 'exchange', range })
        history[m] = h?.points ?? chest.history[range]?.[m] ?? []
      }
      chest.history[range] = history
    }
    next.at[range] = Date.now()
    state = next
    file.save(() => state)
    broadcast('chests:changed', state)
  } finally {
    working = false
  }
}

export function startKinaChests(): void {
  state = (file.read() as ChestsState | null) ?? NO_CHESTS
}
