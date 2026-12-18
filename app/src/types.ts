/** Nutrient values per 100 g. iron and calcium are in mg; null = unknown (not zero). */
export interface Nutrients {
  kcal: number
  protein: number
  carbs: number
  fat: number
  fiber: number | null
  iron: number | null
  calcium: number | null
}

export interface Unit {
  name: string
  grams: number
}

export interface Category {
  id?: number
  name: string
  order: number
}

export interface Product {
  id?: number
  name: string
  brand?: string
  categoryId: number
  barcode?: string
  source: 'off' | 'manual'
  per100: Nutrients
  units: Unit[]
  lastUsed?: number
  /** Times logged – most used first. */
  uses?: number
  /**
   * Values were entered per unit (an egg, a pita). When grams is unknown the unit counts as a virtual 100 g,
   * so per100 holds the per-unit values and units = [{ name, grams: 100 }]; grams are then hidden.
   */
  perUnit?: { name: string; grams?: number }
  /** A cooked pot / recipe: per100 and units are computed from these ingredients. */
  recipe?: Recipe
}

export interface Recipe {
  items: TemplateItem[]
  /** Old pots only: logging by portion before pots were weighed. */
  portions?: number
  /** Weight of the cooked food, as weighed (with the pot if potId is set). */
  weighedGrams?: number
  potId?: number
  /** Eaten before weighing (grams, estimated) – added back to get the whole pot. */
  eatenBeforeGrams?: number
}

/** A pot or container whose empty weight is subtracted when weighing cooked food. */
export interface Pot {
  id?: number
  name: string
  grams: number
}

export type MealSlot = 'breakfast' | 'snack' | 'lunch' | 'preWorkout' | 'postWorkout' | 'dinner'

export interface FoodEntry {
  id?: number
  date: string
  /** Legacy: meals are no longer split by slot. */
  slot?: MealSlot
  productId?: number
  name: string
  grams: number
  qty: number
  unitLabel: string
  /** Snapshot, so editing a product never changes history. */
  per100: Nutrients
  /** Logged by unit only, grams are virtual (see Product.perUnit). */
  unitOnly?: boolean
  /** Items logged together as one meal share a mealId and show as one expandable row. */
  mealId?: string
  mealName?: string
  createdAt: number
  /** A one-off rough estimate (title + kcal/carbs/protein), not tied to a product. */
  estimate?: boolean
}

export interface TemplateItem {
  productId: number
  qty: number
  unitLabel: string
  grams: number
}

export interface MealTemplate {
  id?: number
  name: string
  /** Free-text category for organising recurring meals (בוקר, ערב, אחרי אימון…). */
  category: string
  /** Legacy, replaced by category. */
  slot?: MealSlot
  items: TemplateItem[]
  /** Times logged – sorts the list. */
  uses?: number
}

export interface WaterEntry {
  id?: number
  date: string
  ml: number
  createdAt: number
}

export type WorkoutType = 'easy' | 'tempo' | 'intervals' | 'long' | 'race' | 'strength' | 'cross' | 'rest'

export interface IntervalPlan {
  warmupKm?: number
  reps?: number
  /** Fast segment, metres (steps of 100). */
  fastM?: number
  /** Slow/recovery segment between reps, metres (steps of 100). */
  easyM?: number
  cooldownKm?: number
}

export interface Workout {
  id?: number
  date: string
  type: WorkoutType
  time?: string
  durationMin?: number
  distanceKm?: number
  notes?: string
  /** Planned structure of an interval session. */
  intervals?: IntervalPlan
  status: 'planned' | 'done' | 'skipped'
  actual?: {
    durationMin?: number
    distanceKm?: number
    avgHr?: number
    /** Gross kcal, as the watch reports it. */
    kcal?: number
    /** Heart-rate-zone load (same scale as planned load). */
    load?: number
    sweatMl?: number
  }
  garminActivityId?: number
  /** Set by sync when a planned workout had no matching activity. */
  autoSkipped?: boolean
}

export interface GarminDay {
  date: string
  bmrKcal: number | null
  activeKcal: number | null
  totalKcal: number | null
  steps: number | null
  restingHr: number | null
  bodyBattery: number | null
  hrv: number | null
  sleepMin: number | null
}

export interface GarminActivity {
  id: number
  date: string
  time: string | null
  name: string | null
  typeKey: string
  kind: 'run' | 'walk' | 'strength' | 'cross'
  durationMin: number | null
  distanceKm: number | null
  avgHr: number | null
  kcal: number | null
  activeKcal: number | null
  aerobicTE: number | null
  anaerobicTE: number | null
  trainingLoad: number | null
  sweatMl: number | null
  zoneMin: (number | null)[] | null
}

export interface Settings {
  key: 'garmin'
  serverUrl: string
  appSecret: string
  /** Garmin tokens (base64). Rotated by the server; never leaves the phone except to our relay. */
  tokens: string
  lastSyncDate?: string
  lastSyncAt?: number
  lastError?: string
  /** Old versions queued weigh-ins for Garmin; cleared on the next sync. */
  pendingWeights?: { date: string; kg: number }[]
}

export type Sex = 'female' | 'male'

export interface Profile {
  id: 'me'
  sex: Sex
  birthDate: string
  heightCm: number
  bodyFatPct?: number
  /** 0..3: daily activity without workouts. Replaced by Garmin data in phase 2. */
  activityLevel: number
  /** Target weekly loss, % of body weight. Capped by config. 0 = maintain. */
  goalRatePct: number
}

export interface WeightEntry {
  id?: number
  date: string
  kg: number
}

export interface DailyTargets {
  date: string
  computedAt: number
  kcal: number
  protein: number
  carbs: number
  fat: number
  fiber: number
  iron: number
  calcium: number
  waterMl: number
  // Explanation / weekly bookkeeping
  trendKg: number
  load: number
  bmr: number
  neat: number
  exerciseNet: number
  plannedExpenditure: number
  deficit: number
  weeklyAdjustment: number
  eaFloorApplied: boolean
  estimated: boolean
  notes: string[]
}

export interface Recommendation {
  when: 'before' | 'during' | 'after' | 'tomorrow' | 'day'
  title: string
  text: string
  source: string
}
