import { useSyncExternalStore } from 'react'
import { db } from '../db'
import { matchActivities } from '../engine/garmin'
import type { GarminActivity, GarminDay, Settings } from '../types'
import { addDays, today } from './dates'

const FIRST_SYNC_DAYS = 30
const OVERLAP_DAYS = 2 // re-fetch the last days: the watch may upload late
const FIRST_SYNC_WAIT_MS = 12000
/** Days per request: each day is several Garmin calls, and iOS gives up on a request after about a minute. */
const CHUNK_DAYS = 7
const REQUEST_TIMEOUT_MS = 55000

export class GarminAuthError extends Error {}

export const getSettings = () => db.settings.get('garmin')

/**
 * Pasted values often carry invisible characters (direction marks from a Hebrew UI, zero-width spaces, line breaks).
 * The secret, the token and the URL are plain ASCII, so keep only visible ASCII. Without this, Safari refuses to send
 * the Authorization header and the request never leaves the phone.
 */
export const clean = (v: string) => v.replace(/[^\x21-\x7E]/g, '')

export function timeoutSignal(ms: number): AbortSignal {
  // AbortSignal.timeout is missing on older iOS.
  if ('timeout' in AbortSignal) return AbortSignal.timeout(ms)
  const c = new AbortController()
  setTimeout(() => c.abort(new DOMException('timeout', 'TimeoutError')), ms)
  return c.signal
}
export const isConfigured = (s?: Settings) => !!(s?.serverUrl && s.appSecret && s.tokens)

async function call<T>(path: string, body: object): Promise<T & { tokens?: string | null }> {
  // Read settings fresh every call: the previous call may have rotated the Garmin tokens.
  const s = (await getSettings())!
  let res: Response
  try {
    res = await fetch(clean(s.serverUrl).replace(/\/$/, '') + path, {
      method: 'POST',
      headers: { Authorization: `Bearer ${clean(s.appSecret)}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...body, tokens: clean(s.tokens) }),
      signal: timeoutSignal(REQUEST_TIMEOUT_MS),
    })
  } catch (e) {
    const name = e instanceof Error || e instanceof DOMException ? e.name : ''
    if (name === 'TimeoutError' || name === 'AbortError') throw new Error('השרת לא ענה בזמן – נסי שוב')
    throw new Error(`אין חיבור לשרת (בדקי אינטרנט וכתובת) [${name}: ${e instanceof Error ? e.message : String(e)}]`)
  }
  const json = await res.json().catch(() => ({}))
  if (res.status === 401 && json.detail === 'garmin_auth') throw new GarminAuthError('צריך להתחבר מחדש לגרמין')
  if (res.status === 401) throw new Error('הקוד הסודי של השרת לא תואם')
  if (!res.ok) throw new Error(`שגיאת שרת (${res.status})`)
  // Garmin rotated the tokens during the call: keep the new ones, or the next call fails.
  if (json.tokens) await db.settings.update('garmin', { tokens: json.tokens })
  return json
}

// --- sync state, shared with the UI ---
type State = { running: boolean; error?: string; authError?: boolean }
let state: State = { running: false }
const listeners = new Set<() => void>()
const set = (s: State) => { state = s; listeners.forEach((l) => l()) }
export const useSyncState = () => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l) }, () => state)

let current: Promise<void> | null = null

/** Pull new Garmin data, link it to the plan, push pending weigh-ins. Safe to call often. */
export function syncGarmin(): Promise<void> {
  if (current) return current
  current = (async () => {
    try {
      const s = await getSettings()
      if (!isConfigured(s)) return
      set({ running: true })
      const to = today()
      let from = s!.lastSyncDate ? addDays(s!.lastSyncDate, -OVERLAP_DAYS) : addDays(to, -FIRST_SYNC_DAYS)
      // Oldest first, a week per request; progress is saved after each, so a failure resumes where it stopped.
      while (from <= to) {
        const end = addDays(from, CHUNK_DAYS - 1) < to ? addDays(from, CHUNK_DAYS - 1) : to
        const res = await call<{ days: GarminDay[]; activities: GarminActivity[] }>('/sync', { from, to: end })
        await db.transaction('rw', [db.garminDaily, db.garminActivities, db.workouts], async () => {
          await db.garminDaily.bulkPut(res.days)
          await db.garminActivities.bulkPut(res.activities)
          const workouts = await db.workouts.where('date').between(from, addDays(end, 1)).toArray()
          const syncedDays = res.days.filter((d) => d.activeKcal != null).map((d) => d.date)
          await db.workouts.bulkPut(matchActivities(workouts, res.activities, syncedDays, to))
        })
        if (end < to) await db.settings.update('garmin', { lastSyncDate: end })
        from = addDays(end, 1)
      }
      // A weigh-in Garmin refuses stays pending for the next sync; it must not fail the data sync.
      await pushPendingWeights().catch(() => {})
      await db.settings.update('garmin', { lastSyncDate: to, lastSyncAt: Date.now(), lastError: undefined })
      set({ running: false })
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      await db.settings.update('garmin', { lastError: msg })
      set({ running: false, error: msg, authError: e instanceof GarminAuthError })
    } finally {
      current = null // also on the early return above, or later syncs would never run
    }
  })()
  return current
}

/** Resolves after the first sync of this app session (or after a timeout), so today's target is locked with fresh data. */
let first: Promise<void> | null = null
export function firstSync(): Promise<void> {
  first ??= Promise.race([syncGarmin(), new Promise<void>((r) => setTimeout(r, FIRST_SYNC_WAIT_MS))])
  return first
}

/** Weigh-ins go to Garmin too, so the watch computes calories with the current weight. Queued if offline. */
export async function queueWeight(date: string, kg: number) {
  const s = await getSettings()
  if (!s) return
  const pending = (s.pendingWeights ?? []).filter((w) => w.date !== date)
  await db.settings.update('garmin', { pendingWeights: [...pending, { date, kg }] })
  if (isConfigured(s)) pushPendingWeights().catch(() => {})
}

async function pushPendingWeights() {
  const s = await getSettings()
  if (!isConfigured(s) || !s!.pendingWeights?.length) return
  for (const w of s!.pendingWeights) {
    await call('/weight', w)
    const now = await getSettings()
    await db.settings.update('garmin', { pendingWeights: (now?.pendingWeights ?? []).filter((x) => x.date !== w.date) })
  }
}

export async function saveSettings(patch: Pick<Settings, 'serverUrl' | 'appSecret' | 'tokens'>) {
  const existing = await getSettings()
  const cleaned = { serverUrl: clean(patch.serverUrl).replace(/\/$/, ''), appSecret: clean(patch.appSecret), tokens: clean(patch.tokens) }
  await db.settings.put({ ...(existing ?? { key: 'garmin' }), ...cleaned, key: 'garmin', lastError: undefined })
}
