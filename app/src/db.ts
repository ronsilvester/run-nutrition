import Dexie, { type EntityTable } from 'dexie'
import type {
  Category, DailyTargets, FoodEntry, GarminActivity, GarminDay, MealTemplate, Pot, Product, Profile, Settings, WaterEntry, WeightEntry, Workout,
} from './types'
import { SLOT_LABEL } from './lib/labels'

export const db = new Dexie('fuel') as Dexie & {
  profile: EntityTable<Profile, 'id'>
  weights: EntityTable<WeightEntry, 'id'>
  categories: EntityTable<Category, 'id'>
  products: EntityTable<Product, 'id'>
  templates: EntityTable<MealTemplate, 'id'>
  food: EntityTable<FoodEntry, 'id'>
  water: EntityTable<WaterEntry, 'id'>
  workouts: EntityTable<Workout, 'id'>
  targets: EntityTable<DailyTargets, 'date'>
  garminDaily: EntityTable<GarminDay, 'date'>
  garminActivities: EntityTable<GarminActivity, 'id'>
  settings: EntityTable<Settings, 'key'>
  pots: EntityTable<Pot, 'id'>
}

db.version(1).stores({
  profile: 'id',
  weights: '++id, &date',
  categories: '++id, order',
  products: '++id, categoryId, barcode, name, lastUsed',
  templates: '++id',
  food: '++id, date, slot',
  water: '++id, date',
  workouts: '++id, date',
  targets: 'date',
  garminDaily: 'date',
  garminActivities: 'id, date',
})

db.version(2).stores({
  workouts: '++id, date, garminActivityId',
  settings: 'key',
})

db.version(3).stores({}).upgrade(async (tx) => {
  await tx.table('templates').toCollection().modify((t: MealTemplate) => {
    if (!t.category) t.category = (t.slot && SLOT_LABEL[t.slot]) || 'אחר'
  })
})

export const RECIPE_CATEGORY = 'סירים'
const DEFAULT_CATEGORIES = ['מוצרי חלב', 'לחמים ודגנים', 'חלבונים', 'פירות וירקות', 'נשנושים', 'ממרחים ורטבים', 'אוכל בחוץ', RECIPE_CATEGORY, 'תוספי ספורט', 'שתייה', 'אלכוהול', 'אחר']
const ADDED_IN_V4 = ['נשנושים', 'ממרחים ורטבים', 'אוכל בחוץ', RECIPE_CATEGORY, 'אלכוהול']

// v4: pots for weighing cooked food; more product categories (existing ones and their products stay as they are).
db.version(4).stores({ pots: '++id' }).upgrade(async (tx) => {
  const cats = await tx.table('categories').toArray() as Category[]
  const have = new Set(cats.map((c) => c.name))
  let order = Math.max(0, ...cats.map((c) => c.order))
  const add = ADDED_IN_V4.filter((n) => !have.has(n)).map((name) => ({ name, order: ++order }))
  if (add.length) await tx.table('categories').bulkAdd(add)
  const other = cats.find((c) => c.name === 'אחר')
  if (other?.id != null) await tx.table('categories').update(other.id, { order: ++order }) // "other" stays last
})

/** The category recipes are saved in; created if it was deleted. */
export async function recipeCategoryId(): Promise<number> {
  const c = await db.categories.filter((x) => x.name === RECIPE_CATEGORY).first()
  if (c?.id != null) return c.id
  const all = await db.categories.toArray()
  return db.categories.add({ name: RECIPE_CATEGORY, order: Math.max(0, ...all.map((x) => x.order)) + 1 }) as Promise<number>
}

db.on('populate', async (tx) => {
  await tx.table('categories').bulkAdd(DEFAULT_CATEGORIES.map((name, order) => ({ name, order })))
})
