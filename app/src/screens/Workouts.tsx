import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db'
import { addDays, dayName, parse, today, weekDays, weekStart } from '../lib/dates'
import { WORKOUT_LABEL, WORKOUT_TYPES } from '../lib/labels'
import { ensureTargets } from '../lib/targets'
import type { IntervalPlan, Workout } from '../types'
import { DEFAULT_INTERVALS, intervalKm, intervalShort } from '../lib/intervals'
import { fmt } from '../lib/nutrition'
import { NumField, Segmented, Sheet, Stepper } from '../components/ui'
import { statusLabel, summary } from './Today'

export function Workouts() {
  // From Friday on, open next week: that's when the coach's plan arrives.
  const t = today()
  const [start, setStart] = useState(parse(t).getDay() >= 5 ? addDays(weekStart(t), 7) : weekStart(t))
  const days = weekDays(start)
  const workouts = useLiveQuery(() => db.workouts.where('date').anyOf(days).toArray(), [start]) ?? []
  const [edit, setEdit] = useState<Workout | null>(null)
  const isThis = start === weekStart(t)
  const isNext = start === addDays(weekStart(t), 7)

  const active = workouts.filter((w) => w.type !== 'rest')
  const done = active.filter((w) => w.status === 'done')
  const km = (w: Workout) => (w.status === 'done' ? w.actual?.distanceKm ?? w.distanceKm : w.distanceKm) ?? 0
  const kmDone = done.reduce((s, w) => s + km(w), 0)
  const kmAll = active.filter((w) => w.status !== 'skipped').reduce((s, w) => s + km(w), 0)
  const minutes = done.reduce((s, w) => s + (w.actual?.durationMin ?? w.durationMin ?? 0), 0)
  const dm = (d: string) => `${parse(d).getDate()}/${parse(d).getMonth() + 1}`

  return (
    <div className="screen">
      <header className="date-nav">
        <button className="icon-btn nav-round" onClick={() => setStart(addDays(start, -7))} aria-label="שבוע קודם">›</button>
        <div className="date-title">{isThis ? 'השבוע' : isNext ? 'השבוע הבא' : 'שבוע'} · <span dir="ltr">{dm(days[0])}–{dm(days[6])}</span></div>
        <button className="icon-btn nav-round" onClick={() => setStart(addDays(start, 7))} aria-label="שבוע הבא">‹</button>
      </header>

      <div className="week-sum">
        <div><b>{done.length}/{active.length}</b><span>אימונים בוצעו</span></div>
        <div><b>{fmt(kmDone, 1)}{kmAll > kmDone ? `/${fmt(kmAll, 1)}` : ''}</b><span>ק"מ</span></div>
        <div><b>{fmt(minutes)}</b><span>דקות אימון</span></div>
      </div>

      <div className="week">
        {days.map((d) => {
          const ws = workouts.filter((w) => w.date === d)
          return (
            <div key={d} className={`day-row ${d === t ? 'is-today' : ''} ${d < t ? 'is-past' : ''} ${ws.length ? '' : 'empty'}`}>
              <div className="day-name">{dayName(d)}<small>{d === t ? 'היום' : dm(d)}</small></div>
              <div className="day-items">
                {ws.length === 0 ? <span className="muted">מנוחה</span> : ws.map((w) => (
                  <button key={w.id} className={`wchip t-${w.type} ${w.status}`} onClick={() => setEdit(w)}
                    aria-label={`${WORKOUT_LABEL[w.type]} ${summary(w)}, ${statusLabel(w)}`}>
                    <span><strong>{WORKOUT_LABEL[w.type]}</strong> <span className="sub">{summary(w)}{w.time && ` · ${w.time}`}</span></span>
                    <span aria-hidden="true">{w.status === 'done' ? (w.garminActivityId != null ? '✓⌚' : '✓') : w.status === 'skipped' ? '✕' : ''}</span>
                  </button>
                ))}
              </div>
              <button className="add-btn" onClick={() => setEdit({ date: d, type: 'easy', status: 'planned' })} aria-label={`הוספת אימון ל${dayName(d)}`}>+</button>
            </div>
          )
        })}
      </div>
      <p className="muted small center">אימונים מגרמין מסומנים ✓⌚ אוטומטית אחרי סנכרון.</p>
      {edit && <WorkoutEditor workout={edit} onClose={() => setEdit(null)} />}
    </div>
  )
}

export function WorkoutEditor({ workout, onClose }: { workout: Workout; onClose: () => void }) {
  const [w, setW] = useState<Workout>({ ...workout, actual: { ...workout.actual } })
  const isToday = w.date === today()

  async function afterChange() {
    // Only a change you make to *today's* plan recomputes today's target. Past days feed the weekly balance.
    if (isToday) await ensureTargets(w.date, true)
  }
  async function save() {
    await db.workouts.put(w)
    await afterChange()
    onClose()
  }
  async function remove() {
    if (w.id == null) return onClose()
    await db.workouts.delete(w.id)
    await afterChange()
    onClose()
  }
  const setIv = (p: Partial<IntervalPlan>) => {
    const intervals = { ...w.intervals, ...p }
    setW({ ...w, intervals, distanceKm: intervalKm(intervals) })
  }
  const setA = (k: keyof NonNullable<Workout['actual']>, v: number | undefined) => setW({ ...w, actual: { ...w.actual, [k]: v } })

  return (
    <Sheet title={`${dayName(w.date)} ${parse(w.date).getDate()}/${parse(w.date).getMonth() + 1}`} onClose={onClose}
      footer={<>
        {w.id != null && <button className="btn danger" onClick={remove}>מחיקה</button>}
        <button className="btn primary grow" onClick={save}>שמירה</button>
      </>}>
      <div className="chips">
        {WORKOUT_TYPES.map((t) => (
          <button key={t} className={w.type === t ? 'chip on' : 'chip'} onClick={() => setW({ ...w, type: t })}>{WORKOUT_LABEL[t]}</button>
        ))}
      </div>
      {w.type !== 'rest' && (
        <>
          {w.type === 'intervals' && (w.intervals ? (
            <section className="interval-box" aria-label="מבנה האינטרוולים">
              <div className="row between"><h3>מבנה האימון</h3>
                <button type="button" className="btn ghost sm" onClick={() => setW({ ...w, intervals: undefined })}>הסרה</button></div>
              <NumField label="חימום" suffix='ק"מ' value={w.intervals.warmupKm} onChange={(v) => setIv({ warmupKm: v })} />
              <Stepper label="חזרות" value={w.intervals.reps} min={1} max={50} onChange={(v) => setIv({ reps: v })} />
              <div className="grid2">
                <Stepper label="ריצה מהירה" suffix="מ'" step={100} min={100} max={5000} value={w.intervals.fastM} onChange={(v) => setIv({ fastM: v })} />
                <Stepper label="ריצה איטית" suffix="מ'" step={100} max={5000} value={w.intervals.easyM} onChange={(v) => setIv({ easyM: v })} />
              </div>
              <NumField label="שחרור" suffix='ק"מ' value={w.intervals.cooldownKm} onChange={(v) => setIv({ cooldownKm: v })} />
              <p className="interval-total"><bdi dir="ltr">{intervalShort(w.intervals)}</bdi> · סה"כ {fmt(intervalKm(w.intervals), 2)} ק"מ</p>
              <p className="small muted">הריצה האיטית נספרת בין החזרות (חזרות פחות אחת).</p>
            </section>
          ) : (
            <button type="button" className="btn wide" onClick={() => setIv(DEFAULT_INTERVALS)}>+ הזנת מקטעים (חימום, חזרות, שחרור)</button>
          ))}
          <div className="grid2">
            <NumField label="משך מתוכנן" suffix="דק'" value={w.durationMin} onChange={(v) => setW({ ...w, durationMin: v })} />
            {w.type === 'intervals' && w.intervals
              ? <div className="field"><span>מרחק מתוכנן</span><b>{fmt(intervalKm(w.intervals), 2)} ק"מ</b></div>
              : <NumField label="מרחק מתוכנן" suffix='ק"מ' value={w.distanceKm} onChange={(v) => setW({ ...w, distanceKm: v })} />}
          </div>
          <label className="field"><span>שעה משוערת</span>
            <input type="time" value={w.time ?? ''} onChange={(e) => setW({ ...w, time: e.target.value || undefined })} /></label>
          <label className="field"><span>הערות מהמאמנת</span>
            <textarea rows={2} value={w.notes ?? ''} onChange={(e) => setW({ ...w, notes: e.target.value || undefined })} /></label>

          <h3>ביצוע</h3>
          <Segmented value={w.status} onChange={(status) => setW({ ...w, status })}
            options={[['planned', 'מתוכנן'], ['done', 'בוצע'], ['skipped', 'לא בוצע']]} />
          {w.garminActivityId != null && (
            <p className="note">הנתונים הגיעו מהשעון{w.actual?.load != null && ` · עומס ${w.actual.load}`}{w.actual?.sweatMl != null && ` · איבוד נוזלים ~${Math.round(w.actual.sweatMl)} מ"ל`}.</p>
          )}
          {w.status === 'done' && (
            <div className="grid2">
              <NumField label="משך בפועל" suffix="דק'" value={w.actual?.durationMin} onChange={(v) => setA('durationMin', v)} />
              <NumField label="מרחק בפועל" suffix='ק"מ' value={w.actual?.distanceKm} onChange={(v) => setA('distanceKm', v)} />
              <NumField label="דופק ממוצע" value={w.actual?.avgHr} onChange={(v) => setA('avgHr', v)} />
              <NumField label="קלוריות (מהשעון)" suffix='קק"ל' value={w.actual?.kcal} onChange={(v) => setA('kcal', v)} />
            </div>
          )}
          {w.status !== 'planned' && !isToday && w.date < today() && (
            <p className="note">היעד של אותו יום לא משתנה. ההפרש נכנס למאזן השבועי ומתחלק בין הימים הבאים.</p>
          )}
          {isToday && <p className="note">שינוי באימון של היום יחשב מחדש את היעד של היום.</p>}
        </>
      )}
    </Sheet>
  )
}
