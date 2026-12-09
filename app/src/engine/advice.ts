import { CONFIG, type Config } from './config'
import type { GarminDay, Recommendation } from '../types'

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length

export type Recovery =
  | { status: 'learning' }
  | { status: 'ok' | 'low'; hrvPct?: number; rhrDiff?: number }

/**
 * Recovery from the trend, not a single morning (Plews et al. 2013; Buchheit 2014):
 * today's HRV and resting HR against the average of the previous 7 days.
 * Low = HRV ≥10% under its baseline, or resting HR ≥5 bpm above it.
 */
export function recovery(day: GarminDay | undefined, previous: GarminDay[]): Recovery {
  if (!day) return { status: 'learning' }
  const prev = previous.filter((d) => d.date < day.date).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 7)
  const hrvs = prev.map((d) => d.hrv).filter((v): v is number => v != null)
  const rhrs = prev.map((d) => d.restingHr).filter((v): v is number => v != null)
  const hasHrv = day.hrv != null && hrvs.length >= 4
  const hasRhr = day.restingHr != null && rhrs.length >= 4
  if (!hasHrv && !hasRhr) return { status: 'learning' }
  const hrvPct = hasHrv ? Math.round(((day.hrv! - mean(hrvs)) / mean(hrvs)) * 100) : undefined
  const rhrDiff = hasRhr ? Math.round(day.restingHr! - mean(rhrs)) : undefined
  const low = (hrvPct != null && hrvPct <= -10) || (rhrDiff != null && rhrDiff >= 5)
  return { status: low ? 'low' : 'ok', hrvPct, rhrDiff }
}

/**
 * Energy availability (IOC RED-S 2023): (intake − exercise energy) / fat-free mass.
 * Warn when each of the last `days` logged days was under the floor.
 */
export function lowEnergyAvailability(
  days: { intake: number; exercise: number }[], ffmKg: number, c: Config = CONFIG, need = 3,
): { warn: boolean; avg?: number } {
  const recent = days.slice(-need)
  if (recent.length < need || ffmKg <= 0) return { warn: false }
  const eas = recent.map((d) => (d.intake - d.exercise) / ffmKg)
  return { warn: eas.every((ea) => ea < c.eaFloor), avg: Math.round(mean(eas)) }
}

/** 30–40 g of slow protein before sleep supports overnight recovery (Res 2012; Snijders 2015; ISSN 2017). */
export function preSleepProtein(hour: number, proteinLeftG: number): Recommendation | null {
  if (hour < 19 || proteinLeftG < 20) return null
  return {
    when: 'day', title: 'לפני השינה',
    text: `נשארו ${Math.round(proteinLeftG)} ג' חלבון. מנה של 30–40 ג' לפני השינה (קוטג', יוגורט, גבינה לבנה) תומכת בהתאוששות בלילה.`,
    source: 'Res 2012; Snijders 2015; ISSN 2017',
  }
}

/**
 * Iron absorption is better in the morning and is blunted 3–6 h after exercise by hepcidin;
 * vitamin C helps, tea/coffee/calcium hinder (Sim et al. 2019; Moretti 2015).
 */
export function ironTip(ironEaten: number, ironTarget: number, hasWorkout: boolean): Recommendation | null {
  if (ironEaten >= 0.7 * ironTarget) return null
  return {
    when: 'day', title: 'ברזל',
    text: (hasWorkout
      ? 'ספיגת ברזל טובה יותר בבוקר או סמוך לאימון, ופחות 3–6 שעות אחריו. '
      : 'ספיגת ברזל טובה יותר בבוקר. ') +
      'מזון עשיר בברזל עם ויטמין C (פלפל, הדרים), וקפה, תה ומוצרי חלב בהפרש של שעה לפחות.',
    source: 'Sim et al. 2019; Moretti 2015',
  }
}

export function lowEaRecommendation(avg: number): Recommendation {
  return {
    when: 'day', title: 'אנרגיה זמינה נמוכה',
    text: `בשלושת הימים האחרונים שנרשמו אכלת מתחת ל-30 קק"ל לק"ג מסה רזה (ממוצע ${avg}), אחרי ניכוי האימונים. כדאי לאכול לפחות את היעד היומי – אנרגיה נמוכה לאורך זמן פוגעת בביצועים, בהורמונים ובעצם.`,
    source: 'IOC RED-S 2023',
  }
}
