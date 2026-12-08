// Self-check for the training plan generator. Run: node scripts/check-training.ts (Node 22.18+ strips types).
import assert from 'node:assert/strict'
import { byKey, dayFocuses, fitScore, goalScore, shapeScore, withFocus, doseGoal, generatePlan, itemKcal, LIBRARY, maxLevel, maleShapeArt, SHAPES_BY_SEX, suitable, sumMinutes, type PlanAnswers } from '../src/features/training/library.ts'

const base: PlanAnswers = {
  goals: ['LoseFat'], shape: 'Hourglass', level: 'Intermediate', place: 'Home', hasDumbbells: false, weekdays: [0, 2, 4], minutes: 30, conditions: [], age: 30,
}

// Library is complete and consistent.
assert.equal(new Set(LIBRARY.map((e) => e.key)).size, LIBRARY.length, 'duplicate keys')
for (const e of LIBRARY) {
  assert.ok(e.steps.vi.length >= 3 && e.steps.vi.length === e.steps.en.length, `${e.key}: steps`)
  assert.ok(e.reps || e.seconds, `${e.key}: dose`)
  assert.ok(e.source.startsWith('https://'), `${e.key}: source`)
}

// kcal = MET × kg × h over the whole exercise for strength: 3 × 12 squats (108 s) + 2 × 60 s rest at MET 5, 70 kg → 22.2.
assert.equal(itemKcal({ name: 'Squat', sets: 3, reps: 12, seconds: null, weightKg: null, met: 5, restSeconds: 60, key: 'squat', done: false }, 70), 22)
// interval cardio rests count at 1.5 MET: 3 × 40 s jacks at 7.7 + 2 × 40 s rest → 18 + 2.3.
assert.equal(itemKcal({ name: 'Jacks', sets: 3, reps: null, seconds: 40, weightKg: null, met: 7.7, restSeconds: 40, key: 'jumping-jacks', done: false }, 70), 20)

// Plan follows the chosen days, avoids unsafe or unavailable exercises, and lands near the session length.
for (const goal of ['LoseFat', 'BuildMuscle', 'Endurance', 'Flexibility', 'General'] as const) {
  for (const seed of [0, 1, 2]) {
    const a = { ...base, goals: [goal], conditions: ['JointPain', 'BackPain'] as PlanAnswers['conditions'] }
    const plan = generatePlan(a, 'vi', seed)
    assert.deepEqual(plan.map((d) => d.weekday), [0, 2, 4])
    for (const d of plan) {
      assert.ok(d.items.length >= 3, `${goal}/${d.title}: too few exercises`)
      const libs = d.items.map((i) => byKey(i.key)!)
      assert.ok(libs.every((e) => !e.avoid.includes('JointPain') && !e.avoid.includes('BackPain')), `${goal}: unsafe exercise`)
      assert.ok(libs.every((e) => e.equipment === 'none' && !(e.outdoor && e.key !== 'brisk-walk')), `${goal}: needs gym/outdoor`)
      const min = sumMinutes(d.items)
      assert.ok(min >= 15 && min <= 45, `${goal}/${d.title}: ${min} min for a 30-min session`)
    }
  }
}

// Heart condition or age 60+ caps intensity to gentle, whatever level was chosen.
assert.equal(maxLevel({ ...base, level: 'Advanced', conditions: ['HeartOrBloodPressure'] }), 1)
assert.equal(maxLevel({ ...base, level: 'Advanced', age: 65 }), 1)
assert.ok(suitable({ ...base, level: 'Advanced', age: 65 }).every((e) => e.level === 1))
assert.ok(suitable({ ...base, place: 'Gym' }).some((e) => e.equipment === 'dumbbell'))
assert.ok(generatePlan({ ...base, level: 'Beginner', conditions: ['HeartOrBloodPressure'] }, 'en').every((d) => d.items.length > 0))

// Muscle gain at a gym: Push/Pull/Legs built from machines and free weights, not bodyweight filler.
for (const level of ['Beginner', 'Intermediate', 'Advanced'] as const) {
  for (const seed of [0, 1]) {
    const gym = generatePlan({ ...base, goals: ['BuildMuscle'], level, place: 'Gym', weekdays: [1, 3, 5], minutes: 45 }, 'vi', seed)
    assert.deepEqual(gym.map((d) => d.title), ['Ngực – Vai – Tay sau', 'Lưng – Tay trước', 'Chân – Mông'])
    for (const d of gym) {
      const lifts = d.items.map((i) => byKey(i.key)!).filter((e) => e.focus === 'strength')
      assert.ok(lifts.length >= 4, `${level}/${d.title}: ${lifts.length} lifts`)
      assert.ok(lifts.filter((e) => e.equipment !== 'none').length >= lifts.length - 1, `${level}/${d.title}: too much bodyweight`)
      assert.equal(new Set(lifts.map((e) => e.key)).size, lifts.length, `${level}/${d.title}: repeated exercise`)
      const min = sumMinutes(d.items)
      assert.ok(min >= 30 && min <= 55, `${level}/${d.title}: ${min} min for a 45-min session`)
    }
  }
}
// Two strength days → upper / lower; heavy barbell work is off for back pain.
const ul = generatePlan({ ...base, goals: ['BuildMuscle'], place: 'Gym', weekdays: [1, 4], conditions: ['BackPain'] }, 'en')
assert.deepEqual(ul.map((d) => d.title), ['Upper body', 'Lower body'])
assert.ok(ul.every((d) => d.items.every((i) => !byKey(i.key)!.avoid.includes('BackPain'))))
// Home without equipment never gets gym or dumbbell exercises, but still trains the back.
const home = generatePlan({ ...base, goals: ['General'], weekdays: [0] }, 'vi')[0]
assert.ok(home.items.every((i) => byKey(i.key)!.equipment === 'none'))
assert.ok(home.items.some((i) => byKey(i.key)!.group === 'back'))

// Several goals mix their day types; 3+ days always hold 2 strength days (WHO), never the same type back to back when avoidable.
assert.deepEqual(dayFocuses(['BuildMuscle'], 'Trapezoid', 5).filter((f) => f === 'strength').length, 4)
assert.ok(dayFocuses(['LoseFat', 'BuildMuscle'], 'Hourglass', 4).includes('cardio'))
assert.ok(dayFocuses(['Flexibility', 'LoseFat'], 'Apple', 5).includes('flex'))
for (let n = 3; n <= 7; n++) for (const shape of ['Apple', 'InvertedTriangle'] as const) {
  const f = dayFocuses(['LoseFat', 'Endurance'], shape, n)
  assert.equal(f.length, n)
  assert.ok(f.filter((x) => x === 'strength').length >= 2, `${n} days: WHO strength`)
}
assert.deepEqual(dayFocuses(['General'], 'Hourglass', 3), ['strength', 'cardio', 'strength'])
assert.equal(doseGoal(['LoseFat', 'BuildMuscle'], 'Oval'), 'BuildMuscle')
assert.equal(doseGoal(['Flexibility'], 'Apple'), 'LoseFat')
assert.equal(doseGoal(['Flexibility'], 'Hourglass'), 'Flexibility')

// Shapes steer the muscle groups: inverted triangle trains glutes & legs most, pear back & shoulders most.
const groups = (a: PlanAnswers) => generatePlan(a, 'en').flatMap((d) => d.items.map((i) => byKey(i.key)!.group).filter(Boolean))
const count = (g: string[], x: string) => g.filter((y) => y === x).length
const curvy = groups({ ...base, shape: 'InvertedTriangle', goals: ['BuildMuscle'], weekdays: [0, 2, 4], minutes: 45 })
assert.ok(count(curvy, 'glutes') > count(curvy, 'chest') + count(curvy, 'biceps'), 'inverted triangle: glutes first')
const v = groups({ ...base, shape: 'Pear', goals: ['BuildMuscle'], place: 'Gym', weekdays: [0, 2, 4], minutes: 45 })
assert.ok(count(v, 'back') + count(v, 'shoulders') > count(v, 'legs') + count(v, 'glutes'), 'pear: back & shoulders first')
assert.deepEqual(generatePlan({ ...base, shape: 'InvertedTriangle', goals: ['BuildMuscle'], weekdays: [0, 2, 4] }, 'en').map((d) => d.title),
  ['Glutes & thighs', 'Upper body', 'Legs – Glutes'])

// Every session length from 15 to 90 min lands near its target, for every day type.
for (const minutes of [15, 20, 30, 45, 60, 75, 90]) for (const goals of [['BuildMuscle'], ['LoseFat', 'Flexibility'], ['Endurance', 'General']] as PlanAnswers['goals'][]) {
  for (const place of ['Home', 'Gym'] as const) {
    for (const d of generatePlan({ ...base, goals, place, minutes, weekdays: [0, 1, 2, 3, 4, 5, 6] }, 'en')) {
      const min = sumMinutes(d.items)
      assert.ok(min >= minutes * 0.6 && min <= minutes * 1.3, `${goals}/${place}/${d.title}: ${min} min for ${minutes}`)
      assert.ok(d.items.length <= 30)
    }
  }
}

// Shape cards: 5 per sex, female-only / male-only shapes stay apart; female cards use the image assets, male drawings
// keep absolute coordinates inside the 100 × 240 box (relative arc moves are skipped).
assert.deepEqual(SHAPES_BY_SEX.Female.filter((s) => SHAPES_BY_SEX.Male.includes(s)), ['InvertedTriangle', 'Rectangle'])
SHAPES_BY_SEX.Male.forEach((shape, i) => {
  for (const p of maleShapeArt(shape, i)) {
    const abs = p.d.split(/(?=[a-zA-Z])/).filter((c) => /^[MLCHVZ]/.test(c)).join(' ')
    const nums = abs.match(/-?\d+(\.\d+)?/g)?.map(Number) ?? []
    assert.ok(nums.every((n) => n >= 0 && n <= 240), `${shape}: out of box`)
  }
})
// The figure outlines differ (a triangle is wider at the hips than an inverted triangle).
assert.notEqual(maleShapeArt('Triangle')[3].d, maleShapeArt('InvertedTriangle')[3].d)

console.log('training generator: OK')

// Muscle focus: every strength session gets a slot for each chosen group; none chosen keeps the split as it was.
assert.deepEqual(withFocus(['legs', 'glutes', 'legs'], []), ['legs', 'glutes', 'legs'])
assert.deepEqual(withFocus(['legs', 'glutes', 'legs'], ['Arms']), ['legs', 'biceps', 'glutes', 'triceps', 'legs'])
for (const seed of [0, 1]) {
  const arms = generatePlan({ ...base, goals: ['BuildMuscle'], place: 'Gym', weekdays: [1, 3, 5], minutes: 45, muscleFocus: ['Arms'] }, 'vi', seed)
  for (const d of arms.filter((x) => x.items.some((i) => byKey(i.key)?.focus === 'strength'))) {
    assert.ok(d.items.some((i) => ['biceps', 'triceps'].includes(byKey(i.key)?.group ?? '')), `${d.title}: no arm exercise`)
  }
  const abs = generatePlan({ ...base, muscleFocus: ['Abs'] }, 'vi', seed)
  const plain = generatePlan(base, 'vi', seed)
  const cores = (p: typeof abs) => p.flatMap((d) => d.items).filter((i) => byKey(i.key)?.focus === 'core').length
  assert.ok(cores(abs) > cores(plain), 'Abs focus adds core work')
}

// Scores: goal and shape steer the choice within a day type.
assert.equal(goalScore(byKey('childs-pose')!, 'BuildMuscle'), 0)
assert.equal(goalScore(byKey('burpee')!, 'LoseFat'), 3)
assert.ok(shapeScore(byKey('marching')!, 'Apple') > shapeScore(byKey('jumping-jacks')!, 'Apple'), 'apple: low impact first')
assert.ok(fitScore({ goals: ['BuildMuscle'], shape: 'Rectangle' }, byKey('hip-thrust')!) > fitScore({ goals: ['BuildMuscle'], shape: 'Rectangle' }, byKey('leg-extension')!))
// Apple + fat loss at home: the first cardio day is all low impact; two cardio days in a week differ.
const appleWeek = generatePlan({ ...base, shape: 'Apple', weekdays: [0, 1, 2, 3, 4], minutes: 45 }, 'en')
const cardioDays = appleWeek.filter((d) => d.items.some((i) => byKey(i.key)?.focus === 'cardio' && !byKey(i.key)?.continuous))
assert.ok(cardioDays[0].items.every((i) => !byKey(i.key)!.avoid.includes('JointPain')), 'apple: low-impact cardio')
assert.notDeepEqual(cardioDays[0].items.map((i) => i.key), cardioDays[1].items.map((i) => i.key), 'cardio days repeat')
console.log('training scores: OK')
