import type { Mood } from '../types'
import { braille } from './dots'
import { BLINK, EGG_ROWS, EYE, FIGURE, FIGURE_ROWS, SEAT } from './figures'
import type { Animal, Art } from './figures'
import { melted } from './melt'
import { KINDS, drawn } from './models'
import type { Kind } from './models'
import type { Step } from './moves'
import { dot, floorOf, stroke } from './room'
import type { Dot, Room } from './room'
import { GLAD, givenOf, sent, stroked } from './stroke'
import type { Heart, Touch } from './stroke'

/** The width of the field in the narrow size. */
export const SCENE_WIDTH = 15

const isStill = (mood: Mood) => mood === 'schlaf' || mood === 'krank' || mood === 'muede'
const isLively = (mood: Mood) => mood === 'froh' || mood === 'normal' || mood === 'hungrig'

/**
 * The figure alone, FIGURE_ROWS rows of FIGURE characters; `tick` counts frames
 * of FRAME_MS. Eight pictures take four ticks each: on the 4th and 8th the one
 * moving row shows, on the 6th it blinks. A still mood does neither wag nor blink.
 */
export function restRows(art: Art, mood: Mood, tick: number): string[] {
  const picture = Math.floor(tick / 4) % 8
  const isBeat = picture % 4 === 3 && !isStill(mood)
  const eye = picture === 5 && isLively(mood) ? BLINK : EYE[mood]
  const mouth = art.mouth[mood]

  return art.rows.map((row, i) =>
    (isBeat && i === art.alt[0] ? art.alt[1] : row).replaceAll('E', eye).replaceAll('M', mouth),
  )
}

/** The egg alone; it leans one cell to the right while `isLeaning`. */
export function eggRows(isLeaning: boolean): string[] {
  return EGG_ROWS.map((row, i) =>
    isLeaning && i < 3 ? ` ${row}`.slice(0, FIGURE) : row,
  )
}

/**
 * Figure rows on their ground with a sign beside the first row: FIGURE_ROWS rows
 * of SCENE_WIDTH characters. The last row's blanks become the ground.
 */
export function bandRows(figure: readonly string[], sign: string): string[] {
  const rows = figure.map((row, i) =>
    (i === 0 ? `${row} ${sign}` : row).padEnd(SCENE_WIDTH).slice(0, SCENE_WIDTH),
  )
  const last = rows.length - 1

  rows[last] = (rows[last] ?? '').replaceAll(' ', '_')

  return rows
}

/** Long feathers that follow the way the animal came, and sparks that stay behind and sink. */
function plumes(room: Room, canvas: Uint8Array, steps: readonly Step[], at: number, plume: number) {
  const tailAt = (n: number): Dot | undefined => steps[n]?.actors[0]?.tail

  for (let strand = 0; strand < 2; strand++) {
    let from = tailAt(at)
    let long = 0

    for (let j = 1; j <= plume && from; j++) {
      const spot = tailAt(at - j)

      if (!spot) {
        break
      }

      const part = j / plume
      const to: Dot = [spot[0], spot[1] + part * (2.6 * Math.sin(j * 1.1 - at * 0.7 + strand * 2.4) + strand * 2.5)]

      long += Math.hypot(to[0] - from[0], to[1] - from[1])

      if (long > 16) {
        break
      }

      stroke(room, canvas, from, to)
      from = to
    }
  }

  for (let j = plume + 1; j <= plume + 5; j++) {
    const born = at - j
    const spot = tailAt(born)

    if (spot && (born * 7) % 3 !== 0) {
      dot(room, canvas, spot[0] + ((born * 5) % 5) - 2, spot[1] + (j - plume) * 1.2 + ((born * 3) % 3) - 1)
    }
  }
}

/** The field at step `at`: room.rows rows of room.cols characters. */
export function roomAt(art: Art, steps: readonly Step[], mood: Mood, at: number, room: Room): string[] {
  const step = steps[at] as Step
  const canvas = new Uint8Array(room.wide * room.high)
  const actors = step.actors

  floorOf(room, canvas)

  for (const one of actors) {
    if (one.shadow) {
      const [x, y, half] = one.shadow

      stroke(room, canvas, [x - half, y], [x + half, y], 2)
    }
  }

  const kind: Kind | undefined = actors[0] && KINDS[actors[0].key as keyof typeof KINDS]

  if (!step.isSitting && kind?.plume) {
    plumes(room, canvas, steps, at, kind.plume)
  }

  const lead = actors[0]
  const melt = !step.isSitting ? lead?.melt ?? 0 : 0

  actors
    .map((one, order) => ({ one, order }))
    .sort((a, b) => b.one.deep - a.one.deep || a.order - b.order)
    .forEach(({ one }) => (melt > 0 && one === lead ? undefined : drawn(room, canvas, one)))

  if (melt > 0 && lead) {
    melted(room, canvas, lead, art, melt)
  }

  const rows = grounded(room, canvas)

  return step.isSitting ? seated(rows, restRows(art, mood, step.at ?? 0)) : rows
}

/** The canvas as rows of Braille; the blanks of the last row are the ground. */
function grounded(room: Room, canvas: Uint8Array): string[] {
  const grid = Array.from({ length: room.high }, (_, y) =>
    Array.from({ length: room.wide }, (__, x) => (canvas[y * room.wide + x] === 1 ? '#' : '.')).join(''),
  )
  const rows = braille(grid)
  const last = rows.length - 1

  rows[last] = (rows[last] ?? '').replaceAll(' ', '_')

  return rows
}

/** Lays a figure of FIGURE_ROWS rows at the seat, its last row on the field's last; `rows` is changed and returned. */
function seated(rows: string[], figure: readonly string[]): string[] {
  const from = rows.length - figure.length

  figure.forEach((row, i) => {
    const chars = [...(rows[from + i] ?? '')]
    // The figure's last row stands on the ground: its blanks are ground too.
    const placed = i === figure.length - 1 ? row.replaceAll(' ', '_') : row

    ;[...placed].forEach((char, x) => {
      chars[SEAT + x] = char
    })
    rows[from + i] = chars.join('')
  })

  return rows
}

/** The egg on the ground of the room, at the seat. */
export function eggAt(isLeaning: boolean, room: Room): string[] {
  const canvas = new Uint8Array(room.wide * room.high)

  floorOf(room, canvas)

  return seated(grounded(room, canvas), eggRows(isLeaning))
}

/** The widest sign beside the figure. */
const SIGN_WIDTH = 3

/** Writes `sign` (up to three characters) at columns 12 to 14 of the figure's top row. */
export function signed(rows: readonly string[], sign: string, room: Room): string[] {
  const seen = [...rows]
  const top = room.rows - FIGURE_ROWS
  const line = seen[top]
  const from = SEAT + FIGURE - 1

  if (line === undefined || sign === '') {
    return seen
  }

  const chars = [...line]

  ;[...sign].slice(0, SIGN_WIDTH).forEach((char, i) => {
    if (from + i < chars.length) {
      chars[from + i] = char
    }
  })
  seen[top] = chars.join('')

  return seen
}

/** Each star: the column it starts in, counted from the seat, the step it starts at, and how it looks. */
const STARS = [
  [2, 0, '*'],
  [9, 1, '+'],
  [6, 2, '.'],
  [12, 3, '*'],
  [4, 4, "'"],
] as const
/** A star climbs a row every other step, through three rows, and is gone above the top one. */
const STAR_LIFE = 6

/** After this many steps the last star has gone. */
export const STAR_STEPS = 10

/** Five particles rising over the figure at `step` of their flight; unchanged once `step` is STAR_STEPS or more. */
export function starred(rows: readonly string[], step: number, room: Room): string[] {
  const cells = rows.map(row => [...row])
  // The lowest of the three rows is the one over the figure's top row.
  const low = room.rows - FIGURE_ROWS - 1

  for (const [column, start, glyph] of STARS) {
    const age = step - start

    if (age < 0 || age >= STAR_LIFE) {
      continue
    }

    const climbed = Math.floor(age / 2)
    const [line, col] = [low - climbed, SEAT + column + (climbed % 2)]

    // Only into blank cells of the field.
    if (cells[line]?.[col] === ' ') {
      ;(cells[line] as string[])[col] = glyph
    }
  }

  return cells.map(row => row.join(''))
}

/**
 * The field while the animal is stroked, without hearts. `touch` is one frame of strokeOf. The picture
 * depends on the animal, the room, the mood and these fields of the touch only: press, hand, spring,
 * after, isLight, isGlad, and beat % 4 (the beat counts only as odd or even and as its half).
 */
export function strokedBase(art: Art, animal: Animal, mood: Mood, touch: Touch, room: Room): string[] {
  const { wide, high } = room
  const canvas = new Uint8Array(wide * high)
  const top = high - art.fill.length
  const left = SEAT * 2

  floorOf(room, canvas)

  // The figure stands in a clear box, as it does at rest.
  for (let y = top; y < high; y++) {
    for (let x = left; x < left + FIGURE * 2; x++) {
      canvas[y * wide + x] = 0
    }
  }

  const { mapOf, tagAt } = stroked(room, canvas, animal, art, givenOf(animal, touch))
  const after = touch.after

  // The dragon snorts two small clouds when the hand lets go.
  if (animal === 'drache' && after !== undefined && after < 9) {
    for (const side of [-1, 1]) {
      const [cx, cy, r] = [left + 8.5 + side * (7.5 + after * 0.8), top + 6 - after * 1.1, 1 + after * 0.2]

      for (let n = 0; n < 8; n++) {
        if (after < 5 || n % 2 === 0) {
          dot(room, canvas, cx + r * Math.cos((n * Math.PI) / 4), cy + r * Math.sin((n * Math.PI) / 4))
        }
      }
    }
  }

  const grid = Array.from({ length: high }, (_, y) => Array.from({ length: wide }, (__, x) => (canvas[y * wide + x] === 1 ? '#' : '.')).join(''))
  const rows = braille(grid).map(row => [...row])
  const last = rows.length - 1
  const from = rows.length - art.rows.length

  rows[last] = (rows[last] as string[]).map(char => (char === ' ' ? '_' : char))

  // The eyes, and with the cat its whole face, stay characters; they go with the head.
  const eye = touch.isGlad ? GLAD[animal] ?? '^' : EYE[mood]
  const face = art.rows.flatMap((row, cy) =>
    [...row].flatMap((char, cx): [string, number, number][] => {
      const code = char.charCodeAt(0)

      return char === ' ' || (code >= 0x2800 && code <= 0x28ff) ? [] : [[char, cx, cy]]
    }),
  )
  const mid = [1, 2].map(axis => face.reduce((sum, one) => sum + (one[axis] as number), 0) / Math.max(1, face.length)) as [number, number]
  const [fx, fy] = [left + mid[0] * 2 + 0.5, top + mid[1] * 4 + 1.5]
  const [gx, gy] = sent(mapOf(tagAt(Math.round(fx), Math.round(fy))), [fx, fy])
  const [over, down] = [Math.abs(gx - fx) > 1.3 ? Math.sign(gx - fx) : 0, Math.abs(gy - fy) > 2.6 ? Math.sign(gy - fy) : 0]

  for (const [char, cx, cy] of face) {
    const [line, col] = [from + cy + down, SEAT + cx + over]

    if (rows[line]?.[col] !== undefined) {
      ;(rows[line] as string[])[col] = char === 'E' ? eye : char === 'M' ? art.mouth[mood] : char
    }
  }

  return rows.map(row => row.join(''))
}

/**
 * Hearts rise from the head of a stroked field, a row every other frame, into free cells only.
 * `rows` is a picture of strokedBase for the same `art` and `room`; it stays as it is, the picture with the hearts is returned.
 */
export function withHearts(rows: readonly string[], hearts: readonly Heart[], art: Art, room: Room): string[] {
  if (hearts.length === 0) {
    return [...rows]
  }

  const cells = rows.map(row => [...row])
  const from = cells.length - art.rows.length
  const first = art.rows.findIndex(row => row.trim() !== '')
  const isFree = (line: number, col: number) => cells[line]?.[col] === ' '

  for (const { age, at } of hearts) {
    const climbed = Math.floor(age / 2)
    const [line, col] = [from + first - 1 - climbed, SEAT + at + (climbed % 2)]

    if (from + first > 0 && isFree(line, col)) {
      ;(cells[line] as string[])[col] = '♥'
    } else if (from + first === 0) {
      // No row above the head: they rise beside the figure.
      const beside = at % 2 === 0 ? (at % 4 === 0 ? 0 : 1) : room.cols - 1 - (at % 3 === 0 ? 1 : 0)

      if (isFree(3 - climbed, beside)) {
        ;(cells[3 - climbed] as string[])[beside] = '♥'
      }
    }
  }

  return cells.map(row => row.join(''))
}

/** The field while the animal is stroked. `touch` is one frame of strokeOf, with the hearts risen so far. */
export const strokedAt = (art: Art, animal: Animal, mood: Mood, touch: Touch, hearts: readonly Heart[], room: Room): string[] =>
  withHearts(strokedBase(art, animal, mood, touch, room), hearts, art, room)
