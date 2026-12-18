import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, VEG_PORTION } from '../db'
import { VIRTUAL_UNIT_G } from '../lib/recipe'
import { recommendations } from '../engine/recommendations'
import { resolve } from '../engine/engine'
import { addDays, label, today, weekStart } from '../lib/dates'
import { WORKOUT_LABEL } from '../lib/labels'
import { fmt, scale, sum } from '../lib/nutrition'
import { ensureTargets } from '../lib/targets'
import { firstSync, getSettings, isConfigured, syncGarmin, useSyncState } from '../lib/garmin'
import type { DailyTargets, FoodEntry, MealTemplate, Product, Recommendation, Workout } from '../types'
import { groupMeals } from '../lib/meals'
import { AddFood, EditEntry, QuantityPicker, TemplateQuickEdit, logProduct } from '../components/food'
import { lowEaRecommendation, recovery } from '../engine/advice'
import { energyAvailability } from '../lib/ea'
import { Ring } from '../components/ui'
import { WorkoutEditor } from './Workouts'
import { intervalShort } from '../lib/intervals'
import { SettingsSheet, WeightSheet } from './Profile'
import { WeekSheet } from '../components/WeekSheet'

const WHEN_LABEL = { before: 'לפני', during: 'במהלך', after: 'אחרי', tomorrow: 'מחר', day: 'היום' } as const

export function Today() {
  const [date, setDate] = useState(today())
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<FoodEntry | null>(null)
  const [quick, setQuick] = useState<MealTemplate | null>(null)
  const [pot, setPot] = useState<Product | null>(null)
  const [editWorkout, setEditWorkout] = useState<Workout | null>(null)
  const [sheet, setSheet] = useState<'settings' | 'weight' | 'week' | null>(null)
  const [preview, setPreview] = useState<DailyTargets | null>(null)

  const stored = useLiveQuery(async () => (await db.targets.get(date)) ?? null, [date])
  const workouts = useLiveQuery(() => db.workouts.where('date').anyOf([date, addDays(date, 1)]).toArray(), [date]) ?? []
  const weights = useLiveQuery(() => db.weights.count(), [])
  const entries = useLiveQuery(() => db.food.where('date').equals(date).sortBy('createdAt'), [date]) ?? []
  const water = useLiveQuery(() => db.water.where('date').equals(date).toArray(), [date]) ?? []
  // Recurring meals and pots, most used first.
  const quickItems = useLiveQuery(async () => [
    ...(await db.templates.toArray()).map((t) => ({ key: `t${t.id}`, name: t.name, uses: t.uses ?? 0, template: t as MealTemplate, pot: undefined as Product | undefined })),
    ...(await db.products.filter((p) => !!p.recipe).toArray()).map((p) => ({ key: `p${p.id}`, name: p.name, uses: p.uses ?? 0, template: undefined, pot: p })),
  ].sort((a, b) => b.uses - a.uses), []) ?? []
  const ea = useLiveQuery(() => energyAvailability(date), [date])
  const veg = useLiveQuery(() => db.products.filter((p) => p.name === VEG_PORTION).first(), [])
  const vegEntry = veg ? entries.find((e) => e.productId === veg.id && !e.mealId) : undefined
  /** One tap = one more vegetable serving; today's servings stay a single row. */
  async function addVeg() {
    if (!veg) return
    if (vegEntry) await db.food.update(vegEntry.id!, { qty: vegEntry.qty + 1, grams: vegEntry.grams + VIRTUAL_UNIT_G })
    else await logProduct(date, veg, 1, 'מנה', VIRTUAL_UNIT_G)
  }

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
  const isToday = date === today()
  const lowEa = isToday && ea?.warn ? lowEaRecommendation(ea.avg!) : null
  // Why today's carbs are high: the day's main session.
  const mainWorkout = todayWs.find((w) => w.type !== 'rest' && w.status !== 'skipped')
  const carbTag = mainWorkout ? WORKOUT_LABEL[mainWorkout.type] : undefined
  const allRecs = [...(lowEa ? [lowEa] : []), ...recs]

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

      {/* What's left today + the week */}
      {targets ? (
        <section className="card hero">
          <div className="rings">
            <Ring value={eaten.kcal} max={targets.kcal} label="קלוריות" unit='קק"ל' color="var(--accent)" />
            <Ring value={eaten.carbs} max={targets.carbs} label="פחמימות" unit="ג'" color="var(--carbs)" tag={carbTag} />
            <Ring value={eaten.protein} max={targets.protein} label="חלבון" unit="ג'" color="var(--protein)" />
            <Ring value={waterMl} max={targets.waterMl} label="מים" unit='מ"ל' color="var(--water)" />
          </div>
          <div className="water-row" aria-label="הוספת מים">
            {[250, 500].map((ml) => (
              <button key={ml} className="btn sm water-btn" onClick={() => db.water.add({ date, ml, createdAt: Date.now() })}>+{ml} מ"ל מים</button>
            ))}
            {water.length > 0 && <button className="btn sm ghost" onClick={() => db.water.delete(water[water.length - 1].id!)} aria-label="ביטול המים האחרונים">ביטול</button>}
          </div>
          <WeekLine date={date} onOpen={() => setSheet('week')} />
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

      {/* Workout + guidance */}
      <section className="flat workout-card">
        {todayWs.length === 0 ? (
          <div className="row between"><strong>אין אימון מתוכנן</strong>
            <button className="btn sm" onClick={() => setEditWorkout({ date, type: 'easy', status: 'planned' })}>+ אימון</button></div>
        ) : todayWs.map((w) => (
          <button key={w.id} className={`workout-line wchip t-${w.type}`} onClick={() => setEditWorkout(w)}>
            <span><strong>{WORKOUT_LABEL[w.type]}</strong> {summary(w)} {w.time && <span>· {w.time}</span>}</span>
            <span className={`status ${w.status}`}>{statusLabel(w)}</span>
          </button>
        ))}
        {allRecs.length > 0 && (
          <ul className="recs">
            {allRecs.map((r, i) => <Rec key={i} r={r} />)}
          </ul>
        )}
      </section>

      <WatchRow date={date} />

      {/* Food: one list for the day */}
      <section className="flat">
        <div className="row between">
          <h3>מה אכלתי{entries.length > 0 && <span className="muted small"> · {fmt(eaten.kcal)} קק"ל · {fmt(eaten.protein)} ג' חלבון</span>}</h3>
          <button className="btn primary sm" onClick={() => setAdding(true)}>+ הוספה</button>
        </div>
        {(quickItems.length > 0 || veg) && (
          <div className="quick" aria-label="ארוחות קבועות וסירים">
            {veg && <button className="quick-btn veg-btn" onClick={addVeg}>+ מנת ירקות{vegEntry ? ` (${fmt(vegEntry.qty)})` : ''}</button>}
            {quickItems.map((q) => <button key={q.key} className="quick-btn" onClick={() => q.template ? setQuick(q.template) : setPot(q.pot!)}>{q.pot ? '🍲 ' : ''}{q.name}</button>)}
          </div>
        )}
        {entries.length > 0 ? (
          <ul className="list">
            {groupMeals(entries).map((g) => g.length === 1 && !g[0].mealId ? (
              <li key={g[0].id}><EntryRow e={g[0]} onEdit={setEditing} /></li>
            ) : (
              <li key={g[0].mealId}>
                <details className="meal-row">
                  <summary>
                    <span><strong>{g[0].mealName ?? 'ארוחה'}</strong> <span className="muted small">· {g.length} פריטים</span></span>
                    <span className="muted small">{fmt(sum(g).kcal)} קק"ל · {fmt(sum(g).protein)} ג' חלבון</span>
                  </summary>
                  <ul className="list">
                    {g.map((e) => <li key={e.id}><EntryRow e={e} onEdit={setEditing} /></li>)}
                  </ul>
                  <button className="btn danger sm" onClick={async () => {
                    if (confirm(`למחוק את כל "${g[0].mealName ?? 'ארוחה'}" מהיומן?`)) await db.food.bulkDelete(g.map((e) => e.id!))
                  }}>מחיקת הארוחה</button>
                </details>
              </li>
            ))}
          </ul>
        ) : <p className="muted small">עוד לא נרשם אוכל{date === today() ? ' היום' : ''}.</p>}
      </section>

      {adding && <AddFood date={date} onClose={() => setAdding(false)} />}
      {editing && <EditEntry entry={editing} onClose={() => setEditing(null)} />}
      {quick && <TemplateQuickEdit template={quick} date={date} onClose={() => setQuick(null)} />}
      {pot && <QuantityPicker product={pot} onClose={() => setPot(null)}
        onConfirm={async ({ qty, unitLabel, grams }) => { await logProduct(date, pot, qty, unitLabel, grams); setPot(null) }} />}
      {sheet === 'settings' && <SettingsSheet onClose={() => setSheet(null)} />}
      {sheet === 'weight' && <WeightSheet onClose={() => setSheet(null)} />}
      {sheet === 'week' && <WeekSheet date={date} onClose={() => setSheet(null)} />}
      {editWorkout && <WorkoutEditor workout={editWorkout} onClose={() => setEditWorkout(null)} />}
    </div>
  )
}

/** One-line recommendation; the rest opens on tap. */
function Rec({ r }: { r: Recommendation }) {
  const cut = r.text.search(/\. /)
  const first = cut > 0 ? r.text.slice(0, cut + 1) : r.text
  const rest = cut > 0 ? r.text.slice(cut + 1).trim() : ''
  return (
    <li className={`rec ${r.when} ${r.title === 'אנרגיה זמינה נמוכה' ? 'alert' : ''}`}>
      <span className="rec-when">{WHEN_LABEL[r.when]}</span>
      <details>
        <summary><strong>{r.title}</strong> {first}</summary>
        {rest && <p>{rest}</p>}
        <span className="source">מקור: {r.source}</span>
      </details>
    </li>
  )
}

/** Weekly balance so far: logged intake vs the daily targets of the past days of this week. */
function WeekLine({ date, onOpen }: { date: string; onOpen: () => void }) {
  const data = useLiveQuery(async () => {
    const start = weekStart(date)
    if (start === date) return { first: true as const }
    const past = await db.targets.where('date').between(start, date, true, false).toArray()
    const food = await db.food.where('date').between(start, date, true, false).toArray()
    let gap = 0, logged = 0
    for (const t of past) {
      const es = food.filter((f) => f.date === t.date)
      if (!es.length) continue
      logged++
      gap += sum(es).kcal - t.kcal
    }
    return { first: false as const, gap: Math.round(gap), logged, days: past.length }
  }, [date])
  if (!data) return null
  const g = data.first ? 0 : data.gap
  return (
    <button className="week-line" onClick={onOpen}>
      {data.first ? 'יום ראשון – שבוע חדש מתחיל'
        : !data.logged ? 'השבוע: אין עדיין ימים עם רישום'
        : <>השבוע עד אתמול: <b dir="ltr">{g > 0 ? '+' : g < 0 ? '−' : ''}{Math.abs(g).toLocaleString('he-IL')}</b> קק"ל {g > 0 ? 'מעל היעד' : g < 0 ? 'מתחת ליעד' : '– בדיוק ביעד'}
          {data.logged < data.days && <span className="muted"> · {data.days - data.logged} ימים בלי רישום</span>}</>}
      <span className="week-open"> · למאזן השבועי ›</span>
    </button>
  )
}

/** Collapsed watch data: steps + recovery; everything else on tap. */
function WatchRow({ date }: { date: string }) {
  const days = useLiveQuery(() => db.garminDaily.where('date').between(addDays(date, -8), date, true, true).toArray(), [date])
  const d = days?.find((x) => x.date === date)
  if (!d) return null
  const rec = recovery(d, days!)
  const n = (v: number | null) => (v == null ? null : Math.round(v).toLocaleString('he-IL'))
  const burn = d.totalKcal ?? (d.bmrKcal != null && d.activeKcal != null ? d.bmrKcal + d.activeKcal : null)
  const sleep = d.sleepMin != null ? `${Math.floor(d.sleepMin / 60)}:${String(Math.round(d.sleepMin % 60)).padStart(2, '0')}` : null
  const items: [string, string | null][] = [
    ['צעדים', n(d.steps)], ['קלוריות פעילות', n(d.activeKcal)], ['שריפה כוללת', n(burn)],
    ['דופק מנוחה', n(d.restingHr)], ['שינה', sleep], ['Body Battery', n(d.bodyBattery)], ['HRV', n(d.hrv)],
  ]
  const recText = rec.status === 'learning' ? 'התאוששות: לומדת (צריך כשבוע נתונים)'
    : rec.status === 'low' ? 'התאוששות: ירודה' : 'התאוששות: תקינה'
  return (
    <details className="flat watch-row">
      <summary>
        <span>⌚ {n(d.steps) ?? '–'} צעדים</span>
        <span className={`rec-status ${rec.status}`}>{recText}</span>
      </summary>
      <div className="watch-grid">
        {items.filter(([, v]) => v != null).map(([k, v]) => (
          <div key={k} className="watch-item"><strong>{v}</strong><span className="muted">{k}</span></div>
        ))}
      </div>
      {rec.status !== 'learning' && (
        <p className="muted small">
          לעומת ממוצע 7 הימים הקודמים:
          {rec.hrvPct != null && <> HRV {rec.hrvPct === 0 ? 'זהה' : `${rec.hrvPct > 0 ? 'גבוה' : 'נמוך'} ב-${Math.abs(rec.hrvPct)}%`}</>}
          {rec.rhrDiff != null && <> · דופק מנוחה {rec.rhrDiff === 0 ? 'זהה' : `${rec.rhrDiff > 0 ? 'גבוה' : 'נמוך'} ב-${Math.abs(rec.rhrDiff)}`}</>}.
          {rec.status === 'low' && ' כדאי להקפיד על שינה, פחמימות וחלבון, ולשקול עם המאמנת להקל באימון.'}
          <span className="source"> מקור: Plews et al. 2013</span>
        </p>
      )}
    </details>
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

function EntryRow({ e, onEdit }: { e: FoodEntry; onEdit: (e: FoodEntry) => void }) {
  return (
    <button className="list-item" onClick={() => onEdit(e)}>
      <span>{e.name} <span className="muted small">· {e.estimate ? 'משוער' : `${e.qty} ${e.unitLabel}`}</span></span>
      <span className="muted small">{fmt(scale(e.per100, e.grams).kcal)} קק"ל</span>
    </button>
  )
}
