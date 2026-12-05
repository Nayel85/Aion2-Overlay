/**
 * The Kina chests on the market's exchange: their price
 * now and over time, on your server's exchange and your region's world one (questlog.gg's, fetched
 * by main/kinaChests.ts). The exchange window shows them as the market opens (main/index.ts).
 */

/** The three tradeable chests, the least Kina first. */
export const KINA_CHESTS = [
  { item: 516150001, kina: 400_000, grade: 21 },
  { item: 516140001, kina: 2_000_000, grade: 31 },
  { item: 516130001, kina: 10_000_000, grade: 41 },
] as const

export type ChestRange = '7d' | '30d' | 'all'
export const CHEST_RANGES: ChestRange[] = ['7d', '30d', 'all']
export type ChestMarketId = 'server' | 'world'

/** A moment of a chest's price: its time (ms), its lowest, highest and last price, its listings. */
export type ChestPoint = [at: number, low: number, high: number, last: number, listings: number]

/** A chest on an exchange now. */
export interface ChestNow {
  minPrice: number | null
  median7d: number | null
  listings: number
  low30d: number | null
  high30d: number | null
  /** Its change over a day and over a week (0.05: +5%). */
  change24h: number | null
  change7d: number | null
}

export interface ChestState {
  item: number
  now: Record<ChestMarketId, ChestNow | null>
  /** Its price over each range asked, by exchange. */
  history: Partial<Record<ChestRange, Record<ChestMarketId, ChestPoint[]>>>
}

export interface ChestsState {
  server: number | null
  chests: ChestState[]
  /** When each range was last fetched. */
  at: Partial<Record<ChestRange, number>>
}

export const NO_CHESTS: ChestsState = { server: null, chests: [], at: {} }

/** A price for a million Kina: how the chests compare. */
export const perMillion = (price: number | null, kina: number): number | null => (price === null ? null : price / (kina / 1_000_000))
