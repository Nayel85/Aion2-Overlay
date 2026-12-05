/**
 * The crafting recipes, priced (the Recipes page): what one takes, what you already have of it, what
 * it costs to craft buying what is missing or buying it all, and what its product sells for, a proc
 * counted at its chance (the better item, or the same twice). On your server's market and on your
 * region's world market (shared/market.ts). A price not known leaves its total out, never guessed.
 */
import { allRecipes, forFaction, successAt, type Recipe } from './recipeBook.ts'
import { marketItem, marketValue, worldValue, type MarketPrices } from './market.ts'
import { STORAGE_OF, type Inventories } from './inventory.ts'

/**
 * A recipe as the page shows it: one craft (a product from the same ingredients), its ways together,
 * each with its own product (the sure way's is a twin, sold apart).
 * The game has it twice at times: one that can fail and proc, and one that never fails nor procs
 * (and the same for each faction). The row is the first way (the one that can proc, if any).
 */
export interface RecipeRow extends Recipe {
  /** Its ways: the one that can fail and proc, the sure one; one of them only, mostly. */
  ways: Recipe[]
}

// By the product's name, not its id: the sure way makes a twin of it (another id, the same name).
const craftKey = (r: Recipe): string => `${r.product.name}|${r.product.grade}|${r.inputs.map((i) => `${i.item}x${i.quantity}`).sort().join(',')}`
const grouped = new Map<string, RecipeRow[]>()
/** Every recipe with what it takes (those questlog gave its ingredients), its ways together: a faction's (null: both). */
export function recipeRows(faction: 'elyos' | 'asmodians' | null = null): RecipeRow[] {
  const known = grouped.get(faction ?? 'both')
  if (known) return known
  const by = new Map<string, Recipe[]>()
  for (const r of allRecipes()) if (r.inputs.length && (!faction || forFaction(r, faction))) by.set(craftKey(r), [...(by.get(craftKey(r)) ?? []), r])
  const rows = [...by.values()].map((list) => {
    // A way of each kind (the factions' twins alike): the one that can fail first.
    const risky = list.find((r) => r.successRates)
    const sure = list.find((r) => !r.successRates)
    const ways = [risky, sure].filter((r): r is Recipe => !!r)
    return { ...ways[0]!, ways }
  })
  grouped.set(faction ?? 'both', rows)
  return rows
}

let makers: Map<number, RecipeRow[]> | null = null
/** The recipes making an item (a product or its proc's), by item (`marketItem`): an ingredient you can craft. */
export function recipesMaking(item: number): RecipeRow[] {
  if (!makers) {
    makers = new Map()
    for (const r of recipeRows()) {
      const k = marketItem(r.product.item)
      makers.set(k, [...(makers.get(k) ?? []), r])
    }
  }
  return makers.get(marketItem(item)) ?? []
}

/** What you have of an item, where: the character playing's bags and warehouse, the account's warehouse. */
export interface Owned {
  bag: number
  warehouse: number
  account: number
}
export const ownedTotal = (o: Owned | undefined): number => (o ? o.bag + o.warehouse + o.account : 0)

/**
 * How many of each item you have where a craft can take it from: the character playing's bags and
 * warehouse, and the account's. A bound item and its tradeable twin together (`marketItem`).
 */
export function ownedCounts(inventories: Inventories, character: string | null): Map<number, Owned> {
  const counts = new Map<number, Owned>()
  const add = (slots: Record<string, { item: number; amount: number }> | undefined, where: (key: string) => keyof Owned | null): void => {
    for (const [key, s] of Object.entries(slots ?? {})) {
      const place = where(key)
      if (!place) continue
      const k = marketItem(s.item)
      const o = counts.get(k) ?? { bag: 0, warehouse: 0, account: 0 }
      o[place] += s.amount
      counts.set(k, o)
    }
  }
  // A character's slots by `<storage byte>:<slot>`: their bags and warehouse, not what they wear.
  if (character) {
    add(inventories.characters[character]?.slots, (key) => {
      const s = STORAGE_OF[Number(key.split(':')[0])]
      return s === 'bag' ? 'bag' : s === 'warehouse' ? 'warehouse' : null
    })
  }
  add(inventories.account?.slots, () => 'account')
  return counts
}

export interface RecipeCost {
  /** Kina to buy what you do not have, and to buy it all (the craft's own cost in both); null when a price is missing. */
  missing: number | null
  all: number | null
  /** What the products sell for, a proc at its chance; null when a price is missing. */
  sale: number | null
  /** Its success at your mastery (1 when it never fails: a failure assumed to take the ingredients). */
  success: number
  /** What it earns: the sale less the cost, buying what is missing; and that over the cost. */
  profit: number | null
  margin: number | null
  /** Items with no price: why a total is left out. */
  unpriced: number[]
}

/** What of an ingredient you lack for `times` crafts. */
export const lackingOf = (input: { item: number; quantity: number }, owned: Map<number, Owned>, times = 1): number =>
  Math.max(0, input.quantity * times - ownedTotal(owned.get(marketItem(input.item))))

/**
 * A recipe crafted `times` times, priced with `price` (your server's market, or the world's), at your
 * mastery in its craft (null: the rate at the one it asks): what fails sells nothing.
 */
export function recipeCost(row: Recipe, owned: Map<number, Owned>, price: (item: number) => number | null, times = 1, mastery: number | null = null): RecipeCost {
  const success = successAt(row, mastery)
  const unpriced: number[] = []
  const of = (i: number): number | null => {
    const p = price(i)
    if (p === null) unpriced.push(i)
    return p
  }
  let missing: number | null = row.kina * times
  let all: number | null = row.kina * times
  for (const input of row.inputs) {
    const p = of(input.item)
    const lacking = lackingOf(input, owned, times)
    if (p === null) {
      all = null
      if (lacking > 0) missing = null
      continue
    }
    if (all !== null) all += p * input.quantity * times
    if (missing !== null) missing += p * lacking
  }
  const plain = of(row.product.item)
  const proc = row.proc ? of(row.proc.item) : 0
  const sale =
    plain === null || proc === null
      ? null
      : times * success * ((1 - row.procChance) * plain * row.product.quantity + (row.proc ? row.procChance * proc * row.proc.quantity : 0))
  const profit = sale !== null && missing !== null ? sale - missing : null
  return { missing, all, sale, success, profit, margin: profit !== null && missing ? profit / missing : null, unpriced: [...new Set(unpriced)] }
}

/** Prices on your server's market, and on the world's, from what main fetched. */
export const serverPrice = (prices: MarketPrices) => (i: number): number | null => marketValue(prices[marketItem(i)])
export const worldPrice = (prices: MarketPrices) => (i: number): number | null => worldValue(prices[marketItem(i)])

/** Every item a recipe's prices need (all its ways'). */
export const recipeItems = (row: Recipe | RecipeRow): number[] => [
  ...new Set(('ways' in row ? row.ways : [row]).flatMap((w) => [w.product.item, ...(w.proc ? [w.proc.item] : []), ...w.inputs.map((i) => i.item)])),
]
