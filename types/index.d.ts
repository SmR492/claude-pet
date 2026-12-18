/** The seven kinds of pet; `mauz` is the cat. */
export type Look = 'mauz' | 'hund' | 'maus' | 'hase' | 'adler' | 'phoenix' | 'drache'

export type Stage = 'ei' | 'baby' | 'kind' | 'gross'

export type Mood =
  | 'froh'
  | 'normal'
  | 'hungrig'
  | 'traurig'
  | 'muede'
  | 'schlaf'
  | 'krank'

/**
 * What a pet is good at. Four of them are read off what it has noted about
 * the project it works in (and off what it knows everywhere); `bond` is its
 * tie to the person.
 */
export type Skill = 'craft' | 'scout' | 'grit' | 'focus' | 'bond'

export type Levels = Record<Skill, number>

/** What a pet has lived through, counted: its nature comes out of this. */
export type Seen = {
  /** Prompts the person wrote while it was with them. */
  prompts: number
  /** Games that lifted its mood. */
  plays: number
  /** Tool calls that failed. */
  fails: number
  /** Calls that worked right after one that failed. */
  saves: number
  /** Times a meal filled it up and sent it off to sleep. */
  naps: number
  /** Times it got hungry. */
  hungers: number
  /** Times it fell asleep because nobody wrote. */
  dozes: number
}

/**
 * The character its history gave it: `young` until it has lived enough to
 * have one, `steady` when nothing stands out.
 */
export type Nature =
  | 'young'
  | 'steady'
  | 'plucky'
  | 'playful'
  | 'hearty'
  | 'scrappy'
  | 'wary'
  | 'dreamy'

/** A folder of work: what it is called, and where its root is (forward slashes). */
export type Project = { name: string; root: string }

/**
 * How firmly something is known: `n` is what it is rated by (each sighting
 * weighted by how well the pet learned just then), `seen` the plain count,
 * `at` when it was last confirmed.
 */
export type Mark = { n: number; seen: number; at: number }

/** A way of calling a program (`git push`, `cargo build`), and how it went. */
export type Way = Mark & {
  ok: number
  bad: number
  /** The ways that worked right after this one failed, counted. */
  fixes: Record<string, number>
}

/** One day of work in a project; `seen` counts its turns. */
export type Day = Mark & {
  edits: number
  /** The files changed that day, latest first. */
  files: string[]
}

/**
 * What one pet has noted in one vault: about one project, or, with `folder`
 * empty, what holds everywhere. Never file contents or tool output: only
 * which files, which commands, and how they went.
 */
export type Notes = {
  v: 1
  /** The project's name; '' in the general vault. */
  project: string
  /** The project's root; '' in the general vault. */
  folder: string
  at: number
  /** The turns that changed files here. */
  edited: number
  /** Files it saw read or changed, by their path under the root. */
  places: Record<string, Mark>
  /** Commands it saw work; `after` counts the turns one ran after an edit. */
  recipes: Record<string, Mark & { after?: number }>
  /** Commands that failed, each with the one that worked in its place. */
  lessons: Record<string, Mark & { fix: string }>
  /** In the general vault: ways of calling programs, and how they go. */
  ways: Record<string, Way>
  /** The days it worked here, by date. */
  days: Record<string, Day>
  /** The pages written into the vault, each with the hash of its text. */
  files: Record<string, string>
}

/** One thing the work showed it. */
export type Sight =
  | { kind: 'file'; path: string; isEdit: boolean }
  | { kind: 'run'; command: string; ok: boolean }
  | { kind: 'fix'; command: string; fix: string }
  | { kind: 'turn'; edits: number; checks: string[] }

/** How good it is where it last worked: the levels, and the project they hold for. */
export type Form = {
  /** The project's name; '' when it worked in no project. */
  project: string
  levels: Levels
}

/**
 * The creature as it stood at `at`. Times are milliseconds since the epoch,
 * the needs run from 0 to 100.
 */
export type Pet = {
  v: 2
  name: string
  look: Look
  /**
   * Its folder under Documents/Pet. Absent: the English name of its kind.
   * A hedgehog or bird of an older version, now a dragon or eagle, keeps the
   * folder its notes are in.
   */
  den?: string
  bornAt: number
  at: number
  /** When the person last wrote a prompt. */
  aktiv: number
  /** Filled by the person's prompts, emptied by what the model thinks and writes. */
  satt: number
  /** Filled by playing. */
  laune: number
  /**
   * No longer lived by: how awake it is comes from the session's context
   * window. Kept so that a creature stored earlier stays readable.
   */
  wach: number
  /** Follows the tool calls: up with each that works, down with each that fails. */
  gesund: number
  isAsleep: boolean
  /** Until when it sleeps off a full belly; absent or 0 while it does not. */
  nap?: number
  /** Experience kept on the pet itself: `bond` alone is still read. */
  skills?: Partial<Record<Skill, number>>
  /** What it has lived through; a count that is absent is none. */
  seen?: Partial<Seen>
  /**
   * The most it ever knew, over all its vaults: what it grows by. Absent on a
   * pet stored before growth went by knowledge, whose age stands in for it.
   */
  lore?: number
  /** What each of its vaults holds today, by the vault's folder name. */
  know?: Record<string, number>
  /** How good it is where it last worked. */
  form?: Form
}

/**
 * The pets being raised, one of each kind at most. `active` is with the
 * person; the others rest, and time stands still for them.
 */
export type Roster = {
  v: 4
  active: Look
  pets: Partial<Record<Look, Pet>>
}

/**
 * The pet that is with the person, and the counters the field beside the
 * prompt reads with its mood: one value, so that one write changes both and
 * the field never sees the one without the other.
 */
export type Held = {
  pet: Pet | null
  /** Meals the scene has shown; rises with each. */
  meals: number
  /** Stars that rose over it. */
  stars: number
  /** Strokes given by command or button, which the field plays. */
  strokes: number
}

/** Where the creature is drawn: beside the prompt, or as a band above it. */
export type Place = 'seite' | 'oben'

/** What the person chose, kept across sessions. */
export type Prefs = {
  ort: Place
  hasActions: boolean
  isHidden: boolean
  /** Whether the pet takes notes and tells Claude of them; absent means it does. */
  tells?: boolean
  /** Whether the pet may step into the work; absent means it may. */
  gates?: boolean
}

declare module 'claude-code' {
  interface PluginState {
    pet: {
      /** The pet that is with the person, with the field's counters. */
      pet: Shaped<Held>
      /** All of them, for the cards. */
      roster: Shaped<Roster | null>
      prefs: Shaped<Prefs>
      frame: number
      said: string
      mark: string
      isNapping: boolean
      /** What the context window leaves it: 100 when empty, 0 when full. */
      energy: number
      /** The pet and project Claude was last told the notes of; '' for none yet. */
      told: string
    }
  }
}
