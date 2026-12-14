/**
 * A character's Daevanion boards from NCSoft's site (shared/daevanion.ts): each node's place,
 * grade and effects, and which are open. The site's open nodes lag 2-3 minutes behind the game
 * (a node given back at 20:18 showed at 20:21, 2026-12-13); the game's own list comes as you log in
 * (the character's sheet). Asked when the Daevanion page opens, again after STALE_MS; the last
 * answer kept in `<userData>/daevanion.json` for when the site cannot be reached.
 */
import { characterStore } from './characters.ts'
import { dataFile } from './dataFile.ts'
import { log } from './tracker.ts'
import { NODE_COST, type DaevBoard, type DaevanionMap, type DaevNodeType } from '../shared/daevanion.ts'

const INFO_URL = 'https://aion2.plaync.com/api/character/info'
const DETAIL_URL = 'https://aion2.plaync.com/api/character/daevanion/detail'
/** Asked again past this: the site's own lag is about as long. */
const STALE_MS = 2 * 60_000

interface SiteNode {
  nodeId: number
  row: number
  col: number
  type: string
  grade: string
  name: string
  open: number
  effectList?: { desc: string }[]
}

const file = dataFile('daevanion.json', 1_000)
let kept: Record<string, DaevanionMap> = {}
const asking = new Map<string, Promise<DaevanionMap | null>>()

async function getJson(url: string, params: Record<string, string | number>): Promise<Record<string, unknown>> {
  const query = new URLSearchParams(Object.entries(params).map(([k, v]): [string, string] => [k, String(v)]))
  const res = await fetch(`${url}?${query}`, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(15_000) })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return (await res.json()) as Record<string, unknown>
}

async function fetchMap(id: string): Promise<DaevanionMap | null> {
  const who = await characterStore.ncsoft(id)
  if (!who) return null
  const base = { lang: 'en-US', characterId: who.id, serverId: who.server, region: who.region }
  const info = await getJson(INFO_URL, base)
  const list = ((info['daevanion'] as { boardList?: { id: number; name: string }[] } | undefined)?.boardList ?? []).slice(0, 6)
  const boards: DaevBoard[] = []
  const open: number[] = []
  for (const b of list) {
    const d = await getJson(DETAIL_URL, { ...base, boardId: b.id })
    const nodes = ((d['nodeList'] as SiteNode[] | undefined) ?? []).filter((n) => n.type === 'Start' || n.type === 'Stat' || n.type === 'SkillLevel')
    boards.push({
      id: b.id,
      name: b.name,
      nodes: nodes.map((n) => ({
        id: n.nodeId, row: n.row, col: n.col, type: n.type as DaevNodeType, grade: n.grade,
        cost: n.type === 'Start' ? 0 : (NODE_COST[n.grade] ?? 1), name: n.name, effects: (n.effectList ?? []).map((e) => e.desc),
      })),
    })
    for (const n of nodes) if (n.open && n.type !== 'Start') open.push(n.nodeId)
  }
  return boards.length ? { at: Date.now(), boards, open } : null
}

export const daevanion = {
  /** A character's boards: kept ones when fresh (or `fresh` false), else asked of the site; the kept ones when it fails. */
  async get(id: string, fresh: boolean): Promise<DaevanionMap | null> {
    const have = kept[id] ?? null
    if (have && (!fresh || Date.now() - have.at < STALE_MS)) return have
    let p = asking.get(id)
    if (!p) {
      p = fetchMap(id)
        .then((map) => {
          if (map) {
            kept = { ...kept, [id]: map }
            file.save(() => kept)
            log(`daevanion: ${id}'s ${map.boards.length} boards from NCSoft, ${map.open.length} nodes open`)
          }
          return map
        })
        .catch((e: Error) => {
          log(`daevanion: ${id}'s boards: ${e.message}`)
          return null
        })
        .finally(() => asking.delete(id))
      asking.set(id, p)
    }
    return (await p) ?? have
  },
}

export function startDaevanion(): void {
  kept = (file.read() as Record<string, DaevanionMap> | null) ?? {}
}
