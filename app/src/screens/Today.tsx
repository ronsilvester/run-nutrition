import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db'
import { recommendations } from '../engine/recommendations'
import { resolve } from '../engine/engine'
import { addDays, label, today } from '../lib/dates'
import { SLOT_LABEL, SLOTS, WORKOUT_LABEL, slotByTime } from '../lib/labels'
import { fmt, scale, sum } from '../lib/nutrition'
import { ensureTargets } from '../lib/targets'
import { firstSync, getSettings, isConfigured, syncGarmin, useSyncState } from '../lib/garmin'
import type { DailyTargets, FoodEntry, MealSlot, MealTemplate, Workout } from '../types'
import { AddFood, EditEntry, TemplateEditor, TemplateQuickEdit } from '../components/food'
import { Bar, Ring } from '../components/ui'
import { WorkoutEditor } from './Workouts'
import { intervalShort } from '../lib/intervals'
import { SettingsSheet, WeightSheet } from './Profile'

const WHEN_LABEL = { before: 'לפני', during: 'במהלך', after: 'אחרי', tomorrow: 'מחר', day: 'היום' } as const

export function Today() {
  const [date, setDate] = useState(today())
  const [adding, setAdding] = useState<MealSlot | null>(null)
  const [editing, setEditing] = useState<FoodEntry | null>(null)
  const [quick, setQuick] = useState<MealTemplate | null>(null)
  const [newTemplate, setNewTemplate] = useState<MealTemplate | null>(null)
  const [editWorkout, setEditWorkout] = useState<Workout | null>(null)
  const [sheet, setSheet] = useState<'settings' | 'weight' | null>(null)
  const [preview, setPreview] = useState<DailyTargets | null>(null)

  const stored = useLiveQuery(async () => (await db.targets.get(date)) ?? null, [date])
  const workouts = useLiveQuery(() => db.workouts.where('date').anyOf([date, addDays(date, 1)]).toArray(), [date]) ?? []
  const weights = useLiveQuery(() => db.weights.count(), [])
  const entries = useLiveQuery(() => db.food.where('date').equals(date).sortBy('createdAt'), [date]) ?? []
  const water = useLiveQuery(() => db.water.where('date').equals(date).toArray(), [date]) ?? []
  const templates = useLiveQuery(() => db.templates.toArray(), []) ?? []

  const isFuture = date > today()
  // Lock today's target on first open; future days are a live preview of the plan.
  useEffect(() => {
    if (stored !== null && !isFuture) return
    let cancelled = false
    ;(async () => {
      if (date === today()) await firstSync() // lock today's target with this morning's watch data
      const t = await ensureTargets(date)
      if (!cancelled) setPreview(isFuture ? t : null)
    })()
    return () => { cancelled = true }
  }, [stored, date, isFuture, workouts, weights])

  const targets = isFuture ? preview : stored
  const todayWs = workouts.filter((w) => w.date === date)
  const tomorrowWs = workouts.filter((w) => w.date === addDays(date, 1))
  const eaten = sum(entries)
  const waterMl = water.reduce((s, w) => s + w.ml, 0)
  const recs = targets ? recommendations(todayWs, tomorrowWs, targets.trendKg) : []

  return (
    <div className="screen">
      <header className="date-nav">
        <button className="icon-btn" onClick={() => setDate(addDays(date, -1))} aria-label="יום קודם">›</button>
        <button className="date-title" onClick={() => setDate(today())}>{label(date)}</button>
        <button className="icon-btn" onClick={() => setDate(addDays(date, 1))} aria-label="יום הבא">‹</button>
      </header>

      <div className="top-actions">
        <button className="icon-btn nav-round" onClick={() => setSheet('settings')} aria-label="הגדרות">⚙</button>
        <SyncLine onError={() => setSheet('settings')} />
        <button className="btn sm" onClick={() => setSheet('weight')}>⚖ שקילה</button>
      </div>
      <WatchCard date={date} />

      {/* Workout + guidance */}
      <section className="card workout-card">
        {todayWs.length === 0 ? (
          <div className="row between"><strong>אין אימון מתוכנן</strong>
            <button className="btn sm" onClick={() => setEditWorkout({ date, type: 'easy', status: 'planned' })}>+ אימון</button></div>
        ) : todayWs.map((w) => (
          <button key={w.id} className="workout-line" onClick={() => setEditWorkout(w)}>
            <span><strong>{WORKOUT_LABEL[w.type]}</strong> {summary(w)} {w.time && <span className="muted">· {w.time}</span>}</span>
            <span className={`status ${w.status}`}>{statusLabel(w)}</span>
          </button>
        ))}
        {recs.length > 0 && (
          <ul className="recs">
            {recs.map((r, i) => (
              <li key={i} className={`rec ${r.when}`}>
                <span className="rec-when">{WHEN_LABEL[r.when]}</span>
                <div><strong>{r.title}</strong><p>{r.text}</p><span className="source">מקור: {r.source}</span></div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Remaining */}
      {targets ? (
        <section className="card">
          <div className="rings">
            <Ring value={eaten.kcal} max={targets.kcal} label="קלוריות" unit='קק"ל' color="var(--accent)" />
            <Ring value={eaten.protein} max={targets.protein} label="חלבון" unit="ג'" color="var(--protein)" />
          </div>
          <Bar label="פחמימות" value={eaten.carbs} max={targets.carbs} unit="ג'" />
          <Bar label="שומן" value={eaten.fat} max={targets.fat} unit="ג'" />
          <Bar label="סיבים" value={eaten.fiber} max={targets.fiber} unit="ג'" partial={eaten.partial.fiber} />
          <Bar label="ברזל" value={eaten.iron} max={targets.iron} unit='מ"ג' partial={eaten.partial.iron} />
          <Bar label="סידן" value={eaten.calcium} max={targets.calcium} unit='מ"ג' partial={eaten.partial.calcium} />
          <Bar label="מים" value={waterMl} max={targets.waterMl} unit='מ"ל' />
          <div className="row water-row">
            {[250, 500].map((ml) => (
              <button key={ml} className="btn sm" onClick={() => db.water.add({ date, ml, createdAt: Date.now() })}>+{ml} מ"ל</button>
            ))}
            {water.length > 0 && <button className="btn sm ghost" onClick={() => db.water.delete(water[water.length - 1].id!)}>ביטול אחרון</button>}
          </div>
          <details className="explain">
            <summary>איך חושב היעד?</summary>
            <p>
              מגמת משקל {targets.trendKg} ק"ג · עומס {targets.load} · הוצאה צפויה {targets.plannedExpenditure} קק"ל
              (מנוחה {targets.bmr} + יומיומית {targets.neat} + אימון {targets.exerciseNet})
              − גירעון {targets.deficit}
              {targets.weeklyAdjustment !== 0 && ` ${targets.weeklyAdjustment > 0 ? '+' : '−'} איזון שבועי ${Math.abs(targets.weeklyAdjustment)}`}.
            </p>
            {targets.notes.map((n, i) => <p key={i} className="muted small">• {n}</p>)}
            {isFuture && <p className="muted small">• תצוגה מקדימה: היעד ייקבע סופית בבוקר של אותו יום.</p>}
          </details>
        </section>
      ) : (
        <section className="card"><p className="muted">כדי לחשב יעדים צריך להזין משקל (⚖ שקילה למעלה).</p></section>
      )}

      {/* Recurring meals */}
      {templates.length > 0 && (
        <section className="quick">
          {templates.map((t) => <button key={t.id} className="quick-btn" onClick={() => setQuick(t)}>{t.name}</button>)}
        </section>
      )}

      {/* Meals */}
      {SLOTS.map((slot) => {
        const items = entries.filter((e) => e.slot === slot)
        const t = sum(items)
        return (
          <section key={slot} className="card meal">
            <div className="row between">
              <h3>{SLOT_LABEL[slot]}{items.length > 0 && <span className="muted small"> · {fmt(t.kcal)} קק"ל · {fmt(t.protein)} ג' חלבון</span>}</h3>
              <button className="btn sm" onClick={() => setAdding(slot)}>+ הוספה</button>
            </div>
            {items.length > 0 && (
              <ul className="list">
                {items.map((e) => (
                  <li key={e.id}>
                    <button className="list-item" onClick={() => setEditing(e)}>
                      <span>{e.name} <span className="muted small">· {e.qty} {e.unitLabel}</span></span>
                      <span className="muted small">{fmt(scale(e.per100, e.grams).kcal)} קק"ל</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {items.length > 0 && (
              <div className="row meal-actions">
                <button className="link" onClick={() => setNewTemplate({
                  name: '', slot, items: items.filter((e) => e.productId != null).map((e) => ({ productId: e.productId!, qty: e.qty, unitLabel: e.unitLabel, grams: e.grams })),
                })}>שמירה כארוחה קבועה</button>
              </div>
            )}
          </section>
        )
      })}
      {entries.length === 0 && date === today() && <p className="muted center small">טיפ: לחצי על "+ הוספה" ליד הארוחה, או על ארוחה קבועה למעלה. ({SLOT_LABEL[slotByTime()]} עכשיו)</p>}

      {adding && <AddFood date={date} slot={adding} onClose={() => setAdding(null)} />}
      {editing && <EditEntry entry={editing} onClose={() => setEditing(null)} />}
      {quick && <TemplateQuickEdit template={quick} date={date} onClose={() => setQuick(null)} />}
      {newTemplate && <TemplateEditor initial={newTemplate} onClose={() => setNewTemplate(null)} />}
      {sheet === 'settings' && <SettingsSheet onClose={() => setSheet(null)} />}
      {sheet === 'weight' && <WeightSheet onClose={() => setSheet(null)} />}
      {editWorkout && <WorkoutEditor workout={editWorkout} onClose={() => setEditWorkout(null)} />}
    </div>
  )
}

function WatchCard({ date }: { date: string }) {
  const d = useLiveQuery(async () => (await db.garminDaily.get(date)) ?? null, [date])
  if (!d) return null
  const n = (v: number | null) => (v == null ? null : Math.round(v).toLocaleString('he-IL'))
  const burn = d.totalKcal ?? (d.bmrKcal != null && d.activeKcal != null ? d.bmrKcal + d.activeKcal : null)
  const sleep = d.sleepMin != null ? `${Math.floor(d.sleepMin / 60)}:${String(Math.round(d.sleepMin % 60)).padStart(2, '0')}` : null
  const items: [string, string | null][] = [
    ['צעדים', n(d.steps)],
    ['קלוריות פעילות', n(d.activeKcal)],
    ['שריפה כוללת', n(burn)],
    ['דופק מנוחה', n(d.restingHr)],
    ['שינה', sleep],
    ['Body Battery', n(d.bodyBattery)],
    ['HRV', n(d.hrv)],
  ]
  const shown = items.filter(([, v]) => v != null)
  if (shown.length === 0) return null
  return (
    <section className="card watch-card">
      <div className="watch-title muted">מהשעון ⌚</div>
      <div className="watch-grid">
        {shown.map(([k, v]) => (
          <div key={k} className="watch-item"><strong>{v}</strong><span className="muted">{k}</span></div>
        ))}
      </div>
    </section>
  )
}

function SyncLine({ onError }: { onError: () => void }) {
  const settings = useLiveQuery(async () => (await getSettings()) ?? null, [])
  const sync = useSyncState()
  if (!settings || !isConfigured(settings)) return <div className="sync-line" />
  const ago = settings.lastSyncAt ? Math.round((Date.now() - settings.lastSyncAt) / 60000) : null
  const text = sync.running ? 'מסנכרנת עם גרמין…'
    : sync.authError ? 'צריך להתחבר מחדש לגרמין – לחצי כאן'
    : sync.error ? `הסנכרון נכשל: ${sync.error}`
    : ago == null ? 'עוד לא סונכרן' : ago < 1 ? 'סונכרן עכשיו' : ago < 60 ? `סונכרן לפני ${ago} דק'` : `סונכרן לפני ${Math.round(ago / 60)} שע'`
  return (
    <div className={`sync-line ${sync.error ? 'err' : ''}`}>
      {sync.error ? <button className="link" onClick={onError}>{text}</button> : <span>{text}</span>}
      {!sync.running && <button className="icon-btn" onClick={() => syncGarmin()} aria-label="סנכרון">↻</button>}
    </div>
  )
}

export function statusLabel(w: Workout): string {
  if (w.status === 'done') return w.garminActivityId != null ? 'בוצע ⌚' : 'בוצע'
  return w.status === 'skipped' ? 'לא בוצע' : 'מתוכנן'
}

export function summary(w: Workout): string {
  if (w.type === 'rest') return ''
  const iv = w.type === 'intervals' && w.intervals ? `\u2066${intervalShort(w.intervals)}\u2069` : ''
  const { durationMin, distanceKm } = resolve(w)
  const a = w.status === 'done' ? w.actual ?? {} : {}
  const dist = a.distanceKm ?? w.distanceKm
  const dur = a.durationMin ?? w.durationMin
  return [iv, dist != null ? `${fmt(dist, 2)} ק"מ` : distanceKm ? `~${fmt(distanceKm, 1)} ק"מ` : '', dur != null ? `${dur} דק'` : durationMin ? `~${fmt(durationMin)} דק'` : '']
    .filter(Boolean).join(' · ')
}
