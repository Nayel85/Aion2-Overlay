import { GATHER_BONUSES, GATHERABLES, type GatherDrop } from './gatherables.ts'
import { asItem, type ForecastItem, type ItemTuple } from './itemRef.ts'
import { recipe as recipeById, type Recipe, type RecipeItem } from './recipeBook.ts'

/** What a gathering or a craft will give: the item, how many, and how it shows. */
export type { ForecastItem } from './itemRef.ts'

/** A gathering's or a craft's outcome, known as it starts (main/gather.ts). */
export interface GatherForecast {
  kind: 'gather' | 'craft'
  /** A craft's better item (green, where a white one is crafted) or its double is a proc. */
  outcome: 'ok' | 'rankUp' | 'fail' | 'proc'
  /** It gives twice as much (a gathering's x2, or a craft whose proc is its item twice). */
  doubled: boolean
  /** A grade rolled that is the plain item more times (a plant's: Coriolus x3), else 1. */
  times: number
  /** What it will give (on a failed gathering, what it would have); null while not known. */
  item: ForecastItem | null
  /** The grade rolled (1 plain, 2 Fine, 3 Pure, 4 Radiant): its colour while the item is not known. */
  grade?: number
  /** When it started (ms), and how long it takes, as its steps say (null when not told). */
  at: number
  durationMs: number | null
  /** A gathering's rolls, as the game rolled them (the engine's `gather_rolls`); none for a craft. */
  rolls: GatherRoll[]
  /** What came with it besides its item, seldom (a Poko's Skin Bundle): told as it reaches your bags, after the result. */
  bonus?: ForecastItem
}

/** One roll of a gathering: how long it plays, what it adds to each gauge, Lady Luck's or the doubling. */
export interface GatherRoll {
  ms: number
  success: number
  failure: number
  luck: boolean
  doubled: boolean
  /** The skills it fired, each with its level in its id (shared/gatherSkills.ts). */
  skills?: number[]
}

/**
 * A gathering spot's kind (its template, as the game sends it: one per resource, Odyle 1500000 and
 * 1500062) -> the plain item it gives, learnt from its results.
 */
export type GatherTemplates = Record<string, number>

/** Known before any gathering: the owner's of 2026-11-22 and 23, gathered or told by the map. */
export const GATHER_TEMPLATES_SEED: GatherTemplates = {
  '1500000': 610_610_013,
  // Orichalcum Ore and Sapphire Gemstone: their spots seen in Verteron all on the map's (25 of 25,
  // 12 of 12, 2026-12-01), never learnt as the votes started again with each run.
  '1500004': 610_620_013,
  '1500020': 610_660_025,
  '1500022': 610_660_027,
  '1500062': 610_610_013,
  '1500012': 610_650_011,
  '1500021': 610_660_026,
  '1500041': 610_680_043,
}


/** Each plain item's grades (1 plain, 2 ranked up...): every spot that gives one gives the same. */
const BY_PLAIN = new Map<number, Record<string, GatherDrop>>()
for (const [, , groups] of Object.values(GATHERABLES)) if (groups['1']) BY_PLAIN.set(groups['1'][0], groups)

/** The plain item a spot's kind gives, at grade 1. */
export const plainItem = (plain: number | undefined): ForecastItem | null => gatherItem(plain, 1)

/** What a gathering gives: its spot's plain item, at the grade the game rolled (1 plain, 2 ranked up...). */
export function gatherItem(plain: number | undefined, grade: number): ForecastItem | null {
  if (!plain) return null
  const groups = BY_PLAIN.get(plain)
  const drop = groups?.[String(grade)] ?? groups?.['1']
  return drop ? asItem(drop) : null
}

const BONUSES = new Map(GATHER_BONUSES.map((d) => [d[0], d]))
/** A gathering's bonus, as it shows (`count` of it), or null: not one (questlog's bonus drops). */
export function gatherBonus(id: number | string, count: number): ForecastItem | null {
  const d = BONUSES.get(Number(id))
  return d ? { ...asItem(d), count } : null
}

/** A recipe (recipeBook.ts): its product and proc product, its proc chance and craft; null when unknown. */
export const recipeOf = (recipe: number): Recipe | null => recipeById(recipe)

/** A resource's plain item, by its name (questlog's: every spot of one gives the same). */
const PLAIN_BY_NAME = new Map<string, number>()
for (const [name, , groups] of Object.values(GATHERABLES)) if (groups['1'] && !PLAIN_BY_NAME.has(name)) PLAIN_BY_NAME.set(name, groups['1'][0])
export const plainItemByName = (name: string): number | undefined => PLAIN_BY_NAME.get(name)
const NAME_BY_PLAIN = new Map([...PLAIN_BY_NAME].map(([name, item]) => [item, name]))
/** A plain item's resource name (the map's: "Odyle"), the reverse of `plainItemByName`. */
export const resourceName = (plain: number): string | undefined => NAME_BY_PLAIN.get(plain)

/** What a craft makes, plain or on a proc; and whether its proc is the same item twice. */
export function craftItem(recipe: number, proc: boolean): { item: ForecastItem | null; doubled: boolean } {
  const r = recipeById(recipe)
  if (!r) return { item: null, doubled: false }
  const tuple = (i: RecipeItem): ItemTuple => [i.item, i.quantity, i.name, i.grade, i.icon]
  const better = r.proc
  if (!proc || !better) return { item: asItem(tuple(r.product)), doubled: false }
  return { item: asItem(tuple(better)), doubled: better.item === r.product.item && better.quantity > r.product.quantity }
}
