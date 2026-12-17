import { SLOT_LABEL } from './labels'
import type { MealTemplate } from '../types'
import { db } from '../db'
import { today } from './dates'

const TABLES = ['profile', 'weights', 'categories', 'products', 'templates', 'food', 'water', 'workouts', 'targets', 'garminDaily', 'garminActivities', 'settings', 'pots'] as const

export async function exportBackup(): Promise<void> {
  const data: Record<string, unknown[]> = {}
  for (const t of TABLES) data[t] = await db.table(t).toArray()
  // Secrets stay on the phone: after a restore, paste the token and secret again.
  data.settings = (data.settings as Record<string, unknown>[]).map(({ tokens: _t, appSecret: _s, ...rest }) => ({ ...rest, tokens: '', appSecret: '' }))
  const blob = new Blob([JSON.stringify({ app: 'fuel', version: 1, exportedAt: new Date().toISOString(), data })], { type: 'application/json' })
  const file = new File([blob], `fuel-backup-${today()}.json`, { type: 'application/json' })
  // iPhone: the share sheet lets you save to Files / iCloud Drive.
  if (navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file] })
    return
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = file.name
  a.click()
  URL.revokeObjectURL(a.href)
}

export async function importBackup(file: File): Promise<void> {
  const json = JSON.parse(await file.text())
  if (json.app !== 'fuel' || !json.data) throw new Error('קובץ גיבוי לא תקין')
  const keep = await db.settings.get('garmin') // backups carry no secrets: keep the ones already on this phone
  await db.transaction('rw', TABLES.map((t) => db.table(t)), async () => {
    for (const t of TABLES) {
      if (!(t in json.data)) continue // older backups have no pots: keep the current ones
      await db.table(t).clear()
      let rows = json.data[t]
      // Older backups: recurring meals had a slot instead of a category.
      if (t === 'templates' && rows) rows = rows.map((r: MealTemplate) => ({ ...r, category: r.category || (r.slot && SLOT_LABEL[r.slot]) || 'אחר' }))
      if (rows?.length) await db.table(t).bulkPut(rows)
    }
    const s = await db.settings.get('garmin')
    if (keep && s) await db.settings.put({ ...s, tokens: s.tokens || keep.tokens, appSecret: s.appSecret || keep.appSecret })
    else if (keep) await db.settings.put(keep)
  })
}
