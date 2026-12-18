import type { Form, Levels, Look, Mood, Pet, Roster, Skill, Stage } from '../types'
import { line, witness } from './nature'

// The rules of the creature's life. Everything here is a pure function of a
// Pet and a time, so a session that was closed for hours catches up exactly.
//
// Nothing here asks the person for care of its own. It is a conversation with
// two sides: what the model reads in a turn feeds it, what it writes makes it
// hungry again, three tokens read making up for one written. Tool calls decide
// the health, and sleep comes after a while with no prompt, stroke or feeding
// and no work under way, or with a full belly. How awake it is belongs to no
// rule here: that is the session's context window, handed in as `energy`
// (100 with an empty window, 0 with a full one). And it grows by what it
// knows, never by the clock: its knowledge is what its vaults hold (see
// notes.ts).

export const MIN = 60_000
export const HOUR = 60 * MIN
/** A gap with no session counts for this much at most. */
export const CAP = 8 * HOUR
/** The knowledge it hatches at, is a child from, and is grown up from. */
export const HATCH = 1
export const CHILD = 30
export const ADULT = 300
/** Without a prompt for this long the creature falls asleep. */
export const IDLE_MS = 15 * MIN
/** The most one turn, or one portion by hand, feeds. */
export const FOOD_MAX = 20
/** What a thousand tokens of balance are worth in food. */
export const HUNGER = 2
/** Three tokens read make up for one written. */
export const READ_PER_WRITTEN = 3
/**
 * One turn makes it no hungrier than this, however long the model went on:
 * a third of what one turn can feed, so that a long task does not starve it.
 */
export const HUNGER_MAX = FOOD_MAX / 3
/** A meal that fills it to the top sends it to sleep for this long at most. */
export const NAP_MS = 3 * MIN
/** With less food than this left, the nap is over: hunger wakes it. */
export const NAP_FLOOR = 30
/** What one tool call does to the health: one that worked, one that failed. */
export const TOOL_OK = 1
export const TOOL_BAD = 7
/** What a stroke is worth to the mood. */
export const PLAY = 10
export const LOOKS: readonly Look[] = ['mauz', 'hund', 'maus', 'hase', 'adler', 'phoenix', 'drache']
/** The English name of each kind: its folder under Documents/Pet, unless the pet has a `den`. */
export const KIND: Record<Look, string> = {
  mauz: 'cat',
  hund: 'dog',
  maus: 'mouse',
  hase: 'rabbit',
  adler: 'eagle',
  phoenix: 'phoenix',
  drache: 'dragon',
}
/** What each kind is called until the person names it. */
export const NAMES: Record<Look, string> = {
  mauz: 'Mauz',
  hund: 'Bello',
  maus: 'Pieps',
  hase: 'Hoppel',
  adler: 'Aar',
  phoenix: 'Funke',
  drache: 'Fauch',
}

/**
 * Where the four kinds of the versions before this one went: a hedgehog is a
 * dragon now and a bird an eagle, each keeping the folder its notes are in.
 */
const MOVED: Record<string, { look: Look; den?: string }> = {
  igel: { look: 'drache', den: 'hedgehog' },
  mauz: { look: 'mauz' },
  piep: { look: 'adler', den: 'bird' },
  hund: { look: 'hund' },
}
const OLD_LOOKS = Object.keys(MOVED)

/** The creature after something happened, the line it says and its sign. */
export type Outcome = { pet: Pet; text: string; mark: string }

const clamp = (n: number): number => Math.max(0, Math.min(100, n))

/** What a minute of sleep mends. */
const MEND = 100 / 600

export function newPet(now: number, look: Look = 'mauz'): Pet {
  return {
    v: 2,
    name: NAMES[look],
    look,
    bornAt: now,
    at: now,
    aktiv: now,
    satt: 60,
    laune: 70,
    wach: 100,
    gesund: 100,
    isAsleep: false,
    lore: 0,
  }
}

const NEEDS = ['satt', 'laune', 'wach', 'gesund'] as const

function hasBasics(pet: Record<string, unknown>, looks: readonly string[]): boolean {
  return (
    typeof pet.name === 'string' &&
    looks.some(look => look === pet.look) &&
    ['bornAt', 'at', ...NEEDS].every(key => Number.isFinite(pet[key])) &&
    typeof pet.isAsleep === 'boolean'
  )
}

const isRecord = (value: unknown): boolean =>
  value === undefined || (typeof value === 'object' && value !== null)

/** Whether a stored value is a creature of version 2 whose kind is one of `looks`. */
function isPetOf(value: unknown, looks: readonly string[]): boolean {
  if (typeof value !== 'object' || value === null) {
    return false
  }

  const pet = value as Record<string, unknown>

  return (
    pet.v === 2 &&
    hasBasics(pet, looks) &&
    Number.isFinite(pet.aktiv) &&
    (pet.nap === undefined || Number.isFinite(pet.nap)) &&
    (pet.lore === undefined || Number.isFinite(pet.lore)) &&
    isRecord(pet.skills) &&
    isRecord(pet.seen) &&
    isRecord(pet.know) &&
    isRecord(pet.form) &&
    (pet.den === undefined || typeof pet.den === 'string')
  )
}

/** Whether a stored value is a creature this version wrote. */
export function isPet(value: unknown): value is Pet {
  return isPetOf(value, LOOKS)
}

/** The pet of an older kind as it is now: a hedgehog the dragon, a bird the eagle, the rest as it was. */
function moveOf(pet: Record<string, unknown>): Pet {
  const to = MOVED[String(pet.look)]

  if (!to || to.look === pet.look) {
    return pet as Pet
  }

  return { ...pet, look: to.look, den: to.den } as Pet
}

/**
 * The creature a stored value stands for: itself when this version wrote it,
 * the same creature under today's rules when the first version did (one that
 * had gone comes back as an egg of its name), null for anything else. A
 * hedgehog or bird of either version is a dragon or eagle now.
 */
export function upgrade(value: unknown, now: number): Pet | null {
  if (isPet(value)) {
    return value
  }

  if (typeof value !== 'object' || value === null) {
    return null
  }

  const old = value as Record<string, unknown>

  if (isPetOf(value, OLD_LOOKS)) {
    return moveOf(old)
  }

  if (old.v !== 1 || !hasBasics(old, OLD_LOOKS)) {
    return null
  }

  const kept = value as Pick<Pet, 'name' | 'bornAt' | 'at' | (typeof NEEDS)[number]>
  const to = MOVED[String(old.look)] as { look: Look; den?: string }
  const den = to.den === undefined ? {} : { den: to.den }

  if (old.isGone === true) {
    return { ...newPet(now, to.look), ...den, name: kept.name }
  }

  return {
    v: 2,
    name: kept.name,
    look: to.look,
    ...den,
    bornAt: kept.bornAt,
    at: kept.at,
    aktiv: kept.at,
    satt: clamp(kept.satt),
    laune: clamp(kept.laune),
    wach: clamp(kept.wach),
    gesund: clamp(kept.gesund),
    isAsleep: old.isAsleep === true,
  }
}

/**
 * The most it ever knew. A pet stored before growth went by knowledge has
 * none on record: what its age had made of it then stands in, so it stays
 * what it was (a minute for the egg, an hour for the baby, a day for the child).
 */
export function loreOf(pet: Pet): number {
  if (pet.lore !== undefined) {
    return pet.lore
  }

  const age = pet.at - pet.bornAt

  if (age < MIN) {
    return 0
  }

  if (age < HOUR) {
    return HATCH
  }

  return age < 24 * HOUR ? CHILD : ADULT
}

/** How far it has grown: by what it knows, never by its age. */
export function stageOf(pet: Pet): Stage {
  const lore = loreOf(pet)

  if (lore < HATCH) {
    return 'ei'
  }

  if (lore < CHILD) {
    return 'baby'
  }

  return lore < ADULT ? 'kind' : 'gross'
}

/** How the creature feels, `energy` being what the context window leaves it. */
export function moodOf(pet: Pet, energy = 100): Mood {
  if (pet.isAsleep) {
    return 'schlaf'
  }

  if (pet.gesund < 30) {
    return 'krank'
  }

  if (pet.satt < 25) {
    return 'hungrig'
  }

  if (energy < 20) {
    return 'muede'
  }

  if (pet.laune < 25) {
    return 'traurig'
  }

  return pet.laune >= 70 && pet.satt >= 50 ? 'froh' : 'normal'
}

/**
 * One minute of life, applied to `pet` in place. Nothing happens in the egg,
 * and time alone makes it no hungrier: that is the model's doing.
 */
function minute(pet: Pet): void {
  if (stageOf(pet) === 'ei') {
    return
  }

  if (pet.nap && pet.at > pet.nap) {
    pet.nap = 0
    pet.isAsleep = false
  }

  // Hunger ends any sleep, a nap and the sleep of idleness alike.
  if (pet.isAsleep && pet.satt < NAP_FLOOR) {
    pet.nap = 0
    pet.isAsleep = false
  }

  if (pet.isAsleep) {
    // Asleep it mends. Hunger is the same asleep as awake, in a nap too: the
    // model's doing alone.
    pet.gesund = clamp(pet.gesund + MEND)

    return
  }

  // Awake it is bored after eight hours, sooner while it is poorly.
  const isPoorly = pet.satt < 20 || pet.gesund < 30
  pet.laune = clamp(pet.laune - 100 / 480 - (isPoorly ? 0.2 : 0))

  if (pet.at - pet.aktiv >= IDLE_MS && pet.satt >= NAP_FLOOR) {
    pet.isAsleep = true
    pet.seen = { ...pet.seen, dozes: (pet.seen?.dozes ?? 0) + 1 }
  }
}

/**
 * The creature as it stands at `now`: whole minutes are lived one by one, at
 * most CAP of them for one gap, and a nap that is over by `now` has ended.
 * Answers `pet` itself when nothing changed.
 */
export function advance(pet: Pet, now: number): Pet {
  const gap = now - pet.at
  const isNapOver = Boolean(pet.nap) && now >= (pet.nap ?? 0)

  if (gap < MIN && !isNapOver) {
    return pet
  }

  const steps = Math.min(Math.floor(Math.max(gap, 0) / MIN), CAP / MIN)
  const next: Pet = { ...pet }

  for (let i = 0; i < steps; i++) {
    next.at += MIN
    minute(next)
  }

  next.at = gap > CAP ? now : pet.at + steps * MIN

  // A nap ends on the second, not with the next whole minute.
  if (next.nap && now >= next.nap) {
    next.nap = 0
    next.isAsleep = false
  }

  return next
}

/** A count that is negative or not finite counts as nothing. */
const count = (n: number): number => (Number.isFinite(n) && n > 0 ? n : 0)

/**
 * What a turn is worth in food: positive feeds, negative makes hungry.
 * `read` are the tokens new to the context, `written` the model's output.
 * Asleep, what is read feeds nothing; what is written still costs.
 */
export function balance(read: number, written: number, isAsleep = false): number {
  const net = ((isAsleep ? 0 : count(read) / READ_PER_WRITTEN) - count(written)) / 1000

  return Math.max(-HUNGER_MAX, Math.min(FOOD_MAX, net * HUNGER))
}

/** The creature is full: it falls asleep for a nap, which ends after NAP_MS or when hunger wakes it. */
function nodOff(pet: Pet, now: number, satt: number): Outcome {
  return {
    pet: witness({ ...pet, satt, isAsleep: true, nap: now + NAP_MS }, { naps: 1 }),
    text: line(pet, 'full'),
    mark: 'nom',
  }
}

/**
 * The model finished a turn that read `read` tokens and wrote `written`: what
 * it read feeds the creature, what it wrote makes it hungry. A meal that fills
 * it to the top sends it off for a nap, and hunger wakes it again.
 */
export function digest(pet: Pet, now: number, read: number, written: number): Outcome {
  if (stageOf(pet) === 'ei') {
    return { pet, text: '', mark: '' }
  }

  const change = balance(read, written, pet.isAsleep)
  const satt = clamp(pet.satt + change)

  if (satt === pet.satt) {
    return { pet, text: '', mark: '' }
  }

  if (pet.isAsleep) {
    return satt < NAP_FLOOR
      ? {
          pet: { ...pet, satt, nap: 0, isAsleep: false },
          text: `${pet.name} wakes up hungry.`,
          mark: '!',
        }
      : { pet: { ...pet, satt }, text: '', mark: '' }
  }

  if (satt >= 100 && pet.satt < 100) {
    return nodOff(pet, now, satt)
  }

  if (change >= 1) {
    return { pet: { ...pet, satt }, text: line(pet, 'munch'), mark: 'nom' }
  }

  if (satt < 25 && pet.satt >= 25) {
    return {
      pet: witness({ ...pet, satt }, { hungers: 1 }),
      text: line(pet, 'hungry'),
      mark: '!',
    }
  }

  return { pet: { ...pet, satt }, text: '', mark: '' }
}

/**
 * The person wrote a prompt: they are there. It feeds nothing. It ends the
 * sleep of idleness, but not the nap after a meal.
 */
export function hail(pet: Pet, now: number): Outcome {
  if (stageOf(pet) === 'ei') {
    return { pet: { ...pet, aktiv: now, isAsleep: false }, text: '', mark: '' }
  }

  const here = witness({ ...pet, aktiv: now }, { prompts: 1 })

  if (pet.isAsleep && pet.nap) {
    return { pet: here, text: `${pet.name} sleeps off its meal.`, mark: '' }
  }

  if (pet.isAsleep) {
    return { pet: { ...here, isAsleep: false }, text: `${pet.name} wakes up.`, mark: '' }
  }

  return { pet: here, text: '', mark: '' }
}

/**
 * `/pet feed`: a portion by hand. Not in the egg, not asleep, not when full;
 * a portion that fills it sends it off for a nap, as a turn does.
 */
export function feed(pet: Pet, now: number): Outcome {
  if (stageOf(pet) === 'ei') {
    return { pet, text: 'Nothing stirs in the egg yet.', mark: '' }
  }

  if (pet.isAsleep) {
    return { pet, text: `${pet.name} is asleep. Stroke it awake first.`, mark: '' }
  }

  if (pet.satt >= 100) {
    return { pet, text: `${pet.name} is full.`, mark: '' }
  }

  const satt = clamp(pet.satt + FOOD_MAX)

  if (satt >= 100) {
    return nodOff({ ...pet, aktiv: now }, now, satt)
  }

  return { pet: { ...pet, satt, aktiv: now }, text: line(pet, 'munch'), mark: 'nom' }
}

/**
 * Tool calls came back: `ok` of them worked, `bad` of them failed, and
 * `saves` of those that worked came right after one that had failed.
 */
export function heal(pet: Pet, ok: number, bad: number, saves = 0): Outcome {
  if (stageOf(pet) === 'ei') {
    return { pet, text: '', mark: '' }
  }

  const gesund = clamp(pet.gesund + ok * TOOL_OK - bad * TOOL_BAD)
  const lived = witness(pet, { fails: bad, saves })

  if (gesund === pet.gesund) {
    return { pet: lived, text: '', mark: '' }
  }

  return {
    pet: { ...lived, gesund },
    text: bad > 0 ? line(pet, 'flinch') : '',
    mark: bad > 0 ? 'au' : '',
  }
}

/**
 * A stroke: the creature enjoys it, which lifts its mood, unless it is still
 * in the egg or the context window has left it too tired. A sleeper it wakes,
 * and that is all it does then.
 */
export function stroke(pet: Pet, energy = 100): Outcome {
  if (stageOf(pet) === 'ei') {
    return { pet, text: 'Nothing stirs in the egg yet.', mark: '' }
  }

  // Any stroke is presence: idleness counts from it, on the creature's own clock.
  if (pet.isAsleep) {
    return {
      pet: { ...pet, isAsleep: false, nap: 0, aktiv: pet.at },
      text: `${pet.name} wakes under your hand.`,
      mark: '',
    }
  }

  if (energy < 10) {
    return { pet: { ...pet, aktiv: pet.at }, text: `${pet.name} is too tired to enjoy it.`, mark: '' }
  }

  return {
    pet: witness({ ...pet, laune: clamp(pet.laune + PLAY), aktiv: pet.at }, { plays: 1 }),
    text: line(pet, 'stroke'),
    mark: '<3',
  }
}

/**
 * The session is at work: an awake creature stays so, and a sleeper sleeps
 * on. Answers `pet` itself unless it is hatched, awake and has not been
 * attended to for a minute.
 */
export function attend(pet: Pet, now: number): Pet {
  if (stageOf(pet) === 'ei' || pet.isAsleep || now - pet.aktiv < MIN) {
    return pet
  }

  return { ...pet, aktiv: now }
}

/** The line for a creature that hatched or grew between two moments, else ''. */
export function growth(before: Pet, after: Pet): string {
  const was = stageOf(before)
  const is = stageOf(after)

  if (was === is) {
    return ''
  }

  if (was === 'ei') {
    return `${after.name} has hatched!`
  }

  return is === 'gross' ? `${after.name} is grown up now.` : `${after.name} has grown.`
}

/** What changed by itself between two moments, as one line; '' for nothing. */
export function news(before: Pet, after: Pet): string {
  if (after.isAsleep && !before.isAsleep) {
    return `${after.name} fell asleep.`
  }

  return before.nap && !after.nap && !after.isAsleep
    ? `${after.name} wakes from its nap.`
    : ''
}

/** Two things that happen to it one after the other; the later line and sign win. */
export function chain(first: Outcome, second: (pet: Pet) => Outcome): Outcome {
  const next = second(first.pet)

  return { pet: next.pet, text: next.text || first.text, mark: next.mark || first.mark }
}

// What it is good at. Surviving is not all there is to a pet. Four of its
// skills are no counters kept here: they are read off what it has noted in
// the vault of the project it works in, rated note by note (notes.ts), so a
// pet is as good as it knows the place. The fifth, its bond with the person,
// is the only one it carries from project to project by itself.

export const SKILLS: readonly Skill[] = ['craft', 'scout', 'grit', 'focus', 'bond']

export const SKILL_NAME: Record<Skill, string> = {
  craft: 'Craft',
  scout: 'Scout',
  grit: 'Grit',
  focus: 'Focus',
  bond: 'Bond',
}

/** What a pet is called after the skill it is best at. */
const CALLING: Record<Skill, string> = {
  craft: 'builder',
  scout: 'explorer',
  grit: 'fighter',
  focus: 'thinker',
  bond: 'companion',
}

export const MAX_LEVEL = 10
/** The bond the first level takes; each further one takes more (the square). */
export const LEVEL_XP = 25

/** What the person's company is worth to the bond. */
export const BOND = {
  /** A prompt the person wrote. */
  prompt: 2,
  /** A stroke that lifted its mood. */
  play: 1,
} as const

/** What each kind takes in half again as well as the others. */
export const BENT: Record<Look, Skill> = {
  mauz: 'scout',
  hund: 'bond',
  maus: 'craft',
  hase: 'focus',
  adler: 'focus',
  phoenix: 'grit',
  drache: 'grit',
}

export const NO_LEVELS: Levels = { craft: 0, scout: 0, grit: 0, focus: 0, bond: 0 }

/** The level some bond makes: 25 for the first, 100 for the second, 2500 for the tenth and last. */
export function levelOf(xp: number): number {
  return Math.min(MAX_LEVEL, Math.floor(Math.sqrt(Math.max(xp, 0) / LEVEL_XP)))
}

/** Its levels where it last worked; its bond is its own everywhere. */
export function levelsOf(pet: Pet): Levels {
  return {
    ...NO_LEVELS,
    ...pet.form?.levels,
    bond: levelOf(pet.skills?.bond ?? 0),
  }
}

/** The sum of its levels: how far it has come, 50 at most. */
export function rankOf(pet: Pet): number {
  const levels = levelsOf(pet)

  return SKILLS.reduce((sum, skill) => sum + levels[skill], 0)
}

/** What it is called after its best skill; a beginner while it has no level. */
export function callingOf(pet: Pet): string {
  const levels = levelsOf(pet)
  let best: Skill | null = null

  for (const skill of SKILLS) {
    if (levels[skill] > 0 && (best === null || levels[skill] > levels[best])) {
      best = skill
    }
  }

  return best === null ? 'beginner' : CALLING[best]
}

/**
 * How well it learns in a mood: best when happy, badly when it is poorly.
 * Sleep is no mood here (see `weightOf`): a pet learns asleep as it would awake.
 */
export function zeal(mood: Mood): number {
  if (mood === 'froh') {
    return 1.5
  }

  if (mood === 'normal') {
    return 1
  }

  return mood === 'krank' ? 0.25 : 0.5
}

/**
 * How much one sighting counts for a skill: more for a pet that is kept well
 * (fed, played with, healthy, rested), and half again as much in the skill
 * its kind has a bent for. Being asleep changes nothing, so a long task of
 * the model's, with no prompt for an hour, teaches it as well as a conversation.
 */
export function weightOf(pet: Pet, skill: Skill, energy = 100): number {
  const rate = zeal(moodOf({ ...pet, isAsleep: false }, energy))

  return rate * (BENT[pet.look] === skill ? 1.5 : 1)
}

/** What one sighting counts for each skill right now. */
export function weightsOf(pet: Pet, energy = 100): Record<Skill, number> {
  return {
    craft: weightOf(pet, 'craft', energy),
    scout: weightOf(pet, 'scout', energy),
    grit: weightOf(pet, 'grit', energy),
    focus: weightOf(pet, 'focus', energy),
    bond: weightOf(pet, 'bond', energy),
  }
}

/** The person's company deepened its bond by `xp`, taken in as `weightOf` says. Not in the egg. */
export function befriend(pet: Pet, xp: number, energy = 100): Outcome {
  if (stageOf(pet) === 'ei' || xp <= 0) {
    return { pet, text: '', mark: '' }
  }

  const before = pet.skills?.bond ?? 0
  const after = before + xp * weightOf(pet, 'bond', energy)
  const hasRisen = levelOf(after) > levelOf(before)

  return {
    pet: { ...pet, skills: { ...pet.skills, bond: after } },
    text: hasRisen ? `${pet.name} reached Bond ${levelOf(after)}.` : '',
    mark: hasRisen ? '+1' : '',
  }
}

/**
 * What it knows changed: the vault `vault` (a project's id, '' the general
 * one) now holds `points`, and with `form` these are its levels where it
 * works. It grows by the most it ever knew, so forgetting never shrinks it.
 * Says when it hatched or grew, or when a level rose in the same project.
 */
export function grow(pet: Pet, vault: string, points: number, form?: Form): Outcome {
  const held = pet.know?.[vault] ?? 0
  const isSameForm =
    form === undefined ||
    (pet.form !== undefined &&
      pet.form.project === form.project &&
      SKILLS.every(skill => pet.form?.levels[skill] === form.levels[skill]))

  if (held === points && isSameForm) {
    return { pet, text: '', mark: '' }
  }

  const know = { ...pet.know, [vault]: points }
  const total = Object.values(know).reduce((sum, value) => sum + value, 0)
  const next: Pet = {
    ...pet,
    know,
    lore: Math.max(loreOf(pet), total),
    ...(form ? { form } : {}),
  }
  const grown = growth(pet, next)

  if (grown) {
    return { pet: next, text: grown, mark: '+1' }
  }

  if (form && pet.form && pet.form.project === form.project) {
    for (const skill of SKILLS) {
      if (skill !== 'bond' && form.levels[skill] > pet.form.levels[skill]) {
        const where = form.project ? ` in ${form.project}` : ''

        return {
          pet: next,
          text: `${pet.name} reached ${SKILL_NAME[skill]} ${form.levels[skill]}${where}.`,
          mark: '+1',
        }
      }
    }
  }

  return { pet: next, text: '', mark: '' }
}

// Several pets. One of each kind may be raised; one is with the person, the
// others rest, and for those time stands still.

/** A roster of version 4 with only the seven kinds. */
export function isRoster(value: unknown): value is Roster {
  if (typeof value !== 'object' || value === null) {
    return false
  }

  const roster = value as Record<string, unknown>

  if (roster.v !== 4 || !LOOKS.some(look => look === roster.active)) {
    return false
  }

  if (typeof roster.pets !== 'object' || roster.pets === null) {
    return false
  }

  const pets = roster.pets as Record<string, unknown>

  return Object.keys(pets).every(
    key => LOOKS.some(look => look === key) && isPet(pets[key]) && pets[key].look === key,
  )
}

/**
 * The roster a stored value of version 3 becomes, or null when it is none:
 * what that version accepted (the kinds hedgehog, cat, bird and dog), each
 * pet moved to its kind of today and otherwise kept as it was.
 */
export function adopt(value: unknown): Roster | null {
  if (typeof value !== 'object' || value === null) {
    return null
  }

  const old = value as Record<string, unknown>

  if (old.v !== 3 || !OLD_LOOKS.some(look => look === old.active)) {
    return null
  }

  if (typeof old.pets !== 'object' || old.pets === null) {
    return null
  }

  const pets = old.pets as Record<string, unknown>
  const isOld = (key: string): boolean =>
    OLD_LOOKS.some(look => look === key) &&
    isPetOf(pets[key], OLD_LOOKS) &&
    (pets[key] as Pet).look === (key as Pet['look'])

  if (!Object.keys(pets).every(isOld)) {
    return null
  }

  const moved: Roster['pets'] = {}

  for (const key of Object.keys(pets)) {
    const pet = moveOf(pets[key] as Record<string, unknown>)
    moved[pet.look] = pet
  }

  return { v: 4, active: (MOVED[String(old.active)] as { look: Look }).look, pets: moved }
}

/** The folder name of a pet under Documents/Pet: its `den`, else its kind in English. */
export function denOf(pet: Pet): string {
  return pet.den ?? KIND[pet.look]
}

/** The roster the one pet of an earlier version becomes: it alone, with the person. */
export function rosterOf(pet: Pet): Roster {
  return { v: 4, active: pet.look, pets: { [pet.look]: pet } }
}

/** The pet that is with the person; an egg of its kind where none was laid yet. */
export function activeOf(roster: Roster, now: number): Pet {
  return roster.pets[roster.active] ?? newPet(now, roster.active)
}

/**
 * Chooses the pet to raise: the one of kind `look`, an egg where that kind
 * has none yet. One that comes back from its rest is as well as it was when
 * it went, and awake: the time away never happened to it.
 */
export function choose(
  roster: Roster,
  look: Look,
  now: number,
): { roster: Roster; pet: Pet; isNew: boolean } {
  const resting = roster.pets[look]

  if (resting && look === roster.active) {
    return { roster, pet: resting, isNew: false }
  }

  const away = resting ? Math.max(0, now - resting.at) : 0
  const pet: Pet = resting
    ? {
        ...resting,
        bornAt: resting.bornAt + away,
        at: now,
        aktiv: now,
        nap: 0,
        isAsleep: false,
      }
    : newPet(now, look)

  return {
    roster: { ...roster, active: look, pets: { ...roster.pets, [look]: pet } },
    pet,
    isNew: !resting,
  }
}
