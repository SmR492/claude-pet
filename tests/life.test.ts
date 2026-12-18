import { expect, test } from 'claude-code/testing'

import { FIGURES } from '../hooks/figures'
import {
  FRAME_MS,
  MEAL_GAP_MS,
  ROUND_AFTER_GLAD_MS,
  ROUND_AFTER_MS,
  RUB_TIMEOUT_MS,
  born,
  dragged,
  fieldPropsOf,
  forgetAll,
  memo,
  picturesMade,
  pressed,
  released,
  rowsOf,
  ticked,
} from '../hooks/life'
import type { FieldProps, Life } from '../hooks/life'
import { backIn, mealIn, roundIn } from '../hooks/moves'
import type { Step } from '../hooks/moves'
import { roomOf } from '../hooks/room'
import { STAR_STEPS, eggAt, roomAt, signed, starred, strokedAt, strokedBase, withHearts } from '../hooks/scene'
import { letGoOf, strokeOf } from '../hooks/stroke'
import type { Heart } from '../hooks/stroke'

test('memo computes a picture once per key', async () => {
  let made = 0
  const make = () => {
    made++

    return ['a', 'b']
  }

  const first = memo('once', make)
  const second = memo('once', make)

  expect(made).toBe(1)
  expect(second).toBe(first)
  expect(memo('other', () => ['c'])).toEqual(['c'])
})

test('memo holds at most 600 pictures; the oldest go first', async () => {
  let made = 0

  // Other tests of this file leave pictures behind: push them out first.
  for (let n = 0; n < 600; n++) {
    memo(`flush ${n}`, () => ['w'])
  }

  memo('oldest', () => {
    made++

    return ['x']
  })

  for (let n = 0; n < 599; n++) {
    memo(`fill ${n}`, () => ['y'])
  }

  // 600 held, the oldest still among them.
  memo('oldest', () => {
    made++

    return ['x']
  })
  expect(made).toBe(1)

  // The 601st key pushes the first one out.
  memo('one more', () => ['z'])
  memo('oldest', () => {
    made++

    return ['x']
  })
  expect(made).toBe(2)
})

const field = (over: Partial<FieldProps> = {}): FieldProps => ({
  animal: 'katze', isEgg: false, mood: 'normal', cols: 20, rows: 9, sign: '', meals: 0, stars: 0, strokes: 0, ...over,
})
const run = (life: Life, props: FieldProps, ticks: number, isMoving = true): Life => {
  for (let n = 0; n < ticks; n++) life = ticked(life, props, isMoving)
  return life
}
const TICKS = (ms: number): number => Math.round(ms / FRAME_MS)

const ROOM = roomOf(20, 9)
const CAT = FIGURES.katze
/** The cat on its seat at `tick`, as rule 1 draws it. */
const seatedAt = (tick: number, mood: FieldProps['mood'] = 'normal', room = ROOM, art = CAT): string[] =>
  roomAt(art, [{ isSitting: true, at: tick, actors: [] }], mood, 0, room)
/** A round of the cat started on a glad field: its life on the round's picture `at`. */
const onRound = (at: number): Life => {
  const glad = field({ mood: 'froh' })

  return run(born(glad), glad, TICKS(ROUND_AFTER_GLAD_MS) + at)
}

test('sitting, it shows its rest pictures with the running tick and the sign beside it', async () => {
  const props = field({ sign: 'zZ' })
  let life = born(props)

  expect(rowsOf(life, props)).toEqual(signed(seatedAt(0), 'zZ', ROOM))

  for (let tick = 1; tick <= 40; tick++) {
    life = ticked(life, props, true)
    expect(rowsOf(life, props)).toEqual(signed(seatedAt(tick), 'zZ', ROOM))
  }
})

// Each of these runs hundreds of ticks and computes a round ahead.
test('a round starts after sixty seconds of sitting, after forty when it is glad, and never when it is hungry', { timeoutMs: 60000 }, async () => {
  const props = field()
  expect(run(born(props), props, TICKS(ROUND_AFTER_MS) - 1).mode).toBe('sit')
  expect(run(born(props), props, TICKS(ROUND_AFTER_MS)).mode).toBe('round')
  const glad = field({ mood: 'froh' })
  expect(run(born(glad), glad, TICKS(ROUND_AFTER_GLAD_MS)).mode).toBe('round')
  for (const mood of ['hungrig', 'traurig', 'muede', 'krank', 'schlaf'] as const) {
    const still = field({ mood })
    expect(run(born(still), still, TICKS(ROUND_AFTER_MS) * 2).mode).toBe('sit')
  }
})

// Runs three rounds' worth of waiting.
test('a round plays roundIn without rest from its first picture, and the wait begins anew after a round, a meal and a unit', { timeoutMs: 60000 }, async () => {
  const glad = field({ mood: 'froh' })
  const wait = TICKS(ROUND_AFTER_GLAD_MS)
  const steps = roundIn('katze', ROOM, 0)
  let life = run(born(glad), glad, wait)

  expect(life.mode).toBe('round')
  expect(rowsOf(life, glad)).toEqual(roomAt(CAT, steps, 'froh', 0, ROOM))
  life = run(life, glad, steps.length - 1)
  expect(life.mode).toBe('round')
  expect(rowsOf(life, glad)).toEqual(roomAt(CAT, steps, 'froh', steps.length - 1, ROOM))
  life = ticked(life, glad, true)
  expect(life.mode).toBe('sit')
  expect(run(life, glad, wait - 1).mode).toBe('sit')
  expect(run(life, glad, wait).mode).toBe('round')

  let petted = run(born(glad), glad, wait - 5)
  petted = run(released(pressed(petted, glad, 6, 7).life, glad), glad, strokeOf('froh').length)
  expect(petted.mode).toBe('sit')
  expect(run(petted, glad, wait - 1).mode).toBe('sit')
  expect(run(petted, glad, wait).mode).toBe('round')

  const fed = field({ mood: 'froh', meals: 1 })
  let eaten = ticked(run(born(glad), glad, wait - 5), fed, true)
  expect(eaten.mode).toBe('meal')
  eaten = run(eaten, fed, mealIn('katze', ROOM).length)
  expect(eaten.mode).toBe('sit')
  expect(run(eaten, fed, wait - 1).mode).toBe('sit')
  expect(run(eaten, fed, wait).mode).toBe('round')
})

// Sits through the whole wait of an animal no other test uses.
test('sitting, it computes the coming round ahead, one picture a tick at most, and the round then computes none', { timeoutMs: 60000 }, async () => {
  const props = field({ animal: 'drache' })
  let life = born(props)
  let most = 0

  for (let n = 0; n < TICKS(ROUND_AFTER_MS) - 1; n++) {
    const before = picturesMade()
    life = ticked(life, props, true)
    rowsOf(life, props)
    most = Math.max(most, picturesMade() - before)
  }

  expect(most).toBe(1)

  const before = picturesMade()
  life = ticked(life, props, true)
  expect(life.mode).toBe('round')

  while (life.mode === 'round') {
    rowsOf(life, props)
    life = ticked(life, props, true)
  }

  expect(picturesMade()).toBe(before)
})

// Eats twice and waits out the gap between.
test('a meal begins on the tick its counter rises while it sits, not within sixty seconds of the last, not while it sleeps on, and after a round', { timeoutMs: 60000 }, async () => {
  const hungry = field({ mood: 'hungrig' })
  const steps = mealIn('katze', ROOM)
  const fed = (meals: number, over: Partial<FieldProps> = {}) => field({ mood: 'hungrig', meals, ...over })
  let life = ticked(run(born(hungry), hungry, 3), fed(1), true)

  expect(life.mode).toBe('meal')
  expect(rowsOf(life, fed(1))).toEqual(roomAt(CAT, steps, 'hungrig', 0, ROOM))
  life = run(life, fed(1), steps.length)
  expect(life.mode).toBe('sit')

  // Fed again one tick short of the gap: it stays seated, and that meal is not kept for later.
  life = ticked(run(life, fed(1), TICKS(MEAL_GAP_MS) - 2), fed(2), true)
  expect(life.mode).toBe('sit')
  life = run(life, fed(2), 5)
  expect(life.mode).toBe('sit')
  expect(ticked(life, fed(3), true).mode).toBe('meal')

  // Asleep on the tick before and on this one: it does not eat.
  const asleep = field({ mood: 'schlaf' })
  expect(ticked(run(born(asleep), asleep, 3), field({ mood: 'schlaf', meals: 1 }), true).mode).toBe('sit')

  // Fed on its round: the meal follows the round.
  const glad = field({ mood: 'froh', meals: 1 })
  let rounding = ticked(onRound(3), glad, true)

  expect(rounding.mode).toBe('round')

  while (rounding.mode === 'round') {
    rounding = ticked(rounding, glad, true)
  }

  expect(rounding.mode).toBe('meal')
  expect(rowsOf(rounding, glad)).toEqual(roomAt(CAT, steps, 'froh', 0, ROOM))
})

test('the meal that fills it is eaten to its end, then it sleeps', async () => {
  const awake = field()
  const full = field({ meals: 1, mood: 'schlaf' })
  let life = run(born(awake), awake, 3)
  life = ticked(life, full, true)
  expect(life.mode).toBe('meal')
  life = run(life, full, mealIn('katze', roomOf(20, 9)).length + 1)
  expect(life.mode).toBe('sit')
  expect(rowsOf(life, full).join('')).toMatch(/=-\.-=/)
})

// Steps four lives through the whole rise of the stars, each with and without them.
test('stars rise over the picture whatever it does: a step every three ticks, STAR_STEPS steps', { timeoutMs: 60000 }, async () => {
  const pairs: [Life, FieldProps][] = [
    [run(born(field()), field(), 5), field()],
    [onRound(10), field({ mood: 'froh' })],
    [released(pressed(born(field()), field(), 6, 7).life, field()), field()],
    [born(field({ isEgg: true })), field({ isEgg: true })],
  ]

  for (const [start, props] of pairs) {
    const starry = { ...props, stars: 1 }
    let [calm, lit] = [ticked(start, props, true), ticked(start, starry, true)]

    for (let n = 0; n < STAR_STEPS * 3 + 3; n++) {
      expect(lit.mode).toBe(calm.mode)
      expect(rowsOf(lit, starry)).toEqual(starred(rowsOf(calm, props), Math.floor(n / 3), ROOM))
      ;[calm, lit] = [ticked(calm, props, true), ticked(lit, starry, true)]
    }

    expect(rowsOf(lit, starry)).toEqual(rowsOf(calm, props))
  }
})

test('a click strokes once: the life counts it when the button goes down, and not again while the unit plays', async () => {
  const props = field()
  const down = pressed(born(props), props, 6, 7)
  expect(down.isStroke).toBe(true)
  let life = released(down.life, props)
  expect(life.mode).toBe('unit')
  expect(pressed(life, props, 6, 7).isStroke).toBe(false)
  const frames = strokeOf('normal').length
  expect(run(life, props, frames - 1).mode).toBe('unit')
  expect(run(life, props, frames + 1).mode).toBe('sit')
})

test('a click beside the figure does nothing', async () => {
  const props = field()
  const life = run(born(props), props, 2)

  for (const [x, y] of [[1, 7], [13, 7], [6, 3], [18, 8]] as const) {
    const out = pressed(life, props, x, y)

    expect(out.isStroke).toBe(false)
    expect(out.life).toEqual(life)
  }
})

test('a unit plays strokeOf frame by frame; each heart it gives lives 2 * rows + 2 ticks, past the end of the unit', async () => {
  const props = field()
  const frames = strokeOf('normal')
  const span = 2 * 9 + 2
  const heartsAt = (k: number): Heart[] =>
    frames.flatMap((frame, i) => (frame.born !== undefined && i <= k && k - i < span ? [{ age: k - i, at: frame.born }] : []))
  let life = released(pressed(run(born(props), props, 2), props, 6, 7).life, props)

  expect(frames.some(frame => frame.born !== undefined)).toBe(true)

  for (let k = 0; k < frames.length + span; k++) {
    const expected =
      k < frames.length ? strokedAt(CAT, 'katze', 'normal', frames[k]!, heartsAt(k), ROOM) : withHearts(seatedAt(2 + k), heartsAt(k), CAT, ROOM)

    expect(rowsOf(life, props)).toEqual(expected)
    life = ticked(life, props, true)
  }

  expect(life.mode).toBe('sit')
  expect(rowsOf(life, props).join('')).not.toMatch('♥')
})

test('rubbing: the hand follows the pointer, the press rises, a heart comes for every 1.5 the hand goes, and letting go plays letGoOf', async () => {
  const props = field()
  const down = pressed(run(born(props), props, 1), props, 7, 8)
  const touch = (press: number, hand: number, beat: number) => ({ press, hand, beat, isLight: false, isGlad: true })
  let life = down.life

  expect(down.isStroke).toBe(true)
  expect(life.mode).toBe('rub')

  // 7 is the middle of the figure; 12.5 is its right edge, 1.5 its left.
  life = ticked(dragged(life, props, 12.5), props, true)
  expect(rowsOf(life, props)).toEqual(strokedAt(CAT, 'katze', 'normal', touch(0.5, 1, 1), [], ROOM))
  life = ticked(dragged(life, props, 1.5), props, true)
  expect(rowsOf(life, props)).toEqual(strokedAt(CAT, 'katze', 'normal', touch(1, -1, 2), [{ age: 0, at: 3 }], ROOM))
  life = ticked(dragged(dragged(life, props, 12.5), props, 1.5), props, true)
  expect(rowsOf(life, props)).toEqual(strokedAt(CAT, 'katze', 'normal', touch(1, -1, 3), [{ age: 1, at: 3 }, { age: 0, at: 8 }], ROOM))

  // 9.75 puts the hand at 0.5.
  life = released(dragged(life, props, 9.75), props)
  expect(life.mode).toBe('ease')

  const after = letGoOf('normal', 0.5, 4)

  for (let k = 0; k < after.length; k++) {
    expect(rowsOf(life, props)).toEqual(strokedAt(CAT, 'katze', 'normal', after[k]!, [{ age: k + 1, at: 3 }, { age: k, at: 8 }], ROOM))
    life = ticked(life, props, true)
  }

  expect(life.mode).toBe('sit')
})

test('rubbing a tired animal gives one heart at most, a sleeping one none, and presses it lightly', async () => {
  for (const mood of ['muede', 'schlaf'] as const) {
    const props = field({ mood })
    let life = pressed(born(props), props, 7, 8).life

    for (let n = 0; n < 6; n++) {
      life = ticked(dragged(dragged(life, props, 12.5), props, 1.5), props, true)
    }

    const hearts = mood === 'muede' ? [{ age: 5, at: 3 }] : []
    const press = mood === 'schlaf' ? 0.45 : 1

    expect(rowsOf(life, props)).toEqual(strokedAt(CAT, 'katze', mood, { press, hand: -1, beat: 6, isLight: true, isGlad: mood !== 'schlaf' }, hearts, ROOM))
  }
})

test('a button held without a move for three seconds lets go as if it came up', async () => {
  const props = field()
  const quiet = TICKS(RUB_TIMEOUT_MS)
  let held = pressed(born(props), props, 7, 8).life

  held = run(held, props, quiet - 1)
  expect(held.mode).toBe('rub')
  expect(ticked(held, props, true).mode).toBe('unit')

  let rubbed = dragged(ticked(pressed(born(props), props, 7, 8).life, props, true), props, 12.5)

  rubbed = run(rubbed, props, quiet - 1)
  expect(rubbed.mode).toBe('rub')
  expect(ticked(rubbed, props, true).mode).toBe('ease')
})

// Needs a round to break off.
test('pressing while it is petted, letting go, coming back or eating changes nothing and counts nothing', { timeoutMs: 60000 }, async () => {
  const props = field()
  const sat = run(born(props), props, 2)
  const rub = pressed(sat, props, 7, 8).life
  const lives: [Life, FieldProps, string][] = [
    [rub, props, 'rub'],
    [released(rub, props), props, 'unit'],
    [released(dragged(rub, props, 12.5), props), props, 'ease'],
    [ticked(sat, field({ meals: 1 }), true), field({ meals: 1 }), 'meal'],
    [pressed(onRound(20), field({ mood: 'froh' }), 0, 0).life, field({ mood: 'froh' }), 'back'],
  ]

  for (const [life, at, mode] of lives) {
    const out = pressed(life, at, 7, 8)

    expect(life.mode).toBe(mode)
    expect(out.isStroke).toBe(false)
    expect(out.life).toEqual(life)
  }
})

// Needs a round to break off.
test('on its round, a press anywhere brings it back by backIn, and the unit follows', { timeoutMs: 60000 }, async () => {
  const glad = field({ mood: 'froh' })
  const way = backIn('katze', ROOM, roundIn('katze', ROOM, 0)[20] as Step)
  const out = pressed(onRound(20), glad, 19, 0)
  let life = out.life

  expect(out.isStroke).toBe(true)
  expect(life.mode).toBe('back')
  expect(way.length).toBeGreaterThan(0)

  for (let k = 0; k < way.length; k++) {
    expect(life.mode).toBe('back')
    expect(rowsOf(life, glad)).toEqual(roomAt(CAT, way, 'froh', k, ROOM))
    life = ticked(life, glad, true)
  }

  expect(life.mode).toBe('unit')
  expect(rowsOf(life, glad)).toEqual(strokedAt(CAT, 'katze', 'froh', strokeOf('froh')[0]!, [], ROOM))
})

// Needs a round to break off.
test('a stroke by command starts a unit while it sits, and on its round it comes back first', { timeoutMs: 60000 }, async () => {
  const props = field()
  const once = field({ strokes: 1 })
  const life = ticked(run(born(props), props, 3), once, true)

  expect(life.mode).toBe('unit')
  expect(rowsOf(life, once)).toEqual(strokedAt(CAT, 'katze', 'normal', strokeOf('normal')[0]!, [], ROOM))

  const glad = field({ mood: 'froh', strokes: 1 })
  let back = ticked(onRound(20), glad, true)

  expect(back.mode).toBe('back')
  expect(rowsOf(back, glad)).toEqual(roomAt(CAT, backIn('katze', ROOM, roundIn('katze', ROOM, 0)[20] as Step), 'froh', 0, ROOM))

  while (back.mode === 'back') {
    back = ticked(back, glad, true)
  }

  expect(back.mode).toBe('unit')
})

test('an egg never goes round nor eats, leans on rest pictures 3 and 7, and a press on it wobbles it twice', async () => {
  const egg = field({ isEgg: true })
  let life = born(egg)

  for (let tick = 1; tick <= 40; tick++) {
    life = ticked(life, egg, true)
    expect(rowsOf(life, egg)).toEqual(eggAt(Math.floor(tick / 4) % 4 === 3, ROOM))
  }

  const fed = field({ isEgg: true, mood: 'froh', meals: 1 })

  life = run(life, fed, TICKS(ROUND_AFTER_MS) * 2)
  expect(life.mode).toBe('sit')
  expect(pressed(life, fed, 15, 8).isStroke).toBe(false)

  const out = pressed(life, fed, 6, 7)

  expect(out.isStroke).toBe(true)
  life = out.life

  for (let k = 0; k < 8; k++) {
    expect(rowsOf(life, fed)).toEqual(eggAt([0, 1, 4, 5].includes(k), ROOM))
    life = ticked(life, fed, true)
  }
})

// Runs a round to its end.
test('falling asleep in the middle of a round, it goes on to its end, and then nothing begins', { timeoutMs: 60000 }, async () => {
  const length = roundIn('katze', ROOM, 0).length
  // Fed awake on the round, then asleep: the meal it was owed is not eaten.
  let life = ticked(onRound(5), field({ mood: 'froh', meals: 1 }), true)
  const asleep = field({ mood: 'schlaf', meals: 1 })
  let ticks = 0

  while (life.mode === 'round') {
    life = ticked(life, asleep, true)
    ticks++
  }

  expect(ticks).toBe(length - 6)
  expect(life.mode).toBe('sit')
  expect(run(life, asleep, 100).mode).toBe('sit')

  // Asleep in the middle of a unit: the unit plays to its end, as it began.
  const props = field()
  const frames = strokeOf('normal')
  const dozing = field({ mood: 'schlaf' })
  let unit = run(released(pressed(born(props), props, 6, 7).life, props), props, 3)

  for (let k = 3; k < frames.length; k++) {
    expect(unit.mode).toBe('unit')
    unit = ticked(unit, dozing, true)
  }

  expect(unit.mode).toBe('sit')
})

// Breaks off a round.
test('when the animal, the egg or the size of the field changes, it sits at once with the new one', { timeoutMs: 60000 }, async () => {
  const wait = TICKS(ROUND_AFTER_GLAD_MS)
  const round = onRound(10)
  const small = field({ mood: 'froh', cols: 15, rows: 5 })

  expect(round.mode).toBe('round')
  expect(rowsOf(round, small)).toEqual(seatedAt(wait + 10, 'froh', roomOf(15, 5)))
  expect(ticked(round, small, true).mode).toBe('sit')

  const meal = ticked(run(born(field()), field(), 3), field({ meals: 1 }), true)
  const dog = field({ animal: 'hund', meals: 1 })

  expect(meal.mode).toBe('meal')
  expect(rowsOf(meal, dog)).toEqual(seatedAt(4, 'normal', ROOM, FIGURES.hund))
  expect(ticked(meal, dog, true).mode).toBe('sit')

  const unit = released(pressed(born(field()), field(), 6, 7).life, field())
  const egg = field({ isEgg: true })

  expect(rowsOf(unit, egg)).toEqual(eggAt(false, ROOM))
  expect(ticked(unit, egg, true).mode).toBe('sit')
})

test('asking for less motion, it sits on the rest picture of tick 0, and a click shows glad eyes and a heart for nine ticks without bending', async () => {
  const props = field()
  const rest = seatedAt(0)
  let life = born(props)

  for (let n = 0; n < TICKS(ROUND_AFTER_MS) * 2; n++) {
    life = ticked(life, props, false)
  }

  expect(life.mode).toBe('sit')
  expect(rowsOf(life, props)).toEqual(rest)
  life = ticked(life, field({ meals: 1, stars: 1 }), false)
  expect(life.mode).toBe('sit')
  expect(rowsOf(life, field({ meals: 1, stars: 1 }))).toEqual(rest)

  const out = pressed(life, field({ meals: 1, stars: 1 }), 6, 7)

  expect(out.isStroke).toBe(true)
  life = out.life

  for (let k = 0; k < 9; k++) {
    const drawn = rowsOf(life, props)

    expect(drawn.join('')).toMatch('♥')
    expect(drawn.join('')).toMatch('^.^')
    expect(drawn.map(row => row.replaceAll('^', 'o').replace('♥', ' '))).toEqual(rest)
    expect(pressed(life, props, 6, 7).isStroke).toBe(false)
    life = ticked(life, props, false)
  }

  expect(rowsOf(life, props)).toEqual(rest)
})

// Breaks off a round.
test('asking for less motion ends what it does at once', { timeoutMs: 60000 }, async () => {
  const glad = field({ mood: 'froh' })
  const round = ticked(onRound(10), glad, false)

  expect(round.mode).toBe('sit')
  expect(rowsOf(round, glad)).toEqual(seatedAt(0, 'froh'))

  const unit = ticked(released(pressed(born(field()), field(), 6, 7).life, field()), field(), false)

  expect(unit.mode).toBe('sit')
})

// Draws every tick of a minute's wait and a round, in three sizes.
test('whatever it does, the picture has the size of the field', { timeoutMs: 60000 }, async () => {
  for (const [cols, rows] of [[15, 5], [20, 7], [20, 9]] as const) {
    const props = field({ cols, rows })
    let life = born(props)
    for (let n = 0; n < TICKS(ROUND_AFTER_MS) + 140; n++) {
      life = ticked(life, props, true)
      const drawn = rowsOf(life, props)
      expect(drawn).toHaveLength(rows)
      expect(drawn.every(row => [...row].length === cols)).toBe(true)
    }
  }
})

// Plays a meal, a unit, a rub and a return in two sizes.
test('the picture has the size of the field while it eats, is petted, rubbed, let go and comes back', { timeoutMs: 60000 }, async () => {
  for (const [cols, rows] of [[15, 5], [20, 7]] as const) {
    const props = field({ cols, rows, mood: 'froh' })
    const fed = { ...props, meals: 1 }
    const lives: Life[] = []
    let life = ticked(born(props), fed, true)

    while (life.mode === 'meal') {
      lives.push(life)
      life = ticked(life, fed, true)
    }

    life = released(pressed(life, fed, 6, rows - 1).life, fed)
    while (life.mode === 'unit') {
      lives.push(life)
      life = ticked(life, fed, true)
    }

    life = pressed(life, fed, 2, rows - 1).life
    for (const x of [12.5, 1.5, 7, 12.5]) {
      life = ticked(dragged(life, fed, x), fed, true)
      lives.push(life)
    }

    life = released(life, fed)
    while (life.mode === 'ease') {
      lives.push(life)
      life = ticked(life, fed, true)
    }

    life = run(life, fed, TICKS(ROUND_AFTER_GLAD_MS) + 30)
    life = pressed(life, fed, 0, 0).life
    while (life.mode === 'back') {
      lives.push(life)
      life = ticked(life, fed, true)
    }

    for (const one of lives) {
      const drawn = rowsOf(one, fed)

      expect(drawn).toHaveLength(rows)
      expect(drawn.every(row => [...row].length === cols)).toBe(true)
    }
  }
})

test('props of an older version are no props', async () => {
  for (const value of [undefined, null, {}, { rows: ['x'], above: [] }, { ...field(), cols: 12 }, { ...field(), animal: 'igel' }]) {
    expect(fieldPropsOf(value)).toBeNull()
  }
  expect(fieldPropsOf(field())).toEqual(field())
})

// Draws a dozen odd values and builds a round to compare with.
test('a life of an older or foreign shape counts as one just born', { timeoutMs: 60000 }, async () => {
  const props = field()
  const fresh = rowsOf(born(props), props)
  const values: unknown[] = [undefined, null, 7, 'sit', [], {}, { mode: 'round' }, { rows: ['x'], above: [] }, { ...born(props), mode: 'fly' }, { ...born(props), at: -1 }, { ...born(props), hearts: [{}] }, { ...born(props), tick: Number.NaN }]

  for (const value of values) {
    expect(rowsOf(value as Life, props)).toEqual(fresh)
    expect(ticked(value as Life, props, true).mode).toBe('sit')
    expect(pressed(value as Life, props, 6, 7).isStroke).toBe(true)
    expect(released(dragged(value as Life, props, 3), props).mode).toBe('sit')
  }

  // A round whose picture is past its end sits.
  const past = { ...onRound(10), at: 10_000 }

  expect(rowsOf(past, field({ mood: 'froh' }))).toEqual(seatedAt(TICKS(ROUND_AFTER_GLAD_MS) + 10, 'froh'))
  expect(ticked(past, field({ mood: 'froh' }), true).mode).toBe('sit')
})

// Decisions where two rules meet.

test('a press during the egg\'s wobble does not wobble it again and counts nothing; a stroke by command wobbles it', async () => {
  const egg = field({ isEgg: true })
  const wobbling = pressed(born(egg), egg, 6, 7).life
  const again = pressed(ticked(wobbling, egg, true), egg, 6, 7)

  expect(again.isStroke).toBe(false)

  let life = ticked(run(born(egg), egg, 2), field({ isEgg: true, strokes: 1 }), true)

  for (let k = 0; k < 8; k++) {
    expect(rowsOf(life, egg)).toEqual(eggAt([0, 1, 4, 5].includes(k), ROOM))
    life = ticked(life, field({ isEgg: true, strokes: 1 }), true)
  }
})

test('a stroke by command while it eats comes after the meal; while it is petted it is swallowed', async () => {
  const fed = field({ meals: 1 })
  const both = field({ meals: 1, strokes: 1 })
  let life = ticked(ticked(run(born(field()), field(), 2), fed, true), both, true)

  expect(life.mode).toBe('meal')

  while (life.mode === 'meal') {
    life = ticked(life, both, true)
  }

  expect(life.mode).toBe('unit')

  let unit = ticked(released(pressed(born(field()), field(), 6, 7).life, field()), field({ strokes: 1 }), true)

  while (unit.mode === 'unit') {
    unit = ticked(unit, field({ strokes: 1 }), true)
  }

  expect(unit.mode).toBe('sit')
})

test('a unit plays with the mood it began with', async () => {
  const props = field()
  const tired = field({ mood: 'muede' })
  const frames = strokeOf('normal')
  let life = ticked(released(pressed(born(props), props, 6, 7).life, props), tired, true)

  expect(frames.length).not.toBe(strokeOf('muede').length)
  expect(rowsOf(life, tired)).toEqual(strokedBase(CAT, 'katze', 'normal', frames[1]!, ROOM))
  life = run(life, tired, frames.length - 2)
  expect(life.mode).toBe('unit')
  expect(ticked(life, tired, true).mode).toBe('sit')
})

// Runs a round to its end.
test('the meal that fills it, reported on its round, is eaten after the round, with the eyes it had awake', { timeoutMs: 60000 }, async () => {
  const full = field({ mood: 'schlaf', meals: 1 })
  let life = ticked(onRound(5), full, true)

  while (life.mode === 'round') {
    life = ticked(life, full, true)
  }

  expect(life.mode).toBe('meal')
  expect(rowsOf(life, full)).toEqual(roomAt(CAT, mealIn('katze', ROOM), 'froh', 0, ROOM))
})

// Runs a round to its end.
test('a press on its round brings it back and pets it even if it fell asleep on the way', { timeoutMs: 60000 }, async () => {
  const asleep = field({ mood: 'schlaf' })
  let life = pressed(onRound(20), field({ mood: 'froh' }), 0, 0).life

  while (life.mode === 'back') {
    life = ticked(life, asleep, true)
  }

  expect(life.mode).toBe('unit')
  expect(rowsOf(life, asleep)).toEqual(strokedAt(CAT, 'katze', 'schlaf', strokeOf('schlaf')[0]!, [], ROOM))
})

// Eats a meal, then plays a unit.
test('a hungry pet eats and is stroked like any other', { timeoutMs: 60000 }, async () => {
  const hungry = field({ mood: 'hungrig' })
  const fed = field({ mood: 'hungrig', meals: 1 })
  const steps = mealIn('katze', ROOM)
  let life = ticked(run(born(hungry), hungry, 2), fed, true)

  expect(life.mode).toBe('meal')

  for (let k = 0; k < steps.length; k++) {
    expect(rowsOf(life, fed)).toEqual(roomAt(CAT, steps, 'hungrig', k, ROOM))
    life = ticked(life, fed, true)
  }

  expect(life.mode).toBe('sit')

  // A click plays the unit of the hungry look, and the cat shows glad eyes while it does.
  const frames = strokeOf('hungrig')
  const span = 2 * 9 + 2
  const heartsAt = (k: number): Heart[] =>
    frames.flatMap((frame, i) => (frame.born !== undefined && i <= k && k - i < span ? [{ age: k - i, at: frame.born }] : []))
  const out = pressed(life, fed, 6, 7)

  expect(out.isStroke).toBe(true)
  life = released(out.life, fed)

  let isGlad = false

  for (let k = 0; k < frames.length; k++) {
    const drawn = rowsOf(life, fed)

    expect(life.mode).toBe('unit')
    expect(drawn).toEqual(strokedAt(CAT, 'katze', 'hungrig', frames[k]!, heartsAt(k), ROOM))
    isGlad = isGlad || /=\^.\^=/.test(drawn.join(''))
    life = ticked(life, fed, true)
  }

  expect(isGlad).toBe(true)

  // Afterwards it sits with the look of hunger.
  expect(life.mode).toBe('sit')
  expect(rowsOf(life, fed)).toEqual(seatedAt(Number(life.tick), 'hungrig'))
})

test('a stroke on a sleeper plays the sleeper\'s unit, and it sits awake once the mood has changed', async () => {
  const asleep = field({ mood: 'schlaf' })
  const awake = field({ mood: 'normal' })
  const frames = strokeOf('schlaf')

  // Whatever starts the unit, it plays the sleeper's pictures to its end. The stroke wakes it at once:
  // a click is awake from right after the press on, a stroke by command in the very tick its count rises.
  const started = [
    pressed(run(born(asleep), asleep, 2), asleep, 6, 7),
    { isStroke: true, life: ticked(run(born(asleep), asleep, 2), { ...awake, strokes: 1 }, true) },
  ]

  for (const [n, begun] of started.entries()) {
    expect(begun.isStroke).toBe(true)
    let life = n === 0 ? released(begun.life, awake) : begun.life

    expect(life.mode).toBe('unit')

    for (let k = 0; k < frames.length; k++) {
      expect(life.mode).toBe('unit')
      expect(rowsOf(life, awake)).toEqual(strokedAt(CAT, 'katze', 'schlaf', frames[k]!, [], ROOM))
      life = ticked(life, { ...awake, strokes: n }, true)
    }

    expect(life.mode).toBe('sit')
    expect(rowsOf(life, awake)).toEqual(seatedAt(Number(life.tick), 'normal'))
  }

  // A rub that began on the sleeper stays the sleeper's: pressed lightly, no hearts, and it eases off as a sleeper.
  let rub = pressed(run(born(asleep), asleep, 2), asleep, 7, 8).life

  for (let n = 0; n < 6; n++) {
    rub = ticked(dragged(dragged(rub, awake, 12.5), awake, 1.5), awake, true)
  }

  expect(rowsOf(rub, awake)).toEqual(strokedAt(CAT, 'katze', 'schlaf', { press: 0.45, hand: -1, beat: 6, isLight: true, isGlad: false }, [], ROOM))
  rub = released(rub, awake)
  expect(rub.mode).toBe('ease')

  const after = letGoOf('schlaf', -1, 7)

  for (let k = 0; k < after.length; k++) {
    expect(rowsOf(rub, awake)).toEqual(strokedAt(CAT, 'katze', 'schlaf', after[k]!, [], ROOM))
    rub = ticked(rub, awake, true)
  }

  expect(rub.mode).toBe('sit')
  expect(rowsOf(rub, awake)).toEqual(seatedAt(Number(rub.tick), 'normal'))
})

test('the sign stands beside it only while it sits', async () => {
  const props = field({ sign: '!' })
  const unit = released(pressed(born(props), props, 6, 7).life, props)

  expect(rowsOf(unit, props)).toEqual(strokedAt(CAT, 'katze', 'normal', strokeOf('normal')[0]!, [], ROOM))
  expect(rowsOf(born(field({ isEgg: true, sign: '!' })), field({ isEgg: true, sign: '!' }))).toEqual(eggAt(false, ROOM))
})

// Builds a life in every mode, and forgets every picture in between.
test('a life is plain data: through JSON, and with the stores emptied, it draws and goes on the same', { timeoutMs: 60000 }, async () => {
  const glad = field({ mood: 'froh' })
  const egg = field({ isEgg: true })
  const sat = run(born(glad), glad, 30)
  const rub = dragged(ticked(pressed(sat, glad, 7, 8).life, glad, true), glad, 1.5)
  const round = onRound(30)
  const lives: [Life, FieldProps, boolean][] = [
    [sat, glad, true],
    [round, glad, true],
    [pressed(round, glad, 0, 0).life, glad, true],
    [ticked(sat, { ...glad, meals: 1 }, true), { ...glad, meals: 1 }, true],
    [rub, glad, true],
    [run(released(pressed(sat, glad, 7, 8).life, glad), glad, 12), glad, true],
    [released(ticked(rub, glad, true), glad), glad, true],
    [pressed(born(egg), egg, 6, 7).life, egg, true],
    [pressed(ticked(sat, glad, false), glad, 6, 7).life, glad, false],
  ]

  expect([...new Set(lives.map(([life]) => life.mode))].sort()).toEqual(['back', 'ease', 'meal', 'round', 'rub', 'sit', 'unit'])

  for (const [life, props, isMoving] of lives) {
    const copy = JSON.parse(JSON.stringify(life)) as Life
    const rows = rowsOf(life, props)
    const next = rowsOf(ticked(life, props, isMoving), props)

    expect(copy).toEqual(life)
    forgetAll()
    expect(rowsOf(copy, props)).toEqual(rows)
    forgetAll()
    expect(rowsOf(ticked(copy, props, isMoving), props)).toEqual(next)
  }
})
