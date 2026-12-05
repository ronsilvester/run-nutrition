import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db'
import { addDays, dayName, parse, today, weekDays, weekStart } from '../lib/dates'
import { WORKOUT_LABEL, WORKOUT_TYPES } from '../lib/labels'
import { ensureTargets } from '../lib/targets'
import type { Workout } from '../types'
import { NumField, Segmented, Sheet } from '../components/ui'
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

  return (
    <div className="screen">
      <header className="date-nav">
        <button className="icon-btn" onClick={() => setStart(addDays(start, -7))} aria-label="שבוע קודם">›</button>
        <div className="date-title">
          {isThis ? 'השבוע' : isNext ? 'השבוע הבא' : 'שבוע'} · {parse(days[0]).getDate()}/{parse(days[0]).getMonth() + 1}–{parse(days[6]).getDate()}/{parse(days[6]).getMonth() + 1}
        </div>
        <button className="icon-btn" onClick={() => setStart(addDays(start, 7))} aria-label="שבוע הבא">‹</button>
      </header>
      <p className="muted small center">הזיני כאן את התוכנית מהמאמנת. אחרי סנכרון עם גרמין, אימונים מסומנים "בוצע" לבד (⌚).</p>

      {days.map((d) => {
        const ws = workouts.filter((w) => w.date === d)
        return (
          <section key={d} className={`card day ${d === t ? 'is-today' : ''}`}>
            <div className="row between">
              <h3>{dayName(d)} <span className="muted small">{parse(d).getDate()}/{parse(d).getMonth() + 1}</span></h3>
              <button className="btn sm" onClick={() => setEdit({ date: d, type: 'easy', status: 'planned' })}>+</button>
            </div>
            {ws.length === 0 ? <p className="muted small">מנוחה</p> : ws.map((w) => (
              <button key={w.id} className="workout-line" onClick={() => setEdit(w)}>
                <span><strong>{WORKOUT_LABEL[w.type]}</strong> {summary(w)} {w.time && <span className="muted">· {w.time}</span>}
                  {w.notes && <span className="muted small block">{w.notes}</span>}</span>
                <span className={`status ${w.status}`}>{statusLabel(w)}</span>
              </button>
            ))}
          </section>
        )
      })}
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
          <div className="grid2">
            <NumField label="משך מתוכנן" suffix="דק'" value={w.durationMin} onChange={(v) => setW({ ...w, durationMin: v })} />
            <NumField label="מרחק מתוכנן" suffix='ק"מ' value={w.distanceKm} onChange={(v) => setW({ ...w, distanceKm: v })} />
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
