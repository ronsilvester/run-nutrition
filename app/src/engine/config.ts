import type { WorkoutType } from '../types'

/**
 * Every tunable number of the calculation lives here.
 * Ranges come from: ACSM/AND/DC joint position (Thomas et al. 2016), ISSN protein stand (Jäger et al. 2017),
 * World Athletics/IAAF consensus (Burke et al. 2019), Jeukendrup 2014 (carbs during exercise), NATA fluids (McDermott et al. 2017), IOC RED-S consensus (Mountjoy et al. 2023),
 * Garthe et al. 2011 (rate of weight loss in athletes), Mifflin-St Jeor 1990, IOM DRIs.
 * Values *inside* those ranges (anchors, shares, factors) are design choices, tuned later.
 */
export const CONFIG = {
  /** Load points per minute, by workout type (easy run minute = 1). Calibrated against Garmin Training Load in phase 2. */
  intensity: { easy: 1.0, long: 1.1, tempo: 1.4, intervals: 1.5, race: 1.7, strength: 0.8, cross: 0.8, rest: 0 } as Record<WorkoutType, number>,
  /** Default pace (min/km) used to convert between distance and duration when only one is given. */
  defaultPace: { easy: 6.5, long: 6.5, tempo: 5.5, intervals: 6.0, race: 5.0, strength: 0, cross: 0, rest: 0 } as Record<WorkoutType, number>,
  runTypes: ['easy', 'tempo', 'intervals', 'long', 'race'] as WorkoutType[],
  keyTypes: ['tempo', 'intervals', 'long', 'race'] as WorkoutType[],
  keyLoad: 90,

  /** Gross running cost ≈ 1 kcal/kg/km (Margaria 1963). */
  runKcalPerKgKm: 1.0,
  strengthMet: 5,
  crossMet: 6,

  /** Load from time in HR zones 1–5, per minute (Edwards TRIMP weights 1–5, halved so zone 2 = 1 = an easy minute). */
  zoneWeights: [0.5, 1, 1.5, 2, 2.5],
  /** Learning planned intensity per workout type from recent actual loads. */
  learn: { samples: 6, minSamples: 2 },
  /** Personal running cost learned from the watch, kept within this range (kcal/kg/km). */
  runKcalRange: [0.8, 1.3] as [number, number],
  /** Days of Garmin history averaged for resting and daily-activity energy. */
  measuredDays: 14,

  /** Daily activity without workouts, as multiple of BMR. */
  activityFactors: [1.2, 1.3, 1.4, 1.5],

  /** Carbs g/kg as a continuous function of daily load: [load, g/kg] anchors (ACSM 2016 ranges 3–10). */
  carbAnchors: [[0, 3.0], [45, 4.5], [60, 5], [90, 6], [150, 7.5], [240, 9]] as [number, number][],
  /** Share of tomorrow's higher carb need pulled into today (fuelling ahead of a key session). */
  tomorrowCarbWeight: 0.3,
  /** When calories are tight: protein drops toward its minimum first, then carbs at most this much (g/kg) below the curve. */
  carbFlexGPerKg: 0.5,

  protein: { min: 1.8, max: 2.2, deficitForMax: 0.2 },
  fat: { minPctEnergy: 0.2, minGPerKg: 0.6 },

  kcalPerKgTissue: 7700,
  maxWeeklyLossPct: 0.7,
  /** Deficit share by day: lower on loaded days. */
  deficitShare: { loadForZero: 120, min: 0.15, keyDay: 0.15, beforeKeyFactor: 0.5 },

  /** Energy availability floor, kcal per kg fat-free mass (IOC RED-S). */
  eaFloor: 30,
  defaultBodyFatPct: { female: 25, male: 16 },

  /** Weekly gap spread over remaining days, capped per day as fraction of the day's base target. */
  maxDailyAdjustPct: 0.1,

  fiber: { per1000kcal: 14, min: 25, max: 35, beforeKeyFactor: 0.65 },
  iron: { female: 18, male: 8 },
  calcium: 1000,
  water: { mlPerKg: 32, sweatLPerHour: 0.7 },
}

export type Config = typeof CONFIG
