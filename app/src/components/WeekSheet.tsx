import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db'
import { addDays, dayName, parse, today, weekDays, weekStart } from '../lib/dates'
import { sum } from '../lib/nutrition'
import { burnOf, loadComparison, weekBalance, weekLoad, type DayBalance } from '../engine/week'
import { Sheet } from './ui'

const dm = (d: string) => `${parse(d).getDate()}/${parse(d).getMonth() + 1}`
const k = (n: number) => Math.round(n).toLocaleString('he-IL')
const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${k(Math.abs(n))}`

/** The week: eaten vs burned day by day, the balance so far, and training load against previous weeks. */
export function WeekSheet({ date, onClose }: { date: string; onClose: () => void }) {
  const [start, setStart] = useState(weekStart(date))
  const t = today()
  const data = useLiveQuery(async () => {
    const days = weekDays(start)
    const end = days[6]
    const [food, targets, garmin, workouts] = await Promise.all([
      db.food.where('date').between(start, end, true, true).toArray(),
      db.targets.where('date').between(start, end, true, true).toArray(),
      db.garminDaily.where('date').between(start, end, true, true).toArray(),
      db.workouts.where('date').between(addDays(start, -28), end, true, true).toArray(),
    ])
    const rows: DayBalance[] = days.map((d) => {
      const es = food.filter((f) => f.date === d)
      return {
        date: d,
        eaten: es.length ? Math.round(sum(es).kcal) : null,
        burned: burnOf(garmin.find((g) => g.date === d)),
        target: targets.find((x) => x.date === d)?.kcal ?? null,
        partial: d === t,
      }
    })
    const thisLoad = weekLoad(workouts.filter((w) => w.date >= start))
    const prev = [1, 2, 3, 4].map((i) => {
      const s = addDays(start, -7 * i)
      return weekLoad(workouts.filter((w) => w.date >= s && w.date < addDays(s, 7)))
    })
    return { rows, thisLoad, cmp: loadComparison(thisLoad, prev) }
  }, [start, t])

  const isThis = start === weekStart(t)
  return (
    <Sheet title="השבוע" onClose={onClose}>
      <header className="date-nav">
        <button className="icon-btn nav-round" onClick={() => setStart(addDays(start, -7))} aria-label="שבוע קודם">›</button>
        <div className="date-title">{isThis ? 'השבוע' : 'שבוע'} · <span dir="ltr">{dm(start)}–{dm(addDays(start, 6))}</span></div>
        <button className="icon-btn nav-round" onClick={() => setStart(addDays(start, 7))} aria-label="שבוע הבא" disabled={isThis}>‹</button>
      </header>
      {data && <WeekBody {...data} today={t} />}
    </Sheet>
  )
}

function WeekBody({ rows, thisLoad, cmp, today }: {
  rows: DayBalance[]; thisLoad: ReturnType<typeof weekLoad>; cmp: ReturnType<typeof loadComparison>; today: string
}) {
  const b = weekBalance(rows, today)
  return (
    <>
      <div className="week-sum">
        <div><b>{b.counted ? k(b.eaten) : '–'}</b><span>אכלתי</span></div>
        <div><b>{b.counted ? k(b.burned) : '–'}</b><span>שרפתי (שעון)</span></div>
        <div className={b.balance < 0 ? 'neg' : b.balance > 0 ? 'pos' : ''}><b dir="ltr">{b.counted ? signed(b.balance) : '–'}</b><span>מאזן</span></div>
      </div>
      <p className="small center">
        {b.counted
          ? <>מאזן של {b.counted} ימים מלאים{b.kgEquivalent !== 0 && <> · שווה ערך ל{b.kgEquivalent < 0 ? 'ירידה' : 'עלייה'} של כ-{Math.abs(b.kgEquivalent)} ק"ג (7,700 קק"ל לק"ג)</>}</>
          : 'אין עדיין ימים מלאים עם רישום אוכל ונתוני שעון.'}
      </p>

      <BalanceChart rows={rows} today={today} />

      <ul className="list">
        {rows.map((r) => {
          const diff = r.eaten != null && r.burned != null ? r.eaten - r.burned : null
          return (
            <li key={r.date} className={`list-item static ${r.date === today ? 'is-today' : ''}`}>
              <span><strong>{dayName(r.date)}</strong> <span className="muted small">{dm(r.date)}</span></span>
              <span className="small balance-cells">
                <span>{r.eaten != null ? k(r.eaten) : '–'}</span>
                <span className="muted">/ {r.burned != null ? k(r.burned) : '–'}{r.partial && r.burned != null ? '*' : ''}</span>
                <b dir="ltr" className={diff == null || r.partial ? 'muted' : diff < 0 ? 'neg' : 'pos'}>{diff == null || r.partial ? '' : signed(diff)}</b>
              </span>
            </li>
          )
        })}
      </ul>
      <p className="muted small">אכלתי / שרפתי לפי השעון (מנוחה + פעילות, כולל אימונים). * היום עוד לא הסתיים ולא נספר במאזן. ימים בלי רישום אוכל לא נספרים.</p>

      <div className="load-box">
        <h3>עומס אימונים</h3>
        <p>השבוע: <b>{k(thisLoad.load)}</b> נק' עומס · <b>{thisLoad.km}</b> ק"מ</p>
        {cmp ? (
          <>
            <p className="muted small">ממוצע 4 השבועות הקודמים: {k(cmp.avgLoad)} נק' · {cmp.avgKm} ק"מ · יחס <bdi dir="ltr">{cmp.ratio}</bdi></p>
            {cmp.jump && <p className="note warn-note">קפיצה חדה בעומס לעומת השבועות הקודמים (פי <bdi dir="ltr">{cmp.ratio}</bdi>). לידיעה בלבד – כדאי לשים לב להתאוששות.</p>}
          </>
        ) : <p className="muted small">ההשוואה תופיע אחרי שבועיים לפחות של אימונים מסונכרנים.</p>}
        <p className="source">עומס לפי זמן באזורי דופק. השוואה לממוצע 4 שבועות (Gabbett 2016); כוח הניבוי שלה שנוי במחלוקת (Impellizzeri 2020), ולכן היא מוצגת כמידע בלבד.</p>
      </div>
    </>
  )
}

/** Grouped bars per day: eaten and burned, with the day's target as a tick. */
function BalanceChart({ rows, today }: { rows: DayBalance[]; today: string }) {
  const W = 340, H = 150, top = 8, bottom = 22
  const max = Math.max(1, ...rows.flatMap((r) => [r.eaten ?? 0, r.burned ?? 0, r.target ?? 0])) * 1.08
  const col = (W - 8) / 7
  const y = (v: number) => top + (H - top - bottom) * (1 - v / max)
  const bw = Math.min(14, col / 3)
  // RTL: Sunday on the right.
  const x0 = (i: number) => W - 4 - col * (i + 1)
  return (
    <figure className="balance-chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="גרף: אכלתי מול שרפתי בכל יום בשבוע">
        <line x1="0" x2={W} y1={H - bottom} y2={H - bottom} stroke="var(--line)" />
        {rows.map((r, i) => {
          const cx = x0(i) + col / 2
          return (
            <g key={r.date} opacity={r.date > today ? 0.35 : 1}>
              {r.burned != null && <rect x={cx + 1} y={y(r.burned)} width={bw} height={H - bottom - y(r.burned)} rx="3" fill="var(--long-bg)" stroke="var(--long)" strokeWidth="1" />}
              {r.eaten != null && <rect x={cx - bw - 1} y={y(r.eaten)} width={bw} height={H - bottom - y(r.eaten)} rx="3" fill="var(--accent)" />}
              {r.target != null && <line x1={cx - bw - 4} x2={cx + bw + 4} y1={y(r.target)} y2={y(r.target)} stroke="var(--text)" strokeWidth="2" strokeDasharray="3 2" />}
              <text x={cx} y={H - 6} textAnchor="middle" fontSize="11" fill={r.date === today ? 'var(--accent)' : 'var(--muted)'} fontWeight={r.date === today ? 700 : 400}>
                {'אבגדהוש'[parse(r.date).getDay()]}
              </text>
            </g>
          )
        })}
      </svg>
      <figcaption className="legend small">
        <span><i className="sw eaten" /> אכלתי</span>
        <span><i className="sw burned" /> שרפתי</span>
        <span><i className="sw target" /> יעד</span>
      </figcaption>
    </figure>
  )
}
