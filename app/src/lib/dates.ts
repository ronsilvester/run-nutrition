/** Dates are local calendar days as 'YYYY-MM-DD'. */
export function iso(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function parse(date: string): Date {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export const today = () => iso(new Date())

export function addDays(date: string, n: number): string {
  const d = parse(date)
  d.setDate(d.getDate() + n)
  return iso(d)
}

export function diffDays(a: string, b: string): number {
  return Math.round((parse(a).getTime() - parse(b).getTime()) / 86400000)
}

/** Week starts on Sunday. */
export function weekStart(date: string): string {
  return addDays(date, -parse(date).getDay())
}

export function weekDays(date: string): string[] {
  const s = weekStart(date)
  return Array.from({ length: 7 }, (_, i) => addDays(s, i))
}

export function ageYears(birthDate: string, on: string): number {
  const b = parse(birthDate), d = parse(on)
  let age = d.getFullYear() - b.getFullYear()
  if (d.getMonth() < b.getMonth() || (d.getMonth() === b.getMonth() && d.getDate() < b.getDate())) age--
  return age
}

const DAY_NAMES = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת']
export const dayName = (date: string) => DAY_NAMES[parse(date).getDay()]

export function label(date: string): string {
  const t = today()
  if (date === t) return 'היום'
  if (date === addDays(t, -1)) return 'אתמול'
  if (date === addDays(t, 1)) return 'מחר'
  const d = parse(date)
  return `יום ${dayName(date)} ${d.getDate()}/${d.getMonth() + 1}`
}
