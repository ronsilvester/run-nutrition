import { CONFIG, type Config } from './config'
import { isKeyDay, isKeyWorkout, isRun, resolve, workoutLoad } from './engine'
import type { Recommendation, Workout } from '../types'
import { WORKOUT_LABEL } from '../lib/labels'

const r5 = (x: number) => Math.round(x / 5) * 5
const SRC = {
  acsm: 'ACSM/AND/DC 2016',
  jeuk: 'IAAF/World Athletics 2019; Jeukendrup 2014',
  issn: 'ISSN 2017',
  sawka: 'NATA נוזלים 2017',
  burke: 'IAAF/World Athletics 2019',
}

function describe(w: Workout, c: Config) {
  const { durationMin, distanceKm } = resolve(w, c)
  const parts = [WORKOUT_LABEL[w.type]]
  if (distanceKm && isRun(w, c)) parts.push(`${Math.round(distanceKm * 10) / 10} ק"מ`)
  if (durationMin) parts.push(`${Math.round(durationMin)} דק'`)
  return parts.join(' · ')
}

export function recommendations(
  today: Workout[], tomorrow: Workout[], kg: number, c: Config = CONFIG,
): Recommendation[] {
  const recs: Recommendation[] = []
  const active = today.filter((w) => w.status !== 'skipped' && w.type !== 'rest')
  const tomorrowKey = isKeyDay(tomorrow, c)

  for (const w of active) {
    const { durationMin } = resolve(w, c)
    const key = isKeyWorkout(w, c)
    const load = workoutLoad(w, c)

    if (w.status === 'planned') {
      if (key || load >= 60) {
        recs.push({
          when: 'before', title: `לפני ה${WORKOUT_LABEL[w.type]}`,
          text: `${r5(1 * kg)}–${r5(2 * kg)} ג' פחמימות 2–3 שעות לפני (1–2 ג'/ק"ג), או ${r5(0.5 * kg)}–${r5(1 * kg)} ג' בארוחה קלה כשעה לפני. ` +
            `שתייה: ${r5(5 * kg)}–${r5(7 * kg)} מ"ל כ-4 שעות לפני.`,
          source: `${SRC.acsm}`,
        })
      } else {
        recs.push({
          when: 'before', title: 'לפני האימון',
          text: 'אימון קל וקצר: אפשר גם בלי ארוחה מיוחדת. אם עבר זמן רב מאז שאכלת – 15–30 ג\' פחמימות קלות לעיכול.',
          source: SRC.acsm,
        })
      }
      if (durationMin > 75) {
        const range = durationMin > 150 ? [60, 90] : [30, 60]
        const hours = durationMin / 60
        recs.push({
          when: 'during', title: 'במהלך האימון',
          text: `${range[0]}–${range[1]} ג' פחמימות לשעה (סה"כ כ-${r5(range[0] * (hours - 0.5))}–${r5(range[1] * (hours - 0.5))} ג'), ` +
            `מתחילים אחרי 20–30 דק'. 400–800 מ"ל נוזלים לשעה עם נתרן.` +
            (range[1] === 90 ? ' מעל 60 ג\'/שעה – רק בתערובת גלוקוז+פרוקטוז ובמעי מאומן.' : ''),
          source: `${SRC.jeuk}; ${SRC.sawka}`,
        })
      } else if (durationMin >= 45 && key) {
        recs.push({
          when: 'during', title: 'במהלך האימון',
          text: 'לא חובה לאכול. אפשר כמות קטנה של פחמימות או שטיפת פה במשקה ספורט – משפר ביצועים באימון עצים.',
          source: SRC.jeuk,
        })
      }
    }

    const fastRecovery = tomorrowKey && (key || load >= 60)
    recs.push({
      when: 'after', title: w.status === 'done' ? `אחרי ה${WORKOUT_LABEL[w.type]} (בוצע)` : `אחרי ה${WORKOUT_LABEL[w.type]}`,
      text: `${r5(0.3 * kg)} ג' חלבון בשעתיים שאחרי. ` +
        (fastRecovery
          ? `מחר אימון מפתח – ${r5(1 * kg)}–${r5(1.2 * kg)} ג' פחמימות בכל שעה ב-4 השעות הראשונות.`
          : 'ארוחה רגילה עם פחמימות מספיקה להתאוששות.') +
        (durationMin >= 60 ? ' השלימי נוזלים: כ-1.5 ליטר לכל ק"ג שאבד באימון.' : ''),
      source: `${SRC.issn}; ${SRC.acsm}`,
    })
  }

  if (!active.length) {
    recs.push({
      when: 'day', title: 'יום מנוחה',
      text: `פזרי חלבון לאורך היום – כ-${r5(0.3 * kg)}–${r5(0.4 * kg)} ג' בכל ארוחה. יום טוב לירקות, סיבים וברזל.`,
      source: SRC.issn,
    })
  }

  const tActive = tomorrow.filter((w) => w.status !== 'skipped' && w.type !== 'rest')
  if (tActive.length && tomorrowKey) {
    const main = tActive.reduce((a, b) => (workoutLoad(b, c) > workoutLoad(a, c) ? b : a))
    const race = main.type === 'race'
    recs.push({
      when: 'tomorrow', title: `מחר: ${describe(main, c)}`,
      text: race
        ? 'ערב תחרות: ארוחה עשירה בפחמימות, דלה בסיבים ובשומן, בלי ניסויים. בבוקר – ארוחה מוכרת 2–4 שעות לפני הזינוק.'
        : 'הערב ארוחה עשירה בפחמימות, מתונה בסיבים ובשומן, כדי להגיע עם מאגרי גליקוגן מלאים.',
      source: SRC.burke,
    })
  }
  return recs
}
