/**
 * The crafting recipes (recipes.ts, questlog.gg's), the one way to them: by id or all, each with its
 * fields named. What every craft reader uses: the crafts' forecast (gather.ts), their stats
 * (craftStats.ts), the items crafts make (itemInfo.ts), the Recipes page (recipeCost.ts).
 */
import { ITEM_LEVELS } from './itemLevels.ts'
import { RECIPE_DETAILS, RECIPES, type RecipeProduct } from './recipes.ts'

export interface RecipeItem {
  item: number
  quantity: number
  name: string
  grade: number
  icon: string | null
  /** Its item level (equipment's; itemLevels.ts), null for the rest. */
  level: number | null
}

export interface Recipe {
  id: number
  /** blacksmithing, alchemy...; and its kind within it (sword...), null when not known. */
  craft: string
  kind: string | null
  /** The mastery it asks: its grade (beginner...) and level (0 when not known). */
  mastery: { grade: string | null; level: number }
  /** Kina the craft itself costs. */
  kina: number
  product: RecipeItem
  /** What a proc makes instead (a better item, or the same twice), and its chance (0-1). */
  proc: RecipeItem | null
  procChance: number
  /** What it takes; empty when questlog did not say. */
  inputs: RecipeItem[]
  /** Its success rate by your mastery over the one it asks (the first at that one); null when it never fails. */
  successRates: number[] | null
  /** The faction it is for (light, dark), null both. */
  race: string | null
}

const item = ([id, quantity, name, grade, icon]: RecipeProduct): RecipeItem => ({ item: id, quantity, name, grade, icon, level: ITEM_LEVELS[String(id)] ?? null })

const book = new Map<number, Recipe>()
function make(id: number): Recipe | null {
  const r = RECIPES[String(id)]
  if (!r) return null
  const [plain, proc, procChance, craft] = r
  const d = RECIPE_DETAILS[String(id)]
  return {
    id,
    craft,
    kind: d?.[1] ?? null,
    mastery: { grade: d?.[2][0] ?? null, level: d?.[2][1] ?? 0 },
    kina: d?.[3] ?? 0,
    product: item(plain),
    proc: proc ? item(proc) : null,
    procChance,
    inputs: (d?.[0] ?? []).map(item),
    successRates: d?.[4] ?? null,
    race: d?.[5] ?? null,
  }
}

/** A recipe by its id; null when not known. */
export function recipe(id: number): Recipe | null {
  const known = book.get(id)
  if (known) return known
  const r = make(id)
  if (r) book.set(id, r)
  return r
}

/** A recipe's success at your mastery in its craft (null: not known, the rate at the one it asks); 1 when it never fails. */
export function successAt(r: Recipe, mastery: number | null): number {
  const rates = r.successRates
  if (!rates?.length) return 1
  const at = mastery === null ? 0 : Math.min(rates.length - 1, Math.max(0, mastery - r.mastery.level))
  return rates[at]!
}

/** Whether a faction can learn a recipe (questlog's light: the Elyos, dark: the Asmodians; none both). */
export const forFaction = (r: Recipe, faction: 'elyos' | 'asmodians'): boolean => !r.race || r.race === (faction === 'elyos' ? 'light' : 'dark')

/** A recipe's kind as the game names it: questlog's `misc_alchemy`... are the craft's Materials. */
export const kindName = (kind: string): string => (kind.startsWith('misc') ? 'Materials' : kind.charAt(0).toUpperCase() + kind.slice(1))

let all: Recipe[] | null = null
/** Every recipe. */
export function allRecipes(): Recipe[] {
  all ??= Object.keys(RECIPES).map((id) => recipe(Number(id))!)
  return all
}
