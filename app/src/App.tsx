import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from './db'
import { firstSync, syncGarmin } from './lib/garmin'
import { Today } from './screens/Today'
import { Workouts } from './screens/Workouts'
import { Products } from './screens/Products'
import { Onboarding, Profile } from './screens/Profile'

type Tab = 'today' | 'workouts' | 'products' | 'profile'
const TABS: [Tab, string, string][] = [
  ['today', 'היום', '◉'],
  ['workouts', 'אימונים', '⚡'],
  ['products', 'מוצרים', '☰'],
  ['profile', 'פרופיל', '●'],
]

export function App() {
  const profile = useLiveQuery(async () => (await db.profile.get('me')) ?? null, [])
  const [tab, setTab] = useState<Tab>('today')
  useEffect(() => {
    firstSync()
    const onShow = () => { if (document.visibilityState === 'visible') syncGarmin() }
    document.addEventListener('visibilitychange', onShow)
    return () => document.removeEventListener('visibilitychange', onShow)
  }, [])
  if (profile === undefined) return null
  if (profile === null) return <Onboarding />
  return (
    <>
      <main>
        {tab === 'today' && <Today />}
        {tab === 'workouts' && <Workouts />}
        {tab === 'products' && <Products />}
        {tab === 'profile' && <Profile />}
      </main>
      <nav className="tabbar">
        {TABS.map(([t, label, icon]) => (
          <button key={t} className={t === tab ? 'on' : ''} onClick={() => setTab(t)}>
            <span className="tab-icon" aria-hidden>{icon}</span>{label}
          </button>
        ))}
      </nav>
    </>
  )
}
