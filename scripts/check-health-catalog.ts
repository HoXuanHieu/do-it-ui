// Self-check for the health suggestion rules. Run: node scripts/check-health-catalog.ts (Node 22.18+ strips types).
import assert from 'node:assert/strict'
import { bodyStats, DISHES, suggestMenu } from '../src/features/health/catalog.ts'
import type { HealthProfileDto } from '../src/features/health/api.ts'

const shares = [
  { value: 'Breakfast', share: 0.25 },
  { value: 'Lunch', share: 0.35 },
  { value: 'Dinner', share: 0.3 },
  { value: 'Snack', share: 0.1 },
] as const

// Menu lands near the target and never serves high-GI dishes to diabetics.
for (let day = 0; day < 14; day++) {
  const menu = suggestMenu(2000, ['Diabetes'], day, [...shares])
  const total = menu.reduce((s, m) => s + m.kcal, 0)
  assert.ok(Math.abs(total - 2000) <= 400, `menu total ${total} far from 2000`)
  assert.ok(menu.every((m) => !m.dish.highGi && m.dish.meals.includes(m.meal)))
}
assert.ok(DISHES.length > 0)

// Body composition: Deurenberg from BMI, RFM from waist, measured value wins.
const man = { sex: 'Male', birthDate: '1996-01-01', heightCm: 175 } as HealthProfileDto
const m = { id: '', date: '2026-01-01', weightKg: 70, heightCm: null, bodyFatPercent: null, waistCm: null }
const est = bodyStats(man, m)
assert.equal(Math.round(est.bmi * 10) / 10, 22.9)
assert.equal(est.bmiCategory, 'Normal')
assert.equal(est.fatSource, 'bmi')
assert.equal(Math.round(est.fat * 10) / 10, 18.1) // 1.2×22.86 + 0.23×30 − 10.8 − 5.4
assert.equal(est.fatLevel, 'Average')
const rfm = bodyStats(man, { ...m, waistCm: 85 })
assert.equal(rfm.fatSource, 'waist')
assert.equal(Math.round(rfm.fat * 10) / 10, 22.8) // 64 − 20×175/85
assert.ok(rfm.whtr! < 0.5)
const woman = bodyStats({ ...man, sex: 'Female' }, { ...m, bodyFatPercent: 30 })
assert.deepEqual([woman.fat, woman.fatSource, woman.fatLevel, woman.fatKg], [30, 'measured', 'Average', 21])

console.log('health catalog: OK')
