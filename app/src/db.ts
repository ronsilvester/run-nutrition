import Dexie, { type EntityTable } from 'dexie'
import type {
  Category, DailyTargets, FoodEntry, GarminActivity, GarminDay, MealTemplate, Product, Profile, Settings, WaterEntry, WeightEntry, Workout,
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

const DEFAULT_CATEGORIES = ['מוצרי חלב', 'לחמים ודגנים', 'חלבונים', 'פירות וירקות', 'תוספי ספורט', 'שתייה', 'אחר']

db.on('populate', async (tx) => {
  await tx.table('categories').bulkAdd(DEFAULT_CATEGORIES.map((name, order) => ({ name, order })))
})
