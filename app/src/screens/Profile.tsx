import { useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db'
import { CONFIG } from '../engine/config'
import { trendSeries } from '../engine/trend'
import { PotList } from '../components/Recipe'
import { exportBackup, importBackup } from '../lib/backup'
import { clean, getSettings, isConfigured, queueWeight, saveSettings, syncGarmin, useSyncState } from '../lib/garmin'
import { parse, today } from '../lib/dates'
import { ACTIVITY_LABELS } from '../lib/labels'
import type { Profile as P } from '../types'
import { NumField, Segmented, Sheet } from '../components/ui'

const DEFAULT: P = { id: 'me', sex: 'female', birthDate: '', heightCm: 165, activityLevel: 1, goalRatePct: 0.5 }

export async function saveWeight(kg: number, date = today()) {
  const existing = await db.weights.where('date').equals(date).first()
  await db.weights.put({ ...(existing ?? {}), date, kg })
  await queueWeight(date, kg) // and to Garmin, so the watch uses the current weight
}

export function ProfileForm({ initial, onSave, saveLabel, withWeight }: {
  initial: P; onSave: (p: P, kg?: number) => void; saveLabel: string; withWeight?: boolean
}) {
  const [p, setP] = useState<P>(initial)
  const [kg, setKg] = useState<number | undefined>()
  const valid = p.birthDate && p.heightCm > 100 && (!withWeight || (kg && kg > 30))
  return (
    <div className="form">
      <Segmented value={p.sex} onChange={(sex) => setP({ ...p, sex })} options={[['female', 'אישה'], ['male', 'גבר']]} />
      <div className="grid2">
        <label className="field"><span>תאריך לידה</span>
          <input type="date" value={p.birthDate} onChange={(e) => setP({ ...p, birthDate: e.target.value })} /></label>
        <NumField label="גובה" suffix='ס"מ' value={p.heightCm} onChange={(v) => setP({ ...p, heightCm: v ?? 0 })} />
        {withWeight && <NumField label="משקל נוכחי" suffix='ק"ג' value={kg} onChange={setKg} />}
        <NumField label="אחוז שומן (לא חובה)" suffix="%" value={p.bodyFatPct} onChange={(v) => setP({ ...p, bodyFatPct: v })} />
      </div>
      <label className="field"><span>פעילות יומיומית בלי האימונים</span>
        <select value={p.activityLevel} onChange={(e) => setP({ ...p, activityLevel: Number(e.target.value) })}>
          {ACTIVITY_LABELS.map((l, i) => <option key={i} value={i}>{l}</option>)}
        </select>
        <span className="muted small">משמש רק כשאין נתונים מגרמין. כשהשעון מחובר, הפעילות היומיומית מחושבת מהנתונים שלו.</span>
      </label>
      <label className="field"><span>קצב ירידה רצוי: {p.goalRatePct === 0 ? 'שמירה על המשקל' : `${p.goalRatePct}% ממשקל הגוף בשבוע`}</span>
        <input type="range" min={0} max={CONFIG.maxWeeklyLossPct} step={0.1} value={p.goalRatePct}
          onChange={(e) => setP({ ...p, goalRatePct: Number(e.target.value) })} />
        <span className="muted small">עד 0.7% בשבוע שומר על מסת שריר וביצועים (Garthe et al., 2011). הגירעון מתחלק לפי העומס – כמעט אפס בימים עצים.</span>
      </label>
      <button className="btn primary wide" disabled={!valid} onClick={() => onSave(p, kg)}>{saveLabel}</button>
    </div>
  )
}

export function Onboarding() {
  return (
    <div className="screen onboarding">
      <h1>ברוכה הבאה 👋</h1>
      <p className="muted">כמה פרטים כדי לחשב יעדים. אפשר לשנות הכול אחר כך בהגדרות (⚙).</p>
      <ProfileForm initial={DEFAULT} withWeight saveLabel="התחלה" onSave={async (p, kg) => {
        await db.profile.put(p)
        await saveWeight(kg!)
      }} />
    </div>
  )
}

/** One-time settings: personal details, Garmin connection, backup. */
export function SettingsSheet({ onClose }: { onClose: () => void }) {
  const profile = useLiveQuery(() => db.profile.get('me'), [])
  const [saved, setSaved] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  if (!profile) return null
  return (
    <Sheet title="הגדרות" onClose={onClose}>
      <section>
        <h3>פרטים אישיים</h3>
        <ProfileForm key={profile.birthDate + profile.heightCm} initial={profile} saveLabel={saved ? 'נשמר ✓' : 'שמירת פרטים'}
          onSave={async (p) => { await db.profile.put(p); setSaved(true); setTimeout(() => setSaved(false), 1500) }} />
      </section>

      <GarminCard />

      <section>
        <h3>כלים לשקילה</h3>
        <p className="muted small">שוקלים כל סיר או קופסה ריקים פעם אחת. כשרושמים סיר, האפליקציה מורידה את משקל הכלי.</p>
        <PotList />
      </section>

      <section>
        <h3>גיבוי</h3>
        <p className="muted small">כל הנתונים נשמרים רק בטלפון. מחיקת האפליקציה ממסך הבית מוחקת אותם – כדאי לגבות פעם בשבוע ל-iCloud Drive. הגיבוי לא כולל את טוקן גרמין ואת הקוד הסודי.</p>
        <div className="row">
          <button className="btn" onClick={() => exportBackup()}>ייצוא גיבוי</button>
          <button className="btn" onClick={() => file.current?.click()}>שחזור מגיבוי</button>
          <input ref={file} type="file" accept="application/json,.json" hidden onChange={async (e) => {
            const f = e.target.files?.[0]
            if (!f || !confirm('השחזור יחליף את כל הנתונים הנוכחיים. להמשיך?')) return
            try { await importBackup(f); alert('השחזור הושלם') } catch (err) { alert(String(err)) }
            e.target.value = ''
          }} />
        </div>
      </section>
    </Sheet>
  )
}

/** Quick weigh-in from the main screen. */
export function WeightSheet({ onClose }: { onClose: () => void }) {
  const weights = useLiveQuery(() => db.weights.orderBy('date').toArray(), [])
  const [kg, setKg] = useState<number | undefined>()
  const [date, setDate] = useState(today())
  if (!weights) return null
  const series = trendSeries(weights)
  const last = series[series.length - 1]
  const value = kg ?? last?.kg
  return (
    <Sheet title="שקילה" onClose={onClose}
      footer={<button className="btn primary grow" disabled={!value || value < 30} onClick={async () => { await saveWeight(value!, date); onClose() }}>שמירה</button>}>
      <div className="stepper">
        <button type="button" className="add-btn" onClick={() => setKg(Math.round(((value ?? 60) + 0.1) * 10) / 10)} aria-label="הוספת 0.1 ק&quot;ג">+</button>
        <input type="number" inputMode="decimal" aria-label='משקל בק"ג' value={value ?? ''} onChange={(e) => setKg(e.target.value ? Number(e.target.value) : undefined)} />
        <button type="button" className="add-btn" onClick={() => setKg(Math.round(((value ?? 60) - 0.1) * 10) / 10)} aria-label="הורדת 0.1 ק&quot;ג">−</button>
      </div>
      <p className="center muted">ק"ג</p>
      <label className="field"><span>תאריך</span>
        <input type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value)} /></label>
      {last && <p className="note">מגמה: <b>{last.trend} ק"ג</b> · שקילה אחרונה {last.kg} ({parse(last.date).getDate()}/{parse(last.date).getMonth() + 1})</p>}
      <WeightChart series={series} />
      <p className="muted small">כדאי להישקל בבוקר, אחרי שירותים ולפני אוכל. היעדים משתמשים במגמה המוחלקת ולא בשקילה בודדת, ושינוי נכנס לתוקף מהיעד של מחר. המשקל נשלח גם לגרמין.</p>
      {weights.length > 0 && (
        <details>
          <summary>כל השקילות</summary>
          <ul className="list">
            {[...weights].reverse().map((w) => (
              <li key={w.id} className="list-item static">
                <span>{w.date} · {w.kg} ק"ג</span>
                <button className="icon-btn" onClick={() => db.weights.delete(w.id!)} aria-label={`מחיקת השקילה מ-${w.date}`}>✕</button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </Sheet>
  )
}

function GarminCard() {
  const settings = useLiveQuery(async () => (await getSettings()) ?? null, [])
  const sync = useSyncState()
  const [form, setForm] = useState<{ serverUrl: string; appSecret: string; tokens: string } | null>(null)
  const [health, setHealth] = useState<string | null>(null)
  if (settings === undefined) return null
  const connected = isConfigured(settings ?? undefined)
  const f = form ?? { serverUrl: settings?.serverUrl ?? '', appSecret: settings?.appSecret ?? '', tokens: '' }

  async function save() {
    setHealth(null)
    const missing = [
      !f.serverUrl.trim() && 'כתובת השרת',
      !f.appSecret.trim() && 'קוד סודי',
      !f.tokens.trim() && !settings?.tokens && 'טוקן גרמין',
    ].filter(Boolean)
    if (missing.length) {
      setHealth(`חסר: ${missing.join(', ')}. אם הדבקת ולא הופיע כלום – נסי לחיצה ארוכה בשדה ← הדבק.`)
      return
    }
    const secretLen = clean(f.appSecret).length
    if (secretLen !== 48) {
      setHealth(`הקוד הסודי צריך להיות 48 תווים, והוזנו ${secretLen}. כנראה שההעתקה לא הייתה מלאה.`)
      return
    }
    const url = clean(f.serverUrl).replace(/\/$/, '')
    try {
      const r = await fetch(url + '/health')
      if (!r.ok) throw new Error(String(r.status))
    } catch {
      setHealth('לא הצלחתי להגיע לשרת. בדקי את הכתובת.')
      return
    }
    await saveSettings({ serverUrl: url, appSecret: f.appSecret.trim(), tokens: f.tokens.trim() || settings?.tokens || '' })
    setForm(null)
    await syncGarmin()
  }

  return (
    <section>
      <h3>חיבור לגרמין</h3>
      {connected && !form ? (
        <>
          <p>{sync.running ? 'מסנכרנת…' : settings?.lastError ? `⚠️ ${settings.lastError}` : settings?.lastSyncAt ? `✓ מחובר · סנכרון אחרון ${new Date(settings.lastSyncAt).toLocaleString('he-IL', { dateStyle: 'short', timeStyle: 'short' })}` : 'מחובר'}</p>
          {!!settings?.pendingWeights?.length && <p className="muted small">{settings.pendingWeights.length} שקילות ממתינות לשליחה לגרמין</p>}
          <div className="row">
            <button className="btn" disabled={sync.running} onClick={() => syncGarmin()}>סנכרון עכשיו</button>
            <button className="btn ghost" onClick={() => setForm({ serverUrl: settings!.serverUrl, appSecret: settings!.appSecret, tokens: '' })}>עריכה / טוקן חדש</button>
          </div>
        </>
      ) : (
        <div className="form">
          <p className="muted small">שלושת הפרטים מגיעים מהמדריך להקמת השרת. הטוקן נוצר בסקריפט ההתחברות שמריצים ב-Mac.</p>
          <label className="field"><span>כתובת השרת</span>
            <input dir="ltr" inputMode="url" placeholder="https://fuel-relay-….run.app" value={f.serverUrl} onChange={(e) => setForm({ ...f, serverUrl: e.target.value })} /></label>
          <label className="field"><span>קוד סודי (APP_SECRET)</span>
            <input dir="ltr" type="password" autoComplete="off" value={f.appSecret} onChange={(e) => setForm({ ...f, appSecret: e.target.value })} /></label>
          <label className="field"><span>טוקן גרמין {connected && '(ריק = להשאיר את הקיים)'}</span>
            <textarea dir="ltr" className="token" rows={3} autoComplete="off" spellCheck={false} value={f.tokens} onChange={(e) => setForm({ ...f, tokens: e.target.value })} /></label>
          {health && <p className="note">{health}</p>}
          <div className="row">
            <button className="btn primary grow" onClick={save}>שמירה וסנכרון</button>
            {form && <button className="btn ghost" onClick={() => setForm(null)}>ביטול</button>}
          </div>
        </div>
      )}
    </section>
  )
}

function WeightChart({ series }: { series: { date: string; kg: number; trend: number }[] }) {
  if (series.length < 2) return null
  const pts = series.slice(-60)
  const W = 320, H = 110, pad = 8
  const vals = pts.flatMap((p) => [p.kg, p.trend])
  const lo = Math.min(...vals) - 0.3, hi = Math.max(...vals) + 0.3
  const x = (i: number) => pad + (i * (W - 2 * pad)) / (pts.length - 1)
  const y = (v: number) => pad + ((hi - v) * (H - 2 * pad)) / (hi - lo)
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i)},${y(p.trend)}`).join('')
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" aria-label="גרף מגמת משקל">
      <path d={line} fill="none" stroke="var(--accent)" strokeWidth="2.5" />
      {pts.map((p, i) => <circle key={i} cx={x(i)} cy={y(p.kg)} r="2.5" fill="var(--muted)" />)}
    </svg>
  )
}
