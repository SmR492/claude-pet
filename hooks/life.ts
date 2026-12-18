import type { Mood } from '../types'
import { ANIMALS, EYE, FIGURE, FIGURE_ROWS, FIGURES, SEAT } from './figures'
import type { Animal } from './figures'
import { backIn, mealIn, roundIn } from './moves'
import type { Step } from './moves'
import { clamp, roomOf } from './room'
import type { Room } from './room'
import { STAR_STEPS, eggAt, roomAt, signed, starred, strokedBase, withHearts } from './scene'
import { letGoOf, strokeOf } from './stroke'
import type { Heart, Touch } from './stroke'

// What the pet does from beat to beat. A life is plain data; each frame the
// drawing module ticks it on and draws it. The step lists of what it does are
// kept here, built again when missing, and every picture goes through memo.

// --- the memory of finished pictures ------------------------------------------

const HELD = 600
const pictures = new Map<string, string[]>()
let made = 0

/**
 * The picture under `key`, computed once; at most 600 are held, the oldest go first.
 * A picture is handed out as it is held: do not write into it.
 */
export function memo(key: string, make: () => string[]): string[] {
  const held = pictures.get(key)

  if (held) {
    return held
  }

  const picture = make()

  made++
  pictures.set(key, picture)

  if (pictures.size > HELD) {
    pictures.delete(pictures.keys().next().value as string)
  }

  return picture
}

/** How many pictures memo has computed since the module was loaded. */
export const picturesMade = (): number => made

// --- the clock and the props ----------------------------------------------------

/** One frame lasts this long. */
export const FRAME_MS = 110
/** Whether a held button that moves rubs the pet (else every release counts as a click). */
export const CAN_RUB = true
/** It sits this long before it goes round. */
export const ROUND_AFTER_MS = 60_000
/** It sits this long before it goes round while it is glad. */
export const ROUND_AFTER_GLAD_MS = 40_000
/** A meal comes no sooner than this after the end of the last one. */
export const MEAL_GAP_MS = 60_000
/** A held button that does not move for this long lets go. */
export const RUB_TIMEOUT_MS = 3_000

const ticksOf = (ms: number) => Math.round(ms / FRAME_MS)

/** What the drawing module is given. */
export type FieldProps = {
  animal: Animal
  isEgg: boolean
  mood: Mood
  cols: 15 | 20
  rows: 5 | 7 | 9
  /** What stands beside the sitting figure: '' or up to three characters. */
  sign: string
  /** Counters that only grow: a higher one starts the scene. */
  meals: number
  stars: number
  strokes: number
}

const MOODS = Object.keys(EYE) as Mood[]

/** The props if `value` is a FieldProps, else null. */
export function fieldPropsOf(value: unknown): FieldProps | null {
  if (typeof value !== 'object' || value === null) {
    return null
  }

  const { animal, isEgg, mood, cols, rows, sign, meals, stars, strokes } = value as Record<string, unknown>
  const isCount = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n)

  if (
    !ANIMALS.includes(animal as Animal) ||
    typeof isEgg !== 'boolean' ||
    !MOODS.includes(mood as Mood) ||
    (cols !== 15 && cols !== 20) ||
    (rows !== 5 && rows !== 7 && rows !== 9) ||
    typeof sign !== 'string' ||
    !isCount(meals) ||
    !isCount(stars) ||
    !isCount(strokes)
  ) {
    return null
  }

  return { animal: animal as Animal, isEgg, mood: mood as Mood, cols, rows, sign, meals, stars, strokes }
}

// --- the life -----------------------------------------------------------------

/** What the pet is doing: sitting, on its round, eating, coming back, petted, rubbed, or easing after a rub. */
export type Mode = 'sit' | 'round' | 'meal' | 'back' | 'unit' | 'rub' | 'ease'
/** A pet's life from frame to frame; plain data, safe to keep as JSON. */
export type Life = { mode: Mode; [more: string]: unknown }

const MODES: readonly Mode[] = ['sit', 'round', 'meal', 'back', 'unit', 'rub', 'ease']
const SHAPE = 'life 1'
/** A tick long past: nothing that began then still shows. */
const NEVER = -1e9

type Lived = {
  shape: typeof SHAPE
  mode: Mode
  /** What it was made for: a change of any of these seats it anew. */
  animal: Animal
  isEgg: boolean
  cols: number
  rows: number
  tick: number
  /** Ticks it has sat, glad or normal, since the last round, meal or unit. */
  waited: number
  /** The mood on the last tick. */
  mood: Mood
  /** Whether less motion was asked for on the last tick. */
  isStill: boolean
  /** The counters as last seen. */
  meals: number
  stars: number
  strokes: number
  /** A meal to eat when it next sits; `isSating` when the meal sent it to sleep, `fed` the mood it had awake. */
  isMealDue: boolean
  isSating: boolean
  fed: Mood
  /** A unit asked for by command while it ate. */
  isUnitDue: boolean
  mealEnd: number
  starsAt: number
  /** The picture of the running round, meal, way back, unit or easing. */
  at: number
  /** The mood the running sequence began with. */
  was: Mood
  /** The picture of the round the way back broke off at. */
  from: number
  /** The rubbing hand, -1 to 1 over the figure; how far it went since the last heart and in all. */
  hand: number
  travel: number
  total: number
  press: number
  beat: number
  /** Hearts given by this rub. */
  given: number
  /** Ticks since the last pointer event of the rub. */
  quiet: number
  hearts: { born: number; at: number }[]
  wobbleAt: number
  gladAt: number
}

/** The values that need not be whole. */
const FRACTIONS = new Set(['hand', 'travel', 'total', 'press'])

/** A life just begun: it sits, and the counters it finds count as seen. */
export function born(props: FieldProps): Life {
  return bornOf(props)
}

function bornOf(props: FieldProps): Lived {
  return {
    shape: SHAPE,
    mode: 'sit',
    animal: props.animal,
    isEgg: props.isEgg,
    cols: props.cols,
    rows: props.rows,
    tick: 0,
    waited: 0,
    mood: props.mood,
    isStill: false,
    meals: props.meals,
    stars: props.stars,
    strokes: props.strokes,
    isMealDue: false,
    isSating: false,
    fed: props.mood,
    isUnitDue: false,
    mealEnd: NEVER,
    starsAt: NEVER,
    at: 0,
    was: props.mood,
    from: 0,
    hand: 0,
    travel: 0,
    total: 0,
    press: 0,
    beat: 0,
    given: 0,
    quiet: 0,
    hearts: [],
    wobbleAt: NEVER,
    gladAt: NEVER,
  }
}

const isHeart = (value: unknown) =>
  typeof value === 'object' &&
  value !== null &&
  Number.isInteger((value as Record<string, unknown>).born) &&
  Number.isInteger((value as Record<string, unknown>).at)

/** Whether `value` is a life of this version, every field of its kind. */
function isLived(value: unknown, like: Lived): value is Lived {
  if (typeof value !== 'object' || value === null || (value as Record<string, unknown>).shape !== SHAPE) {
    return false
  }

  const life = value as Record<string, unknown>
  const isFit = Object.entries(like).every(([key, sample]) => {
    const it = life[key]

    if (typeof sample === 'number') {
      return typeof it === 'number' && (FRACTIONS.has(key) ? Number.isFinite(it) : Number.isInteger(it))
    }

    return Array.isArray(sample) ? Array.isArray(it) && it.every(isHeart) : typeof it === typeof sample
  })

  return (
    isFit &&
    MODES.includes(life.mode as Mode) &&
    ANIMALS.includes(life.animal as Animal) &&
    [life.mood, life.was, life.fed].every(mood => MOODS.includes(mood as Mood)) &&
    (life.at as number) >= 0 &&
    (life.from as number) >= 0 &&
    (life.given as number) >= 0
  )
}

/** The life to go on from: one just born for anything else, seated anew when the animal, egg or field changed. */
function lifeOf(value: unknown, props: FieldProps): Lived {
  const fresh = bornOf(props)

  if (!isLived(value, fresh)) {
    return fresh
  }

  if (value.animal !== props.animal || value.isEgg !== props.isEgg || value.cols !== props.cols || value.rows !== props.rows) {
    const { tick, mood, meals, stars, strokes, mealEnd, starsAt } = value

    return { ...fresh, tick, mood, meals, stars, strokes, mealEnd, starsAt }
  }

  return value
}

// --- what it does, as steps -------------------------------------------------------

const STEPS = new Map<string, Step[]>()
const STEPS_HELD = 24

const sizeOf = (props: FieldProps) => `${props.animal} ${props.cols}x${props.rows}`

/** A list of steps under `key`, built once and held among the last few. */
function stepsHeld(key: string, make: () => Step[]): Step[] {
  const held = STEPS.get(key)

  if (held) {
    return held
  }

  const steps = make()

  STEPS.set(key, steps)

  if (STEPS.size > STEPS_HELD) {
    STEPS.delete(STEPS.keys().next().value as string)
  }

  return steps
}

const roomFor = (props: FieldProps): Room => roomOf(props.cols, props.rows)
const roundOf = (props: FieldProps) => stepsHeld(`round ${sizeOf(props)}`, () => roundIn(props.animal, roomFor(props), 0))
const mealOf = (props: FieldProps) => stepsHeld(`meal ${sizeOf(props)}`, () => mealIn(props.animal, roomFor(props)))

/** The way back from picture `from` of the round; empty when it sits there already. */
function backOf(props: FieldProps, from: number): Step[] {
  const round = roundOf(props)
  const step = round[from]

  return step ? stepsHeld(`back ${sizeOf(props)} ${from}`, () => backIn(props.animal, roomFor(props), step)) : []
}

/** The steps of the running round, meal or way back. */
function stepsOf(life: Lived, props: FieldProps): Step[] {
  return life.mode === 'round' ? roundOf(props) : life.mode === 'meal' ? mealOf(props) : life.mode === 'back' ? backOf(props, life.from) : []
}

/** The hand on a grid of twentieths, so that rubbed pictures are found again. */
const gridded = (hand: number) => Math.round(hand * 20) / 20

/** The frames of the running unit or easing. */
function framesOf(life: Lived): Touch[] {
  return life.mode === 'unit' ? strokeOf(life.was) : life.mode === 'ease' ? letGoOf(life.was, gridded(life.hand), life.beat + 1) : []
}

// --- the pictures ---------------------------------------------------------------

/** Whether a step shows the mood: sitting, or melting between the model and the front view. */
const showsMood = (step: Step) => step.isSitting === true || (step.actors[0]?.melt ?? 0) > 0

/** The key of picture `at` of a round, meal or way back (`from` names where the way back began). */
const stepKey = (kind: string, props: FieldProps, steps: readonly Step[], at: number, mood: Mood, from = 0) =>
  `${kind} ${sizeOf(props)} ${kind === 'back' ? from : ''} ${showsMood(steps[at] as Step) ? mood : '-'} ${at}`

function stepRows(kind: string, props: FieldProps, steps: readonly Step[], at: number, mood: Mood, from = 0): string[] {
  return memo(stepKey(kind, props, steps, at, mood, from), () => roomAt(FIGURES[props.animal], steps, mood, at, roomFor(props)))
}

/** The key of a petting picture: all a picture of strokedBase reads. */
const strokeKey = (props: FieldProps, mood: Mood, touch: Touch) =>
  `stroke ${sizeOf(props)} ${mood} ${touch.press} ${touch.hand} ${touch.spring} ${touch.after} ${touch.isLight} ${touch.isGlad} ${touch.beat % 4}`

function strokeRows(props: FieldProps, mood: Mood, touch: Touch): string[] {
  return memo(strokeKey(props, mood, touch), () => strokedBase(FIGURES[props.animal], props.animal, mood, touch, roomFor(props)))
}

/** The rubbing hand as a frame of petting. */
const rubTouch = (life: Lived, mood: Mood): Touch => ({
  press: life.press,
  hand: gridded(life.hand),
  beat: life.beat,
  isLight: mood === 'muede' || mood === 'schlaf',
  isGlad: mood !== 'schlaf',
})

/** How long a click shows glad eyes while less motion is asked for. */
const GLAD_TICKS = 9
const isGladNow = (life: Lived) => life.tick - life.gladAt < GLAD_TICKS
/** The eight ticks of the egg's wobble, and those it leans in. */
const WOBBLE_TICKS = 8
const WOBBLE_LEANS = [0, 1, 4, 5]
const isWobbling = (life: Lived) => life.tick - life.wobbleAt < WOBBLE_TICKS

function eggLeans(life: Lived): boolean {
  if (life.isStill) {
    return false
  }

  return isWobbling(life) ? WOBBLE_LEANS.includes(life.tick - life.wobbleAt) : Math.floor(life.tick / 4) % 4 === 3
}

const heartsOf = (life: Lived): Heart[] => life.hearts.map(({ born, at }) => ({ age: life.tick - born, at }))

function sitRows(life: Lived, props: FieldProps, room: Room): string[] {
  const art = FIGURES[props.animal]

  // Less motion: a click shows glad eyes and one heart over the head, unbent.
  if (life.isStill && isGladNow(life) && props.mood !== 'schlaf') {
    const touch: Touch = { press: 0, hand: 0, beat: 0, isLight: false, isGlad: true }

    return withHearts(strokeRows(props, props.mood, touch), [{ age: 0, at: 5 }], art, room)
  }

  const seated = roomAt(art, [{ isSitting: true, at: life.isStill ? 0 : life.tick, actors: [] }], props.mood, 0, room)

  return withHearts(signed(seated, props.sign, room), heartsOf(life), art, room)
}

/** The picture of a life that is neither an egg nor sitting, or null when its sequence has run out. */
function movingRows(life: Lived, props: FieldProps): string[] | null {
  const art = FIGURES[props.animal]

  if (life.mode === 'rub') {
    const mood = rubMood(life, props)

    return withHearts(strokeRows(props, mood, rubTouch(life, mood)), heartsOf(life), art, roomFor(props))
  }

  if (life.mode === 'unit' || life.mode === 'ease') {
    const touch = framesOf(life)[life.at]

    return touch ? withHearts(strokeRows(props, life.was, touch), heartsOf(life), art, roomFor(props)) : null
  }

  const steps = stepsOf(life, props)

  return life.at < steps.length ? stepRows(life.mode, props, steps, life.at, life.was, life.from) : null
}

/** What is drawn: props.rows rows of props.cols characters. */
export function rowsOf(value: Life, props: FieldProps): string[] {
  const life = lifeOf(value, props)
  const room = roomFor(props)
  const moving = !props.isEgg && life.mode !== 'sit' ? movingRows(life, props) : null
  const rows = props.isEgg ? eggAt(eggLeans(life), room) : moving ?? sitRows(life, props, room)
  const step = Math.floor((life.tick - life.starsAt) / 3)

  return !life.isStill && step < STAR_STEPS ? starred(rows, step, room) : rows
}

// --- computing ahead ------------------------------------------------------------

/** The order to compute a sequence ahead in: the melting pictures first, the heaviest. */
const aheadOrder = (steps: readonly Step[]) => {
  const all = steps.map((_, at) => at)
  const isMelting = (at: number) => !steps[at]?.isSitting && (steps[at]?.actors[0]?.melt ?? 0) > 0

  return [...all.filter(isMelting), ...all.filter(at => !isMelting(at))]
}

/**
 * While it sits, one piece of what may come next: a step list or one picture not remembered yet.
 * The coming round first (when it can go round), then the meal (when awake), then a unit.
 */
function computeAhead(props: FieldProps) {
  const { mood } = props
  const kinds = [...(canRound(mood) ? ['round'] : []), ...(mood !== 'schlaf' ? ['meal'] : [])]

  for (const kind of kinds) {
    const isBuilt = STEPS.has(`${kind} ${sizeOf(props)}`)
    const steps = kind === 'round' ? roundOf(props) : mealOf(props)

    // Building the list is this tick's piece.
    if (!isBuilt) {
      return
    }

    for (const at of aheadOrder(steps)) {
      if (!pictures.has(stepKey(kind, props, steps, at, mood))) {
        stepRows(kind, props, steps, at, mood)

        return
      }
    }
  }

  for (const touch of strokeOf(mood)) {
    if (!pictures.has(strokeKey(props, mood, touch))) {
      strokeRows(props, mood, touch)

      return
    }
  }
}

/** Empties every store of this module, pictures and step lists, as a reload of the module does. */
export function forgetAll() {
  pictures.clear()
  STEPS.clear()
}

// --- from tick to tick ------------------------------------------------------------

/** Where the hearts of a rub rise, in turn, as those of a unit do. */
const HEARTS = [3, 8, 5, 10, 1, 7]

const canRound = (mood: Mood) => mood === 'froh' || mood === 'normal'

/** A heart for the frame of the unit or easing now shown, if it gives one. */
function withBorn(life: Lived): Lived {
  const born = framesOf(life)[life.at]?.born

  return born === undefined ? life : { ...life, hearts: [...life.hearts, { born: life.tick, at: born }] }
}

const unitFrom = (life: Lived, mood: Mood): Lived => withBorn({ ...life, mode: 'unit', at: 0, was: mood, given: 0 })

/** Back from where it is on its round; straight to the unit when it sits already. */
function backFrom(life: Lived, props: FieldProps): Lived {
  return backOf(props, life.at).length > 0 ? { ...life, mode: 'back', from: life.at, at: 0 } : unitFrom(life, props.mood)
}

/** It sits; a meal or a unit still owed may begin now. */
function owed(life: Lived, props: FieldProps): Lived {
  const isAsleep = props.mood === 'schlaf'
  let next: Lived = { ...life, mode: 'sit', at: 0 }

  if (next.isMealDue) {
    if ((!isAsleep || next.isSating) && next.tick - next.mealEnd >= ticksOf(MEAL_GAP_MS)) {
      const was = isAsleep ? next.fed : props.mood

      return { ...next, mode: 'meal', at: 0, was, isMealDue: false, isSating: false, hearts: [] }
    }

    next = { ...next, isMealDue: false, isSating: false }
  }

  if (next.isUnitDue) {
    next = { ...next, isUnitDue: false }

    if (!isAsleep) {
      return unitFrom(next, props.mood)
    }
  }

  return next
}

/** A running sequence has ended: the wait begins anew, and what is owed may follow. */
const ended = (life: Lived, props: FieldProps): Lived => owed({ ...life, waited: 0 }, props)

/**
 * The mood a rub goes by: the sleeper's while it began on a sleeper, whom the
 * stroke wakes while the button is still down; else the mood of the moment.
 */
const rubMood = (life: Lived, props: FieldProps): Mood => (life.was === 'schlaf' ? 'schlaf' : props.mood)

/** The hand lets go: a click plays a unit, a rub eases off. */
function letGo(life: Lived, props: FieldProps): Lived {
  const mood = rubMood(life, props)

  if (!CAN_RUB || life.total < 0.3) {
    return unitFrom(life, mood)
  }

  return { ...life, mode: 'ease', at: 0, was: mood }
}

/** One tick of rubbing: the press and the beat rise, and a heart comes for each 1.5 the hand went. */
function rubbed(life: Lived, props: FieldProps): Lived {
  const isAsleep = rubMood(life, props) === 'schlaf'
  const next = { ...life, beat: life.beat + 1, press: Math.min(isAsleep ? 0.45 : 1, life.press + 0.5) }

  if (!isAsleep && next.travel >= 1.5 && (props.mood !== 'muede' || next.given < 1)) {
    const at = HEARTS[next.given % HEARTS.length] as number

    return { ...next, travel: 0, given: next.given + 1, hearts: [...next.hearts, { born: next.tick, at }] }
  }

  return next
}

/** One step on in a sequence of `length` pictures; `done` follows the last, `onward` any other. */
function stepped(life: Lived, length: number, done: (life: Lived) => Lived, onward = (next: Lived) => next): Lived {
  const next = { ...life, at: life.at + 1 }

  return next.at >= length ? done(next) : onward(next)
}

/** A frame later for an animal that may move. */
function moved(life: Lived, props: FieldProps, rose: { meals: boolean; strokes: boolean }): Lived {
  const { mood } = props

  if (rose.meals && !(life.mood === 'schlaf' && mood === 'schlaf')) {
    const isSating = mood === 'schlaf'

    life = { ...life, isMealDue: true, isSating: life.isSating || isSating, fed: isSating ? life.mood : mood }
  }

  switch (life.mode) {
    case 'sit': {
      // A stroke by command wakes a sleeper in the same write that counts it:
      // the mood of the last tick says whether it was asleep.
      if (rose.strokes) {
        return unitFrom({ ...life, isUnitDue: false }, life.mood === 'schlaf' ? 'schlaf' : mood)
      }

      const next = owed(life, props)

      if (next.mode !== 'sit') {
        return next
      }

      const waited = canRound(mood) ? next.waited + 1 : next.waited

      if (canRound(mood) && waited >= ticksOf(mood === 'froh' ? ROUND_AFTER_GLAD_MS : ROUND_AFTER_MS)) {
        return { ...next, mode: 'round', at: 0, was: mood, waited: 0, hearts: [] }
      }

      computeAhead(props)

      return { ...next, waited }
    }
    case 'round':
      return rose.strokes ? backFrom(life, props) : stepped(life, roundOf(props).length, done => ended(done, props))
    case 'meal':
      return stepped({ ...life, isUnitDue: life.isUnitDue || rose.strokes }, mealOf(props).length, done => ended({ ...done, mealEnd: done.tick }, props))
    case 'back':
      return stepped(life, backOf(props, life.from).length, done => unitFrom(done, mood))
    case 'unit':
    case 'ease':
      return stepped(life, framesOf(life).length, done => ended(done, props), withBorn)
    case 'rub':
      return life.quiet + 1 >= ticksOf(RUB_TIMEOUT_MS) ? letGo(life, props) : rubbed({ ...life, quiet: life.quiet + 1 }, props)
  }
}

/** One frame later. With `isMoving` false it only sits. */
export function ticked(value: Life, props: FieldProps, isMoving: boolean): Life {
  const old = lifeOf(value, props)
  const tick = old.tick + 1
  const rose = { meals: props.meals > old.meals, stars: props.stars > old.stars, strokes: props.strokes > old.strokes }
  const span = 2 * props.rows + 2
  let life: Lived = {
    ...old,
    tick,
    meals: props.meals,
    stars: props.stars,
    strokes: props.strokes,
    hearts: old.hearts.filter(heart => tick - heart.born < span),
    starsAt: rose.stars && isMoving ? tick : old.starsAt,
  }

  if (!isMoving) {
    // Less motion: it sits still; what it did ends, nothing is owed, a stroke shows as a click does.
    life = { ...life, mode: 'sit', at: 0, isStill: true, waited: 0, isMealDue: false, isSating: false, isUnitDue: false }
    life = rose.strokes ? shownStroke(life, props) ?? life : life
  } else if (props.isEgg) {
    life = { ...life, mode: 'sit', at: 0, isStill: false }
    life = rose.strokes ? shownStroke(life, props) ?? life : life
  } else {
    life = moved({ ...life, isStill: false }, props, rose)
  }

  return { ...life, mood: props.mood }
}

/**
 * A stroke where nothing moves much: the egg wobbles, and with less motion the animal shows glad eyes.
 * Null while the last one still shows: it counts once.
 */
function shownStroke(life: Lived, props: FieldProps): Lived | null {
  if (props.isEgg) {
    return isWobbling(life) ? null : { ...life, wobbleAt: life.tick }
  }

  return isGladNow(life) ? null : { ...life, gladAt: life.tick }
}

/** The pointer's column as the hand over the figure: -1 at its left edge, 1 at its right. */
const handAt = (x: number) => clamp(((x + 0.5 - SEAT) / FIGURE) * 2 - 1, -1, 1)

/** The button went down at cell x, y of the field. `isStroke`: a unit began that the pet's life counts. */
export function pressed(value: Life, props: FieldProps, x: number, y: number): { life: Life; isStroke: boolean } {
  const life = lifeOf(value, props)
  const isOnFigure = x >= SEAT && x < SEAT + FIGURE && y >= props.rows - FIGURE_ROWS && y < props.rows

  if (props.isEgg || life.isStill) {
    const shown = isOnFigure ? shownStroke(life, props) : null

    return shown ? { life: shown, isStroke: true } : { life, isStroke: false }
  }

  if (life.mode === 'round') {
    return { life: backFrom(life, props), isStroke: true }
  }

  if (life.mode !== 'sit' || !isOnFigure) {
    return { life, isStroke: false }
  }

  // The rub keeps the mood it began under: the stroke wakes a sleeper before the button comes up.
  return {
    life: { ...life, mode: 'rub', was: props.mood, hand: handAt(x), travel: 0, total: 0, press: 0, beat: 0, given: 0, quiet: 0 },
    isStroke: true,
  }
}

/** The held button moved to column x. */
export function dragged(value: Life, props: FieldProps, x: number): Life {
  const life = lifeOf(value, props)

  if (life.mode !== 'rub' || life.isStill || props.isEgg || !Number.isFinite(x)) {
    return life
  }

  const hand = handAt(x)
  const went = Math.abs(hand - life.hand)

  return { ...life, hand, travel: life.travel + went, total: life.total + went, quiet: 0 }
}

/** The button came up. */
export function released(value: Life, props: FieldProps): Life {
  const life = lifeOf(value, props)

  return life.mode === 'rub' && !life.isStill && !props.isEgg ? letGo(life, props) : life
}
