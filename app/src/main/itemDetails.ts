/**
 * An equipment's base stats and enchantment bonuses (shared/equipment.ts ItemDetails), from
 * questlog.gg's item database: asked the first time the Inventory page shows the item's window,
 * then kept in `<userData>/itemdetails/<id>.json`. The windows have no network (index.ts
 * blockNetwork): they ask through here, for an item id only.
 */
import { app } from 'electron'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { log } from './tracker.ts'
import type { ItemDetails } from '../shared/equipment.ts'
import type { SkillDetails } from '../shared/build.ts'

/** questlog's item database (its old `trpc/database.getItem` redirects here, 2026-12-13). */
const API = 'https://questlog.gg/aion-2/api/database/trpc'
const HEADERS = { 'user-agent': 'aion2-drop-tracker (personal pet collection tracker)', accept: 'application/json' }
const asked = new Map<string, Promise<ItemDetails | null>>()
/** What a kept file holds: the details, as first kept (an older app's had no soulRange, then no kind: asked again). */
const complete = (d: ItemDetails): boolean => d.soulRange !== undefined && d.kind !== undefined

interface QuestlogItem {
  description?: string
  subCategory?: string
  equipmentInfo?: { itemLevel?: number; useSubStatSkill?: boolean; godStoneSlotCount?: number; magicStoneSlotCount?: number; soulbindRandomStatCount?: number }
  itemStats?: {
    mainStats?: Record<string, number>
    enchants?: { level: number; stats: Record<string, { value: number }> }[]
    subStats?: { id: string; type?: string; minValue: number; maxValue: number; randomWeight?: number }[]
    exceedEnchants?: unknown[]
  }
  itemEnchant?: { level: number }[]
  itemSoulAdd?: { costGold?: number; costItemCount?: number; costItem?: { name?: string } } | null
}

async function fetchDetails(id: string): Promise<ItemDetails | null> {
  const dir = join(app.getPath('userData'), 'itemdetails')
  const file = join(dir, `${id}.json`)
  if (existsSync(file)) {
    const kept = JSON.parse(readFileSync(file, 'utf8')) as ItemDetails
    if (complete(kept)) return kept
  }
  const res = await fetch(`${API}/item.get?input=${encodeURIComponent(JSON.stringify({ language: 'en', id }))}`, { headers: HEADERS })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const item = ((await res.json()) as { result?: { data?: QuestlogItem | null } }).result?.data
  if (!item) return null
  const details: ItemDetails = {
    itemLevel: item.equipmentInfo?.itemLevel ?? null,
    main: item.itemStats?.mainStats ?? {},
    enchants: Object.fromEntries((item.itemStats?.enchants ?? []).map((e) => [e.level, Object.fromEntries(Object.entries(e.stats).map(([k, s]) => [k, s.value]))])),
    soulRange: Object.fromEntries((item.itemStats?.subStats ?? []).map((s) => [s.id, [s.minValue, s.maxValue]])),
    kind: item.subCategory ?? '',
    soulWeight: Object.fromEntries((item.itemStats?.subStats ?? []).flatMap((s) => (s.randomWeight ? [[s.id, s.randomWeight]] : []))),
    soulSkills: item.equipmentInfo?.useSubStatSkill ?? false,
    lines: item.equipmentInfo?.soulbindRandomStatCount ?? 0,
    stoneSlots: item.equipmentInfo?.magicStoneSlotCount ?? 0,
    theostoneSlots: item.equipmentInfo?.godStoneSlotCount ?? 0,
    // Levels 0 to 15, 0 to 5: the most is the last.
    maxEnchant: Math.max(0, (item.itemEnchant?.length ?? 1) - 1),
    maxAmplify: Math.max(0, (item.itemStats?.exceedEnchants?.length ?? 1) - 1),
    fuse: item.itemSoulAdd ? { kina: item.itemSoulAdd.costGold ?? 0, stones: item.itemSoulAdd.costItemCount ?? 0, stone: (item.itemSoulAdd.costItem?.name ?? '').replace(' (Bound)', '') } : null,
    // Its first line ("Grants [...]") and the menu's note dropped: what it does, plain.
    description: (item.description ?? '').replace(/<[^>]+>/g, '').split('\n').filter((l) => l && !/^Grants \[|can be found in the/.test(l)).join('\n'),
  }
  mkdirSync(dir, { recursive: true })
  writeFileSync(file, JSON.stringify(details))
  return details
}

/** The item's details, kept or asked once; null when questlog has none (or could not be reached). */
export function itemDetails(id: number): Promise<ItemDetails | null> {
  const key = String(Math.trunc(id))
  if (!/^\d{9}$/.test(key)) return Promise.resolve(null)
  let p = asked.get(key)
  if (!p) {
    p = fetchDetails(key).catch((err: unknown) => {
      log(`item details: ${key}: ${String(err)}`)
      asked.delete(key)
      return null
    })
    asked.set(key, p)
  }
  return p
}

// ---- skills: their specialities (the Build page), kept in `<userData>/skilldetails/<id>.json` ----

const askedSkills = new Map<string, Promise<SkillDetails | null>>()

interface QuestlogSkill {
  name?: string
  subCategory?: string
  specializations?: { id: number; slot: number; parentSkillLvl: number; specialized?: string }[]
}

async function fetchSkill(id: string): Promise<SkillDetails | null> {
  const dir = join(app.getPath('userData'), 'skilldetails')
  const file = join(dir, `${id}.json`)
  if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8')) as SkillDetails
  const res = await fetch(`${API}/skill.get?input=${encodeURIComponent(JSON.stringify({ language: 'en', id }))}`, { headers: HEADERS })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const skill = ((await res.json()) as { result?: { data?: QuestlogSkill | null } }).result?.data
  if (!skill) return null
  const details: SkillDetails = {
    name: skill.name ?? '',
    category: skill.subCategory ?? '',
    specs: (skill.specializations ?? []).map((s) => ({ id: s.id, option: s.slot, level: s.parentSkillLvl, text: (s.specialized ?? '').replace(/<[^>]+>/g, '') })),
  }
  mkdirSync(dir, { recursive: true })
  writeFileSync(file, JSON.stringify(details))
  return details
}

/** A skill's details by its root id, kept or asked once; null when questlog has none (or could not be reached). */
export function skillDetails(id: number): Promise<SkillDetails | null> {
  const key = String(Math.trunc(id))
  if (!/^\d{8}$/.test(key)) return Promise.resolve(null)
  let p = askedSkills.get(key)
  if (!p) {
    p = fetchSkill(key).catch((err: unknown) => {
      log(`skill details: ${key}: ${String(err)}`)
      askedSkills.delete(key)
      return null
    })
    askedSkills.set(key, p)
  }
  return p
}
