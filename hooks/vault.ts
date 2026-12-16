import type { EngineInterface } from 'claude-code'

import type { Notes, Project } from '../types'
import {
  emptyNotes,
  fold,
  folderName,
  hashOf,
  isSamePath,
  nameOf,
  parentOf,
  readNotes,
} from './notes'

// Where the notes lie: a folder for each pet under the person's documents,
// in it a folder for each project and one for what holds everywhere. Each of
// these opens in Obsidian as a vault; `.pet/notes.json` in it is what the pet
// reads, and the pages beside it are written from that for the person.

/** What makes a folder a project's root. */
const MARKERS = [
  '.git',
  'package.json',
  'go.mod',
  'Cargo.toml',
  'pyproject.toml',
  'composer.json',
  '.claude-plugin',
  '.obsidian',
]

/** How far up a project's root is looked for. */
const DEPTH = 16

const NOTES = '.pet/notes.json'

// What each folder turned out to belong to, so that it is asked once.
const roots = new Map<string, Project | null>()
// Where each project's vault lies, by the pet's folder and the project's root.
const dirs = new Map<string, string>()

/** Forgets what was found out about folders: a new session asks again. */
export function reset(): void {
  roots.clear()
  dirs.clear()
}

/**
 * The project the folder `dir` belongs to: the nearest folder above it (or
 * itself) that holds one of the MARKERS. The person's home and the top of a
 * drive are no project, whatever lies in them; null where there is none.
 */
export async function projectOf(
  $: EngineInterface,
  dir: string,
  home: string,
): Promise<Project | null> {
  const trail: string[] = []
  let at: string | null = dir
  let found: Project | null = null

  for (let depth = 0; at !== null && depth < DEPTH; depth++) {
    const key = fold(at)
    const known = roots.get(key)

    if (known !== undefined) {
      found = known
      break
    }

    trail.push(key)

    if (isSamePath(at, home) || parentOf(at) === null) {
      break
    }

    const here: string = at
    const names = await $.fs.list(here).then(
      entries => entries.map(entry => entry.name),
      () => [] as string[],
    )

    if (MARKERS.some(marker => names.includes(marker))) {
      // Its name goes into pages and into what Claude is told: plain letters only.
      found = { name: folderName(nameOf(here)), root: here }
      break
    }

    at = parentOf(here)
  }

  for (const key of trail) {
    roots.set(key, found)
  }

  return found
}

async function stored($: EngineInterface, dir: string): Promise<Notes | null> {
  const text = await $.fs.read(`${dir}/${NOTES}`).catch(() => null)

  if (typeof text !== 'string') {
    return null
  }

  try {
    return readNotes(JSON.parse(text))
  } catch {
    return null
  }
}

/**
 * The folder of a project's vault under `base`: named after the project, and
 * with a mark of its own where another project of that name has it already.
 */
export async function dirOf(
  $: EngineInterface,
  base: string,
  project: Project,
): Promise<string> {
  const key = `${base}|${fold(project.root)}`
  const known = dirs.get(key)

  if (known !== undefined) {
    return known
  }

  const plain = `${base}/${folderName(project.name)}`
  const held = await stored($, plain)
  const dir =
    held && held.folder !== '' && !isSamePath(held.folder, project.root)
      ? `${plain}-${hashOf(fold(project.root)).slice(0, 4)}`
      : plain
  dirs.set(key, dir)

  return dir
}

/** The notes kept in the vault at `dir`; empty ones where none are kept yet. */
export async function load(
  $: EngineInterface,
  dir: string,
  project: Project | null,
  now: number,
): Promise<Notes> {
  const held = await stored($, dir)

  if (!held) {
    return emptyNotes(project?.name ?? '', project?.root ?? '', now)
  }

  // The vault is this project's (or the general one), whatever the file says.
  return { ...held, project: project?.name ?? '', folder: project?.root ?? '' }
}

/**
 * Writes the notes and their pages into the vault at `dir`: only the pages
 * whose text changed, and a page nothing stands for any more is removed.
 * Answers the notes as they are kept now.
 */
export async function save(
  $: EngineInterface,
  dir: string,
  notes: Notes,
  pages: Record<string, string>,
): Promise<Notes> {
  const files: Record<string, string> = {}

  for (const [path, text] of Object.entries(pages)) {
    const hash = hashOf(text)
    files[path] = hash

    if (notes.files[path] !== hash) {
      await $.fs.write(`${dir}/${path}`, text)
    }
  }

  for (const path of Object.keys(notes.files)) {
    if (files[path] === undefined) {
      await $.fs.remove(`${dir}/${path}`).catch(() => undefined)
    }
  }

  const next: Notes = { ...notes, files }
  await $.fs.write(`${dir}/${NOTES}`, JSON.stringify(next, null, 1))

  return next
}

/** Removes a vault: its pages, its notes, and its folders where they are empty then. */
export async function wipe($: EngineInterface, dir: string, notes: Notes): Promise<void> {
  for (const path of Object.keys(notes.files)) {
    await $.fs.remove(`${dir}/${path}`).catch(() => undefined)
  }

  await $.fs.remove(`${dir}/${NOTES}`).catch(() => undefined)

  for (const folder of ['Recipes', 'Lessons', 'Journal', 'Ways', '.pet', '']) {
    await $.fs.remove(folder ? `${dir}/${folder}` : dir).catch(() => undefined)
  }
}
