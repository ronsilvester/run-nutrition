import type { Nutrients, Product } from '../types'

/** Open Food Facts: public, read-only, CORS-enabled. */
const BASE = 'https://world.openfoodfacts.org'
const FIELDS = 'code,product_name,product_name_he,brands,nutriments,serving_quantity'

interface OffProduct {
  code?: string
  product_name?: string
  product_name_he?: string
  brands?: string | string[]
  serving_quantity?: number | string
  nutriments?: Record<string, number | string | undefined>
}

export type ProductDraft = Omit<Product, 'id' | 'categoryId'> & { categoryId?: number }

const num = (v: unknown): number | null => {
  const n = typeof v === 'string' ? parseFloat(v) : typeof v === 'number' ? v : NaN
  return Number.isFinite(n) ? n : null
}

function toNutrients(n: OffProduct['nutriments'] = {}): Nutrients {
  const kcal = num(n['energy-kcal_100g']) ?? (num(n['energy_100g']) != null ? num(n['energy_100g'])! / 4.184 : 0)
  const mg = (k: string) => (num(n[k]) != null ? Math.round(num(n[k])! * 1000 * 10) / 10 : null) // OFF stores g
  return {
    kcal: Math.round(kcal),
    protein: num(n['proteins_100g']) ?? 0,
    carbs: num(n['carbohydrates_100g']) ?? 0,
    fat: num(n['fat_100g']) ?? 0,
    fiber: num(n['fiber_100g']),
    iron: mg('iron_100g'),
    calcium: mg('calcium_100g'),
  }
}

function firstBrand(b: OffProduct['brands']): string | undefined {
  const first = (Array.isArray(b) ? b[0] : b?.split(',')[0])?.trim()
  return first?.replace(/^[a-z]{2}:/, '') || undefined
}

function toDraft(p: OffProduct): ProductDraft {
  const serving = num(p.serving_quantity)
  return {
    name: p.product_name_he || p.product_name || 'ללא שם',
    brand: firstBrand(p.brands),
    barcode: p.code,
    source: 'off',
    per100: toNutrients(p.nutriments),
    units: serving ? [{ name: 'מנה', grams: serving }] : [],
  }
}

export async function offByBarcode(code: string): Promise<ProductDraft | null> {
  const res = await fetch(`${BASE}/api/v2/product/${encodeURIComponent(code)}.json?fields=${FIELDS}`)
  if (!res.ok) return null
  const json = await res.json()
  return json.status === 1 && json.product ? toDraft({ code, ...json.product }) : null
}

/** Search via the Open Food Facts search service (the legacy /cgi/search.pl endpoint is often unavailable). */
export async function offSearch(query: string): Promise<ProductDraft[]> {
  const url = `https://search.openfoodfacts.org/search?q=${encodeURIComponent(query)}&page_size=25&fields=${FIELDS}`
  const res = await fetch(url)
  if (!res.ok) throw new Error(`OFF ${res.status}`)
  const json = await res.json()
  return ((json.hits as OffProduct[]) ?? []).filter((p) => p.product_name || p.product_name_he).map(toDraft)
}
