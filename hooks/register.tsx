import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, Timer } from 'claude-code'

import type {
  Form,
  Held,
  Levels,
  Look,
  Mood,
  Notes,
  Pet,
  Place,
  Prefs,
  Project,
  Roster,
  Sight,
  Stage,
} from '../types'
import { bar } from './bars'
import { FIGURES } from './figures'
import type { Animal } from './figures'
import type { FieldProps } from './life'
import { line, natureOf } from './nature'
import {
  GENERAL,
  briefOf,
  gateOf,
  isCheck,
  isOpenPath,
  isSamePath,
  nameOf,
  note,
  pagesOf,
  parentOf,
  pointsOf,
  programOf,
  resolvePath,
  skillsIn,
  slash,
  tidyCommand,
  under,
} from './notes'
import type { About, TurnLog } from './notes'
import {
  BENT,
  BOND,
  KIND,
  LOOKS,
  SKILLS,
  SKILL_NAME,
  activeOf,
  adopt,
  advance,
  attend,
  befriend,
  callingOf,
  chain,
  choose,
  denOf,
  digest,
  feed,
  grow,
  hail,
  heal,
  isRoster,
  levelsOf,
  loreOf,
  moodOf,
  newPet,
  news,
  rankOf,
  rosterOf,
  stageOf,
  stroke,
  upgrade,
  weightsOf,
} from './sim'
import type { Outcome } from './sim'
import { SCENE_WIDTH, bandRows, eggRows, restRows } from './scene'
import { dirOf, load, projectOf, reset, save, wipe } from './vault'

// The pets live in the store, shared by every session and kept between them;
// the state below is this session's copy for drawing.
const ROSTER_KEY = 'pets'
/** Where version 0.4 and 0.5 kept their pets, of the four kinds then: adopted once, then left alone. */
const OLD_ROSTER_KEY = 'roster'
/** Where versions before 0.4 kept their one pet: adopted once, then left alone. */
const PET_KEY = 'pet'
const PREFS_KEY = 'prefs'

/** The pane with the cards. */
const PANE = 'pets'

const DEFAULT_PREFS: Prefs = { ort: 'seite', hasActions: false, isHidden: false }

/** The two rows of needs that stand under the field. */
const NEED_ROWS = 2

/**
 * The rows from the cell's foot up to the line `floatRows` counts from, at the least. On the terminal that
 * line is the prompt's top, and under it lie the prompt's two rules, a line of input and the row under the
 * prompt. Elsewhere the needs alone are sure to lie under it.
 */
const TERMINAL_BASE = 4

/** A line of dots down a cell's right half: the mark at the left side of the field, where the transcript's text ends. */
const EDGE = '⢸'

/** A card's width with its frame, and the room between two cards; four cards to a row at most. */
const CARD = 34
const CARD_GAP = 2
const CARDS_PER_ROW = 4

const NOBODY: Held = { pet: null, meals: 0, stars: 0, strokes: 0 }

const petAtom = atom({ plugin: 'pet', key: 'pet' } as const, NOBODY, {
  shape: 'pet-3',
})
const rosterAtom = atom({ plugin: 'pet', key: 'roster' } as const, null, {
  shape: 'roster-4',
})
const prefsAtom = atom({ plugin: 'pet', key: 'prefs' } as const, DEFAULT_PREFS, {
  shape: 'prefs-1',
})
const frame = atom({ plugin: 'pet', key: 'frame' } as const, 0)
const said = atom({ plugin: 'pet', key: 'said' } as const, '')
const mark = atom({ plugin: 'pet', key: 'mark' } as const, '')
const isNapping = atom({ plugin: 'pet', key: 'isNapping' } as const, false)
const energy = atom({ plugin: 'pet', key: 'energy' } as const, 100)
const told = atom({ plugin: 'pet', key: 'told' } as const, '')

/** The pet that is with the person, or null before the session has read it. */
const petOf = async ($: EngineInterface): Promise<Pet | null> => (await read($, petAtom)).pet

// What the person reads is English; the values kept in the store are not
// renamed, so a creature an earlier version hatched lives on.
const STAGE: Record<Stage, string> = {
  ei: 'egg',
  baby: 'baby',
  kind: 'child',
  gross: 'adult',
}

const MOOD: Record<Mood, string> = {
  froh: 'happy',
  normal: 'fine',
  hungrig: 'hungry',
  traurig: 'sad',
  muede: 'tired',
  schlaf: 'asleep',
  krank: 'sick',
}

/** Each kind as the pictures name it: the cat is `katze` there. */
const ANIMAL: Record<Look, Animal> = {
  mauz: 'katze',
  hund: 'hund',
  maus: 'maus',
  hase: 'hase',
  adler: 'adler',
  phoenix: 'phoenix',
  drache: 'drache',
}

/** What `/pet choose` also takes: the names the dragon and the eagle had as hedgehog and bird. */
const FORMERLY: Record<string, Look> = { hedgehog: 'drache', bird: 'adler' }

const PLACE: Record<string, Place> = { side: 'seite', top: 'oben' }

/**
 * What `table` holds under a typed `word` itself: never what every object
 * answers to, `__proto__` or `constructor`.
 */
const own = <T,>(table: Record<string, T>, word: string): T | undefined =>
  Object.hasOwn(table, word) ? table[word] : undefined

const PLACED: Record<Place, string> = {
  seite: 'The pet now sits beside the prompt.',
  oben: 'The pet now sits in the row above the prompt.',
}

const RULES =
  'It eats what Claude reads and is made hungry by what Claude writes: three ' +
  'tokens read make up for one written, and a turn feeds at most 20 and costs ' +
  'at most a third of that. /pet feed gives it a portion by hand. A full belly ' +
  'means a sleep of three minutes, or until its food falls below 30; asleep it ' +
  'cannot be fed, and a stroke wakes it. A click or a rub strokes it, failed ' +
  'tool calls cost it health, and after 15 minutes with no prompt, stroke or ' +
  'feeding and no work under way it falls asleep, unless its food is below ' +
  '30. Its energy mirrors the context window, the fuller the more tired: ' +
  'sleep alone does not rest it, a compaction does, by as much as the context ' +
  'shrinks.\n' +
  'It grows by what it knows, never by time. It watches which files and ' +
  'commands the work uses and how they go, and keeps notes of that: a vault ' +
  'for each project under Documents/Pet, and one for what holds everywhere. ' +
  'Each note is rated in stars, by how often it was confirmed and how fresh ' +
  'it is. The stars are its skills in that project (the files it knows its ' +
  'Scout, commands that work its Craft, what worked after a failure its Grit, ' +
  'days of work its Focus); your prompts and strokes are its Bond. All its stars ' +
  'together are its lore: it hatches at 1, is a child from 30 and grown up ' +
  'from 300. A happy pet learns fastest, and each kind has one skill it ' +
  'learns half again as fast.\n' +
  'What it knows it tells Claude when work starts in a project, and at the ' +
  'end of a turn it may step in: when the turn ended on a command it has ' +
  'seen fail and it knows what worked next, or when the check that follows ' +
  'edits there was left out.'

const HELP =
  'Commands: /pet (the cards) | status | feed | notes [on|off] | gate <on|off> | forget | ' +
  `choose <${LOOKS.map(look => KIND[look]).join('|')}> | pet | name <name> | place <side|top> | ` +
  'actions <on|off> | hide | show'

/** The kind's name with its article: a cat, an eagle. */
const aKind = (look: Look): string => `${/^[aeiou]/.test(KIND[look]) ? 'an' : 'a'} ${KIND[look]}`

function isPrefs(value: unknown): value is Prefs {
  if (typeof value !== 'object' || value === null) {
    return false
  }

  const prefs = value as Record<string, unknown>

  return (
    (prefs.ort === 'seite' || prefs.ort === 'oben') &&
    typeof prefs.hasActions === 'boolean' &&
    typeof prefs.isHidden === 'boolean'
  )
}

// What the spinner last said the turn is doing, heard as it is drawn.
let mode = ''

// Whether the cell beside the prompt was drawn when a surface last asked for
// it: where it was, the band above the prompt stays away.
const beside = new Map<string, boolean>()

// The surfaces on which the figure's click module failed, and why: there the
// figure is drawn as plain text until the mod reloads, which starts this over.
const faulted = new Set<string>()
let fault = ''

let hush: Timer | undefined
let fade: Timer | undefined
let wake: Timer | undefined

/**
 * What the field counts after a change that came with `mark`: a meal for
 * `nom`, stars for `+1`, and `strokes` given by command or button. The one
 * place a sign becomes a count; the field plays what a count rose by.
 */
function counted(held: Held, mark: string, strokes: number): Held {
  return {
    ...held,
    meals: held.meals + (mark === 'nom' ? 1 : 0),
    stars: held.stars + (mark === '+1' ? 1 : 0),
    strokes: held.strokes + strokes,
  }
}

/**
 * Shows what just happened: the line in the band for a few seconds and the
 * sign beside the figure for a moment. Answers the line; null shows nothing.
 */
async function show(
  $: EngineInterface,
  out: { text: string; mark: string } | null,
): Promise<string> {
  if (out === null) {
    return ''
  }

  if (out.text) {
    hush?.cancel()
    await update($, said, () => out.text)
    hush = $.clock.after(8000, () => {
      void update($, said, () => '').catch(() => undefined)
    })
  }

  if (out.mark) {
    fade?.cancel()
    await update($, mark, () => out.mark)
    fade = $.clock.after(3000, () => {
      void update($, mark, () => '').catch(() => undefined)
    })

    if ((out.mark === '+1' || out.mark === '!') && out.text) {
      // Beside the prompt there is no room for words: growing, a new level
      // and what it wants noticed are a toast.
      $.ui.toast(out.text)
    }
  }

  return out.text
}

/** What a word about the pets answers while another version's pets are stored. */
const LEFT_ALONE =
  'These pets were saved by another version of pet, and this one leaves them as they are.'

/**
 * Whether what the store holds under `pets` was saved by another version, in
 * a shape this one does not read: those pets are left as they are. A key
 * never set stands at version 0.
 */
const isForeign = (held: { value: unknown; version: number }): boolean =>
  held.version !== 0 && !isRoster(held.value)

/**
 * Brings the pet that is with the person up to now, applies `change` to it
 * and writes the roster back, again when another session wrote in between.
 * With `pick`, the pet of that kind is first made the one with the person;
 * `strokes` are given by command or button, counted for the field with the
 * change. Answers the change's line and sign, or what happened by itself
 * meanwhile; null where another version's pets are stored, and then nothing
 * is written and nothing changes here.
 */
async function mutate(
  $: EngineInterface,
  change: (pet: Pet, now: number) => Outcome,
  { pick, strokes = 0 }: { pick?: Look; strokes?: number } = {},
): Promise<{ text: string; mark: string } | null> {
  for (let attempt = 0; attempt < 4; attempt++) {
    const now = await $.clock.now()
    const held = await $.store.get(ROSTER_KEY, { isVersioned: true })

    if (isForeign(held)) {
      return null
    }

    // Only where no pets are stored yet, what an earlier version kept, its
    // pets of four kinds or its one pet, moves in; its key is left as it was.
    const stored: Roster = isRoster(held.value)
      ? held.value
      : (adopt(await $.store.get(OLD_ROSTER_KEY)) ??
        rosterOf(upgrade(await $.store.get(PET_KEY), now) ?? newPet(now)))
    const before = activeOf(stored, now)
    const grown = advance(before, now)
    let roster: Roster =
      grown === stored.pets[stored.active]
        ? stored
        : { ...stored, pets: { ...stored.pets, [stored.active]: grown } }
    let current = grown
    const isSwitch = pick !== undefined && pick !== roster.active

    if (pick !== undefined) {
      const chosen = choose(roster, pick, now)
      roster = chosen.roster
      current = chosen.pet
    }

    const out = change(current, now)

    if (out.pet !== current) {
      roster = { ...roster, pets: { ...roster.pets, [roster.active]: out.pet } }
    }

    if (roster !== held.value) {
      const write = await $.store.set(ROSTER_KEY, roster, {
        ifVersion: held.version,
      })

      if (!write.isSet) {
        continue
      }
    }

    // The pet and what the field counts of this change, in one write: the
    // field never sees a mood without the meal that came with it.
    await update($, petAtom, now => counted({ ...now, pet: out.pet }, out.mark, strokes))
    await update($, rosterAtom, () => roster)
    // A nap ends on the second: the session looks again right then, and does
    // not wait for the next half minute or the next prompt.
    wake?.cancel()
    wake =
      out.pet.nap && out.pet.nap > now
        ? $.clock.after(out.pet.nap - now + 100, () => {
            void act($, keep).catch(() => undefined)
          })
        : undefined

    return {
      text: out.text || (isSwitch ? '' : news(before, grown)),
      mark: out.mark,
    }
  }

  return { text: '', mark: '' }
}

/** Whether the session is at work, a turn or an agent running; false where that is not known. */
async function atWork($: EngineInterface): Promise<boolean> {
  try {
    return (await $.session.info()).state?.status === 'busy'
  } catch {
    return false
  }
}

const keep = (pet: Pet): Outcome => ({ pet, text: '', mark: '' })

/**
 * Reads how full this session's context window is: that is how tired the
 * creature is here. Sleep alone does not change it. A fresh session has no
 * reading and starts rested; between a compaction and the next response
 * there is none either, and what the compaction left it stands (see `rest`).
 */
async function sense($: EngineInterface): Promise<void> {
  const { context } = await $.session.usage()

  if (context.percent === undefined) {
    return
  }

  const left = Math.max(0, Math.min(100, 100 - context.percent))

  if (left !== (await read($, energy))) {
    await update($, energy, () => left)
  }
}

/**
 * A compaction is its rest: the energy comes back in the measure the
 * conversation shrank, from `before` tokens to `after`. Where the engine
 * recorded no sizes the window counts as emptied; the next response's
 * reading puts either right.
 */
async function rest(
  $: EngineInterface,
  before: number | undefined,
  after: number | undefined,
): Promise<void> {
  const kept =
    before !== undefined && before > 0 && after !== undefined
      ? Math.max(0, Math.min(1, after / before))
      : 0

  await update($, energy, left => 100 - (100 - left) * kept)
}

async function act(
  $: EngineInterface,
  change: (pet: Pet, now: number) => Outcome,
): Promise<string> {
  return show($, await mutate($, change))
}

/**
 * A stroke, enjoyed if the context window has left the creature awake
 * enough. One the field gave already plays there; one by command or button
 * (`isCounted`) is counted for the field to play.
 */
async function pat($: EngineInterface, isCounted: boolean): Promise<string> {
  const left = await read($, energy)
  const stroked = (held: Pet): Outcome => {
    const out = stroke(held, left)

    // Only a stroke that lifted its mood is one that brought them closer.
    return out.pet.laune > held.laune
      ? chain(out, lifted => befriend(lifted, BOND.play, left))
      : out
  }

  return show($, await mutate($, stroked, { strokes: isCounted ? 1 : 0 }))
}

// What it learns. The session's folder, the project the work is in, and the
// notes read so far are this session's own: a reload asks again.

const EDITS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit'])
const SHELLS = new Set(['Bash', 'PowerShell'])

/** While a turn runs, the notes are written this often at most. */
const FLUSH_MS = 60_000

/** The person's home folder; '' where it is not known, and then nothing is noted. */
let home = ''
/** The folder the session works in. */
let folder = ''
/** The project that folder belongs to, if any. */
let anchor: Project | null = null
/** Where the work is: the session's project, else that of the file last touched. */
let here: Project | null = null
/** The notes read or written in this session, by their vault's folder. */
const books = new Map<string, Notes>()
/** What the work showed since the notes were last written. */
let unsaved: { project: Project | null; sight: Sight }[] = []
/** Sights are sorted into projects one after the other, in the order they came. */
let sorting: Promise<unknown> = Promise.resolve()
let writing: Promise<unknown> = Promise.resolve()
let writtenAt = 0
/** Why the notes could not be written last time; '' when they were. */
let trouble = ''
let turn: TurnLog = { edits: 0, checks: [], failed: '' }
/** The command that failed last and waits for the one that works in its place. */
let stumble = ''
/** Whether the pet has stepped in since the person last wrote. */
let hasGated = false
/** Whether a person is at the prompt: in a run nobody watches it only learns. */
let isAttended = true

/** The pet's folder under Documents/Pet, where its vaults are. */
const baseOf = (pet: Pet): string => `${home}/Documents/Pet/${denOf(pet)}`

const aboutOf = (pet: Pet, levels: Levels): About => ({
  name: pet.name,
  kind: KIND[pet.look],
  stage: STAGE[stageOf(pet)],
  nature: natureOf(pet),
  levels,
})

async function book(
  $: EngineInterface,
  dir: string,
  project: Project | null,
  now: number,
): Promise<Notes> {
  const known = books.get(dir)

  if (known) {
    return known
  }

  const notes = await load($, dir, project, now)
  books.set(dir, notes)

  return notes
}

/** The two vaults that count where the work is: the project's, and the general one. */
async function shelf($: EngineInterface, pet: Pet, now: number) {
  const base = baseOf(pet)
  const general = await book($, `${base}/${GENERAL}`, null, now)
  const dir = here ? await dirOf($, base, here) : ''
  const notes = dir ? await book($, dir, here, now) : null

  return { base, general, dir, notes }
}

/**
 * Says how good the pet is where the work is now: its levels there, read off
 * the two vaults. Called when the session starts, when the work moves to
 * another project, and when another pet comes.
 */
async function reform($: EngineInterface): Promise<void> {
  const pet = await petOf($)
  const prefs = await read($, prefsAtom)

  if (pet === null || !home || prefs.tells === false) {
    return
  }

  const now = await $.clock.now()
  const { general, dir, notes } = await shelf($, pet, now)
  const form: Form = { project: here?.name ?? '', levels: skillsIn(notes, general, now) }
  await show(
    $,
    await mutate($, held =>
      chain(grow(held, GENERAL, pointsOf(general, now)), next =>
        grow(next, dir ? nameOf(dir) : GENERAL, pointsOf(notes ?? general, now), form),
      ),
    ),
  )
}

/**
 * What a tool call showed: a file read or changed, a command that worked or
 * failed, and a command that worked right after another of its program had
 * failed. What the turn did is kept for the gate at its end.
 */
function watch(
  $: EngineInterface,
  tool: string,
  input: Record<string, unknown>,
  hasFailed: boolean,
): void {
  if (SHELLS.has(tool)) {
    const command = typeof input.command === 'string' ? input.command : ''
    const tidy = tidyCommand(command)

    if (!command) {
      return
    }

    turn.failed = hasFailed ? tidy : ''

    if (!hasFailed && tidy && turn.edits > 0 && isCheck(tidy) && !turn.checks.includes(tidy)) {
      turn.checks.push(tidy)
    }

    const failedBefore = stumble
    const isFix =
      !hasFailed &&
      failedBefore !== '' &&
      tidy !== '' &&
      tidy !== failedBefore &&
      programOf(tidy) !== '' &&
      programOf(tidy) === programOf(failedBefore)

    if (hasFailed) {
      stumble = tidy
    } else if (isFix) {
      stumble = ''
    }

    sorting = sorting.then(() => {
      unsaved.push({ project: here, sight: { kind: 'run', command, ok: !hasFailed } })

      if (isFix) {
        unsaved.push({ project: here, sight: { kind: 'fix', command: failedBefore, fix: tidy } })
      }
    })

    return
  }

  const path =
    typeof input.file_path === 'string'
      ? input.file_path
      : typeof input.notebook_path === 'string'
        ? input.notebook_path
        : ''

  if (!path || hasFailed || (tool !== 'Read' && !EDITS.has(tool))) {
    return
  }

  const isEdit = EDITS.has(tool)

  if (isEdit) {
    turn.edits += 1
  }

  // On Windows a path may come the way Git Bash spells it: /c/Users/...
  const spelled = /^[A-Za-z]:/.test(home)
    ? slash(path).replace(/^\/([A-Za-z])\//, (_, drive: string) => `${drive.toUpperCase()}:/`)
    : path
  const full = resolvePath(folder, spelled)

  if (!home || !isOpenPath(full) || under(`${home}/Documents/Pet`, full) !== null) {
    return
  }

  sorting = sorting
    .then(async () => {
      const project = await projectOf($, parentOf(full) ?? full, home)
      const inside = project ? under(project.root, full) : null

      if (!project || inside === null) {
        return
      }

      // A session that started outside every project follows the work.
      if (!anchor && (here === null || !isSamePath(here.root, project.root))) {
        here = project
      }

      unsaved.push({ project, sight: { kind: 'file', path: inside, isEdit } })
    })
    .catch(() => undefined)
}

async function writeNotes($: EngineInterface): Promise<void> {
  await sorting
  const batch = unsaved
  unsaved = []
  const pet = await petOf($)
  const prefs = await read($, prefsAtom)

  if (batch.length === 0 || pet === null || !home || prefs.tells === false) {
    return
  }

  const now = await $.clock.now()
  writtenAt = now
  const weights = weightsOf(pet, await read($, energy))
  const base = baseOf(pet)
  const generalDir = `${base}/${GENERAL}`
  // Read anew: another session may have written since.
  const open = new Map<string, { before: Notes; notes: Notes }>()
  const take = async (dir: string, project: Project | null, sight: Sight) => {
    let held = open.get(dir)

    if (!held) {
      const fresh = await load($, dir, project, now)
      held = { before: fresh, notes: fresh }
      open.set(dir, held)
    }

    held.notes = note(held.notes, sight, weights, now)
  }

  for (const { project, sight } of batch) {
    if (project) {
      await take(await dirOf($, base, project), project, sight)
    }

    if (sight.kind === 'run' || sight.kind === 'fix') {
      await take(generalDir, null, sight)
    }
  }

  const general = open.get(generalDir)?.notes ?? (await book($, generalDir, null, now))
  const worth: [string, number][] = []

  for (const [dir, held] of open) {
    books.set(dir, held.notes)

    if (held.notes === held.before) {
      continue
    }

    const levels =
      dir === generalDir ? skillsIn(null, held.notes, now) : skillsIn(held.notes, general, now)

    try {
      books.set(dir, await save($, dir, held.notes, pagesOf(held.notes, aboutOf(pet, levels), now)))
      trouble = ''
    } catch (error) {
      trouble = error instanceof Error ? error.message : String(error)
    }

    worth.push([nameOf(dir), pointsOf(held.notes, now)])
  }

  const hereDir = here ? await dirOf($, base, here) : ''
  const notes = hereDir ? await book($, hereDir, here, now) : null
  const form: Form = { project: here?.name ?? '', levels: skillsIn(notes, general, now) }
  await show(
    $,
    await mutate($, held => {
      let out = keep(held)

      for (const [vault, points] of worth) {
        out = chain(out, next => grow(next, vault, points))
      }

      return chain(out, next =>
        grow(next, hereDir ? nameOf(hereDir) : GENERAL, pointsOf(notes ?? general, now), form),
      )
    }),
  )
}

/** Writes what the work showed into the vaults, one writing after the other. */
function flush($: EngineInterface): Promise<void> {
  const done = writing.then(() => writeNotes($)).catch(() => undefined)
  writing = done

  return done
}

/**
 * What the pet tells Claude with the person's prompt: its notes on the
 * project the work is in, once for each project, and again after the
 * conversation was compacted. '' when there is nothing to tell.
 */
async function tell($: EngineInterface): Promise<string> {
  const pet = await petOf($)
  const prefs = await read($, prefsAtom)

  if (!isAttended || pet === null || !home || prefs.tells === false || stageOf(pet) === 'ei') {
    return ''
  }

  const key = `${pet.look}:${here?.root ?? ''}`

  if ((await read($, told)) === key) {
    return ''
  }

  const now = await $.clock.now()
  const { general, notes } = await shelf($, pet, now)
  const text = briefOf(pet.name, notes, general, skillsIn(notes, general, now), now)

  if (!text) {
    return ''
  }

  await update($, told, () => key)
  await show($, { text: line(pet, 'greet'), mark: '' })

  return text
}

/**
 * The gate at the end of a turn: where the pet has reason to, it sends
 * Claude back to work with a prompt of its own, once for each prompt the
 * person wrote.
 */
async function gate($: EngineInterface, log: TurnLog): Promise<void> {
  const pet = await petOf($)
  const prefs = await read($, prefsAtom)

  if (
    hasGated ||
    !isAttended ||
    pet === null ||
    !home ||
    prefs.tells === false ||
    prefs.gates === false ||
    stageOf(pet) === 'ei'
  ) {
    return
  }

  const now = await $.clock.now()
  const { general, notes } = await shelf($, pet, now)
  const text = gateOf(pet.name, notes, general, log, now)

  if (!text) {
    return
  }

  hasGated = true
  await show($, { text: `${pet.name} steps in.`, mark: '!' })
  void $.prompt.submit({ text }).catch(() => undefined)
}

const some = (count: number, one: string, many = `${one}s`): string =>
  `${count} ${count === 1 ? one : many}`

/** What it has noted, where that lies, and what it does with it. */
async function notesText($: EngineInterface): Promise<string> {
  const pet = await petOf($)
  const prefs = await read($, prefsAtom)

  if (pet === null) {
    return HELP
  }

  if (!home) {
    return `${pet.name} keeps no notes here: the home folder is not known.`
  }

  await flush($)
  const now = await $.clock.now()
  const { base, general, dir, notes } = await shelf($, pet, now)
  const brief = briefOf(pet.name, notes, general, skillsIn(notes, general, now), now)
  const lines = [
    prefs.tells === false
      ? `${pet.name} takes no notes at the moment, and neither learns nor grows. /pet notes on lets it.`
      : `${pet.name} notes which files and commands the work uses and how they go, never what is in a file or what a command printed.`,
    notes && here
      ? `Here, in ${here.name}: ${some(Object.keys(notes.places).length, 'file')}, ` +
        `${some(Object.keys(notes.recipes).length, 'recipe')}, ` +
        `${some(Object.keys(notes.lessons).length, 'lesson')}, ` +
        `${some(Object.keys(notes.days).length, 'day')}, worth ${pointsOf(notes, now)}. Vault: ${dir}`
      : 'This session works in no project yet: files are noted once the work touches one (a folder with .git, package.json and the like).',
    `Everywhere: ${some(Object.keys(general.ways).length, 'way')} of calling programs, worth ${pointsOf(general, now)}. Vault: ${base}/${GENERAL}`,
    brief
      ? `What it tells Claude when work starts here:\n${brief}`
      : 'It has nothing to tell Claude here yet.',
    prefs.gates === false
      ? 'It does not step in at the end of a turn. /pet gate on lets it.'
      : 'At the end of a turn it may step in, once for each prompt of yours. /pet gate off stops that.',
    '/pet notes off stops the notes, /pet forget drops what it noted in this project.',
  ]

  if (trouble) {
    lines.push(`The notes could not be written last time: ${trouble}`)
  }

  return lines.join('\n')
}

/** Makes the pet of kind `look` the one with the person; the others rest. */
async function swap($: EngineInterface, look: Look): Promise<string> {
  if ((await mutate($, keep)) === null) {
    return ''
  }

  const roster = await read($, rosterAtom)
  const known = roster?.pets[look]
  const isSame = roster?.active === look && known !== undefined
  const out = await mutate($, keep, { pick: look })

  if (out === null) {
    return ''
  }

  const pet = await petOf($)
  const text = isSame
    ? `${pet?.name ?? 'It'} is already with you.`
    : known
      ? `${pet?.name ?? 'It'} is with you again.`
      : `An egg lies in the nest: ${aKind(look)}.`

  // Each pet has its own notes: what this one knows here is read anew.
  await update($, told, () => '')
  await reform($).catch(() => undefined)

  return show($, { text, mark: out.mark })
}

async function prefer(
  $: EngineInterface,
  change: (prefs: Prefs) => Prefs,
): Promise<void> {
  const next = change(await read($, prefsAtom))
  await $.store.set(PREFS_KEY, next)
  await update($, prefsAtom, () => next)
}

// Tool calls come in bursts, so they are counted here and reach the creature
// together a moment later, in one write: what they did to its health. What
// it learned from them goes into its notes, a minute apart at most while a
// turn runs, and at the turn's end.
let worked = 0
let failed = 0
let saved = 0
let hasJustFailed = false
let settle: Timer | undefined

function tally($: EngineInterface, hasFailed: boolean): void {
  if (hasFailed) {
    failed += 1
    hasJustFailed = true
  } else {
    worked += 1
    saved += hasJustFailed ? 1 : 0
    hasJustFailed = false
  }

  settle ??= $.clock.after(1500, () => {
    const [ok, bad, saves] = [worked, failed, saved]
    worked = 0
    failed = 0
    saved = 0
    settle = undefined
    void act($, pet => heal(pet, ok, bad, saves)).catch(() => undefined)
    void sense($).catch(() => undefined)
    void $.clock
      .now()
      .then(now => (now - writtenAt >= FLUSH_MS ? flush($) : undefined))
      .catch(() => undefined)
  })
}

const skillsText = (pet: Pet): string => {
  const levels = levelsOf(pet)

  return SKILLS.map(skill => `${SKILL_NAME[skill]} ${levels[skill]}`).join(' · ')
}

/** What it knows, as a number: what it grows by. */
const loreText = (pet: Pet): string => `lore ${Math.floor(loreOf(pet))}`

function statusText(pet: Pet, left: number): string {
  const stage = stageOf(pet)

  if (stage === 'ei') {
    return 'The egg lies in the nest. It hatches when it has learned its first thing from your work.'
  }

  const nature = natureOf(pet)
  const traits = [STAGE[stage], loreText(pet), ...(nature === 'young' ? [] : [nature])].join(', ')
  const where = pet.form?.project ? ` in ${pet.form.project}` : ''

  const needs = [
    `Food ${Math.round(pet.satt)}`,
    `Mood ${Math.round(pet.laune)}`,
    `Energy ${Math.round(left)}`,
    `Health ${Math.round(pet.gesund)}`,
  ].join(' · ')

  return (
    `${pet.name} (${traits}) is ${MOOD[moodOf(pet, left)]}. ${needs}\n` +
    `${skillsText(pet)} · ${callingOf(pet)}, level ${rankOf(pet)}${where}`
  )
}

/** The words of `/pet` that change or show the pets; `notes` without on or off is one too. */
const PET_WORDS = new Set([
  '',
  'cards',
  'status',
  'play',
  'stroke',
  'pet',
  'feed',
  'forget',
  'choose',
  'look',
  'name',
])

async function runCommand($: EngineInterface, args: string): Promise<string> {
  const [first = '', ...rest] = args.trim().split(/\s+/)
  const word = first.toLowerCase()
  const value = (rest[0] ?? '').toLowerCase()
  const isAboutPets =
    PET_WORDS.has(word) || (word === 'notes' && value !== 'on' && value !== 'off')

  if (isAboutPets && isForeign(await $.store.get(ROSTER_KEY, { isVersioned: true }))) {
    return LEFT_ALONE
  }

  if (word === '' || word === 'cards') {
    await mutate($, keep)
    const opened = await $.ui
      .open({
        id: PANE,
        title: 'Pets',
        focus: true,
        closeOnEscape: true,
        placement: 'full',
      })
      .catch(() => ({ isPlaced: false as const }))

    if (opened.isPlaced) {
      return 'The cards are open: 1 to 7 chooses the pet to raise, Esc closes.'
    }
  }

  if (word === '' || word === 'cards' || word === 'status') {
    await sense($).catch(() => undefined)
    await mutate($, keep)
    const pet = await petOf($)
    const trouble = fault
      ? `\nA click does not reach it until the mod reloads (${fault}).`
      : ''

    return pet
      ? `${statusText(pet, await read($, energy))}${trouble}\n${RULES}\n${HELP}`
      : HELP
  }

  if (word === 'play' || word === 'stroke' || word === 'pet') {
    return pat($, true)
  }

  if (word === 'feed') {
    return act($, feed)
  }

  if (word === 'notes') {
    if (value === 'on' || value === 'off') {
      await prefer($, prefs => ({ ...prefs, tells: value === 'on' }))
      unsaved = []
      await update($, told, () => '')

      if (value === 'on') {
        await reform($).catch(() => undefined)
      }

      return value === 'on'
        ? 'It takes notes again, and tells Claude what it knows.'
        : 'It takes no notes now and tells Claude nothing. What it noted stays where it is.'
    }

    return notesText($)
  }

  if (word === 'gate') {
    if (value !== 'on' && value !== 'off') {
      return 'Whether it may step in at the end of a turn: /pet gate on or off.'
    }

    await prefer($, prefs => ({ ...prefs, gates: value === 'on' }))

    return value === 'on'
      ? 'It may step in at the end of a turn again.'
      : 'It no longer steps in. It still takes notes and tells Claude what it knows.'
  }

  if (word === 'forget') {
    const pet = await petOf($)
    const where = here

    if (pet === null || !home || where === null) {
      return 'There is no project here whose notes it could forget.'
    }

    await sorting
    unsaved = unsaved.filter(entry => entry.project !== where)
    const now = await $.clock.now()
    const { dir, notes } = await shelf($, pet, now)

    if (notes && dir) {
      await wipe($, dir, notes)
      books.delete(dir)
      await mutate($, held => grow(held, nameOf(dir), 0))
    }

    await update($, told, () => '')
    await reform($).catch(() => undefined)

    return `${pet.name} has forgotten what it noted in ${where.name}. What it knows everywhere stays, and it shrinks no smaller for it.`
  }

  if (word === 'choose' || word === 'look') {
    const look = LOOKS.find(one => KIND[one] === value) ?? own(FORMERLY, value)

    if (!look) {
      return `Choose one of: ${LOOKS.map(one => KIND[one]).join(', ')}.`
    }

    return swap($, look)
  }

  if (word === 'hide' || word === 'show') {
    await prefer($, prefs => ({ ...prefs, isHidden: word === 'hide' }))

    return word === 'hide'
      ? 'The pet is hidden and lives on. /pet show brings it back.'
      : 'The pet is back on show.'
  }

  if (word === 'place') {
    const ort = own(PLACE, value)

    if (!ort) {
      return 'Choose one of: side (beside the prompt), top (the row above the prompt).'
    }

    await prefer($, prefs => ({ ...prefs, ort }))

    return PLACED[ort]
  }

  if (word === 'actions') {
    if (value !== 'on' && value !== 'off') {
      return 'The button to pet it: /pet actions on or off.'
    }

    await prefer($, prefs => ({ ...prefs, hasActions: value === 'on' }))

    return value === 'on'
      ? 'The button to pet it now stands above the prompt.'
      : 'The button is hidden.'
  }

  if (word === 'name') {
    const name = rest.join(' ').slice(0, 16)

    if (!name) {
      return 'What should it be called? /pet name <name>'
    }

    return act($, pet => ({
      pet: { ...pet, name },
      text: `Its name is ${name} now.`,
      mark: '',
    }))
  }

  return HELP
}

type Scene = {
  pet: Pet
  /** What the field counts beside it. */
  held: Held
  stage: Stage
  mood: Mood
  isThinking: boolean
  /** What the context window leaves it, 0 to 100. */
  left: number
  /** The sign beside the field's figure: never `<3`, whose hearts the field draws itself. */
  sign: string
  /** The sitting figure on its ground with the sign of the moment beside it, for the band. */
  rows: string[]
}

/** The thought rising beside the figure while the model thinks. */
const bubble = (tick: number): string => ['.', '.o', '.oO', '.oO'][tick % 4] ?? ''

/**
 * What stands beside the figure by itself: sleep, illness, hunger. Up to
 * three characters, '' for nothing; it changes every other second.
 */
function signOf(mood: Mood, tick: number): string {
  const isSecond = tick % 4 >= 2

  if (mood === 'schlaf') {
    return isSecond ? 'zZ' : 'z'
  }

  if (mood === 'krank') {
    return '+'
  }

  if (mood === 'hungrig') {
    return isSecond ? '!' : ''
  }

  return ''
}

/** A pet sitting on its ground, a picture a second: the band, the cards, and the field where its module failed. */
const seatedRows = (look: Look, isEgg: boolean, mood: Mood, tick: number, sign: string): string[] =>
  isEgg
    ? bandRows(eggRows(tick % 4 === 3), '')
    : bandRows(restRows(FIGURES[ANIMAL[look]], mood, tick * 4), sign)

/** The creature as it is drawn right now, or null while there is none. */
async function scene($: EngineInterface, isWorking: boolean): Promise<Scene | null> {
  const held = await read($, petAtom)
  const tick = await read($, frame)
  const moment = await read($, mark)
  const isCompacting = await read($, isNapping)
  const left = await read($, energy)
  const { pet } = held

  if (pet === null) {
    return null
  }

  const stage = stageOf(pet)
  const isEgg = stage === 'ei'
  const mood: Mood = isCompacting && !isEgg ? 'schlaf' : moodOf(pet, left)
  const isThinking = isWorking && mode === 'thinking' && mood !== 'schlaf'
  const idle = isThinking ? bubble(tick) : signOf(mood, tick)
  const sign = isEgg ? '' : moment && moment !== '<3' ? moment : idle
  const rows = seatedRows(pet.look, isEgg, mood, tick, isEgg ? '' : moment || idle)

  return { pet, held, stage, mood, isThinking, left, sign, rows }
}

/**
 * The size of the field beside the prompt, or null where there is no room for one. The field stands on the
 * needs, so it may be as high as the reach and the rows between the needs and the line the reach counts from.
 * `edge` is the column the line of dots at its side takes, where one is to spare.
 */
function fieldSize(
  props: { maxColumns: number; floatColumns: number; floatRows: number },
  surface: string,
): { cols: 15 | 20; rows: 5 | 7 | 9; edge: 0 | 1 } | null {
  const fits = (width: number) => props.maxColumns >= width && props.floatColumns >= width
  const cols = fits(20) ? 20 : fits(15) ? 15 : null

  if (cols === null) {
    return null
  }

  const room = props.floatRows + (surface === 'terminal' ? TERMINAL_BASE - NEED_ROWS : 0)

  return { cols, rows: room >= 9 ? 9 : room >= 7 ? 7 : 5, edge: fits(cols + 1) ? 1 : 0 }
}

/** How many cards stand in each row: as many as fit, four at most, spread so that none stands alone where that can be helped. */
function cardRows(fit: number): number[] {
  const lines = Math.ceil(LOOKS.length / Math.max(1, Math.min(CARDS_PER_ROW, fit)))
  const base = Math.floor(LOOKS.length / lines)

  return Array.from({ length: lines }, (_, line) => base + (line < LOOKS.length % lines ? 1 : 0))
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await update($, said, () => '')
    await update($, mark, () => '')
    await update($, isNapping, () => false)
    // A store that fails here costs the first picture, never the clocks or the command.
    const kept = await $.store.get(PREFS_KEY).catch(() => undefined)

    if (isPrefs(kept)) {
      await update($, prefsAtom, () => kept)
    }

    // Where the session is: its folder, and the project that folder is in.
    home = slash(
      (await $.env.get('USERPROFILE').catch(() => undefined)) ??
        (await $.env.get('HOME').catch(() => undefined)) ??
        '',
    )
    folder = slash(e.cwd)
    reset()
    books.clear()
    unsaved = []
    sorting = Promise.resolve()
    writing = Promise.resolve()
    writtenAt = 0
    trouble = ''
    turn = { edits: 0, checks: [], failed: '' }
    stumble = ''
    hasGated = false
    isAttended = e.isInteractive !== false
    anchor = home ? await projectOf($, folder, home).catch(() => null) : null
    here = anchor

    await sense($).catch(() => undefined)
    await mutate($, keep)
      .then(out => show($, out))
      .catch(() => undefined)
    await reform($).catch(() => undefined)

    // The animation: one frame a second while the creature is on show.
    $.clock.every(1000, () => {
      void read($, prefsAtom)
        .then(prefs =>
          prefs.isHidden ? undefined : update($, frame, n => (n + 1) % 8),
        )
        .catch(() => undefined)
    })
    // Life goes on: every half minute the stored creature is brought up to now.
    $.clock.every(30_000, () => {
      void atWork($)
        .then(isWorking =>
          act($, isWorking ? (pet, now) => ({ pet: attend(pet, now), text: '', mark: '' }) : keep),
        )
        .catch(() => undefined)
      void sense($).catch(() => undefined)
    })

    // Last, and tried again where the name is still taken (by the version
    // this one replaces, while that one is leaving): a failure here costs
    // the command for a moment and never the creature.
    const offer = async (tries: number): Promise<void> => {
      await $.command
        .register({
          name: 'pet',
          description: 'The pets: choose one to raise, how it is, feed, what it knows, pet, name, place',
          argumentHint: '[status|feed|notes|gate|forget|choose|pet|name|place|actions|hide|show]',
        })
        .then(
          () => undefined,
          () => {
            if (tries > 0) {
              $.clock.after(5000, () => {
                void offer(tries - 1)
              })
            }
          },
        )
    }
    await offer(6)

    return next(e)
  })

  on('command.run', { command: 'pet' }, async ($, e) => {
    const text = await runCommand($, e.args)

    return { text, isTextDisplayOnly: true as const }
  })

  // A prompt the person wrote is company it learns from, and ends the sleep of
  // idleness. It is no food. Commands and what the engine or another session
  // sends are no company.
  on('prompt.submit', async ($, e, next) => {
    const isTyped = e.origin.kind === 'composer' || e.origin.kind === 'bridge'

    if (!isTyped || e.isMeta || e.command) {
      return next(e)
    }

    hasGated = false
    // Whatever goes wrong with the pet, the prompt goes on as it was written.
    let brief = ''

    try {
      const left = await read($, energy)
      await act($, (pet, now) =>
        chain(hail(pet, now), hailed => befriend(hailed, BOND.prompt, left)),
      )
      // What it knows of this project goes along, unseen by the person.
      brief = await tell($)
    } catch {
      brief = ''
    }

    return next(brief ? { ...e, context: [...(e.context ?? []), brief] } : e)
  })

  // What the model read in a turn feeds the creature, what it wrote makes it
  // hungry, and sharpens it. A subagent's turns are not counted.
  on('turn.complete', async ($, e, next) => {
    if (e.agentId !== undefined) {
      return next(e)
    }

    const { usage } = e

    if (usage) {
      // What the cache only served again is not new to the context.
      const read = usage.input_tokens + usage.cache_creation_input_tokens
      await act($, (pet, now) => digest(pet, now, read, usage.output_tokens)).catch(
        () => undefined,
      )
    }

    await sense($).catch(() => undefined)

    // The turn is a line in the day's page, and what it showed is written down.
    const log = turn
    turn = { edits: 0, checks: [], failed: '' }
    stumble = ''
    sorting = sorting.then(() => {
      unsaved.push({
        project: here,
        sight: { kind: 'turn', edits: log.edits, checks: log.checks },
      })
    })
    await flush($)

    // And where the model said it is done, the pet may have a word to add.
    if (e.reason === 'answer') {
      await gate($, log).catch(() => undefined)
    }

    return next(e)
  })

  // The health follows the tools, and so does what it learns: what a call
  // came to is counted, never changed.
  on('tool.call', async ($, e, next) => {
    const ran = await next(e)

    if (ran.deny === undefined) {
      // Whatever goes wrong with the pet, the call's result goes on as it came.
      try {
        const hasFailed = ran.isError === true
        tally($, hasFailed)
        watch($, e.tool, e as unknown as Record<string, unknown>, hasFailed)
      } catch {
        // Nothing to mend here: it has missed one sighting.
      }
    }

    return ran
  })

  // While the conversation is compacted the creature naps.
  on('session.compact', async ($, e, next) => {
    if (e.trigger === 'precompute' || e.agentId !== undefined) {
      return next(e)
    }

    await update($, isNapping, () => true).catch(() => undefined)

    try {
      const done = await next(e)

      // It wakes as rested as the conversation got smaller; a compaction
      // that was skipped rests nothing.
      if (done.skip === undefined) {
        await rest($, done.tokensBefore, done.tokensAfter).catch(() => undefined)
        // What it told Claude went with the old conversation: it says it again.
        await update($, told, () => '').catch(() => undefined)
      }

      return done
    } finally {
      await update($, isNapping, () => false).catch(() => undefined)
    }
  })

  // A press or a rub on the field strokes it; the field plays it already.
  // An older version's field posted `play` for its click.
  on('ui.message', async ($, e, next) => {
    const data = e.data as Record<string, unknown> | null

    if (e.element === 'figur' && typeof data === 'object' && data !== null && (data.stroke === true || data.play === true)) {
      await pat($, false)
    }

    return next(e)
  })

  // The field's module failed on a surface: the engine draws the cell again,
  // and from then on the pet sits there as plain text, shown but not touched.
  on('ui.fault', ($, e, next) => {
    if (e.element === 'figur') {
      faulted.add(e.surface)
      fault = e.reason
    }

    return next(e)
  })

  on('ui.render', { component: 'Spinner' }, ($, e, next) => {
    mode = e.props.mode

    return next(e)
  })

  // Beside the prompt, at its foot: the four needs in the cell and the field
  // standing on them, where the pet lives, goes round, eats and is stroked.
  // Next to a short prompt its upper rows reach above the prompt's edge,
  // which is why it floats.
  on('ui.render', { component: 'BesidePrompt' }, async ($, e, next) => {
    const view = await scene($, e.props.isWorking)
    const prefs = await read($, prefsAtom)
    const size = fieldSize(e.props, e.surface)
    const fits = view !== null && !prefs.isHidden && prefs.ort === 'seite' && size !== null
    beside.set(e.surface, fits)

    // Only these two surfaces draw the field where a pointer reaches it.
    const isClickable = e.surface === 'terminal' || e.surface === 'desktop'

    if (view === null || size === null || !fits || !isClickable) {
      return next(e)
    }

    const { Box, Client, Text } = $.ui.resolve(e)
    const { pet, held } = view
    const field: FieldProps = {
      animal: ANIMAL[pet.look],
      isEgg: view.stage === 'ei',
      mood: view.mood,
      cols: size.cols,
      rows: size.rows,
      sign: view.sign,
      meals: held.meals,
      stars: held.stars,
      strokes: held.strokes,
    }
    const need = (label: string, value: number) =>
      value < 25 ? (
        <Text color="error">{`${label} ${bar(value)}`}</Text>
      ) : (
        <Text dimColor>{`${label} ${bar(value)}`}</Text>
      )

    // What stands in the cell with the line of dots at its left, `rows` high, where there is a column for it.
    const lined = (rows: number, body: ReturnType<typeof need>) =>
      size.edge === 0 ? (
        body
      ) : (
        <Box flexDirection="row">
          <Box flexDirection="column" width={1}>
            {Array.from({ length: rows }, () => (
              <Text dimColor>{EDGE}</Text>
            ))}
          </Box>
          {body}
        </Box>
      )

    return (
      <Box mono flexDirection="column" width={size.cols + size.edge}>
        <Box position="absolute" bottom={NEED_ROWS} left={0}>
          {lined(
            size.rows,
            faulted.has(e.surface) ? (
              <Box flexDirection="column">
                {view.rows.map(row => (
                  <Text wrap="truncate-end">{row}</Text>
                ))}
              </Box>
            ) : (
              <Client key="figur" module="./figur.tsx" props={field} width={size.cols} height={size.rows} />
            ),
          )}
        </Box>
        {lined(
          NEED_ROWS,
          view.stage === 'ei' ? (
            <Box flexDirection="column" width={size.cols}>
              <Text dimColor wrap="truncate-end">
                {pet.name}
              </Text>
              <Text dimColor>in the egg</Text>
            </Box>
          ) : (
            <Box flexDirection="column" width={size.cols}>
              <Text wrap="truncate-end">
                {need('F', pet.satt)} {need('M', pet.laune)}
              </Text>
              <Text wrap="truncate-end">
                {need('E', view.left)} {need('H', pet.gesund)}
              </Text>
            </Box>
          ),
        )}
      </Box>
    )
  })

  // Above the prompt: the whole creature where no cell beside the prompt is
  // drawn, and the button for whoever asked for it.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const view = await scene($, e.props.isWorking)
    const prefs = await read($, prefsAtom)
    const words = await read($, said)

    if (e.props.hasSurvey || view === null || prefs.isHidden) {
      return next(e)
    }

    const { Box, Button, Text } = $.ui.resolve(e)
    const { pet, stage, mood } = view
    const isInCell =
      prefs.ort === 'seite' &&
      (beside.get(e.surface) ??
        (e.surface === 'terminal' && e.viewport?.isFullscreen === true))
    const buttons =
      prefs.hasActions && stage !== 'ei' ? (
        <Box flexDirection="row" gap={2}>
          <Button key="pet" hotkey="p" plain onPress={() => pat($, true)}>
            Pet
          </Button>
        </Box>
      ) : null

    if (isInCell) {
      return buttons ?? next(e)
    }

    const doing = view.isThinking
      ? 'thinking along'
      : e.props.isWorking && (mood === 'froh' || mood === 'normal')
        ? 'watching'
        : MOOD[mood]
    const head =
      stage === 'ei' ? STAGE.ei : `${STAGE[stage]} · ${loreText(pet)} · ${doing}`
    const need = (label: string, value: number) =>
      value < 25 ? (
        <Text color="error">{`${label}${bar(value)}`}</Text>
      ) : (
        <Text>{`${label}${bar(value)}`}</Text>
      )

    return (
      <Box mono flexDirection="row" gap={2}>
        <Box flexDirection="column" width={SCENE_WIDTH}>
          {view.rows.map(row => (
            <Text wrap="truncate-end">{row}</Text>
          ))}
        </Box>
        <Box flexDirection="column">
          {words ? (
            <Text wrap="truncate-end">{words}</Text>
          ) : (
            <Text wrap="truncate-end">
              <Text weight="bold">{pet.name}</Text>
              {` · ${head}`}
            </Text>
          )}
          {stage === 'ei' ? (
            <Text dimColor>The egg is wobbling. It hatches when it learns its first thing.</Text>
          ) : (
            <Box flexDirection="column">
              <Box flexDirection="row" gap={2}>
                {need('Food   ', pet.satt)}
                {need('Mood   ', pet.laune)}
              </Box>
              <Box flexDirection="row" gap={2}>
                {need('Energy ', view.left)}
                {need('Health ', pet.gesund)}
              </Box>
            </Box>
          )}
          {buttons}
        </Box>
      </Box>
    )
  })

  // The cards: one for each kind, the pet of that kind on it or the egg that
  // waits, what it has learned, and a button that makes it the one to raise.
  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Button, Text } = $.ui.resolve(e)
    const roster = await read($, rosterAtom)
    const prefs = await read($, prefsAtom)
    const tick = await read($, frame)
    const left = await read($, energy)

    if (roster === null) {
      return <Text dimColor>No pet yet.</Text>
    }

    const card = (look: Look, index: number) => {
      const pet = roster.pets[look]
      const isActive = roster.active === look
      const stage: Stage = pet ? stageOf(pet) : 'ei'
      // Only the one with the person lives: the others sleep, quite still. A
      // kind nobody has asked for yet shows the grown pet it would be.
      const mood: Mood = !pet ? 'normal' : isActive ? moodOf(pet, left) : 'schlaf'
      const beat = isActive ? tick : 0
      const figure = seatedRows(look, pet !== undefined && stage === 'ei', mood, beat, '')
      const state = isActive ? 'with you' : pet ? 'resting' : 'not laid yet'
      const info =
        pet && stage !== 'ei'
          ? [
              pet.name,
              STAGE[stage],
              loreText(pet),
              `${callingOf(pet)} ${rankOf(pet)}`,
            ]
          : pet
            ? [pet.name, STAGE.ei, '', '']
            : []
      const skill = (at: number): string => {
        const name = SKILLS[at]

        if (name === undefined) {
          return ''
        }

        const level = pet ? levelsOf(pet)[name] : 0

        return `${SKILL_NAME[name].padEnd(5)} ${bar(level * 10)} ${String(level).padEnd(2)}`
      }

      return (
        <Box
          key={`card-${look}`}
          flexDirection="column"
          borderStyle="round"
          borderColor={isActive ? 'success' : 'inactive'}
          paddingX={1}
          width={CARD}
        >
          <Text wrap="truncate-end">
            <Text weight="bold">{KIND[look]}</Text>
            {` · ${state}`}
          </Text>
          {figure.map((row, i) => (
            <Box flexDirection="row" gap={1}>
              <Text dimColor={!isActive}>{row}</Text>
              <Text dimColor={i > 0} wrap="truncate-end">
                {info[i] ?? ''}
              </Text>
            </Box>
          ))}
          <Text dimColor wrap="truncate-end">
            {pet?.form?.project ? `skills in ${pet.form.project}` : 'skills'}
          </Text>
          <Text wrap="truncate-end">{`${skill(0)}  ${skill(1)}`}</Text>
          <Text wrap="truncate-end">{`${skill(2)}  ${skill(3)}`}</Text>
          <Text wrap="truncate-end">{skill(4)}</Text>
          <Text dimColor wrap="truncate-end">
            {`${pet && natureOf(pet) !== 'young' ? `${natureOf(pet)} · ` : ''}learns ${SKILL_NAME[BENT[look]]} fastest`}
          </Text>
          <Button
            key={`choose-${look}`}
            hotkey={String(index + 1)}
            plain
            onPress={async () => {
              await swap($, look)
              await $.ui.close({ id: PANE }).catch(() => undefined)
            }}
          >
            {isActive ? 'Keep' : pet ? 'Choose' : 'Hatch'}
          </Button>
        </Box>
      )
    }

    const fit = Math.floor((e.props.bodyColumns + CARD_GAP) / (CARD + CARD_GAP))
    const rows: Look[][] = []
    let from = 0

    for (const count of cardRows(fit)) {
      rows.push(LOOKS.slice(from, from + count))
      from += count
    }

    return (
      <Box mono flexDirection="column" gap={1}>
        <Text dimColor wrap="wrap">
          Choose the pet to raise. The others rest, and time stands still for them. Each keeps
          its own notes, and is as good in a project as it knows it.
        </Text>
        {rows.map(row => (
          <Box flexDirection="row" gap={CARD_GAP}>
            {row.map(look => card(look, LOOKS.indexOf(look)))}
          </Box>
        ))}
        <Box flexDirection="row" gap={3}>
          <Button
            key="hide"
            hotkey="h"
            plain
            onPress={() =>
              prefer($, now => ({ ...now, isHidden: !now.isHidden }))
            }
          >
            {prefs.isHidden ? 'Show the pet' : 'Hide the pet'}
          </Button>
          <Text dimColor>Tab and Enter work too · Esc closes</Text>
        </Box>
      </Box>
    )
  })
}
