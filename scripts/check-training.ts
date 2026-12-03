// Self-check for the training plan generator. Run: node scripts/check-training.ts (Node 22.18+ strips types).
import assert from 'node:assert/strict'
import { byKey, generatePlan, itemKcal, LIBRARY, maxLevel, suitable, sumMinutes, type PlanAnswers } from '../src/features/training/library.ts'

const base: PlanAnswers = {
  goal: 'LoseFat', level: 'Intermediate', place: 'Home', hasDumbbells: false, weekdays: [0, 2, 4], minutes: 30, conditions: [], age: 30,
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
    const a = { ...base, goal, conditions: ['JointPain', 'BackPain'] as PlanAnswers['conditions'] }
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
    const gym = generatePlan({ ...base, goal: 'BuildMuscle', level, place: 'Gym', weekdays: [1, 3, 5], minutes: 45 }, 'vi', seed)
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
const ul = generatePlan({ ...base, goal: 'BuildMuscle', place: 'Gym', weekdays: [1, 4], conditions: ['BackPain'] }, 'en')
assert.deepEqual(ul.map((d) => d.title), ['Upper body', 'Lower body'])
assert.ok(ul.every((d) => d.items.every((i) => !byKey(i.key)!.avoid.includes('BackPain'))))
// Home without equipment never gets gym or dumbbell exercises, but still trains the back.
const home = generatePlan({ ...base, goal: 'General', weekdays: [0] }, 'vi')[0]
assert.ok(home.items.every((i) => byKey(i.key)!.equipment === 'none'))
assert.ok(home.items.some((i) => byKey(i.key)!.group === 'back'))

console.log('training generator: OK')
