/**
 * The Daevanion boards: their map (NCSoft's site, main/daevanion.ts), what is open on yours (the
 * game as you log in, `26 E2`, else the site's), and the best layout for your points.
 *
 * Six boards a class: the first four share one pool of points (the white boards), the fifth has its
 * own (Ariel, the hard dungeons'), the sixth too (Azphel, PvP). A node costs its grade's points
 * (Common 1, Rare 2, Legend 3, Unique 4: Nayel's 384 spent, 381 with a Legend node given back, 383
 * with a Common one), opens only next to an open one (up, down, left, right: the start first), and
 * gives back its points for 500 Kina each (a whole board's reset costs the same: its points × 500).
 *
 * The layout: each node worth its effects (statValue, by what the pool is for: PvE, PvP), a skill
 * level as much as the best players of the class use the skill; then the most worth for the points,
 * grown from the start by the best path for its points, then bettered by giving back the least
 * worth nodes for better ones while it gains. A search, not a proof: a better layout may exist,
 * though none was found by it.
 */
import { skillCap, skillGuide } from './classBuilds.ts'
import PICKS_DATA from './daevanionPicks.json' with { type: 'json' }

interface Picks {
  source: string
  updatedAt: string
  classes: Record<string, { players: number; nodes: Record<string, number> }>
}
const PICKS = PICKS_DATA as Picks
export const PICKS_SOURCE = { source: PICKS.source, updatedAt: PICKS.updatedAt }
/** The share of the class's best players with the node open (Shugo.GG's top 50); null when not known. */
export const nodePick = (className: string | null, node: number): number | null => (className ? (PICKS.classes[className]?.nodes[String(node)] ?? null) : null)
/** How many of the class's best players the shares are of. */
export const pickPlayers = (className: string | null): number => (className ? (PICKS.classes[className]?.players ?? 0) : 0)
/**
 * How much the best players' choice counts in a node's worth a point, against the stats' own worth:
 * the most. Their picks tell what the stat worths alone missed (every Unique % node taken by all 49
 * Clerics, Damage Tolerance too; Prayer of Concentration by 40%), the stats' worth what fits you
 * (the mode, the points you have).
 */
export const PICK_WEIGHT = 0.7
import { skillName } from './build.ts'

export type DaevNodeType = 'Start' | 'Stat' | 'SkillLevel'
export interface DaevNode {
  id: number
  row: number
  col: number
  type: DaevNodeType
  grade: string
  /** Its points. */
  cost: number
  name: string
  /** "Attack Bonus +3", "Bolt +1". */
  effects: string[]
}
export interface DaevBoard {
  id: number
  name: string
  nodes: DaevNode[]
}
/** A character's boards, as NCSoft's site had them, with the nodes it says are open. */
export interface DaevanionMap {
  at: number
  boards: DaevBoard[]
  open: number[]
}

export const NODE_COST: Record<string, number> = { Common: 1, Rare: 2, Legend: 3, Unique: 4 }
export const KINA_PER_POINT = 500

/** A board's pool: the board's place in the class's six (its id's last digit): 1-4 → 1, 5 → 2 (Ariel), 6 → 3 (Azphel). */
export const boardPool = (board: number): 1 | 2 | 3 => (board % 10 === 5 ? 2 : board % 10 === 6 ? 3 : 1)
export type PoolId = 1 | 2 | 3
export const POOLS: PoolId[] = [1, 2, 3]
/**
 * Each pool's points besides those its crystals earned (the game tells only these, `2F E2`): the white
 * boards' 136, as Nayel's 248 earned for 384 in all, Nayoul's 190 for 326 and Nayell's 180 for 316
 * (level 45 all three; 2026-12-15). A pool's points: these plus the earned.
 */
export const DAEVANION_BASE: Record<PoolId, number> = { 1: 136, 2: 0, 3: 0 }

export type DaevMode = 'pve' | 'pvp'
/** What each pool is for: the white boards your choice (PvE by default), Ariel the bosses', Azphel PvP. */
export const poolMode = (pool: PoolId, main: DaevMode): DaevMode => (pool === 1 ? main : pool === 2 ? 'pve' : 'pvp')

/**
 * What a unit of a stat is worth, an Attack Bonus +3 node the measure (1). PvE first: the damage
 * stats above all (Damage Boost, Combat Speed, Cooldown Reduction), the defensive ones little; the
 * other mode's own stats next to nothing. A judgement, shown and changeable on the page.
 */
const BASE: Record<string, number> = {
  'Attack Bonus': 1 / 3,
  'Critical Hit': 0.12,
  'Combat Speed': 2,
  'Cooldown Reduction': 1.6,
  'Damage Boost': 2,
  'Critical Damage Boost': 1.6,
  'Multi-Hit Chance': 1.6,
  'Status Effect Chance': 0.5,
  HP: 0.0035,
  MP: 0.002,
  'Defense Bonus': 0.01,
  'Critical Hit Resist': 0.04,
  'Damage Tolerance': 1.2,
  'Critical Damage Tolerance': 0.5,
  'Multi-Hit Resist': 0.4,
  'Status Effect Resist': 0.4,
}
const PVE: Record<string, number> = {
  'PvE Attack': 1 / 3,
  'PvE Damage Boost': 2,
  'PvE Accuracy': 0.08,
  'PvE Defense': 0.01,
  'PvE Evasion': 0.04,
  'PvE Damage Tolerance': 0.8,
  'Boss Attack': 0.27,
  'Boss Damage Boost': 1.6,
  'Boss Defense': 0.008,
  'Boss Damage Tolerance': 0.6,
}
const PVP: Record<string, number> = {
  'PvP Attack': 1 / 3,
  'PvP Damage Boost': 2,
  'PvP Critical Hit': 0.12,
  'PvP Accuracy': 0.1,
  'PvP Defense': 0.016,
  'PvP Evasion': 0.13,
  'PvP Critical Hit Resist': 0.1,
  'PvP Damage Tolerance': 1.4,
}
/** The other mode's stats count this much of their own worth. */
const OFF_MODE = 0.05
/** In PvP the defensive stats count more: you are the one hit. */
const PVP_DEFENSE: Record<string, number> = { HP: 0.007, 'Defense Bonus': 0.02, 'Critical Hit Resist': 0.08, 'Damage Tolerance': 1.4, 'Critical Damage Tolerance': 0.8, 'Multi-Hit Resist': 0.8, 'Status Effect Resist': 0.9 }

/** The worth of a unit of each stat a mode, by stat name: the page's defaults. */
export function defaultWeights(mode: DaevMode): Record<string, number> {
  const out: Record<string, number> = { ...BASE }
  for (const [k, v] of Object.entries(PVE)) out[k] = mode === 'pve' ? v : v * OFF_MODE
  for (const [k, v] of Object.entries(PVP)) out[k] = mode === 'pvp' ? v : v * OFF_MODE
  if (mode === 'pvp') Object.assign(out, PVP_DEFENSE)
  return out
}

/** A node's effect read: "Combat Speed +1.5%" → stat "Combat Speed", 1.5. */
export function parseEffect(desc: string): { stat: string; value: number; percent: boolean } | null {
  const m = desc.match(/^(.*?)\s*\+\s*([\d.]+)\s*(%?)$/)
  return m ? { stat: m[1]!.trim(), value: Number(m[2]), percent: m[3] === '%' } : null
}

/** A skill level a node gives is worth this much for a skill all the best players run at level 20 (a Legend node costs 3). */
export const SKILL_WORTH = 3
/** A skill no top player runs is worth this much a level. */
const SKILL_FLOOR = 0.05

/**
 * What a level of each skill is worth to the class, by the skill's name (lower case): the share of
 * the best players running it (a passive is always on), by how far they raise it (their average
 * level against 20: Cleric's Empyrean Lord's Grace 25, past the game's 20 with the boards' levels;
 * Lightning Strike Scattershot 2, half of them running it). A skill already at the level the build
 * raises it to without the boards (`below`: its level, the boards' own levels taken off) is worth
 * no more levels from them (the owner, 2026-12-15).
 */
export function skillWorth(className: string | null, below?: (skill: number) => number | null): Map<string, number> {
  const out = new Map<string, number>()
  for (const g of skillGuide(className)) {
    const used = g.kind === 'passive' ? 1 : g.equipped
    const now = below?.(g.skill) ?? null
    const full = now !== null && now >= skillCap(g)
    out.set(skillName(g.skill).toLowerCase(), full ? SKILL_FLOOR * SKILL_WORTH : Math.max(SKILL_FLOOR, used * Math.min(1.25, g.level / 20)) * SKILL_WORTH)
  }
  return out
}

/**
 * What a node is worth: the best players' share with it open a point (PICK_WEIGHT of it), the rest
 * its stats by their weight and its skill levels by the skill's worth a point (at most 1.5, a point).
 */
export function nodeWorth(n: DaevNode, weights: Record<string, number>, skills: Map<string, number>, pick: number | null = null): number {
  const own = statWorth(n, weights, skills)
  if (pick === null || n.cost <= 0) return own
  return n.cost * (PICK_WEIGHT * pick + (1 - PICK_WEIGHT) * Math.min(1.5, own / n.cost))
}

/** A node's stats by their weight, its skill levels by the skill's worth. */
export function statWorth(n: DaevNode, weights: Record<string, number>, skills: Map<string, number>): number {
  let v = 0
  for (const e of n.effects) {
    const p = parseEffect(e)
    if (!p) continue
    if (n.type === 'SkillLevel') v += p.value * (skills.get(p.stat.toLowerCase()) ?? SKILL_FLOOR * SKILL_WORTH)
    else v += p.value * (weights[p.stat] ?? 0)
  }
  return v
}

// ---- the layout ------------------------------------------------------------------------------

interface Graph {
  nodes: DaevNode[]
  cost: number[]
  worth: number[]
  next: number[][]
  isStart: boolean[]
}

function graph(boards: DaevBoard[], worth: (n: DaevNode) => number): Graph {
  const nodes = boards.flatMap((b) => b.nodes)
  const at = new Map<string, number>()
  nodes.forEach((n, i) => at.set(`${Math.floor(n.id / 10_000)}:${n.row}:${n.col}`, i))
  const next = nodes.map((n) => {
    const b = Math.floor(n.id / 10_000)
    return [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ].flatMap(([dr, dc]) => {
      const j = at.get(`${b}:${n.row + dr!}:${n.col + dc!}`)
      return j === undefined ? [] : [j]
    })
  })
  const isStart = nodes.map((n) => n.type === 'Start')
  return { nodes, cost: nodes.map((n) => (n.type === 'Start' ? 0 : n.cost)), worth: nodes.map((n) => (n.type === 'Start' ? 0 : worth(n))), next, isStart }
}

/** A min-heap of nodes by (points, then less worth): the nearest first. */
class Heap {
  private a: [number, number, number][] = []
  push(d: number, w: number, i: number): void {
    const a = this.a
    a.push([d, w, i])
    let c = a.length - 1
    while (c > 0) {
      const p = (c - 1) >> 1
      if (!less(a[c]!, a[p]!)) break
      ;[a[c], a[p]] = [a[p]!, a[c]!]
      c = p
    }
  }
  pop(): number {
    const a = this.a
    if (!a.length) return -1
    const top = a[0]![2]
    const last = a.pop()!
    if (a.length) {
      a[0] = last
      let c = 0
      for (;;) {
        const l = 2 * c + 1
        const r = l + 1
        let m = c
        if (l < a.length && less(a[l]!, a[m]!)) m = l
        if (r < a.length && less(a[r]!, a[m]!)) m = r
        if (m === c) break
        ;[a[c], a[m]] = [a[m]!, a[c]!]
        c = m
      }
    }
    return top
  }
}
const less = (x: [number, number, number], y: [number, number, number]): boolean => x[0] < y[0] || (x[0] === y[0] && x[1] < y[1])

/** The best path's end for its points from the open nodes: the closed node whose cheapest path from them is worth most a point. */
function bestPath(g: Graph, open: boolean[], left: number): number[] | null {
  const n = g.nodes.length
  const dist = new Array<number>(n).fill(Infinity)
  const gain = new Array<number>(n).fill(0)
  const prev = new Array<number>(n).fill(-1)
  const queue: number[] = []
  for (let i = 0; i < n; i++)
    if (open[i])
      for (const j of g.next[i]!) {
        if (open[j] || g.cost[j]! > left) continue
        if (g.cost[j]! < dist[j]! || (g.cost[j] === dist[j] && g.worth[j]! > gain[j]!)) {
          dist[j] = g.cost[j]!
          gain[j] = g.worth[j]!
          prev[j] = -1
          queue.push(j)
        }
      }
  const done = new Array<boolean>(n).fill(false)
  const heap = new Heap()
  for (const j of queue) heap.push(dist[j]!, -gain[j]!, j)
  for (;;) {
    const k = heap.pop()
    if (k < 0) break
    if (done[k]) continue
    done[k] = true
    for (const j of g.next[k]!) {
      if (open[j] || done[j]) continue
      const d = dist[k]! + g.cost[j]!
      if (d > left) continue
      const w = gain[k]! + g.worth[j]!
      if (d < dist[j]! || (d === dist[j] && w > gain[j]!)) {
        dist[j] = d
        gain[j] = w
        prev[j] = k
        heap.push(d, -w, j)
      }
    }
  }
  let best = -1
  let ratio = 0
  for (let i = 0; i < n; i++) {
    if (!done[i] || dist[i]! <= 0) continue
    const r = gain[i]! / dist[i]!
    if (r > ratio + 1e-9) {
      ratio = r
      best = i
    }
  }
  if (best < 0) return null
  const path: number[] = []
  for (let i = best; i >= 0; i = prev[i]!) path.push(i)
  return path
}

function fill(g: Graph, open: boolean[], budget: number): number {
  let left = budget - open.reduce((s, o, i) => s + (o ? g.cost[i]! : 0), 0)
  for (;;) {
    const path = bestPath(g, open, left)
    if (!path) return left
    for (const i of path) {
      open[i] = true
      left -= g.cost[i]!
    }
  }
}

const total = (g: Graph, open: boolean[]): number => open.reduce((s, o, i) => s + (o ? g.worth[i]! : 0), 0)

/** Whether giving back `k` leaves every open node of its board joined to the start. */
function removable(g: Graph, open: boolean[], k: number): boolean {
  if (g.isStart[k] || !open[k]) return false
  const board = Math.floor(g.nodes[k]!.id / 10_000)
  const members: number[] = []
  let start = -1
  for (let i = 0; i < g.nodes.length; i++) {
    if (!open[i] || i === k || Math.floor(g.nodes[i]!.id / 10_000) !== board) continue
    members.push(i)
    if (g.isStart[i]) start = i
  }
  if (start < 0) return true
  const seen = new Set([start])
  const stack = [start]
  while (stack.length) {
    const i = stack.pop()!
    for (const j of g.next[i]!) if (open[j] && j !== k && !seen.has(j)) (seen.add(j), stack.push(j))
  }
  return seen.size === members.length
}

/**
 * The best layout found for a pool's points: grown from `from` (the nodes open now, then from the
 * starts alone), then each least worth node given back for better ones while that gains. A node open
 * now counts a hair more (KEEP): of two layouts as good, the one giving back less.
 */
export function bestLayout(boards: DaevBoard[], budget: number, worth: (n: DaevNode) => number, from: Set<number>, keep = false): Set<number> {
  // Kina is no object (the owner's word): a node open now counts only a hair more, the layout
  // giving back less of two as good.
  const KEEP = 1e-3
  const g = graph(boards, (n) => worth(n) + (from.has(n.id) ? KEEP * n.cost : 0))
  const starts = g.nodes.map((n) => n.type === 'Start')
  const reachable = (set: boolean[]): boolean[] => {
    // Only what joins a start: a node open now but cut off is not kept.
    const out = starts.slice()
    const stack = out.flatMap((o, i) => (o ? [i] : []))
    while (stack.length) {
      const i = stack.pop()!
      for (const j of g.next[i]!) if (set[j] && !out[j]) (out[j] = true, stack.push(j))
    }
    return out
  }
  const fromNow = reachable(g.nodes.map((n) => from.has(n.id)))
  const spentNow = fromNow.reduce((s, o, i) => s + (o ? g.cost[i]! : 0), 0)
  // Keeping every node open now: only the points left spent, nothing given back.
  const seeds: boolean[][] = keep ? [fromNow] : [starts.slice()]
  if (!keep && spentNow <= budget) seeds.unshift(fromNow)
  let best: boolean[] | null = null
  for (const seed of seeds) {
    const open = seed.slice()
    fill(g, open, Math.max(budget, keep ? spentNow : 0))
    if (!keep) improve(g, open, budget)
    if (!best || total(g, open) > total(g, best) + 1e-9) best = open
  }
  return new Set(g.nodes.flatMap((n, i) => (best![i] && n.type !== 'Start' ? [n.id] : [])))
}

/** Give back the least worth nodes a point, one at a time, for the best refill: kept while it gains. */
function improve(g: Graph, open: boolean[], budget: number): void {
  const TRIES = 40
  for (let round = 0; round < 60; round++) {
    const now = total(g, open)
    const leaves = open
      .flatMap((o, i) => (o && removable(g, open, i) ? [i] : []))
      .sort((a, b) => g.worth[a]! / Math.max(1, g.cost[a]!) - g.worth[b]! / Math.max(1, g.cost[b]!))
      .slice(0, TRIES)
    let better: boolean[] | null = null
    let gain = 1e-6
    for (const k of leaves) {
      const trial = open.slice()
      trial[k] = false
      fill(g, trial, budget)
      const d = total(g, trial) - now
      if (d > gain) ((gain = d), (better = trial))
    }
    if (!better) return
    for (let i = 0; i < open.length; i++) open[i] = better[i]!
  }
}

/** A plan against what is open: the nodes to take, to give back, the Kina it costs. */
export interface DaevPlan {
  open: Set<number>
  add: Set<number>
  remove: Set<number>
  kina: number
  /** Worth now and after, by pool. */
  worth: Record<PoolId, { now: number; after: number }>
}

/** `keep`: nothing given back, only the points left spent. */
export function plan(map: DaevanionMap, open: Set<number>, budgets: Record<PoolId, number>, worth: (n: DaevNode, pool: PoolId) => number, keep = false): DaevPlan {
  const after = new Set<number>()
  const result: DaevPlan = { open: after, add: new Set(), remove: new Set(), kina: 0, worth: { 1: { now: 0, after: 0 }, 2: { now: 0, after: 0 }, 3: { now: 0, after: 0 } } }
  for (const pool of POOLS) {
    const boards = map.boards.filter((b) => boardPool(b.id) === pool)
    if (!boards.length) continue
    const w = (n: DaevNode): number => worth(n, pool)
    const layout = bestLayout(boards, budgets[pool], w, open, keep)
    for (const b of boards)
      for (const n of b.nodes) {
        if (n.type === 'Start') continue
        const was = open.has(n.id)
        const is = layout.has(n.id)
        if (is) after.add(n.id)
        if (is && !was) result.add.add(n.id)
        if (was && !is) (result.remove.add(n.id), (result.kina += n.cost * KINA_PER_POINT))
        if (was) result.worth[pool].now += w(n)
        if (is) result.worth[pool].after += w(n)
      }
  }
  return result
}

/** The effects of a set of nodes summed, as the game's Board Effect tab lists them: stats, then skills. */
export function boardEffect(map: DaevanionMap, open: Set<number>): { stats: Map<string, { value: number; percent: boolean }>; skills: Map<string, number> } {
  const stats = new Map<string, { value: number; percent: boolean }>()
  const skills = new Map<string, number>()
  for (const b of map.boards)
    for (const n of b.nodes) {
      if (!open.has(n.id)) continue
      for (const e of n.effects) {
        const p = parseEffect(e)
        if (!p) continue
        if (n.type === 'SkillLevel') skills.set(p.stat, (skills.get(p.stat) ?? 0) + p.value)
        else stats.set(p.stat, { value: Math.round(((stats.get(p.stat)?.value ?? 0) + p.value) * 100) / 100, percent: p.percent })
      }
    }
  return { stats, skills }
}

/** The points a set of nodes costs, by pool. */
export function spentBy(map: DaevanionMap, open: Set<number>): Record<PoolId, number> {
  const out: Record<PoolId, number> = { 1: 0, 2: 0, 3: 0 }
  for (const b of map.boards) for (const n of b.nodes) if (open.has(n.id) && n.type !== 'Start') out[boardPool(b.id)] += n.cost
  return out
}
