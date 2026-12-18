import type { Nature, Pet, Seen } from '../types'

// The character of a pet. Nothing here is rolled or chosen: a nature is what
// its history made of it, read off what it has lived through, so two pets
// raised differently turn out differently, and one may change as it goes on.

export const SEEN: readonly (keyof Seen)[] = [
  'prompts',
  'plays',
  'fails',
  'saves',
  'naps',
  'hungers',
  'dozes',
]

const seen = (pet: Pet, key: keyof Seen): number => pet.seen?.[key] ?? 0

/** `pet` having lived through `more`, counted; `pet` itself when that is nothing. */
export function witness(pet: Pet, more: Partial<Seen>): Pet {
  let counts: Partial<Seen> | undefined

  for (const key of SEEN) {
    const add = more[key] ?? 0

    if (add > 0) {
      counts ??= { ...pet.seen }
      counts[key] = (counts[key] ?? 0) + add
    }
  }

  return counts ? { ...pet, seen: counts } : pet
}

/** The prompts a pet must have been through before a nature shows. */
export const GROWN = 30

/**
 * What each nature takes, per prompt it has been through: a trait bids with
 * how far past its mark the pet is, and the highest bid from 1 up wins.
 */
export const MARKS = {
  /** Games per prompt: someone plays with it a lot. */
  playful: 0.2,
  /** Full bellies per prompt: it never wants for food. */
  hearty: 0.12,
  /** Times hungry per prompt: it often goes short. */
  scrappy: 0.06,
  /** Times it dozed off per prompt: it is left to itself a lot. */
  dreamy: 0.12,
  /** Recoveries per prompt, where most failures are followed by one. */
  plucky: 0.25,
  /** Failures per prompt, where few of them are followed by a recovery. */
  wary: 0.6,
} as const

/** The character its history gave it. */
export function natureOf(pet: Pet): Nature {
  const prompts = seen(pet, 'prompts')

  if (prompts < GROWN) {
    return 'young'
  }

  const fails = seen(pet, 'fails')
  const saves = seen(pet, 'saves')
  const naps = seen(pet, 'naps')
  const hungers = seen(pet, 'hungers')
  const per = (count: number, mark: number): number => count / prompts / mark
  const bids: [Nature, number][] = [
    ['playful', per(seen(pet, 'plays'), MARKS.playful)],
    ['hearty', naps > hungers * 2 ? per(naps, MARKS.hearty) : 0],
    ['scrappy', per(hungers, MARKS.scrappy)],
    ['dreamy', per(seen(pet, 'dozes'), MARKS.dreamy)],
    ['plucky', saves >= fails * 0.75 ? per(saves, MARKS.plucky) : 0],
    ['wary', saves < fails * 0.5 ? per(fails, MARKS.wary) : 0],
  ]
  let best: [Nature, number] = ['steady', 0]

  for (const bid of bids) {
    if (bid[1] >= 1 && bid[1] > best[1]) {
      best = bid
    }
  }

  return best[0]
}

/** The moments a pet has a line of its own for. */
export type Moment = 'munch' | 'full' | 'stroke' | 'hungry' | 'flinch' | 'greet'

/** What each nature says; `{n}` is the pet's name. A young pet speaks as a steady one. */
const VOICE: Record<Exclude<Nature, 'young'>, Record<Moment, string>> = {
  steady: {
    munch: '{n} munches.',
    full: '{n} is full and nods off.',
    stroke: '{n} leans into your hand.',
    hungry: '{n} is getting hungry.',
    flinch: '{n} flinches.',
    greet: '{n} looks around: it knows this place.',
  },
  plucky: {
    munch: '{n} wolfs it down, ready for more.',
    full: '{n} is full and flops down, content.',
    stroke: '{n} pushes its head under your hand.',
    hungry: '{n} could eat, but it has seen worse.',
    flinch: '{n} shakes it off.',
    greet: '{n} squares up: it knows this place.',
  },
  playful: {
    munch: '{n} pounces on the words.',
    full: '{n} is full and curls up, still wriggling.',
    stroke: '{n} wriggles with delight.',
    hungry: '{n} tugs at you: it is getting hungry.',
    flinch: '{n} yelps.',
    greet: '{n} bounces: it knows this place!',
  },
  hearty: {
    munch: '{n} eats with relish.',
    full: '{n} is full again and nods off, as it likes to.',
    stroke: '{n} rolls over, belly first.',
    hungry: '{n} is getting hungry, and is not used to it.',
    flinch: '{n} winces.',
    greet: '{n} settles in: it knows this place.',
  },
  scrappy: {
    munch: '{n} snatches every crumb.',
    full: '{n} is full for once and nods off.',
    stroke: '{n} lets you, for now.',
    hungry: '{n} is getting hungry again.',
    flinch: '{n} bristles.',
    greet: '{n} sniffs for crumbs: it knows this place.',
  },
  wary: {
    munch: '{n} sniffs it first, then eats.',
    full: '{n} is full and nods off, one eye open.',
    stroke: '{n} holds still, carefully.',
    hungry: '{n} is getting hungry and says nothing.',
    flinch: '{n} ducks.',
    greet: '{n} peers about: it knows this place.',
  },
  dreamy: {
    munch: '{n} nibbles, half asleep.',
    full: '{n} is full and drifts off.',
    stroke: '{n} sighs and half closes its eyes.',
    hungry: '{n} dreams of food: it is getting hungry.',
    flinch: '{n} startles.',
    greet: '{n} blinks awake: it knows this place.',
  },
}

/** What `pet` says at a moment, in the voice of its nature. */
export function line(pet: Pet, moment: Moment): string {
  const nature = natureOf(pet)

  return VOICE[nature === 'young' ? 'steady' : nature][moment].replace(
    '{n}',
    () => pet.name,
  )
}
