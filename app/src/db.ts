import Dexie, { type EntityTable, type Transaction } from 'dexie'
import type {
  Category, DailyTargets, FoodEntry, GarminActivity, GarminDay, MealTemplate, Pot, Product, Profile, Settings, WaterEntry, WeightEntry, Workout,
} from './types'
import { SLOT_LABEL } from './lib/labels'
import { fromPerUnit } from './lib/recipe'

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

/**
 * One serving of non-starchy vegetables (½ cup cooked or 1 cup raw): 25 kcal, 5 g carbs, 2 g protein, no fat
 * (Academy of Nutrition and Dietetics / ADA food lists). Fiber ≈ 2 g is a typical value, not from the list.
 * For quick logging of salads and cooked vegetables without weighing; oil is logged separately.
 */
export const VEG_PORTION = 'מנת ירקות'
async function seedVegPortion(tx: Transaction) {
  const products = tx.table('products')
  if (await products.filter((p: Product) => p.name === VEG_PORTION).count()) return
  const cats = tx.table('categories')
  let cat = await cats.filter((c: Category) => c.name === 'פירות וירקות').first() as Category | undefined
  if (!cat) {
    const all = await cats.toArray() as Category[]
    cat = { name: 'פירות וירקות', order: 0, id: await cats.add({ name: 'פירות וירקות', order: Math.max(0, ...all.map((x) => x.order)) + 1 }) as number }
  }
  await products.add({
    name: VEG_PORTION, categoryId: cat.id!, source: 'manual',
    ...fromPerUnit({ kcal: 25, protein: 2, carbs: 5, fat: 0, fiber: 2, iron: null, calcium: null }, 'מנה', undefined),
  } satisfies Product)
}

// v5: a ready "vegetable serving" product for one-tap logging.
db.version(5).stores({}).upgrade(seedVegPortion)

/** The category recipes are saved in; created if it was deleted. */
export async function recipeCategoryId(): Promise<number> {
  const c = await db.categories.filter((x) => x.name === RECIPE_CATEGORY).first()
  if (c?.id != null) return c.id
  const all = await db.categories.toArray()
  return db.categories.add({ name: RECIPE_CATEGORY, order: Math.max(0, ...all.map((x) => x.order)) + 1 }) as Promise<number>
}

db.on('populate', async (tx) => {
  await tx.table('categories').bulkAdd(DEFAULT_CATEGORIES.map((name, order) => ({ name, order })))
  await seedVegPortion(tx)
})
