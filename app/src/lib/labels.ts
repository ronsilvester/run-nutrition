import type { MealSlot, WorkoutType } from '../types'

export const WORKOUT_LABEL: Record<WorkoutType, string> = {
  easy: 'ריצה קלה', tempo: 'טמפו', intervals: 'אינטרוולים', long: 'לונג', race: 'תחרות', strength: 'כוח', cross: 'אימון משלים', rest: 'מנוחה',
}
export const WORKOUT_TYPES = Object.keys(WORKOUT_LABEL) as WorkoutType[]

export const SLOT_LABEL: Record<MealSlot, string> = {
  breakfast: 'בוקר', snack: 'ביניים', lunch: 'צהריים', preWorkout: 'לפני אימון', postWorkout: 'אחרי אימון', dinner: 'ערב',
}
export const SLOTS = Object.keys(SLOT_LABEL) as MealSlot[]

/** Guess the meal by the clock. */
export function slotByTime(d = new Date()): MealSlot {
  const h = d.getHours()
  if (h < 10) return 'breakfast'
  if (h < 12) return 'snack'
  if (h < 15) return 'lunch'
  if (h < 18) return 'snack'
  return 'dinner'
}

export const ACTIVITY_LABELS = ['יושבנית (עבודה משרדית, מעט הליכה)', 'מעט פעילה (~6–8 אלף צעדים)', 'פעילה (~10 אלף צעדים)', 'פעילה מאוד (עבודה פיזית / 14 אלף+)']

/** Starting categories for recurring meals; more can be typed in. */
export const MEAL_CATEGORIES = ['בוקר', 'ביניים', 'צהריים', 'ערב', 'לפני אימון', 'אחרי אימון']
