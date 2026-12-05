/**
 * Everything the windows render from, kept in step with main. Each window has its own copy of
 * this store (separate renderers); main broadcasts every change to all of them.
 */
import { pveInstance } from '@shared/sessions.ts'
import { groupSizeAt } from '@shared/instances.ts'
import { defineStore } from 'pinia'
import { computed, reactive, ref, shallowReactive, toRaw } from 'vue'
import { SETTINGS_DEFAULTS, type SettingKey, type Settings } from '@shared/settings.ts'
import { canAttack, MAX_LEVEL, pvpSummary, NO_NEARBY, type AggroMob, type Cube, type Enemy, type InView, VIEW_RANGE, type Nearby, type TargetPlayer, type Pet, type ShopStock, type SoulToast, type TrackerStatus } from '@shared/tracker.ts'
import { kinaPerHour, kinaSeries, NO_KINA, type KinaSession } from '@shared/kina.ts'
import { NO_ABYSS, type AbyssSession, type RiftFarm } from '@shared/abyss.ts'
import { perHour, series } from '@shared/earnings.ts'
import { upcomingTimers, type FieldBosses, type TimerAlert, type TimerId } from '@shared/timers.ts'
import type { Buff } from '@shared/buffs.ts'
import type { Cone } from '@shared/minimapCone.ts'
import { oddsRatio, type Strength } from '@shared/enemyOdds.ts'
import { allCorridors, allCounters, type Characters } from '@shared/characters.ts'
import { abyssWorld } from '@shared/worlds.ts'
// Only its type: the sessions module brings the item, recipe and gathering tables, which only the
// dashboard needs (each window loads its own page).
import type { Sessions } from '@shared/sessions.ts'
import { NO_INVENTORIES, type Inventories } from '@shared/inventory.ts'
import { NO_APPLICANTS, type Applicants } from '@shared/applicants.ts'
import { NO_PARTY, type Party } from '@shared/party.ts'
import { setPlayerRegion } from '@shared/timers.ts'
import type { FlightPower } from '@shared/flight.ts'
import type { GatherForecast } from '@shared/gather.ts'
import { bridge } from '@/lib/bridge.ts'
import { keeps } from '@shared/ipc.ts'
import type { Genus } from '@/lib/petDb.ts'
import type { Continent } from '@/lib/spawns.ts'

const TOAST_MS = 5000

/** This window's page, as App.vue reads it: what it keeps of the big things (shared/ipc.ts KEEPS). */
const page = location.hash.replace(/^#\/?/, '') || 'panel'

export const useApp = defineStore('app', () => {
  const settings = ref<Settings>(structuredClone(SETTINGS_DEFAULTS))
  const status = ref<TrackerStatus | null>(null)
  const petMap = ref(new Map<number, Pet>())
  const toasts = ref<SoulToast[]>([])
  const hudEditing = ref(false)
  const panelVisible = ref(false)
  const ready = ref(false)
  /**
   * Where you are and what is around (the engine's `nearby`), each part set alone and only when it
   * changes: the game's minimap gives your place a few times a second, and what reads the zone or
   * the monsters (the pets around, in every overlay) does not run again with each step.
   */
  const nearby = shallowReactive<Nearby>({ ...NO_NEARBY })
  function setNearby(n: Nearby): void {
    if (n.world !== nearby.world) nearby.world = n.world
    if (String(n.position) !== String(nearby.position)) nearby.position = n.position
    if (n.positionAt !== nearby.positionAt) nearby.positionAt = n.positionAt
    if (JSON.stringify(n.monsters) !== JSON.stringify(nearby.monsters)) nearby.monsters = n.monsters
  }
  /** The timers alerting now (the bubble shakes while there are any). */
  const alerting = ref<TimerAlert[]>([])
  /** The field bosses as the map last listed them (the Gartua timer). */
  const fieldBosses = ref<FieldBosses>({})
  /** Your characters, with their counters at their last login (the Characters page). */
  const characters = ref<Characters>({})
  /** The character playing, as the Characters page knows them (its combat power the game's): what enemies are measured against. */
  const me = computed(() => {
    const name = status.value?.character
    if (!name) return null
    return Object.values(characters.value).filter((c) => c.name === name).sort((a, b) => (b.listedAt ?? 0) - (a.listedAt ?? 0))[0] ?? null
  })
  /** An enemy's strength over yours (shared/enemyOdds.ts), null while either is not known: their colour on the lists and maps. */
  const oddsOf = (e: Strength): number | null => (me.value ? oddsRatio(e, me.value) : null)
  /** The play sessions: the character playing's since their login, and the past ones. */
  const sessions = ref<Sessions>({ current: null, history: [] })
  /** Every session kept, the one going on first: one array for every page. */
  const allSessions = computed(() => (sessions.value.current ? [sessions.value.current, ...sessions.value.history] : sessions.value.history))
  /** Your characters' items, as of each one's last login. */
  const inventories = ref<Inventories>(NO_INVENTORIES)
  /** Join requests to your party (the Applicants widget). */
  const applicants = ref<Applicants>(NO_APPLICANTS)
  /** When a fight last moved (the meter's time ran: a hit, a heal, damage taken): the windows' idle hiding. */
  const combatAt = ref(0)
  let battleTime = 0
  /** Your party and its members' HP (the party frames). */
  const party = ref<Party>(NO_PARTY)
  /** In a PvE instance (a dungeon, a raid): only your group is there. */
  const inInstance = computed(() => pveInstance(nearby.world))
  /** Your group's size: your party's, or the instance's (a raid's 10, two parties). */
  const groupSize = computed(() => Math.max(party.value.members.length, groupSizeAt(nearby.world) ?? 0))
  /** Your flight power (the flight timer). */
  const flight = ref<FlightPower | null>(null)
  /** A gathering's outcome, known as it starts (the CC banner). */
  const gather = ref<GatherForecast | null>(null)
  /** Timers to scroll to and highlight in the Event Alerts and Field Bosses pages (the bubble was clicked on their alert). */
  const timerFocus = ref<{ ids: TimerId[]; at: number } | null>(null)
  /** The Black Cloud Merchant's stock: the tabs opened, until their restock. */
  const shop = ref<ShopStock[]>([])
  /** Which way the camera looks (the game's minimap's cone, gameMap's minimap vision), null when not seen. */
  const camera = ref<Cone | null>(null)
  /** Player kills around you, oldest first (the PvP Log and the kill feed). */
  /** The Hidden Cubes in view (within about 100 m). */
  const pvpStats = ref(pvpSummary([]))
  /** The objects in view (Hidden Cubes, gathering spots: main/inView.ts), and how far the game shows them. */
  const inView = ref<InView>({ objects: [], viewRange: VIEW_RANGE, rings: [] })
  const cubes = computed<Cube[]>(() => inView.value.objects.filter((o) => o.kind === 'cube'))
  const enemies = ref<Enemy[]>([])
  /** In the Abyss: everyone there can attack you. */
  const inAbyss = computed(() => abyssWorld(nearby.world))
  /** Whether an enemy can attack you, here: every window asks this. */
  const isThreat = (e: Enemy): boolean => canAttack(e, inAbyss.value)
  /** The enemies around who can attack you. */
  const threats = computed(() => enemies.value.filter(isThreat))
  const aggro = ref<AggroMob[]>([])
  const target = ref<TargetPlayer | null>(null)
  /** What is on your character (while the buffs overlay is on). */
  const buffs = ref<Buff[]>([])
  /** This session's Kina; the rate is redrawn every few seconds as active time runs on. */
  const kina = ref<KinaSession>(NO_KINA)
  const now = ref(Date.now())
  setInterval(() => (now.value = Date.now()), 5000)
  /** Every character's corridors now, by its id: the one place they are worked out (shared/characters.ts). */
  const corridors = computed(() => allCorridors(characters.value, now.value))
  /** Every character's Odyle energy, Nightmare and Ascension entries now, by its id (shared/characters.ts). */
  const counters = computed(() => allCounters(characters.value, now.value))
  /** The seconds, for the timers (their next starts, the bosses up): ticking here, read only by the windows showing them. */
  const second = ref(Date.now())
  setInterval(() => (second.value = Date.now()), 1000)
  /** The timers with their alert on, up or starting within the horizon, soonest first: the timer bar's and the HUD's (shared/timers.ts). */
  const timerItems = computed(() => upcomingTimers(settings.value.timers, alerting.value, fieldBosses.value, second.value))
  const kinaRate = computed(() => kinaPerHour(kina.value, now.value))
  /** Kina per hour over time, for the sparklines. */
  const kinaTimeline = computed(() => kinaSeries(kina.value, now.value))
  /** This session's Abyss Points, counted as the Kina is. */
  const abyss = ref<AbyssSession>(NO_ABYSS)
  const abyssRate = computed(() => perHour(abyss.value, now.value))
  const abyssTimeline = computed(() => series(abyss.value, now.value))
  /** The rift farms, newest first (shared/abyss.ts). */
  const rifts = ref<RiftFarm[]>([])
  /**
   * The collection's search, sort and filter pills. Kept here, not in the tab: the tab is rebuilt
   * after a pet's map closes, and the filters used to reset with it.
   */
  const collectionView = reactive({
    query: '',
    sort: 'souls' as 'souls' | 'name' | 'level' | 'recent' | 'range',
    filter: 'all' as 'all' | 'nearby' | 'pinned' | 'unfinished' | 'session',
    genus: null as Genus | null,
    continent: null as Continent | null,
  })
  /** The pet whose drop locations the panel is showing, if any. */
  const openPetId = ref<number | null>(null)

  const pets = computed(() => [...petMap.value.values()])
  const sessionSouls = computed(() => pets.value.reduce((n, p) => n + p.session, 0))
  /** Pets that gained souls this session, most recent first (by the last toast, then by count). */
  const lastSoulAt = ref(new Map<number, number>())
  /**
   * The current fight: when it began and when anything last happened (a kill, a soul, a crystal).
   * After settings.hud.idleHideSeconds of nothing, `fighting` turns false: the HUD clears and hides
   * until the next one, which then lists only its own pets.
   */
  const fightStart = ref(0)
  const lastActivity = ref(0)
  const fighting = ref(false)
  let idleTimer: ReturnType<typeof setTimeout> | null = null
  function activity(at = Date.now()): void {
    if (!fighting.value) fightStart.value = at
    lastActivity.value = at
    fighting.value = true
    armIdle()
  }
  function armIdle(): void {
    if (idleTimer) clearTimeout(idleTimer)
    idleTimer = null
    const secs = settings.value.hud.idleHideSeconds
    if (!secs || !fighting.value) return
    const left = lastActivity.value + secs * 1000 - Date.now()
    if (left <= 0) fighting.value = false
    else idleTimer = setTimeout(armIdle, left)
  }
  const recentPets = computed(() =>
    pets.value
      .filter((p) => p.session > 0 && !(settings.value.hideMaxed && p.level >= MAX_LEVEL))
      // With the idle timeout on, only this fight's pets: the last one's are cleared.
      .filter((p) => !settings.value.hud.idleHideSeconds || (lastSoulAt.value.get(p.id) ?? 0) >= fightStart.value)
      .sort((a, b) => (lastSoulAt.value.get(b.id) ?? 0) - (lastSoulAt.value.get(a.id) ?? 0) || b.session - a.session),
  )

  function addToast(t: SoulToast): void {
    toasts.value = [...toasts.value, t].slice(-4)
    activity(t.at)
    lastSoulAt.value = new Map(lastSoulAt.value).set(t.pet.id, t.at)
    // The array holds reactive proxies of the toasts, so compare the raw object: comparing the
    // proxy to `t` never matched, and lines stayed up until newer ones pushed them out.
    setTimeout(() => (toasts.value = toasts.value.filter((x) => toRaw(x) !== t)), TOAST_MS)
  }

  function setPet(p: Pet): void {
    petMap.value = new Map(petMap.value).set(p.id, p)
  }

  async function init(): Promise<void> {
    const api = bridge()
    api.on('settings:changed', (s) => {
      settings.value = s
      setPlayerRegion(s.timers.region)
      armIdle()
    })
    api.on('tracker:combat', (at) => activity(at))
    api.on('tracker:status', (s) => (status.value = s))
    api.on('tracker:pets', (list) => (petMap.value = new Map(list.map((p) => [p.id, p]))))
    api.on('tracker:pet', setPet)
    api.on('tracker:soul', (t) => {
      setPet(t.pet)
      addToast(t)
    })
    api.on('tracker:nearby', setNearby)
    api.on('tracker:camera', (c) => (camera.value = c))
    api.on('tracker:shop', (s) => (shop.value = s))
    api.on('tracker:fieldBosses', (b) => (fieldBosses.value = b))
    api.on('characters:changed', (c) => (characters.value = c))
    if (keeps('sessions', page)) api.on('sessions:changed', (s) => (sessions.value = s))
    if (keeps('inventories', page)) api.on('inventory:changed', (i) => (inventories.value = i))
    api.on('applicants:changed', (a) => (applicants.value = a))
    api.on('meter:dps', (m) => {
      if (m.battleTime === battleTime) return
      battleTime = m.battleTime
      combatAt.value = Date.now()
    })
    api.on('party:changed', (p) => (party.value = p))
    api.on('flight:changed', (f) => (flight.value = f))
    api.on('gather:changed', (g) => (gather.value = g))
    api.on('tracker:pvp', (k) => {
      pvpStats.value = pvpSummary(k)
    })
    api.on('tracker:pvpSummary', (s) => (pvpStats.value = s))
    api.on('tracker:inView', (v) => (inView.value = v))
    api.on('tracker:enemies', (e) => (enemies.value = e))
    api.on('tracker:aggro', (a) => (aggro.value = a))
    api.on('tracker:target', (t) => (target.value = t))
    api.on('buffs:list', (b) => (buffs.value = b))
    api.on('tracker:kina', (k) => {
      kina.value = k
      now.value = Date.now()
    })
    api.on('tracker:abyss', (a) => {
      abyss.value = a
      now.value = Date.now()
    })
    api.on('tracker:rifts', (r) => (rifts.value = r))
    api.on('timers:alerting', (a) => (alerting.value = a))
    api.on('hud:editing', (e) => (hudEditing.value = e))
    api.on('panel:visible', (v) => (panelVisible.value = v))
    settings.value = await api.invoke('settings:all')
    // Opened while the overlays are being placed (one turned on from the dashboard): shown to place too.
    panelVisible.value = await api.invoke('panel:arranging')
    // The player's region: the rift windows and the corridors' returns shown on its clock.
    setPlayerRegion(settings.value.timers.region)
    const t = await api.invoke('tracker:get', false)
    status.value = t.status
    pvpStats.value = t.pvpSummary ?? pvpSummary(t.pvp)
    inView.value = t.inView
    enemies.value = t.enemies
    aggro.value = t.aggro
    target.value = t.target
    petMap.value = new Map(t.pets.map((p) => [p.id, p]))
    setNearby(t.nearby)
    shop.value = t.shop
    kina.value = t.kina
    abyss.value = t.abyss
    rifts.value = t.rifts
    fieldBosses.value = t.fieldBosses
    characters.value = await api.invoke('characters:get')
    if (keeps('sessions', page)) sessions.value = await api.invoke('sessions:get')
    if (keeps('inventories', page)) inventories.value = await api.invoke('inventory:get')
    applicants.value = await api.invoke('applicants:get')
    party.value = await api.invoke('party:get')
    flight.value = await api.invoke('flight:get')
    gather.value = await api.invoke('gather:get')
    alerting.value = await api.invoke('timers:get')
    buffs.value = await api.invoke('buffs:get')
    ready.value = true
  }

  /** Optimistic: the local copy changes now, main's broadcast confirms it. */
  async function set<K extends SettingKey>(key: K, value: Settings[K]): Promise<void> {
    settings.value = { ...settings.value, [key]: value }
    await bridge().invoke('settings:set', key, JSON.parse(JSON.stringify(value)))
  }

  async function setHud(patch: Partial<Settings['hud']>): Promise<void> {
    await set('hud', { ...settings.value.hud, ...patch })
  }

  function togglePin(id: number): Promise<void> {
    const pinned = settings.value.hud.pinned
    return setHud({ pinned: pinned.includes(id) ? pinned.filter((p) => p !== id) : [...pinned, id] })
  }

  /** A pet at the cap that the "hide maxed pets" setting leaves out (no more souls to collect). */
  function hiddenPet(id: number): boolean {
    return settings.value.hideMaxed && (petMap.value.get(id)?.level ?? 0) >= MAX_LEVEL
  }

  /** Show a pet's drop locations; the panel grows to fit the map while it is open. */
  function openPet(id: number | null): void {
    openPetId.value = id
  }

  return {
    inInstance, groupSize, aggro, settings, applicants, combatAt, party, flight, gather, status, pets, toasts, fighting, collectionView, shop, kina, kinaRate, kinaTimeline, abyss, abyssRate, abyssTimeline, rifts, alerting, timerFocus, fieldBosses, characters, corridors, counters, timerItems, sessions, allSessions, inventories, pvpStats, inView, cubes, enemies, inAbyss, isThreat, threats, target, buffs, hudEditing, panelVisible, ready, sessionSouls, recentPets, openPetId, nearby, camera, me, oddsOf,
    init, set, setHud, togglePin, openPet, hiddenPet,
  }
})
