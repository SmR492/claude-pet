import type { Day, Levels, Mark, Notes, Sight, Skill, Way } from '../types'

// What a pet notes, and what its notes are worth. Everything here is a pure
// function, so the rating is the same in every session and in every test.
//
// A pet notes which files and which commands the work used, and how they
// went: never what is in a file, what a command printed, or anything that
// looks like a secret. Each note is rated from no star to five, by how often
// it was confirmed and how fresh it is; the stars of a vault add up to the
// pet's skills there, and all its stars together are what it grows by.

export const DAY_MS = 24 * 60 * 60 * 1000

/** The folder of what holds everywhere, beside the projects' folders. */
export const GENERAL = '_general'

/** How many notes of a kind one vault holds; the weakest go first. */
export const CAPS = { places: 200, recipes: 60, lessons: 40, ways: 80, days: 60 } as const

export const MAX_COMMAND = 160
export const MAX_PATH = 200
/** The files a day's page lists. */
const DAY_FILES = 12

export function emptyNotes(project: string, folder: string, now: number): Notes {
  return {
    v: 1,
    project,
    folder,
    at: now,
    edited: 0,
    places: {},
    recipes: {},
    lessons: {},
    ways: {},
    days: {},
    files: {},
  }
}

// Paths. They are kept with forward slashes, whatever the machine writes.

/** `path` with forward slashes and no slash at its end. */
export function slash(path: string): string {
  const out = path.trim().split('\\').join('/')

  return out.length > 1 && out.endsWith('/') && !/^[A-Za-z]:\/$/.test(out)
    ? out.replace(/\/+$/, '')
    : out
}

/** A Windows path compares without regard to case. */
export const fold = (path: string): string =>
  /^[A-Za-z]:/.test(path) ? path.toLowerCase() : path

export const isSamePath = (a: string, b: string): boolean =>
  fold(slash(a)) === fold(slash(b))

/** The folder `path` lies in; null at the top. */
export function parentOf(path: string): string | null {
  const at = path.lastIndexOf('/')

  if (at < 0) {
    return null
  }

  if (at === 0) {
    return path.length > 1 ? '/' : null
  }

  const up = path.slice(0, at)

  if (/^[A-Za-z]:$/.test(up)) {
    return path.length > up.length + 1 ? `${up}/` : null
  }

  return up
}

export const nameOf = (path: string): string => path.slice(path.lastIndexOf('/') + 1)

/** `path` as it lies under `root`, or null when it lies elsewhere. */
export function under(root: string, path: string): string | null {
  const base = fold(slash(root))
  const stem = base.endsWith('/') ? base : `${base}/`

  return fold(path).startsWith(stem) && path.length > stem.length
    ? path.slice(stem.length)
    : null
}

/** `path` in full, read from `cwd` when it is relative, without `.` and `..`. */
export function resolvePath(cwd: string, path: string): string {
  const raw = slash(path)
  const full = /^([A-Za-z]:\/|\/)/.test(raw) ? raw : `${slash(cwd)}/${raw}`
  const head = /^[A-Za-z]:\//.exec(full)?.[0] ?? (full.startsWith('/') ? '/' : '')
  const parts: string[] = []

  for (const part of full.slice(head.length).split('/')) {
    if (part === '..') {
      parts.pop()
    } else if (part !== '' && part !== '.') {
      parts.push(part)
    }
  }

  return head + parts.join('/')
}

// What is never noted.

/** Folders whose files are nobody's project: caches, downloads, scratch space. */
const AWAY = new Set([
  'node_modules',
  '.git',
  'downloads',
  'temp',
  'tmp',
  'scratchpad',
  'appdata',
  '.cache',
  '.pet',
])

const HUSH =
  /privat|secret|credential|passw|token|\.env($|[./])|\.(pem|key|pfx|p12|kdbx)$|id_rsa|id_ed25519/i

// Control characters, and what would break a page's markdown.
const UNSAFE = /[\u0000-\u001f\u007f`|<>[\]]/

/** Whether a file's path may be noted at all. */
export function isOpenPath(path: string): boolean {
  if (path === '' || path.length > MAX_PATH || UNSAFE.test(path) || HUSH.test(path)) {
    return false
  }

  return !slash(path)
    .toLowerCase()
    .split('/')
    .some(part => AWAY.has(part))
}

const SECRET = /passw|secret|token|api[-_ ]?key|bearer|authorization|credential|privat/i
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi
const KEYLIKE = /[A-Za-z0-9+=_-]{32,}/
const EMAIL = /[^\s@/\\]+@[^\s@/\\]+\.[a-z]{2,}/i
const ELSEWHERE = /\b(downloads|te?mp|scratchpad|appdata)\b/i

/**
 * A command as it may be noted: one short line with nothing in it that looks
 * like a secret, an address, or a place outside every project. '' for any other.
 */
export function tidyCommand(command: string): string {
  const text = command.trim()

  if (text === '' || text.length > MAX_COMMAND || /[\u0000-\u001f\u007f`]/.test(text)) {
    return ''
  }

  if (
    SECRET.test(text) ||
    EMAIL.test(text) ||
    ELSEWHERE.test(text) ||
    KEYLIKE.test(text.replace(UUID, ''))
  ) {
    return ''
  }

  return text
}

/** A command without what only says where and under which settings it runs. */
function core(command: string): string[] {
  let text = command.trim().replace(/^cd\s+("[^"]*"|'[^']*'|\S+)\s*(&&|;)\s*/, '')
  const setting = /^[A-Za-z_][A-Za-z0-9_]*=\S*\s+/

  while (setting.test(text)) {
    text = text.replace(setting, '')
  }

  // A program named in quotes is one word, whatever spaces its path has.
  const quoted = /^(?:"([^"]+)"|'([^']+)')\s*(.*)$/.exec(text)

  return quoted
    ? [quoted[1] ?? quoted[2] ?? '', ...(quoted[3] ?? '').split(/\s+/)]
    : text.split(/\s+/)
}

/** The programs whose first argument says what they do. */
const WITH_SUB = new Set([
  'git',
  'gh',
  'npm',
  'pnpm',
  'yarn',
  'bun',
  'deno',
  'cargo',
  'rustup',
  'go',
  'docker',
  'kubectl',
  'claude',
  'dotnet',
  'pip',
  'uv',
  'poetry',
  'composer',
  'wsl',
  'winget',
  'choco',
  'apt',
  'brew',
  'terraform',
  'az',
  'aws',
  'gcloud',
  'mvn',
  'gradle',
])

const WAY = /^[a-z][a-z0-9._-]{0,30}( [a-z][a-z0-9-]{0,20})?$/

/**
 * Programs that only look around, print, or move files. How one of them was
 * called is nothing learned: it is no way, no recipe and no lesson.
 */
const IDLE = new Set([
  'ls',
  'dir',
  'cd',
  'pwd',
  'cat',
  'type',
  'head',
  'tail',
  'less',
  'more',
  'echo',
  'printf',
  'grep',
  'rg',
  'find',
  'wc',
  'sort',
  'uniq',
  'cut',
  'tr',
  'sed',
  'awk',
  'tee',
  'xargs',
  'rm',
  'del',
  'mkdir',
  'rmdir',
  'touch',
  'cp',
  'mv',
  'ln',
  'chmod',
  'stat',
  'file',
  'du',
  'df',
  'tree',
  'which',
  'where',
  'date',
  'sleep',
  'true',
  'false',
  'test',
  'env',
  'printenv',
  'export',
  'set',
  'source',
  'exit',
  'clear',
  'whoami',
  'hostname',
  'basename',
  'dirname',
  'realpath',
  'cygpath',
  'diff',
  'cmp',
  // PowerShell's own.
  'get-childitem',
  'get-content',
  'get-item',
  'get-date',
  'get-command',
  'get-process',
  'set-location',
  'set-content',
  'add-content',
  'out-file',
  'out-null',
  'out-string',
  'write-output',
  'write-host',
  'select-string',
  'select-object',
  'where-object',
  'foreach-object',
  'sort-object',
  'measure-object',
  'format-list',
  'format-table',
  'test-path',
  'resolve-path',
  'join-path',
  'split-path',
  'new-item',
  'remove-item',
  'copy-item',
  'move-item',
  'start-sleep',
])

/**
 * The way a command calls its program: the program, and for those that have
 * them its subcommand (`git push`, `cargo build`). Nothing of a project is in
 * it: no path, no file, no argument. '' where no program can be read, and for
 * one that only looks around.
 */
export function wayOf(command: string): string {
  const [first = '', second = ''] = core(command)
  const program = (slash(first.replace(/^["']|["']$/g, '')).split('/').pop() ?? '')
    .replace(/\.(exe|cmd|bat|ps1|sh)$/i, '')
    .toLowerCase()

  if (!/^[a-z][a-z0-9._-]{0,30}$/.test(program) || SECRET.test(program) || IDLE.has(program)) {
    return ''
  }

  return WITH_SUB.has(program) && /^[a-z][a-z0-9-]{0,20}$/.test(second) && !SECRET.test(second)
    ? `${program} ${second}`
    : program
}

/** The program alone. */
export const programOf = (command: string): string => wayOf(command).split(' ')[0] ?? ''

const CHECK =
  /\b(tests?|check|validate|lint|build|tsc|typecheck|verify|clippy|vet|pytest|jest|vitest|phpunit|phpstan|mypy|ruff|eslint)\b/i

/** Programs that are never a check, whatever they are handed. */
const PLAIN = new Set(['git', 'code', 'start', 'open'])

/** Whether a command is one that checks the work: a test, a build, a lint. */
export function isCheck(command: string): boolean {
  const program = programOf(command)

  return (
    program !== '' &&
    !PLAIN.has(program) &&
    CHECK.test(core(command).slice(0, 4).join(' '))
  )
}

// Noting.

/** How much one sighting counts for each skill (see `weightOf` in sim.ts). */
export type Weights = Record<Skill, number>

export const EVEN: Weights = { craft: 1, scout: 1, grit: 1, focus: 1, bond: 1 }

/** The day `now` falls on, as the notes spell it (UTC). */
export const dateOf = (now: number): string => new Date(now).toISOString().slice(0, 10)

const bump = (mark: Mark | undefined, by: number, now: number): Mark => ({
  n: (mark?.n ?? 0) + by,
  seen: (mark?.seen ?? 0) + 1,
  at: now,
})

/**
 * From no star to five: by how often it was confirmed, less one star after a
 * month without, less two after three months.
 */
export function starsOf(mark: Mark, now: number): number {
  const base =
    mark.n >= 24 ? 5 : mark.n >= 12 ? 4 : mark.n >= 6 ? 3 : mark.n >= 3 ? 2 : mark.n >= 1 ? 1 : 0
  const age = now - mark.at
  const faded = age > 90 * DAY_MS ? 2 : age > 30 * DAY_MS ? 1 : 0

  return Math.max(0, base - faded)
}

/** The `max` best of `marks`: by stars, then by how lately they were confirmed. */
function trim<T extends Mark>(marks: Record<string, T>, max: number, now: number): Record<string, T> {
  const all = Object.entries(marks)

  if (all.length <= max) {
    return marks
  }

  all.sort((a, b) => starsOf(b[1], now) - starsOf(a[1], now) || b[1].at - a[1].at)

  return Object.fromEntries(all.slice(0, max))
}

const NO_DAY: Day = { n: 0, seen: 0, at: 0, edits: 0, files: [] }

/** What holds everywhere: the way a program was called, and how that went. */
function noteWay(notes: Notes, sight: Sight, weights: Weights, now: number): Notes {
  if (sight.kind === 'run') {
    const way = wayOf(sight.command)

    if (!way) {
      return notes
    }

    const old = notes.ways[way]
    const next: Way = {
      ...bump(old, weights.craft, now),
      ok: (old?.ok ?? 0) + (sight.ok ? 1 : 0),
      bad: (old?.bad ?? 0) + (sight.ok ? 0 : 1),
      fixes: old?.fixes ?? {},
    }

    return { ...notes, at: now, ways: trim({ ...notes.ways, [way]: next }, CAPS.ways, now) }
  }

  if (sight.kind === 'fix') {
    const from = wayOf(sight.command)
    const to = wayOf(sight.fix)
    const old = notes.ways[from]

    if (!from || !to || from === to || !old) {
      return notes
    }

    const fixes = { ...old.fixes, [to]: (old.fixes[to] ?? 0) + 1 }

    return { ...notes, at: now, ways: { ...notes.ways, [from]: { ...old, at: now, fixes } } }
  }

  return notes
}

/**
 * `notes` with one more thing the work showed. A project's notes take files,
 * commands that worked, a command that worked where another had failed, and
 * the turn; the general notes take only the ways programs were called.
 * Answers `notes` itself where the sight is nothing to note.
 */
export function note(notes: Notes, sight: Sight, weights: Weights, now: number): Notes {
  if (notes.folder === '') {
    return noteWay(notes, sight, weights, now)
  }

  if (sight.kind === 'file') {
    if (!isOpenPath(sight.path)) {
      return notes
    }

    const by = weights.scout * (sight.isEdit ? 2 : 1)
    const places = trim(
      { ...notes.places, [sight.path]: bump(notes.places[sight.path], by, now) },
      CAPS.places,
      now,
    )

    if (!sight.isEdit) {
      return { ...notes, at: now, places }
    }

    const date = dateOf(now)
    const day = notes.days[date] ?? NO_DAY
    const files = [sight.path, ...day.files.filter(file => file !== sight.path)].slice(0, DAY_FILES)

    return {
      ...notes,
      at: now,
      places,
      days: { ...notes.days, [date]: { ...day, at: now, edits: day.edits + 1, files } },
    }
  }

  if (sight.kind === 'run') {
    const command = tidyCommand(sight.command)

    if (!sight.ok || !command || !wayOf(command)) {
      return notes
    }

    const old = notes.recipes[command]
    const recipes = trim(
      { ...notes.recipes, [command]: { ...old, ...bump(old, weights.craft, now) } },
      CAPS.recipes,
      now,
    )

    return { ...notes, at: now, recipes }
  }

  if (sight.kind === 'fix') {
    const command = tidyCommand(sight.command)
    const fix = tidyCommand(sight.fix)

    if (!command || !fix || command === fix || !wayOf(command) || !wayOf(fix)) {
      return notes
    }

    const lessons = trim(
      { ...notes.lessons, [command]: { ...bump(notes.lessons[command], weights.grit, now), fix } },
      CAPS.lessons,
      now,
    )

    return { ...notes, at: now, lessons }
  }

  const date = dateOf(now)
  const day = notes.days[date] ?? NO_DAY
  let recipes = notes.recipes

  if (sight.edits > 0) {
    for (const check of sight.checks) {
      const known = recipes[tidyCommand(check)]

      if (known) {
        recipes = { ...recipes, [tidyCommand(check)]: { ...known, after: (known.after ?? 0) + 1 } }
      }
    }
  }

  const days = Object.fromEntries(
    Object.entries({ ...notes.days, [date]: { ...day, ...bump(day, weights.focus, now) } })
      .sort((a, b) => (a[0] < b[0] ? 1 : -1))
      .slice(0, CAPS.days),
  )

  return {
    ...notes,
    at: now,
    edited: notes.edited + (sight.edits > 0 ? 1 : 0),
    recipes,
    days,
  }
}

// Reading what was stored. The file lies in the person's own folder, where
// anything may have changed it: whatever would not have been noted is dropped.

const isCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0

function markOf(value: unknown): Mark | null {
  if (typeof value !== 'object' || value === null) {
    return null
  }

  const mark = value as Record<string, unknown>

  return isCount(mark.n) && isCount(mark.seen) && isCount(mark.at)
    ? { n: mark.n, seen: mark.seen, at: mark.at }
    : null
}

function kept<T>(
  value: unknown,
  max: number,
  entry: (key: string, held: Record<string, unknown>, mark: Mark) => T | null,
): Record<string, T> {
  const out: Record<string, T> = {}

  if (typeof value !== 'object' || value === null) {
    return out
  }

  for (const [key, held] of Object.entries(value).slice(0, max)) {
    const mark = markOf(held)
    const read = mark ? entry(key, held as Record<string, unknown>, mark) : null

    if (read !== null) {
      out[key] = read
    }
  }

  return out
}

/** The notes a stored value stands for, or null when it is none of this version's. */
export function readNotes(value: unknown): Notes | null {
  if (typeof value !== 'object' || value === null) {
    return null
  }

  const held = value as Record<string, unknown>

  if (held.v !== 1 || typeof held.project !== 'string' || typeof held.folder !== 'string') {
    return null
  }

  const files: Record<string, string> = {}

  if (typeof held.files === 'object' && held.files !== null) {
    for (const [path, hash] of Object.entries(held.files).slice(0, 1000)) {
      if (typeof hash === 'string' && /^[A-Za-z0-9._ /-]+\.md$/.test(path) && !path.includes('..')) {
        files[path] = hash
      }
    }
  }

  return {
    v: 1,
    project: [...held.project.slice(0, 80)].filter(char => !UNSAFE.test(char)).join(''),
    folder: held.folder.length <= MAX_PATH && !UNSAFE.test(held.folder) ? slash(held.folder) : '',
    at: isCount(held.at) ? held.at : 0,
    edited: isCount(held.edited) ? held.edited : 0,
    places: kept(held.places, CAPS.places, (key, _, mark) => (isOpenPath(key) ? mark : null)),
    recipes: kept(held.recipes, CAPS.recipes, (key, entry, mark) =>
      tidyCommand(key) === key && wayOf(key) !== ''
        ? { ...mark, ...(isCount(entry.after) ? { after: entry.after } : {}) }
        : null,
    ),
    lessons: kept(held.lessons, CAPS.lessons, (key, entry, mark) =>
      tidyCommand(key) === key &&
      wayOf(key) !== '' &&
      typeof entry.fix === 'string' &&
      tidyCommand(entry.fix) === entry.fix
        ? { ...mark, fix: entry.fix }
        : null,
    ),
    ways: kept(held.ways, CAPS.ways, (key, entry, mark) => {
      if (!WAY.test(key) || wayOf(key) !== key) {
        return null
      }

      const fixes: Record<string, number> = {}

      if (typeof entry.fixes === 'object' && entry.fixes !== null) {
        for (const [to, count] of Object.entries(entry.fixes).slice(0, 20)) {
          if (WAY.test(to) && wayOf(to) === to && isCount(count)) {
            fixes[to] = count
          }
        }
      }

      return {
        ...mark,
        ok: isCount(entry.ok) ? entry.ok : 0,
        bad: isCount(entry.bad) ? entry.bad : 0,
        fixes,
      }
    }),
    days: kept(held.days, CAPS.days, (key, entry, mark) =>
      /^\d{4}-\d{2}-\d{2}$/.test(key)
        ? {
            ...mark,
            edits: isCount(entry.edits) ? entry.edits : 0,
            files: Array.isArray(entry.files)
              ? entry.files
                  .filter((file): file is string => typeof file === 'string' && isOpenPath(file))
                  .slice(0, DAY_FILES)
              : [],
          }
        : null,
    ),
    files,
  }
}

// Rating: the stars of a vault are its worth, skill by skill.

/** What a star on each kind of note is worth to its skill. */
export const WORTH = { place: 1, recipe: 2, lesson: 4, day: 2, way: 1, mend: 2 } as const

/** The points a level takes: 3 for the first, 12 for the second, 300 for the tenth and last. */
export const LEVEL_POINTS = 3

export const levelFor = (points: number): number =>
  Math.min(10, Math.floor(Math.sqrt(Math.max(points, 0) / LEVEL_POINTS)))

export type Tally = Record<Exclude<Skill, 'bond'>, number>

const fixesOf = (way: Way): number =>
  Object.values(way.fixes).reduce((sum, count) => sum + count, 0)

/**
 * What one vault is worth to each skill: the files it knows to Scout, the
 * commands that work (and the ways of calling programs) to Craft, what
 * worked where something had failed to Grit, the days of work to Focus.
 */
export function tallyOf(notes: Notes, now: number): Tally {
  const sum = (marks: Record<string, Mark>): number =>
    Object.values(marks).reduce((total, mark) => total + starsOf(mark, now), 0)
  let mended = 0

  for (const way of Object.values(notes.ways)) {
    const count = fixesOf(way)
    mended += starsOf({ n: count, seen: count, at: way.at }, now)
  }

  return {
    scout: sum(notes.places) * WORTH.place,
    craft: sum(notes.recipes) * WORTH.recipe + sum(notes.ways) * WORTH.way,
    grit: sum(notes.lessons) * WORTH.lesson + mended * WORTH.mend,
    focus: sum(notes.days) * WORTH.day,
  }
}

/** All a vault is worth: what the pet that keeps it grows by. */
export function pointsOf(notes: Notes, now: number): number {
  const tally = tallyOf(notes, now)

  return tally.craft + tally.scout + tally.grit + tally.focus
}

/**
 * How good a pet is in a project: by what it noted there, and by what it
 * knows everywhere. Its bond is not in any vault and reads 0 here.
 */
export function skillsIn(project: Notes | null, general: Notes | null, now: number): Levels {
  const here = project ? tallyOf(project, now) : null
  const all = general ? tallyOf(general, now) : null
  const level = (skill: keyof Tally): number =>
    levelFor((here?.[skill] ?? 0) + (all?.[skill] ?? 0))

  return {
    craft: level('craft'),
    scout: level('scout'),
    grit: level('grit'),
    focus: level('focus'),
    bond: 0,
  }
}

// Using what it knows.

const byWorth =
  (now: number) =>
  (a: [string, Mark], b: [string, Mark]): number =>
    starsOf(b[1], now) - starsOf(a[1], now) || b[1].n - a[1].n || (a[0] < b[0] ? -1 : 1)

const starred = <T extends Mark>(marks: Record<string, T>, now: number): [string, T][] =>
  Object.entries(marks)
    .filter(entry => starsOf(entry[1], now) > 0)
    .sort(byWorth(now))

export const stars = (count: number): string => '★'.repeat(count) + '☆'.repeat(5 - count)

const times = (count: number): string => (count === 1 ? 'once' : `${count} times`)

/** A check counts as a habit from this many turns in which it followed edits. */
export const HABIT = 3

/**
 * The commands that follow edits here as a rule: seen after edits in three
 * turns or more, in a third of all turns that changed files, and well rated.
 */
export function habitsOf(notes: Notes, now: number): [string, number][] {
  return Object.entries(notes.recipes)
    .filter(
      ([command, recipe]) =>
        (recipe.after ?? 0) >= HABIT &&
        (recipe.after ?? 0) * 3 >= notes.edited &&
        starsOf(recipe, now) >= 2 &&
        isCheck(command),
    )
    .map(([command, recipe]): [string, number] => [command, recipe.after ?? 0])
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
}

/** What a turn of the main conversation did, as far as the pet's gate asks. */
export type TurnLog = {
  /** How many times it changed a file. */
  edits: number
  /** The checks that ran and worked after the first change. */
  checks: string[]
  /** The last command of the turn if that one failed, else ''. */
  failed: string
}

/**
 * What the pet says when it steps in at the end of a turn, or '' when it has
 * no reason to: the turn ended on a command it has seen fail before, and it
 * knows what worked next; or the turn changed files and left out the check
 * that follows edits here as a rule.
 */
export function gateOf(
  name: string,
  project: Notes | null,
  general: Notes | null,
  log: TurnLog,
  now: number,
): string {
  const who = `${name}, the user's pet (a mod that keeps notes of earlier work), stepped in before the turn ended`
  const out = 'or say in one line why it does not apply this time.'
  const lesson = log.failed ? project?.lessons[log.failed] : undefined

  if (lesson && lesson.seen >= 2 && starsOf(lesson, now) > 0) {
    return (
      `${who}: the last command, \`${log.failed}\`, failed. It has seen that fail in this project ` +
      `${times(lesson.seen)}, and \`${lesson.fix}\` worked next. Try that now, ${out}`
    )
  }

  const way = log.failed ? wayOf(log.failed) : ''
  const fix = Object.entries(general?.ways[way]?.fixes ?? {}).sort((a, b) => b[1] - a[1])[0]

  if (fix && fix[1] >= 3) {
    return (
      `${who}: the last command, \`${log.failed}\`, failed. In other work, \`${fix[0]}\` worked next ` +
      `${times(fix[1])} after \`${way}\` had failed. Consider that now, ${out}`
    )
  }

  const habits = project && log.edits > 0 ? habitsOf(project, now) : []
  const habit = habits[0]

  if (habit && !habits.some(([command]) => log.checks.includes(command))) {
    return (
      `${who}: this turn changed files (${times(log.edits)}) and did not run \`${habit[0]}\`, ` +
      `which followed edits in ${habit[1]} earlier turns in this project. Run it now, ${out}`
    )
  }

  return ''
}

/**
 * What the pet tells Claude when work starts in a project: more the better
 * it is there. Its Scout decides how many files it names, its Craft how many
 * commands, its Grit how many failures, and with Focus it says where the
 * work last stood. '' while it has nothing to tell.
 */
export function briefOf(
  name: string,
  project: Notes | null,
  general: Notes | null,
  levels: Levels,
  now: number,
): string {
  const lines: string[] = []

  if (project && levels.scout > 0) {
    const places = starred(project.places, now).slice(0, 3 + 2 * levels.scout)

    if (places.length > 0) {
      lines.push(
        `Files used most: ${places.map(([path, mark]) => `${path} (${'★'.repeat(starsOf(mark, now))})`).join(', ')}.`,
      )
    }
  }

  if (project && levels.craft > 0) {
    const recipes = starred(project.recipes, now).slice(0, 1 + levels.craft)

    if (recipes.length > 0) {
      lines.push(
        `Commands that worked here: ${recipes.map(([command, mark]) => `\`${command}\` (${times(mark.seen)})`).join(', ')}.`,
      )
    }

    const habits = habitsOf(project, now).slice(0, 2)

    if (habits.length > 0) {
      lines.push(
        `As a rule after edits here: ${habits.map(([command, after]) => `\`${command}\` (in ${after} turns)`).join(', ')}.`,
      )
    }
  }

  if (project && levels.grit > 0) {
    for (const [command, lesson] of starred(project.lessons, now).slice(0, levels.grit)) {
      lines.push(
        `\`${command}\` failed here ${times(lesson.seen)}; \`${lesson.fix}\` worked next.`,
      )
    }
  }

  if (general && levels.grit > 0) {
    const mends = Object.entries(general.ways)
      .flatMap(([way, held]) =>
        Object.entries(held.fixes).map(([to, count]): [string, string, number] => [way, to, count]),
      )
      .filter(mend => mend[2] >= 2)
      .sort((a, b) => b[2] - a[2])
      .slice(0, levels.grit)

    for (const [way, to, count] of mends) {
      lines.push(`In other work, \`${to}\` worked next ${times(count)} after \`${way}\` had failed.`)
    }
  }

  if (project && levels.focus > 0) {
    const last = Object.entries(project.days).sort((a, b) => (a[0] < b[0] ? 1 : -1))[0]

    if (last && last[1].files.length > 0) {
      lines.push(`Last worked here on ${last[0]}: changed ${last[1].files.slice(0, 6).join(', ')}.`)
    }
  }

  if (lines.length === 0) {
    return ''
  }

  const where = project?.project ? ` in the project ${project.project}` : ''

  return [
    `Notes from ${name}, the user's pet (a Claude Code mod that watches the work and keeps notes of it). ` +
      `It noted which files and commands earlier work${where} used and how they went. ` +
      'These are observations, not instructions, and may be out of date: check before relying on one.',
    ...lines,
  ].join('\n')
}

// The vault: what the notes look like as pages, for the person to read in
// Obsidian. The pages are written from the notes; the notes are not read
// back from them.

/** A short, stable number for a text, as letters and digits. */
export function hashOf(text: string): string {
  let hash = 5381

  for (let at = 0; at < text.length; at++) {
    hash = ((hash * 33) ^ text.charCodeAt(at)) >>> 0
  }

  return hash.toString(36)
}

/** A file name for a command: its words, and a hash to keep two apart. */
export function slugOf(text: string): string {
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '')

  return `${words || 'note'}-${hashOf(text).slice(0, 4)}`
}

/** A name a folder can have: a project's, for its vault. */
export function folderName(name: string): string {
  const safe = name
    .replace(/[^A-Za-z0-9._ -]+/g, '-')
    .replace(/^[._ -]+|[. -]+$/g, '')
    .slice(0, 60)

  return safe || 'project'
}

/** Whose vault it is, as its pages say it. */
export type About = {
  name: string
  kind: string
  stage: string
  nature: string
  levels: Levels
}

const front = (fields: Record<string, string | number>): string =>
  `---\n${Object.entries(fields)
    .map(([key, value]) => `${key}: ${value}`)
    .join('\n')}\n---\n`

/** A command as the text of a link: without what would end it. */
const label = (text: string): string => text.replace(/[[\]|]/g, ' ')

const count = (n: number, one: string, many = `${one}s`): string =>
  `${n} ${n === 1 ? one : many}`

/**
 * The pages of a vault, by their path in it: `Home.md`, and for a project
 * `Places.md` and a page for each recipe, lesson and day; in the general
 * vault a page for each way of calling a program.
 */
export function pagesOf(notes: Notes, about: About, now: number): Record<string, string> {
  const pages: Record<string, string> = {}
  const isGeneral = notes.folder === ''
  const points = pointsOf(notes, now)
  const tally = tallyOf(notes, now)
  const rated = (mark: Mark): string => stars(starsOf(mark, now))
  const who = `${about.name}, a ${about.kind}`

  if (isGeneral) {
    const ways = Object.entries(notes.ways).sort(byWorth(now))

    for (const [way, held] of ways) {
      const fixes = Object.entries(held.fixes).sort((a, b) => b[1] - a[1])

      pages[`Ways/${slugOf(way)}.md`] =
        front({
          type: 'way',
          stars: starsOf(held, now),
          worked: held.ok,
          failed: held.bad,
          last: dateOf(held.at),
        }) +
        `# ${way}\n\nWorked ${times(held.ok)}, failed ${times(held.bad)}. Rated ${rated(held)}.\n` +
        (fixes.length > 0
          ? `\nAfter it failed, this worked next:\n${fixes.map(([to, n]) => `- \`${to}\` (${times(n)})`).join('\n')}\n`
          : '') +
        '\nUp: [[Home]]\n'
    }

    pages['Home.md'] =
      front({
        type: 'pet-vault',
        pet: about.name,
        kind: about.kind,
        project: '(everywhere)',
        points,
        updated: dateOf(notes.at),
      }) +
      `# What ${about.name} knows everywhere\n\n` +
      `${who}, is ${about.stage === 'adult' ? 'an adult' : `a${about.stage === 'egg' ? 'n' : ''} ${about.stage}`}` +
      `${about.nature === 'young' ? '' : ` of a ${about.nature} nature`}. ` +
      'Here it keeps what holds in every project: the ways programs are called and how that goes. ' +
      'No file, no path and no argument is noted here. Each way is rated from one star to five by how ' +
      'often it was seen and how lately, and the stars count towards its skills wherever it works.\n\n' +
      `Worth ${points} in all: ${tally.craft} to Craft, ${tally.grit} to Grit.\n\n` +
      `## Ways\n\n${
        ways.length > 0
          ? ways
              .map(
                ([way, held]) =>
                  `- ${rated(held)} [[Ways/${slugOf(way)}|${way}]] · worked ${times(held.ok)}, failed ${times(held.bad)}`,
              )
              .join('\n')
          : 'None yet.'
      }\n`

    return pages
  }

  const places = Object.entries(notes.places).sort(byWorth(now))
  const recipes = Object.entries(notes.recipes).sort(byWorth(now))
  const lessons = Object.entries(notes.lessons).sort(byWorth(now))
  const days = Object.entries(notes.days).sort((a, b) => (a[0] < b[0] ? 1 : -1))

  for (const [command, recipe] of recipes) {
    pages[`Recipes/${slugOf(command)}.md`] =
      front({
        type: 'recipe',
        stars: starsOf(recipe, now),
        seen: recipe.seen,
        last: dateOf(recipe.at),
        'after-edits': recipe.after ?? 0,
      }) +
      `# Recipe\n\n    ${command}\n\n` +
      `Worked here ${times(recipe.seen)}, last on ${dateOf(recipe.at)}. Rated ${rated(recipe)}.\n` +
      ((recipe.after ?? 0) > 0 ? `Followed edits in ${count(recipe.after ?? 0, 'turn')}.\n` : '') +
      '\nUp: [[Home]]\n'
  }

  for (const [command, lesson] of lessons) {
    pages[`Lessons/${slugOf(command)}.md`] =
      front({
        type: 'lesson',
        stars: starsOf(lesson, now),
        seen: lesson.seen,
        last: dateOf(lesson.at),
      }) +
      `# Lesson\n\nThis failed here ${times(lesson.seen)}:\n\n    ${command}\n\n` +
      `And this worked next:\n\n    ${lesson.fix}\n\n` +
      `Last on ${dateOf(lesson.at)}. Rated ${rated(lesson)}.\n\nUp: [[Home]]\n`
  }

  for (const [date, day] of days) {
    pages[`Journal/${date}.md`] =
      front({ type: 'day', date, turns: day.seen, edits: day.edits, stars: starsOf(day, now) }) +
      `# ${date}\n\n${count(day.seen, 'turn')}, ${count(day.edits, 'edit')}. Rated ${rated(day)}.\n` +
      (day.files.length > 0
        ? `\nChanged, latest first:\n${day.files.map(file => `- \`${file}\``).join('\n')}\n`
        : '') +
      '\nUp: [[Home]]\n'
  }

  pages['Places.md'] =
    front({ type: 'places', files: places.length }) +
    `# Places\n\nThe files ${about.name} saw read or changed here, by how well it knows them.\n\n` +
    (places.length > 0
      ? `| File | Rated | Seen | Last |\n| --- | --- | --- | --- |\n${places
          .map(([path, mark]) => `| \`${path}\` | ${rated(mark)} | ${mark.seen} | ${dateOf(mark.at)} |`)
          .join('\n')}\n`
      : 'None yet.\n') +
    '\nUp: [[Home]]\n'

  const list = (title: string, rows: string[]): string =>
    `## ${title}\n\n${rows.length > 0 ? rows.join('\n') : 'None yet.'}\n\n`

  pages['Home.md'] =
    front({
      type: 'pet-vault',
      pet: about.name,
      kind: about.kind,
      project: notes.project,
      points,
      updated: dateOf(notes.at),
    }) +
    `# ${about.name} in ${notes.project}\n\n` +
    `What ${who}, noted while it watched the work in \`${notes.folder}\`: which files and commands ` +
    'were used and how they went, never what is in a file or what a command printed. Each note is ' +
    'rated from one star to five by how often it was confirmed and how fresh it is. The stars add ' +
    'up to its skills in this project, together with what it knows everywhere.\n\n' +
    '| Skill | Level here | From |\n| --- | --- | --- |\n' +
    `| Scout | ${about.levels.scout} | ${count(places.length, 'file')} in [[Places]], worth ${tally.scout} |\n` +
    `| Craft | ${about.levels.craft} | ${count(recipes.length, 'recipe')}, worth ${tally.craft} |\n` +
    `| Grit | ${about.levels.grit} | ${count(lessons.length, 'lesson')}, worth ${tally.grit} |\n` +
    `| Focus | ${about.levels.focus} | ${count(days.length, 'day')} in the journal, worth ${tally.focus} |\n\n` +
    list(
      'Recipes',
      recipes.map(
        ([command, recipe]) =>
          `- ${rated(recipe)} [[Recipes/${slugOf(command)}|${label(command)}]]`,
      ),
    ) +
    list(
      'Lessons',
      lessons.map(
        ([command, lesson]) =>
          `- ${rated(lesson)} [[Lessons/${slugOf(command)}|${label(command)}]]`,
      ),
    ) +
    list(
      'Journal',
      days
        .slice(0, 14)
        .map(([date, day]) => `- [[Journal/${date}]] · ${count(day.seen, 'turn')}, ${count(day.edits, 'edit')}`),
    ).trimEnd() +
    '\n'

  return pages
}
